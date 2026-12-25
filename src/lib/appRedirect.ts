// Where a connected app may be sent back to (see apps.ts), and the proof a desktop app gives that the code is its own.
// Kept free of the server so it can be tested.

/**
 * True for the address a desktop app listens on while someone connects it: http on this computer's own loopback address
 * (127.0.0.1, any port), at the app's callback path. Nothing but a program on the same computer can receive what is sent there.
 */
export function isLoopbackCallback(redirectUri: string | null | undefined, callbackPath: string) {
  if (!redirectUri) return false;
  let u: URL;
  try { u = new URL(redirectUri); } catch { return false; }
  return u.protocol === "http:" && u.hostname === "127.0.0.1" && /^\d{2,5}$/.test(u.port) && u.pathname === callbackPath
    && !u.username && !u.password && !u.search && !u.hash;
}

/** A PKCE challenge as apps send it: the SHA-256 of their secret, in base64url (43 characters). */
export const isChallenge = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);

/** A PKCE secret (RFC 7636): 43 to 128 characters. */
export const isVerifier = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9._~-]{43,128}$/.test(v);
