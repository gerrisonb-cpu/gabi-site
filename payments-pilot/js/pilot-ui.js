/* Browser wiring for the test pilot. localStorage only. No network calls. */
(function () {
  "use strict";

  var logic = window.GabiPilotLogic;
  var clientApi = window.GabiPilotClient;
  if (!logic || !clientApi) return;

  if (window.fetch) {
    var origFetch = window.fetch;
    window.fetch = function (input) {
      var url = typeof input === "string" ? input : (input && input.url) || "";
      if (/supabase\.co|paypal\.com|paypalobjects\.com/i.test(String(url))) {
        return Promise.reject(new Error("Payments pilot blocked a live PayPal or Supabase call."));
      }
      return origFetch.apply(this, arguments);
    };
  }

  var STORE_KEY = "gabi-payments-pilot-v1";
  var STAFF_KEY = "gabi-payments-pilot-staff";

  function browserStore() {
    return {
      read: function () {
        try {
          var raw = localStorage.getItem(STORE_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch (err) {
          return null;
        }
      },
      write: function (state) {
        localStorage.setItem(STORE_KEY, JSON.stringify(state));
      }
    };
  }

  var client = clientApi.createPilotClient({ store: browserStore() });
  var pilot = client.pilot;

  function current() {
    var people = pilot.listRegistrants();
    return people.length ? people[people.length - 1] : null;
  }

  function showError(id, err) {
    var node = document.getElementById(id);
    if (!node) return;
    node.hidden = false;
    node.textContent = err && err.message ? err.message : "This pilot form needs a correction.";
  }

  function hideError(id) {
    var node = document.getElementById(id);
    if (!node) return;
    node.hidden = true;
    node.textContent = "";
  }

  function staffName() {
    var field = document.getElementById("staff-name");
    var typed = field ? String(field.value || "").trim() : "";
    if (typed) {
      try { sessionStorage.setItem(STAFF_KEY, typed); } catch (err) { /* session storage is optional */ }
      return typed;
    }
    try { return sessionStorage.getItem(STAFF_KEY) || ""; } catch (err) { return ""; }
  }

  function statusLine() {
    var person = current();
    if (!person) return "No test registration in this browser yet.";
    var free = person.questions.free;
    var pass = person.questions.chat_pass || { asked: 0, allowed: 20, unlocked: false };
    var day = pilot.dayPass(person.id);
    var extra = "";
    if (day.access === "active" || day.access === "expired") {
      extra = " 24-hour pass: " + logic.formatDuration(day.msLeft) + " left, " + day.questionsLeft + " questions left.";
    } else if (pass.unlocked) {
      extra = " Chat pass: " + pass.asked + " of " + pass.allowed + " questions.";
    }
    return person.fullName + " · " + person.company + " · Free questions asked: " + free.asked + " of " + free.allowed + "." + extra;
  }

  function paintStatus() {
    var line = statusLine();
    document.querySelectorAll("[data-pilot-status]").forEach(function (node) {
      node.textContent = line;
    });
  }

  function download(name, text) {
    var blob = new Blob([text], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function show(value) {
  return String(value == null ? "" : value).replace(/@/g, "@\u200b").replace(/-/g, "-\u200b");
}

function statusLabel(status) {
  if (status === "pending_manual") return "Pending";
  if (status === "marked_paid_placeholder") return "Marked paid (placeholder)";
  if (status === "cancelled") return "Cancelled";
  return status;
}

function pill(unlocked) {
    var span = document.createElement("span");
    var yes = unlocked === true || unlocked === "yes";
    span.className = yes ? "pill yes" : "pill";
    span.textContent = yes ? "Unlocked yes" : "Unlocked no";
    return span;
  }

  function bootPricing() {
    document.querySelectorAll("[data-order-tier]").forEach(function (button) {
      button.addEventListener("click", function () {
        hideError("pricing-error");
        var tier = button.getAttribute("data-order-tier");
        var person = current();
        if (!person) {
          location.href = "register.html?tier=" + encodeURIComponent(tier);
          return;
        }
        try {
          pilot.createOrder({ registrantId: person.id, tier: tier });
          location.href = "admin.html";
        } catch (err) {
          showError("pricing-error", err);
        }
      });
    });
  }

  function bootRegister() {
    var form = document.getElementById("register-form");
    if (!form) return;
    var tier = new URLSearchParams(location.search).get("tier");
    var note = document.getElementById("tier-intent");
    if (note && (tier === "chat_pass" || tier === "email" || tier === "chat_24h")) {
      note.hidden = false;
      note.textContent = tier === "email"
        ? "After this registration, the pilot records a placeholder email order. It does not charge."
        : tier === "chat_24h"
          ? "After this registration, the pilot records a placeholder 24-hour chat pass. It does not charge. The 24 hours start when the desk unlocks it."
          : "After this registration, the pilot records a placeholder chat-pass order. It does not charge.";
    }
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      hideError("register-error");
      var data = new FormData(form);
      try {
        var saved = pilot.register({
          fullName: data.get("fullName"),
          email: data.get("email"),
          company: data.get("company"),
          productType: data.get("productType"),
          inputKind: data.get("inputKind"),
          origin: data.get("origin"),
          consent: data.get("consent") === "yes"
        });
        if (tier === "chat_pass" || tier === "email" || tier === "chat_24h") {
          pilot.createOrder({ registrantId: saved.id, tier: tier });
          location.href = "admin.html";
          return;
        }
        location.href = "chat.html";
      } catch (err) {
        showError("register-error", err);
      }
    });
  }

  function balanceView(person, day) {
    var free = person.questions.free;
    var pass = person.questions.chat_pass || { asked: 0, allowed: 20, unlocked: false };
    if (free.asked < free.allowed) {
      return { label: "Free questions asked", asked: free.asked, allowed: free.allowed };
    }
    if (day && day.access === "active") {
      return { label: "24-hour questions asked", asked: day.questionsAsked, allowed: day.questionsAllowed };
    }
    if (pass.unlocked) {
      return { label: "Chat pass questions asked", asked: pass.asked, allowed: pass.allowed };
    }
    return { label: "Free questions asked", asked: free.asked, allowed: free.allowed };
  }

  function accessWord(value) {
    if (value === "active") return "Active";
    if (value === "expired") return "Expired";
    return "Pending";
  }

  function bootChat() {
    var form = document.getElementById("chat-form");
    if (!form) return;
    var timer = null;
    function render() {
      var person = current();
      document.getElementById("chat-gate").hidden = !!person;
      document.getElementById("chat-panel").hidden = !person;
      if (!person) return;
      var day = pilot.dayPass(person.id);
      var pass = person.questions.chat_pass || { asked: 0, allowed: 20, unlocked: false };
      var view = balanceView(person, day);
      document.getElementById("who").textContent = person.fullName + " · " + person.company + " · " + person.inputKind + " · " + person.origin;
      document.getElementById("q-label").textContent = view.label;
      document.getElementById("q-asked").textContent = String(view.asked);
      document.getElementById("q-allowed").textContent = String(view.allowed);
      document.getElementById("q-left").textContent = String(view.allowed - view.asked);
      var dayVisible = day.access === "active" || day.access === "expired";
      var dayBox = document.getElementById("day-pass");
      dayBox.hidden = !dayVisible;
      if (dayVisible) {
        document.getElementById("day-kicker").textContent = day.access === "expired" ? "24-hour chat pass expired" : "24-hour chat pass";
        document.getElementById("day-time").textContent = logic.formatDuration(day.msLeft);
        document.getElementById("day-q-left").textContent = String(day.questionsLeft);
        document.getElementById("day-q-allowed").textContent = String(day.questionsAllowed);
        dayBox.classList.toggle("is-expired", day.access === "expired");
      }
      var freeDone = person.questions.free.asked >= person.questions.free.allowed;
      var dayOpen = day.access === "active" && day.questionsLeft > 0;
      var blocked = freeDone && !pass.unlocked && !dayOpen && day.access !== "expired";
      var expiredLock = day.access === "expired" && freeDone && !pass.unlocked;
      var capped = day.access === "active" && day.questionsLeft === 0 && freeDone && !pass.unlocked;
      document.getElementById("limit-note").hidden = !blocked;
      document.getElementById("pass-spent").hidden = !(pass.unlocked && pass.asked >= pass.allowed && freeDone && !dayOpen);
      document.getElementById("day-expired").hidden = !expiredLock;
      document.getElementById("day-capped").hidden = !capped;
      document.getElementById("chat-form").hidden = expiredLock;
      var log = document.getElementById("chat-log");
      log.replaceChildren();
      pilot.listQuestions(person.id).forEach(function (row) {
        var article = document.createElement("article");
        article.className = "answer";
        var asked = document.createElement("p");
        asked.className = "meta";
        asked.textContent = "Question " + row.questionsAsked + " of " + row.questionsAllowed + (row.quoteRequested ? " · quote requested" : "");
        var question = document.createElement("p");
        question.textContent = row.text;
        var answer = document.createElement("p");
        answer.textContent = row.answer;
        article.append(asked, question, answer);
        log.append(article);
      });
    }
    var again = document.getElementById("buy-another-pass");
    if (again) {
      again.addEventListener("click", function () {
        var person = current();
        if (!person) {
          location.href = "register.html?tier=chat_24h";
          return;
        }
        try {
          pilot.createOrder({ registrantId: person.id, tier: "chat_24h" });
          location.href = "admin.html";
        } catch (err) {
          showError("chat-error", err);
        }
      });
    }
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      hideError("chat-error");
      var person = current();
      if (!person) return;
      try {
        pilot.ask({
          registrantId: person.id,
          text: form.elements.question.value,
          quoteRequested: form.elements.quoteRequested.checked
        });
        form.reset();
        render();
        paintStatus();
      } catch (err) {
        showError("chat-error", err);
        render();
      }
    });
    render();
    timer = window.setInterval(render, 1000);
    window.addEventListener("pagehide", function () { window.clearInterval(timer); });
  }

  function bootEmail() {
    var form = document.getElementById("email-form");
    if (!form) return;
    function unlockedOrder(person) {
      var orders = pilot.listOrders().filter(function (order) {
        return order.registrantId === person.id && order.tier === "email" && order.unlocked;
      });
      return orders[orders.length - 1] || null;
    }
    function render() {
      var person = current();
      var locked = document.getElementById("email-locked");
      var compose = document.getElementById("email-compose");
      var list = document.getElementById("email-list");
      list.replaceChildren();
      if (!person) {
        locked.hidden = false;
        compose.hidden = true;
        locked.textContent = "Register first. Email correspondence stays in this browser, and a person checks each reply before it would go out. This clone sends nothing.";
        return;
      }
      var open = unlockedOrder(person);
      locked.hidden = !!open;
      compose.hidden = !open;
      if (!open) {
        locked.textContent = "The email pass for " + person.fullName + " is locked. Record a placeholder order, then unlock it by hand on the pilot desk. Nothing is sent.";
      }
      pilot.listEmails(person.id).forEach(function (draft) {
        var article = document.createElement("article");
        article.className = "answer";
        var status = document.createElement("p");
        status.className = "guidance";
        status.textContent = "Held for a human check · not sent";
        var body = document.createElement("p");
        body.textContent = draft.body;
        var note = document.createElement("p");
        note.textContent = draft.note;
        article.append(status, body, note);
        list.append(article);
      });
    }
    var record = document.getElementById("record-email-order");
    if (record) {
      record.addEventListener("click", function () {
        var person = current();
        if (!person) {
          location.href = "register.html?tier=email";
          return;
        }
        pilot.createOrder({ registrantId: person.id, tier: "email" });
        location.href = "admin.html";
      });
    }
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      hideError("email-error");
      var person = current();
      if (!person) return;
      try {
        pilot.queueEmail({ registrantId: person.id, body: form.elements.body.value });
        form.reset();
        render();
      } catch (err) {
        showError("email-error", err);
      }
    });
    render();
  }

  function bootQuote() {
    var form = document.getElementById("quote-form");
    if (!form) return;
    function render() {
      var list = document.getElementById("quote-list");
      list.replaceChildren();
      var person = current();
      if (!person) return;
      pilot.listQuotes(person.id).forEach(function (quote) {
        var article = document.createElement("article");
        article.className = "answer";
        var label = document.createElement("p");
        label.className = "guidance";
        label.textContent = "Quote requested · credit toward a quotation is undecided · not sent";
        var note = document.createElement("p");
        note.textContent = quote.note || "Quotation request saved in this browser.";
        article.append(label, note);
        list.append(article);
      });
    }
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      hideError("quote-error");
      var person = current();
      if (!person) {
        location.href = "register.html";
        return;
      }
      try {
        pilot.requestQuote({ registrantId: person.id, note: form.elements.note.value });
        form.reset();
        render();
      } catch (err) {
        showError("quote-error", err);
      }
    });
    render();
  }

  function bootAdmin() {
    var staff = document.getElementById("staff-name");
    if (staff) {
      try { staff.value = sessionStorage.getItem(STAFF_KEY) || ""; } catch (err) { /* ignore */ }
      staff.addEventListener("change", staffName);
    }
    function render() {
      var unlocks = pilot.sampleUnlocks();
      var samples = logic.sampleOrdersForDay("2026-12-16", unlocks).concat(logic.sampleOrdersForDay("2026-12-15", unlocks));
      var sampleBody = document.getElementById("sample-body");
      sampleBody.replaceChildren();
      samples.forEach(function (row) {
        var tr = document.createElement("tr");
        [row.orderId, row.name, row.email, row.company, row.tier, row.amountPlaceholder, row.paymentReference, statusLabel(row.status)].forEach(function (value) {
          var td = document.createElement("td");
          td.textContent = show(value);
          tr.append(td);
        });
        var access = document.createElement("td");
        access.textContent = accessWord(logic.describeSampleAccess(row));
        var flag = document.createElement("td");
        flag.append(pill(row.unlocked));
        var action = document.createElement("td");
        var button = document.createElement("button");
        button.type = "button";
        button.className = "btn btn-outline";
        var on = row.unlocked === "yes";
        button.textContent = on ? "Mark locked" : "Unlock by hand";
        button.addEventListener("click", function () {
          hideError("admin-error");
          try {
            pilot.setSampleUnlock({
              orderId: row.orderId,
              staffName: staffName(),
              unlocked: !on
            });
            render();
          } catch (err) {
            showError("admin-error", err);
          }
        });
        action.append(button);
        tr.append(access, flag, action);
        sampleBody.append(tr);
      });

      var orders = pilot.listOrders();
      var liveBody = document.getElementById("live-body");
      var empty = document.getElementById("live-empty");
      liveBody.replaceChildren();
      empty.hidden = orders.length > 0;
      orders.forEach(function (order) {
        var tr = document.createElement("tr");
        [order.orderCode, order.name, order.email, order.company, order.tierLabel, order.amountPlaceholder, order.paymentReference, statusLabel(order.status)].forEach(function (value) {
          var td = document.createElement("td");
          td.textContent = show(value);
          tr.append(td);
        });
        var access = document.createElement("td");
        access.textContent = accessWord(order.access);
        var flag = document.createElement("td");
        flag.append(pill(order.unlocked));
        var action = document.createElement("td");
        if (order.unlocked) {
          action.textContent = "Unlocked by " + (order.unlockedBy || "pilot desk");
        } else {
          var button = document.createElement("button");
          button.type = "button";
          button.className = "btn btn-green";
          button.textContent = "Unlock by hand";
          button.addEventListener("click", function () {
            hideError("admin-error");
            try {
              pilot.unlock({ orderCode: order.orderCode, staffName: staffName() });
              render();
              paintStatus();
            } catch (err) {
              showError("admin-error", err);
            }
          });
          action.append(button);
        }
        tr.append(access, flag, action);
        liveBody.append(tr);
      });
    }
    render();
  }

  function bootFin() {
    var day = document.getElementById("fin-day");
    if (!day) return;
    if (!day.value) day.value = "2026-12-16";
    function rows() {
      return logic.sampleOrdersForDay(day.value, pilot.sampleUnlocks());
    }
    function render() {
      var list = rows();
      var body = document.getElementById("fin-body");
      body.replaceChildren();
      list.forEach(function (row) {
        var tr = document.createElement("tr");
        [row.orderId, row.name, row.email, row.company, row.tier, row.amountPlaceholder, row.paymentReference, statusLabel(row.status)].forEach(function (value) {
          var td = document.createElement("td");
          td.textContent = show(value);
          tr.append(td);
        });
        var flag = document.createElement("td");
        flag.append(pill(row.unlocked));
        var opened = document.createElement("td");
        opened.textContent = row.unlockedAt || "—";
        var closes = document.createElement("td");
        closes.textContent = row.expiresAt || "—";
        tr.append(flag, opened, closes);
        body.append(tr);
      });
      document.getElementById("fin-empty").hidden = list.length > 0;
      document.getElementById("fin-count").textContent = list.length + (list.length === 1 ? " sample row" : " sample rows");
      var browserBody = document.getElementById("browser-body");
      browserBody.replaceChildren();
      var local = pilot.listOrders().filter(function (order) { return order.createdOn === day.value; });
      document.getElementById("browser-empty").hidden = local.length > 0;
      local.forEach(function (order) {
        var tr = document.createElement("tr");
        [order.orderCode, order.name, order.email, order.company, order.tierLabel, order.amountPlaceholder, order.paymentReference, statusLabel(order.status)].forEach(function (value) {
          var td = document.createElement("td");
          td.textContent = show(value);
          tr.append(td);
        });
        var flag = document.createElement("td");
        flag.textContent = order.unlocked ? "yes" : "no";
        var opened = document.createElement("td");
        opened.textContent = order.unlockedAt || "—";
        var closes = document.createElement("td");
        closes.textContent = order.expiresAt || "—";
        tr.append(flag, opened, closes);
        browserBody.append(tr);
      });
    }
    day.addEventListener("change", render);
    document.getElementById("fin-csv").addEventListener("click", function () {
      download("gabi-sample-paid-orders-" + day.value + ".csv", logic.exportOrdersCsv(rows()));
    });
    render();
  }

  var pages = {
    pricing: bootPricing,
    register: bootRegister,
    chat: bootChat,
    email: bootEmail,
    quote: bootQuote,
    admin: bootAdmin,
    fin: bootFin
  };
  var page = document.body.getAttribute("data-page");
  if (pages[page]) pages[page]();
  paintStatus();
})();
