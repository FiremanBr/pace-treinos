// Motor adaptativo: cada treino da próxima semana é refeito com base
//  1) no resultado do último treino do mesmo tipo: nota 85+ avança no bloco; 65–84 repete o último treino feito;
//     abaixo de 65 faz uma versão menor dele (tiros e limiar; só o próximo do tipo — os seguintes esperam o resultado),
//  2) no Foco de carga do Garmin (déficit/excesso de anaeróbico, aeróbico alto e aeróbico baixo),
//  3) no Status de treinamento (freio quando a carga está alta ou o status é improdutivo),
//  4) no check-in de domingo (cansaço e dor) e nos dados do relógio (FC de repouso e sono),
//  5) no limiar de lactato do Garmin (ritmo do limiar, quando ele for mais lento que o do VDOT),
//  6) na prova-alvo: distância (3, 5, 10, 21 ou 42 km) muda a ênfase; a data traz o polimento e a semana da prova.
// Travas: muda no máximo 1 nível por semana; semana de descarga nunca aumenta; nunca dois dias fortes seguidos.
import { zonasDePace, fmtPace } from './vdot.js';
import { REFERENCIAS, PORQUE, passo, trote, sessaoQualidade, treinoAerobicoBaixo, distanciaEstimada, avaliarCarga, leve, estruturaLongo, porqueLongo, longoMisto, kmPorRitmo } from './plano.js';
import { PROVAS, provaDoPerfil, faseDaProva, passoRitmoProva, ritmoDeProva } from './prova.js';

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const lim = (x, a, b) => Math.max(a, Math.min(b, x));
// compara estruturas sem depender da ordem das chaves (o banco reordena o JSON)
const estavel = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined).sort(([a], [b]) => a.localeCompare(b))) : x));

// Sem print recente do Foco de carga: estimativa pela distribuição do tempo nas zonas de FC (últimos 28 dias).
// Referência: ~75–80% do tempo abaixo do 1º limiar (zonas 1–2) é o padrão dos programas bem-sucedidos
// (Seiler, IJSPP 2010; Oliveira et al., Sports Med 2024). O anaeróbico não é estimado (precisa do EPOC do Garmin).
export function cargaEstimada(atividades, hoje) {
  const desde = somar(hoje, -28);
  const acts = (atividades || []).filter((a) => a.data > desde && a.data <= hoje && a.extras?.zonas?.length);
  if (acts.length < 4) return null;
  let tot = 0, baixo = 0, alto = 0, anaer = 0;
  for (const a of acts) for (const z of a.extras.zonas) {
    const t = z.tempo_s != null ? Number(z.tempo_s) || 0 : ((Number(z.pct) || 0) * (Number(a.tempo_mov_s) || 0)) / 100; tot += t;
    if (z.zona <= 2) baixo += t; else if (z.zona <= 4) alto += t; else anaer += t;
  }
  if (!tot) return null;
  const pct = { baixo: Math.round((100 * baixo) / tot), alto: Math.round((100 * alto) / tot), anaer: Math.round((100 * anaer) / tot) };
  const situacao = { baixo: pct.baixo < 75 ? 'deficit' : 'ok', alto: pct.alto > 25 ? 'excesso' : pct.alto < 5 ? 'deficit' : 'ok', anaer: null };
  return { estimada: true, data: hoje, situacao, pct, corridas: acts.length,
    status_texto: `Estimado pelas zonas de FC de ${acts.length} corridas dos últimos 28 dias: ${pct.baixo}% nas zonas 1–2, ${pct.alto}% nas 3–4 e ${pct.anaer}% na 5` };
}

// déficit / ok / excesso por categoria
export function situacaoCarga(c) {
  if (!c) return { baixo: null, alto: null, anaer: null };
  if (c.estimada) return c.situacao;
  const cat = (v, mn, mx) => (v == null || mn == null ? null : v < mn ? 'deficit' : mx != null && v > mx ? 'excesso' : 'ok');
  const r = { baixo: cat(c.aerobico_baixo, c.ab_min, c.ab_max), alto: cat(c.aerobico_alto, c.aa_min, c.aa_max), anaer: cat(c.anaerobico, c.an_min, c.an_max) };
  const st = norm(c.status_texto);
  if (!r.baixo && st.includes('deficit de aerobica baixa')) r.baixo = 'deficit';
  if (!r.alto && st.includes('deficit de aerobica alta')) r.alto = 'deficit';
  if (!r.anaer && st.includes('deficit anaerobico')) r.anaer = 'deficit';
  if (!r.baixo) { const a = avaliarCarga(c).nivel; if (a === 'baixo' || a === 'muito_baixo') r.baixo = 'deficit'; }
  return r;
}

// +1 progride · 0 repete · −1 recua
export function nivelPeloFeedback(fb) {
  if (!fb) return { n: 0, txt: null };
  if (fb.nota == null) return { n: 0, txt: 'último treino do tipo sem nota: repetir a dose' }; // sem nota nunca avança
  const cump = fb.detalhes?.cumprimento ?? 100;
  const queda = (fb.detalhes?.queda_s_km ?? 0) > 5;
  if (fb.nota >= 85 && cump >= 95 && !queda) return { n: 1, txt: `último treino do tipo nota ${fb.nota}: progressão` };
  if (fb.nota < 65 || cump < 80) return { n: -1, txt: `último treino do tipo nota ${fb.nota}: um passo atrás` };
  return { n: 0, txt: `último treino do tipo nota ${fb.nota}: repetir a dose` };
}

const STATUS_FREIO = ['improdutivo', 'sobrecarga', 'esforco excessivo', 'tensionado'];
export function freioPeloStatus(st) {
  if (!st) return { n: 0, txt: null };
  if (STATUS_FREIO.includes(norm(st.status))) return { n: -1, txt: `status de treinamento "${st.status}": menos intensidade` };
  if (/alta|acima/.test(norm(st.carga7d_class))) return { n: -1, txt: `carga de 7 dias ${st.carga7d} (${st.carga7d_class}): menos intensidade` };
  return { n: 0, txt: null };
}

