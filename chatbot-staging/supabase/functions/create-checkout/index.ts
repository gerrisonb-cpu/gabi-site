import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { offerAmounts } from "../_shared/money.mjs";
import { validateActivation } from "../_shared/validate.mjs";
import { buildCheckoutBody, checkoutUrls } from "../_shared/checkout.mjs";
import { makeReference } from "../_shared/token.mjs";

const PAYMONGO_URL = "https://api.paymongo.com/v1/checkout_sessions";

function corsHeaders(origin: string | null): Record<string, string> {
  const local = origin !== null && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const allowed = origin === "https://gabi.ph" || origin === "https://www.gabi.ph" || local;
  if (!allowed || !origin) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(body: unknown, status: number, extra: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...extra },
  });
}

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req.headers.get("Origin"));
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, headers);

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Enter the registration details again." }, 400, headers);
  }

  const checked = validateActivation(payload);
  if (!checked.ok) return json({ error: "Check the form.", errors: checked.errors }, 422, headers);

  const secret = Deno.env.get("PAYMONGO_SECRET_KEY") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!secret || !supabaseUrl || !serviceKey) {
    console.error("create-checkout is missing payment or database configuration");
    return json({ error: "Checkout is not available right now." }, 503, headers);
  }

  const amounts = offerAmounts();
  const reference = makeReference(new Date());
  const base = Deno.env.get("PUBLIC_BASE_URL") || "https://gabi.ph";
  const urls = checkoutUrls(base, reference);
  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  const { data: order, error: insertError } = await supabase
    .from("chatbot_orders")
    .insert({
      reference_code: reference,
      customer_name: checked.value.customer_name,
      email: checked.value.email,
      company: checked.value.company,
      product_type: checked.value.product_type,
      tin_optional: checked.value.tin_optional || null,
      amount_php: amounts.amount_php,
      vatable_sales_php: amounts.vatable_sales_php,
      vat_php: amounts.vat_php,
      status: "pending",
    })
    .select("id, reference_code")
    .single();

  if (insertError || !order) {
    console.error("create-checkout could not store the order");
    return json({ error: "Checkout is not available right now." }, 500, headers);
  }

  const paymongoBody = buildCheckoutBody({
    reference,
    customer: checked.value,
    successUrl: urls.successUrl,
    cancelUrl: urls.cancelUrl,
  });

  const payRes = await fetch(PAYMONGO_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${secret}:`)}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(paymongoBody),
  });

  if (!payRes.ok) {
    await supabase.from("chatbot_orders").update({ status: "failed" }).eq("id", order.id);
    console.error(`create-checkout PayMongo status ${payRes.status}`);
    return json({ error: "Payment could not be started. Try again." }, 502, headers);
  }

  const payJson = await payRes.json();
  const checkoutId = payJson?.data?.id ?? "";
  const checkoutUrl = payJson?.data?.attributes?.checkout_url ?? "";
  if (!checkoutUrl) {
    await supabase.from("chatbot_orders").update({ status: "failed" }).eq("id", order.id);
    return json({ error: "Payment could not be started. Try again." }, 502, headers);
  }

  await supabase.from("chatbot_orders").update({ paymongo_checkout_id: checkoutId }).eq("id", order.id);

  return json({ checkout_url: checkoutUrl, reference_code: reference }, 200, headers);
});
