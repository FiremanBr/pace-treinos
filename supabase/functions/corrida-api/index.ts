// corrida-api — integração Plataforma de Treinos ⇄ Intervals.icu ⇄ Garmin
import { createClient } from "npm:@supabase/supabase-js@2";
import { gerarFeedback, FB_VERSAO } from "./feedback.js";
import { adaptarSemana, situacaoCarga, cargaEstimada } from "./adaptar.js";
import { analisarAmplo, textoNotificacao, textoRevisao } from "./analise.js";
import { relatorioMes, avisoDoMes, mesAntes } from "./mes.js";
import { conferir, CONF_VERSAO } from "./conferencia.js";
import webpush from "npm:web-push@3.6.7";
import { textoIntervals } from "./estrutura.js";
import { medirEsforco, ESF_VERSAO } from "./esforco.js";
import { aplicarCalor, segundosCalor, planoDoCalor, mudouCalor, horaDeCostume, lerPrevisao } from "./calor.js";
import { estimarLimiar, camposLimiarAuto } from "./limiar.js";
import { gerarBloco } from "./plano.js";
import { provaDoPerfil } from "./prova.js";
import { proximoBloco, testeDoBloco } from "./blocos.js";
import { vdotAutomatico } from "./vdot-auto.js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON_SECRET = Deno.env.get("CORRIDA_CRON_SECRET");
const API = "https://intervals.icu/api/v1";
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resposta = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const hojeBR = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const somarDias = (iso: string, n: number) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

async function icu(chave: string, caminho: string, init: RequestInit = {}) {
  const r = await fetch(API + caminho, {
    ...init,
    headers: {
      Authorization: "Basic " + btoa("API_KEY:" + chave),
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.headers || {}),
    },
  });
  const txt = await r.text();
  if (!r.ok) {
    if (r.status === 401 || r.status === 403) throw new Error("Intervals.icu recusou a chave de API (verifique a chave e o ID do atleta).");
    throw new Error(`Intervals.icu respondeu ${r.status}: ${txt.slice(0, 200)}`);
  }
  return txt ? JSON.parse(txt) : null;
}

async function contexto(userId: string) {
  const { data: perfil } = await admin.from("corrida_perfil").select("*").eq("user_id", userId).maybeSingle();
  const { data: seg } = await admin.from("corrida_segredos").select("intervals_api_key").eq("user_id", userId).maybeSingle();
  return { perfil, chave: seg?.intervals_api_key as string | undefined, atleta: perfil?.intervals_athlete_id as string | undefined };
}

// ---------------- conexão ----------------
async function salvarIntervals(userId: string, atletaId: string, chave: string) {
  if (!chave) throw new Error("Informe a chave de API.");
  const id = (atletaId || "0").trim();
  const ath = await icu(chave.trim(), `/athlete/${encodeURIComponent(id)}`);
  await admin.from("corrida_segredos").upsert({ user_id: userId, intervals_api_key: chave.trim(), updated_at: new Date().toISOString() });
  await admin.from("corrida_perfil").upsert({ user_id: userId, intervals_athlete_id: String(ath.id), intervals_nome: ath.name ?? null });
  return { ok: true, atleta: ath.id, nome: ath.name };
}

async function desconectar(userId: string) {
  await admin.from("corrida_segredos").delete().eq("user_id", userId);
  await admin.from("corrida_perfil").update({ intervals_athlete_id: null, intervals_nome: null }).eq("user_id", userId);
  return { ok: true };
}

// ---------------- envio de treinos ----------------
async function enviarTreinos(userId: string, ids: string[]) {
  const { chave, atleta } = await contexto(userId);
  if (!chave || !atleta) throw new Error("Conecte o Intervals.icu em Configurações antes de enviar treinos.");
  const { data: treinos } = await admin.from("corrida_treinos").select("*").eq("user_id", userId).in("id", ids);
  const resultado: Record<string, string> = {};
  for (const t of treinos || []) {
    const pct = Number(t.calor?.pct) || 0, seg = segundosCalor(t.estrutura, pct);
    const evento = {
      category: "WORKOUT",
      type: "Run",
      start_date_local: `${t.data}T00:00:00`,
      name: t.titulo,
      // o plano guarda o ritmo sem calor; o ajuste entra só no que vai para o relógio
      description: textoIntervals(aplicarCalor(t.estrutura, pct), `${seg ? `Calor: ${t.calor.temp} °C às ${t.calor.hora}h, alvo +${seg} s/km. ` : ""}${t.porque || ""}`),
    };
    try {
      let ev;
      if (t.intervals_event_id) {
        try {
          ev = await icu(chave, `/athlete/${atleta}/events/${t.intervals_event_id}`, { method: "PUT", body: JSON.stringify(evento) });
        } catch (_) {
          ev = await icu(chave, `/athlete/${atleta}/events`, { method: "POST", body: JSON.stringify(evento) });
        }
      } else {
        ev = await icu(chave, `/athlete/${atleta}/events`, { method: "POST", body: JSON.stringify(evento) });
      }
      await admin.from("corrida_treinos").update({
        intervals_event_id: String(ev.id), status: t.status === "realizado" ? "realizado" : "enviado",
        enviado_em: new Date().toISOString(), erro_envio: null,
      }).eq("id", t.id);
      resultado[t.id] = "ok";
    } catch (e) {
      await admin.from("corrida_treinos").update({ erro_envio: String((e as Error).message) }).eq("id", t.id);
      resultado[t.id] = (e as Error).message;
    }
  }
  return { ok: true, resultado };
}

async function excluirTreinos(userId: string, ids: string[]) {
  const { chave, atleta } = await contexto(userId);
  const { data: treinos } = await admin.from("corrida_treinos").select("id, intervals_event_id").eq("user_id", userId).in("id", ids);
  for (const t of treinos || []) {
    if (t.intervals_event_id && chave && atleta) {
      try { await icu(chave, `/athlete/${atleta}/events/${t.intervals_event_id}`, { method: "DELETE" }); } catch (_) { /* já removido */ }
    }
  }
  await admin.from("corrida_treinos").delete().eq("user_id", userId).in("id", ids);
  return { ok: true, excluidos: (treinos || []).length };
}

// ---------------- sincronização de atividades ----------------
function normalizarIntervalo(i: any) {
  const dist = Number(i.distance) || 0;
  const tempo = Number(i.moving_time ?? i.elapsed_time) || 0;
  const pace = i.average_speed ? 1000 / i.average_speed : dist && tempo ? (tempo / dist) * 1000 : null;
  return {
    tipo: i.type || null, dist_m: dist, tempo_s: tempo, pace_s_km: pace,
    fc_media: i.average_heartrate ? Math.round(i.average_heartrate) : null,
    fc_max: i.max_heartrate ? Math.round(i.max_heartrate) : null,
  };
}

// FC e velocidade segundo a segundo → zonas do Garmin, metades e desacoplamento
async function analisarStreams(chave: string, id: string, zonasFc: any[] | null) {
  let s: any[] = [];
  try { s = await icu(chave, `/activity/${id}/streams?types=time,heartrate,velocity_smooth`) || []; } catch (_) { return {}; }
  const g = (tp: string) => (s.find((e: any) => e.type === tp)?.data || []) as number[];
  const T = g("time"), H = g("heartrate"), V = g("velocity_smooth");
  if (T.length < 20 || !H.length) return {};
  const zt: Record<number, number> = {};
  let tot = 0;
  const pts: { t: number; dt: number; h: number; v: number }[] = [];
  for (let i = 0; i < T.length - 1; i++) {
    const dt = T[i + 1] - T[i];
    if (!(dt > 0 && dt <= 30)) continue;
    const h = H[i], v = V[i] ?? 0;
    if (h > 0 && zonasFc?.length) {
      const z = zonasFc.find((zz) => h >= zz.min && (zz.max == null || h <= zz.max)) || (h < zonasFc[0].min ? zonasFc[0] : zonasFc[zonasFc.length - 1]);
      zt[z.zona] = (zt[z.zona] || 0) + dt; tot += dt;
    }
    if (T[i] >= 300 && v > 1.2 && h > 60) pts.push({ t: T[i], dt, h, v });
  }
  const zonas = tot && zonasFc ? zonasFc.map((z) => ({ zona: z.zona, min: z.min, max: z.max, tempo_s: Math.round(zt[z.zona] || 0), pct: Math.round((100 * (zt[z.zona] || 0)) / tot) })) : null;
  let metades = null, desacoplamento = null;
  if (pts.length > 20) {
    const meio = (pts[0].t + pts[pts.length - 1].t) / 2;
    const m = [{ v: 0, h: 0, d: 0 }, { v: 0, h: 0, d: 0 }];
    for (const p of pts) { const k = p.t < meio ? 0 : 1; m[k].v += p.v * p.dt; m[k].h += p.h * p.dt; m[k].d += p.dt; }
    if (m[0].d && m[1].d) {
      const a = m.map((x) => ({ v: x.v / x.d, h: x.h / x.d }));
      metades = a.map((x) => ({ pace: Math.round(1000 / x.v), fc: Math.round(x.h) }));
      const ef1 = a[0].v / a[0].h, ef2 = a[1].v / a[1].h;
      desacoplamento = Math.round(((ef1 - ef2) / ef1) * 1000) / 10;
    }
  }
  return { zonas, metades, desacoplamento };
}

