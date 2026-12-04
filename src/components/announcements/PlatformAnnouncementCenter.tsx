import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bell, Check, Info, ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type Announcement = {
  id: string;
  title: string;
  message: string;
  priority: "normal" | "important" | "critical";
  audience: "all" | "barbershop_admin" | "super_admin";
  starts_at: string;
  expires_at: string | null;
  created_at: string;
};

export function PlatformAnnouncementCenter() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["platform-announcement-center"],
    queryFn: async () => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const userId = authData.user?.id;
      if (!userId) return { announcements: [] as Announcement[], readIds: [] as string[] };
      const now = new Date().toISOString();
      const { data: announcements, error } = await (supabase as any)
        .from("platform_announcements")
        .select("id,title,message,priority,audience,starts_at,expires_at,created_at")
        .eq("is_published", true)
        .lte("starts_at", now)
        .or("expires_at.is.null,expires_at.gt." + now)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      const { data: reads, error: readError } = await (supabase as any)
        .from("platform_announcement_reads")
        .select("announcement_id")
        .eq("user_id", userId);
      if (readError) throw readError;
      return {
        announcements: (announcements ?? []) as Announcement[],
        readIds: (reads ?? []).map((item: { announcement_id: string }) => item.announcement_id),
      };
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const markRead = useMutation({
    mutationFn: async (announcementId: string) => {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user?.id) throw new Error("Sessão não encontrada.");
      const { error } = await (supabase as any).from("platform_announcement_reads").upsert(
        { announcement_id: announcementId, user_id: authData.user.id, read_at: new Date().toISOString() },
        { onConflict: "announcement_id,user_id" },
      );
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["platform-announcement-center"] }),
  });

  const announcements = data?.announcements ?? [];
  const readIds = new Set(data?.readIds ?? []);
  const unread = announcements.filter((item) => !readIds.has(item.id));
  if (announcements.length === 0 && !isLoading) return null;

  const priorityIcon = (priority: Announcement["priority"]) => {
    if (priority === "critical") return <ShieldAlert className="h-4 w-4 text-red-300" />;
    if (priority === "important") return <AlertTriangle className="h-4 w-4 text-amber-300" />;
    return <Info className="h-4 w-4 text-sky-300" />;
  };

  return (
    <div className="fixed bottom-5 right-5 z-[90]">
      {open && (
        <section className="mb-3 w-[min(92vw,390px)] overflow-hidden rounded-xl border border-slate-700 bg-slate-950 text-slate-100 shadow-2xl">
          <header className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
            <div><h2 className="font-semibold">Avisos da plataforma</h2><p className="text-xs text-slate-400">{unread.length} não {unread.length === 1 ? "lido" : "lidos"}</p></div>
            <button onClick={() => setOpen(false)} aria-label="Fechar notificações" className="rounded p-1 text-slate-400 hover:bg-slate-800"><X className="h-4 w-4" /></button>
          </header>
          <div className="max-h-[65vh] space-y-3 overflow-y-auto p-3">
            {announcements.map((item) => {
              const isRead = readIds.has(item.id);
              const critical = item.priority === "critical";
              const important = item.priority === "important";
              return (
                <article key={item.id} className={"rounded-lg border p-3 " + (critical ? "border-red-500/40 bg-red-500/10" : important ? "border-amber-400/30 bg-amber-400/5" : "border-slate-800 bg-slate-900/70")}>
                  <div className="flex items-start gap-2">{priorityIcon(item.priority)}<div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">{item.title}</h3>{!isRead && <span className="h-2 w-2 shrink-0 rounded-full bg-sky-400" />}</div><p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">{item.message}</p><div className="mt-3 flex items-center justify-between gap-2"><span className="text-[11px] text-slate-500">{new Date(item.created_at).toLocaleString("pt-BR")}</span>{!isRead ? <button onClick={() => markRead.mutate(item.id)} disabled={markRead.isPending} className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-xs hover:bg-slate-800"><Check className="h-3 w-3" />Marcar como lido</button> : <span className="text-[11px] text-emerald-300">Lido</span>}</div></div></div>
                </article>
              );
            })}
            {announcements.length === 0 && <p className="p-4 text-sm text-slate-400">Nenhum aviso publicado no momento.</p>}
          </div>
        </section>
      )}
      <button onClick={() => setOpen((value) => !value)} aria-label="Abrir notificações da plataforma" className="relative ml-auto flex h-12 w-12 items-center justify-center rounded-full border border-slate-600 bg-slate-900 text-slate-100 shadow-xl hover:bg-slate-800">
        <Bell className="h-5 w-5" />
        {unread.length > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread.length > 9 ? "9+" : unread.length}</span>}
      </button>
    </div>
  );
}
