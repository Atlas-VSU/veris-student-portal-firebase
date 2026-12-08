"use client";

import { CheckCircle } from "lucide-react";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface LinkSentStepProps {
  sentToDisplay: string;
  isEmailChange: boolean;
  onClose: () => void;
}

export function LinkSentStep({
  sentToDisplay,
  isEmailChange,
  onClose,
}: LinkSentStepProps) {
  return (
    <>
      <DialogHeader className="items-center text-center">
        <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mb-3">
          <CheckCircle className="w-7 h-7 text-primary" />
        </div>
        <DialogTitle className="text-2xl font-bold font-serif text-foreground">
          {isEmailChange ? "Verification Link Sent" : "Update Link Sent"}
        </DialogTitle>
        <DialogDescription className="text-muted-foreground text-sm max-w-sm">
          We&apos;ve sent a {isEmailChange ? "verification" : "record update"} link to{" "}
          <span className="font-bold text-foreground font-mono break-all">{sentToDisplay}</span>.
          Click the link in the email to continue.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4 mt-6">
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 text-center">
          Please have a clear copy of your <strong>COR (PDF, PNG, or JPG)</strong> ready when you
          open the link so an officer can verify and approve your{" "}
          {isEmailChange ? "email and record update" : "record update"}.
        </div>
        <p className="text-xs text-center text-muted-foreground">
          If you didn&apos;t receive the email, please check your spam folder or try again in a few
          minutes.
        </p>
        <Button onClick={onClose} className="w-full">
          Close
        </Button>
      </div>
    </>
  );
}
