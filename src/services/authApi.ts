/**
 * Pure client-side auth capability helper for static hosting (GitHub Pages + Firebase).
 * Custom server-side email code endpoints (/api/auth/*) are disabled in favor of
 * Firebase Authentication's built-in email verification and password reset links.
 */
export async function fetchAuthConfig(): Promise<{ emailCodeEnabled: boolean }> {
  return { emailCodeEnabled: false };
}

export async function sendVerificationCode(
  _email: string,
  _purpose: "auth" | "reset_password" | "delete_account" = "auth",
): Promise<{ sent: boolean; expiresInSeconds: number; retryAfterSeconds: number }> {
  throw new Error(
    "Server-side 6-character email codes are disabled in this client-side build. Please use Firebase email links instead.",
  );
}

export async function verifyEmailCode(
  _email: string,
  _purpose: "auth" | "reset_password" | "delete_account",
  _code: string,
): Promise<{ verified: boolean }> {
  throw new Error(
    "Server-side 6-character email codes are disabled in this client-side build. Please use Firebase email links instead.",
  );
}
