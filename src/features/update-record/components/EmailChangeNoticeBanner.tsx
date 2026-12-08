"use client";

import { ShieldCheck } from "lucide-react";

interface EmailChangeNoticeBannerProps {
  email: string;
  previousEmailMasked?: string | null;
}

export function EmailChangeNoticeBanner({
  email,
  previousEmailMasked,
}: EmailChangeNoticeBannerProps) {
  return (
    <div className="mb-6 flex items-start gap-3 rounded-[1.5rem] border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
      <ShieldCheck className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
      <div className="space-y-1">
        <p className="font-semibold text-sm text-amber-900">
          Officer Verification Required for Email Change
        </p>
        <p className="leading-relaxed">
          {previousEmailMasked ? (
            <>
              You are requesting to change your email from{" "}
              <span className="font-mono font-semibold">{previousEmailMasked}</span> to{" "}
              <span className="font-mono font-semibold">{email}</span>.
            </>
          ) : (
            <>
              You are linking <span className="font-mono font-semibold">{email}</span> to your
              student record.
            </>
          )}{" "}
          To protect your account, your changes will remain pending until an organization officer
          verifies your uploaded Certificate of Registration (COR).
        </p>
      </div>
    </div>
  );
}
