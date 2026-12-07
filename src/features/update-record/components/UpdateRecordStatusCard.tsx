"use client";

import { CheckCircle2, Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

interface UpdateRecordStatusCardProps {
  pendingReview: boolean;
  isEmailChange?: boolean;
  email: string;
}

export function UpdateRecordStatusCard({
  pendingReview,
  isEmailChange = false,
  email,
}: UpdateRecordStatusCardProps) {
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
      <Card className="w-full max-w-md bg-card border border-border/50 p-0 shadow-float">
        <CardContent className="px-6 py-10 flex flex-col items-center text-center gap-4">
          <div
            className={`w-16 h-16 rounded-full flex items-center justify-center ${
              pendingReview ? "bg-amber-100" : "bg-primary/10"
            }`}
          >
            {pendingReview ? (
              <Clock className="w-9 h-9 text-amber-600" />
            ) : (
              <CheckCircle2 className="w-9 h-9 text-primary" />
            )}
          </div>
          <h2 className="text-2xl font-bold font-serif text-primary">
            {pendingReview ? "Update Request Submitted!" : "Record Updated!"}
          </h2>
          {pendingReview ? (
            <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
              Your {isEmailChange ? "email change and record update" : "student record update"}{" "}
              request (with COR) has been sent to your organization officers for verification. You
              will receive an email at{" "}
              <span className="font-mono font-semibold text-foreground">{email}</span> once it is
              approved or rejected.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground max-w-xs">
              Your student record has been successfully updated. If you have any questions, please
              contact your organization officer.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