const somar = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const mediana = (xs) => { const v = xs.slice().sort((a, b) => a - b); return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null; };
const horas = (s) => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return `${h}h${String(m).padStart(2, '0')}`; };

// Dados do relógio (via Intervals.icu): FC de repouso dos últimos 3 dias contra o seu normal do mês, e sono das últimas 3 noites.
// freio 2 = um passo atrás · 1 = não progride · 0 = nada
export function sinaisRecuperacao(bemestar, hoje) {
  const dias = (bemestar || []).filter((b) => b.data <= hoje);
  const rec = dias.filter((b) => b.data > somar(hoje, -3));
  const base = dias.filter((b) => b.data <= somar(hoje, -3) && b.data > somar(hoje, -31));
  const r = { freio: 0, motivos: [], fc: null, fcBase: null, sono_s: null };
  const fcR = rec.map((b) => Number(b.fc_repouso)).filter((x) => x > 25);
  const fcB = base.map((b) => Number(b.fc_repouso)).filter((x) => x > 25);
  if (fcR.length >= 2 && fcB.length >= 7) {
    r.fc = Math.round(fcR.reduce((a, b) => a + b, 0) / fcR.length); r.fcBase = Math.round(mediana(fcB));
    const dif = r.fc - r.fcBase;
    if (dif >= 7) { r.freio = 2; r.motivos.push(`FC de repouso ${r.fc} bpm, ${dif} acima do seu normal (${r.fcBase}) → menos intensidade`); }
    else if (dif >= 5) { r.freio = 1; r.motivos.push(`FC de repouso ${r.fc} bpm, ${dif} acima do seu normal (${r.fcBase}) → sem progressão`); }
  }
  const sono = rec.map((b) => Number(b.sono_s)).filter((x) => x > 3600);
  if (sono.length >= 2) {
    r.sono_s = Math.round(sono.reduce((a, b) => a + b, 0) / sono.length);
    if (r.sono_s < 5 * 3600) { r.freio = 2; r.motivos.push(`sono curto (média ${horas(r.sono_s)} nas últimas noites) → menos intensidade`); }
    else if (r.sono_s < 6 * 3600) { r.freio = Math.max(r.freio, 1); r.motivos.push(`sono abaixo de 6 h (média ${horas(r.sono_s)}) → sem progressão`); }
  }
  return r;
}

// Check-in de domingo: vale para os 8 dias seguintes ao preenchimento.
export function efeitoCheckin(ck, dataTreino) {
  if (!ck || !ck.data || dataTreino < ck.data || dataTreino > somar(ck.data, 8)) return null;
  const dor = Number(ck.dor_nivel) || 0, canso = Number(ck.cansaco) || 0;
  const onde = ck.dor_local ? ` (${String(ck.dor_local).toLowerCase()})` : '';
  const r = { freio: 0, trocarQualidade: false, parar: false, fator: 1, motivos: [], dor, onde };
  if (dor >= 7) { r.parar = true; r.motivos.push(`check-in: dor ${dor}/10${onde} → só rodagem curta, se não doer`); }
  else if (dor >= 4) { r.trocarQualidade = true; r.fator = 0.7; r.motivos.push(`check-in: dor ${dor}/10${onde} → sem tiros e limiar, longo 30% menor`); }
  else if (dor >= 1) { r.freio = 2; r.motivos.push(`check-in: dor leve ${dor}/10${onde} → um passo atrás`); }
  if (canso >= 8) { r.freio = 2; r.fator = Math.min(r.fator, 0.85); r.motivos.push(`check-in: cansaço ${canso}/10 → menos intensidade e longo 15% menor`); }
  else if (canso >= 6) { r.freio = Math.max(r.freio, 1); r.motivos.push(`check-in: cansaço ${canso}/10 → sem progressão`); }
  return r;
}

// Limiar de lactato.
// • automático (limiar.js, pelos seus treinos e testes): define o ritmo de limiar nos dois sentidos —
//   já vem preso perto do limiar do VDOT;
// • do Garmin (pace), válido por 6 meses: só deixa o limiar mais lento, nunca mais rápido.
export function zonasComLimiar(z, perfil, dataTreino) {
  const lt = Number(perfil?.limiar_pace_s);
  if (lt && perfil.limiar_fonte === 'auto' && perfil.limiar_auto !== false) {
    if (Math.abs(lt - (z.T.min + z.T.max) / 2) < 2) return { z, motivo: null };
    return { z: { ...z, T: { ...z.T, min: lt - 4, max: lt + 4 } }, motivo: `limiar ajustado pelos seus treinos e testes (${fmtPace(lt)}/km)` };
  }
  if (!lt || !perfil.limiar_data || perfil.limiar_data < somar(dataTreino, -180)) return { z, motivo: null };
  if (lt <= z.T.max + 5) return { z, motivo: null };
  return { z: { ...z, T: { ...z.T, min: lt - 5, max: lt + 5 } }, motivo: `limiar de lactato do Garmin (${fmtPace(lt)}/km) mais lento que o do VDOT → limiar pelo Garmin` };
}

function rodagemCurta(fcZ2, ck, z) {
  return {
    titulo: 'Rodagem leve 25 min (só se não doer)', zona: 'E',
    porque: `Você marcou dor ${ck.dor}/10${ck.onde} no check-in. Hoje, no máximo uma rodagem curta e bem leve, e só se não doer. Se doer ao correr, pare e descanse. Dor forte que dura mais de alguns dias pede avaliação de um fisioterapeuta ou médico antes de voltar aos treinos fortes.`,
    estrutura: [{ secao: 'Corrida', reps: 1, passos: [{ zona: 'Z2', tempo_s: 25 * 60, fc_max: fcZ2, min: z.E.min, max: z.E.max + 60, nota: 'pare se doer' }] }],
  };
}
function rodagemNoLugar(tipo, fcZ2, ck, z) {
  return {
    titulo: `Rodagem leve 35 min (no lugar ${tipo === 'tiros' ? 'dos tiros' : 'do limiar'})`, zona: 'E',
    porque: `Com dor ${ck.dor}/10${ck.onde} no check-in, a sessão forte desta semana vira rodagem leve pela FC, que mantém o condicionamento sem sobrecarregar a região. Se doer ao correr, pare. Os tiros e o limiar voltam quando a dor baixar no próximo check-in.`,
    estrutura: [{ secao: 'Corrida', reps: 1, passos: [{ zona: 'Z2', tempo_s: 35 * 60, fc_max: fcZ2, min: z.E.min, max: z.E.max + 60, nota: `FC até ${fcZ2} bpm; pare se doer` }] }],
  };
}

