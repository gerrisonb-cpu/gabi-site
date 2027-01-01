const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeReference(date, bytes) {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const bag = {};
  for (const part of dtf.formatToParts(date)) bag[part.type] = part.value;
  const raw = bytes && bytes.length >= 4 ? bytes : crypto.getRandomValues(new Uint8Array(4));
  let suffix = "";
  for (let i = 0; i < 4; i++) suffix += ALPHABET[raw[i] % ALPHABET.length];
  return `GABI-${bag.year}${bag.month}${bag.day}-${suffix}`;
}

export async function sha256Hex(value) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Raw token is returned once to the caller. Only the hash is stored. */
export async function newAccessToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const hash = await sha256Hex(token);
  return { token, hash };
}
