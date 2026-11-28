/**
 * Whether a photo's license lets us keep a copy. Mirrors backend `FreeLicense.java`: CC0, public domain (`PD`,
 * `PD-old` and the like), CC BY and CC BY-SA of any version. Case, hyphens, underscores and whitespace do not matter.
 * NonCommercial/NoDerivatives, "all rights reserved", unknown or missing licenses are not free.
 */
const FREE = /^(?:cc0(?: \d+(?:\.\d+)?)?|public domain|pd(?: [a-z0-9.]+)*|cc by(?: sa)?(?: \d+(?:\.\d+)?)?)$/;

export function isFreeLicense(license: string | null | undefined): boolean {
  if (license == null) return false;
  const normalized = license.toLowerCase().replace(/[\s_-]+/g, " ").trim();
  return FREE.test(normalized);
}