const R = (n, dist, z, rec) => ({
  titulo: `${n} × ${dist} m (${dist <= 400 ? 'R' : 'I'})`, zona: dist <= 400 ? 'R' : 'I',
  estrutura: sessaoQualidade(z, n, passo(z, dist <= 400 ? 'R' : 'I', { dist_m: dist }), { ...trote(z), tempo_s: rec }),
});

function adaptarTiros({ z, semana, bloco, sc, nivel, motivos, cfg = PROVAS[5000], vol = 1 }) {
  const extra = Math.max(0, bloco - 1);
  if (semana === 4) {
    const n = lim(6 + Math.min(nivel, 0), 4, 6);
    return { ...R(n, 200, z, 90), titulo: `${n} × 200 m soltos (R)`, porque: PORQUE.descarga + ' Os 200 m mantêm a ativação neuromuscular.' };
  }
  const CURTO = { d: 400, n: 8, mn: 6, mx: 12, rec: 120 };
  let t = cfg.tiros[semana - 1];
  if (sc.anaer === 'deficit' && t.d !== 400) { t = CURTO; motivos.push('anaeróbico abaixo do ideal → tiros curtos de 1 a 2 min, que estimulam a capacidade anaeróbica'); }
  else if (sc.anaer === 'excesso' && t.d === 400) { t = { d: 800, n: 5, mn: 4, mx: 7, rec: 180 }; motivos.push('anaeróbico acima do ideal → tiros mais longos, de VO₂máx'); }
  else if (sc.alto === 'deficit' && t.d === 400) { t = { d: 1000, n: 5, mn: 4, mx: 6, rec: 180 }; motivos.push('aeróbico alto abaixo do ideal → tiros longos (mais de 3 min)'); }
  let n = lim(t.n + extra + nivel, t.mn, t.mx);
  if (vol < 1) n = Math.max(3, Math.round(n * vol));
  return { ...R(n, t.d, z, t.rec), porque: t.d <= 400 ? PORQUE.tiros_R : cfg.tiros_I };
}

function adaptarLimiar({ z, semana, bloco, sc, nivel, motivos, cfg = PROVAS[5000], vol = 1 }) {
  const extra = Math.max(0, bloco - 1);
  const L = cfg.limiar;
  const porque = cfg.limiar_porque || PORQUE.limiar;
  let ajuste = nivel;
  if (sc.alto === 'excesso') { ajuste = Math.min(ajuste, 0) - 1; motivos.push('aeróbico alto acima do ideal → limiar mais curto'); }
  else if (sc.alto === 'deficit' && semana !== 4) { ajuste += 1; motivos.push('aeróbico alto abaixo do ideal → limiar mais longo'); }
  ajuste = lim(ajuste, -1, 1);
  if (semana === 2) {
    let min = lim(L.cont + L.contInc * extra + 5 * ajuste, 15, L.contMax);
    if (vol < 1) min = Math.max(15, Math.round((min * vol) / 5) * 5);
    return { titulo: `${min} min contínuos no limiar`, zona: 'T', porque, estrutura: sessaoQualidade(z, 1, passo(z, 'T', { tempo_s: min * 60 })) };
  }
  const base = semana === 1 ? L.reps[0] + extra : semana === 3 ? L.reps[2] + extra : L.reps[3];
  let n = lim(base + (semana === 4 ? Math.min(ajuste, 0) : ajuste), 2, L.repsMax);
  if (vol < 1) n = Math.max(2, Math.round(n * vol));
  return { titulo: `${n} × 1600 m no limiar`, zona: 'T', porque: semana === 4 ? PORQUE.descarga : porque,
    estrutura: sessaoQualidade(z, n, passo(z, 'T', { dist_m: 1600 }), { ...trote(z), tempo_s: 60 }) };
}

// ---------- repetir o último treino de tiros ou limiar (nota abaixo de 85) ----------
// parte principal do último treino feito; null quando não serve de base (descarga, semana da prova, rodagem no lugar)
// fb.detalhes.feito: o que foi corrido de verdade, quando o relógio rodou um treino diferente do planejado
export function sessaoParaRepetir(t, fb = null) {
  if (!t || !['tiros', 'limiar'].includes(t.tipo) || t.semana === 4 || /semana da prova|polimento/.test(t.ajuste || '')) return null;
  if (fb?.detalhes?.feito) return { ...fb.detalhes.feito };
  const sec = (t.estrutura || []).find((x) => x.passos?.some((p) => ['R', 'I', 'T'].includes(p.zona)));
  const p = sec?.passos.find((q) => ['R', 'I', 'T'].includes(q.zona));
  if (!p || (t.tipo === 'limiar') !== (p.zona === 'T') || !(p.dist_m || p.tempo_s)) return null;
  return { reps: sec.reps || 1, dist_m: p.dist_m, tempo_s: p.tempo_s, rec: sec.passos.find((q) => q.zona === 'rec')?.tempo_s };
}
const tempoForte = (reps, p, z) => reps * (p.tempo_s || (p.dist_m / 1000) * ((z.T.min + z.T.max) / 2));

