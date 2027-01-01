import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { buildCheckoutBody, PAYMENT_METHOD_TYPES } from "../lib/checkout.mjs";
import { offerAmounts, phpDecimal, vatFromInclusiveCentavos } from "../lib/money.mjs";
import { guidanceReply, SYSTEM_PROMPT } from "../lib/guidance.mjs";
import { askQuestion, bundleHeadsUp, expiresAtFrom, freshActivation, isExpired, lockMessage, passState, questionsLabel } from "../lib/questions.mjs";
import { formatTranscript } from "../lib/transcript.mjs";
import { formatManila, manilaIsoOffset, receiptLog } from "../lib/time.mjs";
import { validateActivation, validateChatMessage, validateQuote } from "../lib/validate.mjs";
import { parsePaymongoEvent, planPayment, verifyPaymongoSignature } from "../lib/webhook.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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

async function signatureHeader(secret, rawBody, timestampSec, mode) {
  const mac = await hmacHex(secret, `${timestampSec}.${rawBody}`);
  const te = mode === "te" ? mac : "ab".repeat(32);
  const li = mode === "li" ? mac : "cd".repeat(32);
  return `t=${timestampSec},te=${te},li=${li}`;
}

test("VAT-inclusive PHP 499 splits into 445.54 and 53.46", () => {
  const split = vatFromInclusiveCentavos(49900);
  assert.equal(split.amount, 49900);
  assert.equal(split.vatable, 44554);
  assert.equal(split.vat, 5346);
  assert.equal(split.vatable + split.vat, 49900);
  assert.equal(phpDecimal(split.vatable), "445.54");
  assert.equal(phpDecimal(split.vat), "53.46");
  assert.equal(phpDecimal(split.amount), "499.00");
  const offer = offerAmounts();
  assert.equal(offer.amount_php, "499.00");
  assert.equal(offer.vatable_sales_php, "445.54");
  assert.equal(offer.vat_php, "53.46");
  assert.equal(offer.questions_limit, 50);
  assert.equal(Number(offer.vatable_sales_php) + Number(offer.vat_php), 499);
});

test("checkout charges 49900 centavos on QR Ph and the e-wallet rails", () => {
  const body = buildCheckoutBody({
    reference: "GABI-20261220-ABCD",
    customer: { customer_name: "Ana Cruz", email: "ana@example.com", company: "Cruz Farms", product_type: "pesticide" },
    successUrl: "https://gabi.ph/chatbot-staging/confirmed.html?reference=GABI-20261220-ABCD",
    cancelUrl: "https://gabi.ph/chatbot-staging/activate.html?cancelled=1",
  });
  const attrs = body.data.attributes;
  assert.deepEqual(attrs.payment_method_types, ["qrph", "gcash", "paymaya", "grab_pay"]);
  assert.deepEqual(PAYMENT_METHOD_TYPES, ["qrph", "gcash", "paymaya", "grab_pay"]);
  assert.equal(attrs.line_items[0].currency, "PHP");
  assert.equal(attrs.line_items[0].amount, 49900);
  assert.equal(attrs.reference_number, "GABI-20261220-ABCD");
});

test("50 questions are accepted and the next one locks at 0 of 50", () => {
  let activation = freshActivation();
  assert.equal(questionsLabel(activation), "50 of 50 messages left");
  const blank = askQuestion(activation, "   \n  ");
  assert.equal(blank.ok, false);
  assert.equal(blank.reason, "blank");
  assert.equal(activation.questions_used, 0);

  for (let i = 1; i <= 49; i++) {
    const step = askQuestion(activation, `Question ${i}`);
    assert.equal(step.ok, true);
    assert.equal(step.locked, false);
    activation = step.activation;
  }
  assert.equal(questionsLabel(activation), "1 of 50 messages left");
  const last = askQuestion(activation, "Question 50");
  assert.equal(last.ok, true);
  assert.equal(last.locked, true);
  assert.equal(last.label, "0 of 50 messages left");
  activation = last.activation;
  assert.equal(activation.status, "locked");
  assert.equal(activation.questions_used, 50);

  const blocked = askQuestion(activation, "Question 51");
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "cap");
  assert.equal(blocked.activation.questions_used, 50);
  assert.equal(questionsLabel(blocked.activation), "0 of 50 messages left");
});

