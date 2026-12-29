/**
 * The sign-in link an admin emails to someone whose account they made. The
 * person opens it and presses one button; they never type an address.
 * This file is the part the browser and the server share.
 */

/** How long the link works. An ordinary sign-in link lasts one day. */
export const SIGN_IN_LINK_DAYS = 7;

export const SIGN_IN_LINK_SUBJECT_MAX = 150;
export const SIGN_IN_LINK_MESSAGE_MAX = 3000;

/** Starting words for the email. The admin can change them before it goes. */
export function signInLinkEmailDraft(input: {
  firstName: string;
  fromName: string;
  staff: boolean;
}): { subject: string; message: string } {
  const hello = `Hi ${input.firstName.trim() || "there"},`;
  const lines = input.staff
    ? [
        hello,
        "Your account on the new Discover Burien Makerspace website is ready. There is nothing to register and no password to remember. Press the button below, then Sign in on the page that opens, and you are in the admin pages.",
        "The menu across the top has everything that runs the site, including Members, Classes, Calendar events, Promotions and Settings.",
        "If you get signed out later, let me know and I will send you a new link.",
      ]
    : [
        hello,
        "Your account on the new Discover Burien Makerspace website is ready. There is no password to remember. Press the button below, then Sign in on the page that opens.",
        "The first time, the site asks for your emergency contact and the shop waiver.",
      ];
  return {
    subject: "Your account on the Discover Burien Makerspace website",
    message: [...lines, input.fromName.trim()].filter(Boolean).join("\n\n"),
  };
}

/**
 * Where the link in the email points: a page with one Sign in button. Mail
 * systems open links to scan them, and a link that signed in by itself would
 * be used up before the person saw it.
 */
export function signInLinkPath(input: { email: string; token: string; next: string }): string {
  return `/login/link?${new URLSearchParams({
    next: input.next,
    token: input.token,
    email: input.email,
  })}`;
}

/** The Auth.js address the button opens, or null when the link is incomplete. */
export function signInLinkCallback(params: { get(name: string): string | null }): string | null {
  const token = params.get("token");
  const email = params.get("email");
  if (!token || !email) return null;
  const next = params.get("next") ?? "";
  const callbackUrl = /^\/(?![/\\])/.test(next) ? next : "/";
  return `/api/auth/callback/email?${new URLSearchParams({ callbackUrl, token, email })}`;
}
