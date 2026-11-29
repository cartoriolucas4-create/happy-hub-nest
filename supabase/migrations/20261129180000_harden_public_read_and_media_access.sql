-- Restrict public reads to shops that are fully configured for public booking.
-- Keep only the fields required by the public storefront available to anonymous clients.

DROP POLICY IF EXISTS "public read barber_hours" ON public.barber_hours;
CREATE POLICY "public read barber_hours"
ON public.barber_hours FOR SELECT TO anon, authenticated
USING (EXISTS (
  SELECT 1 FROM public.barbershops b
  WHERE b.id = barber_hours.barbershop_id
    AND public.barbershop_setup_complete(b.id)
));

DROP POLICY IF EXISTS "public read barber_services" ON public.barber_services;
CREATE POLICY "public read barber_services"
ON public.barber_services FOR SELECT TO anon, authenticated
USING (EXISTS (
  SELECT 1 FROM public.barbershops b
  WHERE b.id = barber_services.barbershop_id
    AND public.barbershop_setup_complete(b.id)
));

DROP POLICY IF EXISTS "public read barbershops" ON public.barbershops;
CREATE POLICY "public read barbershops"
ON public.barbershops FOR SELECT TO anon, authenticated
USING (public.barbershop_setup_complete(id));

-- Anonymous clients may read only the storefront fields, never owner, billing,
-- subscription, internal limits, or account metadata.
REVOKE SELECT ON public.barbershops FROM anon;
GRANT SELECT (
  id, nome, slug, logo_url, cover_url, telefone, whatsapp,
  endereco, cidade, estado, instagram, facebook, descricao,
  cor_primaria, cor_secundaria, numero, complemento, bairro, cep,
  site_url, mensagem_whatsapp, slogan, sobre_experiencia, checkout_mode
) ON public.barbershops TO anon;

DROP POLICY IF EXISTS "public read business_hours" ON public.business_hours;
CREATE POLICY "public read business_hours"
ON public.business_hours FOR SELECT TO anon, authenticated
USING (EXISTS (
  SELECT 1 FROM public.barbershops b
  WHERE b.id = business_hours.barbershop_id
    AND public.barbershop_setup_complete(b.id)
));

DROP POLICY IF EXISTS "gallery public read" ON public.gallery_images;
CREATE POLICY "gallery public read"
ON public.gallery_images FOR SELECT TO anon, authenticated
USING (EXISTS (
  SELECT 1 FROM public.barbershops b
  WHERE b.id = gallery_images.barbershop_id
    AND public.barbershop_setup_complete(b.id)
));

DROP POLICY IF EXISTS "Public can read booking auth setting" ON public.public_booking_auth_settings;
CREATE POLICY "Public can read booking auth setting"
ON public.public_booking_auth_settings FOR SELECT TO anon, authenticated
USING (EXISTS (
  SELECT 1 FROM public.barbershops b
  WHERE b.id = public_booking_auth_settings.barbershop_id
    AND public.barbershop_setup_complete(b.id)
));

-- A private bucket prevents direct public-URL downloads. Published storefront
-- media remains available through the application's short-lived signed URLs.
UPDATE storage.buckets
SET public = false
WHERE id = 'barbershop-media';

DROP POLICY IF EXISTS "barbershop media public read" ON storage.objects;
CREATE POLICY "barbershop media published read"
ON storage.objects FOR SELECT TO anon, authenticated
USING (
  bucket_id = 'barbershop-media'
  AND EXISTS (
    SELECT 1
    FROM public.barbershops b
    WHERE b.id::text = (storage.foldername(name))[1]
      AND public.barbershop_setup_complete(b.id)
  )
);

NOTIFY pgrst, 'reload schema';
