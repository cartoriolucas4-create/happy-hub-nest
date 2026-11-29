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
    const customer = body?.customer && typeof body.customer === "object" ? body.customer : {};
    const customerName = String(customer.name ?? "").trim().slice(0, 120);
    const customerEmail = String(customer.email ?? "").trim().slice(0, 160);
    const customerPhone = String(customer.phone_number ?? "").replace(/[^+0-9]/g, "").slice(0, 16);
    if (customerName.length < 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) || customerPhone.replace(/\D/g, "").length < 10) {
      return json({ error: "invalid_customer_data", message: "Informe nome, e-mail e telefone válidos para continuar." }, 400);
    }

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

    const handle = String(shop.infinitepay_handle ?? "").trim().replace(/^\$/, "").replace(/\s/g, "");
    if (!handle) return json({ error: "infinitepay_handle_missing", message: "Cadastre sua InfiniteTag em Meu Link antes de gerar o pagamento." }, 409);
    if (!/^[a-zA-Z0-9._-]{2,60}$/.test(handle)) {
      return json({ error: "invalid_infinitepay_handle", message: "A InfiniteTag deve ser exatamente o identificador da conta, sem $ ou espaços." }, 400);
    }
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
    orderNsu = existing?.order_nsu ?? "AG" + crypto.randomUUID().replaceAll("-", "").toUpperCase();
    if (existing) {
      const { error } = await admin.from("infinitepay_booking_orders")
        .update({ status: "pending", amount_cents: amountCents, checkout_url: null, provider_payload: null, updated_at: new Date().toISOString() })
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

    const configuredSiteUrl = Deno.env.get("PUBLIC_SITE_URL") || "https://agendocorte.com";
    let siteOrigin: string;
    try {
      const configured = new URL(configuredSiteUrl);
      // While the custom domain DNS is being corrected, route payment returns
      // through the stable Vercel production alias so the customer reaches the
      // live app instead of the legacy GitHub Pages target.
      siteOrigin = configured.hostname === "agendocorte.com" || configured.hostname === "www.agendocorte.com"
        ? "https://minha-barbearia-cartoriolucas4-create.vercel.app"
        : configured.origin;
    } catch {
      siteOrigin = "https://minha-barbearia-cartoriolucas4-create.vercel.app";
    }
    const redirectUrl = `${siteOrigin}/${encodeURIComponent(shop.slug)}/agendar?checkout=retorno&order_nsu=${encodeURIComponent(orderNsu)}`;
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
        customer: { name: customerName, email: customerEmail, phone_number: customerPhone },
      }),
    });
    const responseText = await response.text();
    let providerData: Record<string, unknown>;
    try { providerData = JSON.parse(responseText); }
    catch { throw new Error("InfinitePay retornou resposta não JSON (HTTP " + response.status + ")"); }
    const providerErrorCode = String(providerData.error ?? providerData.code ?? "");
    const providerErrorMessage = String(providerData.message ?? "");
    if (!response.ok) {
      if (providerErrorCode === "external_checkout_not_enabled" ||
          /external checkout is not enabled/i.test(providerErrorMessage)) {
        await admin.from("infinitepay_booking_orders")
          .update({
            status: "failed",
            provider_payload: { error: providerErrorCode || "external_checkout_not_enabled", message: providerErrorMessage },
            updated_at: new Date().toISOString(),
          })
          .eq("order_nsu", orderNsu)
          .eq("status", "pending");
        return json({
          error: "external_checkout_not_enabled",
          message: "O Checkout Integrado ainda não está habilitado na conta InfinitePay desta tag. Ative a opção na mesma conta da InfiniteTag e tente novamente.",
          settings_url: "https://app.infinitepay.io/external-checkout#configuracoes?enabled=true",
        }, 409);
      }
      if (response.status === 403) {
        return json({
          error: "infinitepay_account_mismatch",
          message: "A InfinitePay recusou a conta informada. Confira se a InfiniteTag pertence à conta em que o Checkout Integrado está habilitado.",
        }, 409);
      }
      console.error("InfinitePay provider rejected checkout", {
        order_nsu: orderNsu, http_status: response.status,
        error: providerErrorCode || null, message: providerErrorMessage || null,
      });
      return json({
        error: "infinitepay_provider_error",
        message: providerErrorMessage || "A InfinitePay não aceitou a solicitação. Confira a InfiniteTag e as configurações da conta.",
        provider_status: response.status,
      }, 502);
    }

    const checkoutUrl = providerData.url ?? providerData.checkout_url ?? providerData.link ?? providerData.payment_url;
    let checkoutHost = "";
    try {
      const parsedUrl = new URL(String(checkoutUrl ?? ""));
      checkoutHost = parsedUrl.hostname.toLowerCase();
      if (parsedUrl.protocol !== "https:" ||
          !(checkoutHost === "infinitepay.io" || checkoutHost.endsWith(".infinitepay.io"))) {
        throw new Error("host_not_allowed");
      }
    } catch {
      throw new Error("InfinitePay não retornou uma URL HTTPS válida de checkout");
    }
    if (typeof checkoutUrl !== "string") {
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
        .update({ status: "failed", provider_payload: { error: "checkout_unavailable", message: error instanceof Error ? error.message : String(error) }, updated_at: new Date().toISOString() })
        .eq("order_nsu", orderNsu)
        .eq("status", "pending");
    }
    return json({ error: "checkout_unavailable", details: error instanceof Error ? error.message : String(error) }, 500);
  }
});
