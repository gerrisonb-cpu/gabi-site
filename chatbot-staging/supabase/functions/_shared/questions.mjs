import { QUESTIONS_LIMIT } from "./money.mjs";
import { validateChatMessage } from "./validate.mjs";

export { QUESTIONS_LIMIT };

export function freshActivation() {
  return {
    questions_limit: QUESTIONS_LIMIT,
    questions_used: 0,
    status: "active",
  };
}

export function questionsRemaining(activation) {
  return Math.max(0, activation.questions_limit - activation.questions_used);
}

export function questionsLabel(activation) {
  return `${questionsRemaining(activation)} of ${activation.questions_limit}`;
}

export function isLocked(activation) {
  return activation.status !== "active" || questionsRemaining(activation) <= 0;
}

/**
 * Accept one customer question.
 * A blank message does not consume a question.
 * The 50th accepted question locks the pack. The next one is refused.
 */
export function askQuestion(activation, content) {
  const checked = validateChatMessage(content);
  if (!checked.ok) {
    return { ok: false, reason: "blank", error: checked.error, activation };
  }
  if (isLocked(activation)) {
    const status = questionsRemaining(activation) <= 0 ? "locked" : activation.status;
    return {
      ok: false,
      reason: "locked",
      error: "This pack has no questions left.",
      activation: { ...activation, status },
      remaining: questionsRemaining({ ...activation, status }),
      label: questionsLabel(activation),
    };
  }
  const questions_used = activation.questions_used + 1;
  const next = {
    ...activation,
    questions_used,
    status: questions_used >= activation.questions_limit ? "locked" : "active",
  };
  return {
    ok: true,
    reason: "accepted",
    message: checked.message,
    activation: next,
    remaining: questionsRemaining(next),
    locked: next.status === "locked",
    label: questionsLabel(next),
  };
}
