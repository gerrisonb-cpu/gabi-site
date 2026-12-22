# 30-Day Chatbot Pass — staging backend

One product: **30-Day Chatbot Pass**, PHP 499.00 VAT-inclusive (vatable sales PHP 445.54 + VAT PHP 53.46). Valid for 30 days or 50 messages, whichever comes first. One-time payment, no auto-renewal. The PHP 499 may be credited toward one formal engagement signed within 90 days. It does not stack.

PayMongo Checkout is created for **QR Ph** plus **GCash**, **Maya** (`paymaya`), and **GrabPay** (`grab_pay`). QR Ph is what covers GoTyme, Maya, GrabPay, SPayLater, and 30+ Philippine banks. No secret belongs in this repository.

## Environment variables

Set these as Supabase Edge Function secrets. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are already injected into hosted functions; set them yourself when you serve functions locally.

| Name | Purpose |
| --- | --- |
| `PAYMONGO_SECRET_KEY` | PayMongo secret key. Sent only as Basic auth from `create-checkout`. |
| `PAYMONGO_WEBHOOK_SECRET` | HMAC secret for the `Paymongo-Signature` header. |
| `SUPABASE_URL` | Project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key. Bypasses RLS. Never ship it to the browser. |

Optional: `PUBLIC_BASE_URL` (default `https://gabi.ph`). Success and cancel URLs are built from it.

## Setup

1. From this directory (`chatbot-staging/supabase`), link the **staging** Supabase project.
2. Apply the migration:

   ```bash
   supabase db push
   ```

   The file is `migrations/001_chatbot_activations.sql`. It creates `chatbot_orders`, `chatbot_activations`, `chatbot_messages`, and `quote_requests`. RLS is forced on and `anon` / `authenticated` have no grants.

3. Deploy both functions with JWT verification off (PayMongo and the browser do not send a Supabase user JWT):

   ```bash
   supabase functions deploy create-checkout --no-verify-jwt
   supabase functions deploy paymongo-webhook --no-verify-jwt
   ```

4. Set secrets (replace the empty values locally; do not commit them):

   ```bash
   supabase secrets set \
     PAYMONGO_SECRET_KEY= \
     PAYMONGO_WEBHOOK_SECRET= \
     PUBLIC_BASE_URL=https://gabi.ph
   ```

5. In the PayMongo dashboard, add a webhook pointing at:

   `https://<project-ref>.supabase.co/functions/v1/paymongo-webhook`

   Subscribe to `checkout_session.payment.paid` and `payment.paid`.

6. Put the `create-checkout` URL in `chatbot-staging/js/config.mjs` as `CHECKOUT_ENDPOINT`. Leave that string empty to keep checkout on the device (no charge, no call to PayMongo).

## What the webhook does

`paymongo-webhook` reads the raw body, checks `Paymongo-Signature` (`t=<unix>,te=<test>,li=<live>` over `${t}.${rawBody}`), and ignores anything that is not a paid event. A paid order is claimed with `status = pending` so a second delivery does not open a second pass. The activation row stores a SHA-256 of a random token, `questions_limit` 50, `questions_used` 0, and `expires_at` at `activated_at` plus 30 days. The log line uses Manila time (`Asia/Manila`, UTC+8), the VAT-inclusive breakdown, and the Manila expiry.

## Local function serve

```bash
supabase functions serve --no-verify-jwt --env-file ./env.local
```

Keep `env.local` out of git. `chatbot-staging/.gitignore` ignores `.env` and `.env.*`.
