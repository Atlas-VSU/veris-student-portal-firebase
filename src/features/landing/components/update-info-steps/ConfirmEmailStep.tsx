"use client";

import { ChevronLeft, Loader2, Mail, MailQuestion, UserCheck } from "lucide-react";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface ConfirmEmailStepProps {
  studentName: string;
  maskedEmail: string;
  isSending: boolean;
  onConfirmSend: (e: React.FormEvent) => void;
  onUseDifferentEmail: () => void;
  onBack: () => void;
}

export function ConfirmEmailStep({
  studentName,
  maskedEmail,
  isSending,
  onConfirmSend,
  onUseDifferentEmail,
  onBack,
}: ConfirmEmailStepProps) {
  return (
    <>
      <DialogHeader className="items-center text-center">
        <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mb-3">
          <UserCheck className="w-7 h-7 text-primary" />
        </div>
        <DialogTitle className="text-2xl font-bold font-serif text-foreground">
          Is This Your Email?
        </DialogTitle>
        <DialogDescription className="text-muted-foreground text-sm max-w-sm">
          {studentName ? `Welcome, ${studentName}. ` : ""}
          Please confirm whether you recognize and can access the email registered on your record.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onConfirmSend} className="space-y-5 mt-6">
        <div className="bg-primary/5 p-4 rounded-xl border border-primary/10 text-center space-y-1">
          <p className="text-xs text-muted-foreground font-semibold">Registered Email Address</p>
          <p className="text-lg font-bold font-mono text-foreground break-all">{maskedEmail}</p>
        </div>

        <p className="text-xs text-center text-muted-foreground max-w-xs mx-auto leading-relaxed">
          If you can open Gmail / inbox for this address, we&apos;ll send your update link there.
          You will need to upload your COR on the next page for officer verification.
        </p>

        <div className="flex flex-col gap-3 pt-2">
          <Button type="submit" disabled={isSending} className="w-full">
            {isSending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
                Sending Link…
              </>
            ) : (
              <>
                <Mail className="w-4 h-4 mr-2" />
                Yes, Send Update Link Here
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onUseDifferentEmail}
            disabled={isSending}
            className="w-full border-amber-500/40 text-amber-800 hover:bg-amber-50"
          >
            <MailQuestion className="w-4 h-4 mr-2" />
            No, I Can&apos;t Access / Not My Email
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={onBack}
            disabled={isSending}
            className="w-full text-muted-foreground"
          >
            <ChevronLeft className="w-4 h-4 mr-1" />
            Back
          </Button>
        </div>
      </form>
    </>
  );
}
