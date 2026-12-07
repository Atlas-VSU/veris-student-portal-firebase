import { Firestore } from "firebase-admin/firestore";
import { normalizeEmail } from "@/lib/email-validation";

export async function verifyRecaptchaToken(
  recaptchaToken?: string
): Promise<string | null> {
  const recaptchaSecret = process.env.RECAPTCHA_V2_SECRET_KEY;
  if (!recaptchaSecret) return null;

  if (!recaptchaToken) {
    return "reCAPTCHA verification is required.";
  }

  const verifyRes = await fetch("https://www.google.com/recaptcha/api/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret: recaptchaSecret, response: recaptchaToken }),
  });
  const verifyData = await verifyRes.json();
  if (!verifyData.success) {
    return "reCAPTCHA verification failed. Please try again.";
  }
  return null;
}

export async function isEmailTakenByAnotherActiveUser(
  adminDb: Firestore,
  rawEmail: string,
  excludeUserId: string
): Promise<boolean> {
  const normalized = normalizeEmail(rawEmail);
  const candidates = Array.from(new Set([normalized, rawEmail.trim()].filter(Boolean)));
  const snaps = await Promise.all(
    candidates.map((candidate) =>
      adminDb
        .collection("users")
        .where("email", "==", candidate)
        .where("isDeleted", "==", false)
        .limit(5)
        .get()
    )
  );

  for (const snap of snaps) {
    for (const doc of snap.docs) {
      if (doc.id !== excludeUserId) return true;
    }
  }
  return false;
}

export async function hasPendingUpdateRequest(
  adminDb: Firestore,
  userId: string
): Promise<boolean> {
  const snap = await adminDb
    .collection("record_update_requests")
    .where("userId", "==", userId)
    .where("status", "==", "pending")
    .limit(1)
    .get();
  return !snap.empty;
}

export async function checkUpdateTokenRateLimits(
  adminDb: Firestore,
  studentId: string,
  targetEmail: string,
  isNewEmailMode: boolean
): Promise<string | null> {
  const nowMs = Date.now();
  const twoMinutesAgo = new Date(nowMs - 2 * 60 * 1000);
  const oneDayAgo = new Date(nowMs - 24 * 60 * 60 * 1000);

  const recentStudentSnap = await adminDb
    .collection("update_tokens")
    .where("studentId", "==", studentId)
    .get();

  const hasRecentStudentToken = recentStudentSnap.docs.some((doc) => {
    const data = doc.data();
    return Boolean(data.createdAt && data.createdAt.toDate() >= twoMinutesAgo);
  });

  if (hasRecentStudentToken) {
    return "An update link was recently sent. Please check your email or wait 2 minutes before requesting a new one.";
  }

  if (!isNewEmailMode) return null;

  const dailyNewEmailCount = recentStudentSnap.docs.filter((doc) => {
    const data = doc.data();
    return Boolean(
      data.createdAt &&
        data.mode === "new_email" &&
        data.createdAt.toDate() >= oneDayAgo
    );
  }).length;

  if (dailyNewEmailCount >= 5) {
    return "You have reached the daily limit for email recovery links. Please try again tomorrow or contact your organization officer.";
  }

  const recentEmailSnap = await adminDb
    .collection("update_tokens")
    .where("email", "==", targetEmail)
    .get();

  const hasRecentEmailToken = recentEmailSnap.docs.some((doc) => {
    const data = doc.data();
    return Boolean(data.createdAt && data.createdAt.toDate() >= twoMinutesAgo);
  });

  if (hasRecentEmailToken) {
    return "A verification link was recently sent to this email address. Please wait 2 minutes before trying again.";
  }

  return null;
}