test("a pass expires 30 days after activation, shown in Philippine time", () => {
  const start = new Date("2026-12-20T07:39:00.000Z");
  const expires = expiresAtFrom(start);
  assert.equal(expires.toISOString(), "2027-01-19T07:39:00.000Z");
  assert.equal(formatManila(expires), "19 January 2027, 3:39 pm (Philippine time)");
  const activation = freshActivation(start);
  assert.equal(activation.expires_at, "2027-01-19T07:39:00.000Z");
  const open = passState(activation, new Date("2027-01-19T07:38:59.000Z"));
  assert.equal(open.locked, false);
  assert.equal(open.label, "50 of 50 messages left");
  const ended = passState(activation, expires);
  assert.equal(ended.reason, "expired");
  assert.equal(ended.showQuestions, false);
  assert.equal(ended.label, null);
});

test("expiry locks the chat even when questions remain", () => {
  const start = new Date("2026-12-20T07:39:00.000Z");
  const activation = { ...freshActivation(start), questions_used: 10 };
  const now = new Date("2027-01-19T07:39:00.000Z");
  const result = askQuestion(activation, "Is this pass still open?", now);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "expired");
  assert.equal(result.activation.questions_used, 10);
  const notice = lockMessage(activation, now);
  assert.equal(notice.showQuestions, false);
  assert.equal(notice.title, "This 30-day pass has ended");
  assert.match(notice.body, /19 January 2027/);
  assert.doesNotMatch(notice.title, /of 50/);
});

test("the 50th question locks the pass while days remain", () => {
  const start = new Date("2026-12-20T07:39:00.000Z");
  const now = new Date("2026-12-25T01:00:00.000Z");
  const activation = { ...freshActivation(start), questions_used: 49 };
  assert.equal(isExpired(activation, now), false);
  const last = askQuestion(activation, "Question 50", now);
  assert.equal(last.ok, true);
  assert.equal(last.locked, true);
  assert.equal(last.reason, "cap");
  assert.equal(last.label, "0 of 50 messages left");
  const blocked = askQuestion(last.activation, "Question 51", now);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "cap");
  assert.equal(isExpired(blocked.activation, now), false);
  assert.equal(lockMessage(last.activation, now).showQuestions, true);
});

test("PayMongo signature accepts te or li and rejects tampering, staleness, and a second paid event", async () => {
  const secret = "whsec_test_only";
  const raw = JSON.stringify({
    data: {
      id: "evt_paid_1",
      attributes: {
        type: "checkout_session.payment.paid",
        data: {
          id: "cs_123",
          type: "checkout_session",
          attributes: {
            reference_number: "GABI-20261220-ABCD",
            payments: [{ id: "pay_123", attributes: { source: { type: "gcash" } } }],
          },
        },
      },
    },
  });
  const nowMs = Date.parse("2026-12-20T07:39:00.000Z");
  const stamp = Math.floor(nowMs / 1000);
  const te = await signatureHeader(secret, raw, stamp, "te");
  const li = await signatureHeader(secret, raw, stamp, "li");
  assert.equal((await verifyPaymongoSignature({ rawBody: raw, header: te, secret, nowMs })).ok, true);
  assert.equal((await verifyPaymongoSignature({ rawBody: raw, header: li, secret, nowMs })).mode, "live");
  assert.equal((await verifyPaymongoSignature({ rawBody: `${raw} `, header: te, secret, nowMs })).reason, "mismatch");
  assert.equal((await verifyPaymongoSignature({ rawBody: raw, header: te, secret: "other", nowMs })).reason, "mismatch");
  assert.equal((await verifyPaymongoSignature({ rawBody: raw, header: "", secret, nowMs })).reason, "missing");
  assert.equal((await verifyPaymongoSignature({ rawBody: raw, header: te, secret, nowMs: nowMs + 301000 })).reason, "stale");

  const parsed = parsePaymongoEvent(JSON.parse(raw));
  assert.equal(parsed.id, "evt_paid_1");
  assert.equal(parsed.type, "checkout_session.payment.paid");
  assert.equal(parsed.checkoutId, "cs_123");
  assert.equal(parsed.paymentId, "pay_123");
  assert.equal(parsed.reference, "GABI-20261220-ABCD");
  assert.equal(parsed.paymentMethod, "gcash");

  const order = {
    id: "order-1",
    reference_code: "GABI-20261220-ABCD",
    amount_php: "499.00",
    vatable_sales_php: "445.54",
    vat_php: "53.46",
    status: "pending",
    paymongo_checkout_id: "cs_123",
    paymongo_payment_id: null,
  };
  const event = {
    id: parsed.id,
    type: parsed.type,
    checkoutId: parsed.checkoutId,
    paymentId: parsed.paymentId,
    reference: parsed.reference,
    paymentMethod: parsed.paymentMethod,
    paidAt: "2026-12-20T07:39:00.000Z",
    accessTokenHash: "abc123",
  };
  const state = { orders: [order], activations: [], seenEventIds: [] };
  const first = planPayment(state, event);
  assert.equal(first.action, "activate");
  assert.equal(first.activation.questions_limit, 50);
  assert.equal(first.activation.questions_used, 0);
  assert.equal(first.activation.expires_at, "2027-01-19T07:39:00.000Z");
  assert.equal(first.receipt.expires_at_manila, "19 January 2027, 3:39 pm (Philippine time)");
  assert.equal(first.receipt.expires_at_manila_iso, "2027-01-19T15:39:00+08:00");
  assert.equal(first.receipt.vatable_sales_php, "445.54");
  assert.equal(first.receipt.vat_php, "53.46");
  assert.equal(first.receipt.paid_at_manila_iso, "2026-12-20T15:39:00+08:00");
  assert.match(first.receipt.paid_at_manila, /Philippine time/);
  assert.doesNotMatch(first.receipt.paid_at_manila, /07:39/);

  order.status = "paid";
  order.paymongo_payment_id = "pay_123";
  state.activations.push(first.activation);
  const replay = planPayment(state, event);
  assert.equal(replay.action, "duplicate");
  const followUp = planPayment(state, { ...event, id: "evt_paid_2", type: "payment.paid" });
  assert.equal(followUp.action, "duplicate");
  const fresh = { orders: [{ ...order, status: "pending", paymongo_payment_id: null }], activations: [], seenEventIds: [event.id] };
  assert.equal(planPayment(fresh, event).action, "duplicate");
});