function repetirTiros({ z, base, nivel, cfg }) {
  const n = nivel < 0 ? Math.min(base.reps, Math.max(3, base.reps - 1)) : base.reps;
  return { ...R(n, base.dist_m, z, base.rec || 120), porque: base.dist_m <= 400 ? PORQUE.tiros_R : cfg.tiros_I };
}
function repetirLimiar({ z, base, nivel, cfg }) {
  const porque = cfg.limiar_porque || PORQUE.limiar;
  let g;
  if (base.tempo_s && base.reps === 1) {
    const min = Math.round(base.tempo_s / 60), m = nivel < 0 ? Math.min(min, Math.max(15, min - 5)) : min;
    g = { titulo: `${m} min contínuos no limiar`, zona: 'T', porque, estrutura: sessaoQualidade(z, 1, passo(z, 'T', { tempo_s: m * 60 })) };
  } else {
    const n = nivel < 0 ? Math.min(base.reps, Math.max(2, base.reps - 1)) : base.reps;
    const alvo = base.dist_m ? { dist_m: base.dist_m } : { tempo_s: base.tempo_s };
    g = { titulo: base.dist_m ? `${n} × ${base.dist_m} m no limiar` : `${n} × ${Math.round(base.tempo_s / 60)} min no limiar`, zona: 'T', porque,
      estrutura: sessaoQualidade(z, n, passo(z, 'T', alvo), { ...trote(z), tempo_s: base.rec || 60 }) };
  }
  return g;
}

// limiar: com nota 85+ sobe um degrau desta escada sobre o último limiar feito. Alonga o bloco antes de somar
// repetições (3 × 1000 → 3 × 1200 → 3 × 1400 → 3 × 1600 m); cada degrau aumenta no máximo ~20% (regra prática).
// Referência do formato: Daniels, blocos de 5–6 min no limiar com ~1 min de pausa.
const ESCADA_LIMIAR = [[2, 1000], [2, 1200], [2, 1400], [3, 1000], [3, 1200], [3, 1400], [3, 1600], [4, 1400], [4, 1600], [5, 1400], [5, 1600], [6, 1400], [6, 1600], [7, 1600]];
// Acima de 3 × 1600 m só sobe se couber em 10% da quilometragem semanal (Daniels).
// Ritmo de limiar 3 s/km ou mais mais rápido que o do último treino: não sobe distância junto; volta a no máximo 3 × 1200 m.
const TETO_LIMIAR_M = 4800, VOLTA_LIMIAR = { reps: 3, dist_m: 1200 };
const nomeSessao = (s) => (s.dist_m ? `${s.reps} × ${s.dist_m} m` : s.reps === 1 ? `${Math.round(s.tempo_s / 60)} min` : `${s.reps} × ${Math.round(s.tempo_s / 60)} min`);
function limiarPelaEscada({ z, ref, doBloco, nivel, semana, cfg, kmSemana = 0 }) {
  const dose = (x) => tempoForte(x.reps, x, z), ultima = dose(ref), nome = nomeSessao(ref);
  if (semana === 4) { // descarga: a do bloco, desde que não passe do último
    if (dose(sessaoParaRepetir({ tipo: 'limiar', estrutura: doBloco.estrutura })) <= ultima * 1.02) return null;
    return { g: repetirLimiar({ z, base: ref, nivel: -1, cfg }), motivo: `descarga: menor que o último limiar (${nome})` };
  }
  if (nivel < 0) return { g: repetirLimiar({ z, base: ref, nivel, cfg }), motivo: `versão menor do último limiar (${nome})` };
  const maisRapido = ref.alvo && ref.alvo - (z.T.min + z.T.max) / 2 >= 3;
  if (maisRapido) {
    const volta = dose(ref) > dose(VOLTA_LIMIAR) * 1.02, s = volta ? { ...VOLTA_LIMIAR, rec: ref.rec } : ref;
    return { g: repetirLimiar({ z, base: s, nivel: 0, cfg }), segura: true,
      motivo: `ritmo de limiar mais rápido (${fmtPace(ref.alvo)} → ${fmtPace((z.T.min + z.T.max) / 2)}/km): ${volta ? `volta de ${nome} para ${nomeSessao(s)}` : `mantém ${nome}`} e recomeça a subir` };
  }
  const prox = nivel > 0 && ESCADA_LIMIAR.filter(([n]) => n <= cfg.limiar.repsMax).map(([reps, dist_m]) => ({ reps, dist_m, rec: ref.rec }))
    .find((x) => dose(x) > ultima * 1.02 && (x.reps * x.dist_m <= TETO_LIMIAR_M || x.reps * x.dist_m <= kmSemana * 100));
  if (!prox) return { g: repetirLimiar({ z, base: ref, nivel: 0, cfg }), motivo: `mantém o último limiar (${nome})`, segura: true };
  return { g: repetirLimiar({ z, base: prox, nivel: 0, cfg }), motivo: `sobe um degrau: ${nome} → ${nomeSessao(prox)}` };
}

