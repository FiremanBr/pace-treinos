// Limiar automático (sem cinta peitoral): o Pace ajusta o limiar pelos seus próprios resultados.
// Usado no site e na função do servidor (mesma cópia em supabase/functions/corrida-api).
//
// • Ritmo de limiar: mediana entre o limiar do VDOT (Daniels, ~88% do VO₂máx), o VDOT dos
//   testes/provas recentes e o ritmo dos blocos de limiar (≥ 4 min) das últimas 6 semanas, corrigido
//   pela FC: bloco com FC perto da de limiar vale como está; FC bem abaixo → limiar um pouco mais
//   rápido; FC acima → um pouco mais lento. Calor e terreno entram sozinhos, porque a FC responde a
//   eles. Fica sempre a no máximo 12 s/km mais rápido ou 15 s/km mais lento que o limiar do VDOT.
//   Bloco dentro do ritmo pedido e com FC normal não entra na conta: ele só confirma o alvo.
//   (A relação FC × ritmo das voltas de rodagem não é usada: o desvio cardíaco dos longos no calor
//   engana a conta.)
// • FC de limiar: Friel — média da FC dos 20 min finais de um esforço contínuo máximo de 30 min
//   ≈ FC de limiar. Usa a 2ª metade de testes/provas de 18 a 70 min; sem teste, mantém a atual.
// Referências: Friel, The Triathlete's Training Bible (4ª ed.); Daniels' Running Formula (4ª ed.).
import { paceFracao, fmtPace } from './vdot.js';

const somar = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fbDe = (a) => (Array.isArray(a.fb) ? a.fb[0] : a.fb) || (Array.isArray(a.corrida_feedbacks) ? a.corrida_feedbacks[0] : a.corrida_feedbacks) || null;

