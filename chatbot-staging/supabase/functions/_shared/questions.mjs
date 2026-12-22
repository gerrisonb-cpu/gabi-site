import { QUESTIONS_LIMIT } from "./money.mjs";
import { formatManila } from "./time.mjs";
import { validateChatMessage } from "./validate.mjs";

export { QUESTIONS_LIMIT };

/** Same length as PostgreSQL `interval '30 days'` on timestamptz: 30 × 24 hours. */
export const PASS_DAYS = 30;
const PASS_MS = PASS_DAYS * 24 * 60 * 60 * 1000;

export function expiresAtFrom(activatedAt) {
  const start = activatedAt instanceof Date ? activatedAt : new Date(activatedAt);
  return new Date(start.getTime() + PASS_MS);
}

export function freshActivation(now = new Date()) {
  const start = now instanceof Date ? now : new Date(now);
  return {
    questions_limit: QUESTIONS_LIMIT,
    questions_used: 0,
    status: "active",
    activated_at: start.toISOString(),
    expires_at: expiresAtFrom(start).toISOString(),
  };
}

export function questionsRemaining(activation) {
  return Math.max(0, activation.questions_limit - activation.questions_used);
}

export function questionsLabel(activation) {
  return `${questionsRemaining(activation)} of ${activation.questions_limit} messages left`;
}

/** Heads-up while the pass is open and 10, 9, … or 1 messages remain. */
export function bundleHeadsUp(activation, now = new Date()) {
  const state = passState(activation, now);
  if (state.locked) return null;
  const left = questionsRemaining(activation);
  if (left < 1 || left > 10) return null;
  return "10 or fewer messages left. Put follow-up points in this one message so the reply can cover them together.";
}

export function isExpired(activation, now = new Date()) {
  if (!activation.expires_at) return false;
  const at = now instanceof Date ? now : new Date(now);
  return at.getTime() >= new Date(activation.expires_at).getTime();
}

export function isCapReached(activation) {
  return questionsRemaining(activation) <= 0;
}

/**
 * null while the pass is open.
 * "expired" when now >= expires_at, even if questions remain.
 * "cap" when the 50 questions are used and the window is still open.
 */
export function passState(activation, now = new Date()) {
  const expired = isExpired(activation, now);
  const cap = isCapReached(activation);
  let reason = null;
  if (expired) reason = "expired";
  else if (cap || activation.status === "locked" || activation.status === "revoked") reason = activation.status === "revoked" ? "closed" : "cap";
  return {
    expired,
    capReached: cap,
    locked: reason !== null,
    reason,
    label: expired ? null : questionsLabel(activation),
    showQuestions: !expired,
  };
}

export function isLocked(activation, now = new Date()) {
  return passState(activation, now).locked;
}

export function lockMessage(activation, now = new Date()) {
  const state = passState(activation, now);
  if (!state.locked) return null;
  const until = activation.expires_at ? formatManila(new Date(activation.expires_at)) : "";
  if (state.reason === "expired") {
    const alsoCap = state.capReached ? " The 50 messages were used as well." : "";
    return {
      reason: "expired",
      title: "This 30-day pass has ended",
      body: `It was valid until ${until}.${alsoCap} Buy another 30-day pass for PHP 499, or request a free full-service FPA quotation. One-time payment, no auto-renewal. The PHP 499 pass fee may be credited toward a formal GABI engagement signed within 90 days of purchase (1 pass max per engagement, non-stackable).`,
      showQuestions: false,
    };
  }
  return {
    reason: state.reason,
    title: "0 of 50 messages left — the message limit is reached",
    body: `You have used all 50 messages. This window runs until ${until}, and no messages remain. Buy another 30-day pass for PHP 499, or request a free full-service FPA quotation. One-time payment, no auto-renewal. The PHP 499 pass fee may be credited toward a formal GABI engagement signed within 90 days of purchase (1 pass max per engagement, non-stackable).`,
    showQuestions: true,
  };
}

/**
 * Accept one customer message.
 * A blank send does not count. One non-blank user message that receives a reply counts as one.
 * The pass locks when the 30-day window has ended or the 50th message is used.
 */
export function askQuestion(activation, content, now = new Date()) {
  const checked = validateChatMessage(content);
  if (!checked.ok) {
    return { ok: false, reason: "blank", error: checked.error, activation };
  }
  const state = passState(activation, now);
  if (state.locked) {
    const message = lockMessage(activation, now);
    return {
      ok: false,
      reason: state.reason,
      error: message ? message.title : "This pass is closed.",
      activation: { ...activation, status: activation.status === "revoked" ? "revoked" : "locked" },
      remaining: state.showQuestions ? questionsRemaining(activation) : null,
      label: state.label,
    };
  }
  const questions_used = activation.questions_used + 1;
  const capped = questions_used >= activation.questions_limit;
  const next = {
    ...activation,
    questions_used,
    status: capped ? "locked" : "active",
  };
  return {
    ok: true,
    reason: capped ? "cap" : "accepted",
    message: checked.message,
    activation: next,
    remaining: questionsRemaining(next),
    locked: capped,
    label: questionsLabel(next),
  };
}
