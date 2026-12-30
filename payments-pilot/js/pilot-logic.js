/* Test-only payments pilot. Keeps question counts in memory or in the
   browser. It does not call PayPal, Supabase, or any other network. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GabiPilotLogic = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var FREE_QUESTIONS = 3;
  var CHAT_PASS_QUESTIONS = 20;
  var DAY_PASS_QUESTIONS = 50;
  var DAY_PASS_MS = 24 * 60 * 60 * 1000;
  var DISCLAIMER = "This is general guidance, not an FPA ruling.";
  var CONSENT_STATEMENT = "I consent under the Philippine Data Privacy Act of 2012 (Republic Act No. 10173). For this test pilot, GABI collects my name, email, company, product type, whether the product is a fertilizer or a pesticide, whether it is imported or local, the questions asked, and whether I later ask for a quote. This test build stores that information in this browser and does not send it to GABI, to PayPal, or to anyone else.";
  var ANSWER_TEXT = "Test answer, kept in this browser: a fertilizer or pesticide question usually turns on the product, whether it is imported or local, and the papers the Fertilizer and Pesticide Authority asks for. This is general guidance, not an FPA ruling. This test pilot sends nothing outside this browser.";

  var TIERS = {
    free: {
      id: "free",
      label: "Free",
      questions: FREE_QUESTIONS,
      amountPlaceholder: "PHP 0",
      paypalHref: null
    },
    chat_24h: {
      id: "chat_24h",
      label: "24-hour chat pass",
      questions: DAY_PASS_QUESTIONS,
      windowHours: 24,
      amountPlaceholder: "PHP 149–199 placeholder (Jeff has not set the price)",
      paypalHref: "#paypal-placeholder-24h"
    },
    chat_pass: {
      id: "chat_pass",
      label: "Chat pass",
      questions: CHAT_PASS_QUESTIONS,
      amountPlaceholder: "PHP 299–499 placeholder (Jeff has not set the price)",
      paypalHref: "#paypal-placeholder-chat-pass"
    },
    email: {
      id: "email",
      label: "Email correspondence",
      questions: null,
      amountPlaceholder: "PHP 2,500–5,000 a month placeholder (Jeff has not set the price)",
      paypalHref: "#paypal-placeholder-email"
    },
    full_service: {
      id: "full_service",
      label: "Full service",
      questions: null,
      amountPlaceholder: "Normal GABI quotation placeholder (figure not set)",
      paypalHref: null,
      creditTowardQuotation: "undecided"
    }
  };

  var SAMPLE_ORDERS = [
    {
      orderId: "SAMPLE-1001",
      name: "Sample Ana Reyes",
      email: "sample.ana@example.com",
      company: "Sample Fertilizer Co.",
      tier: "Chat pass",
      amountPlaceholder: "PHP 299–499 placeholder",
      paymentReference: "PAYPAL-PLACEHOLDER-REF-1001",
      status: "marked_paid_placeholder",
      unlocked: "yes",
      createdOn: "2026-12-16"
    },
    {
      orderId: "SAMPLE-1002",
      name: "Sample Ben Cruz",
      email: "sample.ben@example.com",
      company: "Sample Crop Care Inc.",
      tier: "Email correspondence",
      amountPlaceholder: "PHP 2,500–5,000 a month placeholder",
      paymentReference: "PAYPAL-PLACEHOLDER-REF-1002",
      status: "pending_manual",
      unlocked: "no",
      createdOn: "2026-12-16"
    },
    {
      orderId: "SAMPLE-1003",
      name: "Sample Carla Santos",
      email: "sample.carla@example.com",
      company: "Sample Agro Imports",
      tier: "Chat pass",
      amountPlaceholder: "PHP 299–499 placeholder",
      paymentReference: "PAYPAL-PLACEHOLDER-REF-1003",
      status: "marked_paid_placeholder",
      unlocked: "no",
      createdOn: "2026-12-16"
    },
    {
      orderId: "SAMPLE-1004",
      name: "Sample Diego Lim",
      email: "sample.diego@example.com",
      company: "Sample Local Nutrients",
      tier: "Chat pass",
      amountPlaceholder: "PHP 299–499 placeholder",
      paymentReference: "PAYPAL-PLACEHOLDER-REF-1004",
      status: "pending_manual",
      unlocked: "no",
      unlockedAt: "",
      expiresAt: "",
      createdOn: "2026-12-15"
    },
    {
      orderId: "SAMPLE-1005",
      name: "Sample Elena Cruz",
      email: "sample.elena@example.com",
      company: "Sample Garden Inputs",
      tier: "24-hour chat pass",
      amountPlaceholder: "PHP 149–199 placeholder",
      paymentReference: "PAYPAL-PLACEHOLDER-REF-1005",
      status: "marked_paid_placeholder",
      unlocked: "yes",
      unlockedAt: "2026-12-16T09:00:00.000Z",
      expiresAt: "2026-12-17T09:00:00.000Z",
      createdOn: "2026-12-16"
    }
  ];

  function blankState() {
    return {
      registrants: [],
      questions: [],
      orders: [],
      emails: [],
      quotes: [],
      sampleUnlocks: {},
      seq: 1
    };
  }

  function copy(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function manilaToday() {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
    } catch (err) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function requiredText(value, label) {
    var text = String(value || "").trim();
    if (!text) throw new Error(label + " is required.");
    return text;
  }

  function isPlaceholderPaypalHref(href) {
    return typeof href === "string" &&
      href.indexOf("#paypal-placeholder") === 0 &&
      !/paypal\.com/i.test(href);
  }

  function csvCell(value) {
    var text = String(value == null ? "" : value);
    if (/[",\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function exportOrdersCsv(rows) {
    var lines = [
      "# SAMPLE DATA — not real payments. Test pilot only. Do not invoice these rows as money received."
    ];
    lines.push("order_id,name,email,company,tier,amount_placeholder,payment_reference,status,unlocked,unlocked_at,expires_at");
    (rows || []).forEach(function (row) {
      lines.push([
        row.orderId,
        row.name,
        row.email,
        row.company,
        row.tier,
        row.amountPlaceholder,
        row.paymentReference,
        row.status,
        row.unlocked,
        row.unlockedAt || "",
        row.expiresAt || ""
      ].map(csvCell).join(","));
    });
    return lines.join("\n") + "\n";
  }

  function sampleOrdersForDay(day, unlocks) {
    return SAMPLE_ORDERS.filter(function (row) {
      return row.createdOn === day;
    }).map(function (row) {
      var next = copy(row);
      var extra = unlocks && unlocks[row.orderId];
      if (extra && typeof extra.unlocked === "boolean") {
        next.unlocked = extra.unlocked ? "yes" : "no";
      }
      return next;
    });
  }

  function formatDuration(ms) {
    var left = Math.max(0, Math.floor(Number(ms) / 1000));
    var hours = Math.floor(left / 3600);
    var minutes = Math.floor((left % 3600) / 60);
    var seconds = left % 60;
    return hours + "h " + minutes + "m " + seconds + "s";
  }

  function describeSampleAccess(row, at) {
    if (!row || row.unlocked !== "yes") return "pending";
    if (!row.expiresAt) return "active";
    var moment = at ? new Date(at) : new Date();
    return moment.getTime() >= new Date(row.expiresAt).getTime() ? "expired" : "active";
  }

  function createPilot(external, options) {
    options = options || {};
    function now() {
      var value = typeof options.now === "function" ? options.now() : new Date();
      var date = value instanceof Date ? value : new Date(value);
      return new Date(date.getTime());
    }
    var state = blankState();
    if (external && typeof external.read === "function") {
      var loaded = external.read();
      if (loaded && Array.isArray(loaded.registrants)) state = loaded;
    }
    if (!Array.isArray(state.registrants)) state.registrants = [];
    if (!Array.isArray(state.questions)) state.questions = [];
    if (!Array.isArray(state.orders)) state.orders = [];
    if (!Array.isArray(state.emails)) state.emails = [];
    if (!Array.isArray(state.quotes)) state.quotes = [];
    if (!state.sampleUnlocks) state.sampleUnlocks = {};
    if (!state.seq) state.seq = 1;

    function persist() {
      if (external && typeof external.write === "function") external.write(state);
    }

    function findRegistrant(id) {
      for (var i = 0; i < state.registrants.length; i++) {
        if (state.registrants[i].id === id) return state.registrants[i];
      }
      throw new Error("Registration not found in this browser.");
    }

    function register(input) {
      input = input || {};
      if (input.consent !== true) {
        throw new Error("Consent under the Data Privacy Act is required.");
      }
      var fullName = requiredText(input.fullName, "Name");
      var email = requiredText(input.email, "Email");
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Email needs to look like an email address.");
      var company = requiredText(input.company, "Company");
      var productType = requiredText(input.productType, "Product type");
      var inputKind = input.inputKind;
      var origin = input.origin;
      if (inputKind !== "fertilizer" && inputKind !== "pesticide") {
        throw new Error("Choose fertilizer or pesticide.");
      }
      if (origin !== "imported" && origin !== "local") {
        throw new Error("Choose imported or local.");
      }
      var row = {
        id: "PILOT-R-" + state.seq++,
        fullName: fullName,
        email: email,
        company: company,
        productType: productType,
        inputKind: inputKind,
        origin: origin,
        consent: true,
        consentStatement: CONSENT_STATEMENT,
        consentVersion: "dpa-pilot-2026-12-16",
        quoteRequested: false,
        sentExternally: false,
        questions: {
          free: { asked: 0, allowed: FREE_QUESTIONS },
          chat_pass: { asked: 0, allowed: CHAT_PASS_QUESTIONS, unlocked: false },
          chat_24h: { asked: 0, allowed: DAY_PASS_QUESTIONS, unlocked: false, unlockedAt: null, expiresAt: null }
        }
      };
      state.registrants.push(row);
      persist();
      return copy(row);
    }

    function dayBucket(person) {
      if (!person.questions.chat_24h) {
        person.questions.chat_24h = {
          asked: 0,
          allowed: DAY_PASS_QUESTIONS,
          unlocked: false,
          unlockedAt: null,
          expiresAt: null
        };
      }
      return person.questions.chat_24h;
    }

    function dayOpen(person) {
      var bucket = dayBucket(person);
      if (!bucket.unlocked || !bucket.expiresAt) return false;
      return now().getTime() < new Date(bucket.expiresAt).getTime() && bucket.asked < bucket.allowed;
    }

    function dayExpired(person) {
      var bucket = dayBucket(person);
      if (!bucket.unlocked || !bucket.expiresAt) return false;
      return now().getTime() >= new Date(bucket.expiresAt).getTime();
    }

    function accessState(order) {
      if (!order.unlocked) return "pending";
      if (order.tier !== "chat_24h") return "active";
      if (!order.expiresAt) return "pending";
      return now().getTime() >= new Date(order.expiresAt).getTime() ? "expired" : "active";
    }

    function present(order) {
      var row = copy(order);
      row.access = accessState(order);
      row.msLeft = order.expiresAt ? Math.max(0, new Date(order.expiresAt).getTime() - now().getTime()) : null;
      return row;
    }

    function ask(input) {
      input = input || {};
      var person = findRegistrant(input.registrantId);
      var text = requiredText(input.text, "Question");
      var pass = person.questions.chat_pass || { unlocked: false, asked: 0, allowed: CHAT_PASS_QUESTIONS };
      var tier = null;
      if (person.questions.free.asked < person.questions.free.allowed) tier = "free";
      else if (dayOpen(person)) tier = "chat_24h";
      else if (pass.unlocked && pass.asked < pass.allowed) tier = "chat_pass";
      else if (dayExpired(person)) {
        throw new Error("This 24-hour chat pass has expired. Buy another pass.");
      } else if (dayBucket(person).unlocked && dayBucket(person).asked >= dayBucket(person).allowed && !dayExpired(person)) {
        throw new Error("Fair-use question limit reached for this 24-hour chat pass (50 questions).");
      }
      if (!tier) {
        throw new Error("Question limit reached. A chat pass stays locked until a person unlocks it by hand.");
      }
      var bucket = tier === "chat_24h" ? dayBucket(person) : person.questions[tier];
      bucket.asked += 1;
      var quoteRequested = input.quoteRequested === true;
      if (quoteRequested) {
        state.quotes.push({
          id: "PILOT-Q-" + state.seq++,
          registrantId: person.id,
          note: text,
          quoteRequested: true,
          creditTowardQuotation: "undecided",
          sentExternally: false,
          source: "chat"
        });
      }
      var result = {
        tier: tier,
        text: text,
        questionsAsked: bucket.asked,
        questionsAllowed: bucket.allowed,
        questionsLeft: bucket.allowed - bucket.asked,
        unit: "questions",
        answer: ANSWER_TEXT,
        disclaimer: DISCLAIMER,
        quoteRequested: quoteRequested,
        sentExternally: false
      };
      state.questions.push({
        registrantId: person.id,
        tier: result.tier,
        text: result.text,
        answer: result.answer,
        disclaimer: result.disclaimer,
        quoteRequested: result.quoteRequested,
        sentExternally: false,
        questionsAsked: result.questionsAsked,
        questionsAllowed: result.questionsAllowed
      });
      persist();
      return result;
    }

    function createOrder(input) {
      input = input || {};
      var person = findRegistrant(input.registrantId);
      var spec = TIERS[input.tier];
      if (!spec || input.tier === "free") throw new Error("Choose a paid tier.");
      var href = spec.paypalHref || "#paypal-placeholder-quotation";
      if (!isPlaceholderPaypalHref(href)) {
        throw new Error("Refusing a PayPal link that is not a placeholder.");
      }
      var order = {
        orderCode: "PILOT-O-" + state.seq++,
        registrantId: person.id,
        name: person.fullName,
        email: person.email,
        company: person.company,
        tier: spec.id,
        tierLabel: spec.label,
        status: "pending_manual",
        unlocked: false,
        unlockedBy: null,
        unlockedAt: null,
        expiresAt: null,
        paypalHref: href,
        paymentReference: "PAYPAL-PLACEHOLDER-REF-" + state.seq,
        amountPlaceholder: spec.amountPlaceholder,
        sentExternally: false,
        createdOn: manilaToday()
      };
      state.orders.push(order);
      persist();
      return present(order);
    }

    function unlock(input) {
      input = input || {};
      var staffName = requiredText(input.staffName, "Staff name");
      var order = null;
      for (var i = 0; i < state.orders.length; i++) {
        if (state.orders[i].orderCode === input.orderCode) order = state.orders[i];
      }
      if (!order) throw new Error("Order not found in this browser.");
      var at = now();
      order.unlocked = true;
      order.unlockedBy = staffName;
      order.unlockedAt = at.toISOString();
      order.status = "marked_paid_placeholder";
      var person = findRegistrant(order.registrantId);
      if (order.tier === "chat_pass") {
        if (!person.questions.chat_pass) {
          person.questions.chat_pass = { asked: 0, allowed: CHAT_PASS_QUESTIONS, unlocked: false };
        }
        person.questions.chat_pass.unlocked = true;
      }
      if (order.tier === "chat_24h") {
        var bucket = dayBucket(person);
        order.expiresAt = new Date(at.getTime() + DAY_PASS_MS).toISOString();
        bucket.unlocked = true;
        bucket.asked = 0;
        bucket.allowed = DAY_PASS_QUESTIONS;
        bucket.unlockedAt = order.unlockedAt;
        bucket.expiresAt = order.expiresAt;
      }
      persist();
      return present(order);
    }

    function queueEmail(input) {
      input = input || {};
      var person = findRegistrant(input.registrantId);
      var open = false;
      for (var i = 0; i < state.orders.length; i++) {
        var order = state.orders[i];
        if (order.registrantId === person.id && order.tier === "email" && order.unlocked) open = true;
      }
      if (!open) {
        throw new Error("Email correspondence stays locked until a person unlocks it by hand.");
      }
      var draft = {
        id: "PILOT-E-" + state.seq++,
        registrantId: person.id,
        body: requiredText(input.body, "Draft"),
        status: "held_for_human_check",
        sentExternally: false,
        note: "A person checks each reply before it goes out. This clone sends nothing."
      };
      state.emails.push(draft);
      persist();
      return copy(draft);
    }

    function requestQuote(input) {
      input = input || {};
      var person = findRegistrant(input.registrantId);
      var quote = {
        id: "PILOT-Q-" + state.seq++,
        registrantId: person.id,
        note: String(input.note || "").trim(),
        quoteRequested: true,
        creditTowardQuotation: "undecided",
        sentExternally: false
      };
      state.quotes.push(quote);
      persist();
      return copy(quote);
    }

    function listByRegistrant(list, registrantId) {
      return copy(list.filter(function (row) {
        return !registrantId || row.registrantId === registrantId;
      }));
    }

    return {
      register: register,
      ask: ask,
      createOrder: createOrder,
      unlock: unlock,
      queueEmail: queueEmail,
      requestQuote: requestQuote,
      listRegistrants: function () { return copy(state.registrants); },
      listQuestions: function (registrantId) { return listByRegistrant(state.questions, registrantId); },
      listOrders: function () {
        return state.orders.map(present);
      },
      dayPass: function (registrantId) {
        var person = findRegistrant(registrantId);
        var bucket = dayBucket(person);
        var hasOrder = false;
        for (var i = 0; i < state.orders.length; i++) {
          if (state.orders[i].registrantId === person.id && state.orders[i].tier === "chat_24h") hasOrder = true;
        }
        var access = "none";
        var msLeft = null;
        if (bucket.unlocked && bucket.expiresAt) {
          var left = new Date(bucket.expiresAt).getTime() - now().getTime();
          access = left > 0 ? "active" : "expired";
          msLeft = Math.max(0, left);
        } else if (hasOrder) {
          access = "pending";
        }
        return {
          access: access,
          tier: "chat_24h",
          questionsAsked: bucket.asked,
          questionsAllowed: bucket.allowed,
          questionsLeft: Math.max(0, bucket.allowed - bucket.asked),
          msLeft: msLeft,
          unlockedAt: bucket.unlockedAt,
          expiresAt: bucket.expiresAt
        };
      },
      listEmails: function (registrantId) { return listByRegistrant(state.emails, registrantId); },
      listQuotes: function (registrantId) { return listByRegistrant(state.quotes, registrantId); },
      sampleUnlocks: function () { return copy(state.sampleUnlocks); },
      setSampleUnlock: function (input) {
        input = input || {};
        var staffName = requiredText(input.staffName, "Staff name");
        if (!/^SAMPLE-/.test(String(input.orderId || ""))) {
          throw new Error("Sample unlock only applies to SAMPLE order ids.");
        }
        state.sampleUnlocks[input.orderId] = {
          unlocked: input.unlocked === true,
          unlockedBy: staffName
        };
        persist();
        return copy(state.sampleUnlocks[input.orderId]);
      }
    };
  }

  return {
    createPilot: createPilot,
    isPlaceholderPaypalHref: isPlaceholderPaypalHref,
    sampleOrdersForDay: sampleOrdersForDay,
    exportOrdersCsv: exportOrdersCsv,
    formatDuration: formatDuration,
    describeSampleAccess: describeSampleAccess,
    TIERS: TIERS,
    DISCLAIMER: DISCLAIMER,
    CONSENT_STATEMENT: CONSENT_STATEMENT,
    FREE_QUESTIONS: FREE_QUESTIONS,
    CHAT_PASS_QUESTIONS: CHAT_PASS_QUESTIONS,
    DAY_PASS_QUESTIONS: DAY_PASS_QUESTIONS
  };
});
