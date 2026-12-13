import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { zonasDePace, fmtPace, fmtTempo, lerTempo, calcularVdot, preverTempo } from './vdot.js';
import { gerarBloco, treinoAerobicoBaixo, avaliarCarga, distanciaEstimada, REFERENCIAS } from './plano.js';
import { resumoPasso } from './estrutura.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet');
const $toast = document.getElementById('toast');

const S = { sessao: null, aba: 'hoje', perfil: null, treinos: [], atividades: [], carga: null, ocupado: false };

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
  const [{ data: treinos }, { data: atividades }, { data: cargas }] = await Promise.all([
    sb.from('corrida_treinos').select('*').gte('data', desde).order('data'),
    sb.from('corrida_atividades').select('*, corrida_feedbacks(*)').gte('data', desde).order('data', { ascending: false }).order('inicio', { ascending: false }),
    sb.from('corrida_carga').select('*').order('data', { ascending: false }).order('created_at', { ascending: false }).limit(1),
  ]);
  S.carga = cargas?.[0] || null;
  S.treinos = treinos || [];
  S.atividades = (atividades || []).map((a) => ({ ...a, fb: Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks }));
}

const conectado = () => !!S.perfil?.intervals_athlete_id;
const fcZ2 = () => S.perfil?.fc_z2_max || 142;
// carga vale para a segunda seguinte se foi lançada nos últimos 7 dias
const cargaRecente = () => (S.carga && S.carga.data >= somarDias(hoje(), -7) ? S.carga : null);
const NIVEL_CARGA = {
  muito_baixo: { txt: 'Aeróbico baixo muito defasado', cor: 'var(--erro)' },
  baixo: { txt: 'Aeróbico baixo em defasagem', cor: 'var(--alerta)' },
  ok: { txt: 'Aeróbico baixo equilibrado', cor: 'var(--ok)' },
  acima: { txt: 'Aeróbico baixo acima do ideal', cor: 'var(--info)' },
  sem_dados: { txt: 'Sem carga lançada', cor: 'var(--tx3)' },
};

// Recalcula a próxima segunda (aeróbico baixo) com a carga mais recente e reenvia ao Garmin
async function recalcularSegunda() {
  const t = S.treinos.find((x) => x.tipo === 'leve' && dt(x.data).getDay() === 1 && x.data >= hoje() && x.status !== 'realizado');
  if (!t) return null;
  const gen = treinoAerobicoBaixo({ z: zonasDePace(Number(S.perfil.vdot)), fcZ2: fcZ2(), carga: cargaRecente(), semana: t.semana || 1 });
  const { error } = await sb.from('corrida_treinos').update({
    titulo: gen.titulo, porque: gen.porque, estrutura: gen.estrutura, distancia_m: distanciaEstimada(gen.estrutura),
    referencia: [REFERENCIAS.E, REFERENCIAS.FC].join('\n'),
  }).eq('id', t.id);
  if (error) throw error;
  if (conectado() && (t.intervals_event_id || t.data <= somarDias(hoje(), 7))) await api('enviar', { ids: [t.id] });
  return { ...t, titulo: gen.titulo };
}

function cardCarga() {
  const c = S.carga;
  const av = avaliarCarga(cargaRecente());
  const n = NIVEL_CARGA[av.nivel];
  const barra = (rot, v, cor) => {
    const tot = c ? (Number(c.anaerobico || 0) + Number(c.aerobico_alto || 0) + Number(c.aerobico_baixo || 0)) || 1 : 1;
    return `<div class="carga-linha"><span>${rot}</span><div class="carga-barra"><i style="width:${Math.round((Number(v || 0) / tot) * 100)}%;background:${cor}"></i></div><b class="num">${v ?? '—'}</b></div>`;
  };
  return `<div class="card"><div class="linha entre"><h2 style="margin:0">Carga de treinamento (Garmin)</h2>
      <span class="chip" style="--c:${n.cor}">${n.txt}</span></div>
    ${c ? `<div class="carga" style="margin-top:12px">
        ${barra('Anaeróbico', c.anaerobico, 'var(--prova)')}
        ${barra('Aeróbico alto', c.aerobico_alto, 'var(--limiar)')}
        ${barra('Aeróbico baixo', c.aerobico_baixo, 'var(--longo)')}
      </div>
      <div class="muted pequeno" style="margin-top:8px">Lançada em ${dataCurta(c.data)}${c.ab_min ? ` · faixa ideal do aeróbico baixo ${c.ab_min}–${c.ab_max ?? '?'}` : ''}${!cargaRecente() ? ' · <b>desatualizada</b>' : ''}</div>`
    : '<p class="muted pequeno" style="margin:10px 0 0">Lance os números do Garmin Connect no fim de semana. O treino de segunda se ajusta ao seu aeróbico baixo.</p>'}
    <button class="btn prim cheio" style="margin-top:12px" data-acao="carga">Lançar carga da semana</button>
  </div>`;
}

