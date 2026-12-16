"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const repo = path.join(root, "..");
const logic = require(path.join(root, "js", "pilot-logic.js"));
const stub = require(path.join(root, "js", "client-stub.js"));

const person = {
  fullName: "Sample Test User",
  email: "sample.user@example.com",
  company: "Sample Company",
  productType: "Sample foliar feed",
  inputKind: "fertilizer",
  origin: "imported",
  consent: true
};

test("registration records the Data Privacy Act fields and refuses a missing consent", () => {
  const pilot = logic.createPilot();
  assert.throws(() => pilot.register({ ...person, consent: false }), /consent/i);
  const saved = pilot.register(person);
  assert.equal(saved.company, "Sample Company");
  assert.equal(saved.productType, "Sample foliar feed");
  assert.equal(saved.inputKind, "fertilizer");
  assert.equal(saved.origin, "imported");
  assert.equal(saved.sentExternally, false);
  assert.match(saved.consentStatement, /questions asked/i);
  assert.match(saved.consentStatement, /quote/i);
  assert.match(saved.consentStatement, /Data Privacy Act/i);
});

test("free tier counts questions, stops at 3, and never mentions a token balance", () => {
  const pilot = logic.createPilot();
  const saved = pilot.register(person);
  const answers = [];
  for (let i = 0; i < 3; i++) {
    answers.push(pilot.ask({ registrantId: saved.id, text: "What is a general EUP step " + (i + 1) + "?" }));
  }
  assert.deepEqual(answers.map((row) => row.questionsAsked), [1, 2, 3]);
  assert.equal(answers[2].questionsAllowed, 3);
  assert.equal(answers[2].questionsLeft, 0);
  assert.equal(answers[2].unit, "questions");
  assert.equal(Object.prototype.hasOwnProperty.call(answers[2], "tokens"), false);
  assert.match(answers[2].answer, /general guidance/i);
  assert.match(answers[2].answer, /not an FPA ruling/i);
  assert.equal(answers[2].sentExternally, false);
  assert.throws(() => pilot.ask({ registrantId: saved.id, text: "One more question" }), /question limit/i);
});

test("a chat pass stays locked until a person unlocks it by hand", () => {
  const pilot = logic.createPilot();
  const saved = pilot.register(person);
  for (let i = 0; i < 3; i++) pilot.ask({ registrantId: saved.id, text: "Free question " + i });
  const order = pilot.createOrder({ registrantId: saved.id, tier: "chat_pass" });
  assert.equal(order.status, "pending_manual");
  assert.equal(order.unlocked, false);
  assert.equal(order.paypalHref, "#paypal-placeholder-chat-pass");
  assert.match(order.paymentReference, /^PAYPAL-PLACEHOLDER-/);
  assert.match(order.amountPlaceholder, /299/);
  assert.match(order.amountPlaceholder, /499/);
  assert.match(order.amountPlaceholder, /placeholder/i);
  assert.equal(order.sentExternally, false);
  assert.throws(
    () => pilot.ask({ registrantId: saved.id, text: "Paid question" }),
    /question limit/i
  );
  const unlocked = pilot.unlock({ orderCode: order.orderCode, staffName: "Pilot desk" });
  assert.equal(unlocked.unlocked, true);
  assert.equal(unlocked.unlockedBy, "Pilot desk");
  const paid = pilot.ask({ registrantId: saved.id, text: "Paid question" });
  assert.equal(paid.tier, "chat_pass");
  assert.equal(paid.questionsAllowed, 20);
  assert.equal(paid.questionsAsked, 1);
  assert.match(paid.answer, /general guidance/i);
  assert.match(paid.answer, /not an FPA ruling/i);
  assert.equal(paid.sentExternally, false);
});

test("email drafts stay with a person and quote requests stay in the pilot", () => {
  const pilot = logic.createPilot();
  const saved = pilot.register(person);
  const order = pilot.createOrder({ registrantId: saved.id, tier: "email" });
  assert.equal(order.paypalHref, "#paypal-placeholder-email");
  assert.match(order.amountPlaceholder, /2,500/);
  assert.match(order.amountPlaceholder, /5,000/);
  assert.throws(
    () => pilot.queueEmail({ registrantId: saved.id, body: "Please look at this label." }),
    /unlock/i
  );
  pilot.unlock({ orderCode: order.orderCode, staffName: "Pilot desk" });
  const draft = pilot.queueEmail({ registrantId: saved.id, body: "Please look at this label." });
  assert.equal(draft.status, "held_for_human_check");
  assert.equal(draft.sentExternally, false);
  assert.match(draft.note, /person checks/i);

  const quote = pilot.requestQuote({ registrantId: saved.id, note: "Full service for this product." });
  assert.equal(quote.quoteRequested, true);
  assert.equal(quote.creditTowardQuotation, "undecided");
  assert.equal(quote.sentExternally, false);
  const again = pilot.register(person);
  assert.equal(again.quoteRequested, false);
  const flagged = pilot.ask({
    registrantId: saved.id,
    text: "What does a dossier usually include?",
    quoteRequested: true
  });
  assert.equal(flagged.quoteRequested, true);
  assert.equal(flagged.sentExternally, false);
});

