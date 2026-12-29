import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY, VAPID_PUBLICO } from './config.js';
import { zonasDePace, fmtPace, fmtTempo, lerTempo, calcularVdot, preverTempo } from './vdot.js';
import { gerarBloco } from './plano.js';
import { adaptarSemana, situacaoCarga, sinaisRecuperacao, zonasComLimiar, treinoDaProva, longosRecentes, cargaEstimada } from './adaptar.js';
import { PROVAS, provaDoPerfil, faseDaProva, ritmoDeProva, prazoDoLongo } from './prova.js';
import { proximoBloco, testeDoBloco } from './blocos.js';
import { resumoPasso } from './estrutura.js';
import { analisarAmplo } from './analise.js';
import { analiseHtml as desenharAnalise } from './analise-tela.js';
import { conferir } from './conferencia.js';
import { OBSERVACAO } from './esforco.js';
import { relatorioMes, mesesComRelatorio } from './mes.js';
import { aplicarCalor, segundosCalor, explicarClima } from './calor.js';
import { sessoesForca, doseTxt, contagem, faseDe, FASES, EXERCICIOS, SENSACOES } from './forca.js';
import { estimarLimiar, camposLimiarAuto } from './limiar.js';
import { criarPrato } from './prato-tela.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet');
const $toast = document.getElementById('toast');

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('sw', e));

const S = { sessao: null, acesso: null, aba: 'hoje', perfil: null, treinos: [], atividades: [], carga: null, status: null, zonas: [], bemestar: [], checkin: null, forca: [], adaptado: false, ocupado: false };

const TIPOS = {
  leve: { nome: 'Leve', ic: '🟢' }, tiros: { nome: 'Tiros', ic: '⚡' }, limiar: { nome: 'Limiar', ic: '🔥' },
  longo: { nome: 'Longo', ic: '🛣️' }, prova: { nome: 'Prova/teste', ic: '🏁' }, livre: { nome: 'Livre', ic: '🏃' },
};
const STATUS = { planejado: 'Planejado', enviado: 'No Garmin ✓', realizado: 'Feito ✓', perdido: 'Não realizado' };
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_LONGOS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const dt = (iso) => new Date(iso + 'T12:00:00');
const somarDias = (iso, n) => { const d = dt(iso); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const segundaDe = (iso) => { const d = dt(iso); return somarDias(iso, -((d.getDay() + 6) % 7)); };
const proxSegunda = () => { const h = hoje(); const dow = dt(h).getDay(); return dow === 1 ? h : somarDias(h, ((8 - dow) % 7) || 7); };
const dataCurta = (iso) => { const d = dt(iso); return `${DIAS[d.getDay()]}, ${d.getDate()} ${MESES[d.getMonth()]}`; };
const km = (m) => (m / 1000).toFixed(m % 1000 ? 1 : 0).replace('.', ',');
const br1 = (x) => Number(x).toFixed(1).replace('.', ',');
const corNota = (n) => (n == null ? 'var(--tx3)' : n >= 85 ? 'var(--ok)' : n >= 65 ? 'var(--alerta)' : 'var(--erro)');

function toast(msg, erro = false) {
  $toast.textContent = msg; $toast.className = 'toast' + (erro ? ' erro' : ''); $toast.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => ($toast.hidden = true), erro ? 6000 : 3000);
}

async function api(action, dados = {}) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/corrida-api`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${session?.access_token}` },
    body: JSON.stringify({ action, ...dados }),
  });
  const j = await r.json().catch(() => ({ erro: `Erro ${r.status}` }));
  if (!r.ok || j.erro) throw new Error(j.erro || `Erro ${r.status}`);
  return j;
}