// limiar automático (sem cinta peitoral): reestima pelos treinos e testes e grava se mudou
async function limiarAutomatico(userId: string, perfil: any) {
  if (perfil.limiar_auto === false) return perfil;
  const hoje = hojeBR();
  const { data: ats } = await admin.from("corrida_atividades").select("*, corrida_feedbacks(detalhes)").eq("user_id", userId).gte("data", somarDias(hoje, -120));
  const atividades = (ats || []).map((a: any) => ({ ...a, fb: Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks }));
  const campos = camposLimiarAuto(perfil, estimarLimiar({ atividades, perfil, hoje }), hoje);
  if (!campos) return perfil;
  const { data } = await admin.from("corrida_perfil").update(campos).eq("user_id", userId).select().single();
  return data || { ...perfil, ...campos };
}

// Treino feito em outro dia (ex.: longo de sábado corrido no domingo ou na segunda): o relógio grava a corrida com o
// nome do treino, então quem manda é o nome, não a data. Vale o do próprio dia; senão, o que ficou para trás nos últimos
// 6 dias (mesmo já marcado como perdido); senão, um dos próximos 6 dias, adiantado.
const normTitulo = (s: unknown) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
function treinoPeloNome(a: any, data: string, treinos: any[], usados: Set<string>) {
  const nome = normTitulo(a.name);
  if (!nome) return null;
  const c = treinos.filter((t) => !usados.has(t.id) && t.status !== "realizado" && normTitulo(t.titulo) && nome.endsWith(normTitulo(t.titulo))
    && t.data >= somarDias(data, -6) && t.data <= somarDias(data, 6)).sort((p, q) => p.data.localeCompare(q.data));
  return c.find((t) => t.data === data) || c.filter((t) => t.data < data).pop() || c.find((t) => t.data > data) || null;
}

async function sincronizar(userId: string, dias = 21) {
  const ctx = await contexto(userId);
  const { chave, atleta } = ctx;
  let perfil = ctx.perfil;
  if (!chave || !atleta || !perfil) throw new Error("Conecte o Intervals.icu em Configurações.");
  const hoje = hojeBR();
  const inicio = somarDias(hoje, -dias);
  const lista = await icu(chave, `/athlete/${atleta}/activities?oldest=${inicio}&newest=${hoje}`);
  const corridas = (lista || []).filter((a: any) => /run/i.test(a.type || "") && Number(a.distance) > 0);

  const { data: existentes } = await admin.from("corrida_atividades").select("id, intervals_activity_id, treino_id, extras").eq("user_id", userId).gte("data", inicio);
  // atividades já salvas sem os dados extras são reprocessadas
  const jaTem = new Set((existentes || []).filter((e) => e.extras).map((e) => e.intervals_activity_id));
  const existia = new Set((existentes || []).map((e) => e.intervals_activity_id));
  const paraNotificar: string[] = [];
  const treinoAnterior = new Map((existentes || []).map((e) => [e.intervals_activity_id, e.treino_id]));
  const { data: treinos } = await admin.from("corrida_treinos").select("*").eq("user_id", userId).gte("data", somarDias(inicio, -6)).lte("data", somarDias(hoje, 6));
  const usados = new Set<string>();
  const novos: any[] = [];

  for (const a of corridas.sort((x: any, y: any) => String(x.start_date_local).localeCompare(String(y.start_date_local)))) {
    if (jaTem.has(String(a.id))) continue;
    let intervalos: any[] = [];
    try {
      const det = await icu(chave, `/activity/${a.id}/intervals`);
      intervalos = (det?.icu_intervals || []).map(normalizarIntervalo);
    } catch (_) { /* sem intervalos */ }
    const data = String(a.start_date_local).slice(0, 10);
    const tAnt = treinoAnterior.get(String(a.id));
    const treino =
      (tAnt ? (treinos || []).find((t) => t.id === tAnt) : null) ||
      treinoPeloNome(a, data, treinos || [], usados) ||
      (treinos || []).find((t) => !usados.has(t.id) && t.intervals_event_id && String(a.paired_event_id) === t.intervals_event_id) ||
      (treinos || []).find((t) => !usados.has(t.id) && t.data === data && t.status !== "realizado");
    if (treino) usados.add(treino.id);

    let det: any = a;
    try { det = { ...a, ...(await icu(chave, `/activity/${a.id}`)) }; } catch (_) { /* usa o resumo */ }
    const an: any = await analisarStreams(chave, String(a.id), perfil.zonas_fc);
    const extras = {
      temp_media: det.average_temp ?? null, temp_max: det.max_temp ?? null,
      elev_ganho: det.total_elevation_gain ?? null,
      cadencia_spm: det.average_cadence ? Math.round(det.average_cadence * 2) : null,
      passada_m: det.average_stride ? Math.round(det.average_stride * 100) / 100 : null,
      gap_pace: det.gap ? Math.round(1000 / det.gap) : null,
      calorias: det.calories ?? null, carga: det.icu_training_load ?? null, trimp: det.trimp ? Math.round(det.trimp) : null,
      rpe: det.icu_rpe ?? null, sensacao: det.feel ?? null, recuperacao_fc: det.icu_hrr?.hrr ?? null,
      fc_max_atleta: det.athlete_max_hr ?? null, dispositivo: det.device_name ?? null,
      zonas: an.zonas ?? null, metades: an.metades ?? null,
      clima: a.start_date ? await climaNaCorrida(perfil, a.start_date, Number(a.elapsed_time ?? a.moving_time)) : null,
    };
    const atividade = {
      user_id: userId, intervals_activity_id: String(a.id), treino_id: treino?.id ?? null, data,
      inicio: a.start_date ?? null, nome: a.name ?? null, tipo: a.type ?? null,
      distancia_m: Number(a.distance), tempo_mov_s: Math.round(Number(a.moving_time ?? a.elapsed_time)),
      pace_s_km: (Number(a.moving_time ?? a.elapsed_time) / Number(a.distance)) * 1000,
      fc_media: a.average_heartrate ? Math.round(a.average_heartrate) : null,
      fc_max: a.max_heartrate ? Math.round(a.max_heartrate) : null,
      cadencia: a.average_cadence ?? null, carga: a.icu_training_load ?? null, intervalos,
      desacoplamento: an.desacoplamento ?? (typeof det.decoupling === "number" ? Math.round(det.decoupling * 10) / 10 : null),
      extras,
    };
    const { data: salvo, error } = await admin.from("corrida_atividades").upsert(atividade, { onConflict: "user_id,intervals_activity_id" }).select().single();
    if (error) throw error;
    const fb = gerarFeedback({ treino, atividade: salvo, perfil });
    await admin.from("corrida_feedbacks").upsert({ user_id: userId, atividade_id: salvo.id, treino_id: treino?.id ?? null, ...fb }, { onConflict: "atividade_id" });
    if (treino) await admin.from("corrida_treinos").update({ status: "realizado" }).eq("id", treino.id);
    if (!existia.has(String(a.id))) paraNotificar.push(salvo.id);
    novos.push({ data, nome: a.name, treino: treino?.titulo ?? null, nota: fb.nota, resumo: fb.resumo });
  }

  const refeitos = await refazerFeedbacks(userId, perfil);
  // VDOT automático: sobe com prova/teste ou dois treinos de qualidade seguidos (nunca baixa sozinho)
  let vdotNovo: any = null;
  try { const r = await vdotAuto(userId, perfil); if (r) { vdotNovo = r.mudanca; perfil = r.perfil; } } catch (e) { console.error("vdot", e); }
  try { perfil = await limiarAutomatico(userId, perfil); } catch (e) { console.error("limiar", e); }

  // bem-estar do relógio (FC de repouso, VFC, sono) que o Garmin manda ao Intervals.icu
  let bemestar = 0;
  try { bemestar = await sincronizarBemestar(userId, chave, atleta, Math.max(dias, 35)); } catch (e) { console.error("bemestar", e); }

  // treinos de dias anteriores sem atividade → perdido
  await admin.from("corrida_treinos").update({ status: "perdido" }).eq("user_id", userId)
    .lt("data", hoje).gte("data", inicio).in("status", ["planejado", "enviado"]);

  // bloco automático: na última semana do bloco, cria o próximo (sem data de prova e até atingir a meta)
  let blocoNovo: any = null;
  try { blocoNovo = await blocoAutomatico(userId, perfil); } catch (e) { console.error("bloco", e); }

  // motor adaptativo: refaz o bloco com as corridas, o Foco de carga e o Status mais recentes
  let adaptados = 0;
  try { adaptados = await adaptarServidor(userId, perfil); } catch (e) { console.error("adaptar", e); }

  // calor: ajusta o alvo dos treinos de hoje e amanhã pela previsão
  let calor = 0;
  try { calor = await ajustarCalor(userId, perfil); } catch (e) { console.error("calor", e); }

  // envio automático dos próximos 7 dias
  let enviados = 0;
  if (perfil.envio_auto) {
    const { data: pend } = await admin.from("corrida_treinos").select("id").eq("user_id", userId)
      .eq("status", "planejado").gte("data", hoje).lte("data", somarDias(hoje, 7));
    if (pend?.length) {
      const r = await enviarTreinos(userId, pend.map((p) => p.id));
      enviados = Object.values(r.resultado).filter((v) => v === "ok").length;
    }
  }
  let relatorio = false;
  try { relatorio = await avisoRelatorio(userId, perfil); } catch (e) { console.error("relatorio", e); }
  let lembrete = false;
  try { lembrete = await lembreteDomingo(userId, perfil); } catch (e) { console.error("lembrete", e); }
  // a conferência vem antes do aviso, para o resultado dela ir junto na notificação
  let conferidas = 0;
  try { conferidas = await conferirCorridas(userId); } catch (e) { console.error("conferencia", e); }
  try { await esforcoDasCorridas(userId, perfil); } catch (e) { console.error("esforco", e); }
  let notificados = 0;
  if (paraNotificar.length) { try { notificados = await analisarENotificar(userId, perfil, paraNotificar); } catch (e) { console.error("notificar", e); } }
  let claude = 0;
  if (paraNotificar.length) { try { claude = await avisarClaude(userId, paraNotificar); } catch (e) { console.error("claude", e); } }
  await admin.from("corrida_perfil").update({ ultima_sync: new Date().toISOString() }).eq("user_id", userId);
  // claude_chave: só diz se o segredo existe e tem o formato esperado (nunca o valor)
  return { ok: true, claude_chave: /^sk-ant-/.test(Deno.env.get("CLAUDE_TAREFA_TOKEN")?.trim() || ""), conferidas, claude, novas: novos.length, atividades: novos, enviados, refeitos, adaptados, notificados, bemestar, bloco_novo: blocoNovo, vdot_novo: vdotNovo, lembrete, relatorio, calor };
}

