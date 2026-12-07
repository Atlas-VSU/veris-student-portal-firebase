import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb } from "@/firebase/firebase-admin.config";
import { FieldValue } from "firebase-admin/firestore";
import { FieldPath } from "firebase-admin/firestore";
import { availableOnlinePaymentMethods, configuredPaymentDetail } from "@/features/payment/payment-methods";

const unpaidDueSchema = z.object({
  refId:        z.string().min(1),
  title:        z.string(),
  amount:       z.number().positive(),
  paymentType:  z.enum(["fees", "fines"]),
  parentFineId: z.string().default(""),
  // Required, not defaulted. These build the clearance document id, so a
  // silent default files the payment against the wrong term — and the defaults
  // here ("2025-2026"/"2nd") disagreed with the ones the form used
  // ("2026-2027"/"1st"), so the same missing field produced two different
  // clearance documents depending on the path. Rejecting is the safe failure.
  academicYear: z.string().min(1, "Academic year is required for each due"),
  semester:     z.string().min(1, "Semester is required for each due"),
});

const submitPaymentSchema = z.object({
  userName:        z.string().min(2, "Name is required"),
  studentId:       z.string().min(1).regex(/^\d{2}-\d-\d{5}$/, "Invalid student ID format"),
  orgId:           z.string().min(1, "Organization is required"),
  amount:          z.number().positive("Amount must be greater than zero"),
  paymentMethod:   z.enum(["gcash", "bank_transfer", "cash"]),
  referenceNumber: z.string().trim().optional(),
  senderNumber:    z.string().optional(),
  imageUrl:        z.string().optional(),
  notes:           z.string().optional(),
  dues:            z.array(unpaidDueSchema).min(1, "Select at least one due"),
  type:            z.string().default("bulk"),
  referenceId:     z.string().default("bulk_transaction"),
}).superRefine((values, ctx) => {
  if (values.paymentMethod === "gcash") {
    if (!values.senderNumber || !/^([+]?63|0)9\d{9}$/.test(values.senderNumber)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["senderNumber"],
        message: "A valid sender number is required for GCash payments.",
      });
    }
    if (!values.referenceNumber) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["referenceNumber"],
        message: "Reference number is required for GCash payments.",
      });
    }
  }
  if (values.paymentMethod === "bank_transfer") {
    if (!values.referenceNumber) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["referenceNumber"],
        message: "Reference number is required for bank transfer payments.",
      });
    }
  }
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = submitPaymentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message ?? "Invalid request payload.",
          issues: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const payload = parsed.data;

    if (payload.dues.length === 0) {
      return NextResponse.json(
        { success: false, error: "At least one due must be selected for payment." },
        { status: 400 }
      );
    }

    const now = FieldValue.serverTimestamp();

    // Unfiltered, so a retired student is told WHY they cannot pay rather than
    // being reported as non-existent — verification already lets them in to
    // read their history.
    const userSnapshot = await adminDb
      .collection("users")
      .where("studentId", "==", payload.studentId)
      .get();

    if (userSnapshot.empty) {
      return NextResponse.json(
        { success: false, error: "Student record not found." },
        { status: 404 }
      );
    }

    const userDoc =
      userSnapshot.docs.find((doc) => doc.data().isDeleted !== true) ??
      userSnapshot.docs[0];

    // Retired students (isDeleted === true) are not enrolled for the current
    // active term, so they may settle dues from PAST terms only. Active-term
    // dues are rejected below against the authoritative Firestore records.
    const isRetiredStudent = userDoc.data().isDeleted === true;
    const userId = userDoc.id;

    // The client filters methods for display, but a saved draft or a direct
    // request must also be checked against the current organization settings.
    const orgDoc = await adminDb.collection("organizations").doc(payload.orgId).get();
    const orgData = orgDoc.data();

    if (orgData?.isAcceptingPayments === false) {
      return NextResponse.json(
        {
          success: false,
          error: "This organization has temporarily disabled online payment submissions.",
        },
        { status: 403 }
      );
    }

    if (
      payload.paymentMethod !== "cash" &&
      !availableOnlinePaymentMethods(orgData).includes(payload.paymentMethod)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "This payment method is not currently available for the organization. Refresh the page and choose an available method.",
        },
        { status: 409 }
      );
    }

    // Keep the bank destination configured at submission time on the payment.
    // Later edits to the organization must not erase this historical detail.
    const bankDestination = payload.paymentMethod === "bank_transfer"
      ? {
          orgBankName: configuredPaymentDetail(orgData?.orgBankName),
          orgBankAccountNumber: configuredPaymentDetail(orgData?.orgBankAccountNumber),
          orgBankAccountName: configuredPaymentDetail(orgData?.orgBankAccountName),
        }
      : {};

    const feeIds = payload.dues.filter(d => d.paymentType === "fees").map(d => d.refId);
    const fineDues = payload.dues.filter(d => d.paymentType === "fines");
    const fineItemIds = fineDues.map(d => d.refId);

    if (fineDues.some(d => !d.parentFineId.trim())) {
      return NextResponse.json(
        { success: false, error: "Parent fine reference is required for fine payments." },
        { status: 400 }
      );
    }

    const uniqueParentFineIds = Array.from(new Set(fineDues.map(d => d.parentFineId)));
    const termKey = (ay: unknown, sem: unknown) =>
      `${String(ay ?? "").trim()}::${String(sem ?? "").trim()}`;

    const [blockedIds, activeTermsSnap, feeDocs, fineDocs, fineItemDocs] = await Promise.all([
      checkForBlockedDues(feeIds, fineItemIds),
      isRetiredStudent
        ? adminDb.collection("terms").where("isActive", "==", true).get()
        : Promise.resolve(null),
      feeIds.length > 0
        ? Promise.all(feeIds.map(id => adminDb.collection("fees").doc(id).get()))
        : Promise.resolve([]),
      uniqueParentFineIds.length > 0
        ? Promise.all(uniqueParentFineIds.map(id => adminDb.collection("fines").doc(id).get()))
        : Promise.resolve([]),
      fineDues.length > 0
        ? Promise.all(
            fineDues.map(d =>
              adminDb
                .collection("fines")
                .doc(d.parentFineId)
                .collection("fineItems")
                .doc(d.refId)
                .get()
            )
          )
        : Promise.resolve([]),
    ]);

    if (blockedIds.fees.length > 0 || blockedIds.fines.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Some selected dues already have a pending or verified payment submission.",
          blocked: blockedIds,
        },
        { status: 409 }
      );
    }

    const activeTermKeys = new Set(
      (activeTermsSnap?.docs ?? []).map((doc) => {
        const data = doc.data();
        return termKey(data.AY, data.semester);
      })
    );

    const feeDocsById = new Map<string, FirebaseFirestore.DocumentData>();
    for (const feeDoc of feeDocs) {
      if (feeDoc.exists) {
        feeDocsById.set(feeDoc.id, feeDoc.data()!);
      }
    }

    const fineDocsById = new Map<string, FirebaseFirestore.DocumentData>();
    for (const fineDoc of fineDocs) {
      if (fineDoc.exists) {
        fineDocsById.set(fineDoc.id, fineDoc.data()!);
      }
    }

    const fineItemDocsByKey = new Map<string, FirebaseFirestore.DocumentData>();
    fineDues.forEach((due, idx) => {
      const snap = fineItemDocs[idx];
      if (snap?.exists) {
        fineItemDocsByKey.set(`${due.parentFineId}/${due.refId}`, snap.data()!);
      }
    });

    type ResolvedDue = (typeof payload.dues)[number] & {
      academicYear: string;
      semester: string;
      ownerUserId: string;
    };

    const resolvedDues: ResolvedDue[] = [];
    const blockedFineItemIds: string[] = [];

    for (const due of payload.dues) {
      if (due.paymentType === "fees") {
        const feeData = feeDocsById.get(due.refId);
        if (!feeData || feeData.isArchived === true) {
          return NextResponse.json(
            {
              success: false,
              error: "One or more selected fees are archived or no longer available for payment.",
            },
            { status: 409 }
          );
        }
        if (
          (feeData.studentId && feeData.studentId !== payload.studentId) ||
          (feeData.orgId && feeData.orgId !== payload.orgId)
        ) {
          return NextResponse.json(
            {
              success: false,
              error: "One or more selected fees do not belong to this student or organization.",
            },
            { status: 403 }
          );
        }

        const recordAY = String(feeData.academicYear ?? due.academicYear).trim();
        const recordSemester = String(feeData.semester ?? due.semester).trim();
        if (
          isRetiredStudent &&
          (activeTermKeys.has(termKey(recordAY, recordSemester)) ||
            activeTermKeys.has(termKey(due.academicYear, due.semester)))
        ) {
          return NextResponse.json(
            {
              success: false,
              error:
                "You are not enrolled for the current term. Payments can only be submitted for dues from past terms.",
            },
            { status: 403 }
          );
        }

        resolvedDues.push({
          ...due,
          academicYear: recordAY,
          semester: recordSemester,
          ownerUserId: typeof feeData.userId === "string" && feeData.userId ? feeData.userId : userId,
        });
      } else {
        const fineData = fineDocsById.get(due.parentFineId);
        const fineItemData = fineItemDocsByKey.get(`${due.parentFineId}/${due.refId}`);
        if (
          !fineData ||
          fineData.isArchived === true ||
          fineData.metadata?.isArchived === true ||
          !fineItemData ||
          fineItemData.isArchived === true ||
          fineItemData.metadata?.isArchived === true
        ) {
          return NextResponse.json(
            {
              success: false,
              error: "One or more selected fine items are archived or no longer available for payment.",
            },
            { status: 409 }
          );
        }
        if (
          (fineData.studentId && fineData.studentId !== payload.studentId) ||
          (fineData.orgId && fineData.orgId !== payload.orgId)
        ) {
          return NextResponse.json(
            {
              success: false,
              error: "One or more selected fines do not belong to this student or organization.",
            },
            { status: 403 }
          );
        }
        if (
          fineItemData.isPaid === true ||
          fineItemData.isWaived === true ||
          fineItemData.isPending === true
        ) {
          blockedFineItemIds.push(due.refId);
          continue;
        }

        const recordAY = String(
          fineItemData.academicYear ?? fineData.academicYear ?? due.academicYear
        ).trim();
        const recordSemester = String(
          fineItemData.semester ?? fineData.semester ?? due.semester
        ).trim();
        if (
          isRetiredStudent &&
          (activeTermKeys.has(termKey(recordAY, recordSemester)) ||
            activeTermKeys.has(termKey(due.academicYear, due.semester)))
        ) {
          return NextResponse.json(
            {
              success: false,
              error:
                "You are not enrolled for the current term. Payments can only be submitted for dues from past terms.",
            },
            { status: 403 }
          );
        }

        resolvedDues.push({
          ...due,
          academicYear: recordAY,
          semester: recordSemester,
          ownerUserId: typeof fineData.userId === "string" && fineData.userId ? fineData.userId : userId,
        });
      }
    }

    if (blockedFineItemIds.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Some selected dues already have a pending or verified payment submission.",
          blocked: { fees: [], fines: blockedFineItemIds },
        },
        { status: 409 }
      );
    }

    const batch = adminDb.batch();
    const proofRef = adminDb.collection("proofOfPayments").doc();
    const itemKeys: string[] = [];
    const items: object[] = [];
    // Every term touched by this submission. `clearanceId` used to be a single
    // variable reassigned on each pass, so when dues spanned two terms the
    // per-due `blockingItems` writes landed correctly but the parent
    // `status: "pending"` only reached whichever term happened to come last.
    const clearanceIds = new Set<string>();

    for (const due of resolvedDues) {
      const parentId = due.paymentType === "fines" ? due.parentFineId : due.refId;

      const historyRef = adminDb
        .collection(due.paymentType).doc(parentId)
        .collection("paymentHistory").doc();

      batch.set(historyRef, {
        paymentNumber:   now, 
        amount:          due.amount,
        paymentMethod:   payload.paymentMethod,
        paymentProofId:  proofRef.id,
        paymentType:     due.paymentType,
        gcashReference:  payload.referenceNumber ?? null,
        referenceNumber: payload.referenceNumber ?? "",
        senderNumber:    payload.senderNumber    ?? "",
        ...bankDestination,
        imageUrl:        payload.imageUrl        ?? "",
        status:          "pending",
        paidAt:          now,
        verifiedBy:      null,
        verifiedByName:  null,
        verifiedAt:      null,
        rejectionReason: null,
        notes:           payload.notes ?? `Online payment of ${due.amount} recorded for ${due.paymentType}`,
        metadata:        { source: "public_payment_portal", submittedBy: "student" },
        createdAt:       now,
      });

      const updatedAtField = due.paymentType === "fines" ? "metadata.updatedAt" : "updatedAt";
      batch.set(adminDb.collection(due.paymentType).doc(parentId), {
        status:           "pending",
        [updatedAtField]: now,
      }, { merge: true });

      const termSuffix = `:${due.academicYear}-${due.semester}`.replace(/\s/g, '_');
      const clearanceId = `${due.ownerUserId}${payload.orgId}${termSuffix}`;
      clearanceIds.add(clearanceId);

      batch.set(adminDb.collection("clearanceStatus").doc(clearanceId), {
        blockingItems: {
          [due.refId]: {
            pendingReview: true,
          },
        },
      }, {
        mergeFields: [
          new FieldPath("blockingItems", due.refId, "pendingReview"),
        ],
      });

      if (due.paymentType === "fines") {
        batch.set(adminDb.collection("fines").doc(due.parentFineId).collection("fineItems").doc(due.refId), {
          isPending: true,
        }, { merge: true });
      }

      items.push({
        refId:        due.refId,
        title:        due.title,
        amount:       due.amount,
        paymentType:  due.paymentType,
        parentFineId: due.paymentType === "fines" ? due.parentFineId : "",
        historyId:    historyRef.id,
        academicYear: due.academicYear,
        semester:     due.semester,
      });

      if (due.paymentType === "fees") {
        const feeItemId = feeDocsById.get(due.refId)?.feeItemId;
        if (feeItemId) {
          itemKeys.push(feeItemId);
        }
      } else if (due.paymentType === "fines") {
        itemKeys.push(due.parentFineId);
      }
    }

    const proofUserId = resolvedDues[0]?.ownerUserId ?? userId;

    batch.set(proofRef, {
      orgId:           payload.orgId,
      academicYear:    resolvedDues[0]?.academicYear ?? payload.dues[0]?.academicYear ?? "2025-2026",
      semester:        resolvedDues[0]?.semester ?? payload.dues[0]?.semester ?? "2nd",
      userId:          proofUserId,
      userName:        payload.userName,
      studentId:       payload.studentId,
      paymentType:     payload.type,
      paymentMethod:   payload.paymentMethod,
      referenceId:     payload.referenceId,
      referenceNumber: payload.referenceNumber ?? "",
      senderNumber:    payload.senderNumber    ?? "",
      ...bankDestination,
      amount:          payload.amount,
      isArchived:      false,
      imageUrl:        payload.imageUrl        ?? "",
      status:          "pending",
      submittedAt:     now,
      rejectionReason: "",
      notes:           payload.notes ?? "Public payment portal submission.",
      verifiedBy:      null,
      verifiedByName:  null,
      verifiedAt:      null,
      updatedAt:       now,
      metadata: {
        source:      "public_payment_portal",
        submittedBy: "student",
        items,
      },
      itemKeys,
    });

    // One write per term touched, not just the last one. `recalculateClearanceStatus`
    // on the admin side recomputes this from blockingItems, so "pending" here
    // matches the vocabulary it already uses ('cleared' | 'pending' | 'not_cleared').
    for (const clearanceId of clearanceIds) {
      batch.set(adminDb.collection("clearanceStatus").doc(clearanceId), {
        status: "pending",
      }, { merge: true });
    }

    await batch.commit();

    return NextResponse.json({
      success: true,
      message: "Payment submitted successfully.",
      proofId: proofRef.id,
    });

  } catch (error) {
    console.error("Error submitting payment:", error);
    return NextResponse.json(
      { success: false, error: "Failed to submit payment. Please try again." },
      { status: 500 }
    );
  }
}

