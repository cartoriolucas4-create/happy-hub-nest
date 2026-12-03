import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LicenseNotice } from "@/components/admin/AccessGate";
import { useLicense } from "@/lib/license";
import { selectDashboardBanner } from "@/lib/dashboard-license";
import { useLicenseClock } from "@/components/admin/useLicenseClock";

type AdBanner = { id: string; title: string; media_type: "image" | "video" | "gif"; storage_path: string; whatsapp_phone: string; whatsapp_message: string; sort_order: number };
const BUCKET = "platform-ad-banners";

export function LicenseBannerWithAds() {
  const { data: license, isPending: licenseLoading, isError: licenseError } = useLicense();
  const now = useLicenseClock(license);
  const { data: banners = [], isLoading } = useQuery({
    queryKey: ["platform-ad-banners-active"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("platform_ad_banners").select("id,title,media_type,storage_path,whatsapp_phone,whatsapp_message,sort_order").eq("is_active", true).order("sort_order", { ascending: true }).order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as AdBanner[];
    },
    staleTime: 0,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  if (licenseLoading) return <p role="status" className="mb-8 text-sm text-muted-foreground">Carregando validade do plano...</p>;
  if (licenseError) return <p role="alert" className="mb-8 text-sm text-destructive">Não foi possível consultar a validade do plano.</p>;
  const banner = !isLoading && license ? selectDashboardBanner(banners, license.expires_at, now, license.status) : null;
  if (!banner) return <LicenseNotice license={license} now={now} />;
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(banner.storage_path);
  const href = "https://wa.me/" + banner.whatsapp_phone.replace(/\D/g, "") + "?text=" + encodeURIComponent(banner.whatsapp_message);
  const mediaClass = "block h-auto w-full max-w-full object-contain";

  return (
    <a key={`${banner.id}:${banner.storage_path}`} href={href} target="_blank" rel="noopener noreferrer" aria-label={banner.title} className="mb-8 block w-full overflow-hidden rounded-lg border border-border bg-card transition hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
      {banner.media_type === "video" ? <video src={data.publicUrl} autoPlay muted loop playsInline preload="metadata" className={mediaClass} /> : <img src={data.publicUrl} alt={banner.title} className={mediaClass} loading="lazy" />}
    </a>
  );
}