async function sincronizarBemestar(userId: string, chave: string, atleta: string, dias: number) {
  const hoje = hojeBR();
  const lista = await icu(chave, `/athlete/${atleta}/wellness?oldest=${somarDias(hoje, -dias)}&newest=${hoje}`);
  const num = (v: any) => (typeof v === "number" && isFinite(v) ? v : null);
  const linhas = (lista || []).map((w: any) => ({
    user_id: userId, data: String(w.id).slice(0, 10),
    fc_repouso: num(w.restingHR) != null ? Math.round(w.restingHR) : null,
    hrv: num(w.hrv), sono_s: num(w.sleepSecs) != null ? Math.round(w.sleepSecs) : null,
    sono_nota: num(w.sleepScore) != null ? Math.round(w.sleepScore) : null, peso: num(w.weight),
    updated_at: new Date().toISOString(),
  })).filter((l: any) => /^\d{4}-\d{2}-\d{2}$/.test(l.data) && (l.fc_repouso || l.hrv || l.sono_s || l.peso));
  if (!linhas.length) return 0;
  const { error } = await admin.from("corrida_bemestar").upsert(linhas, { onConflict: "user_id,data" });
  if (error) throw error;
  // FC de repouso do perfil = mediana do relógio nos últimos 30 dias (com pelo menos 7 dias de dados)
  const { data: ult } = await admin.from("corrida_bemestar").select("fc_repouso").eq("user_id", userId).gt("data", somarDias(hoje, -30)).not("fc_repouso", "is", null);
  const xs = (ult || []).map((b: any) => Number(b.fc_repouso)).filter((x: number) => x > 25).sort((a: number, b: number) => a - b);
  if (xs.length >= 7) {
    const med = Math.round(xs.length % 2 ? xs[(xs.length - 1) / 2] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2);
    await admin.from("corrida_perfil").update({ fc_repouso: med }).eq("user_id", userId).neq("fc_repouso", med);
    await admin.from("corrida_perfil").update({ fc_repouso: med }).eq("user_id", userId).is("fc_repouso", null);
  }
  return linhas.length;
}

// Domingo a partir das 9h (Brasília): um aviso só, se faltar o check-in da semana (e, opcional, o print do Foco de carga)
async function lembreteDomingo(userId: string, perfil: any) {
  const hoje = hojeBR();
  const hora = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }).format(new Date()));
  if (new Date(hoje + "T12:00:00Z").getUTCDay() !== 0 || hora < 9 || perfil.lembrete_data === hoje) return false;
  await admin.from("corrida_perfil").update({ lembrete_data: hoje }).eq("user_id", userId);
  const [{ data: ck }, { data: cg }] = await Promise.all([
    admin.from("corrida_checkin").select("data").eq("user_id", userId).order("data", { ascending: false }).limit(1),
    admin.from("corrida_carga").select("data").eq("user_id", userId).order("data", { ascending: false }).limit(1),
  ]);
  const semCheckin = !ck?.[0] || ck[0].data < somarDias(hoje, -6);
  const semPrint = !cg?.[0] || cg[0].data < somarDias(hoje, -6);
  if (!semCheckin) return false; // o print é opcional: sozinho não justifica um aviso
  await enviarPush(userId, { titulo: "☀️ Check-in da semana", corpo: `20 segundos: como estão o cansaço e alguma dor? Os treinos da semana se ajustam.${semPrint ? " Se puder, suba também o print do Foco de carga (opcional)." : ""}`, url: "./", tag: `checkin-${hoje}` });
  return true;
}

// Dias 1 a 3, a partir das 9h: um aviso só, com o relatório do mês que fechou (contas em mes.js)
async function avisoRelatorio(userId: string, perfil: any) {
  const hoje = hojeBR(), mes = mesAntes(hoje.slice(0, 7));
  const hora = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }).format(new Date()));
  if (Number(hoje.slice(8)) > 3 || hora < 9 || hora > 21 || perfil.relatorio_mes === mes) return false;
  const desde = somarDias(hoje, -120); // a mesma janela do app, para os números baterem
  const [{ data: treinos, error: e1 }, { data: ats, error: e2 }] = await Promise.all([
    admin.from("corrida_treinos").select("id, data, tipo, status").eq("user_id", userId).gte("data", desde),
    admin.from("corrida_atividades").select("id, data, treino_id, distancia_m, tempo_mov_s, intervalos, extras, corrida_feedbacks(nota, detalhes)").eq("user_id", userId).gte("data", desde),
  ]);
  if (e1 || e2) throw e1 || e2;
  const lista = (ats || []).map((a: any) => ({ ...a, fb: Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks }));
  const r = relatorioMes({ mes, atividades: lista, treinos: treinos || [], perfil, hoje });
  const { error } = await admin.from("corrida_perfil").update({ relatorio_mes: mes }).eq("user_id", userId);
  if (error) throw error;
  const av = r && r.corridas >= 4 ? avisoDoMes(r) : null;
  if (!av) return false;
  await enviarPush(userId, { ...av, url: `./#mes=${mes}`, tag: `mes-${mes}` });
  return true;
}

