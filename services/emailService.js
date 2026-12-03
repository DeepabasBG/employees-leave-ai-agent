import nodemailer from "nodemailer";

function createTransporter() {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT) || 587,
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

export async function sendLeaveConfirmationEmail(application, sessionId = "default-session") {
  const transporter = createTransporter();
  const baseUrl = process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`;
  const approveUrl = `${baseUrl}/api/hr/decision?id=${encodeURIComponent(application.applicationId)}&decision=APPROVED&sessionId=${encodeURIComponent(sessionId)}`;
  const rejectUrl = `${baseUrl}/api/hr/decision?id=${encodeURIComponent(application.applicationId)}&decision=REJECTED&sessionId=${encodeURIComponent(sessionId)}`;

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; border: 1px solid #e2e8f0; border-radius: 8px; padding: 20px;">
      <h2 style="color: #0f172a; margin-top: 0;">Leave Request Awaiting HR Action</h2>
      <p style="color: #475569;">A new leave request has been confirmed by the employee via the HR Chat Assistant.</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
        <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Reference ID</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${application.applicationId}</td></tr>
        <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Employee</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${application.employeeName}</td></tr>
        <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Leave Type</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${application.leaveType}</td></tr>
        <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Duration</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${application.startDate} to ${application.endDate} (${application.days} day(s))</td></tr>
        <tr><td style="padding: 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Reason</td><td style="padding: 8px; border-bottom: 1px solid #e2e8f0;">${application.reason}</td></tr>
        <tr><td style="padding: 8px; font-weight: bold;">Remaining Balance</td><td style="padding: 8px;">${application.remainingBalance} days</td></tr>
      </table>
      <div style="margin-top: 18px;">
        <a href="${approveUrl}" style="background:#16a34a;color:#fff;padding:10px 16px;text-decoration:none;border-radius:6px;font-weight:bold;margin-right:10px;">Approve Leave</a>
        <a href="${rejectUrl}" style="background:#dc2626;color:#fff;padding:10px 16px;text-decoration:none;border-radius:6px;font-weight:bold;">Reject Leave</a>
      </div>
      <p style="font-size: 12px; color: #94a3b8; margin-top: 16px;">Automated notification from Office Leave Assistant.</p>
    </div>
  `;

  if (!transporter) {
    console.log("[SMTP MOCK] Email skipped (no credentials in .env).");
    console.log("  Approve Link:", approveUrl);
    console.log("  Reject Link :", rejectUrl);
    return { sent: true, mode: "mock_console_log", approveUrl, rejectUrl };
  }

  const info = await transporter.sendMail({
    from: `"HR Leave Assistant" <${process.env.SMTP_USER}>`,
    to: `${application.employeeEmail}, ${application.managerEmail}`,
    subject: `[Action Required ${application.applicationId}] ${application.employeeName} - ${application.leaveType}`,
    html: htmlBody
  });

  return { sent: true, messageId: info.messageId, approveUrl, rejectUrl };
}
