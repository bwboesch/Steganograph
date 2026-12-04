// index.ts — public entry point of the engine.
//
// Re-exports the three codecs and adds mode-agnostic helpers, so consumers
// (the PWA UI, the Thunderbird extension) need one import and never have to
// guess which mode wrote an image. DOM-free.

import { encode, decode, probe, messageCapacityBytes } from "./codec";
import { encodeRobust, decodeRobust, probeRobust, robustMessageCapacityBytes } from "./robust";
import {
  encodeResilient,
  decodeResilient,
  probeResilient,
  resilientMessageCapacityBytes,
} from "./resilient";
import { StegoError, isStegoError, type ProbeResult, type StegoErrorCode } from "./errors";

export {
  encode,
  decode,
  probe,
  messageCapacityBytes,
  encodeRobust,
  decodeRobust,
  probeRobust,
  robustMessageCapacityBytes,
  encodeResilient,
  decodeResilient,
  probeResilient,
  resilientMessageCapacityBytes,
  StegoError,
  isStegoError,
};
export type { ProbeResult, StegoErrorCode };

/** The three embedding modes. */
export type Mode = "lossless" | "robust" | "resilient";

type Codec = {
  probe: (image: ImageData) => ProbeResult;
  decode: (image: ImageData, password?: string) => Promise<string>;
};

/** Detection order: cheapest header read first (lossless reads only 80 bits). */
const CODECS: [Mode, Codec][] = [
  ["lossless", { probe, decode }],
  ["robust", { probe: probeRobust, decode: decodeRobust }],
  ["resilient", { probe: probeResilient, decode: decodeResilient }],
];

/** A probe hit, tagged with the mode that recognised the header. */
export type ModeProbe = Extract<ProbeResult, { found: true }> & { mode: Mode };

/**
 * Check every mode's public header — no password, no exceptions. Returns the
 * first mode whose header is present, or `null` if the image carries nothing.
 */
export function probeAny(image: ImageData): ModeProbe | null {
  for (const [mode, codec] of CODECS) {
    const p = codec.probe(image);
    if (p.found) return { ...p, mode };
  }
  return null;
}

/**
 * Decode whichever mode wrote `image`. Throws StegoError NO_MESSAGE when no
 * mode recognises it; otherwise the detected mode's own errors
 * (PASSWORD_REQUIRED, BAD_PASSWORD, BAD_VERSION, …) surface unchanged.
 */
export async function decodeAny(
  image: ImageData,
  password?: string,
): Promise<{ message: string; mode: Mode }> {
  const hit = probeAny(image);
  if (!hit) throw new StegoError("NO_MESSAGE", "no hidden message found");
  const codec = CODECS.find(([m]) => m === hit.mode)![1];
  return { message: await codec.decode(image, password), mode: hit.mode };
}