async function enviarArquivosIcu(arquivos) {
  const { data: { session } } = await sb.auth.getSession();
  const fd = new FormData();
  for (const f of arquivos) fd.append('file', f, f.name);
  const r = await fetch(`${SUPABASE_URL}/functions/v1/corrida-api`, {
    method: 'POST', headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${session?.access_token}` }, body: fd,
  });
  const j = await r.json().catch(() => ({ erro: `Erro ${r.status}` }));
  if (!r.ok || j.erro) throw new Error(j.erro || `Erro ${r.status}`);
  return j;
}

async function comCarga(btn, fn) {
  if (S.ocupado) return;
  S.ocupado = true;
  const txt = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span>'; }
  try { await fn(); } catch (e) { toast(e.message || String(e), true); }
  finally { S.ocupado = false; if (btn && document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = txt; } }
}

// ---------- dados ----------
async function carregar() {
  const uid = S.sessao.user.id;
  let { data: perfil } = await sb.from('corrida_perfil').select('*').eq('user_id', uid).maybeSingle();
  if (!perfil) {
    const { data } = await sb.from('corrida_perfil').insert({ user_id: uid }).select().single();
    perfil = data;
  }
  S.perfil = perfil;
  const desde = somarDias(hoje(), -120);
  const [{ data: treinos }, { data: atividades }, { data: cargas }, { data: stats }, { data: zonas }] = await Promise.all([
    sb.from('corrida_treinos').select('*').gte('data', desde).order('data'),
    sb.from('corrida_atividades').select('*, corrida_feedbacks(*)').gte('data', desde).order('data', { ascending: false }).order('inicio', { ascending: false }),
    sb.from('corrida_carga').select('*').order('data', { ascending: false }).order('created_at', { ascending: false }).limit(1),
    sb.from('corrida_status').select('*').order('data', { ascending: false }).order('created_at', { ascending: false }).limit(1),
    sb.from('corrida_zonas').select('*').gte('data', desde).order('data', { ascending: false }),
  ]);
  const [{ data: bem }, { data: cks }] = await Promise.all([
    sb.from('corrida_bemestar').select('*').gte('data', somarDias(hoje(), -35)).order('data'),
    sb.from('corrida_checkin').select('*').order('data', { ascending: false }).limit(1),
  ]);
  S.forca = [];
  if (perfil.forca?.ativo) { const { data: fs } = await sb.from('corrida_forca').select('*').order('data'); S.forca = fs || []; }
  S.refeicoes = []; S.pratoErro = false;
  if (S.acesso?.admin) { try { await prato.carregar(); } catch (e) { S.pratoErro = true; console.warn('prato', e); } }
  S.bemestar = bem || [];
  S.checkin = cks?.[0] || null;
  S.carga = cargas?.[0] || null;
  S.status = stats?.[0] || null;
  S.zonas = zonas || [];
  S.treinos = treinos || [];
  S.atividades = (atividades || []).map((a) => ({ ...a, fb: Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks }));
  try { await limiarAuto(); } catch (e) { console.warn('limiar automático', e); }
}

const conectado = () => !!S.perfil?.intervals_athlete_id;
const fcZ2 = () => S.perfil?.fc_z2_max || 142;
// dados do Garmin valem por 10 dias
const cargaPrint = () => (S.carga && S.carga.data >= somarDias(hoje(), -10) ? S.carga : null);
// sem print recente do Foco de carga, o plano usa a estimativa pelas zonas de FC das corridas
const cargaRecente = () => cargaPrint() || cargaEstimada(S.atividades, hoje());
const statusRecente = () => (S.status && S.status.data >= somarDias(hoje(), -10) ? S.status : null);
const SIT = { deficit: { txt: 'abaixo do ideal', cor: 'var(--alerta)' }, ok: { txt: 'no ideal', cor: 'var(--ok)' }, excesso: { txt: 'acima do ideal', cor: 'var(--info)' } };

// Refaz os treinos do bloco (próximas 4 semanas) com os dados mais recentes e reenvia ao Garmin o que mudou
// Limiar automático: estima pelos resultados e grava se mudou (desligado quando o limiar vem do Garmin com cinta)
async function limiarAuto() {
  if (!S.perfil || S.perfil.limiar_auto === false) return false;
  const est = estimarLimiar({ atividades: S.atividades || [], perfil: S.perfil, hoje: hoje() });
  const c = camposLimiarAuto(S.perfil, est, hoje());
  if (!c) return false;
  const { data, error } = await sb.from('corrida_perfil').update(c).eq('user_id', S.sessao.user.id).select().single();
  if (!error && data) S.perfil = data;
  return !error;
}

async function adaptarProximos() {
  const mud = adaptarSemana({ treinos: S.treinos, atividades: S.atividades, perfil: S.perfil, carga: cargaRecente(), status: statusRecente(), hoje: hoje(), checkin: S.checkin, bemestar: S.bemestar });
  if (!mud.length) return [];
  for (const m of mud) {
    const { error } = await sb.from('corrida_treinos').update({
      titulo: m.titulo, porque: m.porque, estrutura: m.estrutura, distancia_m: m.distancia_m,
      referencia: m.referencia, ajuste: m.ajuste, ...(m.soTexto ? {} : { adaptado_em: new Date().toISOString() }), ...(m.tipo ? { tipo: m.tipo } : {}),
    }).eq('id', m.id);
    if (error) throw error;
  }
  if (conectado()) {
    // só o texto mudou: atualiza no relógio apenas o treino de hoje ou de amanhã
    const ids = mud.filter((m) => !m.soTexto || S.treinos.find((x) => x.id === m.id)?.data <= somarDias(hoje(), 1)).map((m) => m.id).filter((id) => { const t = S.treinos.find((x) => x.id === id); return t?.intervals_event_id || t?.data <= somarDias(hoje(), 7); });
    if (ids.length) await api('enviar', { ids });
  }
  await carregar();
  return mud.filter((m) => !m.soTexto);
}

async function guardarPrint(arquivo, tipo) {
  const ext = (arquivo.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const caminho = `${S.sessao.user.id}/${tipo}-${hoje()}-${Date.now()}.${ext}`;
  const { error } = await sb.storage.from('corrida-prints').upload(caminho, arquivo, { contentType: arquivo.type || 'image/jpeg' });
  return error ? null : caminho; // se falhar, salva os números mesmo assim
}

function barraFoco(rot, v, mn, mx, cor, escala, sit) {
  const pct = (x) => Math.min(100, Math.round((Number(x || 0) / escala) * 100));
  const faixa = mn != null && mx != null ? `<em style="left:${pct(mn)}%;width:${Math.max(1, pct(mx) - pct(mn))}%"></em>` : '';
  const txt = { deficit: '▼ abaixo do ideal', ok: '✓ no ideal', excesso: '▲ acima do ideal' }[sit];
  const ideal = mn != null && mx != null ? ` (${mn}–${mx})` : '';
  return `<div class="carga-linha"><span>${rot}</span><div class="carga-barra">${faixa}<i style="width:${pct(v)}%;background:${cor}"></i></div><b class="num">${v ?? '—'}</b>
    ${txt ? `<small class="carga-sit sit-${sit}"><i style="background:${cor}"></i>${txt}${ideal}</small>` : ''}</div>`;
}

function cardGarmin() {
  const c = S.carga, st = S.status;
  const sc = situacaoCarga(cargaPrint());
  const escala = c ? Math.max(c.anaerobico || 0, c.aerobico_alto || 0, c.aerobico_baixo || 0, c.an_max || 0, c.aa_max || 0, c.ab_max || 0) * 1.05 || 1 : 1;
  const campo = (tipo, rot, sub) => `<label class="upload"><input type="file" accept="image/*" data-print="${tipo}"><b>📷 ${rot}</b><span>${sub}</span></label>`;
  return `<div class="card"><h2>Dados do Garmin</h2>
    ${!cargaPrint() && cargaRecente()?.estimada ? (() => { const e = cargaRecente(), nm = { deficit: 'abaixo do ideal', ok: 'no ideal', excesso: 'acima do ideal' };
      return `<div class="ajuste" style="margin-bottom:12px">📊 <b>Sem print nos últimos 10 dias: o plano está usando uma estimativa automática.</b><br>${esc(e.status_texto)}. Aeróbico baixo ${nm[e.situacao.baixo]}; aeróbico alto ${nm[e.situacao.alto]}. O print continua opcional e deixa o ajuste mais fino.</div>`; })() : ''}
    ${c ? `<div class="muted pequeno">Foco de carga ${c.periodo ? `· ${esc(c.periodo)}` : `· ${dataCurta(c.data)}`}${!cargaPrint() ? ' · <b>desatualizado</b>' : ''}</div>
      ${c.status_texto ? `<div style="font-weight:800;margin:6px 0 2px">${esc(c.status_texto)}</div>` : ''}
      <div class="carga" style="margin-top:10px">
        ${barraFoco('Anaeróbico', c.anaerobico, c.an_min, c.an_max, 'var(--prova)', escala, sc.anaer)}
        ${barraFoco('Aeróbico alto', c.aerobico_alto, c.aa_min, c.aa_max, 'var(--limiar)', escala, sc.alto)}
        ${barraFoco('Aeróbico baixo', c.aerobico_baixo, c.ab_min, c.ab_max, 'var(--longo)', escala, sc.baixo)}
      </div>
      <p class="ref" style="margin:8px 0 0">Caixa tracejada = faixa ideal do Garmin para você.</p>`
    : '<p class="muted pequeno" style="margin:0">Suba os prints do Garmin Connect no fim de semana. Os treinos da semana seguinte se ajustam a eles.</p>'}
    ${st ? `<div class="linha entre pequeno" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--linha)"><span>Status: <b>${esc(st.status || '—')}</b>${st.vo2max ? ` · VO₂máx ${st.vo2max}` : ''}${st.carga7d ? ` · carga 7 dias ${st.carga7d}${st.carga7d_class ? ` (${esc(st.carga7d_class)})` : ''}` : ''}</span><span class="muted">${dataCurta(st.data)}</span></div>` : ''}
    <details class="garmin-mais" ${modoLayout() < 3 || S.garminAberto ? 'open' : ''}><summary>Enviar prints e limiar de lactato</summary>
    <p class="muted pequeno" style="margin:12px 0 0">Opcional, uma vez por semana: estes dois prints deixam o ajuste mais fino. Sem eles, o plano usa a estimativa pelas zonas de FC.</p>
    <div class="uploads">
      ${campo('foco', 'Foco de carga', 'Desempenho › Status de treinamento › Carga')}
      ${campo('status', 'Status de treinamento', 'tela com VO₂máx e carga de 7 dias')}
    </div>
    <button class="btn peq" style="margin-top:8px" data-acao="carga">Digitar o foco de carga à mão</button>
    <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--linha)">
      <div class="linha entre"><b>Limiar de lactato</b>${S.perfil.limiar_fc ? `<span class="muted pequeno">${S.perfil.limiar_fonte === 'auto' ? 'automático · ' : S.perfil.limiar_fonte === 'garmin' ? 'Garmin · ' : ''}${dataCurta(S.perfil.limiar_data)}</span>` : ''}</div>
      ${S.perfil.limiar_fc ? `<div class="pequeno" style="margin-top:4px">FC <b>${S.perfil.limiar_fc} bpm</b>${S.perfil.limiar_pace_s ? ` · ritmo <b>${fmtPace(S.perfil.limiar_pace_s)}/km</b>` : ''} · zona 2 até ${fcZ2()} bpm</div>`
        : '<p class="muted pequeno" style="margin:4px 0 0">Não é semanal: suba quando o relógio avisar um limiar novo. O Forerunner só detecta correndo com cinta peitoral.</p>'}
      ${S.perfil.limiar_fonte === 'auto' && S.perfil.limiar_base?.texto ? `<p class="ref" style="margin:6px 0 0">${esc(S.perfil.limiar_base.texto)}</p>` : ''}
      <label class="toggle pequeno" style="margin-top:8px"><span>Ajustar o limiar automaticamente pelos meus treinos (sem cinta peitoral)</span><input type="checkbox" data-limiar-auto ${S.perfil.limiar_auto === false ? '' : 'checked'}></label>
      <div class="uploads" style="margin-top:8px">${campo('limiar', 'Limiar de lactato', 'Desempenho › Limiar de lactato (com cinta)')}</div>
      <button class="btn peq" style="margin-top:8px" data-acao="limiar">Digitar o limiar à mão</button>
    </div></details>
  </div>`;
}

// ---------- prova-alvo ----------
const diasAte = (iso) => Math.round((dt(iso) - dt(hoje())) / 86400000);
const fmtDif = (s) => (s < 60 ? `${s} s` : fmtTempo(s));
function prazoProva() {
  const p = S.perfil, cfg = provaDoPerfil(p);
  if (!p.meta_data || p.meta_data < hoje()) return null;
  const lg = longosRecentes(S.atividades, S.treinos, hoje());
  return prazoDoLongo(lg?.maior, cfg, diasAte(p.meta_data));
}
function cardMeta(z) {
  const p = S.perfil, cfg = provaDoPerfil(p);
  const prev = preverTempo(Number(p.vdot), cfg.dist);
  const meta = p.meta_tempo_s;
  const dias = p.meta_data && p.meta_data >= hoje() ? diasAte(p.meta_data) : null;
  const fase = dias != null ? faseDaProva(hoje(), p.meta_data, cfg).fase : 'normal';
  const faseTxt = { prova: 'É hoje! Boa prova.', semana_prova: 'Semana da prova: volume baixo, só ativação.', polimento: 'Polimento: volume menor, intensidade mantida.' }[fase] || '';
  const pz = prazoProva();
  return `<div class="card"><h2>Rumo à meta · ${cfg.nome}</h2>
    ${dias != null ? `<div class="linha entre pequeno" style="margin:-2px 0 10px"><span><b>${dias === 0 ? 'Prova hoje' : `Prova em ${dias} dia${dias > 1 ? 's' : ''}`}</b> · ${dataCurta(p.meta_data)}</span>${faseTxt ? `<span style="color:var(--acento)">${faseTxt}</span>` : ''}</div>` : ''}
    <div class="grade2">
      <div><div class="muted pequeno">${cfg.nome} previsto hoje</div><div style="font-size:24px;font-weight:800" class="num">${fmtTempo(prev)}</div><div class="muted pequeno">VDOT ${br1(p.vdot)} · ${fmtPace(ritmoDeProva(p.vdot, cfg))}/km</div></div>
      <div><div class="muted pequeno">Meta</div><div style="font-size:24px;font-weight:800;color:var(--acento)" class="num">${meta ? fmtTempo(meta) : '—'}</div><div class="muted pequeno">${meta ? `VDOT ${br1(calcularVdot(cfg.dist, meta))} · ${prev > meta ? `faltam ${fmtDif(prev - meta)}` : 'já no alcance'}` : 'defina no Perfil'}</div></div>
    </div>
    ${pz?.curto ? `<div class="pequeno" style="color:var(--alerta);margin-top:10px">⚠️ Para chegar a um longo de ${pz.alvo} km subindo no máximo 10% por vez, o ideal seriam ~${pz.necessarias} semanas até a prova; faltam ${pz.disponiveis}. O plano chega a cerca de ${pz.alcancavel} km sem pular esse limite.</div>` : ''}
    <div class="zonas" style="margin-top:12px">${['E', 'T', 'I', 'R'].map((k) => `<div class="zona"><span>${z[k].nome}</span><b>${fmtPace(z[k].min)}–${fmtPace(z[k].max)}/km</b></div>`).join('')}</div>
  </div>`;
}

// Prova-alvo no calendário: no dia da prova entra o treino "Prova-alvo"; a de uma data antiga sai.
async function sincronizarProvaAlvo() {
  const p = S.perfil, cfg = provaDoPerfil(p);
  const ativo = (t) => ['planejado', 'enviado'].includes(t.status);
  const antigas = S.treinos.filter((t) => t.tipo === 'prova' && /^Prova-alvo/.test(t.titulo || '') && ativo(t) && t.data !== p.meta_data).map((t) => t.id);
  if (antigas.length) {
    if (conectado()) await api('excluir', { ids: antigas });
    else await sb.from('corrida_treinos').delete().in('id', antigas);
  }
  if (!p.meta_data || p.meta_data < hoje()) return;
  const g = treinoDaProva(zonasDePace(Number(p.vdot)), cfg, Number(p.vdot));
  const campos = { tipo: 'prova', titulo: g.titulo, porque: g.porque, estrutura: g.estrutura, distancia_m: cfg.dist,
    ajuste: `dia da prova-alvo (${cfg.nome})`, referencia: 'Daniels (2022) — ritmo de prova pelo VDOT; Bosquet et al., MSSE 2007 — polimento.' };
  const noDia = S.treinos.find((t) => t.data === p.meta_data && t.status !== 'realizado');
  if (!noDia) {
    const { error } = await sb.from('corrida_treinos').insert({ user_id: S.sessao.user.id, data: p.meta_data, ...campos });
    if (error) throw error;
  } else if (ativo(noDia) && (noDia.tipo !== 'prova' || /^Prova-alvo/.test(noDia.titulo || ''))) {
    const { error } = await sb.from('corrida_treinos').update({ ...campos, adaptado_em: new Date().toISOString() }).eq('id', noDia.id);
    if (error) throw error;
    if (conectado() && (noDia.intervals_event_id || p.meta_data <= somarDias(hoje(), 7))) await api('enviar', { ids: [noDia.id] });
  }
}

function cardProvaAlvo(p) {
  const cfg = provaDoPerfil(p);
  const pz = prazoProva();
  const opcs = [[3000, '3 km'], [5000, '5 km'], [10000, '10 km'], [21097, '21 km'], [42195, '42 km']];
  return `<div class="card"><h2>Prova-alvo</h2>
    <form class="form" id="form-prova-alvo">
      <div class="grade2">
        <label class="campo">Distância<select name="dist">${opcs.map(([v, l]) => `<option value="${v}" ${cfg.dist === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="campo">Data da prova<input name="meta_data" type="date" value="${p.meta_data || ''}"></label>
      </div>
      <label class="campo">Meta de tempo (mm:ss ou h:mm:ss)<input name="meta" value="${p.meta_tempo_s ? fmtTempo(p.meta_tempo_s) : ''}" inputmode="numeric" placeholder="${{ 3000: '12:30', 5000: '22:00', 10000: '52:00', 21097: '1:59:00', 42195: '4:10:00' }[cfg.dist]}"></label>
      <p class="ref" id="pa-foco" style="margin:0">${esc(cfg.foco)}</p>
      ${pz?.curto ? `<p class="pequeno" style="color:var(--alerta);margin:0">⚠️ Prazo curto para um longo de ${pz.alvo} km: o ideal seriam ~${pz.necessarias} semanas, faltam ${pz.disponiveis}. O plano chega a cerca de ${pz.alcancavel} km sem pular o limite de 10%.</p>` : ''}
      <button class="btn prim">Salvar e ajustar o plano</button>
    </form>
    <p class="ref">Ao trocar a distância, os treinos das próximas 5 semanas se refazem (e os que já estão no Garmin são reenviados). Com a data, as 2 semanas antes da prova (3 na maratona) viram polimento e o dia da prova entra no calendário.</p>
  </div>`;
}

// ---------- do relógio: sono e FC de repouso (mexem nos treinos dos próximos dias) ----------
function cardRelogio() {
  const h = hoje();
  const rec = sinaisRecuperacao(S.bemestar, h);
  const ult = S.bemestar.slice().reverse().find((b) => b.fc_repouso || b.sono_s);
  if (!ult) return conectado() ? `<div class="card"><h2>Do relógio</h2><p class="muted pequeno" style="margin:0">Ainda sem FC de repouso e sono do relógio. No Intervals.icu, em Configurações → Garmin Connect, deixe marcados os dados de bem-estar (wellness).</p></div>` : '';
  const noites = Array.from({ length: 7 }, (_, i) => somarDias(h, i - 6)).map((d) => ({ d, b: S.bemestar.find((x) => x.data === d) || {} }));
  const sonos = noites.map((n) => Number(n.b.sono_s)).filter((x) => x > 3600);
  const notas = noites.map((n) => Number(n.b.sono_nota)).filter((x) => x > 0);
  const med = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const sono7 = med(sonos), nota7 = med(notas);
  const dif = ult.fc_repouso && rec.fcBase ? ult.fc_repouso - rec.fcBase : null;
  const st = rec.freio >= 2 ? { cls: 'erro', txt: 'Pegue leve' } : rec.freio === 1 ? { cls: 'alerta', txt: 'Sem progressão' } : { cls: 'ok', txt: 'Pronto para treinar' };
  const corNoite = (n) => (!n ? 'var(--tx3)' : n >= 80 ? 'var(--ok)' : n >= 60 ? 'var(--alerta)' : 'var(--erro)');
  const maxS = Math.max(9 * 3600, ...sonos);
  const barras = noites.map(({ d, b }) => {
    const sv = Number(b.sono_s) || 0;
    return `<div class="rl-noite${d === ult.data ? ' ult' : ''}" title="${dataCurta(d)}${sv ? ` · ${horasTxt(sv)}` : ''}${b.sono_nota ? ` · nota ${b.sono_nota}` : ''}${b.fc_repouso ? ` · FC ${b.fc_repouso}` : ''}">
      <div class="rl-barra"><i style="height:${sv ? Math.max(6, Math.round((sv / maxS) * 100)) : 0}%;background:${corNoite(b.sono_nota)}"></i><em style="bottom:${Math.round((7 * 3600 / maxS) * 100)}%"></em></div>
      <small class="num">${sv ? horasTxt(sv) : '—'}</small>
      <small class="num rl-fc">${b.fc_repouso || '—'}</small>
      <span>${DIAS[dt(d).getDay()]}</span></div>`;
  }).join('');
  const quando = ult.data === h ? 'Última noite' : ult.data === somarDias(h, -1) ? 'Noite de ontem' : `Sono · ${dataCurta(ult.data)}`;
  return `<div class="card card-relogio">
    <div class="linha entre"><h2 style="margin:0">⌚ Do relógio</h2><span class="rl-status rl-${st.cls}">${st.txt}</span></div>
    <div class="rl-grade">
      <div><div class="muted pequeno">${quando}</div><div class="rl-num num">${ult.sono_s ? horasTxt(ult.sono_s) : '—'}</div><div class="pequeno" style="color:${corNoite(ult.sono_nota)}">${ult.sono_nota ? `nota ${ult.sono_nota}` : '&nbsp;'}</div></div>
      <div><div class="muted pequeno">Média 7 noites</div><div class="rl-num num">${sono7 ? horasTxt(sono7) : '—'}</div><div class="pequeno muted">${nota7 ? `nota ${Math.round(nota7)}` : '&nbsp;'}</div></div>
      <div><div class="muted pequeno">FC de repouso</div><div class="rl-num num">${ult.fc_repouso || '—'}<small> bpm</small></div><div class="pequeno ${dif == null ? 'muted' : ''}" style="${dif != null ? `color:${dif >= 5 ? 'var(--erro)' : dif >= 3 ? 'var(--alerta)' : 'var(--ok)'}` : ''}">${rec.fcBase ? `normal ${rec.fcBase}${dif ? ` (${dif > 0 ? '+' : '−'}${Math.abs(dif)})` : ''}` : '&nbsp;'}</div></div>
    </div>
    ${ult.hrv ? `<div class="pequeno muted" style="margin-top:6px">VFC (HRV) ${Math.round(ult.hrv)} ms</div>` : ''}
    <div class="rl-noites"><div class="rl-noite rl-rot"><div class="rl-barra"><b>Sono</b></div><small>&nbsp;</small><small class="rl-fc"><b>FC</b></small><span>&nbsp;</span></div>${barras}</div>
    ${rec.motivos.length ? `<div class="pequeno" style="color:var(--${st.cls});margin-top:10px">⚠️ ${esc(rec.motivos.join(' · '))}. Os treinos dos próximos 3 dias já levam isso em conta.</div>`
      : `<div class="pequeno" style="margin-top:10px">Sono e FC de repouso dentro do normal: o plano segue sem freio.</div>`}
    <details class="rl-regras"><summary>Quando o plano alivia os treinos?</summary>
      <ul>
        <li><b>Sono:</b> se a média das últimas 3 noites ficar abaixo de 6 h, os treinos não aumentam; abaixo de 5 h, ficam mais leves.</li>
        <li><b>FC de repouso:</b> 5 bpm acima do seu normal, os treinos não aumentam; 7 bpm ou mais, ficam mais leves.</li>
      </ul>
      <p>Vale para os próximos 3 dias e volta ao normal sozinho quando os números melhoram.</p>
    </details>
  </div>`;
}

// ---------- VDOT (automático, com correção à mão) ----------
function cardVdot(p, z) {
  const cfg = provaDoPerfil(p);
  const auto = p.vdot_auto !== false;
  const ult = p.vdot_data ? `Última mudança: ${dataCurta(p.vdot_data)}${p.vdot_motivo ? ` (${esc(p.vdot_motivo)})` : ''}.` : 'Ainda não mudou desde que o ajuste automático foi ligado.';
  return `<div class="card"><h2>Condicionamento (VDOT)</h2>
    <div class="linha entre" style="align-items:flex-end">
      <div><div class="muted pequeno">VDOT atual</div><div class="num" style="font-size:34px;font-weight:800;line-height:1.1">${br1(p.vdot)}</div></div>
      <div style="text-align:right"><div class="muted pequeno">${cfg.nome} previsto</div><div class="num" style="font-size:22px;font-weight:800">${fmtTempo(preverTempo(Number(p.vdot), cfg.dist))}</div></div>
    </div>
    <p class="pequeno" style="margin:10px 0 0;line-height:1.45">O VDOT resume o seu condicionamento e define os ritmos de todos os treinos. ${auto
      ? 'Ele <b>sobe sozinho</b> quando uma prova ou teste mostra um VDOT maior, ou quando dois treinos de qualidade seguidos ficam acima do ritmo-alvo (até +1 por bloco). <b>Nunca baixa sozinho.</b> A cada mudança você recebe um aviso e os próximos treinos já mudam de ritmo.'
      : 'O ajuste automático está desligado: o VDOT só muda quando você corrige à mão.'}</p>
    ${auto ? `<p class="muted pequeno" style="margin:6px 0 0">${ult}</p>` : ''}
    <label class="toggle pequeno" style="margin-top:10px"><span>Ajustar o VDOT automaticamente</span><input type="checkbox" data-vdot-auto ${auto ? 'checked' : ''}></label>
    <div class="zonas" style="margin-top:12px">${['E', 'T', 'I', 'R'].map((k) => `<div class="zona"><span>${z[k].nome}</span><b>${fmtPace(z[k].min)}–${fmtPace(z[k].max)}/km</b></div>`).join('')}</div>
    <details class="rl-regras" style="margin-top:12px"><summary>Corrigir à mão</summary>
      <p style="margin:6px 0 10px">Use se você correu uma prova sem o relógio, ou se os ritmos estão fortes demais (é a única forma de baixar o VDOT).</p>
      <form class="form" id="form-vdot">
        <div class="grade2">
          <label class="campo">Distância da prova<select name="dist">${[[3000, '3 km'], [5000, '5 km'], [10000, '10 km'], [21097, '21 km'], [42195, '42 km']].map(([v, l]) => `<option value="${v}" ${p.prova_ref_dist_m == v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="campo">Tempo (mm:ss ou h:mm:ss)<input name="tempo" value="${p.prova_ref_tempo_s ? fmtTempo(p.prova_ref_tempo_s) : ''}" inputmode="numeric"></label>
        </div>
        <label class="campo">ou VDOT direto<input name="vdot" value="${br1(p.vdot)}" inputmode="decimal"></label>
        <button class="btn prim">Salvar e ajustar os treinos</button>
      </form>
    </details>
    <p class="ref">Ritmos pelo seu nível atual, não pela meta (Daniels, 2022).</p>
  </div>`;
}

// ---------- frequência cardíaca (automática) ----------
// FC de repouso: mediana do relógio nos últimos 30 dias · zona 2 e teto do longo: 89% e 90% da FC de limiar (Friel)
const fcRepousoRelogio = () => {
  const xs = S.bemestar.filter((b) => b.data > somarDias(hoje(), -30) && Number(b.fc_repouso) > 25).map((b) => Number(b.fc_repouso)).sort((a, b) => a - b);
  return xs.length >= 7 ? Math.round(xs.length % 2 ? xs[(xs.length - 1) / 2] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2) : null;
};
function cardFc(p) {
  const rep = fcRepousoRelogio();
  const lt = Number(p.limiar_fc);
  const pelaLt = lt && p.fc_z2_max === Math.round(lt * 0.89);
  const origemZ2 = pelaLt ? `89% da sua FC de limiar (${lt} bpm)` : lt ? `ajustado à mão (pelo limiar seria ${Math.round(lt * 0.89)})` : 'ajustado à mão';
  const origemLg = lt && p.fc_teto_longo === Math.round(lt * 0.9) ? `90% da FC de limiar` : lt ? `ajustado à mão (pelo limiar seria ${Math.round(lt * 0.9)})` : 'ajustado à mão';
  const it = (rot, v, sub) => `<div class="zona" style="display:block"><span>${rot}</span><div class="num" style="font-size:22px;font-weight:800;margin-top:2px">${v ?? '—'}<small class="muted" style="font-size:12px;font-weight:600"> bpm</small></div><div class="muted" style="font-size:12px">${sub}</div></div>`;
  return `<div class="card"><h2>Frequência cardíaca</h2>
    <div class="grade2">
      ${it('Zona 2 até', p.fc_z2_max || 142, origemZ2)}
      ${it('Teto no longo', p.fc_teto_longo || 152, origemLg)}
      ${it('FC de repouso', p.fc_repouso || rep, rep ? 'mediana do relógio, últimos 30 dias' : 'ainda sem dados suficientes do relógio')}
    </div>
    <p class="pequeno" style="margin:10px 0 0;line-height:1.45">Tudo aqui se atualiza sozinho: a FC de repouso vem do relógio, e a zona 2 e o teto do longo acompanham a FC de limiar${p.limiar_auto === false ? '' : ', que o app reestima pelos seus treinos'}.</p>
    <details class="rl-regras" style="margin-top:10px"><summary>Corrigir à mão</summary>
      <p style="margin:6px 0 10px">Use se o relógio estiver medindo errado. Uma correção à mão vale até a próxima mudança da FC de limiar.</p>
      <form class="form" id="form-meta">
        <div class="grade2">
          <label class="campo">FC máx. da zona 2<input name="z2" value="${p.fc_z2_max || 142}" inputmode="numeric"></label>
          <label class="campo">Teto FC no longo<input name="teto" value="${p.fc_teto_longo || 152}" inputmode="numeric"></label>
        </div>
        <button class="btn prim">Salvar e ajustar os treinos</button>
      </form>
    </details>
  </div>`;
}

// ---------- check-in de domingo ----------
const LOCAIS_DOR = ['Pé', 'Tornozelo', 'Canela', 'Panturrilha', 'Joelho', 'Coxa', 'Quadril', 'Lombar', 'Outro'];
const checkinDaSemana = () => (S.checkin && S.checkin.data >= somarDias(hoje(), -6) ? S.checkin : null);
const horasTxt = (s) => `${Math.floor(s / 3600)}h${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`;
function cardCheckin() {
  const ck = checkinDaSemana();
  const dow = dt(hoje()).getDay();
  const pedir = !ck && [0, 1, 6].includes(dow);
  const resumo = ck ? `<div style="margin-top:6px">Cansaço <b>${ck.cansaco}/10</b> · ${ck.dor_nivel ? `dor <b>${ck.dor_nivel}/10</b>${ck.dor_local ? ` (${esc(ck.dor_local.toLowerCase())})` : ''}` : 'sem dor'}</div>
      <div class="muted pequeno">${dataCurta(ck.data)} · vale para os treinos até ${dataCurta(somarDias(ck.data, 8))}</div>` : '';
  return `<div class="card"${pedir ? ' style="border-color:var(--acento)"' : ''}>
    <div class="linha entre"><h2 style="margin:0">Check-in da semana</h2><button class="btn peq${ck ? '' : ' prim'}" data-acao="checkin">${ck ? 'Editar' : 'Responder'}</button></div>
    ${ck ? resumo : `<p class="muted pequeno" style="margin:6px 0 0">Leva 20 segundos. Responda no domingo: cansaço e dor que o relógio não mede. Os treinos da semana se ajustam.</p>`}
  </div>`;
}

function sheetCheckin() {
  const ck = checkinDaSemana() || {};
  const cans = ck.cansaco || 5, dor = ck.dor_nivel || 0;
  const rotCans = (v) => (v <= 2 ? 'muito descansado' : v <= 4 ? 'descansado' : v <= 5 ? 'normal' : v <= 7 ? 'cansado' : v <= 8 ? 'muito cansado' : 'exausto');
  const rotDor = (v) => (v <= 3 ? 'leve: um passo atrás na intensidade' : v <= 6 ? 'moderada: sem tiros e limiar, longo menor' : 'forte: só rodagem curta, se não doer');
  abrirSheet(`<h3 style="font-size:22px">Check-in da semana</h3>
    <p class="muted pequeno" style="margin-top:4px">Pense na semana que passou e em como você está hoje.</p>
    <form class="form" id="form-checkin">
      <label class="campo">Cansaço geral: <b id="ck-cans-v">${cans}/10 · ${rotCans(cans)}</b><input type="range" name="cansaco" min="1" max="10" value="${cans}"></label>
      <label class="toggle"><span>Sinto alguma dor ao correr ou depois</span><input type="checkbox" name="temdor" ${dor ? 'checked' : ''}></label>
      <div id="ck-dor" ${dor ? '' : 'hidden'} class="form" style="gap:10px">
        <label class="campo">Onde<select name="local">${LOCAIS_DOR.map((l) => `<option ${ck.dor_local === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="campo">Intensidade da dor: <b id="ck-dor-v">${dor || 3}/10 · ${rotDor(dor || 3)}</b><input type="range" name="dor" min="1" max="10" value="${dor || 3}"></label>
      </div>
      <label class="campo">Observação (opcional)<input name="obs" value="${esc(ck.obs || '')}" placeholder="ex.: dormi mal, semana puxada no trabalho"></label>
      <p class="ref" style="margin:0">Dor forte ou que piora ao correr pede avaliação de um fisioterapeuta ou médico.</p>
      <button class="btn prim">Salvar e ajustar a semana</button>
    </form>`);
  const f = document.getElementById('form-checkin');
  f.cansaco.addEventListener('input', () => { document.getElementById('ck-cans-v').textContent = `${f.cansaco.value}/10 · ${rotCans(+f.cansaco.value)}`; });
  f.dor.addEventListener('input', () => { document.getElementById('ck-dor-v').textContent = `${f.dor.value}/10 · ${rotDor(+f.dor.value)}`; });
  f.temdor.addEventListener('change', () => { document.getElementById('ck-dor').hidden = !f.temdor.checked; });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(f.querySelector('button.prim'), async () => {
      const reg = { user_id: S.sessao.user.id, data: ck.data || hoje(), cansaco: Number(f.cansaco.value), dor_nivel: f.temdor.checked ? Number(f.dor.value) : 0,
        dor_local: f.temdor.checked ? f.local.value : null, obs: f.obs.value.trim() || null };
      const { error } = await sb.from('corrida_checkin').upsert(reg, { onConflict: 'user_id,data' });
      if (error) throw error;
      await carregar();
      const mud = await adaptarProximos();
      fecharSheet(); render();
      toast(mud.length ? `Check-in salvo. ${mud.length} treino(s) ajustado(s)${conectado() ? ' e reenviado(s) ao Garmin' : ''}.` : 'Check-in salvo. Nenhum treino precisou mudar.');
    });
  });
}

// Conferência do que foi lido antes de salvar
function sheetConferir(tipo, lido, arquivo) {
  const n = (k) => lido[k] ?? '';
  const inp = (k, rot) => `<label class="campo">${rot}<input name="${k}" inputmode="numeric" value="${n(k)}"></label>`;
  let corpo = '';
  if (tipo === 'foco') {
    corpo = `${lido.status_texto ? `<p style="font-weight:800;margin:0">${esc(lido.status_texto)}</p>` : ''}${lido.periodo ? `<p class="muted pequeno" style="margin:2px 0 0">${esc(lido.periodo)}</p>` : ''}
      <div class="grade3">${inp('anaerobico', 'Anaeróbico')}${inp('an_min', 'Ideal mín.')}${inp('an_max', 'Ideal máx.')}</div>
      <div class="grade3">${inp('aerobico_alto', 'Aeróbico alto')}${inp('aa_min', 'Ideal mín.')}${inp('aa_max', 'Ideal máx.')}</div>
      <div class="grade3">${inp('aerobico_baixo', 'Aeróbico baixo')}${inp('ab_min', 'Ideal mín.')}${inp('ab_max', 'Ideal máx.')}</div>
      <p class="ref" style="margin:0">A faixa ideal é medida pelo tamanho das barras no print (o Garmin não mostra esses números), então pode variar alguns pontos.</p>`;
  } else if (tipo === 'status') {
    corpo = `<label class="campo">Status<input name="status" value="${esc(n('status'))}"></label>
      <div class="grade2">${inp('vo2max', 'VO₂máx')}<label class="campo">Classificação<input name="vo2_class" value="${esc(n('vo2_class'))}"></label></div>
      <div class="grade2">${inp('carga7d', 'Carga de 7 dias')}<label class="campo">Classificação<input name="carga7d_class" value="${esc(n('carga7d_class'))}"></label></div>`;
  } else if (tipo === 'limiar') {
    const fc0 = lido.fc || '';
    const alvo = (fc) => (fc ? `zona 2 até <b>${Math.round(fc * 0.89)} bpm</b> e longo até <b>${Math.round(fc * 0.9)} bpm</b>` : 'zona 2 e longo pela FC de limiar');
    const falta = !lido.fc || !lido.pace_s;
    const foto = arquivo && falta ? `<p class="pequeno" style="margin:0">${lido._falhou ? 'Não consegui ler os números deste print.' : `Não consegui ler ${lido.fc ? 'o ritmo' : 'a FC'}.`} Digite olhando a imagem:</p><img id="lt-print" alt="Print do limiar" style="width:100%;max-height:260px;object-fit:cover;object-position:bottom;border-radius:12px">` : '';
    if (foto) setTimeout(() => { const im = document.getElementById('lt-print'); if (im) { im.src = URL.createObjectURL(arquivo); im.onload = () => URL.revokeObjectURL(im.src); } });
    corpo = `${foto}<div class="grade2">${inp('fc', 'FC de limiar (bpm)')}<label class="campo">Ritmo de limiar (min/km)<input name="pace" inputmode="numeric" placeholder="4:55" value="${lido.pace_s ? fmtPace(lido.pace_s) : ''}"></label></div>
      <label class="toggle pequeno"><span id="lt-alvo">Ajustar ${alvo(fc0)} (89–90% do limiar)</span><input type="checkbox" name="atualizar" checked></label>
      <p class="ref" style="margin:0">Friel: zona 2 até 89% da FC de limiar. O ritmo só é usado se for mais lento que o limiar do seu VDOT (nunca deixa o treino mais forte).</p>`;
    setTimeout(() => { const f = document.getElementById('form-conferir'); f?.fc?.addEventListener('input', () => { const v = Number(f.fc.value); document.getElementById('lt-alvo').innerHTML = `Ajustar ${alvo(v > 100 ? v : 0)} (89–90% do limiar)`; }); });
  } else {
    const ats = S.atividades.slice(0, 15);
    corpo = `<table class="reps"><thead><tr><th>Zona</th><th>Faixa</th><th>Tempo</th><th>%</th></tr></thead><tbody>
      ${(lido.zonas || []).map((z) => `<tr><td>${z.zona}</td><td>${z.min}${z.max ? `–${z.max}` : '+'} bpm</td><td>${z.tempo_s != null ? fmtTempo(z.tempo_s) : '—'}${z.estimado ? '*' : ''}</td><td>${z.pct ?? '—'}%</td></tr>`).join('')}
      </tbody></table>
      <label class="campo">Data da corrida<input type="date" name="data" value="${hoje()}"></label>
      ${ats.length ? `<label class="campo">Ligar à corrida<select name="atividade"><option value="">Pela data</option>${ats.map((a) => `<option value="${a.id}">${dataCurta(a.data)} · ${km(a.distancia_m)} km</option>`).join('')}</select></label>` : ''}
      <label class="toggle pequeno"><span>Atualizar minhas zonas de FC com estes limites</span><input type="checkbox" name="atualizar" checked></label>`;
  }
  abrirSheet(`<h3 style="font-size:22px">${arquivo ? 'Confira o que foi lido' : 'Limiar de lactato'}</h3>
    <p class="muted pequeno" style="margin-top:4px">${arquivo ? 'Corrija qualquer número antes de salvar.' : 'No Garmin Connect: Desempenho › Limiar de lactato.'}</p>
    <form class="form" id="form-conferir">${corpo}<button class="btn prim">Salvar${tipo === 'zonas' ? '' : ' e ajustar a semana'}</button></form>`);
  const f = document.getElementById('form-conferir');
  const num = (k) => { const v = f[k]?.value; return v == null || String(v).trim() === '' ? null : Number(String(v).replace(/\D/g, '')); };
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(f.querySelector('button.prim'), async () => {
      const uid = S.sessao.user.id;
      const print_path = arquivo ? await guardarPrint(arquivo, tipo) : null;
      if (tipo === 'foco') {
        const reg = { user_id: uid, data: hoje(), print_path, status_texto: lido.status_texto || null, periodo: lido.periodo || null };
        for (const k of ['anaerobico', 'aerobico_alto', 'aerobico_baixo', 'an_min', 'an_max', 'aa_min', 'aa_max', 'ab_min', 'ab_max']) reg[k] = num(k);
        if (reg.aerobico_baixo == null) throw new Error('Informe o aeróbico baixo.');
        const { error } = await sb.from('corrida_carga').insert(reg); if (error) throw error;
      } else if (tipo === 'limiar') {
        const fc = num('fc'), pace_s = lerTempo(f.pace.value) || null;
        if (!(fc > 100 && fc < 220)) throw new Error('Informe a FC de limiar (bpm).');
        if (pace_s && !(pace_s > 150 && pace_s < 600)) throw new Error('Ritmo de limiar inválido (use mm:ss).');
        const campos = { limiar_fc: fc, limiar_pace_s: pace_s, limiar_data: hoje(), limiar_print: print_path, limiar_fonte: 'garmin', limiar_auto: false, limiar_base: null };
        if (f.atualizar.checked) { campos.fc_z2_max = Math.round(fc * 0.89); campos.fc_teto_longo = Math.round(fc * 0.9); }
        const { error } = await sb.from('corrida_perfil').update(campos).eq('user_id', uid); if (error) throw error;
      } else if (tipo === 'status') {
        const reg = { user_id: uid, data: hoje(), print_path, status: f.status.value.trim() || null, vo2max: num('vo2max'), vo2_class: f.vo2_class.value.trim() || null, carga7d: num('carga7d'), carga7d_class: f.carga7d_class.value.trim() || null, aclimatacao: lido.aclimatacao ?? null };
        const { error } = await sb.from('corrida_status').insert(reg); if (error) throw error;
      } else {
        const data = f.data.value || hoje();
        const atividade_id = f.atividade?.value || S.atividades.find((a) => a.data === data)?.id || null;
        const { error } = await sb.from('corrida_zonas').insert({ user_id: uid, data, atividade_id, zonas: lido.zonas, total_s: lido.total_s, print_path }); if (error) throw error;
        if (f.atualizar.checked) {
          const zonas_fc = lido.zonas.map(({ zona, min, max }) => ({ zona, min, max }));
          await sb.from('corrida_perfil').update({ zonas_fc }).eq('user_id', uid);
        }
      }
      await carregar();
      const mud = tipo === 'zonas' ? [] : await adaptarProximos();
      fecharSheet(); render();
      toast(mud.length ? `Salvo. ${mud.length} treino(s) da semana ajustado(s)${conectado() ? ' e reenviado(s) ao Garmin' : ''}.` : 'Salvo.');
    });
  });
}

async function processarPrint(input) {
  const arquivo = input.files?.[0];
  const tipo = input.dataset.print;
  input.value = '';
  if (!arquivo) return;
  abrirSheet(`<h3 style="font-size:22px">Lendo o print…</h3><p class="muted" id="prog">Preparando…</p><div class="spin" style="color:var(--acento);width:28px;height:28px"></div>`);
  try {
    const { lerPrint } = await import('./leitor.js');
    const lido = await lerPrint(arquivo, tipo, (m) => { const p = document.getElementById('prog'); if (p) p.textContent = m; });
    sheetConferir(tipo, lido, arquivo);
  } catch (e) {
    if (tipo === 'limiar') return sheetConferir('limiar', { _falhou: true }, arquivo);
    abrirSheet(`<h3 style="font-size:22px">Não consegui ler</h3><p>${esc(e.message)}</p><p class="muted pequeno">Confira se o print é da tela certa e está inteiro. Você também pode digitar os números.</p>
      <div class="acoes"><button class="btn" data-fechar>Fechar</button>${tipo === 'foco' ? '<button class="btn prim" data-acao="carga">Digitar à mão</button>' : tipo === 'limiar' ? '<button class="btn prim" data-acao="limiar">Digitar à mão</button>' : ''}</div>`);
  }
}

function sheetCarga() {
  const c = S.carga || {};
  abrirSheet(`<h3 style="font-size:22px">Foco de carga</h3>
    <p class="muted pequeno" style="margin-top:4px">No Garmin Connect: <b>Desempenho → Status de treinamento → Carga → Foco de carga</b>.</p>
    <form class="form" id="form-carga">
      <div class="grade2">
        <label class="campo">Anaeróbico<input name="an" inputmode="numeric" value="${c.anaerobico ?? ''}"></label>
        <label class="campo">Aeróbico alto<input name="aa" inputmode="numeric" value="${c.aerobico_alto ?? ''}"></label>
      </div>
      <label class="campo">Aeróbico baixo<input name="ab" inputmode="numeric" required value="${c.aerobico_baixo ?? ''}"></label>
      <div class="grade2">
        <label class="campo">Aeróbico baixo ideal: mín.<input name="min" inputmode="numeric" value="${c.ab_min ?? ''}" placeholder="opcional"></label>
        <label class="campo">Aeróbico baixo ideal: máx.<input name="max" inputmode="numeric" value="${c.ab_max ?? ''}" placeholder="opcional"></label>
      </div>
      <p class="ref" style="margin:0">Pelo print a plataforma mede as faixas ideais das três categorias. Digitando, só a do aeróbico baixo.</p>
      <button class="btn prim">Salvar e ajustar a semana</button>
    </form>`);
  const f = document.getElementById('form-carga');
  const num = (v) => (String(v).trim() === '' ? null : Number(String(v).replace(/\D/g, '')));
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(f.querySelector('button'), async () => {
      const reg = { user_id: S.sessao.user.id, data: hoje(), anaerobico: num(f.an.value), aerobico_alto: num(f.aa.value), aerobico_baixo: num(f.ab.value), ab_min: num(f.min.value), ab_max: num(f.max.value) };
      if (reg.aerobico_baixo == null) throw new Error('Informe o aeróbico baixo.');
      const { error } = await sb.from('corrida_carga').insert(reg);
      if (error) throw error;
      await carregar();
      const mud = await adaptarProximos();
      fecharSheet(); render();
      toast(mud.length ? `Salvo. ${mud.length} treino(s) da semana ajustado(s).` : 'Salvo.');
    });
  });
}
const treinoDoDia = (iso) => S.treinos.filter((t) => t.data === iso);
// treino feito em outro dia: "Feito ✓ dom 27"
const statusTxt = (t) => { const a = atividadeDoTreino(t.id); return a && a.data !== t.data ? `Feito ✓ ${DIAS[dt(a.data).getDay()]} ${dt(a.data).getDate()}` : STATUS[t.status]; };
const atividadeDoTreino = (id) => S.atividades.find((a) => a.treino_id === id);

