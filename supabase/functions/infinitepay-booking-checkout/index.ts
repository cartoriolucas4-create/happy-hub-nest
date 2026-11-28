import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let orderNsu = "";
  let admin: ReturnType<typeof createClient> | null = null;
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) throw new Error("Supabase server credentials unavailable");
    admin = createClient(supabaseUrl, serviceKey);

    const body = await req.json();
    const appointmentId = String(body?.appointment_id ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(appointmentId)) return json({ error: "invalid_appointment" }, 400);

    const { data: appointment, error: appointmentError } = await admin
      .from("appointments")
      .select("id,barbershop_id,valor,status")
      .eq("id", appointmentId)
      .maybeSingle();
    if (appointmentError) throw appointmentError;
    if (!appointment) return json({ error: "appointment_not_found" }, 404);
    if (appointment.status === "cancelado") return json({ error: "appointment_canceled" }, 409);

    const { data: shop, error: shopError } = await admin
      .from("barbershops")
      .select("id,nome,slug,checkout_mode,infinitepay_handle")
      .eq("id", appointment.barbershop_id)
      .maybeSingle();
    if (shopError) throw shopError;
    if (!shop || shop.checkout_mode !== "infinitepay") return json({ error: "infinitepay_not_enabled" }, 409);

    const handle = String(shop.infinitepay_handle ?? "").trim().replace(/^\$/, "");
    if (!handle) return json({ error: "infinitepay_handle_missing" }, 409);
    const amountCents = Math.round(Number(appointment.valor) * 100);
    if (!Number.isFinite(amountCents) || amountCents < 100) {
      return json({ error: "infinitepay_minimum_amount_is_100_cents" }, 400);
    }

    const { data: existing, error: existingError } = await admin
      .from("infinitepay_booking_orders")
      .select("order_nsu,checkout_url,status")
      .eq("appointment_id", appointmentId)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing?.status === "paid") return json({ error: "appointment_already_paid" }, 409);
    if (existing?.status === "pending" && existing.checkout_url) {
      return json({ checkout_url: existing.checkout_url, order_nsu: existing.order_nsu });
    }

    orderNsu = existing?.order_nsu ?? "AG" + crypto.randomUUID().replaceAll("-", "").toUpperCase();
    if (existing) {
      const { error } = await admin.from("infinitepay_booking_orders")
        .update({ status: "pending", amount_cents: amountCents, updated_at: new Date().toISOString() })
        .eq("order_nsu", orderNsu);
      if (error) throw error;
    } else {
      const { error } = await admin.from("infinitepay_booking_orders").insert({
        order_nsu: orderNsu,
        appointment_id: appointmentId,
        barbershop_id: shop.id,
        amount_cents: amountCents,
      });
      if (error) throw error;
    }

    const siteUrl = (Deno.env.get("PUBLIC_SITE_URL") || "https://agendocorte.com").replace(/\/$/, "");
    const redirectUrl = `${siteUrl}/${encodeURIComponent(shop.slug)}/agendar?checkout=retorno&order_nsu=${encodeURIComponent(orderNsu)}`;
    const webhookUrl = `${supabaseUrl.replace(/\/$/, "")}/functions/v1/infinitepay-booking-webhook`;
    const response = await fetch("https://api.checkout.infinitepay.io/links", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        handle,
        order_nsu: orderNsu,
        redirect_url: redirectUrl,
        webhook_url: webhookUrl,
        items: [{ quantity: 1, price: amountCents, description: `Agendamento - ${shop.nome}` }],
      }),
    });
    const responseText = await response.text();
    let providerData: Record<string, unknown>;
    try { providerData = JSON.parse(responseText); }
    catch { throw new Error("InfinitePay retornou resposta não JSON (HTTP " + response.status + ")"); }
    if (!response.ok) throw new Error("InfinitePay HTTP " + response.status + ": " + JSON.stringify(providerData));

    const checkoutUrl = providerData.url ?? providerData.checkout_url ?? providerData.link ?? providerData.payment_url;
    if (typeof checkoutUrl !== "string" || !checkoutUrl.startsWith("https://checkout.infinitepay.")) {
      throw new Error("InfinitePay não retornou uma URL de checkout válida");
    }

    const { error: updateError } = await admin.from("infinitepay_booking_orders")
      .update({ checkout_url: checkoutUrl, provider_payload: providerData, updated_at: new Date().toISOString() })
      .eq("order_nsu", orderNsu);
    if (updateError) throw updateError;
    return json({ checkout_url: checkoutUrl, order_nsu: orderNsu });
  } catch (error) {
    console.error("InfinitePay booking checkout error", {
      order_nsu: orderNsu || null,
      message: error instanceof Error ? error.message : String(error),
    });
    if (admin && orderNsu) {
      await admin.from("infinitepay_booking_orders")
        .update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("order_nsu", orderNsu)
        .eq("status", "pending");
    }
    return json({ error: "checkout_unavailable", details: error instanceof Error ? error.message : String(error) }, 500);
  }
});
