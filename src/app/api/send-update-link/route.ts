import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { adminDb } from "@/firebase/firebase-admin.config";
import { FieldValue } from "firebase-admin/firestore";
import { sendUpdateLinkEmail } from "@/lib/email";
import { isStrictValidEmail, normalizeEmail } from "@/lib/email-validation";
import {
  checkUpdateTokenRateLimits,
  hasPendingUpdateRequest,
  isEmailTakenByAnotherActiveUser,
  verifyRecaptchaToken,
} from "@/lib/update-record/server-helpers";

const schema = z.object({
  studentId: z
    .string()
    .min(1, "Student ID is required")
    .regex(/^\d{2}-\d-\d{5}$/, "Invalid student ID format"),
  programId: z.string().min(1, "Program is required"),
  mode: z.enum(["registered", "new_email"]).default("registered"),
  newEmail: z.string().optional(),
  recaptchaToken: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = schema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? "Invalid request." },
        { status: 400 }
      );
    }

    const { studentId, programId, mode: requestedMode, newEmail, recaptchaToken } = parsed.data;

    const userSnap = await adminDb
      .collection("users")
      .where("studentId", "==", studentId)
      .where("isDeleted", "==", false)
      .limit(1)
      .get();

    if (userSnap.empty) {
      return NextResponse.json(
        { success: false, error: "Student record not found." },
        { status: 404 }
      );
    }

    const userDoc = userSnap.docs[0];
    const userData = userDoc.data();

    if (userData.status !== "approved") {
      return NextResponse.json(
        { success: false, error: "Your account is not yet approved." },
        { status: 403 }
      );
    }

    if (userData.programId !== programId) {
      return NextResponse.json(
        { success: false, error: "Student ID and program do not match our records." },
        { status: 404 }
      );
    }

    const storedEmail = typeof userData.email === "string" ? userData.email.trim() : "";
    const storedEmailIsValid = isStrictValidEmail(storedEmail);

    let effectiveMode: "registered" | "new_email" = requestedMode;
    let targetEmail = storedEmail;

    if (requestedMode === "registered") {
      if (!storedEmail) {
        return NextResponse.json(
          {
            success: false,
            error:
              "No email address is registered for this student record. Please use the email recovery option instead.",
          },
          { status: 400 }
        );
      }
      if (!storedEmailIsValid) {
        return NextResponse.json(
          {
            success: false,
            error:
              "The email address on file appears malformed and cannot receive messages. Please verify a new email address instead.",
          },
          { status: 400 }
        );
      }
    } else {
      const recaptchaError = await verifyRecaptchaToken(recaptchaToken);
      if (recaptchaError) {
        return NextResponse.json({ success: false, error: recaptchaError }, { status: 400 });
      }

      const trimmedNewEmail = (newEmail ?? "").trim();
      if (!isStrictValidEmail(trimmedNewEmail)) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Please enter a valid email address (check for typos like extra dots or spaces).",
          },
          { status: 400 }
        );
      }

      const normalizedNewEmail = normalizeEmail(trimmedNewEmail);
      if (storedEmailIsValid && normalizeEmail(storedEmail) === normalizedNewEmail) {
        effectiveMode = "registered";
        targetEmail = storedEmail;
      } else {
        effectiveMode = "new_email";
        targetEmail = normalizedNewEmail;

        if (await isEmailTakenByAnotherActiveUser(adminDb, trimmedNewEmail, userDoc.id)) {
          return NextResponse.json(
            {
              success: false,
              error:
                "This email address is already registered to another student account. Please use a different email.",
            },
            { status: 409 }
          );
        }
      }
    }

    if (await hasPendingUpdateRequest(adminDb, userDoc.id)) {
      return NextResponse.json(
        {
          success: false,
          error:
            "You already have a pending record update request under review. Please wait for your organization officer to process it.",
        },
        { status: 409 }
      );
    }

    const isEmailChange = effectiveMode === "new_email";
    const requiresApproval = true;
    const rateLimitError = await checkUpdateTokenRateLimits(
      adminDb,
      studentId,
      targetEmail,
      isEmailChange
    );
    if (rateLimitError) {
      return NextResponse.json({ success: false, error: rateLimitError }, { status: 429 });
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await adminDb.collection("update_tokens").add({
      studentId,
      userId: userDoc.id,
      email: targetEmail,
      previousEmail: storedEmail || null,
      mode: effectiveMode,
      requiresApproval,
      token,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt,
      used: false,
    });

    const updateUrl = `${request.nextUrl.origin}/update-record?token=${token}`;
    const { mocked } = await sendUpdateLinkEmail(targetEmail, updateUrl, {
      isEmailChange,
    });

    return NextResponse.json(
      {
        success: true,
        mode: effectiveMode,
        isEmailChange,
        requiresApproval,
        message: mocked
          ? "Update link generated (logged to console for dev)."
          : isEmailChange
            ? "Verification link sent to your new email address."
            : "Update link sent to your email.",
        mocked: !!mocked,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("[POST /api/send-update-link]", error);
    return NextResponse.json(
      { success: false, error: "Failed to send update link. Please try again." },
      { status: 500 }
    );
  }
}