// ---------- componentes ----------
function chipTipo(tipo) {
  const t = TIPOS[tipo] || TIPOS.livre;
  return `<span class="chip t-${tipo}">${t.ic} ${t.nome}</span>`;
}

function notaBadge(n, peq = false) {
  const v = n == null ? '—' : n;
  return `<div class="nota-badge ${peq ? 'peq' : ''}" style="--c:${corNota(n)};--p:${n ?? 0}" data-n="${v}"></div>`;
}

function passosHtml(estrutura, tipo) {
  return `<div class="passos">${(estrutura || []).map((sec) => {
    const princ = sec.passos.some((p) => ['R', 'I', 'T'].includes(p.zona));
    return `<div class="secao ${princ ? 'princ t-' + tipo : ''}">
      <div class="nome">${esc(sec.secao)}${sec.reps > 1 ? ` · ${sec.reps}×` : ''}</div>
      ${sec.passos.map((p) => { const r = resumoPasso(p); return `<div class="passo"><div>${esc(r.qt)}${r.nota ? `<div class="nota">${esc(r.nota)}</div>` : ''}</div><div class="alvo">${esc(r.alvo)}</div></div>`; }).join('')}
    </div>`;
  }).join('')}</div>`;
}

// ---------- telas ----------
// ---------- análise completa ----------
const tipoAtiv = (x) => S.treinos.find((t) => t.id === x.treino_id)?.tipo || x.fb?.detalhes?.tipo_inferido || 'livre';
function analiseDe(a) {
  if (!a?.fb) return null;
  const i = S.atividades.indexOf(a);
  return analisarAmplo({
    atividade: a, fb: a.fb, perfil: S.perfil,
    treino: S.treinos.find((t) => t.id === a.treino_id) || null,
    anteriores: S.atividades.slice(i + 1).map((x) => ({ ...x, tipo: tipoAtiv(x) })),
    proximos: S.treinos.filter((t) => t.data > a.data).sort((p, q) => p.data.localeCompare(q.data)),
    bemestar: S.bemestar,
  });
}
const analiseHtml = (an, noDetalhe) => desenharAnalise(an, { esc, hoje: hoje(), amanha: somarDias(hoje(), 1), baixo: !noDetalhe && modoLayout() === 3,
  largura: noDetalhe || innerWidth < 1100 ? (innerWidth >= 600 ? 520 : 340) : modoLayout() === 3 ? larguraMeio() : 760 });
// 3 colunas (1 : 1,45 : 1 em styles.css): largura útil da do meio, para o gráfico sair no tamanho real
const larguraMeio = () => Math.round((innerWidth - 92 - 72 - 28) * 1.45 / 3.45 - 42);
function marcarVisto(a) {
  if (!a?.fb || a.fb.visto_em) return;
  a.fb.visto_em = new Date().toISOString();
  sb.from('corrida_feedbacks').update({ visto_em: a.fb.visto_em }).eq('id', a.fb.id).then(() => {}, () => {});
}

// Quadro da semana: a marca de feito fica no dia em que a corrida aconteceu. O longo de sábado corrido no domingo
// marca o domingo, com a cor do longo, e o sábado fica sem a marca.
function diaDaSemana(d) {
  const doDia = treinoDoDia(d);
  const corridas = S.atividades.filter((a) => a.data === d);
  const ids = corridas.map((a) => a.treino_id).filter(Boolean);
  const feitoAqui = doDia.find((t) => ids.includes(t.id)) || S.treinos.find((t) => ids.includes(t.id));
  const t = feitoAqui || doDia[0];
  return { t, feito: corridas.length > 0 || (t?.status === 'realizado' && !atividadeDoTreino(t.id)) };
}

