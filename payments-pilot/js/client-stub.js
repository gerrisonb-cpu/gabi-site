/* Test-only client stub for a future GABI Supabase project.
   It maps pilot actions onto payments_pilot tables and refuses live
   credentials. It never calls fetch, PayPal, or Supabase. */
(function (root, factory) {
  var logic = (typeof module === "object" && module.exports) ? require("./pilot-logic.js") : root.GabiPilotLogic;
  var api = factory(logic);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.GabiPilotClient = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (logic) {
  "use strict";

  var TABLES = {
    registrants: "payments_pilot.registrants",
    questionBalances: "payments_pilot.question_balances",
    questions: "payments_pilot.questions",
    orders: "payments_pilot.orders",
    emailDrafts: "payments_pilot.email_drafts",
    quoteRequests: "payments_pilot.quote_requests",
    finDaily: "payments_pilot.fin_daily_orders"
  };

  function createPilotClient(options) {
    options = options || {};
    var live = options.supabaseUrl || options.anonKey || options.serviceRole ||
      options.paypalClientId || options.paypalSecret || options.clientSecret;
    if (live) {
      throw new Error("Refusing live Supabase or PayPal credentials. This stub does not connect and does not call fetch.");
    }
    /* options.fetch is accepted so a test can prove this stub never calls it. */
    void options.fetch;
    if (!logic || typeof logic.createPilot !== "function") {
      throw new Error("Pilot logic is missing.");
    }
    var pilot = logic.createPilot(options.store, { now: options.now });
    return {
      mode: "local-test-only",
      network: "disabled",
      tables: TABLES,
      pilot: pilot,
      register: function (input) {
        /* Future test project: insert into payments_pilot.registrants.
           The browser pilot writes only to local storage. */
        return pilot.register(input);
      }
    };
  }

  return { createPilotClient: createPilotClient, TABLES: TABLES };
});
