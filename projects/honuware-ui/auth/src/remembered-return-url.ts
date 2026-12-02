// Where someone was going when they registered, kept until they first sign in.
//
// An invitation email sends a new person to `/register?returnUrl=/my/sharing`.
// Registering leads to "check your email", the activation link opens the
// verify page (often in a new tab, from the mail app), and verify leads to the
// login page with no query parameter. The return URL has to outlive all of
// that, so registration remembers it here and login reads it back.
//
// localStorage, not sessionStorage: sessionStorage belongs to one tab, and the
// activation link usually opens another. Only an already-sanitized,
// same-origin path is written, and login sanitizes it again on the way out, so
// a value someone planted in storage can't send anyone off-site.
//
// Storage can be missing or throw (a private window, blocked site data), so
// every access is wrapped: without it, sign-in simply lands on the default.

export const REMEMBERED_RETURN_URL_KEY = 'hw.auth.returnUrl';

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Keeps `url` for the next sign-in. `'/'` (nowhere in particular) forgets instead. */
export function rememberReturnUrl(url: string): void {
  if (!url || url === '/') {
    forgetReturnUrl();
    return;
  }
  try {
    storage()?.setItem(REMEMBERED_RETURN_URL_KEY, url);
  } catch {
    // Full or blocked: sign-in will land on the default page.
  }
}

/** The kept return URL, unsanitized; null when there is none. */
export function readRememberedReturnUrl(): string | null {
  try {
    return storage()?.getItem(REMEMBERED_RETURN_URL_KEY) ?? null;
  } catch {
    return null;
  }
}

export function forgetReturnUrl(): void {
  try {
    storage()?.removeItem(REMEMBERED_RETURN_URL_KEY);
  } catch {
    // Nothing to do.
  }
}