// VDOT automático (regra em vdot-auto.js); avisa por push quando muda
async function vdotAuto(userId: string, perfil: any) {
  const hoje = hojeBR();
  const desde = somarDias(hoje, -60);
  const [{ data: treinos }, { data: ats }] = await Promise.all([
    admin.from("corrida_treinos").select("id, tipo").eq("user_id", userId).gte("data", desde),
    admin.from("corrida_atividades").select("id, data, treino_id, distancia_m, tempo_mov_s, corrida_feedbacks(nota, detalhes)").eq("user_id", userId).gte("data", desde),
  ]);
  const atividades = (ats || []).map((a: any) => ({ ...a, fb: Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks }));
  const m: any = vdotAutomatico({ perfil, atividades, treinos: treinos || [], hoje });
  if (!m) return null;
  const campos: any = { vdot: m.vdot, vdot_data: m.data, vdot_fonte: m.fonte, vdot_motivo: m.motivo };
  if (m.fonte === "prova") {
    const ref = [3000, 5000, 10000, 21097, 42195].find((d) => Math.abs(Number(m.atividade.distancia_m) - d) <= d * 0.04);
    if (ref) { campos.prova_ref_dist_m = ref; campos.prova_ref_tempo_s = Math.round(Number(m.atividade.tempo_mov_s) * ref / Number(m.atividade.distancia_m)); }
  }
  const { data: novo, error } = await admin.from("corrida_perfil").update(campos).eq("user_id", userId).select().single();
  if (error) throw error;
  const br = (x: number) => Number(x).toFixed(1).replace(".", ",");
  try {
    await enviarPush(userId, { titulo: `📈 VDOT subiu: ${br(perfil.vdot)} → ${br(m.vdot)}`, corpo: `Motivo: ${m.motivo}. Os ritmos dos próximos treinos já foram ajustados.`, url: "./#plano", tag: `vdot-${m.vdot}` });
  } catch (e) { console.error("push vdot", e); }
  return { perfil: novo, mudanca: { de: Number(perfil.vdot), para: m.vdot, motivo: m.motivo } };
}

// Próximo bloco de 4 semanas, criado sozinho na última semana do bloco atual
async function blocoAutomatico(userId: string, perfil: any) {
  const hoje = hojeBR();
  const desde = somarDias(hoje, -150);
  const [{ data: treinos }, { data: ats }, { data: cargas }] = await Promise.all([
    admin.from("corrida_treinos").select("id, data, tipo, bloco").eq("user_id", userId).gte("data", desde),
    admin.from("corrida_atividades").select("id, data, treino_id, distancia_m, tempo_mov_s, extras, corrida_feedbacks(detalhes)").eq("user_id", userId).gte("data", desde),
    admin.from("corrida_carga").select("*").eq("user_id", userId).gte("data", somarDias(hoje, -10)).order("data", { ascending: false }).limit(1),
  ]);
  const atividades = (ats || []).map((a: any) => ({ ...a, fb: Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks }));
  const pb: any = proximoBloco({ perfil, treinos: treinos || [], atividades, hoje });
  if (pb.estado !== "criar") return null;
  const cfg = provaDoPerfil(perfil);
  const ts = gerarBloco({ vdot: Number(perfil.vdot), inicioSegunda: pb.inicio, bloco: pb.bloco, semanaTipo: perfil.semana_tipo,
    tetoFc: perfil.fc_teto_longo || 152, fcZ2: perfil.fc_z2_max || 142, carga: cargas?.[0] || cargaEstimada(atividades, hoje), prova: cfg, teste: testeDoBloco(perfil) });
  if (!ts.length) return null;
  const { error } = await admin.from("corrida_treinos").insert(ts.map((t: any) => ({ ...t, user_id: userId })));
  if (error) throw error;
  const br = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
  const fim = ts[ts.length - 1].data;
  const meta = perfil.meta_tempo_s ? ` Rumo à meta de ${Math.floor(perfil.meta_tempo_s / 60)}:${String(perfil.meta_tempo_s % 60).padStart(2, "0")} nos ${cfg.nome}.` : "";
  try {
    await enviarPush(userId, { titulo: `📅 Bloco ${pb.bloco} criado`, corpo: `${ts.length} treinos de ${br(pb.inicio)} a ${br(fim)}, com base no bloco anterior.${meta} Toque para ver o plano.`, url: "./#plano", tag: `bloco-${pb.bloco}` });
  } catch (e) { console.error("push bloco", e); }
  return { bloco: pb.bloco, inicio: pb.inicio, fim, treinos: ts.length };
}

// feedbacks gerados por uma versão antiga do motor são refeitos com os dados já salvos
async function refazerFeedbacks(userId: string, perfil: any) {
  const desde = somarDias(hojeBR(), -120);
  const { data: ats } = await admin.from("corrida_atividades").select("*, corrida_feedbacks(detalhes)").eq("user_id", userId).gte("data", desde);
  const velhos = (ats || []).filter((a: any) => {
    const fb = Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks;
    return !fb || Number(fb.detalhes?.v || 0) < FB_VERSAO;
  });
  if (!velhos.length) return 0;
  const ids = [...new Set(velhos.map((a: any) => a.treino_id).filter(Boolean))];
  const { data: trs } = ids.length ? await admin.from("corrida_treinos").select("*").in("id", ids) : { data: [] };
  for (const a of velhos) {
    const { corrida_feedbacks: _, ...atividade } = a;
    const treino = (trs || []).find((t: any) => t.id === a.treino_id) || null;
    const fb = gerarFeedback({ treino, atividade, perfil });
    await admin.from("corrida_feedbacks").upsert({ user_id: userId, atividade_id: a.id, treino_id: a.treino_id ?? null, ...fb }, { onConflict: "atividade_id" });
  }
  return velhos.length;
}

async function adaptarServidor(userId: string, perfil: any) {
  const hoje = hojeBR();
  const desde = somarDias(hoje, -60), recente = somarDias(hoje, -10);
  const [{ data: treinos }, { data: ats }, { data: cargas }, { data: stats }, { data: bem }, { data: cks }] = await Promise.all([
    admin.from("corrida_treinos").select("*").eq("user_id", userId).gte("data", desde),
    admin.from("corrida_atividades").select("*, corrida_feedbacks(*)").eq("user_id", userId).gte("data", desde),
    admin.from("corrida_carga").select("*").eq("user_id", userId).gte("data", recente).order("data", { ascending: false }).limit(1),
    admin.from("corrida_status").select("*").eq("user_id", userId).gte("data", recente).order("data", { ascending: false }).limit(1),
    admin.from("corrida_bemestar").select("*").eq("user_id", userId).gte("data", somarDias(hoje, -35)).order("data"),
    admin.from("corrida_checkin").select("*").eq("user_id", userId).order("data", { ascending: false }).limit(1),
  ]);
  const atividades = (ats || []).map((a: any) => ({ ...a, fb: Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks }));
  const mud = adaptarSemana({ treinos: treinos || [], atividades, perfil, carga: cargas?.[0] || cargaEstimada(atividades, hoje), status: stats?.[0] || null, hoje, checkin: cks?.[0] || null, bemestar: bem || [] });
  for (const m of mud) {
    await admin.from("corrida_treinos").update({
      titulo: m.titulo, porque: m.porque, estrutura: m.estrutura, distancia_m: m.distancia_m,
      referencia: m.referencia, ajuste: m.ajuste, ...(m.soTexto ? {} : { adaptado_em: new Date().toISOString() }), ...(m.tipo ? { tipo: m.tipo } : {}),
    }).eq("id", m.id);
  }
  // reenvia ao Garmin o que já estava lá ou cai nos próximos 7 dias
  // só o texto mudou (soTexto): atualiza no relógio apenas o treino de hoje ou de amanhã
  const reenviar = mud.filter((m: any) => !m.soTexto || (treinos || []).find((t: any) => t.id === m.id)?.data <= somarDias(hoje, 1)).map((m: any) => (treinos || []).find((t: any) => t.id === m.id))
    .filter((t: any) => t && (t.intervals_event_id || (perfil.envio_auto && t.data <= somarDias(hoje, 7))))
    .map((t: any) => t.id);
  if (reenviar.length) await enviarTreinos(userId, reenviar);
  return mud.filter((m: any) => !m.soTexto).length;
}

// Conferência independente (conferencia.js) das corridas dos últimos 21 dias que ainda não foram conferidas ou tiveram a
// nota refeita. O resultado fica em corrida_feedbacks.detalhes.conferencia: { ok, avisos } — vale para todos os corredores.
async function conferirCorridas(userId: string) {
  const hoje = hojeBR(), desde = somarDias(hoje, -21);
  const { data: ats } = await admin.from("corrida_atividades").select("*, corrida_feedbacks(id, nota, detalhes)").eq("user_id", userId).gte("data", desde);
  const pend = (ats || []).map((a: any) => ({ ...a, fb: Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks }))
    .filter((a: any) => a.fb && Number(a.fb.detalhes?.conferencia?.v || 0) < CONF_VERSAO);
  if (!pend.length) return 0;
  const { data: treinos } = await admin.from("corrida_treinos").select("*").eq("user_id", userId).gte("data", somarDias(desde, -7)).lte("data", somarDias(hoje, 7));
  for (const a of pend) {
    const { data: cg } = await admin.from("corrida_carga").select("*").eq("user_id", userId).lte("data", a.data).gte("data", somarDias(a.data, -10)).order("data", { ascending: false }).limit(1);
    const c = conferir({ atividade: a, treino: (treinos || []).find((t: any) => t.id === a.treino_id) || null, fb: a.fb, treinos: treinos || [], situacao: cg?.[0] ? situacaoCarga(cg[0]) : null });
    await admin.from("corrida_feedbacks").update({ detalhes: { ...(a.fb.detalhes || {}), conferencia: { v: c.v, ok: c.ok, avisos: c.avisos } } }).eq("id", a.fb.id);
  }
  return pend.length;
}

