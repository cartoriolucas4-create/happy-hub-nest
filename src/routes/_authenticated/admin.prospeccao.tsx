import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, ChevronDown, Copy, Download, ExternalLink, History, MessageCircle, MonitorSmartphone, Plus, RotateCcw, Search, Smartphone, Sparkles, Store, Target, Trash2, Upload, Users, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SuperShell as AdminShell, sBtn as btn, sBtnGhost as btnGhost, sInput as input } from "@/components/superadmin/SuperShell";
import { useIsSuperAdmin } from "@/lib/license";

export const Route = createFileRoute("/_authenticated/admin/prospeccao")({
  head: () => ({ meta: [{ title: "Prospecção Geral | Minha Barbearia" }, { name: "robots", content: "noindex" }] }),
  component: ProspeccaoPage,
});

type LeadStatus = "new" | "ready" | "contacted" | "replied" | "interested" | "demo" | "proposal" | "converted" | "no_interest" | "invalid" | "do_not_contact";
type Lead = { id:string; address?:string|null; source_url?:string|null; website_status?:string|null; contact_channel?:string|null; researched_at?:string|null; next_follow_up_at?:string|null; next_action?:string|null; monthly_value?:number|null; deleted_at?:string|null; deleted_by?:string|null; name:string; phone:string; phone_normalized:string; city:string|null; state:string|null; instagram_url:string|null; website_url:string|null; booking_status:"no_booking_found"|"has_booking"|"unknown"; potential:"high"|"medium"|"low"; research_notes:string|null; initial_message:string|null; status:LeadStatus; assigned_chip_id:string|null; assigned_to:string|null; first_contact_at:string|null; last_contact_at:string|null; created_at:string };
type DemoSite = { id:string; lead_id:string; slug:string; expires_at:string; created_at:string };
type Chip = { id:string; label:string; phone:string; phone_normalized:string; daily_goal:number; active:boolean; assigned_to:string|null };
const statusLabels:Record<LeadStatus,string>={new:"Novo",ready:"Pronto para contato",contacted:"Contatado",replied:"Respondeu",interested:"Interessado",demo:"Demonstração",proposal:"Proposta",converted:"Convertido",no_interest:"Sem interesse",invalid:"Número inválido",do_not_contact:"Não abordar"};
const statusStyles:Record<LeadStatus,string>={new:"bg-sky-500/10 text-sky-400",ready:"bg-primary/10 text-primary",contacted:"bg-amber-500/10 text-amber-400",replied:"bg-violet-500/10 text-violet-400",interested:"bg-emerald-500/10 text-emerald-400",demo:"bg-cyan-500/10 text-cyan-400",proposal:"bg-orange-500/10 text-orange-400",converted:"bg-emerald-600/15 text-emerald-500",no_interest:"bg-muted text-muted-foreground",invalid:"bg-destructive/10 text-destructive",do_not_contact:"bg-destructive/10 text-destructive"};
const normalizePhone=(v:string)=>{let d=v.replace(/\D/g,""); if(d.startsWith("00"))d=d.slice(2); if(d.length===10||d.length===11)d="55"+d; return d;};
const promptTemplate = (qty:number, city:string) => `Atue como pesquisador comercial B2B sênior da Minha Barbearia. Encontre exatamente ${qty} barbearias reais ${city.trim()? `em ${city.trim()}`:"em cidades variadas do Brasil, distribuídas entre diferentes regiões"}. Pesquise individualmente cada estabelecimento em fontes públicas verificáveis: Google Maps/Perfil da Empresa, Instagram comercial, site oficial e diretórios confiáveis. Não invente, suponha ou complete informações.

OBJETIVO: identificar barbearias em funcionamento com potencial para contratar uma solução profissional de gestão e presença digital. Priorize negócios com Instagram ativo, equipe/serviços variados, agendamento concentrado no WhatsApp e ausência de site próprio ou de agendamento online — mas nunca confunda "não encontrado" com "confirmado que não possui". Classifique potencial alto/médio/baixo e justifique com evidências objetivas.

PESQUISA INDIVIDUAL OBRIGATÓRIA: antes de escrever a mensagem, investigue cada barbearia separadamente e encontre UM detalhe real, específico e recente que demonstre que você realmente conheceu o negócio: serviço divulgado, estilo de corte, publicação, equipe, diferencial, avaliação pública, promoção, evento, reforma ou outra informação comercial verificável. Registre o detalhe, a URL exata da fonte e a data da consulta. Não diga que viu Instagram, site, publicação ou avaliação se não abriu/consultou essa fonte. Não invente elogios nem use frases genéricas como se fossem observações. Se não encontrar detalhe específico confiável, não fabrique personalização: registre que não foi localizado e use somente informação efetivamente confirmada.

DADOS POR LEAD: nome comercial, telefone/WhatsApp comercial público válido, endereço, cidade, UF, Instagram, site, situação do site (has_website/not_found/confirmed_none), situação do agendamento (has_booking/not_found/confirmed_none), canal de contato aparente (WhatsApp/online/telefone/outro/não identificado), detalhe real pesquisado, justificativa do potencial, URL(s) das fontes, data da pesquisa e mensagem inicial. Não use telefone privado. Descarte o lead sem telefone comercial público verificável. Diferencie rigorosamente "não encontrado nas fontes consultadas" de "confirmado que não possui".

SOBRE A MINHA BARBEARIA: apresente-a com autoridade e clareza como empresa especializada em gestão e controle de barbearias. Oferece uma plataforma completa com site próprio e personalizado, agendamentos online e gestão do negócio. Não a descreva apenas como aplicativo de agenda ou software de agendamento. Não prometa recursos não confirmados.

MENSAGEM INICIAL — SIGA ESTE MODELO, SEM TRANSFORMÁ-LO EM PROPAGANDA LONGA:
"Olá! Tudo bem, pessoal da [NOME DA BARBEARIA]? Estava conhecendo o trabalho de vocês e percebi [DETALHE REAL IDENTIFICADO NA PESQUISA].

Sou João, da Minha Barbearia, empresa especializada em gestão e controle de barbearias, com uma plataforma completa que oferece site próprio e personalizado, agendamentos e gestão do negócio.

Identifiquei uma oportunidade interessante para vocês. Posso te mostrar?"
Adapte a saudação de modo natural, mantendo a estrutura, a apresentação institucional e o fechamento de curiosidade. A mensagem deve ser curta (aproximadamente 40–60 palavras), individualizada e pronta para WhatsApp. O detalhe deve ser verdadeiro e específico. Não acrescente lista de funcionalidades, preço, desconto, apresentação longa, falsa intimidade, elogio genérico ou promessa de resultado. Não use "estava conhecendo" se nenhuma fonte foi realmente consultada. O texto deve soar escrito por uma pessoa que pesquisou aquele estabelecimento, não uma mensagem em massa. Gere uma mensagem diferente para cada negócio.

DISTRIBUIÇÃO E DUPLICIDADES: em pesquisa nacional, distribua cidades/estados e regiões. Evite unidades duplicadas. Deduplicate por telefone normalizado, Instagram, domínio e combinação nome/endereço. Priorize qualidade e verificabilidade, não volume artificial.

FORMATO DE SAÍDA: apresente uma tabela resumida com os dados, detalhe pesquisado, potencial e fonte. Depois inclua JSON válido em bloco \`json\`, sem comentários, no formato:
{ "batch_name":"Prospecção Minha Barbearia", "generated_at":"ISO-8601", "leads":[{"name":"","phone":"","address":"","city":"","state":"","instagram_url":"","website_url":"","website_status":"has_website|not_found|confirmed_none","booking_status":"has_booking|not_found|confirmed_none","contact_channel":"whatsapp|online|phone|other|unknown","potential":"high|medium|low","research_notes":"","source_url":"","researched_at":"ISO-8601","initial_message":""}] }
Retorne somente dados reais e mensagens individualizadas. `;


