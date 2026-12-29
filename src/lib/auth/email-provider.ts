import type { EmailConfig } from "next-auth/providers/email";
import Resend from "next-auth/providers/resend";
import { normalizeSignInEmail } from "@/lib/sign-in-email";

type EmailEnv = {
  AUTH_RESEND_KEY?: string;
  AUTH_EMAIL_SERVER?: string;
  AUTH_EMAIL_FROM?: string;
};

const DEFAULT_FROM = "Discover Burien Makerspace <hello@discoverburienmakerspace.com>";
const LOCAL_SMTP = "smtp://127.0.0.1:1025";

/**
 * Magic-link email transport.
 * - Production (Cloudflare Workers): Resend over HTTPS. Set AUTH_RESEND_KEY.
 * - Local dev: SMTP (Mailpit at 127.0.0.1:1025 by default).
 * Both are registered under the id "email" so the login page can call
 * signIn("email") regardless of which transport is active.
 * Both only ever get one bare address to write to (normalizeSignInEmail).
 */
export function emailProvider(env: EmailEnv): EmailConfig {
  // The sender has to be on a domain the mail service has verified, so this
  // is not the makerspace's Gmail contact address.
  const from = env.AUTH_EMAIL_FROM ?? DEFAULT_FROM;
  if (env.AUTH_RESEND_KEY) {
    return Resend({
      id: "email",
      apiKey: env.AUTH_RESEND_KEY,
      from,
      normalizeIdentifier: normalizeSignInEmail,
    });
  }
  return localSmtp(env.AUTH_EMAIL_SERVER ?? LOCAL_SMTP, from);
}

/**
 * SMTP for local development only. Workers have no use for an SMTP client, so
 * nodemailer is a dev dependency and is loaded inside a branch the production
 * build drops. Do not import it at the top of a file: that would put it back
 * in the Worker bundle.
 */
function localSmtp(server: string, from: string): EmailConfig {
  return {
    id: "email",
    type: "email",
    name: "Email",
    from,
    maxAge: 24 * 60 * 60,
    normalizeIdentifier: normalizeSignInEmail,
    async sendVerificationRequest({ identifier, url }) {
      if (process.env.NODE_ENV !== "production") {
        const { createTransport } = await import("nodemailer");
        const { host } = new URL(url);
        const result = await createTransport(server).sendMail({
          to: identifier,
          from,
          subject: `Sign in to ${host}`,
          text: `Sign in to ${host}\n${url}\n\n`,
          html: `<p>Sign in to <strong>${host}</strong></p><p><a href="${url}">Sign in</a></p>`,
        });
        // Either list can be missing, depending on how far the send got.
        const failed = [...(result.rejected ?? []), ...(result.pending ?? [])];
        if (failed.length) {
          throw new Error(`Email (${failed.join(", ")}) could not be sent`);
        }
        return;
      }
      // A deployment that lost its key should say so, not time out on SMTP.
      throw new Error("Sign-in email is not configured: set AUTH_RESEND_KEY.");
    },
  };
}

/**
 * Send one email the site words itself, over the same transports and from the
 * same address as the sign-in links above. Throws when it was not accepted;
 * the error never holds the email's text, which can carry a sign-in link.
 */
export async function sendMail(
  mail: { to: string; subject: string; text: string; html: string; replyTo?: string },
  env: EmailEnv = {
    AUTH_RESEND_KEY: process.env.AUTH_RESEND_KEY,
    AUTH_EMAIL_SERVER: process.env.AUTH_EMAIL_SERVER,
    AUTH_EMAIL_FROM: process.env.AUTH_EMAIL_FROM,
  },
): Promise<void> {
  const from = env.AUTH_EMAIL_FROM ?? DEFAULT_FROM;
  if (env.AUTH_RESEND_KEY) {
    const { replyTo, ...rest } = mail;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.AUTH_RESEND_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, ...rest, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    if (!res.ok) throw new Error(`Resend refused the email (${res.status})`);
    return;
  }
  if (process.env.NODE_ENV !== "production") {
    const { createTransport } = await import("nodemailer");
    await createTransport(env.AUTH_EMAIL_SERVER ?? LOCAL_SMTP).sendMail({ from, ...mail });
    return;
  }
  throw new Error("Email is not configured: set AUTH_RESEND_KEY.");
}
