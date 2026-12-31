// Motor de feedback: compara a atividade realizada com o treino planejado.
// Mesma cópia usada no servidor (supabase/functions/corrida-api/feedback.js).
import { zonasDePace, fmtPace, calcularVdot, vdotPorPace } from './vdot.js';
import { passoPrincipal } from './estrutura.js';
import { calorDaNota, folgaCalor } from './calor.js';

const TOL = 3; // tolerância em s/km fora da faixa
const media = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const r1 = (x) => Math.round(x * 10) / 10;
const br = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
const kmt = (m) => br(m / 1000, 2);

function classificar(pace, min, max, tol = TOL) {
  if (pace < min - tol) return 'rapido';
  if (pace > max + tol) return 'lento';
  return 'alvo';
}

// Em tiros curtos o pace do GPS oscila mais (poucos metros de erro já mudam vários s/km),
// então a tolerância em torno da faixa cresce quanto mais curto o tiro.
function tolTiro(alvo) {
  const d = alvo?.dist_m, t = alvo?.tempo_s;
  if ((d && d <= 400) || (t && t <= 120)) return 6;
  if ((d && d <= 800) || (t && t <= 240)) return 4;
  return TOL;
}

// Junta voltas seguidas em um trecho só (distância e tempo somados, FC ponderada pelo tempo)
function juntar(voltas) {
  if (voltas.length === 1) return voltas[0];
  const soma = (k) => voltas.reduce((s, v) => s + (Number(v[k]) || 0), 0);
  const dist_m = soma('dist_m'), tempo_s = soma('tempo_s');
  const comFc = voltas.filter((v) => v.fc_media && v.tempo_s);
  const tFc = comFc.reduce((s, v) => s + v.tempo_s, 0);
  return {
    tipo: voltas[0].tipo, dist_m, tempo_s, pace_s_km: dist_m && tempo_s ? (tempo_s / dist_m) * 1000 : null,
    fc_media: tFc ? Math.round(comFc.reduce((s, v) => s + v.fc_media * v.tempo_s, 0) / tFc) : null,
    fc_max: Math.max(0, ...voltas.map((v) => v.fc_max || 0)) || null,
  };
}

// O relógio encerra o tiro quando ELE mede a distância; a volta gravada chega com alguns metros a mais ou a menos
// (GPS refeito depois). Faltou só isso: o tiro foi completo. Quem corre para quando o relógio manda, então não perde ponto.
export function volumeDoTiro(feito, meta, porTempo = false) {
  const folga = porTempo ? 5 : Math.min(Math.max(30, meta * 0.03), meta * 0.1);
  return feito < meta && meta - feito <= folga ? meta : feito;
}

// voltas do mesmo tiro têm ritmo parecido (pedaços com menos de 100 m oscilam demais no GPS)
function uniforme(voltas) {
  const ps = voltas.filter((v) => v.dist_m >= 100).map((v) => v.pace_s_km);
  return ps.length < 2 || Math.max(...ps) <= Math.min(...ps) * 1.12;
}

// Segue as voltas na ordem do treino planejado (aquecimento → repetições e pausas → desaquecimento).
// A volta automática de 1 km do relógio parte as etapas longas em pedaços (1600 m vira 1000 + 600),
// então voltas seguidas no mesmo ritmo são somadas até fechar a etapa.
// Devolve só as repetições, ou null se as voltas não seguem o plano.
function repeticoesPeloPlano(atividade, estrutura, alvo) {
  const voltas = (atividade.intervalos || []).filter((i) => i.dist_m > 0 || i.tempo_s > 1);
  const etapas = (estrutura || []).flatMap((sec) => Array.from({ length: sec.reps || 1 }, () => sec.passos || []).flat());
  const qualidade = (p) => ['R', 'I', 'T'].includes(p.zona);
  const ultima = etapas.map(qualidade).lastIndexOf(true);
  if (ultima < 0 || !voltas.length) return null;
  const reps = [], leves = [];
  let i = 0;
  for (const p of etapas.slice(0, ultima + 1)) {
    const un = p.dist_m ? 'dist_m' : 'tempo_s', meta = p[un];
    if (!meta) return null;
    if (i >= voltas.length) break; // treino encerrado antes do fim
    const tol = Math.max(meta * 0.12, un === 'tempo_s' ? 10 : 30);
    // sobra curta do aquecimento antes do tiro: as voltas não seguem o plano
    if (qualidade(p) && voltas[i].dist_m < Math.min(100, (p.dist_m || 1000) / 2)) return null;
    const partes = [voltas[i++]];
    let soma = Number(partes[0][un]) || 0;
    while (i < voltas.length) {
      const v = voltas[i], ant = partes[partes.length - 1], prox = soma + (Number(v[un]) || 0);
      const mesmoRitmo = v.pace_s_km && ant.pace_s_km && v.pace_s_km < ant.pace_s_km * 1.25 && v.pace_s_km > ant.pace_s_km * 0.8;
      if (!mesmoRitmo || Math.abs(prox - meta) >= Math.abs(soma - meta)) break;
      partes.push(v); soma = prox; i++;
    }
    const fim = i >= voltas.length;
    if (Math.abs(soma - meta) > tol && !(fim && soma < meta)) return null;
    if (!qualidade(p)) { if (p.zona === 'E') leves.push(juntar(partes).pace_s_km); continue; }
    if (soma >= meta * 0.75) reps.push({ ...juntar([...partes]), partes });
  }
  // trava: tiro tem de ser rápido (perto do alvo ou, se saiu lento, bem mais rápido que o aquecimento
  // feito no dia) e de ritmo uniforme. Desaquecimento no lugar do último tiro cai aqui.
  const depois = voltas.slice(i).filter((v) => v.dist_m > 300 && v.pace_s_km).map((v) => v.pace_s_km);
  const leve = leves.length && depois.length ? Math.min(...leves, ...depois) : null; // só compara se houve desaquecimento
  // aquecimento, pausas e desaquecimento fecharam com o plano: o treino foi seguido etapa por etapa,
  // então um tiro que saiu lento continua sendo tiro
  const restoPlano = etapas.slice(ultima + 1).filter((p) => p.dist_m).reduce((s, p) => s + p.dist_m, 0);
  // a pausa depois do último tiro não é desaquecimento: pula as voltas dela (por tempo)
  const pausaFim = etapas[ultima + 1]?.zona === 'rec' ? etapas[ultima + 1].tempo_s || 0 : 0;
  let k0 = i;
  for (let t = 0; k0 < voltas.length && t + (Number(voltas[k0].tempo_s) || 0) / 2 < pausaFim; k0++) t += Number(voltas[k0].tempo_s) || 0;
  const restoFeito = depois.length ? voltas.slice(k0).filter((v) => v.pace_s_km).reduce((s, v) => s + v.dist_m, 0) : 0;
  const completo = restoPlano > 0 && Math.abs(restoFeito - restoPlano) <= restoPlano * 0.1 && etapas.slice(0, ultima).some((p) => p.zona === 'rec');
  // (e a ponta depois da volta automática pode sair mais lenta: 31/12/2026, 1029 m a 4:51 + 180 m a 5:44)
  const valido = (r) => completo || (uniforme(r.partes) && (r.pace_s_km < alvo.max + 25 || (leve && r.pace_s_km < leve * 0.94)));
  // ponta em ritmo de trote e o resto em ritmo de tiro: é aquecimento ou desaquecimento grudado no tiro
  const semPausa = !etapas.some((p) => p.zona === 'rec');
  const grudado = ({ partes }) => partes.length > 1 && [0, ...(semPausa ? [partes.length - 1] : [])].some((k) => {
    const resto = juntar(partes.filter((_, j) => j !== k)), v = partes[k];
    return v.pace_s_km >= alvo.max + 25 && resto.pace_s_km < alvo.max + 25 && v.pace_s_km > resto.pace_s_km * 1.04;
  });
  if (reps.some(grudado)) return null;
  while (reps.length && !valido(reps[reps.length - 1])) reps.pop();
  if (!reps.length || !reps.every(valido)) return null;
  return reps.map(({ partes: _, ...r }) => r);
}

