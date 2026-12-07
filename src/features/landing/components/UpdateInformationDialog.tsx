"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { isStrictValidEmail, normalizeEmail } from "@/lib/email-validation";
import {
  VerifyIdentityStep,
  VerifyFormData,
  ProgramOption,
} from "./update-info-steps/VerifyIdentityStep";
import { ConfirmEmailStep } from "./update-info-steps/ConfirmEmailStep";
import { NewEmailRecoveryStep } from "./update-info-steps/NewEmailRecoveryStep";
import { LinkSentStep } from "./update-info-steps/LinkSentStep";

interface UpdateInformationDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

const FALLBACK_PROGRAMS: ProgramOption[] = [
  { value: "bscs", label: "Bachelor of Science in Computer Science" },
  { value: "bsit", label: "Bachelor of Science in Information Technology" },
];

const verifySchema = z.object({
  studentId: z
    .string()
    .min(1, "Student ID is required")
    .regex(/^\d{2}-\d-\d{5}$/, "Format: XX-X-XXXXX (e.g. 25-1-12345)"),
  programId: z.string().min(1, "Please select your program"),
});

type Step = "verify" | "email" | "new-email" | "sent";

export function UpdateInformationDialog({
  isOpen,
  onOpenChange,
}: UpdateInformationDialogProps) {
  const [step, setStep] = useState<Step>("verify");
  const [programs, setPrograms] = useState<ProgramOption[]>(FALLBACK_PROGRAMS);
  const [isLoadingPrograms, setIsLoadingPrograms] = useState(true);
  const [programLoadError, setProgramLoadError] = useState<string | null>(null);

  // Step 1
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifiedStudentId, setVerifiedStudentId] = useState("");
  const [verifiedProgramId, setVerifiedProgramId] = useState("");
  const [verifiedStudentName, setVerifiedStudentName] = useState("");

  // Step 2 (Email confirmation & recovery)
  const [maskedEmail, setMaskedEmail] = useState("");
  const [hasValidEmail, setHasValidEmail] = useState(true);
  const [emailIssue, setEmailIssue] = useState<"missing" | "malformed" | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [confirmNewEmail, setConfirmNewEmail] = useState("");
  const [newEmailError, setNewEmailError] = useState<string | null>(null);
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sentToDisplay, setSentToDisplay] = useState("");
  const [sentIsEmailChange, setSentIsEmailChange] = useState(false);

  const recaptchaConfigured = Boolean(process.env.NEXT_PUBLIC_RECAPTCHA_V2_SITE_KEY);
  const recaptchaVerified = recaptchaConfigured ? Boolean(recaptchaToken) : true;

  const form = useForm<VerifyFormData>({
    resolver: zodResolver(verifySchema),
    defaultValues: { studentId: "", programId: "" },
  });

  useEffect(() => {
    if (!isOpen) return;
    const load = async () => {
      setIsLoadingPrograms(true);
      setProgramLoadError(null);
      try {
        const res = await fetch("/api/programs");
        const data = await res.json();
        if (!res.ok || !data.success || !Array.isArray(data.programs)) {
          throw new Error(data.error || "Failed to load programs.");
        }
        const mapped: ProgramOption[] = data.programs
          .map((p: { id: string; name?: string; shortName?: string; acronym?: string }) => ({
            value: p.id,
            label: p.name || p.shortName || p.acronym || p.id,
          }))
          .sort((a: ProgramOption, b: ProgramOption) => a.label.localeCompare(b.label));
        if (mapped.length > 0) setPrograms(mapped);
      } catch {
        setProgramLoadError("Unable to load live programs. Using fallback list.");
        setPrograms(FALLBACK_PROGRAMS);
      } finally {
        setIsLoadingPrograms(false);
      }
    };
    void load();
  }, [isOpen]);

  const resetRecoveryState = () => {
    setNewEmail("");
    setConfirmNewEmail("");
    setNewEmailError(null);
    setRecaptchaToken(null);
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setStep("verify");
      setVerifyError(null);
      setVerifiedStudentId("");
      setVerifiedProgramId("");
      setVerifiedStudentName("");
      setMaskedEmail("");
      setHasValidEmail(true);
      setEmailIssue(null);
      setSentToDisplay("");
      setSentIsEmailChange(false);
      resetRecoveryState();
      form.reset();
    }
    onOpenChange(open);
  };

  const onVerifySubmit = async (data: VerifyFormData) => {
    setVerifyError(null);
    setIsVerifying(true);
    try {
      const res = await fetch("/api/verify-student", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: data.studentId.trim(), program: data.programId }),
      });
      const result = await res.json();
      if (!res.ok || !result.success) {
        throw new Error(result.error || "Unable to verify student.");
      }
      if (result.student?.isArchived) {
        throw new Error(
          "This student record is archived (not currently enrolled) and cannot be updated online. Please contact your organization officer."
        );
      }

      const validEmail = Boolean(result.student?.hasValidEmail);
      setVerifiedStudentId(data.studentId.trim());
      setVerifiedProgramId(data.programId);
      setVerifiedStudentName(result.student?.name ?? "");
      setMaskedEmail(result.student?.maskedEmail ?? "");
      setHasValidEmail(validEmail);
      setEmailIssue((result.student?.emailIssue ?? null) as "missing" | "malformed" | null);
      resetRecoveryState();
      setStep(validEmail ? "email" : "new-email");
    } catch (err: unknown) {
      setVerifyError(err instanceof Error ? err.message : "Verification failed. Please try again.");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleSendRegisteredLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    try {
      const res = await fetch("/api/send-update-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: verifiedStudentId,
          programId: verifiedProgramId,
          mode: "registered",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send link.");
      setSentToDisplay(maskedEmail);
      setSentIsEmailChange(false);
      toast.success("Update link sent!");
      setStep("sent");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setIsSending(false);
    }
  };

  const handleSendNewEmailLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewEmailError(null);

    const trimmed = newEmail.trim();
    const trimmedConfirm = confirmNewEmail.trim();

    if (!isStrictValidEmail(trimmed)) {
      setNewEmailError(
        "Please enter a valid email address (check for typos like extra dots or spaces)."
      );
      return;
    }
    if (normalizeEmail(trimmed) !== normalizeEmail(trimmedConfirm)) {
      setNewEmailError("Email addresses do not match. Please re-check both fields.");
      return;
    }
    if (recaptchaConfigured && !recaptchaToken) {
      setNewEmailError("Please complete the reCAPTCHA verification.");
      return;
    }

    setIsSending(true);
    try {
      const res = await fetch("/api/send-update-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentId: verifiedStudentId,
          programId: verifiedProgramId,
          mode: "new_email",
          newEmail: trimmed,
          recaptchaToken: recaptchaToken ?? "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send verification link.");

      setSentToDisplay(trimmed);
      setSentIsEmailChange(Boolean(data.isEmailChange ?? data.mode === "new_email"));
      toast.success("Verification link sent!");
      setStep("sent");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong. Please try again.";
      setNewEmailError(msg);
      toast.error(msg);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto bg-card text-foreground border border-border/50 rounded-[2rem] p-8 shadow-float">
        {step === "verify" && (
          <VerifyIdentityStep
            form={form}
            programs={programs}
            isLoadingPrograms={isLoadingPrograms}
            programLoadError={programLoadError}
            isVerifying={isVerifying}
            verifyError={verifyError}
            onSubmit={onVerifySubmit}
            onCancel={() => handleOpenChange(false)}
          />
        )}

        {step === "email" && (
          <ConfirmEmailStep
            studentName={verifiedStudentName}
            maskedEmail={maskedEmail}
            isSending={isSending}
            onConfirmSend={handleSendRegisteredLink}
            onUseDifferentEmail={() => {
              resetRecoveryState();
              setStep("new-email");
            }}
            onBack={() => setStep("verify")}
          />
        )}

        {step === "new-email" && (
          <NewEmailRecoveryStep
            studentName={verifiedStudentName}
            hasValidEmail={hasValidEmail}
            emailIssue={emailIssue}
            maskedEmail={maskedEmail}
            newEmail={newEmail}
            confirmNewEmail={confirmNewEmail}
            error={newEmailError}
            isSending={isSending}
            recaptchaVerified={recaptchaVerified}
            onNewEmailChange={(v) => {
              setNewEmail(v);
              if (newEmailError) setNewEmailError(null);
            }}
            onConfirmNewEmailChange={(v) => {
              setConfirmNewEmail(v);
              if (newEmailError) setNewEmailError(null);
            }}
            onRecaptchaVerify={(t) => {
              setRecaptchaToken(t);
              if (newEmailError) setNewEmailError(null);
            }}
            onRecaptchaExpire={() => setRecaptchaToken(null)}
            onSubmit={handleSendNewEmailLink}
            onBack={() => setStep(hasValidEmail ? "email" : "verify")}
          />
        )}

        {step === "sent" && (
          <LinkSentStep
            sentToDisplay={sentToDisplay}
            isEmailChange={sentIsEmailChange}
            onClose={() => handleOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