const mediana = (xs) => { const s = [...xs].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function estimarLimiar({ atividades, perfil, hoje }) {
  const vdot = Number(perfil.vdot);
  const fcBase = Number(perfil.limiar_fc) || (perfil.fc_z2_max ? Math.round(perfil.fc_z2_max / 0.89) : null);
  const base = {};

  // FC de limiar pelos testes/provas contínuos (2ª metade da corrida)
  let fc = fcBase;
  const testes = atividades
    .filter((a) => a.data >= somar(hoje, -120) && fbDe(a)?.detalhes?.vdot_estimado && a.tempo_mov_s >= 1080 && a.tempo_mov_s <= 4200 && a.extras?.metades?.[1]?.fc)
    .sort((x, y) => String(y.data).localeCompare(String(x.data)));
  if (testes.length) {
    const t = testes[0];
    const est = Math.round(t.extras.metades[1].fc * (t.tempo_mov_s < 2400 ? 0.98 : 1));
    if (est >= 140 && est <= 200) { fc = est; base.fc_teste = { data: t.data, km: Math.round(t.distancia_m / 100) / 10, fc2: t.extras.metades[1].fc }; }
  }
  if (!fc) return null;

  // ritmo de limiar
  const tVdot = vdot ? paceFracao(vdot, 0.88) : null;
  const cand = [];
  if (tVdot) { cand.push(tVdot); base.pace_vdot = Math.round(tVdot); }
  // blocos de limiar (repetições de ≥ 4 min em zona T) das últimas 6 semanas
  const blocos = [];
  for (const a of atividades) {
    if (a.data < somar(hoje, -42)) continue;
    const d = fbDe(a)?.detalhes;
    const reps = (d?.reps || []).filter((r) => r.tempo_s >= 240 && r.pace >= 170 && r.pace <= 480 && r.fc);
    if (d?.alvo?.zona !== 'T' || !reps.length) continue;
    const p = mediana(reps.map((r) => r.pace)), h = Math.max(...reps.map((r) => r.fc));
    const corr = h < fc - 8 ? -5 : h > fc + 3 ? 5 : 0;
    // cumprir o ritmo pedido com FC normal só repete o alvo de volta: não diz se o limiar mudou
    if (!corr && d.alvo.min && p >= d.alvo.min - 3 && p <= (d.alvo.max_calor ?? d.alvo.max) + 3) continue;
    blocos.push({ data: a.data, pace: p, fc: h, amostra: p + corr });
  }
  blocos.sort((x, y) => String(y.data).localeCompare(String(x.data)));
  for (const b of blocos.slice(0, 3)) cand.push(b.amostra);
  if (blocos.length) base.blocos = blocos.slice(0, 3).map((b) => ({ data: b.data, pace: Math.round(b.pace), fc: b.fc }));
  // melhor teste/prova das últimas 6 semanas: VDOT do resultado → ritmo de limiar equivalente
  const tst = atividades.filter((a) => a.data >= somar(hoje, -42) && Number(fbDe(a)?.detalhes?.vdot_estimado) > 20)
    .sort((x, y) => Number(fbDe(y).detalhes.vdot_estimado) - Number(fbDe(x).detalhes.vdot_estimado))[0];
  if (tst) {
    const pT = paceFracao(Number(fbDe(tst).detalhes.vdot_estimado), 0.88); cand.push(pT); base.pace_teste = Math.round(pT);
    base.teste = { data: tst.data, km: Math.round(tst.distancia_m / 100) / 10, pace: Math.round(tst.pace_s_km || (tst.tempo_mov_s / tst.distancia_m) * 1000) };
  }
  if (!cand.length) return null;
  let pace = mediana(cand);
  if (tVdot) pace = Math.min(tVdot + 15, Math.max(tVdot - 12, pace)); // nunca longe do VDOT
  pace = Math.round(pace);

  const partes = [];
  if (base.blocos) partes.push(base.blocos.map((b) => `treino de limiar de ${b.data.split('-').reverse().slice(0, 2).join('/')} (${fmtPace(b.pace)}/km, FC ${b.fc})`).join('; '));
  if (base.pace_teste) partes.push(base.teste
    ? `teste de ${String(base.teste.km).replace('.', ',')} km em ${base.teste.data.split('-').reverse().slice(0, 2).join('/')}, corrido a ${fmtPace(base.teste.pace)}/km, que equivale a limiar de ${fmtPace(base.pace_teste)}/km`
    : `teste/prova recente (limiar equivalente ${fmtPace(base.pace_teste)}/km)`);
  if (base.pace_vdot) partes.push(`limiar do VDOT ${String(vdot).replace('.', ',')} (${fmtPace(base.pace_vdot)}/km)`);
  base.texto = `Ritmo pela mediana de: ${partes.join('; ')}.${base.fc_teste ? ` FC pela 2ª metade do teste de ${String(base.fc_teste.km).replace('.', ',')} km em ${base.fc_teste.data.split('-').reverse().slice(0, 2).join('/')} (${base.fc_teste.fc2} bpm).` : ' FC mantida até um teste ou prova contínua de 18 min ou mais.'}`;
  return { fc, pace_s: pace, base };
}

// campos do perfil a gravar (ou null se nada mudou)
export function camposLimiarAuto(perfil, est, hoje) {
  if (!est || perfil.limiar_auto === false) return null;
  const mudouFc = Number(perfil.limiar_fc) !== est.fc;
  const mudouPace = Math.abs(Number(perfil.limiar_pace_s || 0) - est.pace_s) >= 2;
  if (!mudouFc && !mudouPace && perfil.limiar_fonte === 'auto' && perfil.limiar_base?.texto === est.base.texto) return null;
  const c = { limiar_fc: est.fc, limiar_pace_s: est.pace_s, limiar_data: hoje, limiar_fonte: 'auto', limiar_base: est.base };
  if (mudouFc && perfil.limiar_fc) { c.fc_z2_max = Math.round(est.fc * 0.89); c.fc_teto_longo = Math.round(est.fc * 0.9); }
  return c;
}
