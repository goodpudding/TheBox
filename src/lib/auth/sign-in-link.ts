import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { sendMail } from "@/lib/auth/email-provider";
import { SIGN_IN_LINK_DAYS, signInLinkPath } from "@/lib/sign-in-link";

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** "Tuesday, January 5", as the shop's clock has it. */
export function shopDay(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(date);
}

/** An email of plain paragraphs, one button and a small note under it. */
export function buttonEmail(input: {
  message: string;
  url: string;
  button: string;
  note: string;
}): { text: string; html: string } {
  const paragraphs = input.message.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const html = paragraphs
    .map((p) => `<p style="margin:0 0 16px">${escapeHtml(p).replaceAll("\n", "<br>")}</p>`)
    .join("");
  const href = escapeHtml(input.url);
  return {
    text: `${paragraphs.join("\n\n")}\n\n${input.button}: ${input.url}\n\n${input.note}\n`,
    html:
      `<div style="max-width:560px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#2b2b2b">${html}` +
      `<p style="margin:24px 0"><a href="${href}" style="display:inline-block;padding:12px 28px;border-radius:999px;background:#8a4b14;color:#ffffff;font-weight:bold;text-decoration:none">${escapeHtml(input.button)}</a></p>` +
      `<p style="margin:0;font-size:14px;color:#5c5c5c">${escapeHtml(input.note)}</p></div>`,
  };
}

export function signInLinkEmail(input: { message: string; url: string; expires: Date }): {
  text: string;
  html: string;
} {
  return buttonEmail({
    message: input.message,
    url: input.url,
    button: "Sign in",
    note: `This link is only for you. It works once, until ${shopDay(input.expires)}.`,
  });
}

/**
 * Email `to` a link that signs them in once. The token goes only into the
 * email: the database keeps its hash, in the row and form Auth.js looks for,
 * so Auth.js checks it, uses it up and starts the session as it does for any
 * sign-in link. `to` has to be the address on the account, exactly as stored.
 */
export async function emailSignInLink(input: {
  to: string;
  next: string;
  subject: string;
  message: string;
  replyTo?: string;
  origin: string;
}): Promise<{ expires: Date }> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("Sign-in is not configured: set AUTH_SECRET.");
  const token = randomBytes(32).toString("hex");
  const hashed = createHash("sha256").update(`${token}${secret}`).digest("hex");
  const expires = new Date(Date.now() + SIGN_IN_LINK_DAYS * 24 * 60 * 60 * 1000);
  await prisma.verificationToken.create({
    data: { identifier: input.to, token: hashed, expires },
  });
  const url = `${input.origin}${signInLinkPath({ email: input.to, token, next: input.next })}`;
  try {
    await sendMail({
      to: input.to,
      replyTo: input.replyTo,
      subject: input.subject,
      ...signInLinkEmail({ message: input.message, url, expires }),
    });
  } catch (err) {
    // Nobody has the link, so it should not go on working.
    await prisma.verificationToken.deleteMany({ where: { token: hashed } });
    throw err;
  }
  return { expires };
}