function extractPayload(raw:string):any {
  const fenced=[...raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  const candidates=[...fenced.map(x=>x[1]),raw];
  for(const candidate of candidates){const start=candidate.indexOf("{");const end=candidate.lastIndexOf("}");if(start<0||end<=start)continue;try{const parsed=JSON.parse(candidate.slice(start,end+1));if(Array.isArray(parsed))return {leads:parsed};if(Array.isArray(parsed.leads))return parsed;}catch{}}
  throw new Error("Não encontrei um bloco JSON válido com a propriedade leads. Copie o resultado completo do ChatGPT.");
}

function ProspeccaoPage(){
  const {data:isSuperAdmin,isLoading:roleLoading}=useIsSuperAdmin();
  const qc=useQueryClient();
  const [quantity,setQuantity]=useState(30),[city,setCity]=useState(""),[raw,setRaw]=useState(""),[filter,setFilter]=useState("new"),[search,setSearch]=useState(""),[selected,setSelected]=useState<string[]>([]),[chipForm,setChipForm]=useState(false),[chipLabel,setChipLabel]=useState("Chip 01"),[chipPhone,setChipPhone]=useState(""),[chipGoal,setChipGoal]=useState(20),[chipOwner,setChipOwner]=useState("João"),[batchSize,setBatchSize]=useState(5),[batchQueue,setBatchQueue]=useState<string[]>([]),[activeLead,setActiveLead]=useState<Lead|null>(null),[busy,setBusy]=useState(false),[note,setNote]=useState(""),[followUpAt,setFollowUpAt]=useState(""),[nextAction,setNextAction]=useState("Retornar pelo WhatsApp");
  const leadsQuery=useQuery({queryKey:["prospect-leads"],enabled:isSuperAdmin===true,queryFn:async()=>{const {data,error}=await (supabase as any).from("prospect_leads").select("*").is("deleted_at",null).order("created_at",{ascending:false});if(error)throw error;return (data??[]) as Lead[];}});
  const chipsQuery=useQuery({queryKey:["prospect-chips"],enabled:isSuperAdmin===true,queryFn:async()=>{const {data,error}=await (supabase as any).from("prospect_chips").select("*").order("created_at");if(error)throw error;return (data??[]) as Chip[];}});
  const trashQuery=useQuery({queryKey:["prospect-trash"],enabled:isSuperAdmin===true,queryFn:async()=>{const {data,error}=await (supabase as any).from("prospect_leads").select("*").not("deleted_at","is",null).order("deleted_at",{ascending:false});if(error)throw error;return (data??[]) as Lead[];}});
  const demosQuery=useQuery({queryKey:["prospect-demo-sites"],enabled:isSuperAdmin===true,queryFn:async()=>{const {data,error}=await (supabase as any).from("prospect_demo_sites").select("id,lead_id,slug,expires_at,created_at").gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false});if(error)throw error;return (data??[]) as DemoSite[];}});
  const demos=demosQuery.data??[];
  const demoByLead=new Map(demos.map(d=>[d.lead_id,d]));
  const activityQuery=useQuery({queryKey:["prospect-activity",activeLead?.id],enabled:isSuperAdmin===true&&Boolean(activeLead?.id),queryFn:async()=>{const {data,error}=await (supabase as any).from("prospect_activity").select("*").eq("lead_id",activeLead!.id).order("created_at",{ascending:false}).limit(100);if(error)throw error;return data??[];}});

  const leads=(leadsQuery.data??[]).filter(l=>!l.deleted_at),chips=chipsQuery.data??[],trash=trashQuery.data??[],activity=activityQuery.data??[];
  const filtered=useMemo(()=>leads.filter(l=>(filter==="all"||l.status===filter)&&(!search||[l.name,l.phone,l.city,l.state].join(" ").toLowerCase().includes(search.toLowerCase()))),[leads,filter,search]);
  const stats=useMemo(()=>({total:leads.length,new:leads.filter(x=>["new","ready"].includes(x.status)).length,contacted:leads.filter(x=>["contacted","replied","interested","demo","proposal"].includes(x.status)).length,replied:leads.filter(x=>["replied","interested","demo","proposal","converted"].includes(x.status)).length,interested:leads.filter(x=>["interested","demo","proposal"].includes(x.status)).length,demo:leads.filter(x=>x.status==="demo").length,proposal:leads.filter(x=>x.status==="proposal").length,converted:leads.filter(x=>x.status==="converted").length,overdue:leads.filter(x=>x.next_follow_up_at&&new Date(x.next_follow_up_at)<new Date()&&!["converted","no_interest","invalid","do_not_contact"].includes(x.status)).length}),[leads]);
  const rate=(n:number,d:number)=>d?Math.round(n/d*100):0;
  const followUps=useMemo(()=>leads.filter(x=>x.next_follow_up_at&&!["converted","no_interest","invalid","do_not_contact"].includes(x.status)).sort((a,b)=>new Date(a.next_follow_up_at!).getTime()-new Date(b.next_follow_up_at!).getTime()).slice(0,8),[leads]);
  const today=new Date().toISOString().slice(0,10);
  const daily=(chip:Chip)=>leads.filter(l=>l.assigned_chip_id===chip.id&&l.last_contact_at?.slice(0,10)===today).length;
  const refresh=()=>{void qc.invalidateQueries({queryKey:["prospect-leads"]});void qc.invalidateQueries({queryKey:["prospect-chips"]});void qc.invalidateQueries({queryKey:["prospect-trash"]});void qc.invalidateQueries({queryKey:["prospect-demo-sites"]});};
  async function importLeads(){
    if(!raw.trim())return toast.error("Cole o resultado do ChatGPT primeiro.");
    setBusy(true);
    try{
      const payload=extractPayload(raw);const rows=(payload.leads as any[]).map((x)=>{const phone=String(x.phone??"").trim(),normalized=normalizePhone(phone);if(!x.name||normalized.length<12) return null;return {name:String(x.name).trim(),phone,phone_normalized:normalized,city:x.city||null,state:x.state||null,instagram_url:x.instagram_url||null,website_url:x.website_url||null,booking_status:["no_booking_found","has_booking"].includes(x.booking_status)?x.booking_status:"unknown",address:x.address||null,source_url:x.source_url||null,website_status:x.website_status||"not_found",contact_channel:x.contact_channel||"unknown",researched_at:x.researched_at||new Date().toISOString(),potential:["high","low"].includes(x.potential)?x.potential:"medium",research_notes:[x.address?("Endereço: "+x.address):"",x.website_status?("Site: "+x.website_status):"",x.research_notes,x.source_url?("Fonte: "+x.source_url):""].filter(Boolean).join("\n"),initial_message:x.initial_message||null,status:"new"};}).filter(Boolean);
      if(!rows.length)throw new Error("Nenhum contato com telefone válido foi encontrado.");
      const {data:existing,error:readError}=await (supabase as any).from("prospect_leads").select("phone_normalized");if(readError)throw readError;
      const known=new Set((existing??[]).map((x:any)=>x.phone_normalized));const seen=new Set<string>();const unique=rows.filter((x:any)=>{if(known.has(x.phone_normalized)||seen.has(x.phone_normalized))return false;seen.add(x.phone_normalized);return true;});const duplicateCount=rows.length-unique.length;
      if(!unique.length){toast.info("Todos os contatos já existem no banco. Nenhum registro foi duplicado.");return;}
      const {error}=await (supabase as any).from("prospect_leads").upsert(unique,{onConflict:"phone_normalized",ignoreDuplicates:true});if(error)throw error;
      setRaw("");refresh();toast.success(`${unique.length} oportunidades importadas. ${duplicateCount} duplicadas ignoradas.`);
    }catch(e){toast.error(e instanceof Error?e.message:"Falha ao importar oportunidades.");}finally{setBusy(false);}
  }
  async function saveChip(){
    const normalized=normalizePhone(chipPhone);if(normalized.length<12)return toast.error("Informe um telefone com DDD e código do país.");
    const {error}=await (supabase as any).from("prospect_chips").insert({label:chipLabel,phone:chipPhone,phone_normalized:normalized,daily_goal:chipGoal,assigned_to:chipOwner});if(error){toast.error(error.message);return;}setChipForm(false);setChipPhone("");refresh();toast.success("Número cadastrado.");
  }
  async function updateLead(id:string,patch:Partial<Lead>,eventType="status_changed"){
    const current=leads.find(x=>x.id===id);if(!current)return;
    const {error}=await (supabase as any).from("prospect_leads").update(patch).eq("id",id);if(error){toast.error(error.message);return;}
    await (supabase as any).from("prospect_activity").insert({lead_id:id,event_type:eventType,details:patch});refresh();setActiveLead(null);toast.success("Registro atualizado.");
  }
  async function toggleChip(chip:Chip){
    const {error}=await (supabase as any).from("prospect_chips").update({active:!chip.active}).eq("id",chip.id);
    if(error){toast.error(error.message);return;}refresh();toast.success(chip.active?"Número desativado.":"Número reativado.");
  }
  async function saveFollowUp(lead:Lead){
    if(!followUpAt)return toast.error("Defina data e horário do retorno.");
    const {error}=await (supabase as any).from("prospect_leads").update({next_follow_up_at:new Date(followUpAt).toISOString(),next_action:nextAction}).eq("id",lead.id);
    if(error){toast.error(error.message);return;}
    await (supabase as any).from("prospect_activity").insert({lead_id:lead.id,chip_id:lead.assigned_chip_id,event_type:"note",details:{text:`Retorno agendado: ${new Date(followUpAt).toLocaleString("pt-BR")} — ${nextAction}`}});
    setFollowUpAt("");refresh();void qc.invalidateQueries({queryKey:["prospect-activity",lead.id]});toast.success("Próximo contato agendado.");
  }
  async function addNote(lead:Lead){
    const textValue=note.trim();if(!textValue)return toast.error("Digite uma observação antes de adicionar.");
    const {error}=await (supabase as any).from("prospect_activity").insert({lead_id:lead.id,chip_id:lead.assigned_chip_id,event_type:"note",details:{text:textValue}});
    if(error){toast.error(error.message);return;}setNote("");void qc.invalidateQueries({queryKey:["prospect-activity",lead.id]});toast.success("Observação adicionada ao histórico.");
  }
  async function trashLead(lead:Lead){
    if(!window.confirm(`Mover "${lead.name}" para a lixeira? O registro poderá ser restaurado.`))return;
    const {data:auth}=await supabase.auth.getUser();
    const {error}=await (supabase as any).from("prospect_leads").update({deleted_at:new Date().toISOString(),deleted_by:auth.user?.id??null}).eq("id",lead.id);
    if(error){toast.error(error.message);return;}
    await (supabase as any).from("prospect_activity").insert({lead_id:lead.id,chip_id:lead.assigned_chip_id,event_type:"status_changed",details:{text:"Registro movido para a lixeira."}});
    setActiveLead(null);setSelected(s=>s.filter(id=>id!==lead.id));refresh();void qc.invalidateQueries({queryKey:["prospect-trash"]});toast.success("Registro movido para a lixeira.");
  }
  async function restoreLead(lead:Lead){
    const {error}=await (supabase as any).from("prospect_leads").update({deleted_at:null,deleted_by:null}).eq("id",lead.id);
    if(error){toast.error(error.message);return;}refresh();void qc.invalidateQueries({queryKey:["prospect-trash"]});toast.success("Registro restaurado.");
  }
  async function permanentlyDelete(lead:Lead){
    if(!window.confirm(`Excluir definitivamente "${lead.name}" e o histórico associado? Esta ação não pode ser desfeita.`))return;
    const {error:activityError}=await (supabase as any).from("prospect_activity").delete().eq("lead_id",lead.id);
    if(activityError){toast.error(activityError.message);return;}
    const {error}=await (supabase as any).from("prospect_leads").delete().eq("id",lead.id);
    if(error){toast.error(error.message);return;}refresh();void qc.invalidateQueries({queryKey:["prospect-trash"]});toast.success("Registro excluído definitivamente.");
  }
  async function assignChip(id:string,chipId:string){const {error}=await (supabase as any).from("prospect_leads").update({assigned_chip_id:chipId||null,assigned_to:chips.find(c=>c.id===chipId)?.assigned_to??null}).eq("id",id);if(error){toast.error(error.message);return;}refresh();}
  async function generateDemo(lead:Lead){
    setBusy(true);
    try{
      const current=demoByLead.get(lead.id);
      if(current){const url=`https://agendocorte.com.br/${current.slug}`;window.open(url,"_blank","noopener,noreferrer");await navigator.clipboard.writeText(url).catch(()=>{});toast.success("Demonstração aberta. Link copiado.");return;}
      const base=lead.name.normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"")||"barbearia";
      let slug=base;let suffix=2;
      for(let attempt=0;attempt<30;attempt++){
        const {data:shop}=await supabase.from("barbershops").select("id").eq("slug",slug).maybeSingle();
        const {data:demo}=await (supabase as any).from("prospect_demo_sites").select("id,expires_at").eq("slug",slug).maybeSingle();
        if(demo?.expires_at&&new Date(demo.expires_at)<=new Date()){await (supabase as any).from("prospect_demo_sites").delete().eq("id",demo.id);break;}
        else if(!shop&&!demo)break;
        slug=`${base}${suffix++}`;
        if(attempt===29)throw new Error("Não foi possível reservar um endereço exclusivo para esta demonstração.");
      }
      const demoData={services:[{name:"Corte masculino",duration:40,price:"R$ 45,00"},{name:"Barba completa",duration:30,price:"R$ 35,00"},{name:"Corte + barba",duration:60,price:"R$ 70,00"},{name:"Degradê / Fade",duration:45,price:"R$ 50,00"},{name:"Sobrancelha",duration:15,price:"R$ 15,00"}],team:["Carlos — Especialista em cortes","Rafael — Barbeiro profissional","Matheus — Especialista em barba"],gallery:["Estilo 1","Estilo 2","Estilo 3","Estilo 4"],bookingSimulation:true};
      const {data,error}=await (supabase as any).from("prospect_demo_sites").insert({lead_id:lead.id,slug,shop_name:lead.name,city:lead.city,state:lead.state,template:"premium",primary_color:"#C6AA77",secondary_color:"#171512",demo_data:demoData,expires_at:new Date(Date.now()+72*60*60*1000).toISOString()}).select("id,slug,expires_at").single();
      if(error)throw error;
      await (supabase as any).from("prospect_activity").insert({lead_id:lead.id,chip_id:lead.assigned_chip_id,event_type:"demo_created",details:{slug:data.slug,expires_at:data.expires_at,url:`https://agendocorte.com.br/${data.slug}`}});
      await (supabase as any).from("prospect_leads").update({status:"demo"}).eq("id",lead.id);
      const url=`https://agendocorte.com.br/${data.slug}`;
      await navigator.clipboard.writeText(url).catch(()=>{});
      refresh();toast.success("Site demonstrativo criado! Link copiado. Clique novamente no ícone dourado para visualizar.");
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível gerar o site demonstrativo.");}
    finally{setBusy(false);}
  }
  function openWhatsApp(lead:Lead){
    const phone=normalizePhone(lead.phone);if(phone.length<12)return toast.error("Telefone inválido.");
    const demo=demoByLead.get(lead.id);
    const message=[lead.initial_message,demo?`Preparei uma demonstração personalizada do site de vocês. Veja aqui: https://agendocorte.com.br/${demo.slug}`:null].filter(Boolean).join("\n\n");
    const url=`https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    const w=window.open(url,"_blank","noopener,noreferrer");if(!w)toast.error("O navegador bloqueou a abertura. Autorize pop-ups para este site.");
    void (supabase as any).from("prospect_activity").insert({lead_id:lead.id,chip_id:lead.assigned_chip_id,event_type:"whatsapp_opened",details:{phone}}); 
  }
  function openBatch(){
    const source=batchQueue.length?batchQueue:selected;
    const eligible=source.map(id=>leads.find(l=>l.id===id)).filter((x):x is Lead=>Boolean(x)).filter(l=>!["do_not_contact","converted","invalid","no_interest"].includes(l.status));
    if(!eligible.length){setBatchQueue([]);return toast.error("Não há contatos elegíveis na fila.");}
    const first=eligible.slice(0,batchSize);let opened=0;
    for(const lead of first){
      const demo=demoByLead.get(lead.id);const message=[lead.initial_message,demo?`Preparei uma demonstração personalizada do site de vocês. Veja aqui: https://agendocorte.com.br/${demo.slug}`:null].filter(Boolean).join("\n\n");const url=`https://wa.me/${normalizePhone(lead.phone)}?text=${encodeURIComponent(message)}`;
      const w=window.open(url,"_blank");if(w)opened++;
      void (supabase as any).from("prospect_activity").insert({lead_id:lead.id,chip_id:lead.assigned_chip_id,event_type:"whatsapp_opened",details:{batch_size:first.length}});
    }
    const remaining=eligible.slice(first.length).map(l=>l.id);setBatchQueue(remaining);
    toast.info(`${opened} conversa(s) aberta(s). ${remaining.length} contato(s) permanecem na fila.`);
  }  async function confirmSent(lead:Lead){
    const now=new Date().toISOString();const chip=chips.find(c=>c.id===lead.assigned_chip_id);
    const {error}=await (supabase as any).from("prospect_leads").update({status:"contacted",first_contact_at:lead.first_contact_at??now,last_contact_at:now}).eq("id",lead.id);if(error){toast.error(error.message);return;}
    await (supabase as any).from("prospect_activity").insert({lead_id:lead.id,chip_id:lead.assigned_chip_id,event_type:"message_sent",details:{confirmed_by_user:true}});
    refresh();setActiveLead(null);toast.success("Envio registrado. O sistema não presume envio apenas pela abertura do WhatsApp.");
  }
  async function copyPrompt(){try{await navigator.clipboard.writeText(promptTemplate(quantity,city));toast.success("Prompt de pesquisa copiado.");}catch{toast.error("Não foi possível copiar o prompt.");}}
  function exportCsv(){const rows=[["Nome","Telefone","Cidade","UF","Status","Potencial","Próximo retorno","Próxima ação","Mensagem"],...filtered.map(l=>[l.name,l.phone,l.city??"",l.state??"",statusLabels[l.status],l.potential,l.next_follow_up_at??"",l.next_action??"",l.initial_message??""])];const csv=rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(";")).join("\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}));a.download="prospeccao-minha-barbearia.csv";a.click();URL.revokeObjectURL(a.href);}
  if(roleLoading)return <AdminShell title="Prospecção Geral"><p className="text-sm text-muted-foreground">Verificando acesso...</p></AdminShell>;
  if(!isSuperAdmin)return <AdminShell title="Prospecção Geral"><div className="rounded-lg border border-destructive/30 bg-destructive/5 p-5 text-sm">Acesso restrito ao administrador geral.</div></AdminShell>;
  return <AdminShell title="Prospecção Geral" subtitle="Central comercial inteligente da Minha Barbearia — pesquisa, organização e acompanhamento em um só lugar" actions={<button className={btnGhost} onClick={()=>void qc.invalidateQueries({queryKey:["prospect-leads"]})}>Atualizar</button>}>
    <div className="space-y-6">
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[{label:"Oportunidades",value:stats.total,icon:Store},{label:"Novas",value:stats.new,icon:Target},{label:"Contatos realizados",value:stats.contacted,icon:MessageCircle},{label:"Interessados",value:stats.interested,icon:Users},{label:"Convertidos",value:stats.converted,icon:CheckCircle2}].map(x=><div key={x.label} className="rounded-xl border border-border bg-card p-4"><x.icon className="h-5 w-5 text-primary"/><p className="mt-3 text-xs text-muted-foreground">{x.label}</p><p className="text-2xl font-semibold">{x.value}</p></div>)}
      </section>
      <section className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Funil comercial</h2><span className="text-xs text-muted-foreground">Distribuição atual dos leads</span></div>
          <div className="mt-4 space-y-3">{[{label:"Novos / prontos",value:stats.new},{label:"Contatados",value:leads.filter(x=>x.status==="contacted").length},{label:"Responderam",value:stats.replied},{label:"Interessados",value:stats.interested},{label:"Demonstrações",value:stats.demo},{label:"Propostas",value:stats.proposal},{label:"Convertidos",value:stats.converted}].map(s=><div key={s.label}><div className="mb-1 flex justify-between text-xs"><span>{s.label}</span><strong>{s.value}</strong></div><div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{width:`${stats.total?Math.min(100,s.value/stats.total*100):0}%`}}/></div></div>)}</div>
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3 text-center"><div><p className="text-xl font-semibold">{rate(stats.replied,stats.contacted)}%</p><p className="text-[11px] text-muted-foreground">Resposta</p></div><div><p className="text-xl font-semibold">{rate(stats.interested,stats.contacted)}%</p><p className="text-[11px] text-muted-foreground">Interesse</p></div><div><p className="text-xl font-semibold">{rate(stats.converted,stats.total)}%</p><p className="text-[11px] text-muted-foreground">Conversão geral</p></div></div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Central de retornos</h2><span className={stats.overdue?"text-xs font-semibold text-destructive":"text-xs text-muted-foreground"}>{stats.overdue} atrasado(s)</span></div>
          {followUps.length===0?<p className="mt-4 text-sm text-muted-foreground">Nenhum retorno agendado. Abra um lead e defina o próximo contato.</p>:<div className="mt-3 space-y-2">{followUps.map(l=><button key={l.id} className="flex w-full items-center justify-between gap-3 rounded-lg border border-border p-3 text-left hover:bg-secondary/40" onClick={()=>setActiveLead(l)}><span className="min-w-0"><strong className="block truncate text-sm">{l.name}</strong><span className="block truncate text-xs text-muted-foreground">{l.next_action||"Retorno comercial"}</span></span><span className={new Date(l.next_follow_up_at!)<new Date()?"shrink-0 text-xs font-medium text-destructive":"shrink-0 text-xs text-muted-foreground"}>{new Date(l.next_follow_up_at!).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</span></button>)}</div>}
        </div>
      </section>
      <section className="rounded-xl border border-primary/30 bg-card p-5 sm:p-6">
        <div className="flex items-center gap-3"><span className="rounded-lg bg-primary/10 p-3 text-primary"><Sparkles className="h-6 w-6"/></span><div><p className="text-xs uppercase tracking-widest text-primary">Pesquisa com ChatGPT</p><h2 className="text-xl font-semibold">Encontre novas barbearias</h2></div></div>
        <p className="mt-2 text-sm text-muted-foreground">O prompt já contém os critérios comerciais, a identidade do João e o formato de importação. Escolha apenas a quantidade, copie e execute no ChatGPT.</p>
        <div className="mt-4 flex flex-wrap items-end gap-3"><label className="min-w-56 flex-1 text-sm">Cidade ou região (opcional)<input className={`${input} mt-1`} placeholder="Ex.: Salgueiro - PE ou Recife e região" value={city} onChange={e=>setCity(e.target.value)}/></label><label className="text-sm">Quantidade de oportunidades<input type="number" min={1} max={500} className={`${input} mt-1 w-40`} value={quantity} onChange={e=>setQuantity(Math.max(1,Math.min(500,Number(e.target.value)||1)))}/></label><button className={btn} onClick={()=>void copyPrompt()}><Copy className="mr-2 inline h-4 w-4"/>COPIAR PROMPT COMPLETO</button></div>
        <p className="mt-3 text-xs text-muted-foreground">O ChatGPT faz a pesquisa externa. O site não inventa resultados nem simula uma busca.</p>
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-center gap-2"><Upload className="h-5 w-5 text-primary"/><h2 className="font-semibold">Importar resultado do ChatGPT</h2></div>
        <textarea className={`${input} mt-3 min-h-36 resize-y`} placeholder="Cole aqui a resposta completa do ChatGPT com o bloco JSON..." value={raw} onChange={e=>setRaw(e.target.value)}/>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted-foreground">Duplicidades por telefone normalizado são ignoradas; a ficha preserva histórico de contatos.</p><button className={btn} disabled={busy||!raw.trim()} onClick={()=>void importLeads()}>{busy?"ANALISANDO...":"ANALISAR E IMPORTAR"}</button></div>
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Banco de oportunidades</h2><p className="text-xs text-muted-foreground">Selecione contatos para abrir conversas com mensagens individuais.</p></div><div className="flex gap-2"><button className={btnGhost} onClick={exportCsv}><Download className="mr-2 inline h-4 w-4"/>Exportar CSV</button><button className={btn} disabled={!selected.length} onClick={openBatch}><ExternalLink className="mr-2 inline h-4 w-4"/>{batchQueue.length ? `Abrir próximo lote (${batchQueue.length})` : `Abrir lote (${selected.length})`}</button></div></div>
        <div className="mt-4 flex flex-wrap gap-2"><div className="relative min-w-48 flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><input className={`${input} pl-9`} placeholder="Buscar nome, telefone ou cidade" value={search} onChange={e=>setSearch(e.target.value)}/></div><select className={`${input} w-auto min-w-44`} value={filter} onChange={e=>setFilter(e.target.value)}><option value="new">Novos</option><option value="all">Todos os status</option>{Object.entries(statusLabels).filter(([k])=>k!=="new").map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><select className={`${input} w-auto`} value={batchSize} onChange={e=>setBatchSize(Number(e.target.value))}><option value={1}>Lote de 1</option><option value={3}>Lote de 3</option><option value={5}>Lote de 5</option></select></div>
        {leadsQuery.isLoading?<p className="py-8 text-center text-sm text-muted-foreground">Carregando oportunidades...</p>:leadsQuery.error?<p className="py-5 text-sm text-destructive">{(leadsQuery.error as Error).message}</p>:<div className="mt-4 overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead><tr className="border-b border-border text-xs text-muted-foreground"><th className="p-2"><input type="checkbox" aria-label="Selecionar todos" checked={filtered.length>0&&filtered.every(x=>selected.includes(x.id))} onChange={e=>setSelected(e.target.checked?[...new Set([...selected,...filtered.map(x=>x.id)])]:selected.filter(id=>!filtered.some(x=>x.id===id)))}/></th><th className="p-2">Barbearia</th><th className="p-2">Localização</th><th className="p-2">Potencial</th><th className="p-2">Status</th><th className="p-2">Chip</th><th className="p-2">Ações</th></tr></thead><tbody>{filtered.map(l=><tr key={l.id} className="border-b border-border/70 hover:bg-secondary/30"><td className="p-2"><input type="checkbox" checked={selected.includes(l.id)} onChange={e=>setSelected(s=>e.target.checked?[...s,l.id]:s.filter(x=>x!==l.id))}/></td><td className="p-2"><button className="text-left font-medium hover:text-primary" onClick={()=>setActiveLead(l)}>{l.name}</button><p className="text-xs text-muted-foreground">{l.phone}</p>{demoByLead.has(l.id)&&<p className="mt-1 text-[10px] font-medium text-primary">Demo pronta · expira {new Date(demoByLead.get(l.id)!.expires_at).toLocaleDateString("pt-BR")}</p>}</td><td className="p-2">{[l.city,l.state].filter(Boolean).join(" / ")||"—"}</td><td className="p-2"><span className={l.potential==="high"?"text-emerald-500":l.potential==="low"?"text-muted-foreground":"text-amber-500"}>{l.potential==="high"?"Alto":l.potential==="low"?"Baixo":"Médio"}</span></td><td className="p-2"><span className={`rounded-full px-2 py-1 text-xs ${statusStyles[l.status]}`}>{statusLabels[l.status]}</span></td><td className="p-2"><select aria-label={`Chip de ${l.name}`} className="max-w-36 rounded border border-border bg-background p-1.5 text-xs" value={l.assigned_chip_id??""} onChange={e=>void assignChip(l.id,e.target.value)}><option value="">Não atribuído</option>{chips.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></td><td className="p-2"><div className="flex gap-1"><button title="Abrir WhatsApp" className="rounded-md p-2 text-emerald-500 hover:bg-emerald-500/10" onClick={()=>openWhatsApp(l)}><MessageCircle className="h-4 w-4"/></button><button title={demoByLead.has(l.id)?"Abrir site demonstrativo":"Gerar site demonstrativo"} className="rounded-md p-2 text-primary hover:bg-primary/10" disabled={busy} onClick={()=>void generateDemo(l)}><MonitorSmartphone className="h-4 w-4"/></button><button title="Registrar envio" className="rounded-md p-2 hover:bg-secondary" onClick={()=>void confirmSent(l)}><Check className="h-4 w-4"/></button><button title="Detalhes" className="rounded-md p-2 hover:bg-secondary" onClick={()=>setActiveLead(l)}><ChevronDown className="h-4 w-4"/></button></div></td></tr>)}</tbody></table></div>}
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Chips e metas diárias</h2><p className="text-xs text-muted-foreground">Meta inicial sugerida: 20 contatos por número. Acompanhe envios confirmados, não apenas conversas abertas.</p></div><button className={btnGhost} onClick={()=>setChipForm(v=>!v)}><Plus className="mr-2 inline h-4 w-4"/>Cadastrar chip</button></div>
        {chipForm&&<div className="mt-4 grid gap-3 rounded-lg bg-secondary/40 p-4 sm:grid-cols-2"><label className="text-sm">Identificação<input className={`${input} mt-1`} value={chipLabel} onChange={e=>setChipLabel(e.target.value)}/></label><label className="text-sm">Número WhatsApp<input className={`${input} mt-1`} placeholder="+55 11 99999-9999" value={chipPhone} onChange={e=>setChipPhone(e.target.value)}/></label><label className="text-sm">Meta diária<input className={`${input} mt-1`} type="number" min={1} max={100} value={chipGoal} onChange={e=>setChipGoal(Number(e.target.value))}/></label><label className="text-sm">Responsável<input className={`${input} mt-1`} value={chipOwner} onChange={e=>setChipOwner(e.target.value)}/></label><div className="sm:col-span-2"><button className={btn} onClick={()=>void saveChip()}>Salvar número</button></div></div>}
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{chips.map(c=><div key={c.id} className="rounded-lg border border-border p-4"><div className="flex items-center justify-between"><div className="flex items-center gap-2"><Smartphone className="h-4 w-4 text-primary"/><strong>{c.label}</strong></div><span className={c.active?"text-xs text-emerald-500":"text-xs text-muted-foreground"}>{c.active?"Ativo":"Inativo"}</span></div><p className="mt-1 text-xs text-muted-foreground">{c.phone} · {c.assigned_to||"Sem responsável"}</p><p className="mt-3 text-sm">Meta: {c.daily_goal} contatos/dia</p><p className="text-xs text-muted-foreground">Envios confirmados hoje: {daily(c)}</p><button className="mt-3 text-xs text-primary hover:underline" onClick={()=>void toggleChip(c)}>{c.active?"Desativar número":"Reativar número"}</button><div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{width:`${Math.min(100,daily(c)/c.daily_goal*100)}%`}}/></div></div>)}</div>
      </section>
      <section className="rounded-xl border border-border bg-card p-5"><div className="flex items-center justify-between"><div><h2 className="font-semibold">Lixeira de prospecção</h2><p className="text-xs text-muted-foreground">Leads removidos ficam preservados até restauração ou exclusão manual definitiva.</p></div><span className="rounded-full bg-secondary px-3 py-1 text-xs">{trash.length} registro(s)</span></div>{trashQuery.isLoading?<p className="py-4 text-sm text-muted-foreground">Carregando lixeira...</p>:trash.length===0?<p className="py-4 text-sm text-muted-foreground">A lixeira está vazia.</p>:<div className="mt-3 space-y-2">{trash.map(l=><div key={l.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"><div><strong className="text-sm">{l.name}</strong><p className="text-xs text-muted-foreground">{l.phone} · removido em {new Date(l.deleted_at!).toLocaleDateString("pt-BR")}</p></div><div className="flex gap-2"><button className={btnGhost} onClick={()=>void restoreLead(l)}><RotateCcw className="mr-1 inline h-4 w-4"/>Restaurar</button><button className={btnGhost+" text-destructive"} onClick={()=>void permanentlyDelete(l)}><Trash2 className="mr-1 inline h-4 w-4"/>Excluir definitivamente</button></div></div>)}</div>}</section>
    </div>
    {activeLead&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true"><div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-card p-5 shadow-2xl"><div className="flex items-start justify-between"><div><h2 className="text-xl font-semibold">{activeLead.name}</h2><p className="text-sm text-muted-foreground">{activeLead.phone} · {[activeLead.city,activeLead.state].filter(Boolean).join("/")}</p></div><button className={btnGhost} onClick={()=>setActiveLead(null)}><X className="h-4 w-4"/></button></div><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-sm">Status<select className={`${input} mt-1`} value={activeLead.status} onChange={e=>void updateLead(activeLead.id,{status:e.target.value as LeadStatus})}>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label className="text-sm">Potencial<select className={`${input} mt-1`} value={activeLead.potential} onChange={e=>void updateLead(activeLead.id,{potential:e.target.value as Lead["potential"]})}><option value="high">Alto</option><option value="medium">Médio</option><option value="low">Baixo</option></select></label><label className="text-sm sm:col-span-2">Mensagem inicial<textarea className={`${input} mt-1 min-h-28`} value={activeLead.initial_message??""} onChange={e=>setActiveLead({...activeLead,initial_message:e.target.value})}/></label><div className="text-xs text-muted-foreground sm:col-span-2">Pesquisa: {activeLead.researched_at?new Date(activeLead.researched_at).toLocaleDateString("pt-BR"):"Data não informada"} · Site: {activeLead.website_status||"Não verificado"} · Agendamento: {activeLead.booking_status==="has_booking"?"Encontrado":activeLead.booking_status==="no_booking_found"?"Não encontrado":"Não verificado"}{activeLead.source_url&&<> · <a className="text-primary underline" href={activeLead.source_url} target="_blank" rel="noreferrer">Abrir fonte da pesquisa</a></>}</div><label className="text-sm sm:col-span-2">Anotações e fonte<textarea className={`${input} mt-1 min-h-20`} value={activeLead.research_notes??""} onChange={e=>setActiveLead({...activeLead,research_notes:e.target.value})}/></label></div><section className="mt-4 rounded-lg border border-primary/30 p-4"><h3 className="text-sm font-semibold">Próxima ação comercial</h3><div className="mt-3 grid gap-2 sm:grid-cols-2"><label className="text-xs">Data e horário<input type="datetime-local" className={`${input} mt-1`} value={followUpAt} onChange={e=>setFollowUpAt(e.target.value)}/></label><label className="text-xs">Ação<select className={`${input} mt-1`} value={nextAction} onChange={e=>setNextAction(e.target.value)}><option>Retornar pelo WhatsApp</option><option>Enviar apresentação</option><option>Agendar demonstração</option><option>Enviar proposta</option><option>Fazer ligação</option><option>Verificar resposta</option></select></label></div><button className={btn+ " mt-3"} onClick={()=>void saveFollowUp(activeLead)}>Agendar retorno</button>{activeLead.next_follow_up_at&&<p className="mt-2 text-xs text-muted-foreground">Atual: {new Date(activeLead.next_follow_up_at).toLocaleString("pt-BR")} · {activeLead.next_action||"Retorno comercial"}</p>}</section><section className="mt-5 rounded-lg border border-border p-4"><div className="flex items-center gap-2"><History className="h-4 w-4 text-primary"/><h3 className="text-sm font-semibold">Histórico de interações</h3></div><div className="mt-3 flex gap-2"><input className={input} placeholder="Registrar observação, retorno ou próximo passo..." value={note} onChange={e=>setNote(e.target.value)}/><button className={btn} onClick={()=>void addNote(activeLead)}>Adicionar</button></div><div className="mt-3 max-h-48 space-y-2 overflow-y-auto">{activity.length===0?<p className="text-xs text-muted-foreground">Nenhuma interação registrada.</p>:activity.map((a:any)=><div key={a.id} className="rounded-md bg-secondary/40 p-2"><p className="text-xs font-medium">{({message_sent:"Envio confirmado",whatsapp_opened:"WhatsApp aberto",reply_received:"Resposta recebida",status_changed:"Status atualizado",message_prepared:"Mensagem preparada",note:"Anotação"} as Record<string,string>)[a.event_type]??a.event_type}</p><p className="mt-1 text-xs text-muted-foreground">{a.details?.text??JSON.stringify(a.details??{})}</p><p className="mt-1 text-[10px] text-muted-foreground">{new Date(a.created_at).toLocaleString("pt-BR")}</p></div>)}</div></section><div className="mt-5 flex flex-wrap justify-between gap-2"><div className="flex flex-wrap gap-2"><button className={btnGhost} onClick={()=>void updateLead(activeLead.id,{status:"do_not_contact"})}>Não abordar novamente</button><button className={btnGhost+" text-destructive"} onClick={()=>void trashLead(activeLead)}><Trash2 className="mr-1 inline h-4 w-4"/>Mover para lixeira</button></div><div className="flex gap-2"><button className={btnGhost} onClick={()=>setActiveLead(null)}>Fechar</button><button className={btn} onClick={()=>void updateLead(activeLead.id,{initial_message:activeLead.initial_message,research_notes:activeLead.research_notes})}>Salvar alterações</button></div></div></div></div>}
  </AdminShell>;
}
