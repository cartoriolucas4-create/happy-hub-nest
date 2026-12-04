CREATE TABLE IF NOT EXISTS public.platform_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, message text NOT NULL,
  priority text NOT NULL DEFAULT 'normal' CHECK(priority IN ('normal','important','critical')),
  audience text NOT NULL DEFAULT 'all' CHECK(audience IN ('all','barbershop_admin','super_admin')),
  is_published boolean NOT NULL DEFAULT false, starts_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(), CHECK(expires_at IS NULL OR expires_at>starts_at)
);
CREATE TABLE IF NOT EXISTS public.platform_announcement_reads (
  announcement_id uuid NOT NULL REFERENCES public.platform_announcements(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(announcement_id,user_id)
);
ALTER TABLE public.platform_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_announcement_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_announcements FROM PUBLIC, anon;
REVOKE ALL ON public.platform_announcement_reads FROM PUBLIC, anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.platform_announcements TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.platform_announcement_reads TO authenticated;
DROP POLICY IF EXISTS "Users read active announcements for their audience" ON public.platform_announcements;
CREATE POLICY "Users read active announcements for their audience" ON public.platform_announcements FOR SELECT TO authenticated
USING(is_published AND starts_at<=now() AND (expires_at IS NULL OR expires_at>now()) AND
(audience='all' OR (audience='barbershop_admin' AND public.has_role((select auth.uid()),'barbershop_admin'))
OR (audience='super_admin' AND public.has_role((select auth.uid()),'super_admin'))
OR public.has_role((select auth.uid()),'super_admin')));
DROP POLICY IF EXISTS "Super admins manage announcements" ON public.platform_announcements;
CREATE POLICY "Super admins manage announcements" ON public.platform_announcements FOR ALL TO authenticated
USING(public.has_role((select auth.uid()),'super_admin')) WITH CHECK(public.has_role((select auth.uid()),'super_admin'));
DROP POLICY IF EXISTS "Users read own announcement receipts" ON public.platform_announcement_reads;
CREATE POLICY "Users read own announcement receipts" ON public.platform_announcement_reads FOR SELECT TO authenticated USING(user_id=(select auth.uid()));
DROP POLICY IF EXISTS "Users insert own announcement receipts" ON public.platform_announcement_reads;
CREATE POLICY "Users insert own announcement receipts" ON public.platform_announcement_reads FOR INSERT TO authenticated WITH CHECK(user_id=(select auth.uid()));
DROP POLICY IF EXISTS "Users update own announcement receipts" ON public.platform_announcement_reads;
CREATE POLICY "Users update own announcement receipts" ON public.platform_announcement_reads FOR UPDATE TO authenticated
USING(user_id=(select auth.uid())) WITH CHECK(user_id=(select auth.uid()));