// Esforço medido (esforco.js) das corridas dos últimos 120 dias que ainda não têm: grava em corrida_feedbacks.detalhes.esforco.
// Só informa: nenhum treino muda por ele enquanto estiver em observação.
async function esforcoDasCorridas(userId: string, perfil: any) {
  const { data } = await admin.from("corrida_atividades").select("id, data, inicio, treino_id, desacoplamento, intervalos, extras, corrida_feedbacks(id, detalhes)").eq("user_id", userId).gte("data", somarDias(hojeBR(), -120));
  const lista = (data || []).map((a: any) => ({ ...a, fb: Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks })).filter((a: any) => a.fb)
    .sort((p: any, q: any) => q.data.localeCompare(p.data) || String(q.inicio).localeCompare(String(p.inicio)));
  const falta = lista.filter((a: any) => Number(a.fb.detalhes?.esforco_v || 0) < ESF_VERSAO);
  if (!falta.length) return 0;
  const ids = [...new Set(lista.map((a: any) => a.treino_id).filter(Boolean))];
  const { data: ts } = ids.length ? await admin.from("corrida_treinos").select("id, tipo").in("id", ids) : { data: [] };
  for (const a of lista) a.tipo = (ts || []).find((t: any) => t.id === a.treino_id)?.tipo || a.fb.detalhes?.tipo_inferido || "livre";
  for (const a of falta) {
    const esforco = medirEsforco({ atividade: a, tipo: a.tipo, detalhes: a.fb.detalhes, anteriores: lista.slice(lista.indexOf(a) + 1), perfil });
    // lê de novo antes de gravar: a conferência também escreve em detalhes
    const { data: f } = await admin.from("corrida_feedbacks").select("detalhes").eq("id", a.fb.id).single();
    await admin.from("corrida_feedbacks").update({ detalhes: { ...(f?.detalhes || {}), esforco, esforco_v: ESF_VERSAO } }).eq("id", a.fb.id);
  }
  return falta.length;
}

// Corrida nova: chama a tarefa do Claude que revisa a avaliação. Só roda quando chega corrida, uma vez por corrida, e só
// para o corredor configurado em corrida_sistema (claude_user_id, claude_tarefa_id). O token fica nos segredos da função
// (CLAUDE_TAREFA_TOKEN); sem ele, nada é chamado. Corridas antigas (importadas) não contam.
async function avisarClaude(userId: string, ids: string[]) {
  const token = Deno.env.get("CLAUDE_TAREFA_TOKEN")?.trim();
  if (!token) return 0;
  const { data: sis } = await admin.from("corrida_sistema").select("claude_user_id, claude_tarefa_id").eq("id", 1).single();
  if (!sis?.claude_tarefa_id || sis.claude_user_id !== userId) return 0;
  const { data: ats } = await admin.from("corrida_atividades").select("id, data, corrida_feedbacks(nota, detalhes)").eq("user_id", userId).in("id", ids).gte("data", somarDias(hojeBR(), -2));
  let ok = 0;
  for (const a of (ats || []) as any[]) {
    const fb = Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks;
    const avisos = fb?.detalhes?.conferencia?.avisos?.length ?? 0;
    const r = await fetch(`https://api.anthropic.com/v1/claude_code/routines/${sis.claude_tarefa_id}/fire`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "anthropic-version": "2023-06-01", "anthropic-beta": "experimental-cc-routine-2026-04-01", "Content-Type": "application/json" },
      body: JSON.stringify({ text: `Corrida nova no Pace. atividade_id=${a.id} · data ${a.data} · nota ${fb?.nota ?? "sem nota"} · avisos da conferência automática: ${avisos}` }),
    });
    if (r.ok) ok++; else console.error("claude", r.status, (await r.text()).slice(0, 200));
  }
  return ok;
}

