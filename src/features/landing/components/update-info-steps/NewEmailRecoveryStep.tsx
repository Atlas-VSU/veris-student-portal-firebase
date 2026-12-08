"use client";

import { AlertTriangle, ChevronLeft, Loader2, Mail, MailQuestion, ShieldCheck } from "lucide-react";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RecaptchaSection } from "@/features/self-register/components/RecaptchaSection";

interface NewEmailRecoveryStepProps {
  studentName: string;
  hasValidEmail: boolean;
  emailIssue: "missing" | "malformed" | null;
  maskedEmail: string;
  newEmail: string;
  confirmNewEmail: string;
  error: string | null;
  isSending: boolean;
  recaptchaVerified: boolean;
  onNewEmailChange: (value: string) => void;
  onConfirmNewEmailChange: (value: string) => void;
  onRecaptchaVerify: (token: string) => void;
  onRecaptchaExpire: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onBack: () => void;
}

export function NewEmailRecoveryStep({
  studentName,
  hasValidEmail,
  emailIssue,
  maskedEmail,
  newEmail,
  confirmNewEmail,
  error,
  isSending,
  recaptchaVerified,
  onNewEmailChange,
  onConfirmNewEmailChange,
  onRecaptchaVerify,
  onRecaptchaExpire,
  onSubmit,
  onBack,
}: NewEmailRecoveryStepProps) {
  return (
    <>
      <DialogHeader className="items-center text-center">
        <div className="w-14 h-14 rounded-full bg-amber-100 flex items-center justify-center mb-3">
          <MailQuestion className="w-7 h-7 text-amber-700" />
        </div>
        <DialogTitle className="text-2xl font-bold font-serif text-foreground">
          Use a Different Email
        </DialogTitle>
        <DialogDescription className="text-muted-foreground text-sm max-w-sm">
          {studentName ? `Hi, ${studentName}. ` : ""}
          Enter an active email address you can open right now.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4 mt-5">
        {!hasValidEmail && (
          <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              {emailIssue === "malformed" ? (
                <>
                  Your stored email (
                  <span className="font-mono font-semibold">{maskedEmail}</span>) appears invalid
                  and cannot receive messages. Please verify an active email below.
                </>
              ) : (
                "No email address is currently registered on your student record. Please verify an active email below."
              )}
            </span>
          </div>
        )}

        <div className="flex items-start gap-2.5 rounded-xl bg-primary/5 border border-primary/15 p-3 text-xs text-muted-foreground">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-primary" />
          <span>
            For your security, after clicking the link sent to your new email, you will be asked
            to upload your{" "}
            <strong className="text-foreground">Certificate of Registration (COR)</strong> for
            officer approval before any changes take effect.
          </span>
        </div>

        <div className="space-y-2">
          <Label htmlFor="veris-new-email" className="text-foreground font-bold text-sm">
            New Email Address
          </Label>
          <Input
            id="veris-new-email"
            type="email"
            placeholder="your.email@gmail.com"
            value={newEmail}
            onChange={(e) => onNewEmailChange(e.target.value)}
            disabled={isSending}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="veris-confirm-new-email" className="text-foreground font-bold text-sm">
            Confirm New Email Address
          </Label>
          <Input
            id="veris-confirm-new-email"
            type="email"
            placeholder="Re-enter your email address"
            value={confirmNewEmail}
            onChange={(e) => onConfirmNewEmailChange(e.target.value)}
            disabled={isSending}
          />
        </div>

        <RecaptchaSection onVerify={onRecaptchaVerify} onExpire={onRecaptchaExpire} />

        {error && (
          <p className="text-xs text-destructive rounded-[1rem] bg-destructive/10 border border-destructive/20 px-3 py-2.5 font-medium">
            {error}
          </p>
        )}

        <div className="flex flex-col gap-2.5 pt-2">
          <Button type="submit" disabled={isSending || !recaptchaVerified} className="w-full">
            {isSending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Sending Verification Link…
              </>
            ) : (
              <>
                <Mail className="w-4 h-4 mr-2" />
                Send Verification Link
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            disabled={isSending}
            className="w-full"
          >
            <ChevronLeft className="w-4 h-4 mr-1" />
            Back
          </Button>
        </div>
      </form>
    </>
  );
}