// Identifica os esforços principais nos intervalos da atividade
function esforcos(atividade, alvo, estrutura) {
  const peloPlano = alvo ? repeticoesPeloPlano(atividade, estrutura, alvo) : null;
  if (peloPlano) return peloPlano;
  const ints = (atividade.intervalos || []).filter((i) => i.pace_s_km && i.dist_m > 50);
  const work = ints.filter((i) => i.tipo === 'WORK');
  if (!alvo) return work;
  // trechos com a distância/duração do tiro planejado e mais rápidos que o leve
  const parecido = (i) => (alvo.dist_m ? Math.abs(i.dist_m - alvo.dist_m) <= alvo.dist_m * 0.25
    : alvo.tempo_s ? Math.abs(i.tempo_s - alvo.tempo_s) <= alvo.tempo_s * 0.25 : true);
  const forte = (i) => i.pace_s_km < alvo.max + 25;
  // O Intervals.icu às vezes marca todas as voltas como WORK (aquecimento e recuperações
  // inclusive), então o filtro vale também para as voltas WORK.
  // voltas fortes seguidas, partidas pela volta automática, contam como um esforço só
  const todas = (atividade.intervalos || []).filter((i) => i.dist_m > 0 || i.tempo_s > 1);
  const blocos = [];
  let aberto = null;
  for (const v of todas) {
    if (!v.pace_s_km || v.tipo === 'RECOVERY' || !forte(v)) { aberto = null; continue; }
    if (aberto && uniforme([...aberto, v])) aberto.push(v);
    else blocos.push(aberto = [v]);
  }
  const juntos = blocos.map(juntar).filter(parecido);
  if (juntos.length) return juntos;
  // trava: só entram voltas rápidas do tamanho do tiro. Sem nenhuma, melhor não avaliar
  // do que contar aquecimento como tiro.
  return (work.length ? work : ints).filter((i) => parecido(i) && forte(i));
}

// O relógio rodou outro treino (ex.: plano de 15 min contínuos, feito 3 × 1000 m): nenhuma volta tem o tamanho
// planejado, mas dá para ler as repetições quando são 2 ou mais blocos fortes, de tamanho parecido e com pausa
// entre eles. Sem esse desenho claro devolve null, e o treino segue sem nota.
function outraSessao(atividade, alvo, tipo, z) {
  const meio = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const voltas = (atividade.intervalos || []).filter((i) => i.dist_m > 0 || i.tempo_s > 1);
  const blocos = [];
  let aberto = null, pausa = 0;
  for (const v of voltas) {
    if (!v.pace_s_km || v.tipo === 'RECOVERY' || v.pace_s_km >= alvo.max + 25) { aberto = null; pausa += Number(v.tempo_s) || 0; continue; }
    if (aberto && uniforme([...aberto.partes, v])) aberto.partes.push(v);
    else { blocos.push(aberto = { partes: [v], antes: pausa }); pausa = 0; }
  }
  const reps = blocos.map((b) => ({ ...juntar(b.partes), antes: b.antes }));
  if (reps.length < 2 || reps.slice(1).some((r) => r.antes < 20)) return null;
  const d = meio(reps.map((r) => r.dist_m)), t = meio(reps.map((r) => r.tempo_s));
  if (reps.some((r) => Math.abs(r.dist_m - d) > d * 0.15)) return null;
  if (tipo === 'limiar' ? t < 180 : t < 30 || t >= 420 || d < 150) return null;
  const passo = d >= 700 ? 100 : 50, dist_m = Math.round(d / passo) * passo;
  const zona = tipo === 'limiar' ? 'T' : dist_m <= 400 ? 'R' : 'I';
  const faixa = zona === alvo.zona ? alvo : z[zona];
  return {
    work: reps.map(({ antes: _, ...r }) => r),
    alvo: { zona, min: faixa.min, max: faixa.max, reps: reps.length, dist_m },
    feito: { reps: reps.length, dist_m, rec: Math.round(meio(reps.slice(1).map((r) => r.antes)) / 15) * 15 },
  };
}

export const FB_VERSAO = 11;

// Leve e longo: compara cada volta com o alvo da etapa em que ela caiu (mesma margem de 3 s/km do visor do relógio).
// Devolve o que foi corrido nas etapas guiadas pelo ritmo e a FC média das etapas guiadas pela FC;
// null quando não há voltas ou quando a etapa é por tempo (não dá para saber em que km ela acabou).
// No treino "leve", ir mais devagar que a faixa não é erro.
function porEtapa(atividade, treino) {
  const etapas = [];
  let ini = 0;
  for (const p of (treino.estrutura || []).flatMap((s) => Array.from({ length: s.reps || 1 }, () => s.passos || []).flat())) {
    if (!p.dist_m) { if (!etapas.length) return null; break; }
    etapas.push({ ...p, ini, fim: ini += p.dist_m });
  }
  const voltas = (atividade.intervalos || []).filter((v) => v.dist_m > 0);
  if (!etapas.length || voltas.filter((v) => v.dist_m >= 100).length < 2) return null;
  const r = { total: 0, certo: 0, lento: 0, rapido: 0, min: null, max: null, saiu_km: null, pace_fora: null, fc: null };
  let pos = 0, tFc = 0, sFc = 0, tFora = 0, dFora = 0;
  for (const v of voltas) {
    const meio = pos + v.dist_m / 2, e = etapas.find((x) => meio < x.fim);
    const comeco = pos;
    pos += v.dist_m;
    if (!e || v.dist_m < 100 || !v.pace_s_km) continue;
    if (e.zona === 'Z2') { if (v.fc_media && v.tempo_s) { sFc += v.fc_media * v.tempo_s; tFc += v.tempo_s; } continue; }
    if (!e.min || !e.max || e.zona === 'rec') continue;
    const c = classificar(Math.round(v.pace_s_km), e.min, e.max);
    r.total += v.dist_m;
    if (r.min == null) { r.min = e.min; r.max = e.max; }
    if (c === 'alvo' || (c === 'lento' && treino.tipo === 'leve')) { r.certo += v.dist_m; continue; }
    r[c] += v.dist_m; dFora += v.dist_m; tFora += (v.pace_s_km * v.dist_m) / 1000;
    if (r.saiu_km == null) r.saiu_km = Math.round(comeco / 1000) + 1;
  }
  if (dFora) r.pace_fora = Math.round((tFora / dFora) * 1000);
  if (tFc) r.fc = Math.round(sFc / tFc);
  return r;
}