// ---------------- calor ----------------
// Previsão do MET Norway (api.met.no, CC BY 4.0, uso comercial permitido). Os termos exigem que uma pessoa leia e aceite:
// nada é buscado enquanto corrida_sistema.clima_aceito_em estiver vazio (botão do treinador no Perfil). Regras seguidas:
// identificação no User-Agent, cabeçalhos Expires e If-Modified-Since, coordenadas curtas e um pedido por lugar, para todos
// os corredores dele. Cada hora fica em corrida_clima com a última previsão feita antes dela: é o "clima da hora da corrida".
const LUGAR = (p: any) => (p?.clima_lat != null && p?.clima_lon != null ? `${Number(p.clima_lat).toFixed(2)},${Number(p.clima_lon).toFixed(2)}` : null);
async function atualizarClima(lugar: string) {
  const { data: sis } = await admin.from("corrida_sistema").select("clima_aceito_em").eq("id", 1).single();
  if (!sis?.clima_aceito_em) return false;
  const { data: l } = await admin.from("corrida_clima_lugar").select("*").eq("lugar", lugar).maybeSingle();
  if (l?.expira && new Date(l.expira) > new Date()) return true;
  const [lat, lon] = lugar.split(",");
  const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`, {
    headers: { "User-Agent": "PaceTreinos/1.0 https://firemanbr.github.io/pace-treinos/", ...(l?.modificado ? { "If-Modified-Since": l.modificado } : {}) },
  });
  // sem Expires ou com erro, espera 30 min antes de tentar de novo
  const exp = new Date(r.headers.get("expires") || ""), minimo = Date.now() + 30 * 60000;
  const expira = new Date(isNaN(+exp) || +exp < minimo ? minimo : +exp).toISOString();
  if (r.status === 304) { await admin.from("corrida_clima_lugar").update({ expira, erro: null }).eq("lugar", lugar); return true; }
  if (!r.ok) { await r.body?.cancel(); await admin.from("corrida_clima_lugar").upsert({ lugar, expira, erro: `HTTP ${r.status}` }); return false; }
  const linhas = lerPrevisao(await r.json()).map((x: any) => ({ lugar, ...x }));
  if (linhas.length) { const { error } = await admin.from("corrida_clima").upsert(linhas, { onConflict: "lugar,hora" }); if (error) throw error; }
  await admin.from("corrida_clima_lugar").upsert({ lugar, expira, modificado: r.headers.get("last-modified"), erro: linhas.length ? null : "previsão vazia" });
  await admin.from("corrida_clima").delete().lt("hora", new Date(Date.now() - 30 * 864e5).toISOString());
  return linhas.length > 0;
}

// média das horas em que a corrida aconteceu
async function climaNaCorrida(perfil: any, inicio: string, dur: number) {
  const lugar = LUGAR(perfil);
  if (!lugar) return null;
  const ini = new Date(inicio), de = new Date(Math.floor(+ini / 36e5) * 36e5), ate = new Date(+ini + (dur || 0) * 1000);
  const { data } = await admin.from("corrida_clima").select("temp, ur").eq("lugar", lugar).gte("hora", de.toISOString()).lte("hora", ate.toISOString());
  if (!data?.length) return null;
  const m = (k: "temp" | "ur") => Math.round((data.reduce((s: number, x: any) => s + Number(x[k]), 0) / data.length) * 10) / 10;
  return { temp: m("temp"), ur: m("ur") };
}

const diaHoraBR = (d: Date) => { const [data, h] = d.toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).split(" "); return { data, hora: Number(h.slice(0, 2)) }; };
// Hoje e amanhã: a previsão mais longe que isso erra demais. Teste e prova não mudam de alvo.
async function ajustarCalor(userId: string, perfil: any) {
  const lugar = LUGAR(perfil), agora = diaHoraBR(new Date()), hoje = agora.data, amanha = somarDias(hoje, 1);
  const ligado = perfil.clima_auto !== false && !!lugar && await atualizarClima(lugar);
  const { data: ts } = await admin.from("corrida_treinos").select("*").eq("user_id", userId).in("status", ["planejado", "enviado"]).gte("data", hoje).lte("data", somarDias(hoje, 8));
  const alvo = (t: any) => ligado && t.data <= amanha && t.tipo !== "prova";
  if (!(ts || []).some((t: any) => t.calor || alvo(t))) return 0;
  const [{ data: cl }, { data: ats }] = await Promise.all([
    admin.from("corrida_clima").select("hora, temp, ur").eq("lugar", lugar || "").gte("hora", `${hoje}T03:00:00Z`),
    admin.from("corrida_atividades").select("inicio, treino_id, corrida_feedbacks(detalhes)").eq("user_id", userId).gte("data", somarDias(hoje, -60)),
  ]);
  const idsT = [...new Set((ats || []).map((a: any) => a.treino_id).filter(Boolean))];
  const { data: tipos } = idsT.length ? await admin.from("corrida_treinos").select("id, tipo").in("id", idsT) : { data: [] };
  const corridas = (ats || []).map((a: any) => { const f = Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks; return { inicio: a.inicio, tipo: (tipos || []).find((t: any) => t.id === a.treino_id)?.tipo || f?.detalhes?.tipo_inferido }; });
  const clima = (cl || []).map((c: any) => ({ ...diaHoraBR(new Date(c.hora)), temp: Number(c.temp), ur: Number(c.ur) }));
  const reenviar: string[] = [];
  let n = 0;
  for (const t of ts || []) {
    const hora = t.hora ?? horaDeCostume(t.tipo, corridas);
    let novo: any = alvo(t) ? planoDoCalor({ estrutura: t.estrutura, hora, clima: clima.filter((c: any) => c.data === t.data), horaAgora: t.data === hoje ? agora.hora : null }) : null;
    if (alvo(t) && !novo && t.calor) continue; // sem previsão para a hora: mantém o que já foi mandado
    const mudou = mudouCalor(t.calor, novo);
    if (novo && t.calor && !mudou) novo = { ...novo, pct: t.calor.pct, seg: t.calor.seg };
    if (JSON.stringify(novo) === JSON.stringify(t.calor && Object.fromEntries(Object.keys(novo || t.calor).map((k) => [k, t.calor[k]])))) continue;
    await admin.from("corrida_treinos").update({ calor: novo }).eq("id", t.id);
    if (mudou) { n++; if (t.intervals_event_id) reenviar.push(t.id); }
  }
  if (reenviar.length) await enviarTreinos(userId, reenviar);
  return n;
}

// tela: situação da previsão; com id e hora, grava a hora em que o corredor vai sair e refaz a conta
async function acaoCalor(userId: string, body: any) {
  const { perfil } = await contexto(userId);
  if (body.id) {
    const h = body.hora === null || body.hora === "" ? null : Number(body.hora);
    if (h !== null && !(Number.isInteger(h) && h >= 0 && h <= 23)) throw new Error("Hora inválida.");
    const { error } = await admin.from("corrida_treinos").update({ hora: h }).eq("id", body.id).eq("user_id", userId);
    if (error) throw error;
  }
  const mudou = perfil ? await ajustarCalor(userId, perfil) : 0;
  const lugar = LUGAR(perfil);
  const [{ data: sis }, { data: l }] = await Promise.all([
    admin.from("corrida_sistema").select("clima_aceito_em").eq("id", 1).single(),
    admin.from("corrida_clima_lugar").select("expira, erro").eq("lugar", lugar || "").maybeSingle(),
  ]);
  return { ok: true, aceito: !!sis?.clima_aceito_em, lugar, erro: l?.erro || null, previsao: !!l && !l.erro, mudou };
}

// ---------------- notificações (Web Push) ----------------
async function enviarPush(userId: string, payload: Record<string, unknown>, assinaturas?: any[]) {
  const { data: sis } = await admin.from("corrida_sistema").select("vapid_publico, vapid_privado").eq("id", 1).single();
  if (!sis?.vapid_privado) throw new Error("Chaves de notificação não configuradas.");
  webpush.setVapidDetails("https://firemanbr.github.io/pace-treinos/", sis.vapid_publico, sis.vapid_privado);
  const subs = assinaturas || (await admin.from("corrida_push").select("*").eq("user_id", userId)).data || [];
  let ok = 0;
  const falhas: string[] = [];
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 86400, urgency: "high" });
      ok++;
    } catch (e) {
      const st = (e as any).statusCode;
      falhas.push(`${st || "erro"}: ${String((e as any).body || (e as Error).message).slice(0, 120)}`);
      if ((st === 404 || st === 410) && s.id) await admin.from("corrida_push").delete().eq("id", s.id);
    }
  }
  return { ok, falhas };
}

// análise completa das corridas novas + notificação (só das feitas nos últimos 2 dias)
async function analisarENotificar(userId: string, perfil: any, ids: string[]) {
  const hoje = hojeBR();
  const desde = somarDias(hoje, -120);
  const [{ data: ats }, { data: treinos }, { data: cargas }, { data: bem }] = await Promise.all([
    admin.from("corrida_atividades").select("*, corrida_feedbacks(*)").eq("user_id", userId).gte("data", desde).order("data", { ascending: false }).order("inicio", { ascending: false }),
    admin.from("corrida_treinos").select("*").eq("user_id", userId).gte("data", desde),
    admin.from("corrida_carga").select("*").eq("user_id", userId).gte("data", somarDias(hoje, -10)).order("data", { ascending: false }).limit(1),
    admin.from("corrida_bemestar").select("data, fc_repouso").eq("user_id", userId).gte("data", desde),
  ]);
  const tipoDe = (x: any) => (treinos || []).find((t: any) => t.id === x.treino_id)?.tipo || x.fb?.detalhes?.tipo_inferido || "livre";
  const lista = (ats || []).map((a: any) => ({ ...a, fb: Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks }))
    .map((a: any) => ({ ...a, tipo: tipoDe(a) }));
  const proximos = (treinos || []).slice().sort((p: any, q: any) => p.data.localeCompare(q.data));
  const situacao = situacaoCarga(cargas?.[0] || cargaEstimada(lista, hoje));
  let notificados = 0;
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    if (!ids.includes(a.id) || !a.fb) continue;
    const an = analisarAmplo({
      atividade: a, fb: a.fb, perfil, treino: (treinos || []).find((t: any) => t.id === a.treino_id) || null,
      anteriores: lista.slice(i + 1), proximos, situacao, bemestar: bem || [],
    });
    await admin.from("corrida_feedbacks").update({ detalhes: { ...(a.fb.detalhes || {}), analise: an } }).eq("id", a.fb.id);
    if (a.data >= somarDias(hoje, -2) && !a.fb.notificado_em) {
      const tx = textoNotificacao(an, a.fb.detalhes?.conferencia);
      const r = await enviarPush(userId, { titulo: tx.titulo, corpo: tx.corpo, url: `./#atividade=${a.id}`, tag: `corrida-${a.id}` });
      if (r.ok) { notificados++; await admin.from("corrida_feedbacks").update({ notificado_em: new Date().toISOString() }).eq("id", a.fb.id); }
    }
  }
  return notificados;
}

// Revisão do Claude: a tarefa grava o texto em corrida_revisoes (função pace_registrar_revisao, que chama este envio na hora).
// A rotina de 10 minutos repete a busca, para o aviso sair mesmo se a chamada direta falhar. Marca antes de enviar, para as
// duas não mandarem o mesmo aviso, e desmarca se nenhum aparelho recebeu.
async function notificarRevisoes() {
  const { data: revs, error } = await admin.from("corrida_revisoes").select("*").is("notificado_em", null).gte("created_at", new Date(Date.now() - 2 * 864e5).toISOString());
  if (error) throw error;
  let enviadas = 0;
  for (const rev of revs || []) {
    const { data: minha } = await admin.from("corrida_revisoes").update({ notificado_em: new Date().toISOString() }).eq("atividade_id", rev.atividade_id).is("notificado_em", null).select("atividade_id");
    if (!minha?.length) continue;
    let ok = 0;
    try { ok = (await enviarPush(rev.user_id, { ...textoRevisao(rev), url: `./#atividade=${rev.atividade_id}`, tag: `revisao-${rev.atividade_id}` })).ok; } catch (e) { console.error("revisao", e); }
    if (ok) enviadas++;
    else await admin.from("corrida_revisoes").update({ notificado_em: null }).eq("atividade_id", rev.atividade_id);
  }
  return enviadas;
}

