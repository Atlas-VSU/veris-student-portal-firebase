import nodemailer from "nodemailer";

const smtpEmail = process.env.SMTP_EMAIL;
const smtpPassword = process.env.SMTP_APP_PASSWORD;

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: smtpEmail,
    pass: smtpPassword,
  },
});

/**
 * Sends a registration link to the user's email.
 */
export async function sendRegistrationEmail(to: string, registrationUrl: string): Promise<{ sent: boolean; mocked?: boolean }> {
  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 20px; border-bottom: 2px solid #2E7D32; padding-bottom: 20px;">
        <h2 style="color: #1B5E20; margin: 0; font-size: 24px;">VERIS</h2>
        <p style="color: #666666; margin: 5px 0 0 0; font-size: 14px;">Self-Registration Verification</p>
      </div>
      
      <div style="padding: 10px 0; color: #333333; line-height: 1.6;">
        <p>Hello,</p>
        <p>Thank you for initiating your self-registration process with VERIS. To verify your email and complete your registration, please click the button below:</p>
        
        <div style="text-align: center; margin: 30px 0;">
          <a href="${registrationUrl}" style="background-color: #2E7D32; color: #ffffff; padding: 12px 30px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block; box-shadow: 0 4px 6px rgba(46, 125, 50, 0.15); transition: background-color 0.2s;">
            Verify Email & Register
          </a>
        </div>
        
        <p style="font-size: 13px; color: #666666; margin-top: 20px;">
          This link is unique to you and will expire in <strong>an hour</strong>. If you did not request this, please ignore this email.
        </p>
        
        <p style="font-size: 12px; color: #999999; word-break: break-all; margin-top: 30px;">
          If the button above does not work, copy and paste this URL into your browser:<br>
          <a href="${registrationUrl}" style="color: #2E7D32;">${registrationUrl}</a>
        </p>
      </div>
      
      <div style="text-align: center; margin-top: 30px; padding-top: 20px; border-top: 1px solid #eeeeee; font-size: 12px; color: #999999;">
        <p>© 2026 VERIS. All rights reserved.</p>
      </div>
    </div>
  `;

  if (!smtpEmail || !smtpPassword) {
    console.log("[sendRegistrationEmail] SMTP not configured — registration URL:", registrationUrl);
    return { sent: false, mocked: true };
  }

  await transporter.sendMail({
    from: `"VERIS" <${smtpEmail}>`,
    to,
    subject: "VERIS Registration Link",
    text: `Complete your Self-Registration by visiting: ${registrationUrl}`,
    html: htmlContent,
  });

  return { sent: true };
}

// Sends a result email to the user based on the verification decision.
export async function sendRegistrationResultEmail(to: string, registrationStatus: string): Promise<{ sent: boolean }> {
  const htmlContent = registrationStatus === "approved" ? `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 20px; border-bottom: 2px solid #2E7D32; padding-bottom: 20px;">
        <h2 style="color: #1B5E20; margin: 0; font-size: 24px;">VERIS</h2>
        <p style="color: #666666; margin: 5px 0 0 0; font-size: 14px;">Self-Registration Verification</p>
      </div>
      
      <div style="padding: 10px 0; color: #333333; line-height: 1.6;">
        <p>Hello,</p>
        <p>Thank you for initiating your self-registration process. Your ${registrationStatus} registration has been recorded.</p>
        
      </div>
      
      <div style="text-align: center; margin-top: 30px; padding-top: 20px; border-top: 1px solid #eeeeee; font-size: 12px; color: #999999;">
        <p>© 2026 VERIS. All rights reserved.</p>
      </div>
    </div>
  `: `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 20px; border-bottom: 2px solid #2E7D32; padding-bottom: 20px;">
        <h2 style="color: #1B5E20; margin: 0; font-size: 24px;">VERIS</h2>
        <p style="color: #666666; margin: 5px 0 0 0; font-size: 14px;">Self-Registration Verification</p>
      </div>
      
      <div style="padding: 10px 0; color: #333333; line-height: 1.6;">
        <p>Hello,</p>
        <p>Thank you for initiating your self-registration process. However, we are unable to verify your credentials. Please contact the appropriate authorities for assistance or send an email to <a href="mailto:[ussc.baybay@vsu.edu.ph]">ussc.baybay@vsu.edu.ph</a>.</p>
        
      </div>
      
      <div style="text-align: center; margin-top: 30px; padding-top: 20px; border-top: 1px solid #eeeeee; font-size: 12px; color: #999999;">
        <p>© 2026 VERIS. All rights reserved.</p>
      </div>
    </div>
  `;

  await transporter.sendMail({
    from: `"VERIS" <${smtpEmail}>`,
    to,
    subject: "VERIS Registration Status",
    text: `Your Self-Registration status is ${registrationStatus}.`,
    html: htmlContent,
  });

  return { sent: true };
}

/**
 * Sends a student-record update link to the provided email.
 */
export async function sendUpdateLinkEmail(
  to: string,
  updateUrl: string,
  options?: { isEmailChange?: boolean }
): Promise<{ sent: boolean; mocked?: boolean }> {
  const isEmailChange = Boolean(options?.isEmailChange);
  const subtitle = isEmailChange
    ? "Email Verification & Record Update Request"
    : "Update Student Record";
  const bodyIntro = isEmailChange
    ? "We received a request to link this email address and update your student record on VERIS. Click the button below to verify this email and complete your update request. For your account's security, you will be asked to upload your Certificate of Registration (COR) for officer review before any changes take effect."
    : "We received a request to update your student record on VERIS. Click the button below to proceed. You will be asked to upload your Certificate of Registration (COR) for officer review before any changes take effect.";
  const buttonLabel = isEmailChange
    ? "Verify Email & Continue Update"
    : "Update My Record";
  const subject = isEmailChange
    ? "VERIS — Verify New Email & Update Request"
    : "VERIS — Update Your Student Record";

  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 20px; border-bottom: 2px solid #2E7D32; padding-bottom: 20px;">
        <h2 style="color: #1B5E20; margin: 0; font-size: 24px;">VERIS</h2>
        <p style="color: #666666; margin: 5px 0 0 0; font-size: 14px;">${subtitle}</p>
      </div>

      <div style="padding: 10px 0; color: #333333; line-height: 1.6;">
        <p>Hello,</p>
        <p>${bodyIntro}</p>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${updateUrl}" style="background-color: #2E7D32; color: #ffffff; padding: 12px 30px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block; box-shadow: 0 4px 6px rgba(46, 125, 50, 0.15);">
            ${buttonLabel}
          </a>
        </div>

        <p style="font-size: 13px; color: #666666; margin-top: 20px;">
          This link is unique to you and will expire in <strong>one hour</strong>. If you did not request this, please ignore this email.
        </p>

        <p style="font-size: 12px; color: #999999; word-break: break-all; margin-top: 30px;">
          If the button above does not work, copy and paste this URL into your browser:<br>
          <a href="${updateUrl}" style="color: #2E7D32;">${updateUrl}</a>
        </p>
      </div>

      <div style="text-align: center; margin-top: 30px; padding-top: 20px; border-top: 1px solid #eeeeee; font-size: 12px; color: #999999;">
        <p>© 2026 VERIS. All rights reserved.</p>
      </div>
    </div>
  `;

  if (!smtpEmail || !smtpPassword) {
    console.log("[sendUpdateLinkEmail] SMTP not configured — update URL:", updateUrl);
    return { sent: false, mocked: true };
  }

  await transporter.sendMail({
    from: `"VERIS" <${smtpEmail}>`,
    to,
    subject,
    text: `${bodyIntro}\n\nVisit: ${updateUrl}`,
    html: htmlContent,
  });

  return { sent: true };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Best-effort security alert sent to the previously registered email address
 * when a student submits an email-change / record-update request for review.
 */
export async function sendEmailChangeSecurityAlert(
  oldEmail: string,
  studentId: string,
  maskedNewEmail: string
): Promise<{ sent: boolean; mocked?: boolean }> {
  const safeStudentId = escapeHtml(studentId);
  const safeMaskedNewEmail = escapeHtml(maskedNewEmail);
  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px; background-color: #ffffff;">
      <div style="text-align: center; margin-bottom: 20px; border-bottom: 2px solid #D97706; padding-bottom: 20px;">
        <h2 style="color: #1B5E20; margin: 0; font-size: 24px;">VERIS</h2>
        <p style="color: #B45309; margin: 5px 0 0 0; font-size: 14px; font-weight: bold;">Security Notice: Email Change Request</p>
      </div>

      <div style="padding: 10px 0; color: #333333; line-height: 1.6; font-size: 14px;">
        <p>Hello,</p>
        <p>
          A request was submitted to change the registered email address for student record
          <strong>${safeStudentId}</strong> to <strong>${safeMaskedNewEmail}</strong>.
        </p>
        <p>
          <strong>No changes have been applied yet.</strong> This request requires Certificate of Registration (COR) verification and approval by an organization officer.
        </p>
        <p>
          If you did <strong>not</strong> make this request, please contact your Student Council officer or email
          <a href="mailto:ussc.baybay@vsu.edu.ph" style="color: #1B5E20;">ussc.baybay@vsu.edu.ph</a> immediately so the request can be rejected.
        </p>
      </div>

      <div style="text-align: center; margin-top: 30px; padding-top: 16px; border-top: 1px solid #eeeeee; font-size: 12px; color: #999999;">
        <p style="margin: 0 0 6px 0;"><em>This is an automated security notification. Please do not reply directly to this email.</em></p>
        <p style="margin: 0;">© 2026 VERIS. All rights reserved.</p>
      </div>
    </div>
  `;

  if (!smtpEmail || !smtpPassword) {
    console.log(
      "[sendEmailChangeSecurityAlert] SMTP not configured — alert for:",
      oldEmail,
      "studentId:",
      studentId
    );
    return { sent: false, mocked: true };
  }

  await transporter.sendMail({
    from: `"VERIS" <${smtpEmail}>`,
    to: oldEmail,
    subject: "VERIS — Security Notice: Email Change Requested",
    text: `A request was submitted to change the email address on student record ${studentId} to ${maskedNewEmail}. No changes have been applied yet pending officer review. If you did not request this, contact your organization officer or ussc.baybay@vsu.edu.ph immediately.`,
    html: htmlContent,
  });

  return { sent: true };
}

/**
 * Securely masks an email address (e.g. "alex.smith@example.com" -> "al***@example.com").
 */
export function maskEmail(email: string): string {
  const [localPart, domain] = email.split("@");
  if (!localPart || !domain) return email;

  let maskedLocal = "";
  if (localPart.length <= 2) {
    maskedLocal = localPart[0] + "*";
  } else {
    maskedLocal = localPart.slice(0, 2) + "*".repeat(Math.max(3, localPart.length - 2));
  }

  return `${maskedLocal}@${domain}`;
}