function telaHoje() {
  const h = hoje();
  const seg = segundaDe(h);
  const proximo = S.treinos.find((t) => t.data >= h && t.status !== 'realizado') || null;
  const ultimo = S.atividades[0];
  const z = zonasComLimiar(zonasDePace(Number(S.perfil.vdot)), S.perfil, h).z; // limiar automático aparece nas faixas

  const semana = Array.from({ length: 7 }, (_, i) => {
    const d = somarDias(seg, i);
    const { t, feito } = diaDaSemana(d);
    const fz = forcaDoDia(d);
    return `<div class="dia ${d === h ? 'hoje' : ''} ${feito ? 'feito' : ''} ${t ? 't-' + t.tipo : ''}" data-dia="${d}">
      ${DIAS[dt(d).getDay()]}<b>${dt(d).getDate()}</b><div class="ponto" style="${t ? '' : 'background:transparent'}"></div>
      ${fz ? '<span class="dia-fz">💪</span>' : ''}<small class="dia-tit">${t ? esc(t.titulo) : fz ? 'Força' : 'Descanso'}</small></div>`;
  }).join('');

  let heroHtml;
  if (proximo) {
    const ehHoje = proximo.data === h;
    heroHtml = `<div class="card hero t-${proximo.tipo}" style="--c:var(--${proximo.tipo})">
      <div class="linha entre">${chipTipo(proximo.tipo)}<span class="st st-${proximo.status}">${STATUS[proximo.status]}</span></div>
      <div class="muted pequeno" style="margin-top:10px">${ehHoje ? 'Hoje' : dataCurta(proximo.data)}${proximo.distancia_m ? ` · ~${km(proximo.distancia_m)} km` : ''}</div>
      <div class="grande">${esc(proximo.titulo)}</div>
      ${calorHtml(proximo)}
      ${passosHtml(estruturaTela(proximo), proximo.tipo)}
      <div class="porque">${esc(proximo.porque || '')}</div>
      <div class="acoes">
        ${conectado() ? `<button class="btn prim" data-enviar="${proximo.id}">${proximo.status === 'enviado' ? '↻ Reenviar ao Garmin' : '⌚ Enviar ao Garmin'}</button>` : ''}
        <button class="btn" data-treino="${proximo.id}">Detalhes</button>
      </div>
      ${proximo.erro_envio ? `<div class="pequeno" style="color:var(--erro);margin-top:8px">⚠️ ${esc(proximo.erro_envio)}</div>` : ''}
    </div>`;
  } else {
    heroHtml = `<div class="card"><h2>Próximo treino</h2><div class="vazio">Nenhum treino planejado.<br><br>
      <button class="btn prim" data-acao="novo-bloco">Gerar bloco de 4 semanas</button></div></div>`;
  }

  const anU = analiseDe(ultimo);
  const fbHtml = ultimo ? `<div class="card card-analise">
      <div class="linha entre"><h2 style="margin:0">Análise da última corrida</h2>${ultimo.fb && !ultimo.fb.visto_em ? '<span class="nova">nova</span>' : ''}</div>
      <div class="linha" style="margin-top:12px">${notaBadge(ultimo.fb?.nota)}<div><div style="font-weight:800">${esc(anU?.titulo || ultimo.nome || 'Corrida')}</div>
      <div class="muted pequeno">${dataCurta(ultimo.data)} · ${km(ultimo.distancia_m)} km · ${fmtPace(ultimo.pace_s_km)}/km${ultimo.fc_media ? ` · ${ultimo.fc_media} bpm` : ''}</div></div></div>
      ${analiseHtml(anU)}
      <button class="btn cheio" style="margin-top:12px" data-atividade="${ultimo.id}">Ver dados completos da corrida</button>
    </div>` : '';
  const conexaoHtml = conectado() ? `<div class="linha entre pequeno muted" style="padding:0 4px">
      <span>⌚ Intervals.icu conectado${S.perfil.ultima_sync ? ` · sincronizado ${new Date(S.perfil.ultima_sync).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}</span>
      <button class="btn peq" data-acao="sync">↻ Sincronizar</button></div>`
    : `<div class="card" style="border-color:var(--acento)"><h2>Conecte seu Garmin</h2>
      <p class="muted pequeno" style="margin:0 0 12px">Os treinos chegam ao relógio e o feedback aparece aqui depois da corrida. Leva 3 minutos.</p>
      <button class="btn prim cheio" data-aba="perfil">Conectar agora</button></div>`;

  const metaHtml = cardMeta(z);

  // celular: uma coluna na ordem de sempre · computador: 2 colunas (≥1100 px) ou 3 (≥1500 px), para caber sem rolar
  const bl = { conexao: conexaoHtml, semana: `<div class="semana">${semana}</div>`, relogio: cardRelogio(), hero: heroHtml, forca: cardForca(), analise: fbHtml, checkin: cardCheckin(), garmin: cardGarmin(), meta: metaHtml };
  const modo = modoLayout();
  const col = (cls, ks) => `<div class="col ${cls}">${ks.map((k) => bl[k]).join('')}</div>`;
  const corpo = modo === 3 ? col('col-a', ['hero', 'forca', 'checkin']) + col('col-b', ['analise']) + col('col-c', ['relogio', 'meta', 'garmin'])
    : modo === 2 ? col('col-a', ['hero', 'forca', 'analise']) + col('col-c', ['relogio', 'meta', 'checkin', 'garmin'])
    : ['relogio', 'hero', 'forca', 'analise', 'checkin', 'garmin', 'meta'].map((k) => bl[k]).join('');
  return `<header class="topo"><div><h1>Olá${S.perfil.nome ? ', ' + esc(S.perfil.nome.split(' ')[0]) : ''} 👋</h1><div class="sub">${dataCurta(h)}</div></div>${modo > 1 ? `<div class="topo-dir">${conexaoHtml}</div>` : ''}</header>
  <main class="tela-hoje modo-${modo}">
    ${modo > 1 ? '' : conexaoHtml}
    ${bl.semana}
    ${corpo}
  </main>`;
}

function telaPlano() {
  const h = hoje();
  const futuros = S.treinos.filter((t) => t.data >= somarDias(segundaDe(h), -7));
  const porSemana = {};
  const fz = sessoesF().filter((s) => s.estado !== 'atrasada');
  for (const t of futuros) (porSemana[segundaDe(t.data)] ||= []).push(t);
  const blocos = Object.entries(porSemana).map(([seg, ts]) => {
    const tot = ts.reduce((s, t) => s + (t.distancia_m || 0), 0);
    const sem = ts[0]?.semana ? `Bloco ${ts[0].bloco} · semana ${ts[0].semana}${ts[0].semana === 4 ? ' (descarga)' : ''}` : '';
    return `<section class="semana-bloco${seg === segundaDe(h) ? ' atual' : ''}"><div class="semana-tit"><span>${dataCurta(seg)} – ${dataCurta(somarDias(seg, 6))}</span><span>${sem ? sem + ' · ' : ''}~${km(tot)} km</span></div>
      ${[...ts.map((t) => [t.data, itemTreino(t, h)]), ...fz.filter((s) => segundaDe(s.data) === seg).map((s) => [s.data, itemForca(s)])].sort((a, b) => a[0].localeCompare(b[0])).map((x) => x[1]).join('')}</section>`;
  }).join('');
  return `<header class="topo"><div><h1>Plano</h1><div class="sub">Paces pelo VDOT ${br1(S.perfil.vdot)}</div></div>
    <button class="btn peq prim" data-acao="novo-bloco">＋ Bloco</button></header>
  <main class="tela-plano">
    <div class="acoes" style="margin-top:0">
      <button class="btn peq" data-acao="nova-prova">🏁 Prova/teste</button>
      <button class="btn peq" data-acao="novo-avulso">＋ Treino avulso</button>
      ${conectado() ? '<button class="btn peq" data-acao="enviar-semana">⌚ Enviar próximos 7 dias</button>' : ''}
    </div>
    ${avisoBlocoAuto()}
    <div class="lista lista-semanas">${blocos || '<div class="card vazio">Nenhum treino ainda. Toque em <b>＋ Bloco</b> para gerar 4 semanas de treino.</div>'}</div>
  </main>`;
}

// situação do bloco automático (o servidor cria o próximo na última semana do bloco)
function avisoBlocoAuto() {
  const pb = proximoBloco({ perfil: S.perfil, treinos: S.treinos, atividades: S.atividades, hoje: hoje() });
  const cfg = provaDoPerfil(S.perfil);
  const meta = S.perfil.meta_tempo_s ? ` até a meta de ${fmtTempo(S.perfil.meta_tempo_s)} nos ${cfg.nome}` : '';
  const txt = {
    aguardando: `🔁 Blocos automáticos${meta}: o bloco ${pb.bloco} será criado sozinho em ${dataCurta(pb.quando)}, começando ${dataCurta(pb.inicio)}, com base no bloco atual.`,
    criar: `🔁 O bloco ${pb.bloco} (a partir de ${dataCurta(pb.inicio)}) será criado na próxima sincronização.`,
    prova: `⏸️ Blocos automáticos pausados: há prova marcada para ${dataCurta(S.perfil.meta_data)}. Crie os blocos até a prova com ＋ Bloco.`,
    meta: `🎯 Meta atingida${pb.atividade ? ` em ${dataCurta(pb.atividade.data)}` : ''}! Os blocos automáticos pararam. Defina uma nova meta no Perfil para continuar.`,
  }[pb.estado];
  return txt ? `<div class="card pequeno aviso-bloco">${esc(txt)}</div>` : '';
}

function itemTreino(t, h) {
  const d = dt(t.data);
  const at = atividadeDoTreino(t.id);
  return `<div class="item ${t.data < h ? 'passado' : ''}" data-treino="${t.id}">
    <div class="data"><span>${DIAS[d.getDay()]}</span><b>${d.getDate()}</b></div>
    <div class="corpo"><div class="tit">${esc(t.titulo)}</div>
      <div class="linha pequeno" style="margin-top:4px">${chipTipo(t.tipo)}<span class="st st-${t.status}">${statusTxt(t)}</span></div></div>
    ${at?.fb ? notaBadge(at.fb.nota, true) : ''}
  </div>`;
}

// ---------- calor ----------
const estruturaTela = (t) => aplicarCalor(t.estrutura, Number(t.calor?.pct) || 0);
function calorHtml(t) {
  const c = t.calor;
  if (!c || t.status === 'realizado') return '';
  const seg = segundosCalor(t.estrutura, Number(c.pct) || 0); // sobre o treino atual: o plano pode ter mudado depois da previsão
  const horas = Array.from({ length: 18 }, (_, i) => i + 5);
  const nq = t.estrutura?.some((s) => s.passos.some((p) => ['R', 'I', 'T', 'E', 'P'].includes(p.zona)));
  const ex = explicarClima({ temp: c.temp, ur: c.ur, ritmo: zonasDePace(Number(S.perfil.vdot)).E.max, porFc: !nq });
  return `<div class="calor ${ex.nivel}"><div class="linha entre"><span>${ex.icone} <b>${c.temp} °C às ${c.hora}h</b> · umidade ${c.ur}%</span>
      <label class="pequeno">Vou às <select data-hora="${t.id}" aria-label="Hora em que vai correr">${horas.map((h) => `<option value="${h}" ${h === c.hora ? 'selected' : ''}>${h}h</option>`).join('')}</select></label></div>
    <div style="margin-top:6px;font-weight:700">${ex.titulo}</div>
    <div class="pequeno" style="margin-top:2px">${seg ? `Alvo ajustado: <b>+${seg} s/km</b> pelo calor.${conectado() && t.status === 'enviado' ? ' Sincronize o relógio antes de sair.' : ''}` : nq ? 'Sem ajuste no ritmo.' : 'Treino pela FC: o ritmo se ajusta sozinho.'}${c.forte ? ' <b>Se puder, troque o horário.</b> Leve água e pare se tiver tontura ou enjoo.' : ''}</div>
    <details class="entenda"><summary class="pequeno">Entenda o clima deste treino</summary><dl>${ex.itens.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl></details>
    ${c.melhor ? `<div class="pequeno muted" style="margin-top:4px">💡 Se puder mudar: o horário mais fresco do dia é às ${c.melhor.hora}h, com ${c.melhor.temp} °C.</div>` : ''}
    <div class="ref" style="margin-top:4px">Previsão: <a href="https://www.met.no/en" target="_blank" rel="noopener">MET Norway</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>)</div></div>`;
}
document.addEventListener('change', (e) => {
  const s = e.target.closest('[data-hora]');
  if (!s) return;
  comCarga(null, async () => { const naFolha = !$sheet.hidden; await api('calor', { id: s.dataset.hora, hora: Number(s.value) }); await carregar(); render(); if (naFolha) sheetTreino(s.dataset.hora); toast('Horário salvo.'); });
});
function cardCalor(p) {
  const tem = p.clima_lat != null && p.clima_lon != null;
  return `<div class="card"><h2>Ajuste pelo calor</h2>
    <p class="muted pequeno" style="margin:0 0 10px">O Pace olha a previsão para a hora em que você costuma correr e afrouxa o ritmo dos treinos de hoje e amanhã, até 4%. A nota usa o calor da hora em que você correu. Treinos pela FC e testes não mudam.</p>
    <div id="calor-situacao" class="pequeno"></div>
    <div class="linha entre pequeno" style="margin:10px 0">${tem ? `<span>📍 ${esc(p.clima_cidade || 'Local salvo')}</span>` : '<span>📍 Sem local: o ajuste fica desligado.</span>'}<button class="btn peq" data-acao="clima-local">Usar onde estou</button></div>
    <label class="toggle"><span>Ajustar os treinos pelo calor</span><input type="checkbox" id="clima_auto" ${p.clima_auto === false ? '' : 'checked'}></label>
    <p class="ref">O local fica arredondado para cerca de 1 km. O quanto afrouxar vem de uma tabela prática de treinadores; a parcela dos tiros é estimativa do Pace.</p></div>`;
}
async function atualizarCardCalor() {
  const el = document.getElementById('calor-situacao');
  if (!el || !conectado()) return;
  const r = await api('calor');
  if (r.aceito) el.innerHTML = r.erro ? '⚠️ A previsão não respondeu agora. O Pace tenta de novo sozinho.' : r.previsao ? '✅ Previsão funcionando.' : '';
  else el.innerHTML = S.acesso?.admin ? `<div class="ajuste">Falta um passo seu: a previsão vem do Instituto Meteorológico da Noruega, grátis também para uso comercial, mas os termos precisam ser lidos e aceitos por uma pessoa.
      <div class="acoes"><a class="btn peq" href="https://docs.api.met.no/doc/TermsOfService" target="_blank" rel="noopener">Ler os termos</a><button class="btn peq prim" data-acao="clima-aceitar">Li e aceito</button></div></div>` : 'A previsão ainda não foi ligada pelo treinador.';
}

// ---------- cópia de segurança (só o treinador) ----------
async function atualizarCardCopia(r) {
  r ||= await api('copia_situacao');
  const el = document.getElementById('copia-situacao');
  if (!el) return;
  const quando = r.em ? new Date(r.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : null;
  const n = r.info?.linhas || {};
  el.innerHTML = `${r.info?.erro ? '⚠️ A última tentativa falhou. O Pace tenta de novo sozinho.<br>' : ''}${quando ? `✅ Última cópia: <b>${quando}</b>, conferida: ${n.corrida_atividades ?? 0} corridas, ${n.corrida_treinos ?? 0} treinos e ${n.corrida_feedbacks ?? 0} feedbacks.` : 'Nenhuma cópia ainda.'}
    <p class="ref">Uma por semana, guardada em lugar privado por 4 semanas. Uma vez por mês, baixe uma para o seu computador: ela protege se o servidor inteiro tiver problema. O arquivo tem dados de saúde; não compartilhe.</p>
    <div class="acoes"><button class="btn peq" data-acao="copia-agora">Fazer agora</button>${quando ? '<button class="btn peq" data-acao="copia-baixar">⬇ Baixar</button>' : ''}</div>`;
}

// ---------- força ----------
const sessoesF = (dias = 27) => sessoesForca({ cfg: S.perfil?.forca && { ...S.perfil.forca, meta_data: S.perfil.meta_data }, treinos: S.treinos, feitas: S.forca, hoje: hoje(), dias });
const forcaDoDia = (d) => sessoesF(8).find((s) => s.data === d && ['prevista', 'feita'].includes(s.estado)) || (S.forca.find((s) => s.data === d) ? { data: d, estado: 'feita' } : null);
function itemForca(s) {
  const d = dt(s.data), pul = s.estado === 'pulada';
  return `<div class="item forca${pul ? ' passado' : ''}" ${pul ? '' : `data-forca="${s.data}"`}><div class="data"><span>${DIAS[d.getDay()]}</span><b>${d.getDate()}</b></div>
    <div class="corpo"><div class="tit">💪 ${pul ? 'Força: folga' : `Força · ${esc(s.fase.nome)}`}</div><div class="muted pequeno" style="margin-top:4px">${pul ? esc(maiuscula(s.motivo)) : s.estado === 'feita' ? 'Feita ✓' : s.descarga ? 'Semana de descarga: 2 séries' : `${s.itens.filter((x) => !x.suspenso).length} exercícios · 30 a 40 min`}</div></div></div>`;
}
function cardForca() {
  const l = sessoesF(), h = hoje();
  const s = l.find((x) => x.data === h && x.estado === 'feita') || l.find((x) => ['atrasada', 'prevista'].includes(x.estado));
  if (!s) return '';
  const quando = s.data === h ? 'hoje' : s.estado === 'atrasada' ? `era ${dataCurta(s.data)}` : dataCurta(s.data);
  return `<div class="card"><h2>Força</h2><div class="linha entre"><div><div style="font-weight:800;font-size:18px">💪 ${esc(s.fase.nome)}</div>
    <div class="muted pequeno">${maiuscula(quando)}${s.estado === 'feita' ? ' · feita ✓' : ` · sessão ${s.numero}${s.descarga ? ' · descarga' : ''}`}</div></div><button class="btn${s.data === h && s.estado !== 'feita' ? ' prim' : ''}" data-forca="${s.data}">Abrir</button></div></div>`;
}
function sheetForca(data) {
  const s = sessoesF().find((x) => x.data === data);
  const feita = S.forca.find((x) => x.data === data);
  if (feita) {
    const fase = FASES.find((f) => f.id === feita.fase);
    abrirSheet(`<h3 style="font-size:24px;margin:0 0 2px">💪 ${esc(fase?.nome || 'Força')}</h3><div class="muted pequeno">${dataCurta(data)} · feita ✓</div>
      <table class="mes-tab"><thead><tr><th>Exercício</th><th>Carga</th><th>Como foi</th></tr></thead><tbody>${EXERCICIOS.filter((e) => feita.itens?.[e.id]).map((e) => { const i = feita.itens[e.id]; return `<tr><td>${esc(e.nome)}</td><td class="num">${i.kg != null ? `${String(i.kg).replace('.', ',')} kg` : '—'}</td><td>${esc(SENSACOES[i.sens] || '—')}</td></tr>`; }).join('')}</tbody></table>
      <button class="btn peq perigo" style="margin-top:14px" data-acao="forca-apagar" data-data="${data}">Apagar este registro</button>`);
    return;
  }
  if (!s || !s.itens) return;
  abrirSheet(`<h3 style="font-size:24px;margin:0 0 2px">💪 ${esc(s.fase.nome)}</h3>
    <div class="muted pequeno">${dataCurta(data)} · sessão ${s.numero}${s.descarga ? ' · semana de descarga' : ''}</div>
    <div class="porque">${esc(s.fase.esforco)}</div>
    <p class="pequeno" style="margin:10px 0">Aqueça 5 minutos (bicicleta ou caminhada) e faça uma série leve de cada exercício. Se correu hoje, deixe algumas horas entre os dois.</p>
    <form id="form-sessao">${s.itens.map((it) => it.suspenso ? `<div class="card ex"><b>${esc(it.nome)}</b><p class="pequeno" style="margin:6px 0">⚠️ Fora do treino desde ${dataCurta(it.desde)}, quando você marcou dor. Volte depois de avaliar com quem cuida de você.</p><button type="button" class="btn peq" data-acao="forca-liberar" data-ex="${it.id}" data-data="${data}">Já avaliei, liberar</button></div>`
    : `<div class="card ex"><div class="linha entre"><b>${esc(it.nome)}</b><span class="num ex-dose">${doseTxt(it)}</span></div>
      ${it.kg != null ? `<div class="pequeno muted">Sugestão: ${String(it.kg).replace('.', ',')} ${it.carga} (${esc(it.motivo)})</div>` : ''}
      <details><summary class="pequeno">Como fazer</summary><ol class="pequeno">${it.como.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>${it.video ? `<a class="pequeno" href="${it.video}" target="_blank" rel="noopener">▶ Ver vídeo no YouTube</a>` : ''}</details>
      <div class="grade2" style="margin-top:8px">${it.passo ? `<label class="campo">${esc(maiuscula(it.carga))}<input name="kg_${it.id}" inputmode="decimal" value="${it.kg != null ? String(it.kg).replace('.', ',') : ''}" placeholder="0"></label>` : '<span></span>'}
        <label class="campo">Como foi<select name="s_${it.id}"><option value="">—</option>${Object.entries(SENSACOES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div></div>`).join('')}
    <p class="ref">Dor durante o exercício é sinal para parar: marque "Senti dor" e ele sai das próximas sessões até você liberar.</p>
    <button class="btn prim cheio">Concluir sessão</button></form>`);
  const f = document.getElementById('form-sessao');
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(f.querySelector('button.prim'), async () => {
      const itens = {};
      for (const it of s.itens) {
        if (it.suspenso) continue;
        const txt = String(f[`kg_${it.id}`]?.value || '').trim().replace(',', '.'), kg = txt === '' ? null : Number(txt), sens = f[`s_${it.id}`].value || null;
        if (kg != null && !(kg >= 0 && kg <= 500)) throw new Error(`Carga inválida em ${it.nome}.`);
        if (sens || kg != null) itens[it.id] = { ...(kg != null ? { kg } : {}), ...(sens ? { sens } : {}), dose: doseTxt(it) };
      }
      if (!Object.keys(itens).length) throw new Error('Marque como foi pelo menos um exercício.');
      const { error } = await sb.from('corrida_forca').upsert({ user_id: S.sessao.user.id, data: data > hoje() ? hoje() : data, fase: s.fase.id, itens }, { onConflict: 'user_id,data' });
      if (error) throw error;
      await carregar(); fecharSheet(); render(); toast('Sessão de força salva. 💪');
    });
  });
}
// por enquanto só o treinador vê esta opção; para o aluno, só depois da triagem de lesões
function cardForcaPerfil(p) {
  if (!S.acesso?.admin && !p.forca) return '';
  const f = p.forca || {}, dias = f.dias || [0, 4], n = contagem(S.forca, hoje());
  const sel = (nome, v) => `<label class="campo">Dia<select name="${nome}">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<option value="${d}" ${d === v ? 'selected' : ''}>${DIAS_LONGOS[d]}</option>`).join('')}</select></label>`;
  return `<div class="card"><h2>Força</h2><form class="form" id="form-forca">
      <label class="toggle"><span>Musculação junto com a corrida</span><input type="checkbox" name="ativo" ${f.ativo ? 'checked' : ''}></label>
      <div class="grade2">${sel('d1', dias[0])}${sel('d2', dias[1])}</div>
      <label class="campo">Começar em<input type="date" name="inicio" value="${f.inicio || hoje()}"></label>
      <button class="btn prim">Salvar força</button></form>
    <p class="ref">${f.ativo ? `Fase atual: ${faseDe(n).nome}. ` : ''}Domingo e quinta deixam cerca de dois dias até os tiros e o longo. O Pace pula os 3 dias antes de prova ou teste e reduz na semana de descarga. Só você vê esta parte.</p></div>`;
}