test("forms reject blank and whitespace-only submissions", () => {
  const emptyQuote = validateQuote({ customer_name: "  ", email: "", company: "\n", product_details: "   " });
  assert.equal(emptyQuote.ok, false);
  assert.ok(emptyQuote.errors.customer_name);
  assert.ok(emptyQuote.errors.email);
  assert.ok(emptyQuote.errors.company);
  assert.ok(emptyQuote.errors.product_details);

  const quote = validateQuote({
    customer_name: "Ana Cruz",
    email: "ana@example.com",
    company: "Cruz Farms",
    product_details: "Glyphosate 480 SL, new pesticide registration.",
  });
  assert.equal(quote.ok, true);

  const unpaid = validateActivation({
    customer_name: "Ana Cruz",
    email: "ana@example.com",
    company: "Cruz Farms",
    product_type: "pesticide",
    tin_optional: "",
    consent: "",
  });
  assert.equal(unpaid.ok, false);
  assert.ok(unpaid.errors.consent);

  const badTin = validateActivation({
    customer_name: "Ana Cruz",
    email: "not-an-email",
    company: "Cruz Farms",
    product_type: "",
    tin_optional: "123",
    consent: "yes",
  });
  assert.equal(badTin.ok, false);
  assert.ok(badTin.errors.email);
  assert.ok(badTin.errors.product_type);
  assert.ok(badTin.errors.tin_optional);

  const ready = validateActivation({
    customer_name: " Ana Cruz ",
    email: "ana@example.com",
    company: "Cruz Farms",
    product_type: "fertilizer",
    tin_optional: "123-456-789-000",
    consent: true,
  });
  assert.equal(ready.ok, true);
  assert.equal(ready.value.customer_name, "Ana Cruz");
  assert.equal(validateChatMessage("  ").ok, false);
  assert.equal(validateChatMessage("What is an EUP?").ok, true);
  assert.equal(validateChatMessage("  ").error, "Enter a message.");
});

test("10 or fewer messages left shows a bundle heads-up, and a blank send does not count", () => {
  const start = new Date("2026-12-20T07:39:00.000Z");
  const now = new Date("2026-12-21T00:00:00.000Z");
  const eleven = { ...freshActivation(start), questions_used: 39 };
  const ten = { ...freshActivation(start), questions_used: 40 };
  const one = { ...freshActivation(start), questions_used: 49 };
  assert.equal(bundleHeadsUp(eleven, now), null);
  assert.match(bundleHeadsUp(ten, now), /10 or fewer messages left/);
  assert.match(bundleHeadsUp(one, now), /one message/);
  const expired = { ...ten, expires_at: "2026-12-20T00:00:00.000Z" };
  assert.equal(bundleHeadsUp(expired, now), null);
  const blank = askQuestion(ten, "   ", now);
  assert.equal(blank.ok, false);
  assert.equal(blank.activation.questions_used, 40);
  const sent = askQuestion(ten, "List the steps and the documents.", now);
  assert.equal(sent.ok, true);
  assert.equal(sent.activation.questions_used, 41);
});