function adaptarLongo({ z, semana, bloco, sc, nivel, tetoFc, motivos, vesperaForte, longos, fator = 1, cfg = PROVAS[5000], vdot = null, proximoDoTipo = true, ritmoLongo = null }) {
  // quantos km vão por ritmo: cresce ou diminui conforme o último longo
  const misto = () => { const k = kmPorRitmo(km, ritmoLongo); if (k.motivo) motivos.push(k.motivo); return longoMisto(z, km, tetoFc, k.km); };
  // com corte de volume pelo check-in, o corte substitui o passo atrás (não soma os dois)
  const ajusteN = fator < 1 ? 0 : semana === 4 ? Math.min(nivel, 0) : nivel;
  let km = lim(cfg.longo.base[semana - 1] + Math.min(Math.max(0, bloco - 1), 1) + ajusteN, 5, cfg.longo.max);
  // não corta o volume que você já sustenta: parte da média dos últimos longos e progride até +10% do maior
  // treino dos últimos 30 dias (acima disso o risco de lesão sobe: Frandsen et al., BJSM 2025)
  if (longos?.media) {
    const teto = Math.min(cfg.longo.max, Math.max(6, Math.floor(longos.maior * 1.1)));
    if (km > teto) { km = teto; motivos.push(`longo limitado a ${teto} km: até 10% acima do seu maior treino dos últimos 30 dias (${String(longos.maior).replace('.', ',')} km)`); }
    const pelaBase = lim(Math.round(longos.media) + [0, 1, 1, -2][semana - 1] + ajusteN, 6, teto);
    if (pelaBase > km) {
      km = pelaBase;
      motivos.push(`seus últimos longos: ${longos.lista.map((d) => String(d).replace('.', ',')).join(', ')} km → longo de ${km} km${semana === 4 ? ' (descarga)' : ''}`);
    }
  }
  // sem progressão (nota abaixo de 85, sono, check-in ou status), o próximo longo nunca passa do último:
  // repete a distância dele, ou fica 1 km menor quando é um passo atrás
  if (longos?.ultimo && proximoDoTipo && semana !== 4 && nivel <= 0) {
    const ult = Math.round(longos.ultimo), alvo = Math.min(cfg.longo.max, fator < 1 ? Math.min(km, ult) : nivel < 0 ? Math.min(km, Math.max(5, ult - 1)) : ult);
    if (alvo !== km) {
      const i = motivos.findIndex((m) => /^(seus últimos longos|longo limitado)/.test(m));
      if (i >= 0) motivos.splice(i, 1);
      km = alvo;
    }
    if (fator === 1) motivos.push(nivel < 0 ? `último longo de ${ult} km → ${km} km` : `repete os ${ult} km do último longo antes de avançar`);
  }
  if (fator < 1) km = Math.max(4, Math.round(km * fator));
  const dist = km * 1000;
  // 1) aeróbico baixo em déficit: longo misto (metade por ritmo, metade pela FC)
  if (sc.baixo === 'deficit') {
    motivos.push('aeróbico baixo abaixo do ideal → longo misto: começa pelo ritmo leve e termina pela FC');
    return misto();
  }
  // 2) "sábado mais forte": anaeróbico ou aeróbico alto ainda em déficit (nunca na descarga nem depois de dia forte)
  if (semana !== 4 && !vesperaForte && fator === 1 && (sc.anaer === 'deficit' || sc.alto === 'deficit')) {
    if (sc.anaer === 'deficit') {
      motivos.push('anaeróbico ainda abaixo do ideal → longo com 6 acelerações no final');
      return {
        titulo: `Longo ${km} km + 6 acelerações`, zona: 'E',
        porque: `${PORQUE.longo} No final, 6 acelerações de 20 s em ritmo de repetição, que somam estímulo anaeróbico sem pesar na recuperação.`,
        estrutura: [
          { secao: 'Longo', reps: 1, passos: [passo(z, 'E', { dist_m: dist - 1000 })] },
          { secao: 'Acelerações', reps: 6, passos: [passo(z, 'R', { tempo_s: 20 }), { ...trote(z), tempo_s: 100 }] },
        ],
      };
    }
    motivos.push('aeróbico alto ainda abaixo do ideal → longo com final de 2 km no limiar');
    return {
      titulo: `Longo ${km} km com final no limiar`, zona: 'E',
      porque: `${PORQUE.longo} Os 2 km finais no limiar (${fmtPace(z.T.min)}–${fmtPace(z.T.max)}/km) somam aeróbico alto e treinam o fim de prova cansado.`,
      estrutura: [
        { secao: 'Longo', reps: 1, passos: [passo(z, 'E', { dist_m: dist - 2000 })] },
        { secao: 'Final forte', reps: 1, passos: [passo(z, 'T', { dist_m: 2000 })] },
      ],
    };
  }
  const est = estruturaLongo(z, km, tetoFc, fator < 1 ? 4 : semana, cfg, vdot);
  const fimP = est.length > 1 ? est[1].passos[0].dist_m / 1000 : 0;
  // todo pelo ritmo só com a carga equilibrada: aeróbico baixo em dia E aeróbico alto sem excesso
  // (com o alto em excesso, o longo é um dos poucos treinos que podem trazer o equilíbrio de volta)
  if (!fimP && semana !== 4 && ['ok', 'excesso'].includes(sc.baixo) && sc.alto && sc.alto !== 'excesso') {
    motivos.push('aeróbico baixo em dia e alto sem excesso → longo todo pelo ritmo leve');
    return { titulo: `Longo ${km} km`, zona: 'E', porque: PORQUE.longo, estrutura: est };
  }
  if (!fimP) { // padrão: começa pelo ritmo e termina pela FC
    motivos.push(`${sc.alto === 'excesso' ? 'aeróbico alto acima do ideal → ' : ''}longo misto: começa pelo ritmo leve e termina pela FC`);
    const g = misto();
    return semana === 4 ? { ...g, porque: `${PORQUE.descarga} ${g.porque}` } : g;
  }
  motivos.push(`prova de ${cfg.nome} → ${fimP} km finais no ritmo de prova`);
  return { titulo: `Longo ${km} km (${fimP} finais no ritmo de prova)`, zona: 'E', porque: porqueLongo(cfg, semana, km), estrutura: est };
}

// ---------- prova-alvo: semana da prova e dia da prova ----------
export function treinoDaProva(z, cfg, vdot) {
  const p = ritmoDeProva(vdot, cfg);
  return {
    titulo: `Prova-alvo ${cfg.nome}`, zona: 'P',
    porque: `Dia da prova. Aqueça 15 min bem leve com 4 acelerações curtas. Largue no ritmo previsto (${fmtPace(p)}/km) e só acelere no último quarto: sair rápido demais é o erro que mais custa tempo. O resultado recalibra o seu VDOT e todos os paces do plano.`,
    estrutura: [
      { secao: 'Aquecimento', reps: 1, passos: [passo(z, 'E', { tempo_s: 15 * 60, nota: 'trote leve + 4 acelerações de 20 s' })] },
      { secao: 'Prova', reps: 1, passos: [passoRitmoProva(vdot, cfg, { dist_m: cfg.dist, nota: `ritmo previsto ${fmtPace(p)}/km; acelere só no fim` })] },
    ],
  };
}

