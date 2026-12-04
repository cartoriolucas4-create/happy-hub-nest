import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getAuthenticatedArea, homeForArea } from "@/lib/auth-area";
import { PlatformAnnouncementCenter } from "@/components/announcements/PlatformAnnouncementCenter";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const session = await getAuthenticatedArea();
    if (!session) throw redirect({ to: "/login" });
    const wantsSuperAdmin = location.pathname.startsWith("/super-admin") || location.pathname === "/admin/prospeccao";
    if (session.area === "barbershop" && !location.pathname.startsWith("/admin/assinatura")) {
      const { data: licenseRows, error: licenseError } = await (await import("@/integrations/supabase/client")).supabase.rpc("minha_licenca");
      if (licenseError) throw licenseError;
      const license = Array.isArray(licenseRows) ? licenseRows[0] : null;
      if (license?.status === "expired") {
        throw redirect({ to: "/admin/assinatura", search: { trial: "expirado" } as any, replace: true });
      }
    }
    if (
      (session.area === "super-admin" && !wantsSuperAdmin) ||
      (session.area !== "super-admin" && wantsSuperAdmin)
    ) {
      throw redirect({ to: homeForArea(session.area), replace: true });
    }
    return session;
  },
  component: () => <><Outlet /><PlatformAnnouncementCenter /></>,
});
