// Conferência independente de cada corrida: refaz a conta volta a volta, sem usar o código do feedback, e avisa quando
// o que foi pedido, o que foi feito e a nota não batem. Serve para achar erro do Pace antes do corredor achar.
// Mesma cópia usada no servidor (supabase/functions/corrida-api/conferencia.js).
import { fmtPace } from './vdot.js';
import { folgaCalor } from './calor.js';

export const CONF_VERSAO = 1;
const TOL = 3;
const FORTES = ['R', 'I', 'T', 'P'];
const br = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
const tempo = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const dias = (a, b) => Math.round((new Date(a + 'T12:00:00Z') - new Date(b + 'T12:00:00Z')) / 864e5);
const tolDe = (p) => (p.zona === 'E' ? TOL : p.dist_m && p.dist_m <= 400 || p.tempo_s && p.tempo_s <= 120 ? 6 : p.dist_m && p.dist_m <= 800 || p.tempo_s && p.tempo_s <= 240 ? 4 : TOL);

// põe cada volta na etapa do treino em que ela caiu, consumindo as etapas na ordem (por distância ou por tempo)
function alinhar(voltas, etapas) {
  const out = [];
  let i = 0, falta = null;
  for (const v of voltas) {
    if (i < etapas.length && falta == null) falta = etapas[i].dist_m || etapas[i].tempo_s;
    out.push({ v, i: Math.min(i, etapas.length - 1), extra: i >= etapas.length });
    if (i >= etapas.length) continue;
    const e = etapas[i], meta = e.dist_m || e.tempo_s;
    falta -= e.dist_m ? v.dist_m : v.tempo_s;
    if (falta <= Math.max(meta * 0.04, e.dist_m ? 30 : 6)) { i++; falta = null; }
  }
  return out;
}

const alvoTxt = (p) => (p.zona === 'Z2' ? `FC até ${p.fc_max}` : p.zona === 'rec' ? 'recuperação' : p.min && p.max ? `${fmtPace(p.min)}–${fmtPace(p.max)}` : 'livre');

