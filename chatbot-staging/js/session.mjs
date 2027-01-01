import { offerAmounts } from "../lib/money.mjs";
import { expiresAtFrom, freshActivation } from "../lib/questions.mjs";
import { makeReference } from "../lib/token.mjs";

export const SESSION_KEY = "gabi-chatbot-session";

export function loadSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !data.order || !data.order.reference_code || !data.activation) return null;
    if (!Array.isArray(data.messages)) data.messages = [];
    return data;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

export function beginSession(input, mode, now = new Date()) {
  const amounts = offerAmounts();
  const paid = mode === "device";
  return saveSession({
    mode,
    order: {
      reference_code: makeReference(now),
      customer_name: input.customer_name,
      email: input.email,
      company: input.company,
      product_type: input.product_type,
      tin_optional: input.tin_optional || "",
      amount_php: amounts.amount_php,
      vatable_sales_php: amounts.vatable_sales_php,
      vat_php: amounts.vat_php,
      status: paid ? "paid" : "pending",
      paid_at: paid ? now.toISOString() : null,
    },
    activation: freshActivation(now),
    messages: [],
  });
}

export function markPaid(session, paidAt) {
  const at = paidAt || new Date().toISOString();
  const start = new Date(at);
  return saveSession({
    ...session,
    order: { ...session.order, status: "paid", paid_at: at },
    activation: {
      ...session.activation,
      activated_at: start.toISOString(),
      expires_at: expiresAtFrom(start).toISOString(),
      status: (session.activation.questions_used || 0) >= (session.activation.questions_limit || 50) ? "locked" : "active",
    },
  });
}
