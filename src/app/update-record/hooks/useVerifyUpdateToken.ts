"use client";

import { useEffect, useState } from "react";

type Status = "idle" | "verifying" | "valid" | "error";

interface TokenData {
  studentId: string;
  email: string;
  userId: string;
  mode: "registered" | "new_email";
  requiresApproval: boolean;
  previousEmailMasked: string | null;
  student: {
    firstName: string;
    lastName: string;
    programId: string;
    yearLevel: number;
  };
}

export function useVerifyUpdateToken(token: string | null) {
  const [resultState, setResultState] = useState<{
    verifiedToken: string | null;
    status: "valid" | "error";
    data: TokenData | null;
    errorMessage: string;
  } | null>(null);

  useEffect(() => {
    if (!token) {
      return;
    }

    let cancelled = false;

    const verify = async () => {
      try {
        const res = await fetch(
          `/api/verify-update-token?token=${encodeURIComponent(token)}`
        );
        const result = await res.json();
        if (cancelled) return;

        if (!res.ok || !result.success) {
          setResultState({
            verifiedToken: token,
            status: "error",
            data: null,
            errorMessage:
              result.error ||
              "This update link is invalid or has expired. Please request a new one.",
          });
          return;
        }

        setResultState({
          verifiedToken: token,
          status: "valid",
          data: {
            studentId: result.studentId,
            email: result.email,
            userId: result.userId,
            mode: result.mode === "new_email" ? "new_email" : "registered",
            requiresApproval: Boolean(result.requiresApproval),
            previousEmailMasked: result.previousEmailMasked ?? null,
            student: result.student,
          },
          errorMessage: "",
        });
      } catch {
        if (cancelled) return;
        setResultState({
          verifiedToken: token,
          status: "error",
          data: null,
          errorMessage: "Failed to verify update link. Please try again.",
        });
      }
    };

    void verify();

    return () => {
      cancelled = true;
    };
  }, [token]);

  if (!token) {
    return {
      status: "error" as Status,
      data: null,
      errorMessage:
        "No update token provided. Please use the link from your email.",
    };
  }

  if (!resultState || resultState.verifiedToken !== token) {
    return {
      status: "verifying" as Status,
      data: null,
      errorMessage: "",
    };
  }

  return {
    status: resultState.status as Status,
    data: resultState.data,
    errorMessage: resultState.errorMessage,
  };
}
