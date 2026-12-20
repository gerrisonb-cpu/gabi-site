import { guidanceReply } from "../lib/guidance.mjs";
import { askQuestion, bundleHeadsUp, expiresAtFrom, lockMessage, passState } from "../lib/questions.mjs";
import { formatTranscript } from "../lib/transcript.mjs";
import { formatManila } from "../lib/time.mjs";
import { loadSession, saveSession } from "./session.mjs";

const app = document.querySelector("#chat-app");
const gate = document.querySelector("#chat-gate");
const log = document.querySelector("#chat-log");
const form = document.querySelector("#chat-form");
const lock = document.querySelector("#chat-lock");
const lockTitle = document.querySelector("#lock-title");
const lockCopy = document.querySelector("#lock-copy");
const count = document.querySelector("#q-count");
const label = document.querySelector("#q-label");
const validUntil = document.querySelector("#valid-until");
const bundle = document.querySelector("#bundle-note");
const copyButton = document.querySelector("#copy-transcript");
const copyStatus = document.querySelector("#copy-status");
const error = document.querySelector("#chat-error");
const params = new URLSearchParams(location.search);
const reference = params.get("reference") || "";

let session = loadSession();
if (session && reference && session.order.reference_code !== reference) session = null;
if (session && session.order.status !== "paid") session = null;
if (session && !session.activation.expires_at) {
  const start = session.activation.activated_at || session.order.paid_at || new Date().toISOString();
  session.activation.activated_at = start;
  session.activation.expires_at = expiresAtFrom(start).toISOString();
  saveSession(session);
}

function stamp(iso) {
  const date = iso ? new Date(iso) : new Date();
  return formatManila(date);
}

function addBubble(role, content, at) {
  const item = document.createElement("article");
  item.className = `bubble ${role}`;
  const who = document.createElement("p");
  who.className = "who";
  who.textContent = role === "user" ? "You" : "GABI";
  const body = document.createElement("p");
  body.textContent = content;
  const time = document.createElement("p");
  time.className = "when";
  time.textContent = stamp(at);
  item.append(who, body, time);
  log.append(item);
}

function render() {
  const open = Boolean(session);
  if (gate) gate.hidden = open;
  if (app) app.hidden = !open;
  if (!open) return;
  const now = new Date();
  const state = passState(session.activation, now);
  const notice = state.locked ? lockMessage(session.activation, now) : null;
  if (count) count.hidden = !state.showQuestions;
  if (label && state.label) label.textContent = state.label;
  if (validUntil && session.activation.expires_at) {
    const when = formatManila(new Date(session.activation.expires_at));
    validUntil.textContent = state.expired ? `Ended ${when}` : `Valid until ${when}`;
  }
  if (form) form.hidden = state.locked;
  if (lock) lock.hidden = !state.locked;
  if (notice && lockTitle) lockTitle.textContent = notice.title;
  if (notice && lockCopy) lockCopy.textContent = notice.body;
  const headsUp = bundleHeadsUp(session.activation, now);
  if (bundle) {
    bundle.hidden = !headsUp;
    bundle.textContent = headsUp || "";
  }
  const code = session.order.reference_code;
  document.querySelectorAll("[data-quote]").forEach((link) => {
    link.href = code ? `quote.html?reference=${encodeURIComponent(code)}` : "quote.html";
  });
  log.replaceChildren();
  const until = session.activation.expires_at ? formatManila(new Date(session.activation.expires_at)) : "";
  if (!session.messages.length) {
    addBubble(
      "assistant",
      `Ask about FPA pesticide or fertilizer registration in the Philippines. This 30-day pass includes up to 50 messages and is valid until ${until}, whichever comes first. Each reply covers the steps, documents, timelines, and caveats in one message. Answers are general information, not an FPA or FDA ruling.`,
      session.order.paid_at,
    );
  }
  for (const message of session.messages) addBubble(message.role, message.content, message.at);
  log.scrollTop = log.scrollHeight;
}

render();

if (form) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!session) return;
    const field = form.elements.namedItem("question");
    const result = askQuestion(session.activation, field.value, new Date());
    if (!result.ok) {
      if (error) error.textContent = result.error;
      if (result.reason === "expired" || result.reason === "cap" || result.reason === "closed") {
        session.activation = result.activation;
        saveSession(session);
        render();
      }
      return;
    }
    if (error) error.textContent = "";
    const at = new Date().toISOString();
    session.activation = result.activation;
    session.messages.push({ role: "user", content: result.message, at });
    session.messages.push({ role: "assistant", content: guidanceReply(result.message), at });
    saveSession(session);
    field.value = "";
    render();
  });
}

if (copyButton) {
  copyButton.addEventListener("click", async () => {
    if (!session) return;
    const until = session.activation.expires_at ? formatManila(new Date(session.activation.expires_at)) : "";
    const visible = [];
    if (!session.messages.length) {
      const greeting = log.querySelector(".bubble.assistant p:nth-of-type(2)");
      visible.push({
        role: "assistant",
        content: greeting ? greeting.textContent : "",
        at: stamp(session.order.paid_at),
      });
    }
    for (const message of session.messages) {
      visible.push({ role: message.role, content: message.content, at: stamp(message.at) });
    }
    const text = formatTranscript({
      reference: session.order.reference_code,
      validUntil: until,
      messages: visible,
    });
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
      else throw new Error("clipboard");
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    if (copyStatus) copyStatus.textContent = "Copied";
    copyButton.textContent = "Copied";
  });
}