function semanaDaProva(tipo, { z, cfg, vdot, fcZ2, tetoFc, dias, longos, semana, bloco }) {
  // até 2 dias antes da prova: só soltura
  if (dias <= 2) {
    return { titulo: 'Soltura 20 min + 4 acelerações', zona: 'E',
      porque: `Faltam ${dias} dia${dias > 1 ? 's' : ''} para a prova. Só para soltar as pernas: 20 min bem leves e 4 acelerações de 20 s. O condicionamento já está feito; agora é chegar descansado.`,
      estrutura: [
        { secao: 'Corrida', reps: 1, passos: [{ zona: 'Z2', tempo_s: 20 * 60, fc_max: fcZ2, min: z.E.min, max: z.E.max + 60, nota: 'bem leve' }] },
        { secao: 'Acelerações', reps: 4, passos: [passo(z, 'R', { tempo_s: 20 }), { ...trote(z), tempo_s: 100 }] },
      ] };
  }
  if (tipo === 'tiros') {
    const [n, d] = cfg.dist <= 5000 ? [4, 400] : cfg.dist <= 10000 ? [3, 1000] : [2, 1600];
    const pp = passoRitmoProva(vdot, cfg, { dist_m: d });
    const zonaJulg = cfg.dist <= 5000 ? 'I' : 'T'; // para a leitura dos tiros no feedback
    return { titulo: `${n} × ${d} m no ritmo de prova`, zona: zonaJulg,
      porque: `Semana da prova: poucos tiros, no ritmo de ${cfg.nome} (${fmtPace(ritmoDeProva(vdot, cfg))}/km), para o corpo lembrar o ritmo sem gastar energia. Termine com a sensação de que dava para fazer mais.`,
      estrutura: sessaoQualidade(z, n, { ...pp, zona: zonaJulg }, { ...trote(z), tempo_s: 120 }) };
  }
  if (tipo === 'limiar' || tipo === 'leve') {
    const min = tipo === 'leve' ? 30 : 25;
    return { titulo: `Leve ${min} min (semana da prova)`, zona: 'E',
      porque: 'Semana da prova: volume baixo e leve de verdade, pela FC. Os treinos fortes já foram feitos; o que conta agora é chegar descansado.',
      estrutura: [{ secao: 'Corrida', reps: 1, passos: [{ zona: 'Z2', tempo_s: min * 60, fc_max: fcZ2, min: z.E.min, max: z.E.max + 60, nota: `FC até ${fcZ2} bpm` }] }] };
  }
  // longo na semana da prova: metade do longo habitual, todo leve
  const habitual = longos?.media ? Math.round(longos.media) : cfg.longo.base[0];
  const km = Math.max(5, Math.round(habitual * 0.5));
  return { titulo: `Longo curto ${km} km (semana da prova)`, zona: 'E',
    porque: `Semana da prova: o longo cai para cerca da metade (${km} km), todo leve, para manter o ritmo de treino sem cansar.`,
    estrutura: [{ secao: 'Corrida', reps: 1, passos: [passo(z, 'E', { dist_m: km * 1000, nota: `FC abaixo de ${tetoFc} bpm` })] }] };
}