async function pushTeste(userId: string) {
  const { data: ult } = await admin.from("corrida_atividades").select("id, data, nome, corrida_feedbacks(nota, resumo)")
    .eq("user_id", userId).order("data", { ascending: false }).order("inicio", { ascending: false }).limit(1).maybeSingle();
  const fb: any = ult ? (Array.isArray(ult.corrida_feedbacks) ? ult.corrida_feedbacks[0] : ult.corrida_feedbacks) : null;
  const r = await enviarPush(userId, {
    titulo: "🔔 Teste do Pace",
    corpo: fb ? `Assim chega o aviso de cada corrida. Última: ${fb.resumo || ult?.nome} (nota ${fb.nota ?? "—"}). Toque para abrir a análise.` : "Notificações funcionando.",
    url: ult ? `./#atividade=${ult.id}` : "./", tag: "teste",
  });
  return { ok: true, enviados: r.ok, falhas: r.falhas };
}

// ---------------- envio de arquivos do Garmin (.fit/.zip) para o Intervals.icu ----------------
async function enviarArquivos(userId: string, arquivos: File[]) {
  const { chave, atleta } = await contexto(userId);
  if (!chave || !atleta) throw new Error("Conecte o Intervals.icu no Perfil antes de enviar corridas.");
  if (!arquivos.length) throw new Error("Nenhum arquivo recebido.");
  let criadas = 0, repetidas = 0;
  const erros: string[] = [];
  for (const f of arquivos) {
    const fd = new FormData();
    fd.append("file", f, f.name);
    const r = await fetch(`${API}/athlete/${atleta}/activities`, {
      method: "POST", headers: { Authorization: "Basic " + btoa("API_KEY:" + chave) }, body: fd,
    });
    const txt = await r.text();
    if (r.status === 201) criadas++;
    else if (r.ok) repetidas++;
    else erros.push(`${f.name}: ${r.status === 401 || r.status === 403 ? "chave recusada" : txt.slice(0, 120) || r.status}`);
  }
  const sync = await sincronizar(userId, 45);
  return { ok: true, criadas, repetidas, erros, novas: sync.novas };
}

// ---------------- acesso de alunos (Hotmart ou direto com o treinador) ----------------
const normEmail = (e: unknown) => String(e || "").trim().toLowerCase();
const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

async function sistema() {
  const { data } = await admin.from("corrida_sistema").select("admin_emails, hotmart_hottok").eq("id", 1).single();
  return { admins: ((data?.admin_emails as string[]) || []).map(normEmail), hottok: (data?.hotmart_hottok as string) || null };
}

async function situacaoAcesso(email: string) {
  const sis = await sistema();
  const e = normEmail(email);
  if (sis.admins.includes(e)) return { ativo: true, admin: true };
  const { data } = await admin.from("corrida_alunos").select("status").eq("email", e).maybeSingle();
  return { ativo: data?.status === "ativo", admin: false };
}

async function criarConta(emailBruto: unknown, senha: unknown, nome: unknown) {
  const email = normEmail(emailBruto);
  if (!EMAIL_OK.test(email)) throw new Error("E-mail inválido.");
  if (String(senha || "").length < 8) throw new Error("A senha precisa ter pelo menos 8 caracteres.");
  const { data: al } = await admin.from("corrida_alunos").select("status").eq("email", email).maybeSingle();
  if (!al) throw new Error("Este e-mail ainda não tem acesso ao Pace. Use o mesmo e-mail da compra na Hotmart ou fale com o seu treinador.");
  if (al.status !== "ativo") throw new Error("O acesso deste e-mail está pausado. Fale com o seu treinador.");
  const n = String(nome || "").trim().slice(0, 80);
  const { error } = await admin.auth.admin.createUser({ email, password: String(senha), email_confirm: true, user_metadata: n ? { nome: n } : {} });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) throw new Error("Este e-mail já tem conta. Use Entrar com a sua senha.");
    throw new Error(error.message);
  }
  if (n) await admin.from("corrida_alunos").update({ nome: n }).eq("email", email).is("nome", null);
  return { ok: true };
}

// Webhook da Hotmart (versão 2.0): compra aprovada libera; cancelamento, reembolso e chargeback pausam.
const HOTMART_LIBERA = ["PURCHASE_APPROVED", "PURCHASE_COMPLETE"];
const HOTMART_PAUSA = ["PURCHASE_CANCELED", "PURCHASE_REFUNDED", "PURCHASE_CHARGEBACK", "PURCHASE_PROTEST", "PURCHASE_EXPIRED", "SUBSCRIPTION_CANCELLATION"];
async function webhookHotmart(req: Request) {
  const sis = await sistema();
  if (!sis.hottok || req.headers.get("x-hotmart-hottok") !== sis.hottok) return resposta({ erro: "não autorizado" }, 401);
  const corpo = await req.json().catch(() => ({}));
  const ev = String(corpo.event || "");
  const d = corpo.data || {};
  const email = normEmail(d.buyer?.email || d.subscriber?.email);
  if (!EMAIL_OK.test(email)) return resposta({ ok: true, ignorado: "sem e-mail" });
  const agora = new Date().toISOString();
  if (HOTMART_LIBERA.includes(ev)) {
    const reg: Record<string, unknown> = { email, origem: "hotmart", status: "ativo", hotmart_transacao: d.purchase?.transaction ?? null, atualizado_em: agora };
    const nome = d.buyer?.name || d.subscriber?.name;
    if (nome) reg.nome = String(nome).slice(0, 80);
    await admin.from("corrida_alunos").upsert(reg, { onConflict: "email" });
  } else if (HOTMART_PAUSA.includes(ev)) {
    await admin.from("corrida_alunos").update({ status: "pausado", atualizado_em: agora }).eq("email", email);
  }
  return resposta({ ok: true, evento: ev });
}

async function alunosListar() {
  const [{ data: alunos }, sis, { data: lista }] = await Promise.all([
    admin.from("corrida_alunos").select("*").order("criado_em", { ascending: false }),
    sistema(),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
  ]);
  const comConta = new Set((lista?.users || []).map((u) => normEmail(u.email)));
  return {
    alunos: (alunos || []).map((a) => ({ ...a, tem_conta: comConta.has(a.email) })),
    hotmart_configurado: !!sis.hottok,
    webhook_url: `${SUPABASE_URL}/functions/v1/corrida-api`,
  };
}

async function alunoSalvar(emailBruto: unknown, nome: unknown, status: unknown) {
  const email = normEmail(emailBruto);
  if (!EMAIL_OK.test(email)) throw new Error("E-mail inválido.");
  const st = status === "pausado" ? "pausado" : "ativo";
  const { data: atual } = await admin.from("corrida_alunos").select("email").eq("email", email).maybeSingle();
  const reg: Record<string, unknown> = { email, status: st, atualizado_em: new Date().toISOString() };
  const n = String(nome || "").trim();
  if (n) reg.nome = n.slice(0, 80);
  if (!atual) reg.origem = "direto";
  const { error } = await admin.from("corrida_alunos").upsert(reg, { onConflict: "email" });
  if (error) throw new Error(error.message);
  return alunosListar();
}

// senha provisória: o treinador gera e manda ao aluno (sem depender de e-mail); o aluno troca no Perfil
async function alunoSenhaProvisoria(emailBruto: unknown) {
  const email = normEmail(emailBruto);
  const { data: lista } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const user = (lista?.users || []).find((u) => normEmail(u.email) === email);
  if (!user) throw new Error("Este aluno ainda não criou a conta.");
  if ((await sistema()).admins.includes(email)) throw new Error("Não dá para trocar a senha do treinador por aqui.");
  const ALFA = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const senha = Array.from(bytes, (b) => ALFA[b % ALFA.length]).join("");
  const { error } = await admin.auth.admin.updateUserById(user.id, { password: senha });
  if (error) throw new Error(error.message);
  return { ok: true, email, senha };
}

async function hotmartSalvar(hottok: unknown) {
  const t = String(hottok || "").trim();
  if (t.length < 10) throw new Error("Cole o Hottok completo (fica em Hotmart → Ferramentas → Webhook).");
  await admin.from("corrida_sistema").update({ hotmart_hottok: t }).eq("id", 1);
  return alunosListar();
}