// ---------- relatório do mês ----------
const desdeCarga = () => somarDias(hoje(), -120); // o app carrega 120 dias; mês cortado nessa ponta não entra
const relatorio = (mes) => relatorioMes({ mes, atividades: S.atividades, treinos: S.treinos, perfil: S.perfil, hoje: hoje() });
const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const horasMin = (s) => { const m = Math.round(s / 60); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
const diaMes = (iso) => `${dt(iso).getDate()}/${dt(iso).getMonth() + 1}`;

function cardMes() {
  const meses = mesesComRelatorio(S.atividades, desdeCarga());
  // nos primeiros dias do mês, o que interessa é o mês que fechou
  const m = Number(hoje().slice(8)) <= 7 && meses[0] === hoje().slice(0, 7) && meses[1] ? meses[1] : meses[0];
  const r = m && relatorio(m);
  if (!r) return '';
  return `<div class="card"><h2>Relatório do mês</h2>
    <div class="linha entre"><div><div style="font-weight:800;font-size:18px">${esc(maiuscula(r.titulo))}</div>
      <div class="muted pequeno">${br1(r.km)} km · ${r.corridas} corridas${r.notas ? ` · nota média ${r.notas.media}` : ''}${r.parcial ? ' · até agora' : ''}</div></div>
      <button class="btn prim" data-mes="${m}">Ver</button></div></div>`;
}

function sheetMes(mes) {
  const r = relatorio(mes);
  if (!r) return;
  const meses = mesesComRelatorio(S.atividades, desdeCarga()), i = meses.indexOf(mes);
  const nav = (m, txt, rot) => `<button class="btn peq" ${m ? `data-mes="${m}"` : 'disabled'} aria-label="${rot}">${txt}</button>`;
  const maxKm = Math.max(...r.semanas.map((x) => x.km), 1);
  const barras = r.semanas.map((x) => { const rot = x.de === x.ate ? diaMes(x.de) : `${dt(x.de).getDate()} a ${diaMes(x.ate)}`;
    return `<div class="mes-barra"><span>${rot}</span><div><i style="width:${(x.km / maxKm) * 100}%"></i></div><b class="num">${br1(x.km)}</b></div>`; }).join('');
  const num = (rot, val, sub = '') => `<div><div class="muted pequeno">${rot}</div><div class="mes-num">${val}</div>${sub ? `<div class="muted pequeno">${sub}</div>` : ''}</div>`;
  const f = r.fc;
  abrirSheet(`<div class="rel-mes">
    <div class="linha entre">${nav(meses[i + 1], '‹', 'Mês anterior')}<h3 style="text-align:center">${esc(maiuscula(r.titulo))}</h3>${nav(meses[i - 1], '›', 'Mês seguinte')}</div>
    ${r.parcial ? `<p class="muted pequeno" style="text-align:center;margin:4px 0 0">Até ${diaMes(r.fim)}; fecha no fim do mês.</p>` : ''}${r.desde ? `<p class="muted pequeno" style="text-align:center;margin:4px 0 0">Corridas no Pace desde ${diaMes(r.desde)}.</p>` : ''}
    ${r.resumo.length ? `<div class="card mes-resumo">${r.resumo.map((t) => `<p>${esc(t)}</p>`).join('')}</div>` : ''}
    <div class="card"><h2>Volume</h2><div class="grade2">
      ${num('Distância', `${br1(r.km)} km`, `${br1(r.kmSemana)} km por semana`)}
      ${num('Corridas', r.corridas, `${horasMin(r.tempo)} correndo · maior: ${br1(r.maior)} km`)}</div>
      <h4 class="mes-sub">Km por semana</h4><div class="mes-barras">${barras}</div>
      ${r.ant ? `<p class="ref">${esc(maiuscula(r.ant.nome))}: ${br1(r.ant.km)} km, ${br1(r.ant.kmSemana)} por semana${r.ant.desde ? ` (corridas no Pace desde ${diaMes(r.ant.desde)}; a média conta a partir daí)` : ''}.</p>` : ''}</div>
    <div class="card"><h2>Ritmo na mesma FC</h2>
      ${f ? `<div class="grade2">${num('Este mês', `${fmtPace(f.pace)}<small>/km</small>`, `${br1(f.km)} km em ${f.corridas} corridas${f.temp != null ? ` · ${f.temp} °C` : ''}`)}
        ${f.ant ? num(esc(maiuscula(r.ant.nome)), `${fmtPace(f.ant.pace)}<small>/km</small>`, `${br1(f.ant.km)} km em ${f.ant.corridas} corridas${f.ant.temp != null ? ` · ${f.ant.temp} °C` : ''}`) : num('Mês anterior', '—', 'sem dados suficientes')}</div>
        <p class="ref">Ritmo entre ${f.de} e ${f.ate} bpm, do 2º ao 6º km das corridas leves e longas. Mais rápido na mesma FC é sinal de base aeróbica melhorando. A temperatura é a do relógio, que marca acima da real por causa do pulso.</p>`
    : '<p class="muted pequeno" style="margin:0">Ainda sem dados suficientes neste mês: são precisos 4 km na faixa de FC, em pelo menos 2 corridas leves ou longas.</p>'}</div>
    ${r.notas ? `<div class="card"><h2>Notas</h2><div class="grade2">${num('Nota média', r.notas.media, `${r.notas.cumpridos} de ${r.notas.n} com 85 ou mais`)}
      ${r.plano ? num('Treinos do plano', `${r.plano.feitos} de ${r.plano.total}`, 'feitos') : ''}</div>
      <table class="mes-tab"><thead><tr><th>Treino</th><th>Corridas</th><th>Nota média</th></tr></thead><tbody>${r.notas.porTipo.map((t) => `<tr><td>${esc(maiuscula(t.nome))}</td><td class="num">${t.n}</td><td class="num"><b>${t.media}</b></td></tr>`).join('')}</tbody></table></div>` : ''}
    ${r.meta ? `<div class="card"><h2>Rumo à meta · ${esc(r.meta.nome)}</h2><div class="grade2">${num('Previsto hoje', fmtTempo(r.meta.previsto), `VDOT ${br1(S.perfil.vdot)}`)}
      ${num('Meta', r.meta.alvo ? fmtTempo(r.meta.alvo) : '—', r.meta.alvo ? (r.meta.falta ? `faltam ${fmtDif(r.meta.falta)}` : 'já no alcance') : 'defina no Perfil')}</div></div>` : ''}
  </div>`);
  $sheet.querySelector('.painel').scrollTop = 0;
}

function telaFeedbacks() {
  const itens = S.atividades.map((a) => {
    const t = S.treinos.find((x) => x.id === a.treino_id);
    const d = dt(a.data);
    return `<div class="item" data-atividade="${a.id}">
      <div class="data"><span>${DIAS[d.getDay()]}</span><b>${d.getDate()}</b><span class="mes">${MESES[d.getMonth()]}</span></div>
      <div class="corpo"><div class="tit">${esc(t?.titulo || a.nome || 'Corrida')}</div>
        <div class="muted pequeno">${km(a.distancia_m)} km · ${fmtPace(a.pace_s_km)}/km${a.fc_media ? ` · ${a.fc_media} bpm` : ''}</div>
        <div class="pequeno" style="margin-top:2px">${a.fb && !a.fb.visto_em ? '<span class="nova">nova</span> ' : ''}${esc(a.fb?.resumo || '')}</div></div>
      ${notaBadge(a.fb?.nota, true)}
    </div>`;
  }).join('');
  const envio = conectado() ? `<div class="card"><h2>Corridas anteriores</h2>
      <p class="muted pequeno" style="margin:0 0 10px">O Garmin só repassa as corridas feitas depois da conexão. Para as anteriores: no Garmin Connect (navegador), abra a corrida → ⚙ → <b>Exportar original</b>, e envie aqui os arquivos baixados. Pode marcar vários de uma vez.</p>
      <label class="upload"><input type="file" multiple accept=".fit,.zip,.gz,.gpx,.tcx,application/zip,application/octet-stream" data-upload-icu><b>📤 Enviar corridas do Garmin</b><span>arquivos .zip ou .fit · vão para o Intervals.icu e voltam com feedback</span></label>
    </div>` : '';
  return `<header class="topo"><div><h1>Feedbacks</h1><div class="sub">${S.atividades.length} corridas nos últimos 4 meses</div></div>
    ${conectado() ? '<button class="btn peq" data-acao="sync">↻</button>' : ''}</header>
  <main class="tela-feedbacks">${cardMes()}${envio}<div class="lista lista-feedbacks">${itens || '<div class="card vazio">Nenhuma corrida sincronizada ainda.<br>Depois de correr, o relógio sincroniza com o Garmin Connect e o feedback aparece aqui em até 30 minutos (ou toque em ↻).</div>'}</div></main>`;
}

function telaPerfil() {
  const p = S.perfil;
  const z = zonasComLimiar(zonasDePace(Number(p.vdot)), p, hoje()).z;
  const st = p.semana_tipo || {};
  const opc = (dia) => ['', 'leve', 'tiros', 'limiar', 'longo'].map((t) => `<option value="${t}" ${st[dia] === t || (!st[dia] && !t) ? 'selected' : ''}>${t ? TIPOS[t].nome : 'Descanso'}</option>`).join('');
  return `<header class="topo"><div><h1>Perfil</h1><div class="sub">${esc(S.sessao.user.email)}</div></div></header>
  <main class="tela-perfil">
    <div class="card"><h2>Conexão Garmin (via Intervals.icu)</h2>
      ${conectado() ? `<div class="conectado">✓ Conectado como ${esc(p.intervals_nome || p.intervals_athlete_id)} (${esc(p.intervals_athlete_id)})</div>
        <p class="ref">Os treinos guiados por FC vão para o relógio com alvo na <b>zona 2 de FC</b> configurada no Garmin e no Intervals.icu.</p>
        <label class="toggle" style="margin-top:12px"><span>Enviar treinos automaticamente (próximos 7 dias)</span><input type="checkbox" id="envio_auto" ${p.envio_auto ? 'checked' : ''}></label>
        <div class="acoes"><button class="btn peq" data-acao="sync">↻ Sincronizar agora</button><button class="btn peq perigo" data-acao="desconectar">Desconectar</button></div>`
      : `<ol class="passos-con">
          <li>Crie uma conta grátis em <a href="https://intervals.icu" target="_blank" rel="noopener">intervals.icu</a>.</li>
          <li>Vá em <b>Configurações → Conexões → Garmin Connect</b>, conecte sua conta Garmin e marque <b>Baixar atividades</b> e <b>Enviar treinos planejados</b>.<br><span class="pequeno">No site, em inglês: Settings → Connections → Garmin Connect; marque “Download activities” e “Upload planned workouts”.</span></li>
          <li>Vá em <b>Configurações → Configurações de desenvolvedor</b>, gere a <b>chave de API</b> e copie o <b>ID do atleta</b> (algo como i123456).<br><span class="pequeno">No site, em inglês: Settings → Developer Settings; “API Key” e “Athlete ID”.</span></li>
          <li>Cole os dois aqui:</li>
        </ol>
        <form class="form" id="form-icu" style="margin-top:12px">
          <label class="campo">ID do atleta<input name="athlete_id" placeholder="i123456" autocomplete="off"></label>
          <label class="campo">Chave de API<input name="api_key" type="password" autocomplete="off" required></label>
          <button class="btn prim">Conectar</button>
        </form>`}
    </div>

    ${cardVdot(p, z)}

    ${cardNotificacoes()}

    ${cardZonasPerfil(p)}

    ${cardProvaAlvo(p)}

    ${cardFc(p)}

    ${cardCalor(p)}

    ${cardForcaPerfil(p)}

    <div class="card"><h2>Semana de treino</h2>
      <form class="form" id="form-semana">
        ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="campo" style="grid-template-columns:110px 1fr;align-items:center">${DIAS_LONGOS[d]}<select name="d${d}">${opc(String(d))}</select></label>`).join('')}
        <button class="btn prim">Salvar semana</button>
      </form>
      <p class="ref">Vale para os próximos blocos gerados. Evite tiros e limiar em dias seguidos.</p>
    </div>

    <div class="card"><h2>Seu nome</h2>
      <form class="form" id="form-nome"><label class="campo">Como o app chama você<input name="nome" value="${esc(p.nome || '')}"></label><button class="btn">Salvar nome</button></form>
    </div>

    <div class="card"><h2>Trocar senha</h2>
      <form class="form" id="form-senha">
        <label class="campo">Nova senha<input name="senha" type="password" autocomplete="new-password" minlength="8" required></label>
        <label class="campo">Repita a nova senha<input name="senha2" type="password" autocomplete="new-password" minlength="8" required></label>
        <button class="btn">Salvar nova senha</button>
      </form>
    </div>

    ${S.acesso?.admin ? '<div class="card"><h2>Cópia de segurança</h2><div id="copia-situacao" class="pequeno muted">Carregando…</div></div>' : ''}

    ${S.acesso?.admin ? '<div class="card" id="card-alunos"><h2>Alunos</h2><p class="muted pequeno" style="margin:0">Carregando…</p></div>' : ''}

    <p class="ref" style="text-align:center"><a href="privacidade.html">Política de privacidade</a></p>
    <button class="btn cheio perigo" data-acao="sair">Sair</button>
  </main>`;
}

// ---------- alunos (só o treinador) ----------
async function atualizarCardAlunos(dados) {
  const el = document.getElementById('card-alunos');
  if (!el) return;
  const d = dados || await api('alunos_listar');
  const ORIGEM = { hotmart: 'Hotmart', direto: 'Direto' };
  const linhas = d.alunos.map((a) => `<div class="linha entre" style="gap:8px;padding:8px 0;border-top:1px solid var(--linha)">
      <div style="min-width:0"><b>${esc(a.nome || a.email)}</b><div class="muted pequeno" style="overflow-wrap:anywhere">${a.nome ? esc(a.email) + ' · ' : ''}${ORIGEM[a.origem] || a.origem} · ${a.tem_conta ? 'conta criada' : 'ainda sem conta'}</div></div>
      <div class="linha" style="gap:6px;flex-shrink:0">${a.tem_conta ? `<button class="btn peq" data-acao="aluno-senha" data-email="${esc(a.email)}" title="Senha provisória">🔑</button>` : ''}<button class="btn peq ${a.status === 'ativo' ? '' : 'perigo'}" data-acao="aluno-status" data-email="${esc(a.email)}" data-status="${a.status === 'ativo' ? 'pausado' : 'ativo'}">${a.status === 'ativo' ? '✓ Ativo' : 'Pausado'}</button></div>
    </div>`).join('');
  el.innerHTML = `<h2>Alunos</h2>
    <p class="muted pequeno" style="margin:0 0 8px">${d.alunos.filter((a) => a.status === 'ativo').length} ativo(s). Toque em Ativo/Pausado para mudar; 🔑 gera uma senha provisória para quem esqueceu.</p>
    ${linhas || '<p class="muted pequeno">Nenhum aluno ainda.</p>'}
    <form class="form" id="form-aluno" style="margin-top:12px">
      <label class="campo">Liberar aluno (combinado direto com você)<input name="email" type="email" placeholder="e-mail do aluno" required></label>
      <label class="campo">Nome (opcional)<input name="nome"></label>
      <button class="btn prim">Liberar acesso</button>
    </form>
    <p class="ref">Depois de liberar, mande ao aluno o link do Pace: ele toca em “Primeiro acesso? Criar conta” e usa esse e-mail.</p>
    <details style="margin-top:12px"><summary><b>Hotmart</b> ${d.hotmart_configurado ? '<span class="conectado" style="display:inline">✓ conectada</span>' : '· não conectada'}</summary>
      <p class="pequeno">Na Hotmart: <b>Ferramentas → Webhook (API e notificações) → Cadastrar webhook</b>. Versão 2.0, produto do Pace, eventos: compra aprovada, compra completa, cancelada, reembolsada, chargeback, protesto, expirada e cancelamento de assinatura. URL:</p>
      <input readonly value="${esc(d.webhook_url)}" style="width:100%;padding:10px;border-radius:10px;border:1px solid var(--linha);background:var(--bg2);color:var(--tx);font-size:13px" onclick="this.select()">
      <form class="form" id="form-hotmart" style="margin-top:8px"><label class="campo">Hottok (na mesma tela da Hotmart)<input name="hottok" type="password" autocomplete="off" required></label><button class="btn">Salvar Hottok</button></form>
      <p class="ref">Com isso, quem compra é liberado na hora; cancelamento, reembolso ou chargeback pausam o acesso.</p>
    </details>`;
  const fa = document.getElementById('form-aluno');
  fa.addEventListener('submit', (e) => { e.preventDefault(); comCarga(fa.querySelector('button'), async () => { await atualizarCardAlunos(await api('aluno_salvar', { email: fa.email.value, nome: fa.nome.value, status: 'ativo' })); toast('Aluno liberado.'); }); });
  const fh = document.getElementById('form-hotmart');
  fh.addEventListener('submit', (e) => { e.preventDefault(); comCarga(fh.querySelector('button'), async () => { await atualizarCardAlunos(await api('hotmart_salvar', { hottok: fh.hottok.value })); toast('Hotmart conectada.'); }); });
}

// ---------- notificações ----------
const suportaPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const ehIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function nomeDispositivo() {
  const u = navigator.userAgent;
  return /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iPhone/iPad' : /Windows/.test(u) ? 'PC (Windows)' : /Mac/.test(u) ? 'Mac' : 'Navegador';
}
const b64u8 = (b) => { const p = '='.repeat((4 - (b.length % 4)) % 4); const r = atob((b + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };
async function inscricaoAtual() {
  if (!suportaPush()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
async function ativarPush() {
  if (!suportaPush()) throw new Error('Este navegador não aceita notificações.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notificações bloqueadas. Libere as notificações deste site nas configurações do navegador e tente de novo.');
  const reg = await navigator.serviceWorker.register('sw.js');
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u8(VAPID_PUBLICO) });
  const j = sub.toJSON();
  const { error } = await sb.from('corrida_push').upsert({ user_id: S.sessao.user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, dispositivo: nomeDispositivo() }, { onConflict: 'endpoint' });
  if (error) throw error;
}
async function desativarPush() {
  const sub = await inscricaoAtual();
  if (sub) { await sb.from('corrida_push').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
}
async function atualizarCardPush() {
  const el = document.getElementById('push-estado');
  if (!el) return;
  if (!suportaPush()) {
    el.innerHTML = ehIos() && !instalado()
      ? '<p class="muted pequeno" style="margin:0">No iPhone, as notificações só funcionam com o Pace instalado: abra este site no <b>Safari</b> → <b>Compartilhar</b> → <b>Adicionar à Tela de Início</b>. Depois abra pelo ícone e ative aqui.</p>'
      : '<p class="muted pequeno" style="margin:0">Este navegador não aceita notificações. Use o Chrome, Edge ou Firefox.</p>';
    return;
  }
  const sub = await inscricaoAtual();
  const { data: lista } = await sb.from('corrida_push').select('id, dispositivo, endpoint, created_at').order('created_at');
  const ativo = sub && (lista || []).some((x) => x.endpoint === sub.endpoint);
  const perm = Notification.permission;
  // último aviso que o servidor conseguiu entregar ao serviço de notificações (Google, Apple ou Mozilla)
  const ultAviso = S.atividades.filter((a) => a.fb?.notificado_em).sort((x, y) => y.fb.notificado_em.localeCompare(x.fb.notificado_em))[0];
  const avisoTxt = ultAviso ? `<p class="muted pequeno" style="margin:6px 0 0">Último aviso enviado: ${new Date(ultAviso.fb.notificado_em).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} (${esc(analiseDe(ultAviso)?.titulo || ultAviso.nome || 'corrida')}).</p>` : '';
  el.innerHTML = `${ativo ? '<div class="conectado">✓ Ativadas neste aparelho</div>' : perm === 'denied' ? '<p class="pequeno" style="color:var(--erro);margin:0">Notificações bloqueadas neste navegador. Libere nas configurações do site (ícone de cadeado ao lado do endereço) e volte aqui.</p>' : ''}
    ${(lista || []).length ? `<p class="muted pequeno" style="margin:8px 0 0">Recebendo em: ${(lista || []).map((x) => esc(x.dispositivo || 'aparelho')).join(', ')}</p>` : ''}
    ${(lista || []).length ? avisoTxt : ''}
    ${!ativo && (lista || []).length ? '<p class="muted pequeno" style="margin:6px 0 0">Para testar, abra o Pace no aparelho que recebe: lá aparece o botão de notificação de teste.</p>' : ''}
    <div class="acoes">
      ${ativo ? '<button class="btn peq" data-acao="push-teste">Enviar notificação de teste</button><button class="btn peq perigo" data-acao="push-desativar">Desativar neste aparelho</button>'
        : perm === 'denied' ? '' : '<button class="btn prim" data-acao="push-ativar">🔔 Ativar notificações neste aparelho</button>'}
    </div>`;
}
function cardNotificacoes() {
  return `<div class="card"><h2>Notificações</h2>
    <p class="muted pequeno" style="margin:0 0 10px">Quando uma corrida chega do relógio, você recebe um aviso com a nota e o resumo; ao tocar, abre a análise completa. Ative em cada aparelho que quiser (celular e PC).</p>
    <div id="push-estado"><p class="muted pequeno">Verificando…</p></div>
  </div>`;
}

function cardZonasPerfil(p) {
  const zs = p.zonas_fc || [];
  const z2 = zs.find((z) => z.zona === 2);
  const dif = z2?.max && z2.max !== (p.fc_z2_max || 142);
  return `<div class="card"><h2>Zonas de FC</h2>
    ${zs.length ? `<div class="zonas">${zs.map((z) => `<div class="zona"><span>Zona ${z.zona}</span><b>${z.min}${z.max ? `–${z.max}` : '+'} bpm</b></div>`).join('')}</div>` : '<p class="muted pequeno" style="margin:0">Suba um print de "Tempo em zonas FC" de qualquer corrida para registrar suas zonas.</p>'}
    ${dif ? `<div class="ajuste" style="margin-top:12px">⚠️ No Garmin a sua zona 2 vai até <b>${z2.max} bpm</b>, mas o teto usado na plataforma é <b>${p.fc_z2_max || 142} bpm</b>. O relógio alerta pela zona do Garmin. Escolha um dos dois para ficarem iguais:</div>
      <div class="acoes"><button class="btn peq" data-z2="${z2.max}">Usar ${z2.max} bpm na plataforma</button></div>
      <p class="ref">Ou mantenha ${p.fc_z2_max || 142} bpm e ajuste a zona 2 no Garmin Connect (Dispositivo → Configurações do usuário → Zonas de frequência cardíaca).</p>` : ''}
    ${zs.length ? '<p class="ref">Use as mesmas zonas no Garmin Connect e no Intervals.icu, para que relógio, plataforma e Foco de carga falem a mesma língua. Teto da zona 2 = primeiro limiar (VT1); Sitko et al., IJSPP 2025; Esteve-Lanao et al., Sports 2026.</p>' : ''}
  </div>`;
}

function extrasHtml(a) {
  const x = a.extras || {};
  const it = (rot, v) => (v == null || v === '' ? '' : `<div class="zona"><span>${rot}</span><b>${v}</b></div>`);
  const grade = [
    it('Temperatura', x.temp_media != null ? `${Math.round(x.temp_media)} °C${x.temp_max != null ? ` (máx. ${Math.round(x.temp_max)})` : ''}` : null),
    it('Elevação', x.elev_ganho != null ? `+${Math.round(x.elev_ganho)} m` : null),
    it('Cadência', x.cadencia_spm ? `${x.cadencia_spm} ppm` : null),
    it('Passada', x.passada_m ? `${br1(x.passada_m).replace(',0', '')} m` : null),
    it('Ritmo ajustado ao relevo', x.gap_pace ? `${fmtPace(x.gap_pace)}/km` : null),
    it('Carga (Intervals)', x.carga ?? null),
    it('Recuperação da FC', x.recuperacao_fc ? `−${x.recuperacao_fc} bpm em 1 min` : null),
    it('Calorias', x.calorias ? `${x.calorias} kcal` : null),
  ].join('');
  const met = x.metades?.length === 2 ? `<h4 style="margin:16px 0 6px">1ª metade × 2ª metade</h4>
    <table class="reps"><thead><tr><th></th><th>Pace</th><th>FC média</th></tr></thead><tbody>
      ${x.metades.map((m, i) => `<tr><td>${i + 1}ª</td><td>${fmtPace(m.pace)}/km</td><td>${m.fc} bpm</td></tr>`).join('')}
    </tbody></table>` : '';
  const voltas = (a.intervalos || []).filter((i) => i.tipo === 'WORK' && i.dist_m > 300 && i.pace_s_km);
  const parciais = voltas.length >= 2 && !(a.fb?.detalhes?.reps?.length) ? `<h4 style="margin:16px 0 6px">Parciais</h4>
    <div class="scroll"><table class="reps"><thead><tr><th>#</th><th>Dist.</th><th>Pace</th><th>FC</th><th>FC máx.</th></tr></thead><tbody>
      ${voltas.map((v, i) => `<tr><td>${i + 1}</td><td>${(v.dist_m / 1000).toFixed(2).replace('.', ',')} km</td><td>${fmtPace(v.pace_s_km)}</td><td>${v.fc_media ?? '—'}</td><td>${v.fc_max ?? '—'}</td></tr>`).join('')}
    </tbody></table></div>` : '';
  return (grade ? `<div class="grade2" style="margin-top:8px">${grade}</div>` : '') + met + parciais;
}

function zonasHtml(a) {
  const reg = a.extras?.zonas?.length ? { zonas: a.extras.zonas } : S.zonas.find((z) => z.atividade_id === a.id) || S.zonas.find((z) => !z.atividade_id && z.data === a.data);
  if (!reg) return `<label class="upload" style="margin-top:12px"><input type="file" accept="image/*" data-print="zonas"><b>📷 Adicionar print das zonas de FC</b><span>Garmin Connect › corrida › Gráficos</span></label>`;
  const cores = ['#9aa4b4', '#6fb3ff', '#3ccf8e', '#ffb547', '#ff5d6c'];
  const zs = reg.zonas || [];
  const acima = zs.filter((z) => z.zona >= 3).reduce((s, z) => s + (z.pct || 0), 0);
  return `<h4 style="margin:16px 0 6px">Tempo em zonas de FC</h4>
    <div class="zonas-barra">${zs.map((z) => `<i style="width:${z.pct || 0}%;background:${cores[z.zona - 1]}" title="Zona ${z.zona}"></i>`).join('')}</div>
    <div class="zonas" style="margin-top:8px">${zs.slice().reverse().map((z) => `<div class="zona"><span><b style="color:${cores[z.zona - 1]}">●</b> Zona ${z.zona} · ${z.min}${z.max ? `–${z.max}` : '+'}</span><b>${z.tempo_s != null ? fmtTempo(z.tempo_s) : '—'} · ${z.pct ?? '—'}%</b></div>`).join('')}</div>
    ${a.fb?.detalhes?.pct_acima_z2 != null ? '' : `<p class="pequeno" style="margin:8px 0 0">${acima > 25 ? `⚠️ ${acima}% do tempo acima da zona 2: boa parte da corrida contou como aeróbico alto no Garmin.` : `✅ ${100 - acima}% do tempo nas zonas 1–2.`}</p>`}`;
}

// ---------- sheets ----------
// Detalhes abrem por cima da tela inicial. Para voltar: botão "‹ Voltar" (ou ✕), botão/gesto
// "voltar" do celular, arrastar o painel para baixo, tecla Esc ou tocar fora do painel.
let ignorarPop = false;
function abrirSheet(html) {
  const jaAberto = !$sheet.hidden;
  $sheet.innerHTML = `<div class="painel"><div class="sheet-topo"><button type="button" class="sheet-voltar" data-fechar aria-label="Voltar para a tela inicial">‹ Voltar</button><div class="alca" aria-hidden="true"></div><button type="button" class="sheet-x" data-fechar aria-label="Fechar">✕</button></div>${html}</div>`;
  $sheet.hidden = false;
  document.body.classList.add('sheet-aberto');
  if (!jaAberto) history.pushState({ paceSheet: 1 }, '');
}
function fecharSheet() {
  if ($sheet.hidden) return;
  $sheet.hidden = true; $sheet.innerHTML = '';
  document.body.classList.remove('sheet-aberto');
  if (history.state?.paceSheet) { ignorarPop = true; history.back(); }
}
window.addEventListener('popstate', () => {
  if (ignorarPop) { ignorarPop = false; return; }
  if (!$sheet.hidden) { $sheet.hidden = true; $sheet.innerHTML = ''; document.body.classList.remove('sheet-aberto'); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharSheet(); });
$sheet.addEventListener('click', (e) => { if (e.target === $sheet || e.target.closest('[data-fechar]')) fecharSheet(); });
// arrastar para baixo (pela barra do topo) fecha
let arrasto = null;
$sheet.addEventListener('touchstart', (e) => {
  const topo = e.target.closest('.sheet-topo'); const painel = $sheet.querySelector('.painel');
  if (!topo || !painel || e.target.closest('button')) return;
  arrasto = { y0: e.touches[0].clientY, dy: 0, painel };
}, { passive: true });
$sheet.addEventListener('touchmove', (e) => {
  if (!arrasto) return;
  arrasto.dy = Math.max(0, e.touches[0].clientY - arrasto.y0);
  arrasto.painel.style.transform = `translateY(${arrasto.dy}px)`;
}, { passive: true });
$sheet.addEventListener('touchend', () => {
  if (!arrasto) return;
  const { dy, painel } = arrasto; arrasto = null;
  if (dy > 90) fecharSheet(); else { painel.style.transition = 'transform .18s'; painel.style.transform = ''; setTimeout(() => { painel.style.transition = ''; }, 200); }
});

function sheetTreino(id) {
  const t = S.treinos.find((x) => x.id === id);
  if (!t) return;
  const at = atividadeDoTreino(t.id);
  abrirSheet(`<div class="linha entre">${chipTipo(t.tipo)}<span class="st st-${t.status}">${statusTxt(t)}</span></div>
    <h3 style="margin:10px 0 2px;font-size:24px">${esc(t.titulo)}</h3>
    <div class="muted pequeno">${dataCurta(t.data)}${t.distancia_m ? ` · ~${km(t.distancia_m)} km` : ''}${t.descricao ? ` · ${esc(t.descricao)}` : ''}</div>
    ${calorHtml(t)}
    ${passosHtml(estruturaTela(t), t.tipo)}
    ${t.ajuste ? `<div class="ajuste">🔁 <b>Ajuste desta semana:</b> ${esc(t.ajuste)}</div>` : ''}
    ${t.porque ? `<div class="porque"><b>Por quê:</b> ${esc(t.porque)}</div>` : ''}
    ${t.referencia ? `<div class="ref">📚 ${esc(t.referencia)}</div>` : ''}
    ${t.erro_envio ? `<div class="pequeno" style="color:var(--erro);margin-top:8px">⚠️ ${esc(t.erro_envio)}</div>` : ''}
    ${at ? `<button class="btn cheio" style="margin-top:12px" data-atividade="${at.id}">Ver feedback (${at.fb?.nota ?? '—'})</button>` : ''}
    <div class="acoes">
      ${conectado() && t.status !== 'realizado' ? `<button class="btn prim" data-enviar="${t.id}">${t.intervals_event_id ? '↻ Reenviar' : '⌚ Enviar ao Garmin'}</button>` : ''}
      <label class="btn peq" style="position:relative">📅 Mover<input type="date" value="${t.data}" data-mover="${t.id}" style="position:absolute;inset:0;opacity:0"></label>
      <button class="btn peq perigo" data-excluir="${t.id}">Excluir</button>
    </div>`);
}

// esforço medido pelos dados (FC, ritmo, quebra), contra o normal do próprio corredor
function esforcoHtml(fb) {
  const e = fb?.detalhes?.esforco;
  if (!e || e.nota == null) return ''; // sem comparação ainda: a análise já explica
  const cor = { muito_acima: 'var(--erro)', acima: 'var(--alerta)', normal: 'var(--ok)', abaixo: 'var(--info)' }[e.nivel];
  return `<h4 class="titulo-sec">Esforço medido</h4>${e.nota != null ? `<div class="esf" role="img" aria-label="Esforço ${br1(e.nota)} de 10; 5 é o seu normal"><i style="left:${e.nota * 10}%;background:${cor}"></i></div><div class="linha entre pequeno muted"><span>mais leve</span><span>seu normal</span><span>mais pesado</span></div>` : ''}
    <p class="ref">Calculado pela FC, pelo ritmo e pela quebra; a nota marcada no relógio não entra. ${OBSERVACAO ? 'Em observação: ainda não muda os treinos. ' : ''}Com FC do pulso, os tiros têm mais erro; a cinta peitoral melhora.</p>`;
}

// conferência km a km: o que o treino pedia, o que foi feito e se a nota bate (conta independente da do feedback)
function conferenciaHtml(a) {
  const t = S.treinos.find((x) => x.id === a.treino_id) || null;
  const c = conferir({ atividade: a, treino: t, fb: a.fb, treinos: S.treinos });
  if (!t && c.ok) return '';
  const sel = { true: '<span class="s-alvo">✓</span>', false: '<span class="s-lento">fora</span>', null: '—' };
  return `<h4 class="titulo-sec">Conferência</h4>
    ${c.ok ? '<p class="pequeno" style="margin:0">✅ Treino pedido, corrida e nota conferidos: tudo bate.</p>' : c.avisos.map((x) => `<div class="ponto-fb"><span class="ic">🔎</span><span>${esc(x)}</span></div>`).join('')}
    ${c.linhas.length ? `<details class="conferencia" style="margin-top:8px"><summary class="pequeno">Ver volta a volta</summary><table class="reps"><thead><tr><th>km</th><th>Pedido</th><th>Pace</th><th>FC</th><th></th></tr></thead><tbody>
      ${c.linhas.map((l) => `<tr><td>${br1(l.km)}</td><td>${esc(l.pedido)}</td><td>${fmtPace(l.pace)}</td><td>${l.fc ?? '—'}</td><td>${sel[l.ok]}</td></tr>`).join('')}</tbody></table></details>` : ''}`;
}

function sheetAtividade(id) {
  const a = S.atividades.find((x) => x.id === id);
  if (!a) return;
  const fb = a.fb || {};
  const t = S.treinos.find((x) => x.id === a.treino_id);
  const reps = fb.detalhes?.reps || [];
  const ic = { ok: '✅', alerta: '⚠️', info: 'ℹ️' };
  const stTxt = { alvo: 'no alvo', rapido: 'rápido', lento: 'lento' };
  const vs = fb.detalhes?.vdot_sugerido;
  marcarVisto(a);
  abrirSheet(`<div class="linha">${notaBadge(fb.nota)}<div><div style="font-weight:800;font-size:18px">${esc(fb.resumo || a.nome || 'Corrida')}</div>
      <div class="muted pequeno">${dataCurta(a.data)}${t ? ` · ${esc(t.titulo)}` : ''}</div></div></div>
    <div class="grade2" style="margin-top:14px">
      <div class="zona"><span>Distância</span><b>${(a.distancia_m / 1000).toFixed(2).replace('.', ',')} km</b></div>
      <div class="zona"><span>Tempo</span><b>${fmtTempo(a.tempo_mov_s)}</b></div>
      <div class="zona"><span>Pace</span><b>${fmtPace(a.pace_s_km)}/km</b></div>
      <div class="zona"><span>FC média</span><b>${a.fc_media ?? '—'}${a.fc_max ? ` / ${a.fc_max}` : ''}</b></div>
    </div>
    ${analiseHtml(analiseDe(a), true)}${(fb.pontos || []).length ? '<h4 class="titulo-sec">Pontos do treino</h4>' : ''}
    <div class="pontos">${(fb.pontos || []).map((p) => `<div class="ponto-fb"><span class="ic">${ic[p.tipo] || '•'}</span><span>${esc(p.texto)}</span></div>`).join('')}</div>
    ${reps.length ? `<table class="reps"><thead><tr><th>#</th><th>Dist.</th><th>Tempo</th><th>Pace</th><th>FC</th><th></th></tr></thead><tbody>
      ${reps.map((r) => `<tr><td>${r.n}</td><td>${r.dist_m} m</td><td>${fmtTempo(r.tempo_s)}</td><td>${fmtPace(r.pace)}</td><td>${r.fc ?? '—'}</td><td class="s-${r.status}">${stTxt[r.status]}</td></tr>`).join('')}
      </tbody></table><div class="ref">Faixa-alvo: ${fmtPace(fb.detalhes.alvo.min)}–${fmtPace(fb.detalhes.alvo.max)}/km${fb.detalhes.alvo.max_calor ? ` · com o calor, até ${fmtPace(fb.detalhes.alvo.max_calor)}/km` : ''}</div>` : ''}
    ${esforcoHtml(fb)}
    ${conferenciaHtml(a)}
    ${a.desacoplamento != null ? `<div class="zona" style="margin-top:8px"><span>Desacoplamento (ritmo × FC)</span><b style="color:${a.desacoplamento < 5 ? 'var(--ok)' : a.desacoplamento <= 10 ? 'var(--alerta)' : 'var(--erro)'}">${br1(a.desacoplamento)}%</b></div>` : ''}
    ${extrasHtml(a)}
    ${zonasHtml(a)}
    ${fb.sugestao ? `<div class="sugestao" style="margin-top:14px">💡 <b>Próximo passo:</b> ${esc(fb.sugestao)}</div>` : ''}
    ${vs && vs > Number(S.perfil.vdot) && S.perfil.vdot_auto === false ? `<button class="btn prim cheio" style="margin-top:12px" data-vdot="${vs}">Atualizar VDOT para ${br1(vs)}</button>` : ''}
    <div class="ref" style="margin-top:12px"><a href="https://intervals.icu/activities/${esc(a.intervals_activity_id)}" target="_blank" rel="noopener">Abrir no Intervals.icu ↗</a></div>`);
}

function sheetNovoBloco() {
  const ult = S.treinos.reduce((m, t) => Math.max(m, t.bloco || 0), 0);
  abrirSheet(`<h3 style="font-size:22px;margin-bottom:6px">Gerar bloco de 4 semanas</h3>
    <p class="muted pequeno" style="margin-top:0">3 semanas de progressão + 1 de descarga, com paces do VDOT ${br1(S.perfil.vdot)}. A semana segue o que está no Perfil.</p>
    <form class="form" id="form-bloco">
      <div class="grade2">
        <label class="campo">Começa em (segunda)<input type="date" name="inicio" value="${proxSegunda()}" required></label>
        <label class="campo">Nº do bloco<input name="bloco" value="${ult + 1}" inputmode="numeric"></label>
      </div>
      <label class="toggle pequeno"><span>Substituir treinos planejados a partir dessa data</span><input type="checkbox" name="subst" checked></label>
      <div id="previa"></div>
      <button class="btn prim">Criar bloco</button>
    </form>`);
  const f = document.getElementById('form-bloco');
  const previa = () => {
    const ts = gerarBloco({ vdot: Number(S.perfil.vdot), inicioSegunda: segundaDe(f.inicio.value || proxSegunda()), bloco: Number(f.bloco.value) || 1, semanaTipo: S.perfil.semana_tipo, tetoFc: S.perfil.fc_teto_longo, fcZ2: fcZ2(), carga: cargaRecente(), prova: provaDoPerfil(S.perfil), teste: testeDoBloco(S.perfil, f.inicio.value || proxSegunda()) });
    document.getElementById('previa').innerHTML = `<div class="lista" style="max-height:260px;overflow:auto">${ts.map((t) => `<div class="linha entre pequeno" style="padding:6px 2px;border-bottom:1px solid var(--linha)"><span>${dataCurta(t.data)}</span><span>${chipTipo(t.tipo)}</span><b style="flex:1;text-align:right">${esc(t.titulo)}</b></div>`).join('')}</div>`;
    return ts;
  };
  previa();
  f.addEventListener('input', previa);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(f.querySelector('button.prim'), async () => {
      const ts = previa();
      const inicio = ts[0]?.data;
      if (f.subst.checked && inicio) {
        const velhos = S.treinos.filter((t) => t.data >= inicio && ['planejado', 'enviado'].includes(t.status)).map((t) => t.id);
        if (velhos.length) {
          if (conectado()) await api('excluir', { ids: velhos });
          else await sb.from('corrida_treinos').delete().in('id', velhos);
        }
      }
      const { data: novos, error } = await sb.from('corrida_treinos').insert(ts.map((t) => ({ ...t, user_id: S.sessao.user.id }))).select('id, data');
      if (error) throw error;
      if (conectado() && S.perfil.envio_auto) {
        const ate = somarDias(hoje(), 7);
        const ids = novos.filter((n) => n.data >= hoje() && n.data <= ate).map((n) => n.id);
        if (ids.length) await api('enviar', { ids });
      }
      await carregar();
      await adaptarProximos();
      fecharSheet(); S.aba = 'plano'; render();
      toast(`Bloco criado: ${novos.length} treinos.`);
    });
  });
}

function sheetProva(avulso = false) {
  abrirSheet(`<h3 style="font-size:22px">${avulso ? 'Treino avulso' : 'Prova ou teste'}</h3>
    <form class="form" id="form-prova" style="margin-top:12px">
      <label class="campo">Data<input type="date" name="data" value="${hoje()}" required></label>
      ${avulso ? `<label class="campo">Tipo<select name="tipo">${['leve', 'longo'].map((t) => `<option value="${t}">${TIPOS[t].nome}</option>`).join('')}</select></label>` : ''}
      <label class="campo">Distância (km)<input name="km" value="5" inputmode="decimal" required></label>
      <label class="campo">Título<input name="titulo" value="${avulso ? '' : 'Prova 5 km'}" placeholder="${avulso ? 'Leve 6 km' : ''}"></label>
      <button class="btn prim">Adicionar</button>
    </form>`);
  const f = document.getElementById('form-prova');
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(f.querySelector('button'), async () => {
      const dist = Math.round(Number(String(f.km.value).replace(',', '.')) * 1000);
      const z = zonasDePace(Number(S.perfil.vdot));
      const tipo = avulso ? f.tipo.value : 'prova';
      const passo = tipo === 'prova' ? { dist_m: dist, zona: 'P', nota: 'esforço máximo — aqueça 15 min antes' } : { dist_m: dist, zona: 'E', min: z.E.min, max: z.E.max };
      const titulo = f.titulo.value.trim() || (tipo === 'prova' ? `Prova ${km(dist)} km` : `${TIPOS[tipo].nome} ${km(dist)} km`);
      const { error } = await sb.from('corrida_treinos').insert({
        user_id: S.sessao.user.id, data: f.data.value, tipo, titulo, distancia_m: dist,
        estrutura: [{ secao: tipo === 'prova' ? 'Prova' : 'Corrida', reps: 1, passos: [passo] }],
        porque: tipo === 'prova' ? 'Prova ou teste: mede seu VDOT real e recalibra todos os paces do plano.' : 'Rodagem leve para somar volume aeróbico com baixo estresse.',
      });
      if (error) throw error;
      fecharSheet(); await carregar(); render(); toast('Adicionado ao plano.');
    });
  });
}

// ---------- prato e jejum (por enquanto só o treinador) ----------
const prato = criarPrato({ S, sb, esc, hoje, somarDias, dataCurta, toast, comCarga, abrirSheet, fecharSheet, render, salvarPerfil, $sheet });

// ---------- layout por largura de tela ----------
const modoLayout = () => (innerWidth >= 1500 ? 3 : innerWidth >= 1100 ? 2 : 1); // monitor largo: 3 colunas, para evitar a rolagem
document.addEventListener('toggle', (e) => { if (e.target.classList?.contains('garmin-mais')) S.garminAberto = e.target.open; }, true); // fica como a pessoa deixou
let modoAtual = modoLayout();
addEventListener('resize', () => {
  const m = modoLayout();
  if (m !== modoAtual) { modoAtual = m; if (S.sessao && S.aba === 'hoje' && $sheet.hidden) render(); }
});

// ---------- render e eventos ----------
function render() {
  if (!S.sessao) return renderLogin();
  if (S.acesso?.ativo === false) return renderBloqueado();
  const telas = { hoje: telaHoje, plano: telaPlano, feedbacks: telaFeedbacks, perfil: telaPerfil, ...(S.acesso?.admin ? { prato: prato.tela } : {}) };
  if (!telas[S.aba]) S.aba = 'hoje';
  $app.innerHTML = telas[S.aba]() + `<nav class="nav${S.acesso?.admin ? ' cinco' : ''}">
    ${[['hoje', '🏠', 'Hoje'], ['plano', '📅', 'Plano'], ...(S.acesso?.admin ? [['prato', '🍽️', 'Prato']] : []), ['feedbacks', '📈', 'Feedbacks'], ['perfil', '⚙️', 'Perfil']].map(([k, ic, n]) => `<button data-aba="${k}" class="${S.aba === k ? 'ativo' : ''}"><span class="ic">${ic}</span>${n}</button>`).join('')}
  </nav>`;
  ligarFormsPerfil();
  if (S.aba === 'prato') prato.aoRenderizar();
  if (S.aba === 'perfil') { atualizarCardPush().catch((e) => console.warn(e)); if (S.acesso?.admin) atualizarCardAlunos().catch((e) => console.warn(e)); }
  // a análise da última corrida exibida na tela inicial conta como vista
  if (S.aba === 'hoje' && S.atividades[0]?.fb && !S.atividades[0].fb.visto_em) { const a = S.atividades[0]; setTimeout(() => marcarVisto(a), 4000); }
}

function renderLogin(modo = 'entrar') {
  const criar = modo === 'criar';
  $app.innerHTML = `<div class="login"><div class="card">
    <div class="marca">Pace<span>.</span></div>
    <p class="muted" style="margin-top:0">Treinos no Garmin, feedback depois de cada corrida.</p>
    <form class="form" id="form-login">
      ${criar ? '<label class="campo">Seu nome<input name="nome" autocomplete="name"></label>' : ''}
      <label class="campo">E-mail<input name="email" type="email" autocomplete="email" required></label>
      <label class="campo">Senha<input name="senha" type="password" autocomplete="${criar ? 'new-password' : 'current-password'}" minlength="${criar ? 8 : 1}" required></label>
      ${criar ? '<label class="campo">Repita a senha<input name="senha2" type="password" autocomplete="new-password" minlength="8" required></label>' : ''}
      <button class="btn prim">${criar ? 'Criar conta' : 'Entrar'}</button>
    </form>
    ${criar
      ? '<p class="ref">Use o mesmo e-mail da compra na Hotmart ou o e-mail que você passou ao seu treinador.</p><button class="btn cheio" style="margin-top:8px" data-login="entrar">Já tenho conta: entrar</button>'
      : '<button class="btn cheio" style="margin-top:12px" data-login="criar">Primeiro acesso? Criar conta</button><details style="margin-top:10px"><summary class="pequeno muted">Esqueci a senha</summary><p class="pequeno muted">Fale com o seu treinador: ele gera uma senha provisória para você. Depois de entrar, troque por uma sua em Perfil → Trocar senha.</p></details>'}
    <p class="ref"><a href="privacidade.html">Política de privacidade</a></p>
  </div></div>`;
  $app.querySelector('[data-login]').addEventListener('click', (e) => renderLogin(e.currentTarget.dataset.login));
  const f = document.getElementById('form-login');
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(f.querySelector('button'), async () => {
      const email = f.email.value.trim();
      if (criar) {
        if (f.senha.value !== f.senha2.value) throw new Error('As duas senhas não são iguais.');
        const r = await fetch(`${SUPABASE_URL}/functions/v1/corrida-api`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
          body: JSON.stringify({ action: 'criar_conta', email, senha: f.senha.value, nome: f.nome.value.trim() }),
        });
        const j = await r.json().catch(() => ({ erro: `Erro ${r.status}` }));
        if (!r.ok || j.erro) throw new Error(j.erro || `Erro ${r.status}`);
      }
      const { error } = await sb.auth.signInWithPassword({ email, password: f.senha.value });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message);
    });
  });
}

function renderBloqueado() {
  $app.innerHTML = `<div class="login"><div class="card">
    <div class="marca">Pace<span>.</span></div>
    <h2 style="margin:8px 0">Acesso pausado</h2>
    <p class="muted">O acesso de <b>${esc(S.sessao.user.email)}</b> ao Pace não está ativo. Se você assinou pela Hotmart, confira se a assinatura está em dia. Se combinou direto, fale com o seu treinador.</p>
    <button class="btn cheio" data-acao="sair">Sair</button>
  </div></div>`;
}

async function salvarPerfil(campos, msg = 'Salvo.') {
  const { data, error } = await sb.from('corrida_perfil').update(campos).eq('user_id', S.sessao.user.id).select().single();
  if (error) throw error;
  S.perfil = data; render(); toast(msg);
}

function ligarFormsPerfil() {
  if (S.aba === 'perfil') atualizarCardCalor().catch((e) => console.warn(e));
  if (S.aba === 'perfil' && S.acesso?.admin) atualizarCardCopia().catch((e) => console.warn(e));
  document.getElementById('clima_auto')?.addEventListener('change', (e) => comCarga(null, async () => { await salvarPerfil({ clima_auto: e.target.checked }, e.target.checked ? 'Ajuste pelo calor ligado.' : 'Ajuste pelo calor desligado.'); await api('calor'); await carregar(); render(); }));
  const ff = document.getElementById('form-forca');
  ff?.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(ff.querySelector('button'), async () => {
      const dias = [Number(ff.d1.value), Number(ff.d2.value)];
      if (dias[0] === dias[1]) throw new Error('Escolha dois dias diferentes.');
      await salvarPerfil({ forca: { ...(S.perfil.forca || {}), ativo: ff.ativo.checked, inicio: ff.inicio.value || hoje(), dias } }, ff.ativo.checked ? 'Força salva no plano.' : 'Força desligada. O histórico fica guardado.');
      await carregar(); render();
    });
  });
  const fsn = document.getElementById('form-senha');
  fsn?.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(fsn.querySelector('button'), async () => {
      if (fsn.senha.value !== fsn.senha2.value) throw new Error('As duas senhas não são iguais.');
      const { error } = await sb.auth.updateUser({ password: fsn.senha.value });
      if (error) throw new Error(/different|same/i.test(error.message) ? 'A nova senha precisa ser diferente da atual.' : error.message);
      fsn.reset(); toast('Senha trocada.');
    });
  });
  const icu = document.getElementById('form-icu');
  icu?.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(icu.querySelector('button'), async () => {
      const r = await api('salvar_intervals', { athlete_id: icu.athlete_id.value.trim(), api_key: icu.api_key.value.trim() });
      await carregar(); render(); toast(`Conectado: ${r.nome || r.atleta}`);
    });
  });
  const fv = document.getElementById('form-vdot');
  fv?.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(fv.querySelector('button'), async () => {
      const tempo = lerTempo(fv.tempo.value);
      const dist = Number(fv.dist.value);
      const vdotDireto = Number(String(fv.vdot.value).replace(',', '.'));
      let vdot = vdotDireto;
      const mudouTempo = tempo && (tempo !== S.perfil.prova_ref_tempo_s || dist !== S.perfil.prova_ref_dist_m);
      if (mudouTempo) vdot = Math.round(calcularVdot(dist, tempo) * 10) / 10;
      if (!(vdot > 20 && vdot < 85)) throw new Error('VDOT inválido.');
      const { data: pf, error } = await sb.from('corrida_perfil').update({ vdot, prova_ref_dist_m: dist, prova_ref_tempo_s: tempo || S.perfil.prova_ref_tempo_s,
        vdot_data: hoje(), vdot_fonte: 'manual', vdot_motivo: 'corrigido à mão' }).eq('user_id', S.sessao.user.id).select().single();
      if (error) throw error;
      S.perfil = pf;
      const mud = await adaptarProximos(); render();
      toast(`VDOT ${br1(vdot)} salvo.${mud.length ? ` ${mud.length} treino(s) com os novos ritmos${conectado() ? ' e reenviado(s) ao Garmin' : ''}.` : ''}`);
    });
  });
  const fm = document.getElementById('form-meta');
  fm?.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(fm.querySelector('button'), async () => {
      await salvarPerfil({ fc_teto_longo: Number(fm.teto.value) || 152, fc_z2_max: Number(fm.z2.value) || 142 });
      const mud = await adaptarProximos(); render();
      toast(`FC salva.${mud.length ? ` ${mud.length} treino(s) ajustado(s).` : ''}`);
    });
  });
  const fn = document.getElementById('form-nome');
  fn?.addEventListener('submit', (e) => { e.preventDefault(); comCarga(fn.querySelector('button'), () => salvarPerfil({ nome: fn.nome.value.trim() || null }, 'Nome salvo.')); });
  const fpa = document.getElementById('form-prova-alvo');
  fpa?.dist.addEventListener('change', () => { document.getElementById('pa-foco').textContent = PROVAS[fpa.dist.value]?.foco || ''; });
  fpa?.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(fpa.querySelector('button'), async () => {
      const dist = Number(fpa.dist.value), data = fpa.meta_data.value || null;
      const txt = fpa.meta.value.trim(), tempo = txt ? lerTempo(txt) : null;
      if (txt && !(tempo > 0)) throw new Error('Meta de tempo inválida. Use mm:ss ou h:mm:ss.');
      if (data && data < hoje()) throw new Error('A data da prova já passou.');
      const mudouDist = dist !== provaDoPerfil(S.perfil).dist;
      const { data: pf, error } = await sb.from('corrida_perfil').update({ meta_dist_m: dist, meta_tempo_s: tempo, meta_data: data }).eq('user_id', S.sessao.user.id).select().single();
      if (error) throw error;
      S.perfil = pf;
      await sincronizarProvaAlvo();
      await carregar();
      const mud = await adaptarProximos();
      render();
      toast(`Prova-alvo: ${PROVAS[dist].nome}${data ? ` em ${dataCurta(data)}` : ''}. ${mud.length ? `${mud.length} treino(s) ajustado(s)${conectado() ? ' e reenviado(s) ao Garmin' : ''}.` : mudouDist ? 'Nenhum treino precisou mudar.' : 'Plano mantido.'}`);
    });
  });
  const fs = document.getElementById('form-semana');
  fs?.addEventListener('submit', (e) => {
    e.preventDefault();
    const st = {};
    for (const d of [0, 1, 2, 3, 4, 5, 6]) if (fs['d' + d].value) st[d] = fs['d' + d].value;
    comCarga(fs.querySelector('button'), () => salvarPerfil({ semana_tipo: st }, 'Semana salva. Vale para o próximo bloco.'));
  });
  // desligar pede confirmação: um toque sem querer deixava os treinos sem ir para o Garmin
  document.getElementById('envio_auto')?.addEventListener('change', (e) => {
    const ligado = e.target.checked;
    if (!ligado && !confirm('Tem certeza? Os treinos não vão mais sozinhos para o Garmin.')) { e.target.checked = true; return; }
    comCarga(null, () => salvarPerfil({ envio_auto: ligado }, ligado ? 'Envio automático ligado.' : 'Envio automático desligado.'));
  });
}

document.addEventListener('change', (e) => {
  if (e.target.matches('input[data-print]')) return processarPrint(e.target);
  if (e.target.matches('input[data-vdot-auto]')) {
    const ligar = e.target.checked;
    return comCarga(null, () => salvarPerfil({ vdot_auto: ligar, ...(ligar ? { vdot_data: hoje(), vdot_fonte: 'auto', vdot_motivo: 'ajuste automático ligado' } : {}) },
      ligar ? 'VDOT automático ligado: vale para as corridas a partir de hoje.' : 'VDOT automático desligado.'));
  }
  if (e.target.matches('input[data-limiar-auto]')) {
    const ligar = e.target.checked;
    return comCarga(null, async () => {
      await salvarPerfil({ limiar_auto: ligar, ...(ligar ? {} : { limiar_fonte: S.perfil.limiar_fonte === 'auto' ? 'manual' : S.perfil.limiar_fonte }) }, ligar ? 'Limiar automático ligado.' : 'Limiar automático desligado.');
      if (ligar && await limiarAuto()) {
        const mud = await adaptarProximos(); render();
        toast(`Limiar ajustado: ${S.perfil.limiar_fc} bpm · ${fmtPace(S.perfil.limiar_pace_s)}/km${mud.length ? ` · ${mud.length} treino(s) ajustado(s)` : ''}.`);
      }
    });
  }
  if (e.target.matches('input[data-upload-icu]')) {
    const arquivos = [...(e.target.files || [])];
    e.target.value = '';
    if (!arquivos.length) return;
    const lbl = e.target.closest('label');
    const b = lbl?.querySelector('b');
    if (b) b.textContent = `⏳ Enviando ${arquivos.length} arquivo(s)…`;
    return comCarga(null, async () => {
      try {
        const r = await enviarArquivosIcu(arquivos);
        await carregar(); await adaptarProximos(); render();
        const partes = [];
        if (r.criadas) partes.push(`${r.criadas} corrida(s) enviada(s)`);
        if (r.repetidas) partes.push(`${r.repetidas} já estava(m) lá`);
        if (r.novas) partes.push(`${r.novas} com feedback novo`);
        toast(partes.join(' · ') || 'Nada novo.', false);
        if (r.erros?.length) setTimeout(() => toast('Não enviados: ' + r.erros.join('; '), true), 3200);
      } finally { if (b && document.body.contains(b)) b.textContent = '📤 Enviar corridas do Garmin'; }
    });
  }
  const m = e.target.closest('[data-mover]');
  if (!m) return;
  comCarga(null, async () => {
    const id = m.dataset.mover;
    const { error } = await sb.from('corrida_treinos').update({ data: m.value, status: 'planejado', calor: null, hora: null }).eq('id', id);
    if (error) throw error;
    const t = S.treinos.find((x) => x.id === id);
    if (conectado() && t?.intervals_event_id) await api('enviar', { ids: [id] });
    await carregar(); fecharSheet(); render(); toast('Treino movido.');
  });
});

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-aba],[data-acao],[data-treino],[data-atividade],[data-enviar],[data-excluir],[data-vdot],[data-dia],[data-z2],[data-mes],[data-forca]');
  if (!el) {
    const lbl = e.target.closest('label');
    const inp = lbl?.querySelector('input[data-mover]');
    if (inp && e.target !== inp) { e.preventDefault(); try { inp.showPicker(); } catch (_) { inp.focus(); } }
    return;
  }
  if (el.dataset.forca) return sheetForca(el.dataset.forca);
  if (el.dataset.mes) return sheetMes(el.dataset.mes);
  if (el.dataset.z2) return comCarga(el, async () => { await salvarPerfil({ fc_z2_max: Number(el.dataset.z2) }, `Teto da zona 2: ${el.dataset.z2} bpm.`); await carregar(); await adaptarProximos(); render(); });
  if (el.dataset.aba) { prato.parar(); S.pratoDia = null; S.aba = el.dataset.aba; fecharSheet(); render(); window.scrollTo(0, 0); return; }
  if (el.dataset.treino) return sheetTreino(el.dataset.treino);
  if (el.dataset.atividade) return sheetAtividade(el.dataset.atividade);
  if (el.dataset.dia) { const { t } = diaDaSemana(el.dataset.dia); if (t) sheetTreino(t.id); else if (forcaDoDia(el.dataset.dia)) sheetForca(el.dataset.dia); return; }
  if (el.dataset.enviar) {
    return comCarga(el, async () => {
      const r = await api('enviar', { ids: [el.dataset.enviar] });
      const res = Object.values(r.resultado)[0];
      await carregar(); render(); if (!$sheet.hidden) sheetTreino(el.dataset.enviar);
      res === 'ok' ? toast('Enviado! Sincronize o relógio pelo app Garmin Connect.') : toast(res, true);
    });
  }
  if (el.dataset.excluir) {
    if (!confirm('Excluir este treino do plano (e do Garmin, se já foi enviado)?')) return;
    return comCarga(el, async () => {
      if (conectado()) await api('excluir', { ids: [el.dataset.excluir] });
      else await sb.from('corrida_treinos').delete().eq('id', el.dataset.excluir);
      fecharSheet(); await carregar(); render(); toast('Treino excluído.');
    });
  }
  if (el.dataset.vdot) return comCarga(el, async () => { await salvarPerfil({ vdot: Number(el.dataset.vdot) }, `VDOT atualizado para ${br1(el.dataset.vdot)}. Gere o próximo bloco com os novos paces.`); fecharSheet(); });
  const acao = el.dataset.acao;
  if (S.acesso?.admin && prato.acao(acao, el)) return;
  if (acao === 'novo-bloco') return sheetNovoBloco();
  if (acao === 'carga') return sheetCarga();
  if (acao === 'checkin') return sheetCheckin();
  if (acao === 'limiar') return sheetConferir('limiar', { fc: S.perfil.limiar_fc, pace_s: S.perfil.limiar_pace_s }, null);
  if (acao === 'nova-prova') return sheetProva(false);
  if (acao === 'novo-avulso') return sheetProva(true);
  if (acao === 'sync') {
    return comCarga(el, async () => {
      const r = await api('sincronizar', { dias: 30 });
      await carregar(); await adaptarProximos(); render();
      toast(r.novas ? `${r.novas} corrida(s) nova(s) com feedback.` : `Tudo em dia${r.enviados ? ` · ${r.enviados} treino(s) enviados` : ''}.`);
    });
  }
  if (acao === 'enviar-semana') {
    return comCarga(el, async () => {
      const ate = somarDias(hoje(), 7);
      const ids = S.treinos.filter((t) => t.data >= hoje() && t.data <= ate && t.status !== 'realizado').map((t) => t.id);
      if (!ids.length) throw new Error('Nenhum treino nos próximos 7 dias.');
      const r = await api('enviar', { ids });
      const ok = Object.values(r.resultado).filter((v) => v === 'ok').length;
      await carregar(); render(); toast(`${ok} de ${ids.length} treinos enviados.`, ok < ids.length);
    });
  }
  if (acao === 'desconectar') {
    if (!confirm('Desconectar do Intervals.icu? Os treinos e feedbacks ficam salvos.')) return;
    return comCarga(el, async () => { await api('desconectar'); await carregar(); render(); toast('Desconectado.'); });
  }
  if (acao === 'copia-agora') return comCarga(el, async () => { await atualizarCardCopia(await api('copia_agora')); toast('Cópia feita e conferida.'); });
  if (acao === 'copia-baixar') return comCarga(el, async () => { const r = await api('copia_baixar'); location.href = r.url; });
  if (acao === 'clima-aceitar') return comCarga(el, async () => { const r = await api('clima_aceitar'); await carregar(); render(); toast(r.erro || !r.previsao ? 'Aceite salvo. A previsão ainda não respondeu; o Pace tenta de novo sozinho.' : 'Previsão ligada.', !!r.erro); });
  if (acao === 'clima-local') return comCarga(el, async () => {
    const pos = await new Promise((ok, erro) => { if (!navigator.geolocation) return erro(new Error('Este aparelho não informa o local.')); navigator.geolocation.getCurrentPosition(ok, () => erro(new Error('Não consegui o local. Libere a localização para o Pace no navegador.')), { timeout: 15000, maximumAge: 600000 }); });
    const c = (x) => Math.round(x * 100) / 100;
    await salvarPerfil({ clima_lat: c(pos.coords.latitude), clima_lon: c(pos.coords.longitude), clima_cidade: 'Seu local atual' }, 'Local salvo.');
    await api('calor'); await carregar(); render();
  });
  if (acao === 'forca-liberar') return comCarga(el, async () => { await salvarPerfil({ forca: { ...S.perfil.forca, liberados: { ...(S.perfil.forca.liberados || {}), [el.dataset.ex]: hoje() } } }, 'Exercício liberado, com metade da carga.'); await carregar(); render(); sheetForca(el.dataset.data); });
  if (acao === 'forca-apagar') { if (!confirm('Apagar o registro desta sessão?')) return; return comCarga(el, async () => { const { error } = await sb.from('corrida_forca').delete().eq('data', el.dataset.data).eq('user_id', S.sessao.user.id); if (error) throw error; await carregar(); fecharSheet(); render(); toast('Registro apagado.'); }); }
  if (acao === 'push-ativar') return comCarga(el, async () => { await ativarPush(); await atualizarCardPush(); toast('Notificações ativadas neste aparelho.'); });
  if (acao === 'push-desativar') return comCarga(el, async () => { await desativarPush(); await atualizarCardPush(); toast('Notificações desativadas neste aparelho.'); });
  if (acao === 'push-teste') return comCarga(el, async () => { const r = await api('push_teste'); toast(r.enviados ? 'Notificação enviada. Deve chegar em alguns segundos.' : 'Nenhum aparelho recebeu. Desative e ative de novo.', !r.enviados); });
  if (acao === 'sair') { S.acesso = null; S.perfil = null; S.refeicoes = []; S.pratoTexto = ''; return sb.auth.signOut(); }
  if (acao === 'aluno-senha') {
    if (!confirm(`Gerar uma senha provisória para ${el.dataset.email}? A senha atual dele deixa de funcionar.`)) return;
    return comCarga(el, async () => { const r = await api('aluno_senha', { email: el.dataset.email }); prompt(`Senha provisória de ${r.email}. Copie e mande ao aluno (ele troca em Perfil → Trocar senha):`, r.senha); });
  }
  if (acao === 'aluno-status') return comCarga(el, async () => { await atualizarCardAlunos(await api('aluno_salvar', { email: el.dataset.email, status: el.dataset.status })); toast(el.dataset.status === 'ativo' ? 'Acesso reativado.' : 'Acesso pausado.'); });
});

// ---------- link da notificação (#atividade=<id>) ----------
function abrirDoHash() {
  if (location.hash === '#plano' && S.perfil) { history.replaceState(null, '', location.pathname + location.search); S.aba = 'plano'; render(); return; }
  const mm = location.hash.match(/mes=(\d{4}-\d{2})/);
  if (mm && S.perfil) { history.replaceState(null, '', location.pathname + location.search); S.aba = 'feedbacks'; render(); return sheetMes(mm[1]); }
  const m = location.hash.match(/atividade=([\w-]+)/);
  if (!m || !S.perfil) return;
  history.replaceState(null, '', location.pathname + location.search);
  if (S.atividades.some((a) => a.id === m[1])) sheetAtividade(m[1]);
}
window.addEventListener('hashchange', abrirDoHash);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', async (e) => {
    if (e.data?.tipo !== 'abrir') return;
    const u = new URL(e.data.url);
    history.replaceState(null, '', u.pathname + u.hash);
    try { await carregar(); render(); abrirDoHash(); } catch (_) { /* sem sessão */ }
  });
}

// ---------- início ----------
sb.auth.onAuthStateChange(async (_ev, sessao) => {
  const antes = S.sessao?.user?.id;
  S.sessao = sessao;
  if (!sessao) return render();
  if (antes === sessao.user.id && S.perfil) return;
  try { S.acesso = await api('acesso'); } catch (e) { S.acesso = null; toast(e.message, true); }
  if (S.acesso?.ativo === false) return render();
  try { await carregar(); } catch (e) { toast(e.message, true); }
  render();
  abrirDoHash();
  if (!S.adaptado) { S.adaptado = true; try { const m = await adaptarProximos(); render(); if (m.length) toast(`${m.length} treino(s) da semana ajustado(s) com os dados mais recentes.`); } catch (e) { console.warn(e); } }
});