// treino: linha de corrida_treinos · perfil · carga (último Foco de carga) · status (último Status de treinamento)
// ultimoFb: feedback do último treino realizado do mesmo tipo · ultimoTreino: a linha dele em corrida_treinos ·
// proximoDoTipo: é o próximo treino deste tipo (só ele repete o último) · vesperaForte: dia anterior tem treino de qualidade
export function adaptarTreino({ treino, perfil, carga, status, ultimoFb, ultimoTreino = null, refLimiar = null, kmSemana = 0, proximoDoTipo = true, vesperaForte = false, longos = null, checkin = null, recuperacao = null }) {
  if (!['leve', 'tiros', 'limiar', 'longo'].includes(treino.tipo)) return null;
  const z0 = zonasDePace(Number(perfil.vdot));
  const lt = zonasComLimiar(z0, perfil, treino.data);
  const z = treino.tipo === 'limiar' ? lt.z : z0;
  const cfg = provaDoPerfil(perfil);
  const fp = faseDaProva(treino.data, perfil.meta_data, cfg);
  const vdot = Number(perfil.vdot);
  const vol = fp.fase === 'polimento' ? fp.vol : 1;
  // no polimento a redução vem dele: a semana de descarga do bloco não soma por cima
  const semana = vol < 1 && treino.semana === 4 ? 3 : treino.semana || 1, bloco = treino.bloco || 1;
  const sc = situacaoCarga(carga);
  const motivos = [];
  const fcZ2 = perfil.fc_z2_max || 142;
  const ck = efeitoCheckin(checkin, treino.data);
  const dowT = new Date(treino.data + 'T12:00:00').getDay();
  const fim = (gen, extraRefs = []) => {
    const refs = [REFERENCIAS[gen.zona] || REFERENCIAS.E, ...extraRefs];
    if (carga || gen.estrutura.some((s) => s.passos.some((p) => p.zona === 'Z2'))) refs.push(REFERENCIAS.FC);
    if (semana === 4) refs.push(REFERENCIAS.D);
    return { titulo: gen.titulo, porque: gen.porque, estrutura: gen.estrutura, distancia_m: distanciaEstimada(gen.estrutura),
      referencia: [...new Set(refs)].join('\n'), ajuste: motivos.length ? motivos.join(' · ') : 'sem ajustes: seguindo o bloco' };
  };
  // dor forte no check-in: qualquer treino vira rodagem curta
  if (ck?.parar) { motivos.push(...ck.motivos); return fim(rodagemCurta(fcZ2, ck, z0), [REFERENCIAS.REC]); }
  // prova-alvo: dia da prova vira a prova; semana da prova só ativação
  if (fp.fase === 'prova') { motivos.push(`dia da prova-alvo (${cfg.nome})`); return { ...fim(treinoDaProva(z0, cfg, vdot), [REFERENCIAS.P]), tipo: 'prova' }; }
  if (fp.fase === 'semana_prova' && (treino.tipo !== 'leve' || dowT === 1)) {
    motivos.push(`semana da prova: ${fp.dias > 1 ? `faltam ${fp.dias} dias` : 'falta 1 dia'} → volume baixo, só ativação`);
    return fim(semanaDaProva(treino.tipo, { z: z0, cfg, vdot, fcZ2, tetoFc: perfil.fc_teto_longo || 152, dias: fp.dias, longos, semana, bloco }), [REFERENCIAS.P]);
  }
  if (vol < 1) motivos.push(`polimento: faltam ${fp.dias} dias para a prova → volume ${Math.round((1 - vol) * 100)}% menor, intensidade mantida`);
  // leve que não é a segunda: só muda para desfazer um ajuste antigo do check-in
  if (treino.tipo === 'leve' && dowT !== 1) return /check-in/.test(treino.ajuste || '') ? fim(leve(z0, semana)) : null;
  if (ck?.trocarQualidade && ['tiros', 'limiar'].includes(treino.tipo)) { motivos.push(...ck.motivos); return fim(rodagemNoLugar(treino.tipo, fcZ2, ck, z0), [REFERENCIAS.REC]); }
  const fbN = nivelPeloFeedback(ultimoFb), stN = freioPeloStatus(status);
  if (vol < 1 && fbN.n > 0 && fbN.txt) fbN.txt = fbN.txt.replace(': progressão', ': progrediria');
  // nota abaixo de 85: tiros e limiar repetem o último treino feito, não o que o bloco previa para a semana
  const quali = ['tiros', 'limiar'].includes(treino.tipo);
  const base = quali && proximoDoTipo && fbN.txt && fbN.n <= 0 && semana !== 4 && vol === 1 ? sessaoParaRepetir(ultimoTreino, ultimoFb) : null;
  if (quali && !proximoDoTipo && fbN.txt && fbN.n === 0) fbN.txt = 'previsão do bloco: será refeito com a nota do próximo treino do tipo';
  if (fbN.txt) motivos.push(fbN.txt);
  if (stN.txt) motivos.push(stN.txt);
  if (base) motivos.splice(motivos.indexOf(fbN.txt), 1); // o motivo certo entra ao gerar o treino
  const nivelBase = lim(fbN.n + stN.n, -1, 1);
  const freio = Math.max(ck?.freio || 0, recuperacao?.freio || 0);
  const fator = ck?.fator ?? 1;
  const ajustaNivel = (n, f) => {
    if (f === 2) n = lim(Math.min(n, 0) - 1, -1, 1);
    else if (f === 1) n = Math.min(n, 0);
    if (semana === 4 || vol < 1) n = Math.min(n, 0);
    // excesso de intensidade com falta de base: não progride a intensidade
    if (sc.baixo === 'deficit' && sc.alto === 'excesso' && ['tiros', 'limiar'].includes(treino.tipo)) n = Math.min(n, 0);
    return n;
  };
  if (treino.tipo === 'limiar' && lt.motivo) motivos.push(lt.motivo);
  const gerar = (f, fat, mot) => {
    const nivel = ajustaNivel(nivelBase, f);
    if (treino.tipo === 'leve') { // só a segunda é guiada pela carga
      const g = treinoAerobicoBaixo({ z, fcZ2, carga, semana });
      mot.push(`segunda pelo aeróbico baixo (${g.carga_nivel.replace('_', ' ')})`);
      if (fat * vol < 1) {
        const p = g.estrutura[0].passos[0], min = Math.max(25, Math.round((p.tempo_s / 60) * fat * vol / 5) * 5);
        p.tempo_s = min * 60; g.titulo = `Aeróbico baixo ${min} min`;
      }
      return g;
    }
    if (base) {
      const nota = `último treino do tipo ${ultimoFb.nota == null ? 'sem nota' : `nota ${ultimoFb.nota}`}`;
      if (treino.tipo === 'tiros') {
        const g = repetirTiros({ z, base, nivel, cfg });
        mot.push(fbN.n < 0 ? `${nota}: versão menor do último treino (era ${base.reps} × ${base.dist_m} m)` : `${nota}: repete o último treino (${base.reps} × ${base.dist_m} m) antes de avançar`);
        return g;
      }
      // nota 65–84, mas o ritmo ficou mais rápido: também não junta distância maior com ritmo novo
      const v = nivel >= 0 && refLimiar?.alvo ? limiarPelaEscada({ z, ref: refLimiar, nivel: 0, semana, cfg }) : null;
      if (v && /mais rápido/.test(v.motivo)) { mot.push(nota, v.motivo); return v.g; }
      mot.push(fbN.n < 0 ? `${nota}: versão menor do último treino` : `${nota}: repete o último treino antes de avançar`);
      return repetirLimiar({ z, base, nivel, cfg });
    }
    if (treino.tipo === 'tiros') return adaptarTiros({ z, semana, bloco, sc, nivel, motivos: mot, cfg, vol });
    if (treino.tipo === 'limiar') {
      const motB = [], doBloco = adaptarLimiar({ z, semana, bloco, sc, nivel, motivos: motB, cfg, vol });
      const l = refLimiar && proximoDoTipo && vol === 1 ? limiarPelaEscada({ z, ref: refLimiar, doBloco, nivel, semana, cfg, kmSemana }) : null;
      if (!l) { mot.push(...motB); return doBloco; }
      mot.push(l.motivo);
      l.g.semProgressao = !!l.segura;
      return l.g;
    }
    return adaptarLongo({ z, semana, bloco, sc, nivel, tetoFc: perfil.fc_teto_longo || 152, motivos: mot, vesperaForte: vesperaForte || stN.n < 0 || f > 0 || vol < 1, longos, fator: fat * vol, cfg, vdot, proximoDoTipo, ritmoLongo: ultimoFb?.detalhes?.longo_ritmo || null });
  };
  // check-in e dados do relógio só aparecem como motivo quando de fato mudam o treino
  const motCom = [], gen = gerar(freio, fator, motCom);
  const genSem = freio || fator < 1 ? gerar(0, 1, []) : gen;
  const mudou = genSem !== gen && (gen.titulo !== genSem.titulo || estavel(gen.estrutura) !== estavel(genSem.estrutura));
  if (mudou) {
    if (fbN.n > 0 && fbN.txt) motivos[motivos.indexOf(fbN.txt)] = fbN.txt.replace(': progressão', ': progrediria');
    if (ck) motivos.push(...ck.motivos);
    if (recuperacao?.freio) motivos.push(...recuperacao.motivos);
  }
  if (gen.semProgressao && fbN.n > 0) { const i = motivos.indexOf(fbN.txt); if (i >= 0) motivos[i] = fbN.txt.replace(': progressão', ': progrediria'); }
  motivos.push(...motCom);
  const extra = [];
  if (base) extra.push(REFERENCIAS.REP);
  if (mudou) extra.push(REFERENCIAS.REC);
  if (treino.tipo === 'limiar' && lt.motivo) extra.push(REFERENCIAS.LT);
  if (vol < 1) extra.push(REFERENCIAS.P);
  if (treino.tipo === 'longo' && longos?.maior) extra.push(REFERENCIAS.LG);
  if (treino.tipo === 'longo' && gen.estrutura.some((s) => s.passos.some((p) => p.zona === 'Z2'))) extra.push(REFERENCIAS.LFC, REFERENCIAS.DUR);
  return fim(gen, extra);
}