// Longo: até que km o ritmo leve foi mantido com a FC dentro do teto (média da volta). Um km fora, sozinho, não encerra
// (semáforo, subida, água); dois seguidos, sim. É o que faz a parte por ritmo do próximo longo crescer ou diminuir.
export function kmSustentados(atividade, paceMax, teto) {
  const vs = (atividade.intervalos || []).filter((v) => v.dist_m > 0);
  const grandes = vs.filter((v) => v.dist_m >= 100 && v.pace_s_km);
  if (grandes.length < 3 || grandes.some((v) => !v.fc_media)) return null;
  const bom = (v) => Math.round(v.pace_s_km) <= paceMax + TOL && v.fc_media <= teto;
  let pos = 0, ate = 0, perdao = 1;
  for (const v of vs) {
    pos += v.dist_m;
    if (v.dist_m < 100 || !v.pace_s_km) continue;
    if (bom(v)) { ate = pos; continue; }
    const prox = grandes[grandes.indexOf(v) + 1];
    if (perdao && prox && bom(prox)) { perdao--; continue; }
    break;
  }
  return Math.floor(ate / 1000 + 0.15);
}

// esforços rápidos (mais rápidos que o limiar, até 7 min) — candidatos a tiros
function rapidosDe(atividade, z) {
  const ints = (atividade.intervalos || []).filter((i) => i.pace_s_km && i.dist_m > 100);
  return ints.filter((i) => i.tipo !== 'RECOVERY' && i.pace_s_km < z.T.max + 5 && i.tempo_s >= 30 && i.tempo_s < 420);
}

// tiros: 4+ esforços rápidos com recuperação entre eles · prova/teste: esforço contínuo mais rápido que o limiar
// longo: ≥ 9 km ou ≥ 60 min · resto: leve
export function inferirTipo(atividade, z) {
  const ints = (atividade.intervalos || []).filter((i) => i.pace_s_km && i.dist_m > 50);
  const rap = rapidosDe(atividade, z);
  if (rap.length >= 4) {
    const i0 = ints.indexOf(rap[0]), i1 = ints.indexOf(rap[rap.length - 1]);
    const pausas = ints.slice(i0, i1 + 1).filter((i) => i.tipo === 'RECOVERY' || i.pace_s_km > z.T.max + 30).length;
    if (pausas >= 1) return 'tiros';
  }
  if (atividade.distancia_m >= 2900 && atividade.distancia_m <= 21500 && atividade.pace_s_km < z.T.min - 3) return 'prova';
  if (atividade.distancia_m >= 9000 || atividade.tempo_mov_s >= 3600) return 'longo';
  return 'leve';
}

// monta um "treino" sintético a partir dos tiros identificados (zona mais próxima do ritmo médio)
function tirosInferidos(atividade, z) {
  const rap = rapidosDe(atividade, z);
  const med = (a) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
  const pm = med(rap.map((r) => r.pace_s_km)), tm = med(rap.map((r) => r.tempo_s)), dm = med(rap.map((r) => r.dist_m));
  const centro = (k) => (z[k].min + z[k].max) / 2;
  let zona = ['R', 'I', 'T'].sort((a, b) => Math.abs(pm - centro(a)) - Math.abs(pm - centro(b)))[0];
  if (tm >= 360) zona = 'T';
  const cinza = pm > z.I.max + 3 && pm < z.T.min - 3;
  const dist = Math.round(dm / 50) * 50;
  return {
    tipo: zona === 'T' ? 'limiar' : 'tiros', distancia_m: atividade.distancia_m, _inferido: true, _reps: rap, _cinza: cinza,
    estrutura: [{ secao: 'Principal', reps: rap.length, passos: [{ zona, min: z[zona].min - 5, max: z[zona].max + 5, dist_m: dist }] }],
  };
}

// zonas do Garmin, temperatura e metades (vindos do fluxo segundo a segundo)
function pontosExtras(atividade, add, detalhes) {
  const x = atividade.extras || {};
  if (x.zonas?.length) {
    const acima = x.zonas.filter((zz) => zz.zona >= 3).reduce((s, zz) => s + (zz.pct || 0), 0);
    detalhes.pct_acima_z2 = acima;
    const baixo = x.zonas.filter((zz) => zz.zona <= 2).reduce((s, zz) => s + (zz.pct || 0), 0);
    return { acima, baixo, temp: x.temp_media };
  }
  return { acima: null, temp: x.temp_media };
}

export function gerarFeedback(args) {
  // calor: a faixa que vale na nota abre no limite lento (o rápido fica igual)
  const c = calorDaNota(args.treino, args.atividade);
  const fb = avaliar(c ? { ...args, treino: { ...args.treino, estrutura: folgaCalor(args.treino.estrutura, c.pct) } } : args);
  fb.detalhes = { ...(fb.detalhes || {}), v: FB_VERSAO, ...(c ? { calor: c } : {}) };
  if (c?.seg) fb.pontos.push({ tipo: 'info', texto: `Calor de ${Math.round(c.temp)} °C com umidade de ${Math.round(c.ur)}% (${c.fonte}): a nota aceitou até ${c.seg} s/km mais lento no ritmo pedido. Quem segurou o ritmo original também fica com a nota cheia.` });
  return fb;
}

