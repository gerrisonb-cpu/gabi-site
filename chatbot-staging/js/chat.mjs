import { guidanceReply } from "../lib/guidance.mjs";
import { askQuestion, questionsLabel } from "../lib/questions.mjs";
import { formatManila } from "../lib/time.mjs";
import { loadSession, saveSession } from "./session.mjs";

const app = document.querySelector("#chat-app");
const gate = document.querySelector("#chat-gate");
const log = document.querySelector("#chat-log");
const form = document.querySelector("#chat-form");
const lock = document.querySelector("#chat-lock");
const label = document.querySelector("#q-label");
const error = document.querySelector("#chat-error");
const params = new URLSearchParams(location.search);
const reference = params.get("reference") || "";

let session = loadSession();
if (session && reference && session.order.reference_code !== reference) session = null;
if (session && session.order.status !== "paid") session = null;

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
  const locked = session.activation.status === "locked" || session.activation.questions_used >= session.activation.questions_limit;
  if (label) label.textContent = questionsLabel(session.activation);
  if (form) form.hidden = locked;
  if (lock) lock.hidden = !locked;
  log.replaceChildren();
  if (!session.messages.length) {
    addBubble(
      "assistant",
      "Ask a general question about FPA pesticide or fertilizer registration in the Philippines. This pack includes 50 questions. Answers are general information, not an FPA or FDA ruling.",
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
    const result = askQuestion(session.activation, field.value);
    if (!result.ok) {
      if (error) error.textContent = result.error;
      if (result.reason === "locked") {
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
