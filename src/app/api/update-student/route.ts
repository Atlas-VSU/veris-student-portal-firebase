import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminDb, adminStorage } from "@/firebase/firebase-admin.config";
import { FieldValue } from "firebase-admin/firestore";
import { maskEmail, sendEmailChangeSecurityAlert } from "@/lib/email";
import { isStrictValidEmail, normalizeEmail } from "@/lib/email-validation";
import { uploadPrivateCOR } from "@/lib/update-record/cor-upload";
import {
  hasPendingUpdateRequest,
  isEmailTakenByAnotherActiveUser,
  verifyRecaptchaToken,
} from "@/lib/update-record/server-helpers";

const schema = z.object({
  token: z.string().min(1, "Token is required"),
  firstName: z.string().trim().min(2, "First name is required"),
  lastName: z.string().trim().min(2, "Last name is required"),
  programId: z.string().trim().min(1, "Program is required"),
  yearLevel: z.coerce.number().min(1).max(6),
  recaptchaToken: z.string().optional(),
});

async function parseUpdateRequestBody(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  let corFile: File | null = null;
  let rawPayload: Record<string, unknown>;

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    rawPayload = {
      token: (formData.get("token") as string | null)?.trim() ?? "",
      firstName: (formData.get("firstName") as string | null)?.trim() ?? "",
      lastName: (formData.get("lastName") as string | null)?.trim() ?? "",
      programId: (formData.get("programId") as string | null)?.trim() ?? "",
      yearLevel: formData.get("yearLevel"),
      recaptchaToken: (formData.get("recaptchaToken") as string | null) ?? undefined,
    };
    const fileEntry = formData.get("corFile");
    if (fileEntry instanceof File && fileEntry.size > 0) {
      corFile = fileEntry;
    }
  } else {
    rawPayload = await request.json();
  }

  return { rawPayload, corFile };
}