// ---------------- cópia de segurança ----------------
// Uma por semana, no balde privado "corrida-copias" (sem regra de acesso: só o servidor lê). Fica 28 dias. Não entram as chaves
// (corrida_segredos, corrida_sistema), os endereços de notificação nem as imagens dos prints. Depois de gravar, lê o arquivo de
// volta e confere as linhas, porque cópia que não abre não serve.
const COPIA_TABELAS = ["corrida_perfil", "corrida_treinos", "corrida_atividades", "corrida_feedbacks", "corrida_carga", "corrida_status", "corrida_zonas", "corrida_checkin", "corrida_bemestar", "corrida_forca", "corrida_refeicoes", "corrida_alunos"];
const BALDE = "corrida-copias";
async function fazerCopia() {
  const dados: Record<string, any[]> = {}, linhas: Record<string, number> = {};
  for (const t of COPIA_TABELAS) {
    dados[t] = [];
    const chave = t === "corrida_alunos" ? "email" : t === "corrida_bemestar" ? "data" : t === "corrida_perfil" ? "user_id" : "id";
    for (let i = 0; ; i += 500) {
      let q = admin.from(t).select("*").order(chave);
      if (t === "corrida_bemestar") q = q.order("user_id");
      const { data, error } = await q.range(i, i + 499);
      if (error) throw new Error(`${t}: ${error.message}`);
      dados[t].push(...(data || []));
      if ((data || []).length < 500) break;
    }
    linhas[t] = dados[t].length;
  }
  const contas: any[] = [];
  for (const p of dados.corrida_perfil) { const { data: u } = await admin.auth.admin.getUserById(p.user_id); contas.push({ user_id: p.user_id, email: u?.user?.email ?? null }); }
  const em = new Date().toISOString(), nome = `pace-${em.slice(0, 16).replace(":", "h")}.json.gz`;
  const texto = JSON.stringify({ formato: 1, em, linhas, contas, dados });
  const arq = await new Response(new Blob([texto]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
  const { error } = await admin.storage.from(BALDE).upload(nome, arq, { contentType: "application/gzip", upsert: true });
  if (error) throw new Error(`gravar: ${error.message}`);
  const { data: lido, error: e2 } = await admin.storage.from(BALDE).download(nome);
  if (e2 || !lido) throw new Error(`ler de volta: ${e2?.message}`);
  const v = JSON.parse(await new Response(lido.stream().pipeThrough(new DecompressionStream("gzip"))).text());
  for (const t of COPIA_TABELAS) if (v.dados[t]?.length !== linhas[t]) throw new Error(`conferência: ${t}`);
  const { error: e3 } = await admin.from("corrida_sistema").update({ copia_em: em, copia_info: { nome, linhas, bytes: arq.size } }).eq("id", 1);
  if (e3) throw e3;
  // só depois da cópia nova conferida é que as de mais de 28 dias saem
  const { data: lista } = await admin.storage.from(BALDE).list("", { limit: 100 });
  const velhas = (lista || []).filter((f: any) => f.name.startsWith("pace-") && f.name.slice(5, 15) < somarDias(em.slice(0, 10), -28)).map((f: any) => f.name);
  if (velhas.length) await admin.storage.from(BALDE).remove(velhas);
  return { em, linhas, bytes: arq.size };
}
async function copiaSemanal() {
  const { data: s } = await admin.from("corrida_sistema").select("copia_em, copia_info, copia_tentativa").eq("id", 1).single();
  const dias = (x: any) => (x ? (Date.now() - +new Date(x)) / 864e5 : 999);
  if (dias(s?.copia_em) < 7 || dias(s?.copia_tentativa) < 0.25) return null; // se falhar, tenta de novo em 6 horas
  await admin.from("corrida_sistema").update({ copia_tentativa: new Date().toISOString() }).eq("id", 1);
  try { return await fazerCopia(); } catch (e) {
    await admin.from("corrida_sistema").update({ copia_info: { ...(s?.copia_info || {}), erro: String((e as Error).message).slice(0, 200) } }).eq("id", 1);
    return { erro: (e as Error).message };
  }
}
async function acaoCopia(acao: string) {
  if (acao === "copia_agora") await fazerCopia();
  const { data: s } = await admin.from("corrida_sistema").select("copia_em, copia_info").eq("id", 1).single();
  if (acao === "copia_baixar") {
    if (!s?.copia_info?.nome) throw new Error("Ainda não há cópia para baixar.");
    const { data, error } = await admin.storage.from(BALDE).createSignedUrl(s.copia_info.nome, 60, { download: s.copia_info.nome });
    if (error) throw error;
    return { ok: true, url: data.signedUrl };
  }
  return { ok: true, em: s?.copia_em ?? null, info: s?.copia_info ?? null };
}

async function rotinaCron() {
  const { data } = await admin.from("corrida_segredos").select("user_id");
  const saida: Record<string, unknown> = {};
  for (const r of data || []) {
    try {
      const { data: u } = await admin.auth.admin.getUserById(r.user_id);
      if (!(await situacaoAcesso(u?.user?.email || "")).ativo) { saida[r.user_id] = { pulado: "acesso pausado" }; continue; }
      saida[r.user_id] = await sincronizar(r.user_id, 7);
    } catch (e) { saida[r.user_id] = { erro: (e as Error).message }; }
  }
  return saida;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const cronHdr = req.headers.get("x-cron-secret");
    if (cronHdr) {
      const { data: sis } = await admin.from("corrida_sistema").select("cron_secret").eq("id", 1).single();
      if (cronHdr !== (CRON_SECRET || sis?.cron_secret)) return resposta({ erro: "não autorizado" }, 401);
      const corpo = await req.json().catch(() => ({}));
      if (corpo.teste_push) return resposta(await enviarPush("", { titulo: "teste", corpo: "teste" }, [corpo.teste_push]));
      if (corpo.revisoes) return resposta({ revisoes: await notificarRevisoes() });
      const r: any = await rotinaCron();
      try { const n = await notificarRevisoes(); if (n) r.revisoes = n; } catch (e) { console.error("revisoes", e); }
      const copia = await copiaSemanal().catch((e) => ({ erro: String(e.message) }));
      return resposta(copia ? { ...r, copia } : r);
    }

    if (req.headers.get("x-hotmart-hottok") !== null) return await webhookHotmart(req);

    const multipart = (req.headers.get("content-type") || "").includes("multipart/form-data");
    const body = multipart ? {} : await req.json().catch(() => ({}));
    // cadastro do aluno: único pedido sem login (só cria conta para e-mail liberado)
    if (body.action === "criar_conta") return resposta(await criarConta(body.email, body.senha, body.nome));

    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return resposta({ erro: "Sessão expirada. Entre novamente." }, 401);
    const uid = u.user.id;
    const acesso = await situacaoAcesso(u.user.email || "");
    if (body.action === "acesso") return resposta(acesso);
    if (!acesso.ativo) return resposta({ erro: "Seu acesso ao Pace está pausado. Fale com o seu treinador." }, 403);
    if (multipart) {
      const fd = await req.formData();
      const arquivos = fd.getAll("file").filter((x): x is File => x instanceof File);
      return resposta(await enviarArquivos(uid, arquivos));
    }
    if (["copia_situacao", "copia_agora", "copia_baixar"].includes(body.action)) {
      if (!acesso.admin) return resposta({ erro: "Só o treinador pode fazer isso." }, 403);
      return resposta(await acaoCopia(body.action));
    }
    if (body.action === "clima_aceitar") {
      if (!acesso.admin) return resposta({ erro: "Só o treinador pode fazer isso." }, 403);
      const { error } = await admin.from("corrida_sistema").update({ clima_aceito_em: new Date().toISOString() }).eq("id", 1);
      if (error) throw error;
      return resposta(await acaoCalor(uid, {}));
    }
    if (String(body.action || "").startsWith("aluno") || body.action === "hotmart_salvar") {
      if (!acesso.admin) return resposta({ erro: "Só o treinador pode fazer isso." }, 403);
      if (body.action === "aluno_senha") return resposta(await alunoSenhaProvisoria(body.email));
      if (body.action === "alunos_listar") return resposta(await alunosListar());
      if (body.action === "aluno_salvar") return resposta(await alunoSalvar(body.email, body.nome, body.status));
      if (body.action === "hotmart_salvar") return resposta(await hotmartSalvar(body.hottok));
    }

    switch (body.action) {
      case "salvar_intervals": return resposta(await salvarIntervals(uid, body.athlete_id, body.api_key));
      case "desconectar": return resposta(await desconectar(uid));
      case "enviar": return resposta(await enviarTreinos(uid, body.ids || []));
      case "excluir": return resposta(await excluirTreinos(uid, body.ids || []));
      case "sincronizar": return resposta(await sincronizar(uid, Number(body.dias) || 21));
      case "calor": return resposta(await acaoCalor(uid, body));
      case "push_teste": return resposta(await pushTeste(uid));
      default: return resposta({ erro: "Ação desconhecida." }, 400);
    }
  } catch (e) {
    return resposta({ erro: (e as Error).message || String(e) }, 400);
  }
});