function sheetCarga() {
  const c = S.carga || {};
  abrirSheet(`<h3 style="font-size:22px">Carga de treinamento</h3>
    <p class="muted pequeno" style="margin-top:4px">No Garmin Connect: <b>Desempenho → Status de treinamento → Foco de carga</b>. Copie os três números e, se aparecer, a faixa ideal do aeróbico baixo.</p>
    <form class="form" id="form-carga">
      <div class="grade2">
        <label class="campo">Anaeróbico<input name="an" inputmode="numeric" value="${c.anaerobico ?? ''}"></label>
        <label class="campo">Aeróbico alto<input name="aa" inputmode="numeric" value="${c.aerobico_alto ?? ''}"></label>
      </div>
      <label class="campo">Aeróbico baixo<input name="ab" inputmode="numeric" required value="${c.aerobico_baixo ?? ''}"></label>
      <div class="grade2">
        <label class="campo">Faixa ideal: mínimo<input name="min" inputmode="numeric" value="${c.ab_min ?? ''}" placeholder="opcional"></label>
        <label class="campo">Faixa ideal: máximo<input name="max" inputmode="numeric" value="${c.ab_max ?? ''}" placeholder="opcional"></label>
      </div>
      <p class="ref" style="margin:0">Sem a faixa ideal, a plataforma estima a defasagem pela proporção do aeróbico baixo na carga total.</p>
      <button class="btn prim">Salvar e ajustar a segunda</button>
    </form>`);
  const f = document.getElementById('form-carga');
  const num = (v) => (String(v).trim() === '' ? null : Number(String(v).replace(/\D/g, '')));
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(f.querySelector('button'), async () => {
      const reg = { user_id: S.sessao.user.id, data: hoje(), anaerobico: num(f.an.value), aerobico_alto: num(f.aa.value), aerobico_baixo: num(f.ab.value), ab_min: num(f.min.value), ab_max: num(f.max.value) };
      if (reg.aerobico_baixo == null) throw new Error('Informe o aeróbico baixo.');
      const { data, error } = await sb.from('corrida_carga').insert(reg).select().single();
      if (error) throw error;
      S.carga = data;
      const seg = await recalcularSegunda();
      fecharSheet(); await carregar(); render();
      toast(seg ? `Segunda ajustada: ${seg.titulo}${conectado() ? ' · enviada ao Garmin' : ''}.` : 'Carga salva. A próxima segunda gerada já usa esses números.');
    });
  });
}
const treinoDoDia = (iso) => S.treinos.filter((t) => t.data === iso);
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
function telaHoje() {
  const h = hoje();
  const seg = segundaDe(h);
  const proximo = S.treinos.find((t) => t.data >= h && t.status !== 'realizado') || null;
  const ultimo = S.atividades[0];
  const z = zonasDePace(Number(S.perfil.vdot));

  const semana = Array.from({ length: 7 }, (_, i) => {
    const d = somarDias(seg, i);
    const t = treinoDoDia(d)[0];
    const feito = t?.status === 'realizado' || S.atividades.some((a) => a.data === d);
    return `<div class="dia ${d === h ? 'hoje' : ''} ${feito ? 'feito' : ''} ${t ? 't-' + t.tipo : ''}" data-dia="${d}">
      ${DIAS[dt(d).getDay()]}<b>${dt(d).getDate()}</b><div class="ponto" style="${t ? '' : 'background:transparent'}"></div></div>`;
  }).join('');

  let heroHtml;
  if (proximo) {
    const ehHoje = proximo.data === h;
    heroHtml = `<div class="card hero t-${proximo.tipo}" style="--c:var(--${proximo.tipo})">
      <div class="linha entre">${chipTipo(proximo.tipo)}<span class="st st-${proximo.status}">${STATUS[proximo.status]}</span></div>
      <div class="muted pequeno" style="margin-top:10px">${ehHoje ? 'Hoje' : dataCurta(proximo.data)}${proximo.distancia_m ? ` · ~${km(proximo.distancia_m)} km` : ''}</div>
      <div class="grande">${esc(proximo.titulo)}</div>
      ${passosHtml(proximo.estrutura, proximo.tipo)}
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

  const fbHtml = ultimo ? `<div class="card" data-atividade="${ultimo.id}" style="cursor:pointer">
      <h2>Último feedback</h2>
      <div class="linha">${notaBadge(ultimo.fb?.nota)}<div><div style="font-weight:700">${esc(ultimo.fb?.resumo || ultimo.nome || 'Atividade')}</div>
      <div class="muted pequeno">${dataCurta(ultimo.data)} · ${km(ultimo.distancia_m)} km · ${fmtPace(ultimo.pace_s_km)}/km${ultimo.fc_media ? ` · ${ultimo.fc_media} bpm` : ''}</div></div></div>
      ${ultimo.fb?.sugestao ? `<div class="sugestao" style="margin-top:12px">💡 ${esc(ultimo.fb.sugestao)}</div>` : ''}
    </div>` : '';

  const conexaoHtml = conectado() ? `<div class="linha entre pequeno muted" style="padding:0 4px">
      <span>⌚ Intervals.icu conectado${S.perfil.ultima_sync ? ` · sincronizado ${new Date(S.perfil.ultima_sync).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}</span>
      <button class="btn peq" data-acao="sync">↻ Sincronizar</button></div>`
    : `<div class="card" style="border-color:var(--acento)"><h2>Conecte seu Garmin</h2>
      <p class="muted pequeno" style="margin:0 0 12px">Os treinos chegam ao relógio e o feedback aparece aqui depois da corrida. Leva 3 minutos.</p>
      <button class="btn prim cheio" data-aba="perfil">Conectar agora</button></div>`;

  const prev = preverTempo(Number(S.perfil.vdot), 5000);
  const meta = S.perfil.meta_tempo_s;
  const metaHtml = `<div class="card"><h2>Rumo à meta</h2>
    <div class="grade2">
      <div><div class="muted pequeno">5 km previsto hoje</div><div style="font-size:24px;font-weight:800" class="num">${fmtTempo(prev)}</div><div class="muted pequeno">VDOT ${br1(S.perfil.vdot)}</div></div>
      <div><div class="muted pequeno">Meta</div><div style="font-size:24px;font-weight:800;color:var(--acento)" class="num">${meta ? fmtTempo(meta) : '—'}</div><div class="muted pequeno">${meta ? `VDOT ${br1(calcularVdot(5000, meta))} · faltam ${Math.max(0, prev - meta)} s` : 'defina no Perfil'}</div></div>
    </div>
    <div class="zonas" style="margin-top:12px">${['E', 'T', 'I', 'R'].map((k) => `<div class="zona"><span>${z[k].nome}</span><b>${fmtPace(z[k].min)}–${fmtPace(z[k].max)}/km</b></div>`).join('')}</div>
  </div>`;

  return `<header class="topo"><div><h1>Olá${S.perfil.nome ? ', ' + esc(S.perfil.nome.split(' ')[0]) : ''} 👋</h1><div class="sub">${dataCurta(h)}</div></div></header>
  <main>
    ${conexaoHtml}
    <div class="semana">${semana}</div>
    ${heroHtml}
    ${cardCarga()}
    ${fbHtml}
    ${metaHtml}
  </main>`;
}

function telaPlano() {
  const h = hoje();
  const futuros = S.treinos.filter((t) => t.data >= somarDias(segundaDe(h), -7));
  const porSemana = {};
  for (const t of futuros) (porSemana[segundaDe(t.data)] ||= []).push(t);
  const blocos = Object.entries(porSemana).map(([seg, ts]) => {
    const tot = ts.reduce((s, t) => s + (t.distancia_m || 0), 0);
    const sem = ts[0]?.semana ? `Bloco ${ts[0].bloco} · semana ${ts[0].semana}${ts[0].semana === 4 ? ' (descarga)' : ''}` : '';
    return `<div class="semana-tit"><span>${dataCurta(seg)} – ${dataCurta(somarDias(seg, 6))}</span><span>${sem ? sem + ' · ' : ''}~${km(tot)} km</span></div>
      ${ts.map((t) => itemTreino(t, h)).join('')}`;
  }).join('');
  return `<header class="topo"><div><h1>Plano</h1><div class="sub">Paces pelo VDOT ${br1(S.perfil.vdot)}</div></div>
    <button class="btn peq prim" data-acao="novo-bloco">＋ Bloco</button></header>
  <main>
    <div class="acoes" style="margin-top:0">
      <button class="btn peq" data-acao="nova-prova">🏁 Prova/teste</button>
      <button class="btn peq" data-acao="novo-avulso">＋ Treino avulso</button>
      ${conectado() ? '<button class="btn peq" data-acao="enviar-semana">⌚ Enviar próximos 7 dias</button>' : ''}
    </div>
    <div class="lista">${blocos || '<div class="card vazio">Nenhum treino ainda. Toque em <b>＋ Bloco</b> para gerar 4 semanas de treino.</div>'}</div>
  </main>`;
}

function itemTreino(t, h) {
  const d = dt(t.data);
  const at = atividadeDoTreino(t.id);
  return `<div class="item ${t.data < h ? 'passado' : ''}" data-treino="${t.id}">
    <div class="data"><span>${DIAS[d.getDay()]}</span><b>${d.getDate()}</b></div>
    <div class="corpo"><div class="tit">${esc(t.titulo)}</div>
      <div class="linha pequeno" style="margin-top:4px">${chipTipo(t.tipo)}<span class="st st-${t.status}">${STATUS[t.status]}</span></div></div>
    ${at?.fb ? notaBadge(at.fb.nota, true) : ''}
  </div>`;
}

function telaFeedbacks() {
  const itens = S.atividades.map((a) => {
    const t = S.treinos.find((x) => x.id === a.treino_id);
    const d = dt(a.data);
    return `<div class="item" data-atividade="${a.id}">
      <div class="data"><span>${DIAS[d.getDay()]}</span><b>${d.getDate()}</b></div>
      <div class="corpo"><div class="tit">${esc(t?.titulo || a.nome || 'Corrida')}</div>
        <div class="muted pequeno">${km(a.distancia_m)} km · ${fmtPace(a.pace_s_km)}/km${a.fc_media ? ` · ${a.fc_media} bpm` : ''}</div>
        <div class="pequeno" style="margin-top:2px">${esc(a.fb?.resumo || '')}</div></div>
      ${notaBadge(a.fb?.nota, true)}
    </div>`;
  }).join('');
  return `<header class="topo"><div><h1>Feedbacks</h1><div class="sub">${S.atividades.length} corridas nos últimos 4 meses</div></div>
    ${conectado() ? '<button class="btn peq" data-acao="sync">↻</button>' : ''}</header>
  <main><div class="lista">${itens || '<div class="card vazio">Nenhuma corrida sincronizada ainda.<br>Depois de correr, o relógio sincroniza com o Garmin Connect e o feedback aparece aqui em até 30 minutos (ou toque em ↻).</div>'}</div></main>`;
}

function telaPerfil() {
  const p = S.perfil;
  const z = zonasDePace(Number(p.vdot));
  const st = p.semana_tipo || {};
  const opc = (dia) => ['', 'leve', 'tiros', 'limiar', 'longo'].map((t) => `<option value="${t}" ${st[dia] === t || (!st[dia] && !t) ? 'selected' : ''}>${t ? TIPOS[t].nome : 'Descanso'}</option>`).join('');
  return `<header class="topo"><div><h1>Perfil</h1><div class="sub">${esc(S.sessao.user.email)}</div></div></header>
  <main>
    <div class="card"><h2>Conexão Garmin (via Intervals.icu)</h2>
      ${conectado() ? `<div class="conectado">✓ Conectado como ${esc(p.intervals_nome || p.intervals_athlete_id)} (${esc(p.intervals_athlete_id)})</div>
        <p class="ref">Os treinos de aeróbico baixo vão para o relógio com alvo na <b>zona 2 de FC</b>. Confira se a sua zona 2 termina em ${p.fc_z2_max || 142} bpm no Garmin e no Intervals.icu (Configurações → Corrida → Zonas de FC).</p>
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

    <div class="card"><h2>Condicionamento (VDOT)</h2>
      <form class="form" id="form-vdot">
        <div class="grade2">
          <label class="campo">Distância da prova<select name="dist">${[[5000, '5 km'], [10000, '10 km'], [3000, '3 km'], [21097, '21 km']].map(([v, l]) => `<option value="${v}" ${p.prova_ref_dist_m == v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="campo">Tempo (mm:ss)<input name="tempo" value="${p.prova_ref_tempo_s ? fmtTempo(p.prova_ref_tempo_s) : ''}" inputmode="numeric"></label>
        </div>
        <label class="campo">ou VDOT direto<input name="vdot" value="${br1(p.vdot)}" inputmode="decimal"></label>
        <button class="btn prim">Salvar VDOT</button>
      </form>
      <div class="zonas" style="margin-top:12px">${['E', 'T', 'I', 'R'].map((k) => `<div class="zona"><span>${z[k].nome}</span><b>${fmtPace(z[k].min)}–${fmtPace(z[k].max)}/km</b></div>`).join('')}</div>
      <p class="ref">Paces de treino pelo seu nível atual, não pela meta (Daniels, 2022). Ao atualizar o VDOT, gere um novo bloco para aplicar os novos paces.</p>
    </div>

    <div class="card"><h2>Meta e frequência cardíaca</h2>
      <form class="form" id="form-meta">
        <div class="grade2">
          <label class="campo">Meta 5 km (mm:ss)<input name="meta" value="${p.meta_tempo_s ? fmtTempo(p.meta_tempo_s) : ''}" inputmode="numeric"></label>
          <label class="campo">Data da prova-alvo<input name="meta_data" type="date" value="${p.meta_data || ''}"></label>
          <label class="campo">Teto FC no longo<input name="teto" value="${p.fc_teto_longo || 152}" inputmode="numeric"></label>
          <label class="campo">FC de repouso<input name="rep" value="${p.fc_repouso || ''}" inputmode="numeric"></label>
          <label class="campo">FC máx. da zona 2<input name="z2" value="${p.fc_z2_max || 142}" inputmode="numeric"></label>
        </div>
        <label class="campo">Seu nome<input name="nome" value="${esc(p.nome || '')}"></label>
        <button class="btn prim">Salvar</button>
      </form>
    </div>

    <div class="card"><h2>Semana de treino</h2>
      <form class="form" id="form-semana">
        ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="campo" style="grid-template-columns:110px 1fr;align-items:center">${DIAS_LONGOS[d]}<select name="d${d}">${opc(String(d))}</select></label>`).join('')}
        <button class="btn prim">Salvar semana</button>
      </form>
      <p class="ref">Vale para os próximos blocos gerados. Evite tiros e limiar em dias seguidos.</p>
    </div>

    <button class="btn cheio perigo" data-acao="sair">Sair</button>
  </main>`;
}

// ---------- sheets ----------
function abrirSheet(html) {
  $sheet.innerHTML = `<div class="painel"><div class="alca"></div>${html}</div>`;
  $sheet.hidden = false;
}
function fecharSheet() { $sheet.hidden = true; $sheet.innerHTML = ''; }
$sheet.addEventListener('click', (e) => { if (e.target === $sheet || e.target.closest('[data-fechar]')) fecharSheet(); });

function sheetTreino(id) {
  const t = S.treinos.find((x) => x.id === id);
  if (!t) return;
  const at = atividadeDoTreino(t.id);
  abrirSheet(`<div class="linha entre">${chipTipo(t.tipo)}<span class="st st-${t.status}">${STATUS[t.status]}</span></div>
    <h3 style="margin:10px 0 2px;font-size:24px">${esc(t.titulo)}</h3>
    <div class="muted pequeno">${dataCurta(t.data)}${t.distancia_m ? ` · ~${km(t.distancia_m)} km` : ''}${t.descricao ? ` · ${esc(t.descricao)}` : ''}</div>
    ${passosHtml(t.estrutura, t.tipo)}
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

function sheetAtividade(id) {
  const a = S.atividades.find((x) => x.id === id);
  if (!a) return;
  const fb = a.fb || {};
  const t = S.treinos.find((x) => x.id === a.treino_id);
  const reps = fb.detalhes?.reps || [];
  const ic = { ok: '✅', alerta: '⚠️', info: 'ℹ️' };
  const stTxt = { alvo: 'no alvo', rapido: 'rápido', lento: 'lento' };
  const vs = fb.detalhes?.vdot_sugerido;
  abrirSheet(`<div class="linha">${notaBadge(fb.nota)}<div><div style="font-weight:800;font-size:18px">${esc(fb.resumo || a.nome || 'Corrida')}</div>
      <div class="muted pequeno">${dataCurta(a.data)}${t ? ` · ${esc(t.titulo)}` : ''}</div></div></div>
    <div class="grade2" style="margin-top:14px">
      <div class="zona"><span>Distância</span><b>${(a.distancia_m / 1000).toFixed(2).replace('.', ',')} km</b></div>
      <div class="zona"><span>Tempo</span><b>${fmtTempo(a.tempo_mov_s)}</b></div>
      <div class="zona"><span>Pace</span><b>${fmtPace(a.pace_s_km)}/km</b></div>
      <div class="zona"><span>FC média</span><b>${a.fc_media ?? '—'}${a.fc_max ? ` / ${a.fc_max}` : ''}</b></div>
    </div>
    <div class="pontos">${(fb.pontos || []).map((p) => `<div class="ponto-fb"><span class="ic">${ic[p.tipo] || '•'}</span><span>${esc(p.texto)}</span></div>`).join('')}</div>
    ${reps.length ? `<table class="reps"><thead><tr><th>#</th><th>Dist.</th><th>Tempo</th><th>Pace</th><th>FC</th><th></th></tr></thead><tbody>
      ${reps.map((r) => `<tr><td>${r.n}</td><td>${r.dist_m} m</td><td>${fmtTempo(r.tempo_s)}</td><td>${fmtPace(r.pace)}</td><td>${r.fc ?? '—'}</td><td class="s-${r.status}">${stTxt[r.status]}</td></tr>`).join('')}
      </tbody></table><div class="ref">Faixa-alvo: ${fmtPace(fb.detalhes.alvo.min)}–${fmtPace(fb.detalhes.alvo.max)}/km</div>` : ''}
    ${fb.sugestao ? `<div class="sugestao" style="margin-top:14px">💡 <b>Próximo passo:</b> ${esc(fb.sugestao)}</div>` : ''}
    ${vs && vs > Number(S.perfil.vdot) ? `<button class="btn prim cheio" style="margin-top:12px" data-vdot="${vs}">Atualizar VDOT para ${br1(vs)}</button>` : ''}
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
    const ts = gerarBloco({ vdot: Number(S.perfil.vdot), inicioSegunda: segundaDe(f.inicio.value || proxSegunda()), bloco: Number(f.bloco.value) || 1, semanaTipo: S.perfil.semana_tipo, tetoFc: S.perfil.fc_teto_longo, fcZ2: fcZ2(), carga: cargaRecente() });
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
      fecharSheet();
      await carregar(); S.aba = 'plano'; render();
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

// ---------- render e eventos ----------
function render() {
  if (!S.sessao) return renderLogin();
  const telas = { hoje: telaHoje, plano: telaPlano, feedbacks: telaFeedbacks, perfil: telaPerfil };
  $app.innerHTML = telas[S.aba]() + `<nav class="nav">
    ${[['hoje', '🏠', 'Hoje'], ['plano', '📅', 'Plano'], ['feedbacks', '📈', 'Feedbacks'], ['perfil', '⚙️', 'Perfil']].map(([k, ic, n]) => `<button data-aba="${k}" class="${S.aba === k ? 'ativo' : ''}"><span class="ic">${ic}</span>${n}</button>`).join('')}
  </nav>`;
  ligarFormsPerfil();
}

function renderLogin() {
  $app.innerHTML = `<div class="login"><div class="card">
    <div class="marca">Pace<span>.</span></div>
    <p class="muted" style="margin-top:0">Treinos no Garmin, feedback depois de cada corrida.</p>
    <form class="form" id="form-login">
      <label class="campo">E-mail<input name="email" type="email" autocomplete="email" required></label>
      <label class="campo">Senha<input name="senha" type="password" autocomplete="current-password" required></label>
      <button class="btn prim">Entrar</button>
    </form>
    <p class="ref">Use o mesmo login das suas outras plataformas (cronograma, PHTLS).</p>
  </div></div>`;
  const f = document.getElementById('form-login');
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(f.querySelector('button'), async () => {
      const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.senha.value });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message);
    });
  });
}

async function salvarPerfil(campos, msg = 'Salvo.') {
  const { data, error } = await sb.from('corrida_perfil').update(campos).eq('user_id', S.sessao.user.id).select().single();
  if (error) throw error;
  S.perfil = data; render(); toast(msg);
}

function ligarFormsPerfil() {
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
      await salvarPerfil({ vdot, prova_ref_dist_m: dist, prova_ref_tempo_s: tempo || S.perfil.prova_ref_tempo_s }, `VDOT ${br1(vdot)} salvo. Gere um novo bloco para aplicar.`);
    });
  });
  const fm = document.getElementById('form-meta');
  fm?.addEventListener('submit', (e) => {
    e.preventDefault();
    comCarga(fm.querySelector('button'), () => salvarPerfil({
      meta_tempo_s: lerTempo(fm.meta.value) || null, meta_data: fm.meta_data.value || null,
      fc_teto_longo: Number(fm.teto.value) || 152, fc_z2_max: Number(fm.z2.value) || 142, fc_repouso: Number(fm.rep.value) || null, nome: fm.nome.value.trim() || null,
    }));
  });
  const fs = document.getElementById('form-semana');
  fs?.addEventListener('submit', (e) => {
    e.preventDefault();
    const st = {};
    for (const d of [0, 1, 2, 3, 4, 5, 6]) if (fs['d' + d].value) st[d] = fs['d' + d].value;
    comCarga(fs.querySelector('button'), () => salvarPerfil({ semana_tipo: st }, 'Semana salva. Vale para o próximo bloco.'));
  });
  document.getElementById('envio_auto')?.addEventListener('change', (e) => comCarga(null, () => salvarPerfil({ envio_auto: e.target.checked })));
}

document.addEventListener('change', (e) => {
  const m = e.target.closest('[data-mover]');
  if (!m) return;
  comCarga(null, async () => {
    const id = m.dataset.mover;
    const { error } = await sb.from('corrida_treinos').update({ data: m.value, status: 'planejado' }).eq('id', id);
    if (error) throw error;
    const t = S.treinos.find((x) => x.id === id);
    if (conectado() && t?.intervals_event_id) await api('enviar', { ids: [id] });
    await carregar(); fecharSheet(); render(); toast('Treino movido.');
  });
});

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-aba],[data-acao],[data-treino],[data-atividade],[data-enviar],[data-excluir],[data-vdot],[data-dia]');
  if (!el) {
    const lbl = e.target.closest('label');
    const inp = lbl?.querySelector('input[data-mover]');
    if (inp && e.target !== inp) { e.preventDefault(); try { inp.showPicker(); } catch (_) { inp.focus(); } }
    return;
  }
  if (el.dataset.aba) { S.aba = el.dataset.aba; fecharSheet(); render(); window.scrollTo(0, 0); return; }
  if (el.dataset.treino) return sheetTreino(el.dataset.treino);
  if (el.dataset.atividade) return sheetAtividade(el.dataset.atividade);
  if (el.dataset.dia) { const t = treinoDoDia(el.dataset.dia)[0]; if (t) sheetTreino(t.id); return; }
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
  if (acao === 'novo-bloco') return sheetNovoBloco();
  if (acao === 'carga') return sheetCarga();
  if (acao === 'nova-prova') return sheetProva(false);
  if (acao === 'novo-avulso') return sheetProva(true);
  if (acao === 'sync') {
    return comCarga(el, async () => {
      const r = await api('sincronizar', { dias: 30 });
      await carregar(); render();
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
  if (acao === 'sair') return sb.auth.signOut();
});

// ---------- início ----------
sb.auth.onAuthStateChange(async (_ev, sessao) => {
  const antes = S.sessao?.user?.id;
  S.sessao = sessao;
  if (!sessao) return render();
  if (antes === sessao.user.id && S.perfil) return;
  try { await carregar(); } catch (e) { toast(e.message, true); }
  render();
});