export async function POST(request: NextRequest) {
  try {
    const { rawPayload, corFile } = await parseUpdateRequestBody(request);
    const parsed = schema.safeParse(rawPayload);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? "Invalid request." },
        { status: 400 }
      );
    }

    const { token, firstName, lastName, programId, yearLevel, recaptchaToken } = parsed.data;

    const recaptchaError = await verifyRecaptchaToken(recaptchaToken);
    if (recaptchaError) {
      return NextResponse.json({ success: false, error: recaptchaError }, { status: 400 });
    }

    const tokenSnap = await adminDb
      .collection("update_tokens")
      .where("token", "==", token)
      .limit(1)
      .get();

    if (tokenSnap.empty) {
      return NextResponse.json(
        { success: false, error: "Invalid or expired update link." },
        { status: 404 }
      );
    }

    const tokenDoc = tokenSnap.docs[0];
    const tokenData = tokenDoc.data();

    if (tokenData.used) {
      return NextResponse.json(
        { success: false, error: "This update link has already been used." },
        { status: 400 }
      );
    }
    if (new Date() > tokenData.expiresAt.toDate()) {
      return NextResponse.json(
        { success: false, error: "This update link has expired." },
        { status: 400 }
      );
    }

    const programDoc = await adminDb.collection("programs").doc(programId).get();
    if (!programDoc.exists) {
      return NextResponse.json(
        { success: false, error: "Selected program not found." },
        { status: 404 }
      );
    }
    const facultyId: string = programDoc.data()!.facultyId;

    const userRef = adminDb.collection("users").doc(tokenData.userId);
    const tokenRef = adminDb.collection("update_tokens").doc(tokenDoc.id);
    const updateMode: "registered" | "new_email" =
      tokenData.mode === "new_email" ? "new_email" : "registered";

    // Both registered-email and new-email paths require a COR upload and officer approval
    if (!corFile) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Certificate of Registration (COR) upload is required to submit a record update request.",
        },
        { status: 400 }
      );
    }

    if (await isEmailTakenByAnotherActiveUser(adminDb, String(tokenData.email ?? ""), tokenData.userId)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "This email address is already registered to another student account. Please start over with a different email.",
        },
        { status: 409 }
      );
    }

    if (await hasPendingUpdateRequest(adminDb, tokenData.userId)) {
      return NextResponse.json(
        {
          success: false,
          error: "You already have a pending update request awaiting officer review.",
        },
        { status: 409 }
      );
    }

    let uploadedCor: { storagePath: string; contentType: string };
    try {
      uploadedCor = await uploadPrivateCOR(adminStorage, corFile, tokenData.studentId);
    } catch (uploadErr: unknown) {
      const msg = uploadErr instanceof Error ? uploadErr.message : "Failed to upload COR.";
      return NextResponse.json({ success: false, error: msg }, { status: 400 });
    }

    const { previousEmail } = await adminDb.runTransaction(async (tx) => {
      const [freshToken, freshUser] = await Promise.all([tx.get(tokenRef), tx.get(userRef)]);
      if (!freshToken.exists || freshToken.data()?.used) throw new Error("TOKEN_ALREADY_USED");
      if (!freshUser.exists) throw new Error("USER_NOT_FOUND");

      const existingUser = freshUser.data()!;
      const oldProgramId = String(existingUser.programId ?? "");
      const oldFacultyId = String(existingUser.facultyId ?? "");
      const oldEmail = typeof existingUser.email === "string" ? existingUser.email.trim() : "";
      const parsedOldYear = Number.parseInt(String(existingUser.yearLevel ?? ""), 10);
      const oldYearLevel =
        Number.isInteger(parsedOldYear) && parsedOldYear >= 1 && parsedOldYear <= 6
          ? parsedOldYear
          : 1;

      tx.set(adminDb.collection("record_update_requests").doc(), {
        userId: tokenData.userId,
        studentId: tokenData.studentId,
        updateMode,
        status: "pending",
        currentData: {
          firstName: existingUser.firstName ?? "",
          lastName: existingUser.lastName ?? "",
          email: oldEmail,
          programId: oldProgramId,
          facultyId: oldFacultyId,
          yearLevel: oldYearLevel,
        },
        requestedData: {
          firstName,
          lastName,
          email: tokenData.email,
          programId,
          facultyId,
          yearLevel,
        },
        affectedFacultyIds: Array.from(new Set([oldFacultyId, facultyId].filter(Boolean))),
        affectedProgramIds: Array.from(new Set([oldProgramId, programId].filter(Boolean))),
        corStoragePath: uploadedCor.storagePath,
        corContentType: uploadedCor.contentType,
        emailVerified: true,
        submittedAt: FieldValue.serverTimestamp(),
        reviewedAt: null,
        reviewedBy: null,
        reviewedByName: null,
        rejectionReason: null,
      });

      tx.update(tokenRef, { used: true, usedAt: FieldValue.serverTimestamp() });
      return { previousEmail: oldEmail };
    });

    const isEmailChange =
      Boolean(previousEmail) &&
      isStrictValidEmail(previousEmail) &&
      normalizeEmail(previousEmail) !== normalizeEmail(tokenData.email);

    if (isEmailChange) {
      try {
        await sendEmailChangeSecurityAlert(
          previousEmail,
          tokenData.studentId,
          maskEmail(String(tokenData.email))
        );
      } catch (alertErr) {
        console.warn("[POST /api/update-student] Failed to send old-email security alert:", alertErr);
      }
    }

    return NextResponse.json(
      {
        success: true,
        pendingReview: true,
        message:
          "Your update request has been submitted for officer review. You will be notified by email once it is processed.",
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    if (message === "TOKEN_ALREADY_USED") {
      return NextResponse.json(
        { success: false, error: "This update link has already been used." },
        { status: 400 }
      );
    }
    if (message === "USER_NOT_FOUND") {
      return NextResponse.json(
        { success: false, error: "Student record not found." },
        { status: 404 }
      );
    }
    console.error("[POST /api/update-student]", error);
    return NextResponse.json(
      { success: false, error: "Failed to submit update request. Please try again." },
      { status: 500 }
    );
  }
}
