import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Trash2, Power, Megaphone, Video } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SuperShell, sBtn, sBtnGhost, sInput } from "@/components/superadmin/SuperShell";
import { useIsSuperAdmin } from "@/lib/license";

export const Route = createFileRoute("/_authenticated/super-admin/banners")({
  head: () => ({ meta: [{ title: "Publicidade e banners | Admin Geral" }, { name: "robots", content: "noindex" }] }),
  component: BannersAdmin,
});

const BUCKET = "platform-ad-banners";
const MAX_BYTES = 50 * 1024 * 1024;
type Banner = { id: string; title: string; media_type: "image" | "video" | "gif"; storage_path: string; whatsapp_phone: string; whatsapp_message: string; is_active: boolean; sort_order: number; created_at: string };
function getDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const done = (w: number, h: number) => { URL.revokeObjectURL(url); resolve({ width: w, height: h }); };
    if (file.type.startsWith("video/")) {
      const video = document.createElement("video");
      video.preload = "metadata";
      video.onloadedmetadata = () => done(video.videoWidth, video.videoHeight);
      video.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Não foi possível ler as dimensões do vídeo.")); };
      video.src = url;
    } else {
      const img = new Image();
      img.onload = () => done(img.naturalWidth, img.naturalHeight);
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Não foi possível ler as dimensões da imagem.")); };
      img.src = url;
    }
  });
}
function BannersAdmin() {
  const { data: isSuper, isLoading: checking } = useIsSuperAdmin();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileDimensions, setFileDimensions] = useState<{ width: number; height: number } | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { data: banners = [], isLoading } = useQuery({
    queryKey: ["platform-ad-banners-admin"],
    enabled: !!isSuper,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("platform_ad_banners").select("*").order("sort_order").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Banner[];
    },
  });
  async function save() {
    const digits = phone.replace(/\D/g, "");
    if (!title.trim() || !file || !digits || digits.length < 10 || !message.trim()) return void toast.error("Preencha nome, arquivo, WhatsApp e mensagem.");
    if (file.size > MAX_BYTES) return void toast.error("O arquivo deve ter no máximo 50 MB.");
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm"];
    if (!allowed.includes(file.type)) return void toast.error("Formato não aceito. Use JPG, PNG, WebP, GIF, MP4 ou WebM.");
    setSaving(true);
    try {
      const dims = await getDimensions(file);
      if (!dims.width || !dims.height) throw new Error("Não foi possível identificar as dimensões do arquivo.");
      const ext = file.name.split(".").pop()?.toLowerCase() || (file.type === "video/mp4" ? "mp4" : "jpg");
      const path = Date.now() + "-" + crypto.randomUUID() + "." + ext;
      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false, cacheControl: "3600" });
      if (uploadError) throw uploadError;
      const kind = file.type === "image/gif" ? "gif" : file.type.startsWith("video/") ? "video" : "image";
      const { error } = await (supabase as any).from("platform_ad_banners").insert({ title: title.trim(), media_type: kind, storage_path: path, whatsapp_phone: digits, whatsapp_message: message.trim(), is_active: true });
      if (error) {
        await supabase.storage.from(BUCKET).remove([path]);
        throw error;
      }
      setTitle(""); setPhone(""); setMessage(""); setFile(null); setFileDimensions(null); setFilePreview(null);
      const input = document.getElementById("ad-banner-file") as HTMLInputElement | null;
      if (input) input.value = "";
      await qc.invalidateQueries({ queryKey: ["platform-ad-banners-admin"] });
      await qc.invalidateQueries({ queryKey: ["platform-ad-banners-active"] });
      toast.success("Banner cadastrado com sucesso.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível cadastrar o banner."); }
    finally { setSaving(false); }
  }
  async function toggle(b: Banner) {
    const { error } = await (supabase as any).from("platform_ad_banners").update({ is_active: !b.is_active, updated_at: new Date().toISOString() }).eq("id", b.id);
    if (error) return void toast.error(error.message);
    await qc.invalidateQueries({ queryKey: ["platform-ad-banners-admin"] });
    await qc.invalidateQueries({ queryKey: ["platform-ad-banners-active"] });
  }
  async function remove(b: Banner) {
    if (!window.confirm("Excluir este banner permanentemente?")) return;
    const { error } = await (supabase as any).from("platform_ad_banners").delete().eq("id", b.id);
    if (error) return void toast.error(error.message);
    const { error: storageError } = await supabase.storage.from(BUCKET).remove([b.storage_path]);
    if (storageError) toast.error("Registro removido, mas não foi possível remover o arquivo: " + storageError.message);
    await qc.invalidateQueries({ queryKey: ["platform-ad-banners-admin"] });
    await qc.invalidateQueries({ queryKey: ["platform-ad-banners-active"] });
  }
  const body = checking ? <p>Verificando permissões...</p> : !isSuper ? <p className="rounded-xl border border-red-500/30 p-5">Acesso restrito ao administrador geral.</p> : (
    <div className="max-w-5xl space-y-6">
      <section className="rounded-xl border border-slate-700 bg-[#101923] p-5 sm:p-7">
        <div className="flex items-center gap-3"><Megaphone className="h-6 w-6 text-sky-300"/><div><h2 className="text-xl">Cadastrar campanha</h2><p className="text-sm text-slate-400">Imagem, vídeo ou GIF clicável que abre o WhatsApp com uma mensagem específica.</p></div></div>
        <div className="mt-5 rounded-lg border border-sky-400/30 bg-sky-400/5 p-4">
          <p className="text-sm font-semibold text-sky-200">FORMATO RECOMENDADO: 1200 × 160 PIXELS (7,5:1)</p>
          <p className="mt-1 text-xs text-slate-300">Você pode enviar imagens, vídeos ou GIFs em outras dimensões. O sistema identifica a proporção e exibe o arquivo inteiro, sem ampliar nem cortar. Formatos: JPG, PNG, WebP, GIF, MP4 e WebM. Tamanho máximo: 50 MB.</p>
          <p className="mt-2 text-xs text-slate-400">Em telas menores, o banner reduz proporcionalmente e pode ganhar espaço vazio nas laterais ou acima/abaixo para preservar todo o conteúdo.</p>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm">Nome interno da campanha<input className={sInput+" mt-1"} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Ex.: Vídeos profissionais"/></label>
          <label className="text-sm">WhatsApp de destino<input className={sInput+" mt-1"} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Ex.: 5582999999999" inputMode="tel"/><span className="mt-1 block text-xs text-slate-400">Código do país + DDD + número, somente números ou com símbolos.</span></label>
          <label className="text-sm sm:col-span-2">Mensagem que será preenchida no WhatsApp<textarea className={sInput+" mt-1 min-h-24"} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Olá! Tenho interesse neste serviço..."/></label>
          <label className="text-sm sm:col-span-2">Arquivo do banner<input id="ad-banner-file" className={sInput+" mt-1 file:mr-3 file:rounded file:border-0 file:bg-slate-700 file:px-3 file:py-2"} type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={async e=>{const selected=e.target.files?.[0]??null;setFile(selected);setFileDimensions(null);setFilePreview(null);if(selected){try{const dims=await getDimensions(selected);setFileDimensions(dims);setFilePreview(URL.createObjectURL(selected));}catch(err){toast.error(err instanceof Error?err.message:"Não foi possível ler o arquivo.");}}}}/>{file && <><span className="mt-1 block text-xs text-slate-400">{file.name} · {(file.size/1024/1024).toFixed(2)} MB {fileDimensions?`· ${fileDimensions.width} × ${fileDimensions.height} px`:"· Lendo dimensões..."}</span>{fileDimensions && <span className="mt-1 block text-xs text-emerald-300">Arquivo aceito. Será exibido sem cortes.</span>}{filePreview && <div className="mt-3 overflow-hidden rounded-lg border border-slate-600 bg-black p-2"><p className="mb-2 text-xs text-slate-400">Pré-visualização (ajuste sem corte)</p>{file.type.startsWith("video/")?<video src={filePreview} controls muted className="mx-auto max-h-40 max-w-full object-contain"/>:<img src={filePreview} alt="Pré-visualização do banner" className="mx-auto max-h-40 max-w-full object-contain"/>}</div>}</>}</label>
        </div>
        <button className={sBtn+" mt-5"} onClick={save} disabled={saving}>{saving ? "ENVIANDO..." : "CADASTRAR BANNER"}</button>
      </section>
      <section className="rounded-xl border border-slate-700 bg-[#101923] p-5 sm:p-7"><h2 className="text-xl">Campanhas cadastradas</h2><p className="mt-1 text-sm text-slate-400">Campanhas ativas entram na alternância automática. Sem campanha ativa, o cronômetro continua normal.</p>
        {isLoading ? <p className="mt-4 text-sm">Carregando...</p> : banners.length===0 ? <p className="mt-4 rounded-lg border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">Nenhum banner cadastrado. O painel dos barbeiros permanece exatamente como está hoje.</p> : <div className="mt-4 space-y-3">{banners.map(b=>{const url=supabase.storage.from(BUCKET).getPublicUrl(b.storage_path).data.publicUrl;return <div key={b.id} className="flex flex-col gap-3 rounded-lg border border-slate-700 p-3 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><p className="font-medium">{b.title}</p><p className="text-xs text-slate-400">{b.media_type.toUpperCase()} · {b.is_active?"Ativo":"Pausado"} · WhatsApp {b.whatsapp_phone}</p><a href={url} target="_blank" rel="noreferrer" className="text-xs text-sky-300 underline">Visualizar mídia</a></div><div className="flex gap-2"><button className={sBtnGhost+" inline-flex items-center gap-2"} onClick={()=>void toggle(b)}><Power className="h-4 w-4"/>{b.is_active?"Pausar":"Ativar"}</button><button className={sBtnGhost+" inline-flex items-center gap-2 text-red-300"} onClick={()=>void remove(b)}><Trash2 className="h-4 w-4"/>Excluir</button></div></div>})}</div>}
      </section>
    </div>
  );
  return <SuperShell title="Publicidade e banners" subtitle="Gerencie as campanhas exibidas no painel das barbearias">{body}</SuperShell>;
}