function avaliar({ treino, atividade, perfil }) {
  // tiros/limiar trocados por rodagem leve (dor no check-in) são avaliados como leve
  if (['tiros', 'limiar'].includes(treino?.tipo) && treino.estrutura?.length && !treino.estrutura.some((sec) => sec.passos?.some((p) => ['T', 'I', 'R'].includes(p.zona)))) treino = { ...treino, tipo: 'leve' };
  const z = zonasDePace(Number(perfil.vdot));
  const pontos = [];
  const detalhes = {};
  const add = (tipo, texto) => pontos.push({ tipo, texto });
  const fcTeto = perfil.fc_teto_longo || 152;

  // ---------- atividade sem treino planejado ----------
  // corrida sem plano: reconhece longo/leve pelos dados e avalia como tal
  if (!treino) {
    const t = inferirTipo(atividade, z);
    if (t === 'tiros') {
      const sint = tirosInferidos(atividade, z);
      const fb = avaliar({ treino: sint, atividade, perfil });
      fb.detalhes.tipo_inferido = sint.tipo;
      const zr = sint.estrutura[0].passos[0];
      fb.pontos.unshift({ tipo: 'info', texto: `Sem treino planejado: identifiquei ${sint._reps.length} tiros de ~${zr.dist_m} m, mais perto da zona ${zr.zona} (${fmtPace(z[zr.zona].min)}–${fmtPace(z[zr.zona].max)}/km).` });
      if (sint._cinza) fb.pontos.push({ tipo: 'alerta', texto: `Ritmo médio dos tiros entre o VO₂máx (${fmtPace(z.I.min)}–${fmtPace(z.I.max)}) e o limiar (${fmtPace(z.T.min)}–${fmtPace(z.T.max)}): zona cinzenta, que cansa quase como I e rende menos que cada uma delas. Nos treinos do plano o alvo vem definido.` });
      fb.resumo = `${sint.tipo === 'limiar' ? 'Limiar' : 'Tiros'} (sem plano): ${fb.resumo.charAt(0).toLowerCase()}${fb.resumo.slice(1)}`;
      return fb;
    }
    if (t === 'prova') {
      const fb = avaliar({ treino: { tipo: 'prova', _inferido: true }, atividade, perfil });
      fb.detalhes.tipo_inferido = 'prova';
      const temp = atividade.extras?.temp_media;
      if (temp != null && temp >= 25) fb.pontos.push({ tipo: 'info', texto: `Feito a ${Math.round(temp)} °C: no calor o tempo piora cerca de 1–3%, então seu VDOT real tende a ser um pouco maior que ${br(fb.detalhes.vdot_estimado)}.` });
      fb.resumo = `Teste (sem plano): ${fb.resumo.replace(/^Prova\/teste: /, '')}`;
      return fb;
    }
    if (t === 'longo' || t === 'leve') {
      const fb = avaliar({ treino: { tipo: t, distancia_m: atividade.distancia_m, estrutura: [], _inferido: true }, atividade, perfil });
      fb.detalhes.tipo_inferido = t;
      fb.resumo = `${t === 'longo' ? 'Longo' : 'Leve'} (sem plano): ${fb.resumo.charAt(0).toLowerCase()}${fb.resumo.slice(1)}`;
      if (fb.sugestao === 'Perfeito. Siga o plano.') fb.sugestao = 'Registrado como referência para o próximo treino do mesmo tipo.';
      return fb;
    }
  }
  if (!treino) {
    const p = atividade.pace_s_km;
    let zona = 'acima do limiar';
    if (p >= z.E.min - TOL) zona = 'leve (E)';
    else if (p >= z.T.max) zona = 'moderado (entre leve e limiar)';
    else if (p >= z.T.min - TOL) zona = 'limiar (T)';
    add('info', `Corrida livre de ${kmt(atividade.distancia_m)} km a ${fmtPace(p)}/km — intensidade ${zona}.`);
    if (atividade.fc_media) add('info', `FC média ${atividade.fc_media} bpm${atividade.fc_max ? `, máxima ${atividade.fc_max}` : ''}.`);
    if (zona.startsWith('moderado')) add('alerta', 'A zona moderada cansa quase como o limiar e rende menos adaptação. Nos dias sem treino marcado, prefira leve de verdade.');
    if (atividade.distancia_m >= 4900 && atividade.distancia_m <= 5200 && p < z.T.min) {
      detalhes.vdot_estimado = r1(calcularVdot(atividade.distancia_m, atividade.tempo_mov_s));
    }
    return { nota: null, resumo: `Atividade sem treino planejado (${zona}).`, pontos, sugestao: 'Registrada para o histórico de carga. Sem ajuste no plano.', detalhes };
  }

  // treino guiado por FC (aeróbico baixo): volume medido em tempo
  const passoFc = (treino.estrutura || []).flatMap((s) => s.passos).find((p) => p.zona === 'Z2');
  const tempoPlan = passoFc ? (treino.estrutura || []).reduce((t, s) => t + s.passos.reduce((u, p) => u + (p.tempo_s || 0), 0) * (s.reps || 1), 0) : 0;
  const distPlan = treino.distancia_m || 0;
  // treinos de qualidade: o volume que conta é o do bloco principal (a recuperação pode ser caminhando)
  const qualidade = treino.tipo === 'tiros' || treino.tipo === 'limiar';
  let alvoQ = qualidade ? (passoPrincipal(treino.estrutura) || { reps: 1, min: z.T.min, max: z.T.max, zona: 'T' }) : null;
  let workQ = qualidade ? (treino._reps || esforcos(atividade, alvoQ, treino.estrutura)) : null;
  // treino diferente do planejado: avalia o que foi feito, comparando o tempo forte com o do plano
  const outro = qualidade && !workQ.length ? outraSessao(atividade, alvoQ, treino.tipo, z) : null;
  const fortePlan = outro ? alvoQ.reps * (alvoQ.tempo_s || (alvoQ.dist_m / 1000) * ((alvoQ.min + alvoQ.max) / 2)) : 0;
  if (outro) { alvoQ = outro.alvo; workQ = outro.work; detalhes.feito = outro.feito; }
  const unidQ = outro ? 'tempo_s' : alvoQ?.dist_m ? 'dist_m' : alvoQ?.tempo_s ? 'tempo_s' : null;
  const princPlan = outro ? fortePlan : unidQ ? alvoQ.reps * alvoQ[unidQ] : 0;
  const princFeito = princPlan && workQ.length ? workQ.reduce((s, w) => s + (Number(w[unidQ]) || 0), 0) : 0;
  // volume que vale na nota: tiro encerrado pelo relógio conta inteiro
  const princVale = !princFeito ? 0 : outro ? princFeito : workQ.reduce((s, w) => s + volumeDoTiro(Number(w[unidQ]) || 0, alvoQ[unidQ], unidQ === 'tempo_s'), 0);
  const cumprimento = tempoPlan ? Math.min(1, atividade.tempo_mov_s / tempoPlan)
    : princFeito ? Math.min(1, princVale / princPlan)
    : distPlan ? Math.min(1, atividade.distancia_m / distPlan) : 1;
  detalhes.cumprimento = Math.round(cumprimento * 100);
  // dose menor que a do plano: conta como repetições faltando
  if (outro) alvoQ.reps = Math.max(alvoQ.reps, Math.round(alvoQ.reps / cumprimento));
  const feito = tempoPlan ? `${Math.round(atividade.tempo_mov_s / 60)} de ${Math.round(tempoPlan / 60)} min`
    : princFeito ? (unidQ === 'dist_m' ? `${kmt(princFeito)} de ${br(princPlan / 1000)} km de ${treino.tipo === 'limiar' ? 'limiar' : 'tiros'}`
      : `${Math.round(princFeito / 60)} de ${Math.round(princPlan / 60)} min de ${treino.tipo === 'limiar' ? 'limiar' : 'tiros'}`)
    : `${kmt(atividade.distancia_m)} de ${br(distPlan / 1000)} km`;
  if (outro) {
    const nome = atividade.nome && !atividade.nome.includes(treino.titulo) ? `, gravado como "${atividade.nome}"` : '';
    add('info', `O treino do relógio não foi o do plano (${treino.titulo || 'outro formato'}): você fez ${outro.feito.reps} × ${outro.feito.dist_m} m${nome}. Avaliei o que você fez, comparando o tempo forte com o planejado.`);
  }
  if (treino._inferido) { /* sem plano: não há volume a cumprir */ }
  else if (cumprimento >= 0.95) add('ok', `Volume cumprido: ${feito}.`);
  else if (cumprimento >= 0.8) add('info', `Volume parcial: ${feito} (${detalhes.cumprimento}%).`);
  else add('alerta', `Volume abaixo do planejado: ${feito} (${detalhes.cumprimento}%).`);

  let nota, resumo, sugestao;

  // ---------- treinos de qualidade ----------
  if (treino.tipo === 'tiros' || treino.tipo === 'limiar') {
    const alvo = alvoQ;
    const work = workQ;
    const reps = work.map((w, i) => ({
      n: i + 1, dist_m: Math.round(w.dist_m), tempo_s: Math.round(w.tempo_s), pace: Math.round(w.pace_s_km),
      fc: w.fc_media || null, status: classificar(Math.round(w.pace_s_km), alvo.min, alvo.max, tolTiro(alvo)),
    }));
    detalhes.reps = reps;
    detalhes.alvo = { min: alvo.min, max: alvo.max_base ?? alvo.max, zona: alvo.zona, reps: alvo.reps, ...(alvo.max_base ? { max_calor: alvo.max } : {}) };

    if (!reps.length) {
      add('alerta', 'Não identifiquei os tiros nos dados, então não dei nota. Rode o treino estruturado no relógio (ele separa cada etapa em uma volta) para eu conseguir avaliar tiro a tiro.');
      const p = atividade.pace_s_km;
      nota = null; // sem leitura confiável não há nota, e o plano não é ajustado por ela
      resumo = `Treino feito, sem leitura dos tiros (pace médio ${fmtPace(p)}/km).`;
      sugestao = 'Na próxima, inicie o treino pelo menu Treinos do Garmin para registrar as etapas automaticamente.';
      return { nota, resumo, pontos, sugestao, detalhes };
    }

    const noAlvo = reps.filter((r) => r.status === 'alvo').length;
    const rapidos = reps.filter((r) => r.status === 'rapido').length;
    const lentos = reps.filter((r) => r.status === 'lento').length;
    const feitos = Math.min(reps.length, alvo.reps);
    const aderencia = noAlvo / Math.max(alvo.reps, reps.length);
    const paces = reps.map((r) => r.pace);
    const metade = Math.floor(paces.length / 2);
    const queda = paces.length >= 4 ? media(paces.slice(-metade)) - media(paces.slice(0, metade)) : 0;
    detalhes.queda_s_km = Math.round(queda);
    detalhes.pace_medio_tiros = Math.round(media(paces));
    const dp = Math.sqrt(media(paces.map((p) => (p - media(paces)) ** 2)));
    detalhes.variacao_s_km = Math.round(dp);

    add(noAlvo === reps.length ? 'ok' : 'info',
      `${noAlvo} de ${reps.length} ${treino.tipo === 'limiar' ? 'blocos' : 'tiros'} na faixa ${fmtPace(alvo.min)}–${fmtPace(alvo.max)}/km${tolTiro(alvo) > TOL ? ` (com margem de ±${tolTiro(alvo)} s/km do GPS)` : ''} (média ${fmtPace(detalhes.pace_medio_tiros)}/km).`);
    if (feitos < alvo.reps && !outro) add('alerta', `Foram ${reps.length} de ${alvo.reps} repetições planejadas.`);
    if (rapidos >= Math.ceil(reps.length / 2)) add('alerta', `${rapidos} acima do ritmo-alvo. Passar do alvo não aumenta o ganho e cobra na recuperação.`);
    if (lentos >= Math.ceil(reps.length / 2)) add('alerta', `${lentos} abaixo do ritmo-alvo — pode ser fadiga acumulada, calor, terreno ou um VDOT acima do momento atual.`);
    if (queda > 5) add('alerta', `Queda de ${Math.round(queda)} s/km da primeira para a segunda metade — você começou forte demais.`);
    else if (paces.length >= 4) add('ok', `Ritmo regular entre as repetições (variação de ±${Math.round(dp)} s/km).`);

    // VDOT implícito pelos tiros (se todos foram rápidos e consistentes)
    const fracao = alvo.zona === 'T' ? 0.88 : alvo.zona === 'I' ? 0.975 : 1.05;
    const vdotImpl = vdotPorPace(detalhes.pace_medio_tiros, fracao);
    if (rapidos >= Math.ceil(reps.length * 0.75) && queda <= 3 && vdotImpl > Number(perfil.vdot) + 0.5) {
      detalhes.vdot_sugerido = r1(Math.min(vdotImpl, Number(perfil.vdot) + 1.5));
      add('info', perfil.vdot_auto === false ? `Seus tiros indicam VDOT por volta de ${br(vdotImpl)}. Se isso se repetir, vale atualizar o VDOT para ${br(detalhes.vdot_sugerido)}.`
        : `Seus tiros indicam VDOT por volta de ${br(vdotImpl)}. Se o próximo treino de qualidade confirmar, o VDOT sobe sozinho para até ${br(Math.min(detalhes.vdot_sugerido, Number(perfil.vdot) + 1))}.`);
    }

    const regular = queda <= 5 ? 1 : 0.5;
    nota = Math.round(35 * cumprimento + 45 * aderencia + 10 * regular + 10 * (feitos / alvo.reps));
    const nomeRep = treino.tipo === 'limiar' ? 'blocos' : 'tiros';
    detalhes.nota_partes = [
      { nome: 'Volume', pts: r1(35 * cumprimento), max: 35, motivo: cumprimento < 1 ? feito : null },
      { nome: 'No ritmo-alvo', pts: r1(45 * aderencia), max: 45, motivo: noAlvo < Math.max(alvo.reps, reps.length) ? `${noAlvo} de ${Math.max(alvo.reps, reps.length)} ${nomeRep} na faixa` : null },
      { nome: 'Regularidade', pts: r1(10 * regular), max: 10, motivo: regular < 1 ? `queda de ${Math.round(queda)} s/km na 2ª metade` : null },
      { nome: 'Repetições', pts: r1(10 * (feitos / alvo.reps)), max: 10, motivo: feitos < alvo.reps ? `${feitos} de ${alvo.reps}` : null },
    ];
    resumo = aderencia >= 0.8 && queda <= 5 ? 'Sessão de qualidade bem executada.'
      : queda > 5 ? 'Sessão com queda de ritmo na segunda metade.'
      : aderencia >= 0.6 ? 'Sessão boa: a maioria das repetições no alvo.'
      : rapidos > lentos ? 'Sessão feita, mas forte demais em relação ao alvo.'
      : lentos > 0 ? 'Sessão abaixo do ritmo-alvo.' : 'Sessão parcialmente no alvo.';

    if (cumprimento < 0.8 || feitos < alvo.reps) sugestao = 'Repita esta sessão na mesma intensidade antes de progredir. Se foi cansaço, priorize sono e um leve de verdade antes do próximo treino forte.';
    else if (queda > 5) sugestao = 'Na próxima, faça os 2 primeiros tiros no limite mais lento da faixa e só acelere nos finais.';
    else if (rapidos >= Math.ceil(reps.length / 2) && !detalhes.vdot_sugerido) sugestao = 'Respeite o limite mais rápido da faixa. O objetivo é o estímulo certo, não o tiro mais rápido.';
    else if (detalhes.vdot_sugerido) sugestao = perfil.vdot_auto === false ? `Bom sinal de evolução. Se o próximo treino de qualidade vier igual, atualize o VDOT para ${br(detalhes.vdot_sugerido)} (no Perfil) e os paces se ajustam sozinhos.`
      : 'Bom sinal de evolução. Se o próximo treino de qualidade vier igual, o VDOT sobe sozinho e os ritmos dos treinos se ajustam.';
    else if (lentos >= Math.ceil(reps.length / 2)) sugestao = 'Mantenha a faixa na próxima sessão. Se ficar lento de novo com boa recuperação, reduzimos o VDOT em 0,5.';
    else sugestao = 'Mantenha a progressão do bloco como está.';
    return { nota: Math.max(0, Math.min(100, nota)), resumo, pontos, sugestao, detalhes };
  }

  // ---------- prova / teste ----------
  if (treino.tipo === 'prova') {
    const v = calcularVdot(atividade.distancia_m, atividade.tempo_mov_s);
    detalhes.vdot_estimado = r1(v);
    add('info', `Tempo ${Math.floor(atividade.tempo_mov_s / 60)}:${String(Math.round(atividade.tempo_mov_s % 60)).padStart(2, '0')} em ${kmt(atividade.distancia_m)} km (${fmtPace(atividade.pace_s_km)}/km) → VDOT ${br(v)}.`);
    if (v > Number(perfil.vdot) + 0.3) {
      detalhes.vdot_sugerido = r1(v);
      add('ok', perfil.vdot_auto === false ? `Evolução: o VDOT atual do plano é ${br(perfil.vdot)}. Atualize para ${br(v)} e todos os paces se ajustam.`
        : `Evolução: o VDOT do plano era ${br(perfil.vdot)} e sobe sozinho para ${br(Math.min(v, Number(perfil.vdot) + 3))}. Os ritmos dos próximos treinos se ajustam.`);
    } else add('info', `Resultado coerente com o VDOT atual (${br(perfil.vdot)}).`);
    const distMeta = Number(perfil.meta_dist_m) || 5000;
    if (perfil.meta_tempo_s && atividade.distancia_m >= distMeta * 0.99 && atividade.distancia_m <= distMeta * 1.04) {
      const dif = atividade.tempo_mov_s - perfil.meta_tempo_s;
      add(dif <= 0 ? 'ok' : 'info', dif <= 0 ? 'Meta batida! 🎯' : `Faltam ${Math.round(dif)} s para a meta.`);
    }
    return { nota: null, resumo: `Prova/teste: VDOT ${br(v)}.`, pontos, sugestao: detalhes.vdot_sugerido ? (perfil.vdot_auto === false ? 'Atualize o VDOT no Perfil e gere o próximo bloco.' : 'O VDOT foi atualizado sozinho; os próximos treinos já usam os novos ritmos.') : 'Mantenha o plano atual.', detalhes };
  }

  // ---------- leve / longo / livre ----------
  const p = atividade.pace_s_km;
  let notaPace = 1, notaFc = 1;
  const motivosFc = [], motivosPace = [];
  // baixa a parte da FC na nota e guarda o porquê (aparece em "Como saiu a nota")
  const limitarFc = (v, motivo) => { if (v < 1) motivosFc.push(motivo); notaFc = Math.min(notaFc, v); };
  const et = treino._inferido ? null : porEtapa(atividade, treino);
  const kmr = (m) => br(m / 1000, 1).replace(',0', '');
  // ritmo volta a volta nas etapas que tinham alvo de ritmo
  if (et?.total) {
    notaPace = et.certo / et.total;
    detalhes.ritmo_km = { certo: r1(et.certo / 1000), total: r1(et.total / 1000), lento: r1(et.lento / 1000), rapido: r1(et.rapido / 1000) };
    const faixaR = `${fmtPace(et.min)}–${fmtPace(et.max)}/km`;
    if (notaPace >= 0.97) { notaPace = 1; add('ok', `Ritmo na faixa ${faixaR} em todo o trecho guiado pelo ritmo (${kmr(et.total)} km).`); }
    else {
      const como = et.lento >= et.rapido ? 'mais lento' : 'mais rápido';
      motivosPace.push(`${kmr(et.certo)} de ${kmr(et.total)} km na faixa ${faixaR}; o resto ${como}`);
      add(notaPace < 0.8 ? 'alerta' : 'info', `${kmr(et.certo)} de ${kmr(et.total)} km na faixa ${faixaR}. Saiu dela no km ${et.saiu_km}, e os km fora ficaram em média a ${fmtPace(et.pace_fora)}/km (${como}).${et.lento >= et.rapido && treino.tipo === 'longo' && atividade.fc_media && atividade.fc_media <= fcTeto ? ' Baixar o ritmo com a FC controlada protege o longo, mas o alvo da etapa era o ritmo, então conta na nota.' : ''}`);
    }
  }
  if (treino.tipo === 'longo') {
    const tetoL = passoFc?.fc_max || fcTeto;
    const pe = (treino.estrutura || []).flatMap((s) => s.passos).filter((q) => q.zona === 'E' && q.dist_m);
    const km = kmSustentados(atividade, pe[0]?.max || z.E.max, tetoL);
    if (km != null) {
      detalhes.longo_ritmo = { km, plano_km: passoFc && pe.length ? pe.reduce((s, q) => s + q.dist_m, 0) / 1000 : null, teto: tetoL };
      if (km >= 1) add('info', `Você segurou o ritmo leve com a FC até ${tetoL} bpm até o km ${km}. É isso que define quantos km do próximo longo são por ritmo.`);
    }
  }
  const ex = pontosExtras(atividade, add, detalhes);
  if (ex.acima != null && ['longo', 'leve'].includes(treino.tipo)) {
    if (ex.acima > 25) limitarFc(0.6, `${ex.acima}% do tempo acima da zona 2`); else if (ex.acima > 15) limitarFc(0.85, `${ex.acima}% do tempo acima da zona 2`);
    if (ex.acima > 25) add('alerta', `${ex.acima}% do tempo acima da zona 2: para o Garmin, boa parte desta corrida contou como aeróbico alto, não baixo.`);
    else add('ok', `${ex.baixo}% do tempo nas zonas 1–2: aeróbico baixo de verdade.`);
  }
  if (ex.temp != null && ex.temp >= 25) add('info', `Corrida no calor (${Math.round(ex.temp)} °C de média): parte da subida da FC é do calor, não de falta de condicionamento.`);
  const met = atividade.extras?.metades;
  if (met?.length === 2) {
    const dPace = met[1].pace - met[0].pace, dFc = met[1].fc - met[0].fc;
    if (dPace < -5 && dFc > 6) add('info', `A 2ª metade foi ${Math.abs(dPace)} s/km mais rápida e a FC subiu ${dFc} bpm (${met[0].fc} → ${met[1].fc}): o final virou treino de intensidade.`);
  }
  // treino guiado (todo ou em parte) pela FC: o teto segura a FC, então o desacoplamento aparece como
  // ritmo caindo, não como FC subindo. É o que o plano pede ("aceite o pace cair"), por isso não tira pontos.
  const capFc = passoFc ? passoFc.fc_max || perfil.fc_z2_max || 142 : null;
  const fcGuiado = !!passoFc && atividade.fc_media && atividade.fc_media <= capFc;
  if (atividade.desacoplamento != null && ['longo', 'leve'].includes(treino.tipo)) {
    const d = Number(atividade.desacoplamento);
    detalhes.desacoplamento = d;
    const calor = ex.temp != null && ex.temp >= 27 ? ` A ${Math.round(ex.temp)} °C, boa parte disso é o calor: a FC sobe com a temperatura e a desidratação, então o mesmo batimento rende menos ritmo.` : ' Pode ser calor, hidratação ou o limite atual da sua resistência.';
    // ritmo caindo com a FC quase igual: o desacoplamento já aparece na parte do ritmo, não é FC subindo
    const pelaQueda = met?.length === 2 && met[1].pace - met[0].pace > 5 && met[1].fc - met[0].fc <= 5;
    if (!fcGuiado && pelaQueda && d > 5) {
      detalhes.desac_ritmo = true;
      add('info', `Desacoplamento ${br(d)}%: apareceu como ritmo caindo (${fmtPace(met[0].pace)} → ${fmtPace(met[1].pace)}/km), com a FC quase igual (${met[0].fc} → ${met[1].fc} bpm).${calor} Não tira pontos da FC.`);
    } else if (fcGuiado && d > 5) {
      const queda = met?.length === 2 ? ` (${fmtPace(met[0].pace)} → ${fmtPace(met[1].pace)}/km, com a FC ${met[0].fc} → ${met[1].fc} bpm)` : '';
      add('info', `Desacoplamento ${br(d)}%: como o alvo ${(treino.estrutura || []).some((sec) => sec.passos.some((q) => q.zona === 'E')) ? 'da 2ª parte ' : ''}era a FC, ele apareceu como ritmo caindo, não como FC subindo${queda}.${calor} Não tira pontos: a FC ficou onde o plano pedia.`);
    } else {
      if (d > 10) limitarFc(0.85, `desacoplamento de ${br(d)}% (a FC subiu bem mais que o ritmo na 2ª metade)`);
      add(d < 5 ? 'ok' : d <= 10 ? 'info' : 'alerta',
        d < 5 ? `Desacoplamento ${br(d)}%: ritmo e FC andaram juntos até o fim. Boa resistência aeróbica.`
          : d <= 10 ? `Desacoplamento ${br(d)}%: a FC subiu em relação ao ritmo na 2ª metade.${calor}`
          : `Desacoplamento ${br(d)}%: na 2ª metade a FC subiu bem mais que o ritmo.${calor}`);
    }
  }
  if (passoFc) {
    const cap = capFc;
    const misto = (treino.estrutura || []).some((sec) => sec.passos.some((q) => q.zona === 'E'));
    detalhes.fc_teto = cap;
    detalhes.fc_guiado = true;
    add('info', misto ? `Pace médio ${fmtPace(p)}/km (na 2ª parte o alvo era a FC).` : `Pace médio ${fmtPace(p)}/km (referência apenas, o alvo era a FC).`);
    let picos = false;
    // no misto, a FC que vale é a da parte guiada pela FC
    const fcVale = misto && et?.fc ? et.fc : atividade.fc_media, ondeFc = misto && et?.fc ? 'FC média na parte guiada pela FC:' : 'FC média';
    if (!fcVale) add('alerta', 'Sem dados de FC nesta corrida: não dá para avaliar o aeróbico baixo.');
    else if (fcVale > cap) { limitarFc(0.4, `${ondeFc} ${fcVale} bpm, acima do teto de ${cap}`); add('alerta', `${ondeFc} ${fcVale} bpm, acima do teto de ${cap} bpm. A sessão saiu do aeróbico baixo.`); }
    else if (atividade.fc_max && atividade.fc_max > cap + 8) { picos = true; limitarFc(0.85, `picos de FC até ${atividade.fc_max} bpm`); add('info', `${ondeFc} ${fcVale} bpm, dentro do teto, mas com picos até ${atividade.fc_max} bpm (subidas ou final acelerado).`); }
    else add('ok', `${ondeFc} ${fcVale} bpm, ${fcVale === cap ? 'no' : 'abaixo do'} teto de ${cap} bpm: aeróbico baixo de verdade.`);
    // 2ª metade bem abaixo do teto: dava para correr mais (sem perder pontos)
    if (misto && met?.length === 2 && met[1].fc && met[1].fc <= cap - 5) {
      detalhes.folga_fc = cap - met[1].fc;
      add('info', `Na 2ª metade a FC média ficou em ${met[1].fc} bpm, ${cap - met[1].fc} abaixo do teto de ${cap}: o pace podia ter caído menos. Na próxima, deixe a FC chegar perto de ${cap - 2}–${cap} bpm.`);
    }
    const comRitmo = misto && et?.total > 0;
    nota = comRitmo ? Math.round(45 * cumprimento + 30 * notaPace + 25 * notaFc) : Math.round(50 * cumprimento + 50 * notaFc);
    detalhes.nota_partes = comRitmo ? [
      { nome: 'Volume', pts: r1(45 * cumprimento), max: 45, motivo: cumprimento < 1 ? feito : null },
      { nome: 'Ritmo (1ª parte)', pts: r1(30 * notaPace), max: 30, motivo: motivosPace.join('; ') || null },
      { nome: 'FC (2ª parte)', pts: r1(25 * notaFc), max: 25, motivo: motivosFc.join('; ') || null },
    ] : [
      { nome: 'Volume', pts: r1(50 * cumprimento), max: 50, motivo: cumprimento < 1 ? `${feito}` : null },
      { nome: 'FC', pts: r1(50 * notaFc), max: 50, motivo: motivosFc.join('; ') || null },
    ];
    const alertas = pontos.some((x) => x.tipo === 'alerta');
    const acima = fcVale > cap;
    resumo = acima ? 'Volume feito, mas com FC acima da zona 2.' : cumprimento < 0.8 ? 'FC no lugar certo, mas tempo abaixo do planejado.'
      : comRitmo && notaPace < 0.8 ? 'FC no lugar certo, mas com um trecho da 1ª parte fora do ritmo.'
      : !alertas && notaFc === 1 ? (misto ? 'Longo misto bem executado.' : 'Aeróbico baixo bem executado.') : 'Aeróbico baixo com ressalvas.';
    sugestao = acima ? `Na próxima, comece mais devagar e caminhe sempre que passar de ${cap} bpm. No início parece lento demais, e é assim mesmo.`
      : cumprimento < 0.8 ? 'Tente completar o tempo, nem que seja caminhando parte dele. O que conta aqui é o tempo na zona 2.'
      : comRitmo && notaPace < 0.8 ? `Na 1ª parte, comece perto do limite mais lento da faixa (${fmtPace(et.max)}/km) e só acelere se sobrar.`
      : picos ? `Nas subidas, caminhe para não passar de ${cap} bpm.`
      : notaFc < 1 ? `Na próxima, segure o ritmo para manter a FC na zona 2 (até ${cap} bpm) o tempo todo.`
      : detalhes.folga_fc ? `Execução certa. Na 2ª metade, pode deixar a FC subir até perto de ${cap} bpm: mais ritmo, ainda no aeróbico baixo.`
      : 'Perfeito. Lance a carga do Garmin no fim de semana para a próxima segunda se ajustar.';
    return { nota: Math.max(0, Math.min(100, nota)), resumo, pontos, sugestao, detalhes };
  }
  if (et?.total) { /* já avaliado volta a volta */ }
  else if (p < z.E.min - 5) {
    notaPace = 0.5;
    motivosPace.push(`pace médio ${fmtPace(p)}/km, mais rápido que o leve`);
    add('alerta', `Pace médio ${fmtPace(p)}/km, mais rápido que o leve (${fmtPace(z.E.min)}–${fmtPace(z.E.max)}/km). Leve rápido demais rouba recuperação dos treinos fortes.`);
  } else if (p > z.E.max + TOL) {
    if (treino._inferido || treino.tipo === 'leve') add('info', `Pace médio ${fmtPace(p)}/km, mais lento que a faixa do leve (${fmtPace(z.E.min)}–${fmtPace(z.E.max)}/km). ${treino._inferido ? 'Sem treino planejado não havia ritmo a cumprir, então não tira pontos.' : 'No leve isso não é problema.'}`);
    else { notaPace = 0.5; motivosPace.push(`pace médio ${fmtPace(p)}/km, mais lento que o alvo`); add('alerta', `Pace médio ${fmtPace(p)}/km, mais lento que o alvo (${fmtPace(z.E.min)}–${fmtPace(z.E.max)}/km).`); }
  } else {
    add('ok', `Pace médio ${fmtPace(p)}/km dentro do leve (${fmtPace(z.E.min)}–${fmtPace(z.E.max)}/km).`);
  }
  if (treino.tipo === 'longo' && atividade.fc_media) {
    if (atividade.fc_media > fcTeto) {
      limitarFc(0.4, `FC média ${atividade.fc_media} bpm acima do teto de ${fcTeto}`);
      add('alerta', `FC média ${atividade.fc_media} bpm, acima do teto de ${fcTeto} bpm para o longo.`);
    } else if (atividade.fc_media > fcTeto - 4) {
      limitarFc(0.8, `FC média ${atividade.fc_media} bpm perto do teto de ${fcTeto}`);
      add('info', `FC média ${atividade.fc_media} bpm, perto do teto de ${fcTeto} bpm.`);
    } else {
      add('ok', `FC média ${atividade.fc_media} bpm, abaixo do teto de ${fcTeto} bpm — longo aeróbico de verdade.`);
    }
  } else if (atividade.fc_media) {
    add('info', `FC média ${atividade.fc_media} bpm${atividade.fc_max ? `, máxima ${atividade.fc_max}` : ''}.`);
  }
  nota = treino._inferido ? Math.round(40 * notaPace + 60 * notaFc) : Math.round(45 * cumprimento + 30 * notaPace + 25 * notaFc);
  detalhes.nota_partes = treino._inferido
    ? [{ nome: 'Ritmo', pts: r1(40 * notaPace), max: 40, motivo: motivosPace.join('; ') || null }, { nome: 'FC', pts: r1(60 * notaFc), max: 60, motivo: motivosFc.join('; ') || null }]
    : [{ nome: 'Volume', pts: r1(45 * cumprimento), max: 45, motivo: cumprimento < 1 ? feito : null }, { nome: 'Ritmo', pts: r1(30 * notaPace), max: 30, motivo: motivosPace.join('; ') || null }, { nome: 'FC', pts: r1(25 * notaFc), max: 25, motivo: motivosFc.join('; ') || null }];
  const temAlerta = pontos.some((x) => x.tipo === 'alerta');
  resumo = !temAlerta ? (treino.tipo === 'longo' ? 'Longo bem conduzido.' : 'Treino leve bem conduzido.')
    : notaPace < 1 && (et?.total ? et.lento > et.rapido : p > z.E.max) ? 'Volume feito, mas o ritmo ficou abaixo do alvo em parte do treino.'
    : notaPace < 1 ? 'Volume feito, mas rápido demais para o objetivo do dia.'
    : (ex.acima ?? 0) > 25 ? 'Volume feito, mas com muito tempo acima da zona 2.'
    : atividade.fc_media > fcTeto ? 'Volume feito, com FC acima do teto.' : 'Treino feito com ressalvas.';
  if ((ex.acima ?? 0) > 25 && met?.length === 2 && met[1].pace < met[0].pace - 5) sugestao = `Segure o pace na 2ª metade: deixe a FC guiar (até ${perfil.fc_z2_max || 154} bpm, topo da zona 2) e aceite o ritmo cair um pouco. É isso que soma aeróbico baixo.`;
  else if (notaFc < 1) sugestao = `Na próxima, reduza o ritmo ou caminhe nas subidas para manter a FC abaixo de ${treino.tipo === 'longo' ? fcTeto : perfil.fc_z2_max || 154} bpm, mesmo que o pace fique mais lento.`;
  else if (notaPace < 1 && (et?.total ? et.lento > et.rapido : p > z.E.max)) sugestao = `Comece perto do limite mais lento da faixa (${fmtPace(et?.max || z.E.max)}/km), principalmente no calor, para sobrar ritmo no fim.`;
  else if (notaPace < 1) sugestao = `Segure o ritmo em ${fmtPace(z.E.min)}/km ou mais lento. O leve só cumpre sua função se for leve.`;
  else if (cumprimento < 0.8) sugestao = 'Sem problema pontual. Se o volume faltar com frequência, ajustamos a distância dos leves.';
  else sugestao = 'Perfeito. Siga o plano.';
  return { nota: Math.max(0, Math.min(100, nota)), resumo, pontos, sugestao, detalhes };
}
