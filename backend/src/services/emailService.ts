import nodemailer from "nodemailer";
import { env } from "../config/env.js";
import { loggable } from "../utils/privacy.js";

export async function sendPasswordResetEmail(to: string, link: string) {
  const { host, port, user, pass, from } = env.smtp;
  if (!host || !from) {
    if (env.isProduction)
      console.error("Password reset email not sent: SMTP is not configured");
    else console.log(`Password reset link (SMTP not configured): ${link}`);
    return false;
  }

  try {
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: user ? { user, pass } : undefined,
      connectionTimeout: 10_000,
    });
    await transport.sendMail({
      from,
      to,
      subject: "Reset your HireMate password",
      text: `Open this link to set a new password:\n\n${link}\n\nThe link works once and expires in 30 minutes. If you did not ask for this, ignore this email.`,
    });
    return true;
  } catch (err: any) {
    console.error("Password reset email failed:", loggable(err.message));
    return false;
  }
}
