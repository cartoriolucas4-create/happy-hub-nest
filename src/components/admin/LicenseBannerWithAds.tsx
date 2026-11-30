import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { LicenseBanner } from "@/components/admin/AccessGate";

type AdBanner = { id: string; title: string; media_type: "image" | "video" | "gif"; storage_path: string; whatsapp_phone: string; whatsapp_message: string; sort_order: number };
const BUCKET = "platform-ad-banners";
const CYCLE_MS = 4 * 60 * 60 * 1000;
const TIMER_MS = 60 * 60 * 1000;

export function LicenseBannerWithAds() {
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
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(id); }, []);

  if (isLoading || banners.length === 0) return <LicenseBanner />;
  const phase = now % CYCLE_MS;
  if (phase < TIMER_MS) return <LicenseBanner />;
  const index = Math.floor((phase - TIMER_MS) / (20 * 60 * 1000)) % banners.length;
  const banner = banners[index];
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(banner.storage_path);
  const href = "https://wa.me/" + banner.whatsapp_phone.replace(/\D/g, "") + "?text=" + encodeURIComponent(banner.whatsapp_message);
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={banner.title} className="mb-8 block w-full overflow-hidden rounded-lg border border-border bg-card transition hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
      {banner.media_type === "video" ? <video src={data.publicUrl} autoPlay muted loop playsInline preload="metadata" className="h-[156px] w-full object-cover sm:h-[156px] max-sm:h-[120px]" /> : <img src={data.publicUrl} alt={banner.title} className="h-[156px] w-full object-cover sm:h-[156px] max-sm:h-[120px]" loading="lazy" />}
    </a>
  );
}
