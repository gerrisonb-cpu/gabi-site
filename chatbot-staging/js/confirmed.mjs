import { questionsLabel } from "../lib/questions.mjs";
import { formatManila } from "../lib/time.mjs";
import { loadSession, markPaid } from "./session.mjs";

const root = document.querySelector("#receipt");
const missing = document.querySelector("#receipt-missing");
const params = new URLSearchParams(location.search);
const reference = params.get("reference") || "";
let session = loadSession();

if (session && reference && session.order.reference_code !== reference) session = null;

if (session && session.order.status !== "paid") {
  if (reference && session.order.reference_code === reference) {
    session = markPaid(session, new Date().toISOString());
  } else {
    session = null;
  }
}

if (!session || !root) {
  if (missing) missing.hidden = false;
  if (root) root.hidden = true;
} else {
  const order = session.order;
  const paid = order.paid_at ? formatManila(new Date(order.paid_at)) : formatManila(new Date());
  const tin = order.tin_optional ? order.tin_optional : "Not supplied";
  root.hidden = false;
  if (missing) missing.hidden = true;
  const set = (id, value) => {
    const node = document.getElementById(id);
    if (node) node.textContent = value;
  };
  set("ref-code", order.reference_code);
  set("ref-name", order.customer_name);
  set("ref-email", order.email);
  set("ref-company", order.company);
  set("ref-tin", tin);
  set("ref-vatable", `PHP ${order.vatable_sales_php}`);
  set("ref-vat", `PHP ${order.vat_php}`);
  set("ref-total", `PHP ${order.amount_php}`);
  set("ref-paid", paid);
  set("ref-questions", questionsLabel(session.activation));
  set("ref-until", session.activation.expires_at ? formatManila(new Date(session.activation.expires_at)) : "—");
  const chat = document.getElementById("open-chat");
  if (chat) chat.href = `chat.html?reference=${encodeURIComponent(order.reference_code)}`;
  document.querySelectorAll("[data-quote]").forEach((link) => {
    link.href = `quote.html?reference=${encodeURIComponent(order.reference_code)}`;
  });
}