// treinos: os do corredor (para achar corrida que ficou sem treino) · situacao: Foco de carga { baixo, alto, anaer }
export function conferir({ atividade: a, treino = null, fb = null, treinos = [], situacao = null }) {
  const avisos = [], linhas = [];
  const voltas = (a.intervalos || []).filter((v) => (v.dist_m > 0 || v.tempo_s > 1));
  const det = fb?.detalhes || {}, partes = det.nota_partes || [];

  // ---------- a corrida está ligada ao treino certo? ----------
  if (!treino) {
    const perto = treinos.filter((t) => t.status !== 'realizado' && Math.abs(dias(a.data, t.data)) <= 6);
    const t = perto.find((x) => norm(x.titulo) && norm(a.nome).endsWith(norm(x.titulo)))
      || perto.find((x) => x.data === a.data && x.distancia_m && Math.abs(a.distancia_m - x.distancia_m) <= x.distancia_m * 0.15);
    if (t) avisos.push(`A corrida ficou sem treino, mas parece ser "${t.titulo}", de ${t.data.split('-').reverse().slice(0, 2).join('/')}.`);
  } else if (!det.feito && / - /.test(a.nome || '') && treino.titulo && !norm(a.nome).endsWith(norm(treino.titulo))) {
    avisos.push(`O relógio gravou "${String(a.nome).split(' - ').slice(1).join(' - ')}", e a nota foi dada pelo treino "${treino.titulo}".`);
  }
  if (treino?.adaptado_em && treino.enviado_em && new Date(treino.adaptado_em) - new Date(treino.enviado_em) > 60000)
    avisos.push('O treino mudou depois do último envio ao Garmin: o relógio pode ter rodado outra versão.');

  // ---------- os dados estão inteiros? ----------
  const soma = voltas.reduce((s, v) => s + (Number(v.dist_m) || 0), 0);
  if (voltas.length && Math.abs(soma - a.distancia_m) > Math.max(150, a.distancia_m * 0.03)) avisos.push(`As voltas somam ${br(soma / 1000, 2)} km e a corrida tem ${br(a.distancia_m / 1000, 2)} km.`);
  if (!voltas.length && treino) avisos.push('A corrida veio sem as voltas: a nota usa só as médias.');
  const semFc = voltas.filter((v) => v.dist_m >= 100 && !v.fc_media).length;
  if (semFc && semFc >= voltas.length * 0.2) avisos.push('Faltam dados de FC em parte da corrida.');
  const fcLim = Number(a.extras?.fc_max_atleta) || 0;
  if (fcLim && a.fc_max > fcLim + 8) avisos.push(`FC máxima de ${a.fc_max} bpm, acima do seu máximo conhecido (${fcLim}): pode ser leitura errada do sensor.`);

  // ---------- o que o treino pedia, volta a volta ----------
  // no calor, a nota aceita um limite mais lento (calor.js); a conferência usa a mesma folga
  const etapas = folgaCalor(treino?.estrutura, Number(det.calor?.pct) || 0).flatMap((s) => Array.from({ length: s.reps || 1 }, () => s.passos || []).flat()).filter((p) => p.dist_m || p.tempo_s);
  const jun = {}; // soma por etapa
  if (etapas.length && voltas.length) {
    let km = 0;
    for (const { v, i, extra } of alinhar(voltas, etapas)) {
      const p = etapas[i];
      km += v.dist_m;
      if (!extra) { const j = (jun[i] ||= { d: 0, t: 0, fc: 0, tfc: 0, ok: 0 }); j.d += v.dist_m; j.t += v.tempo_s; if (v.fc_media) { j.fc += v.fc_media * v.tempo_s; j.tfc += v.tempo_s; } }
      if (v.dist_m < 100 || !v.pace_s_km) continue;
      const pace = Math.round(v.pace_s_km);
      const ok = extra || p.zona === 'rec' || p.zona === 'P' ? null
        : p.zona === 'Z2' ? (v.fc_media ? v.fc_media <= p.fc_max : null)
        : p.min && p.max ? pace >= p.min - tolDe(p) && pace <= p.max + tolDe(p) : null;
      if (ok && !extra) jun[i].ok += v.dist_m;
      linhas.push({ km: Math.round(km / 100) / 10, dist_m: Math.round(v.dist_m), pedido: extra ? 'além do plano' : alvoTxt(p), pace, tempo: tempo(v.tempo_s), fc: v.fc_media || null, ok });
    }
  }

  // ---------- a nota bate com a conta? ----------
  if (treino && fb && fb.nota == null && treino.tipo !== 'prova') avisos.push('O treino ficou sem nota.');
  if (fb?.nota != null && partes.length) {
    const s = partes.reduce((x, p) => x + p.pts, 0);
    if (Math.abs(s - fb.nota) > 1) avisos.push(`A nota é ${fb.nota}, mas as partes somam ${br(s)}.`);
    if (partes.some((p) => p.pts > p.max + 0.05 || p.pts < 0)) avisos.push('Uma parte da nota passou do limite dela.');
  }
  const pr = partes.find((p) => /^Ritmo/.test(p.nome)), pf = partes.find((p) => /^FC/.test(p.nome));
  const longo = ['longo', 'leve'].includes(treino?.tipo);
  if (longo && etapas.length && linhas.length) {
    // ritmo: parte dos km pedidos por ritmo que ficou na faixa
    const ir = etapas.map((p, i) => i).filter((i) => etapas[i].zona === 'E' && etapas[i].dist_m && jun[i]);
    const d = ir.reduce((s, i) => s + jun[i].d, 0), certo = ir.reduce((s, i) => s + jun[i].ok, 0);
    if (pr && d && treino.tipo === 'longo') {
      const esp = pr.max * (certo / d);
      if (Math.abs(esp - pr.pts) > pr.max * 0.1) avisos.push(`Ritmo: pela conferência seriam ${br(esp)} de ${pr.max} pontos, e a nota deu ${br(pr.pts)}.`);
    }
    // FC: nas etapas pedidas pela FC, média até o teto não pode ter sido tratada como acima dele
    const iz = etapas.map((p, i) => i).filter((i) => etapas[i].zona === 'Z2' && jun[i]?.tfc);
    if (pf && iz.length) {
      const fc = Math.round(iz.reduce((s, i) => s + jun[i].fc, 0) / iz.reduce((s, i) => s + jun[i].tfc, 0)), teto = etapas[iz[0]].fc_max;
      const punido = /acima do teto/.test(pf.motivo || '');
      if (fc <= teto - 1 && punido) avisos.push(`FC: média de ${fc} bpm, dentro do teto de ${teto}, mas a nota descontou como acima dele.`);
      if (fc > teto + 1 && !punido) avisos.push(`FC: média de ${fc} bpm, acima do teto de ${teto}, e a nota não descontou.`);
    }
    if (treino.tipo === 'longo' && situacao?.alto === 'excesso' && !iz.length && etapas.every((p) => p.zona === 'E')) avisos.push('Com o aeróbico alto em excesso, o longo deveria ter uma parte pela FC, e este saiu todo por ritmo.');
  }
  // tiros e limiar: quantos blocos fortes foram feitos e quantos ficaram na faixa
  const fortes = etapas.map((p, i) => i).filter((i) => ['R', 'I', 'T'].includes(etapas[i].zona));
  if (['tiros', 'limiar'].includes(treino?.tipo) && fortes.length && det.reps && !det.feito) {
    const feitos = fortes.filter((i) => jun[i] && (etapas[i].dist_m ? jun[i].d >= etapas[i].dist_m * 0.75 : jun[i].t >= etapas[i].tempo_s * 0.75));
    const naFaixa = feitos.filter((i) => { const p = Math.round((jun[i].t / jun[i].d) * 1000), e = etapas[i]; return p >= e.min - tolDe(e) && p <= e.max + tolDe(e); }).length;
    const lidos = det.reps.length, certos = det.reps.filter((r) => r.status === 'alvo').length;
    if (feitos.length !== lidos) avisos.push(`A conferência achou ${feitos.length} de ${fortes.length} blocos fortes, e a nota contou ${lidos}.`);
    else if (Math.abs(naFaixa - certos) > 0) avisos.push(`A conferência achou ${naFaixa} blocos na faixa, e a nota contou ${certos}.`);
  }
  return { v: CONF_VERSAO, ok: !avisos.length, avisos, linhas };
}
