import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function confirmPayment(admin: ReturnType<typeof createClient>, orderNsu: string, transactionNsu: string, slug: string, receiptUrl: string | null, payload: unknown) {
  const { data: order, error: orderError } = await admin.from("infinitepay_booking_orders")
    .select("order_nsu,appointment_id,barbershop_id,amount_cents,status")
    .eq("order_nsu", orderNsu).maybeSingle();
  if (orderError) throw orderError;
  if (!order) return { ok: false, status: 404, reason: "order_not_found" };
  if (order.status === "paid") return { ok: true, duplicate: true, status: "paid" };

  const { data: shop, error: shopError } = await admin.from("barbershops")
    .select("infinitepay_handle").eq("id", order.barbershop_id).maybeSingle();
  if (shopError) throw shopError;
  const handle = String(shop?.infinitepay_handle ?? "").trim().replace(/^\$/, "");
  if (!handle) throw new Error("InfiniteTag da barbearia não está configurada");

  const response = await fetch("https://api.checkout.infinitepay.io/payment_check", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ handle, order_nsu: orderNsu, transaction_nsu: transactionNsu, slug }),
  });
  const text = await response.text();
  let check: Record<string, unknown>;
  try { check = JSON.parse(text); }
  catch { throw new Error("InfinitePay payment_check retornou resposta não JSON"); }
  if (!response.ok || check.success !== true || check.paid !== true ||
      Number(check.amount) !== Number(order.amount_cents)) {
    return { ok: false, status: 409, reason: "payment_not_verified" };
  }

  const now = new Date().toISOString();
  const { error: appointmentUpdateError } = await admin.from("appointments")
    .update({ payment_received_at: now, payment_method_nome: "InfinitePay" })
    .eq("id", order.appointment_id).eq("barbershop_id", order.barbershop_id);
  if (appointmentUpdateError) throw appointmentUpdateError;

  const { error: updateError } = await admin.from("infinitepay_booking_orders")
    .update({
      status: "paid",
      invoice_slug: slug,
      transaction_nsu: transactionNsu,
      receipt_url: receiptUrl,
      provider_payload: payload,
      paid_at: now,
      updated_at: now,
    })
    .eq("order_nsu", orderNsu).eq("status", "pending");
  if (updateError) throw updateError;
  return { ok: true, status: "paid" };
}

Deno.serve(async (req: Request) => {
  if (req.method === "GET") return json({ ok: true, service: "infinitepay-booking-webhook" });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const payload = await req.json();
    const event = String(payload.event ?? payload.status ?? "").toLowerCase();
    if (event && !["paid", "settled"].includes(event)) return json({ ok: true, ignored: true, event });

    const orderNsu = String(payload.order_nsu ?? "").trim();
    const transactionNsu = String(payload.transaction_nsu ?? "").trim();
    const slug = String(payload.invoice_slug ?? payload.slug ?? "").trim();
    const receiptUrl = typeof payload.receipt_url === "string" ? payload.receipt_url : null;
    if (!orderNsu || !transactionNsu || !slug) return json({ error: "invalid_payment_notice" }, 400);

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) throw new Error("Supabase server credentials unavailable");
    const admin = createClient(url, serviceKey);
    const result = await confirmPayment(admin, orderNsu, transactionNsu, slug, receiptUrl, payload);
    if (!result.ok) return json({ error: result.reason }, result.status);
    return json({ ok: true, status: result.status, duplicate: result.duplicate ?? false });
  } catch (error) {
    console.error("InfinitePay booking webhook error", error instanceof Error ? error.message : String(error));
    return json({ error: "webhook_processing_error" }, 500);
  }
});