test("the client stub refuses live Supabase and PayPal credentials and does not call fetch", () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    throw new Error("fetch should not run");
  };
  assert.throws(
    () => stub.createPilotClient({ supabaseUrl: "https://example.supabase.co", anonKey: "eyJhbGci", fetch: fetchImpl }),
    /refus/i
  );
  assert.throws(
    () => stub.createPilotClient({ paypalClientId: "live_client", fetch: fetchImpl }),
    /refus/i
  );
  const client = stub.createPilotClient({ fetch: fetchImpl });
  assert.equal(client.mode, "local-test-only");
  assert.equal(client.network, "disabled");
  const saved = client.register(person);
  assert.equal(saved.sentExternally, false);
  assert.equal(calls.length, 0);
  assert.equal(logic.isPlaceholderPaypalHref("#paypal-placeholder"), true);
  assert.equal(logic.isPlaceholderPaypalHref("#paypal-placeholder-chat-pass"), true);
  assert.equal(logic.isPlaceholderPaypalHref("https://www.paypal.com/cgi-bin/webscr"), false);
  assert.equal(logic.isPlaceholderPaypalHref("https://www.paypal.com/ncp/payment/EXAMPLE"), false);
});

test("Fin's daily export is labeled sample data and has the invoice columns", () => {
  const rows = logic.sampleOrdersForDay("2026-12-16");
  assert.ok(rows.length >= 2);
  for (const row of rows) {
    assert.match(row.orderId, /^SAMPLE-/);
    assert.match(row.email, /@example\.com$/);
    assert.match(row.amountPlaceholder, /placeholder/i);
    assert.match(row.paymentReference, /PLACEHOLDER/);
  }
  const csv = logic.exportOrdersCsv(rows);
  assert.match(csv.split("\n")[0], /SAMPLE DATA/);
  const header = csv.split("\n")[1];
  assert.equal(
    header,
    "order_id,name,email,company,tier,amount_placeholder,payment_reference,status,unlocked"
  );
  assert.match(csv, /SAMPLE-1001/);
  assert.equal(logic.sampleOrdersForDay("2026-01-01").length, 0);
  const file = fs.readFileSync(path.join(root, "sample", "paid-orders-2026-12-16.csv"), "utf8");
  assert.match(file, /SAMPLE DATA/);
  assert.match(file, /SAMPLE-1001/);
  assert.doesNotMatch(file, /paypal\.com/i);
});

test("pilot pages are test-only and the public homepage is unchanged", () => {
  const pages = [
    "index.html",
    "register.html",
    "chat.html",
    "email.html",
    "quote.html",
    "admin.html",
    "fin.html"
  ];
  for (const name of pages) {
    const html = fs.readFileSync(path.join(root, name), "utf8");
    assert.match(html, /noindex/i, name);
    assert.match(html, /TEST BUILD/i, name);
    assert.doesNotMatch(html, /paypal\.com/i, name);
    assert.doesNotMatch(html, /supabase\.co/i, name);
    assert.doesNotMatch(html, /gtag/i, name);
    assert.doesNotMatch(html, /googletagmanager/i, name);
    assert.doesNotMatch(html, /formsubmit/i, name);
    assert.doesNotMatch(html, /serviceWorker/i, name);
  }
  const pricing = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(pricing, /href="#paypal-placeholder-chat-pass"/);
  assert.match(pricing, /href="#paypal-placeholder-email"/);
  assert.match(pricing, /PLACEHOLDER/);
  const home = fs.readFileSync(path.join(repo, "index.html"), "utf8");
  assert.doesNotMatch(home, /payments-pilot/);
  const sql = fs.readFileSync(path.join(root, "sql", "001_payments_pilot.sql"), "utf8");
  assert.match(sql, /do not apply/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /force row level security/i);
  assert.match(sql, /security_invoker = true/);
  assert.doesNotMatch(sql, /service_role/i);
  assert.doesNotMatch(sql, /paypal\.com/i);
});
