# GABI payments pilot (test only)

This folder is a test build for pricing, registration, question counts, and a daily list for Fin. It is not the public homepage. It does not charge anyone, and it does not send messages outside the browser.

Do not merge this branch while gabi.ph is still serving the public site. The GitHub Pages workflow copies the whole tree, except a few admin paths, on every push to `main`. A merge would publish `/payments-pilot/` beside the live pages. It would not replace `index.html`, but it would still put the pilot on the public host.

## What is placeholder

- Tier prices. Jeff has not set them. Free is PHP 0. Chat pass shows PHP 299–499. Email shows PHP 2,500–5,000 a month. Full service is a normal GABI quotation with no figure.
- PayPal links are in-page anchors such as `#paypal-placeholder-chat-pass`. They are not PayPal buttons, products, or invoices. No PayPal API is called.
- Payment references look like `PAYPAL-PLACEHOLDER-REF-…`. They are not captures.
- The daily file `sample/paid-orders-2026-12-16.csv` is sample data. The people and companies are not customers.
- The Supabase schema in `sql/001_payments_pilot.sql` is a design. It has not been applied. Do not run it against the live GABI project, and do not put a production URL or key in the browser.
- `js/client-stub.js` refuses Supabase and PayPal credentials and does not call `fetch`.

## What the pilot does

- Tier 1 asks for name, email, company, product type, fertilizer or pesticide, and imported or local, plus Data Privacy Act consent that names what is collected (including questions asked, and whether the person later asks for a quote). The free allowance is 3 questions. Jeff may later set that to 2. The screen shows a question count, not tokens.
- Tier 2 is about 20 questions, after a person unlocks the order by hand.
- Tier 3 holds email drafts for a person to check. The status stays “held for a human check”. Nothing is sent.
- Tier 4 records a quotation request. Crediting earlier fees toward it is marked undecided.
- Paid and free answers say they are general guidance, not an FPA ruling.
- The pilot desk (`admin.html`) shows sample rows and browser placeholder orders, with a manual unlock flag.
- Fin’s page (`fin.html`) filters the sample list by day and downloads a CSV.

Registration, orders, unlock flags, questions, drafts, and quote requests stay in `localStorage` under `gabi-payments-pilot-v1`.

## Open it locally

From the repository root:

```bash
python3 -m http.server 8765
```

Then open `http://127.0.0.1:8765/payments-pilot/`.

Checks:

```bash
node --test payments-pilot/test/pilot-logic.test.js
```
