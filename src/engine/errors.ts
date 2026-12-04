// errors.ts — typed engine errors.
//
// Every failure a caller may want to react to carries a stable `code`, so UIs
// (the PWA, the Thunderbird extension) can branch and translate without
// pattern-matching English message text. The messages themselves stay English
// and descriptive for logs. DOM-free.

export type StegoErrorCode =
  /** No header of this mode in the image (bad magic, or image too small to hold one). */
  | "NO_MESSAGE"
  /** Header found, but written by a newer/unknown format version. */
  | "BAD_VERSION"
  /** Payload is encrypted and no password was supplied. */
  | "PASSWORD_REQUIRED"
  /** AES-GCM authentication failed: wrong password, or pixels were altered. */
  | "BAD_PASSWORD"
  /** Header is present but inconsistent (declared length exceeds capacity, truncated ciphertext). */
  | "CORRUPT"
  /** Encoding: the message does not fit this image / mode. */
  | "TOO_LARGE";

export class StegoError extends Error {
  readonly code: StegoErrorCode;
  constructor(code: StegoErrorCode, message: string) {
    super(message);
    this.name = "StegoError";
    this.code = code;
  }
}

/** True if `e` is a StegoError (optionally with the given code). */
export function isStegoError(e: unknown, code?: StegoErrorCode): e is StegoError {
  return e instanceof StegoError && (code === undefined || e.code === code);
}

/**
 * Result of probing an image for a hidden message of one mode — read from the
 * public header only, so no password is needed and nothing secret is revealed.
 * `supported: false` means the magic matched but the format version is unknown;
 * flags/length are then not interpreted.
 */
export type ProbeResult =
  | { found: false }
  | { found: true; supported: false; version: number }
  | { found: true; supported: true; version: number; encrypted: boolean; length: number };

// --- shared header handling (internal to the engine) ------------------------

/** Raw outcome of reading one mode's header; richer than ProbeResult. */
export type HeaderRead =
  | { status: "none" }
  | { status: "version"; version: number }
  /** Magic + version match but the declared length cannot fit the image. */
  | { status: "corrupt"; version: number }
  | { status: "ok"; version: number; encrypted: boolean; length: number };

/** Public view of a header read: corrupt headers count as "nothing found". */
export function toProbe(h: HeaderRead): ProbeResult {
  switch (h.status) {
    case "ok":
      return { found: true, supported: true, version: h.version, encrypted: h.encrypted, length: h.length };
    case "version":
      return { found: true, supported: false, version: h.version };
    default:
      return { found: false };
  }
}

/**
 * Turn a header read into `{encrypted, length}` or throw the matching
 * StegoError (NO_MESSAGE / BAD_VERSION / CORRUPT / PASSWORD_REQUIRED).
 */
export function requireHeader(
  h: HeaderRead,
  password: string | undefined,
  text: { none: string; version: string; corrupt: string },
): { encrypted: boolean; length: number } {
  if (h.status === "none") throw new StegoError("NO_MESSAGE", text.none);
  if (h.status === "version") throw new StegoError("BAD_VERSION", `${text.version}: ${h.version}`);
  if (h.status === "corrupt") throw new StegoError("CORRUPT", text.corrupt);
  if (h.encrypted && (!password || password.length === 0)) {
    throw new StegoError("PASSWORD_REQUIRED", "this message is encrypted — a password is required");
  }
  return { encrypted: h.encrypted, length: h.length };
}
