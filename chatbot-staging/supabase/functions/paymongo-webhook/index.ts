import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { verifyPaymongoSignature, parsePaymongoEvent, planPayment } from "../_shared/webhook.mjs";
import { newAccessToken } from "../_shared/token.mjs";

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type OrderRow = {
  id: string;
  reference_code: string;
  amount_php: string | number;
  vatable_sales_php: string | number;
  vat_php: string | number;
  status: string;
  paymongo_checkout_id: string | null;
  paymongo_payment_id: string | null;
};

async function findOrder(supabase: ReturnType<typeof createClient>, parsed: {
  checkoutId: string;
  reference: string;
  paymentId: string;
}): Promise<OrderRow | null> {
  const attempts: Array<["paymongo_checkout_id" | "reference_code" | "paymongo_payment_id", string]> = [];
  if (parsed.checkoutId) attempts.push(["paymongo_checkout_id", parsed.checkoutId]);
  if (parsed.reference) attempts.push(["reference_code", parsed.reference]);
  if (parsed.paymentId) attempts.push(["paymongo_payment_id", parsed.paymentId]);
  for (const [column, value] of attempts) {
    const { data, error } = await supabase.from("chatbot_orders").select("*").eq(column, value).maybeSingle();
    if (error) throw error;
    if (data) return data as OrderRow;
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const secret = Deno.env.get("PAYMONGO_WEBHOOK_SECRET") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!secret || !supabaseUrl || !serviceKey) {
    console.error("paymongo-webhook is missing signature or database configuration");
    return json({ error: "Webhook is not available." }, 503);
  }

  const rawBody = await req.text();
  const header = req.headers.get("Paymongo-Signature") ?? "";
  const verified = await verifyPaymongoSignature({ rawBody, header, secret });
  if (!verified.ok) return json({ error: "Invalid signature." }, 401);

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return json({ error: "Invalid payload." }, 400);
  }

  const parsed = parsePaymongoEvent(body);
  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  let order: OrderRow | null = null;
  try {
    order = await findOrder(supabase, parsed);
  } catch (err) {
    console.error("paymongo-webhook lookup failed");
    return json({ error: "Lookup failed." }, 500);
  }

  const activations: Array<{ order_id: string }> = [];
  if (order) {
    const { data, error } = await supabase
      .from("chatbot_activations")
      .select("order_id")
      .eq("order_id", order.id)
      .limit(1);
    if (error) return json({ error: "Lookup failed." }, 500);
    for (const row of data || []) activations.push({ order_id: String(row.order_id) });
  }

  const paidAt = new Date().toISOString();
  const { hash } = await newAccessToken();
  const plan = planPayment(
    { orders: order ? [order] : [], activations, seenEventIds: [] },
    {
      id: parsed.id || `unsigned-${parsed.paymentId || parsed.checkoutId || "event"}`,
      type: parsed.type,
      checkoutId: parsed.checkoutId,
      paymentId: parsed.paymentId,
      reference: parsed.reference,
      paymentMethod: parsed.paymentMethod,
      paidAt,
      accessTokenHash: hash,
    },
  );

  if (plan.action === "invalid") return json({ error: "Invalid event." }, 400);
  if (plan.action === "ignore") return json({ received: true, ignored: true }, 200);
  if (plan.action === "not_found") return json({ received: true, matched: false }, 404);
  if (plan.action === "duplicate") {
    console.log(JSON.stringify({ result: "duplicate", reference_code: order?.reference_code || parsed.reference }));
    return json({ received: true, duplicate: true }, 200);
  }

  const { data: claimed, error: claimError } = await supabase
    .from("chatbot_orders")
    .update(plan.patch)
    .eq("id", order!.id)
    .eq("status", "pending")
    .select("id, reference_code")
    .maybeSingle();

  if (claimError) return json({ error: "Could not record payment." }, 500);
  if (!claimed) {
    console.log(JSON.stringify({ result: "duplicate", reference_code: order!.reference_code }));
    return json({ received: true, duplicate: true }, 200);
  }

  const { error: activationError } = await supabase.from("chatbot_activations").insert(plan.activation);
  if (activationError) {
    const message = String(activationError.message || "");
    if (/duplicate|unique/i.test(message)) {
      console.log(JSON.stringify({ result: "duplicate", reference_code: claimed.reference_code, ...plan.receipt }));
      return json({ received: true, duplicate: true }, 200);
    }
    console.error("paymongo-webhook could not activate");
    return json({ error: "Could not activate." }, 500);
  }

  console.log(JSON.stringify({ result: "activated", payment_method: parsed.paymentMethod || null, ...plan.receipt }));
  return json({
    received: true,
    activated: true,
    reference_code: claimed.reference_code,
    expires_at: plan.activation.expires_at,
    expires_at_manila: plan.receipt.expires_at_manila,
    expires_at_manila_iso: plan.receipt.expires_at_manila_iso,
  }, 200);
});
