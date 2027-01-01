/** Full URL of the create-checkout function. Empty keeps payment on this device. */
export const CHECKOUT_ENDPOINT = "";

export function checkoutEndpoint() {
  const value = (CHECKOUT_ENDPOINT || "").trim();
  if (!value) return "";
  try {
    const url = new URL(value);
    const local = url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
    if (url.protocol === "https:" || local) return url.href;
  } catch {
    return "";
  }
  return "";
}
