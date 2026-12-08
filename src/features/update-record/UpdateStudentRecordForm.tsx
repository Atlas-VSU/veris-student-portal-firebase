"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Card, CardContent } from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { RecaptchaSection } from "@/features/self-register/components/RecaptchaSection";
import { CORUpload, CORFile } from "@/features/self-register/components/CORUploadPlaceholder";
import { useUpdateProgramOptions } from "./hooks/useUpdateProgramOptions";
import { UpdateRecordStatusCard } from "./components/UpdateRecordStatusCard";
import { EmailChangeNoticeBanner } from "./components/EmailChangeNoticeBanner";
import {
  updateRecordSchema,
  UpdateRecordFormData,
  YEAR_LEVELS,
  formatYearLevel,
  lightInputClass,
  lightSelectTriggerClass,
  lightSelectContentClass,
  lightSelectItemClass,
} from "./constants";

interface UpdateStudentRecordFormProps {
  token: string;
  studentId: string;
  email: string;
  isEmailChange?: boolean;
  previousEmailMasked?: string | null;
  initialValues: {
    firstName: string;
    lastName: string;
    programId: string;
    yearLevel: number;
  };
}

export function UpdateStudentRecordForm({
  token,
  studentId,
  email,
  isEmailChange = false,
  previousEmailMasked = null,
  initialValues,
}: UpdateStudentRecordFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [pendingReview, setPendingReview] = useState(true);
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [corFile, setCorFile] = useState<CORFile | null>(null);

  // Revoke any object URL created for an image COR preview when replaced or unmounted
  useEffect(() => {
    const previewUrl = corFile?.previewUrl;
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [corFile?.previewUrl]);

  const recaptchaConfigured = Boolean(process.env.NEXT_PUBLIC_RECAPTCHA_V2_SITE_KEY);
  const recaptchaVerified = recaptchaConfigured ? Boolean(recaptchaToken) : true;
  const corSatisfied = Boolean(corFile?.file);

  const { programOptions, isLoadingPrograms, programLoadError } = useUpdateProgramOptions();

  const parsedInitialYearLevel = Number.parseInt(String(initialValues.yearLevel ?? ""), 10);
  const safeInitialYearLevel =
    Number.isInteger(parsedInitialYearLevel) &&
    parsedInitialYearLevel >= 1 &&
    parsedInitialYearLevel <= 6
      ? parsedInitialYearLevel
      : 1;

  const form = useForm<UpdateRecordFormData>({
    resolver: zodResolver(updateRecordSchema),
    defaultValues: {
      firstName: initialValues.firstName,
      lastName: initialValues.lastName,
      programId: initialValues.programId,
      yearLevel: safeInitialYearLevel,
    },
  });

  const onSubmit = async (data: UpdateRecordFormData) => {
    if (!corFile?.file) {
      toast.error("Please upload your Certificate of Registration (COR) before submitting.");
      return;
    }
    if (recaptchaConfigured && !recaptchaToken) {
      toast.error("Please complete the reCAPTCHA verification.");
      return;
    }
    if (!agreed) {
      toast.error("Please accept the consent before submitting.");
      return;
    }

    try {
      setIsSubmitting(true);

      const formData = new FormData();
      formData.append("token", token);
      formData.append("firstName", data.firstName);
      formData.append("lastName", data.lastName);
      formData.append("programId", data.programId);
      formData.append("yearLevel", String(data.yearLevel));
      formData.append("recaptchaToken", recaptchaToken ?? "");
      formData.append("corFile", corFile.file);

      const res = await fetch("/api/update-student", { method: "POST", body: formData });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Update failed.");

      const isPending = result.pendingReview !== false;
      setPendingReview(isPending);
      setSubmitted(true);
      toast.success("Your update request has been submitted for officer review!");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Update failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <UpdateRecordStatusCard
        pendingReview={pendingReview}
        isEmailChange={isEmailChange}
        email={email}
      />
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 py-8 sm:py-12">
      <div className="mb-8 flex flex-col items-center gap-3 text-center">
        <div className="flex size-14 items-center justify-center rounded-full bg-primary p-2 border border-border/10 shadow-sm mb-2 text-primary-foreground">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-9 w-9"
          >
            <path d="M4 4l8 16 8-16M8 4l4 8 4-8" />
          </svg>
        </div>
        <h1 className="text-3xl font-extrabold font-serif text-foreground">
          {isEmailChange ? "Request Record & Email Update" : "Request Student Record Update"}
        </h1>
        <p className="max-w-md text-sm text-muted-foreground">
          {isEmailChange
            ? "Review your information and upload your COR below so an officer can verify and approve your email and record update."
            : "Review your information and upload your COR below so an officer can verify and approve your student record update."}
        </p>
      </div>

      <Card className="w-full max-w-2xl bg-card border border-border/50 p-0 shadow-soft">
        <CardContent className="px-6 py-8">
          {isEmailChange && (
            <EmailChangeNoticeBanner email={email} previousEmailMasked={previousEmailMasked} />
          )}

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 mb-6">
            <div className="space-y-2">
              <Label className="text-foreground font-bold text-sm">Student ID</Label>
              <Input value={studentId} readOnly className="opacity-70 cursor-not-allowed bg-muted" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-foreground font-bold text-sm">
                  {isEmailChange ? "New Email" : "Email"}
                </Label>
                {isEmailChange && (
                  <Badge
                    variant="secondary"
                    className="bg-emerald-100 text-emerald-800 text-[10px] px-1.5 py-0"
                  >
                    Verified
                  </Badge>
                )}
              </div>
              <Input value={email} readOnly className="opacity-70 cursor-not-allowed bg-muted" />
            </div>
          </div>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="firstName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-foreground font-bold text-sm">
                        First Name
                      </FormLabel>
                      <FormControl>
                        <Input {...field} className={lightInputClass} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="lastName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-foreground font-bold text-sm">Last Name</FormLabel>
                      <FormControl>
                        <Input {...field} className={lightInputClass} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="programId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-foreground font-bold text-sm">Program</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                        disabled={isLoadingPrograms}
                      >
                        <FormControl>
                          <SelectTrigger className={lightSelectTriggerClass}>
                            <SelectValue
                              placeholder={
                                isLoadingPrograms ? "Loading programs…" : "Select a program"
                              }
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className={lightSelectContentClass}>
                          {programOptions.map((p) => (
                            <SelectItem
                              key={p.value}
                              value={p.value}
                              className={lightSelectItemClass}
                            >
                              {p.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {programLoadError && (
                        <p className="text-xs text-amber-600">{programLoadError}</p>
                      )}
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="yearLevel"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-foreground font-bold text-sm">
                        Year Level
                      </FormLabel>
                      <Select
                        onValueChange={(val) => field.onChange(Number(val))}
                        value={String(field.value)}
                      >
                        <FormControl>
                          <SelectTrigger className={lightSelectTriggerClass}>
                            <SelectValue placeholder="Select your year level" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className={lightSelectContentClass}>
                          {YEAR_LEVELS.map((level) => (
                            <SelectItem
                              key={level}
                              value={String(level)}
                              className={lightSelectItemClass}
                            >
                              {formatYearLevel(level)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <CORUpload value={corFile} onChange={setCorFile} />
                <p className="text-xs text-muted-foreground">
                  Required for all student record update requests. Make sure your Student ID, full
                  name, and current program are clearly visible.
                </p>
              </div>

              <RecaptchaSection
                onVerify={setRecaptchaToken}
                onExpire={() => setRecaptchaToken(null)}
              />

              <div className="bg-primary/5 p-5 rounded-[1.5rem] border border-primary/20">
                <div className="flex items-start gap-3">
                  <Checkbox
                    id="update-consent"
                    checked={agreed}
                    onCheckedChange={(checked) => setAgreed(checked === true)}
                    className="mt-0.5 rounded-md border-border bg-white data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground focus-visible:ring-primary/30"
                  />
                  <Label
                    htmlFor="update-consent"
                    className="text-xs text-muted-foreground leading-relaxed cursor-pointer"
                  >
                    I confirm that the information and COR provided are accurate and belong to me,
                    and I consent to officer review of my student record update.
                  </Label>
                </div>
              </div>

              <Button
                type="submit"
                disabled={isSubmitting || !agreed || !recaptchaVerified || !corSatisfied}
                className="w-full"
              >
                {isSubmitting ? "Submitting Request…" : "Submit Update Request"}
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
