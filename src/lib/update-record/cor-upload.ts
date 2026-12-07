import { Storage } from "firebase-admin/storage";

const ALLOWED_COR_TYPES = ["application/pdf", "image/png", "image/jpeg"] as const;
const MAX_COR_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function hasValidCorMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === "application/pdf") {
    return (
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46
    );
  }
  if (mimeType === "image/png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  return false;
}

/**
 * Validates and uploads a student's COR privately to Firebase Storage.
 * Served to authenticated officers via short-lived signed URLs.
 */
export async function uploadPrivateCOR(
  adminStorage: Storage,
  corFile: File,
  studentId: string
): Promise<{ storagePath: string; contentType: string }> {
  if (!ALLOWED_COR_TYPES.includes(corFile.type as (typeof ALLOWED_COR_TYPES)[number])) {
    throw new Error("COR must be a PDF, PNG, or JPG file.");
  }
  if (corFile.size <= 0 || corFile.size > MAX_COR_SIZE_BYTES) {
    throw new Error("COR file must be smaller than 5 MB.");
  }

  const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!bucketName) {
    throw new Error("NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET is not configured.");
  }

  const buffer = Buffer.from(await corFile.arrayBuffer());
  if (!hasValidCorMagicBytes(buffer, corFile.type)) {
    throw new Error("Uploaded file contents do not match a valid PDF, PNG, or JPG.");
  }

  const ext =
    corFile.type === "application/pdf"
      ? "pdf"
      : corFile.type === "image/png"
        ? "png"
        : "jpg";
  const storagePath = `cor-uploads/record-updates/${studentId}/${Date.now()}.${ext}`;

  const bucket = adminStorage.bucket(bucketName);
  await bucket.file(storagePath).save(buffer, {
    metadata: {
      contentType: corFile.type,
      metadata: {
        source: "record_update_request",
        studentId,
      },
    },
  });

  return { storagePath, contentType: corFile.type };
}