// longos realizados nas 5 semanas anteriores à data (os 3 mais recentes)
export function longosRecentes(atividades, treinos, antesDe) {
  const ini = new Date(antesDe + 'T12:00:00'); ini.setDate(ini.getDate() - 35);
  const desde = ini.toLocaleDateString('en-CA');
  const feitos = atividades
    .filter((x) => x.data < antesDe && x.data >= desde && (treinos.find((t) => t.id === x.treino_id)?.tipo || x.fb?.detalhes?.tipo_inferido) === 'longo')
    .sort((p, q) => q.data.localeCompare(p.data));
  const emKm = (x) => Math.round(Number(x.distancia_m) / 100) / 10;
  const lista = feitos.slice(0, 3).map(emKm);
  // último longo que serve de referência de dose: pula a descarga e a semana da prova
  const ref = feitos.find((x) => { const t = treinos.find((y) => y.id === x.treino_id); return !t || (t.semana !== 4 && !/semana da prova|polimento/.test(t.ajuste || '')); });
  if (!lista.length) return null;
  // maior treino (de qualquer tipo) dos últimos 30 dias: referência do limite de +10%
  const ini30 = new Date(antesDe + 'T12:00:00'); ini30.setDate(ini30.getDate() - 30);
  const d30 = ini30.toLocaleDateString('en-CA');
  const maior30 = Math.max(0, ...atividades.filter((x) => x.data < antesDe && x.data >= d30).map((x) => Math.round(Number(x.distancia_m) / 100) / 10));
  return { ultimo: ref ? emKm(ref) : null, lista: lista.reverse(), media: lista.reduce((a, b) => a + b, 0) / lista.length, maior: Math.max(maior30, ...lista) };
}

// Lista os treinos dos próximos dias (padrão: 4 semanas, o bloco) que mudam com os dados atuais
export function adaptarSemana({ treinos, atividades, perfil, carga, status, hoje, dias = 35, checkin = null, bemestar = [] }) {
  const rec = sinaisRecuperacao(bemestar, hoje);
  const ateRec = somar(hoje, 2); // sinais do relógio valem para os próximos 3 dias
  const ate = new Date(hoje + 'T12:00:00'); ate.setDate(ate.getDate() + dias);
  const limite = ate.toLocaleDateString('en-CA');
  const ultimoDoTipo = (tipo, antesDe) => atividades
    .filter((x) => x.fb && x.data < antesDe && (treinos.find((t) => t.id === x.treino_id)?.tipo || x.fb.detalhes?.tipo_inferido) === tipo)
    .sort((p, q) => q.data.localeCompare(p.data))[0] || null;
  // último limiar que serve de referência de dose (pula a descarga e a semana da prova), nas 5 semanas anteriores
  const limiarFeito = (antesDe) => atividades.filter((x) => x.fb && x.data < antesDe && x.data >= somar(antesDe, -35))
    .sort((p, q) => q.data.localeCompare(p.data)).map((x) => ({ t: treinos.find((t) => t.id === x.treino_id), fb: x.fb }))
    .filter((x) => x.t?.tipo === 'limiar').map((x) => {
      const s = sessaoParaRepetir(x.t, x.fb), al = x.fb.detalhes?.alvo; // alvo: ritmo pedido naquele dia
      return s && { ...s, alvo: al?.zona === 'T' && al.min ? (al.min + al.max) / 2 : null };
    }).find(Boolean) || null;
  const kmSemana = atividades.filter((x) => x.data > somar(hoje, -28) && x.data <= hoje).reduce((s, x) => s + (Number(x.distancia_m) || 0), 0) / 4000;
  const abertos = treinos.filter((t) => t.data >= hoje && ['planejado', 'enviado'].includes(t.status));
  const primeira = {};
  for (const t of abertos) if (!primeira[t.tipo] || t.data < primeira[t.tipo]) primeira[t.tipo] = t.data;
  const qualidade = new Set(treinos.filter((t) => ['tiros', 'limiar'].includes(t.tipo)).map((t) => t.data));
  const mudancas = [];
  for (const t of treinos) {
    if (t.data < hoje || t.data > limite || !['planejado', 'enviado'].includes(t.status)) continue;
    const vespera = new Date(t.data + 'T12:00:00'); vespera.setDate(vespera.getDate() - 1);
    // a corrida de hoje já conta para os treinos de amanhã em diante
    const antesDe = t.data <= hoje ? t.data : somar(hoje, 1);
    const ult = ultimoDoTipo(t.tipo, antesDe);
    const novo = adaptarTreino({ treino: t, perfil, carga, status, ultimoFb: ult?.fb || null, ultimoTreino: treinos.find((x) => x.id === ult?.treino_id) || null, refLimiar: t.tipo === 'limiar' ? limiarFeito(antesDe) : null, kmSemana, proximoDoTipo: t.data === primeira[t.tipo], vesperaForte: qualidade.has(vespera.toLocaleDateString('en-CA')),
      longos: t.tipo === 'longo' ? longosRecentes(atividades, treinos, antesDe) : null, checkin, recuperacao: t.data <= ateRec ? rec : null });
    if (!novo) continue;
    const mudou = novo.titulo !== t.titulo || estavel(novo.estrutura) !== estavel(t.estrutura) || novo.ajuste !== t.ajuste || (novo.tipo && novo.tipo !== t.tipo);
    // mesma sessão, explicação nova (ex.: outro número do Foco de carga): grava só o texto, sem contar como ajuste
    const soTexto = !mudou && ((novo.porque || '') !== (t.porque || '') || (novo.referencia || '') !== (t.referencia || ''));
    if (mudou || soTexto) mudancas.push({ id: t.id, antes: t.titulo, ...novo, ...(soTexto ? { soTexto } : {}) });
  }
  return mudancas;
}