/** Settled in the admin apps' vocabulary — see student-dues for the full set. */
const SETTLED_RECORD_STATUSES = new Set(["paid", "waived"]);

async function checkForBlockedDues(feeIds: string[], fineIds: string[]) {
  /**
   * A record is blocked while a submission is awaiting review, or once it is
   * fully settled.
   *
   * "verified" used to block on its own, which made partial payments
   * impossible: the admin's `approvePaymentTransaction` marks a fee "partial"
   * and leaves a real balance, but the verified log from that first instalment
   * then blocked every attempt to clear the remainder. Settlement is now read
   * from the record itself — the balance the admin maintains — so a part-paid
   * fee stays payable while a fully paid one is still refused.
   */
  const isBlocked = async (col: string, docId: string) => {
    const [pendingSnap, recordSnap] = await Promise.all([
      adminDb
        .collection(col).doc(docId)
        .collection("paymentHistory")
        .where("status", "==", "pending")
        .limit(1)
        .get(),
      adminDb.collection(col).doc(docId).get(),
    ]);

    if (!pendingSnap.empty) return docId;

    const record = recordSnap.data();
    if (!record) return null;

    const balance = record.balance;
    const settled =
      SETTLED_RECORD_STATUSES.has(String(record.status)) ||
      (typeof balance === "number" && balance <= 0);

    return settled ? docId : null;
  };

  const [blockedFees, blockedFines] = await Promise.all([
    Promise.all(feeIds.map(id => isBlocked("fees",  id))),
    Promise.all(fineIds.map(id => isBlocked("fines", id))),
  ]);

  return {
    fees:  blockedFees.filter(Boolean)  as string[],
    fines: blockedFines.filter(Boolean) as string[],
  };
}
