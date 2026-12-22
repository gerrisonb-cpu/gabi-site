import { expiresAtFrom } from "./questions.mjs";
import { formatManila, manilaIsoOffset, receiptLog } from "./time.mjs";

const PAID_TYPES = new Set(["checkout_session.payment.paid", "payment.paid"]);
const HEX = /^[0-9a-f]+$/i;

function timingSafeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  if (left.length !== right.length || !HEX.test(left) || !HEX.test(right)) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

async function hmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * PayMongo Paymongo-Signature: t=<unix seconds>,te=<test hex>,li=<live hex>
 * Signed payload is `${t}.${rawBody}` HMAC-SHA256 with the webhook secret.
 * Either te or li may match, depending on livemode.
 */
export async function verifyPaymongoSignature({ rawBody, header, secret, nowMs = Date.now(), toleranceSec = 300 }) {
  if (!secret) return { ok: false, reason: "missing" };
  if (!header || typeof header !== "string") return { ok: false, reason: "missing" };
  const parts = {};
  for (const piece of header.split(",")) {
    const idx = piece.indexOf("=");
    if (idx === -1) continue;
    parts[piece.slice(0, idx).trim()] = piece.slice(idx + 1).trim();
  }
  if (!parts.t || !/^\d+$/.test(parts.t)) return { ok: false, reason: "timestamp" };
  const age = Math.abs(nowMs / 1000 - Number(parts.t));
  if (age > toleranceSec) return { ok: false, reason: "stale" };
  const mac = await hmacHex(secret, `${parts.t}.${rawBody}`);
  const teOk = parts.te ? timingSafeEqualHex(mac, parts.te) : false;
  const liOk = parts.li ? timingSafeEqualHex(mac, parts.li) : false;
  if (!teOk && !liOk) return { ok: false, reason: "mismatch" };
  return { ok: true, mode: liOk && !teOk ? "live" : "test" };
}

function firstPayment(attrs) {
  const direct = Array.isArray(attrs.payments) ? attrs.payments[0] : null;
  if (direct) return direct;
  const nested = attrs.payment_intent && attrs.payment_intent.attributes;
  const list = nested && Array.isArray(nested.payments) ? nested.payments : null;
  return list ? list[0] : null;
}

export function parsePaymongoEvent(body) {
  const data = body && body.data ? body.data : {};
  const attrs = data.attributes || {};
  const inner = attrs.data || {};
  const innerAttrs = inner.attributes || {};
  const payment = inner.type === "payment" ? inner : firstPayment(innerAttrs);
  const paymentAttrs = payment && payment.attributes ? payment.attributes : {};
  const metadata = innerAttrs.metadata || paymentAttrs.metadata || {};
  const source = paymentAttrs.source || {};
  return {
    id: data.id || "",
    type: attrs.type || body.type || "",
    checkoutId: inner.type === "checkout_session" ? inner.id || "" : innerAttrs.checkout_session_id || "",
    paymentId: payment && payment.id ? payment.id : "",
    reference: innerAttrs.reference_number || metadata.reference_code || "",
    paymentMethod: source.type || innerAttrs.payment_method_used || paymentAttrs.payment_method_used || "",
  };
}

function matches(order, event) {
  if (event.checkoutId && order.paymongo_checkout_id === event.checkoutId) return true;
  if (event.reference && order.reference_code === event.reference) return true;
  if (event.paymentId && order.paymongo_payment_id === event.paymentId) return true;
  return false;
}

/**
 * Decide what a verified event should do.
 * Duplicate when the event id was already applied, or the order is already paid,
 * or an activation already exists for the order.
 */
export function planPayment(state, event) {
  if (!event || !event.id) return { action: "invalid" };
  const seen = new Set(state.seenEventIds || []);
  if (seen.has(event.id)) return { action: "duplicate", eventId: event.id };
  if (!PAID_TYPES.has(event.type)) return { action: "ignore", eventId: event.id };
  const order = (state.orders || []).find((row) => matches(row, event));
  if (!order) return { action: "not_found", eventId: event.id };
  const already = (state.activations || []).some((row) => row.order_id === order.id);
  if (order.status === "paid" || already) {
    return { action: "duplicate", eventId: event.id, order };
  }
  const paidAt = event.paidAt || new Date().toISOString();
  const expiresAt = expiresAtFrom(paidAt);
  return {
    action: "activate",
    eventId: event.id,
    order,
    patch: {
      status: "paid",
      paid_at: paidAt,
      payment_method: event.paymentMethod || null,
      paymongo_payment_id: event.paymentId || null,
      paymongo_checkout_id: event.checkoutId || order.paymongo_checkout_id || null,
    },
    activation: {
      order_id: order.id,
      access_token_hash: event.accessTokenHash,
      questions_limit: 50,
      questions_used: 0,
      status: "active",
      activated_at: paidAt,
      expires_at: expiresAt.toISOString(),
    },
    receipt: {
      ...receiptLog(
        {
          reference_code: order.reference_code,
          amount_php: order.amount_php,
          vatable_sales_php: order.vatable_sales_php,
          vat_php: order.vat_php,
        },
        new Date(paidAt),
      ),
      expires_at: expiresAt.toISOString(),
      expires_at_manila: formatManila(expiresAt),
      expires_at_manila_iso: manilaIsoOffset(expiresAt),
    },
  };
}