test("the transcript stays formatted for copy after the pass locks", () => {
  const text = formatTranscript({
    reference: "GABI-20261220-AB3K",
    validUntil: "19 January 2027, 3:39 pm (Philippine time)",
    messages: [
      { role: "user", content: "What documents does an EUP need?", at: "20 December 2026, 4:14 pm (Philippine time)" },
      { role: "assistant", content: "Steps\n1. File the permit.", at: "20 December 2026, 4:14 pm (Philippine time)" },
    ],
  });
  assert.match(text, /Reference: GABI-20261220-AB3K/);
  assert.match(text, /You — 20 December 2026/);
  assert.match(text, /GABI — 20 December 2026/);
  assert.match(text, /What documents does an EUP need/);
});

test("a reply states steps, documents, timelines, and caveats in one message", () => {
  assert.match(SYSTEM_PROMPT, /Steps, Documents, Timelines, Caveats/);
  const reply = guidanceReply("What is an EUP for a new pesticide, which documents are needed, and how long does it take?");
  assert.match(reply, /^Steps\n1\. /);
  assert.match(reply, /Documents\n-/);
  assert.match(reply, /Timelines\n/);
  assert.match(reply, /does not promise a number of days/);
  assert.match(reply, /Caveats\n-/);
  assert.match(reply, /Experimental Use Permit/);
});

test("Manila time is UTC+8, not a raw Zulu timestamp", () => {
  const date = new Date("2026-12-20T07:39:00.000Z");
  assert.equal(manilaIsoOffset(date), "2026-12-20T15:39:00+08:00");
  assert.equal(formatManila(date), "20 December 2026, 3:39 pm (Philippine time)");
  const log = receiptLog({ reference_code: "GABI-20261220-ABCD", amount_php: "499.00", vatable_sales_php: "445.54", vat_php: "53.46" }, date);
  assert.equal(log.timezone, "Asia/Manila");
  assert.equal(log.paid_at_manila_iso.endsWith("+08:00"), true);
});

test("customer pages hide staff tools and keep the single offer", async () => {
  const files = [];
  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "test") continue;
        await walk(full);
      } else if (/\.(html|mjs|css|md|sql|ts)$/.test(entry.name)) files.push(full);
    }
  }
  await walk(root);
  const banned = [
    /placeholder/i,
    /\bstub\b/i,
    /test build/i,
    /jeff has not/i,
    /fin daily/i,
    /admin\.html/i,
    /manual unlock/i,
    /\bdesk\b/i,
  ];
  for (const file of files) {
    const text = await readFile(file, "utf8");
    for (const pattern of banned) {
      assert.equal(pattern.test(text), false, `${path.relative(root, file)} matched ${pattern}`);
    }
  }
  const landing = await readFile(path.join(root, "index.html"), "utf8");
  for (const phrase of ["30-Day Chatbot Pass", "50 messages", "PHP 499", "PHP 499.00", "PHP 445.54", "PHP 53.46", "whichever comes first", "no auto-renewal", "90 days of purchase", "1 pass max per engagement, non-stackable", "QR Ph", "GCash", "GoTyme", "Maya", "GrabPay", "SPayLater", "Request a Full-Service FPA Quotation", "../index.html", "../services.html", "../disclaimer.html"]) {
    assert.equal(landing.includes(phrase), true, phrase);
  }
  const confirmed = await readFile(path.join(root, "confirmed.html"), "utf8");
  assert.equal(confirmed.includes("Payment Received — Your Chatbot Is Active"), true);
  const chat = await readFile(path.join(root, "chat.html"), "utf8");
  assert.equal(chat.includes("50 of 50 messages left"), true);
  assert.equal(chat.includes("0 of 50 messages left"), true);
  assert.equal(chat.includes("Copy transcript"), true);
  assert.equal(chat.includes("../disclaimer.html"), true);
  const quote = await readFile(path.join(root, "quote.html"), "utf8");
  const credit = "1 pass max per engagement, non-stackable";
  assert.equal(quote.includes(credit), true);
  assert.equal(confirmed.includes(credit), true);
  assert.equal(quote.includes("pass_reference"), true);
  const sql = await readFile(path.join(root, "supabase/migrations/001_chatbot_activations.sql"), "utf8");
  for (const table of ["chatbot_orders", "chatbot_activations", "chatbot_messages", "quote_requests"]) {
    assert.equal(sql.includes(table), true);
  }
  assert.match(sql, /amount_php numeric\(10, 2\) not null default 499\.00/);
  assert.match(sql, /questions_limit integer not null default 50/);
  assert.match(sql, /questions_used integer not null default 0/);
  assert.match(sql, /expires_at timestamptz not null/);
  assert.match(sql, /activated_at \+ interval '30 days'/);
});
