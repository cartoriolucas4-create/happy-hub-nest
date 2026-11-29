import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const body = await req.json();
    const orderNsu = String(body?.order_nsu ?? "").trim();
    const transactionNsu = String(body?.transaction_nsu ?? "").trim();
    const slug = String(body?.slug ?? "").trim();
    const receiptUrl = typeof body?.receipt_url === "string" ? body.receipt_url : null;
    if (!orderNsu) return json({ error: "invalid_order" }, 400);

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) throw new Error("Supabase server credentials unavailable");
    const admin = createClient(url, serviceKey);
    const { data: order, error } = await admin.from("infinitepay_booking_orders")
      .select("order_nsu,appointment_id,barbershop_id,amount_cents,status")
      .eq("order_nsu", orderNsu).maybeSingle();
    if (error) throw error;
    if (!order) return json({ status: "not_found" }, 404);
    const { data: shop, error: shopError } = await admin.from("barbershops")
      .select("infinitepay_handle,slug,whatsapp,telefone").eq("id", order.barbershop_id).maybeSingle();
    if (shopError) throw shopError;
    const returnDetails = { shop_slug: shop?.slug ?? null, whatsapp: shop?.whatsapp ?? null, telefone: shop?.telefone ?? null };
    if (order.status === "paid") return json({ status: "paid", ...returnDetails });
    if (!transactionNsu || !slug) return json({ status: "pending" });
    const handle = String(shop?.infinitepay_handle ?? "").trim().replace(/^\$/, "");
    if (!handle) return json({ status: "pending" });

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
        Number(check.amount) !== Number(order.amount_cents)) return json({ status: "pending" });

    const now = new Date().toISOString();
    const { error: appointmentUpdateError } = await admin.from("appointments")
      .update({ payment_received_at: now, payment_method_nome: "InfinitePay" })
      .eq("id", order.appointment_id).eq("barbershop_id", order.barbershop_id);
    if (appointmentUpdateError) throw appointmentUpdateError;
    const { error: updateError } = await admin.from("infinitepay_booking_orders")
      .update({
        status: "paid", invoice_slug: slug, transaction_nsu: transactionNsu,
        receipt_url: receiptUrl, provider_payload: check, paid_at: now, updated_at: now,
      })
      .eq("order_nsu", orderNsu).eq("status", "pending");
    if (updateError) throw updateError;
    return json({ status: "paid", ...returnDetails });
  } catch (error) {
    console.error("InfinitePay booking status error", error instanceof Error ? error.message : String(error));
    return json({ error: "status_check_failed" }, 500);
  }
});
