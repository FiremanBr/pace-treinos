// Gerador de blocos de 4 semanas (3 de progressão + 1 de descarga), paces pelo VDOT atual.
import { zonasDePace, fmtPace } from './vdot.js';
import { PROVAS, passoRitmoProva } from './prova.js';

export const REFERENCIAS = {
  R: 'Daniels, J. Daniels\' Running Formula, 4ª ed. (2022) — treino de repetição (R).',
  I: 'Daniels (2022) — intervalado (I); Buchheit & Laursen, Sports Med 2013 — HIIT.',
  T: 'Daniels (2022) — ritmo de limiar (T); Seiler, IJSPP 2010 — distribuição de intensidade.',
  E: 'Seiler, IJSPP 2010; Kenneally et al., IJSPP 2018; Oliveira et al., Sports Med 2024 — maior parte do volume em baixa intensidade.',
  DUR: 'Smyth et al., Sports Med 2022 — em 82.303 corredores, quem manteve ritmo e FC juntos por mais tempo (mais durabilidade) foi melhor na prova. O passo de 1 km por longo é regra prática do Pace.',
  LFC: 'Ranieri et al., IJSPP 2026 — no treino leve, corredores amadores ficaram 85% do tempo na zona certa guiados pela FC e 69% guiados pelo ritmo; Muñoz et al., IJSPP 2014 — volume leve com pouco tempo entre os limiares.',
  D: 'Bompa & Buzzichelli, Periodização (6ª ed.) — semana de descarga a cada 3–4 semanas.',
  P: 'Bosquet et al., Med Sci Sports Exerc 2007 — polimento de 8 a 14 dias, volume 41–60% menor e intensidade mantida.',
  TESTE: 'Daniels (2022) — teste ou prova a cada 4–6 semanas para recalibrar o VDOT e os ritmos de treino.',
  LG: 'Frandsen et al., Br J Sports Med 2025 — risco de lesão sobe quando um treino passa 10% do maior dos últimos 30 dias.',
  REC: 'Plews et al., Sports Med 2013 e Buchheit, Front Physiol 2014 — FC de repouso e sono como sinais de recuperação; Foster et al., JSCR 2001 — percepção de esforço/cansaço para ajustar a carga.',
  REP: 'Nuuttila et al., Med Sci Sports Exerc 2022 — carga reduzida, mantida ou aumentada conforme a resposta do corredor melhorou mais os 10 km que o plano fixo.',
  LT: 'Friel, J. The Triathlete\'s Training Bible (4ª ed.) — zonas de FC pela FC de limiar de lactato (zona 2 até 89%).',
  FC: 'Garmin — Foco de carga de treinamento (aeróbico baixo, aeróbico alto, anaeróbico); FC para limitar a intensidade nos dias leves, pace nos treinos de qualidade (Buchheit & Laursen, 2013; Ranieri et al., 2025).',
};

export const PORQUE = {
  tiros_R: 'Tiros curtos em ritmo de repetição melhoram a velocidade e a economia de corrida. A recuperação é longa para que todos saiam com a mesma qualidade.',
  tiros_I: 'Esforços de 3 a 5 minutos perto do VO₂máx são o estímulo principal para subir o seu teto aeróbico, que é o que mais limita os 5 km.',
  limiar: 'Correr no limiar de lactato aumenta o ritmo que você sustenta sem acumular fadiga. É a base para segurar o pace nos 3 km finais da prova.',
  leve: 'Rodagem leve constrói a base aeróbica e acelera a recuperação dos treinos fortes. Leve de verdade: deve dar para conversar.',
  longo: 'O longo amplia a capacidade aeróbica (capilares, mitocôndrias) com baixo estresse. A FC abaixo do teto garante que continue sendo aeróbico.',
  descarga: 'Semana de descarga: volume menor para o corpo assimilar as 3 semanas anteriores. É aqui que a adaptação acontece.',
};

export const passo = (z, zona, extra) => ({ zona, min: z[zona]?.min, max: z[zona]?.max, ...extra });

export function trote(z) {
  // recuperação: trote mais lento que o leve
  return { zona: 'rec', min: z.E.max, max: z.E.max + 90, nota: 'trote ou caminhada' };
}

export function sessaoQualidade(z, reps, passoTrabalho, recuperacao) {
  return [
    { secao: 'Aquecimento', reps: 1, passos: [passo(z, 'E', { dist_m: 2000, nota: 'trote leve + 4 acelerações de 20 s' })] },
    { secao: 'Principal', reps, passos: recuperacao ? [passoTrabalho, recuperacao] : [passoTrabalho] },
    { secao: 'Desaquecimento', reps: 1, passos: [passo(z, 'E', { dist_m: 1000 })] },
  ];
}

function tiros(z, semana, bloco, cfg = PROVAS[5000]) {
  const extra = Math.max(0, bloco - 1);
  if (semana <= 3) {
    const t = cfg.tiros[semana - 1];
    const n = Math.min(t.n + extra, t.mx);
    const zona = t.d <= 400 ? 'R' : 'I';
    return { titulo: `${n} × ${t.d} m (${zona})`, zona, porque: zona === 'R' ? PORQUE.tiros_R : cfg.tiros_I,
      estrutura: sessaoQualidade(z, n, passo(z, zona, { dist_m: t.d }), { ...trote(z), tempo_s: t.rec }) };
  }
  return { titulo: '6 × 200 m soltos (R)', zona: 'R', porque: PORQUE.descarga + ' Os 200 m mantêm a ativação neuromuscular.',
    estrutura: sessaoQualidade(z, 6, passo(z, 'R', { dist_m: 200 }), { ...trote(z), tempo_s: 90 }) };
}

function limiar(z, semana, bloco, cfg = PROVAS[5000]) {
  const extra = Math.max(0, bloco - 1);
  const L = cfg.limiar;
  if (semana === 2) {
    const min = Math.min(L.cont + L.contInc * extra, L.contMax);
    return { titulo: `${min} min contínuos no limiar`, zona: 'T', porque: cfg.limiar_porque || PORQUE.limiar,
      estrutura: sessaoQualidade(z, 1, passo(z, 'T', { tempo_s: min * 60 })) };
  }
  const n = semana === 1 ? Math.min(L.reps[0] + extra, L.reps[0] + 1) : semana === 3 ? Math.min(L.reps[2] + extra, L.repsMax) : L.reps[3];
  return { titulo: `${n} × 1600 m no limiar`, zona: 'T', porque: semana === 4 ? PORQUE.descarga : cfg.limiar_porque || PORQUE.limiar,
    estrutura: sessaoQualidade(z, n, passo(z, 'T', { dist_m: 1600 }), { ...trote(z), tempo_s: 60 }) };
}

// ---------- Segunda: aeróbico baixo guiado pela carga do Garmin ----------
// carga = { anaerobico, aerobico_alto, aerobico_baixo, ab_min, ab_max } (Garmin Connect › Status de treinamento)
export function avaliarCarga(carga) {
  if (carga?.estimada) return carga.situacao.baixo === 'deficit'
    ? { nivel: carga.pct.baixo < 60 ? 'muito_baixo' : 'baixo', texto: `só ${carga.pct.baixo}% do tempo nas zonas 1–2 nos últimos 28 dias (estimativa sem o print do Garmin; o ideal é 75–80%)` }
    : { nivel: 'ok', texto: `${carga.pct.baixo}% do tempo nas zonas 1–2 nos últimos 28 dias (estimativa sem o print do Garmin)` };
  if (!carga || carga.aerobico_baixo == null) return { nivel: 'sem_dados', texto: 'sem dados de carga do Garmin' };
  const ab = Number(carga.aerobico_baixo);
  if (carga.ab_min) {
    if (ab < carga.ab_min * 0.6) return { nivel: 'muito_baixo', texto: `aeróbico baixo ${ab}, bem abaixo da faixa ideal (${carga.ab_min}–${carga.ab_max ?? '?'})` };
    if (ab < carga.ab_min) return { nivel: 'baixo', texto: `aeróbico baixo ${ab}, abaixo da faixa ideal (${carga.ab_min}–${carga.ab_max ?? '?'})` };
    if (carga.ab_max && ab > carga.ab_max) return { nivel: 'acima', texto: `aeróbico baixo ${ab}, acima da faixa ideal (${carga.ab_min}–${carga.ab_max})` };
    return { nivel: 'ok', texto: `aeróbico baixo ${ab}, dentro da faixa ideal (${carga.ab_min}–${carga.ab_max ?? '?'})` };
  }
  // sem a faixa do Garmin: estimativa pela proporção do aeróbico baixo no total
  const total = ab + Number(carga.aerobico_alto || 0) + Number(carga.anaerobico || 0);
  const pct = total ? ab / total : 0;
  const p = Math.round(pct * 100);
  if (pct < 0.25) return { nivel: 'muito_baixo', texto: `aeróbico baixo ${ab} (${p}% da carga total, estimativa sem a faixa do Garmin)` };
  if (pct < 0.4) return { nivel: 'baixo', texto: `aeróbico baixo ${ab} (${p}% da carga total, estimativa sem a faixa do Garmin)` };
  return { nivel: 'ok', texto: `aeróbico baixo ${ab} (${p}% da carga total)` };
}

const MIN_SEGUNDA = { muito_baixo: 55, baixo: 45, sem_dados: 40, ok: 35, acima: 30 };
const MIN_SEGUNDA_DESCARGA = { muito_baixo: 40, baixo: 35, sem_dados: 35, ok: 30, acima: 30 };

export function treinoAerobicoBaixo({ z, fcZ2 = 142, carga, semana = 1 }) {
  const av = avaliarCarga(carga);
  const min = (semana === 4 ? MIN_SEGUNDA_DESCARGA : MIN_SEGUNDA)[av.nivel];
  const tempo_s = min * 60;
  const motivo = {
    muito_baixo: 'Seu aeróbico baixo está bem defasado, então a sessão é mais longa para repor essa base.',
    baixo: 'Seu aeróbico baixo está abaixo do ideal, então a sessão foi alongada para equilibrar a carga.',
    ok: 'Seu aeróbico baixo está equilibrado, então a sessão é curta e serve de recuperação antes dos tiros de terça.',
    acima: 'Seu aeróbico baixo já está acima do ideal, então a sessão é curta, só de recuperação.',
    sem_dados: 'Ainda sem dados de carga suficientes. Com mais corridas registradas (ou o print do Garmin), o treino se ajusta.',
  }[av.nivel];
  return {
    titulo: `Aeróbico baixo ${min} min`,
    zona: 'E',
    porque: `${motivo} Situação: ${av.texto}. Controle pela FC: até ${fcZ2} bpm (topo da sua zona 2). Se passar, reduza o ritmo ou caminhe; o pace não importa hoje. A FC segura a intensidade abaixo do primeiro limiar, onde se constrói a base aeróbica.`,
    estrutura: [{ secao: 'Corrida', reps: 1, passos: [{ zona: 'Z2', tempo_s, fc_max: fcZ2, min: z.E.min, max: z.E.max + 60, nota: `FC até ${fcZ2} bpm; caminhe se passar` }] }],
    carga_nivel: av.nivel,
  };
}

export function leve(z, semana) {
  const d = semana === 4 ? 4000 : 5000;
  return { titulo: `Leve ${d / 1000} km`, zona: 'E', porque: semana === 4 ? PORQUE.descarga : PORQUE.leve,
    estrutura: [{ secao: 'Corrida', reps: 1, passos: [passo(z, 'E', { dist_m: d, nota: 'ritmo de conversa' })] }] };
}

// longo: leve pela FC de teto; nas distâncias maiores, parte final no ritmo de prova
export function estruturaLongo(z, km, tetoFc, semana, cfg, vdot) {
  const fim = cfg?.ritmoNoLongo?.[semana - 1] || 0;
  if (fim && vdot && km - fim >= 5) {
    return [
      { secao: 'Longo', reps: 1, passos: [passo(z, 'E', { dist_m: (km - fim) * 1000, nota: `FC abaixo de ${tetoFc} bpm` })] },
      { secao: 'Final no ritmo de prova', reps: 1, passos: [passoRitmoProva(vdot, cfg, { dist_m: fim * 1000 })] },
    ];
  }
  return [{ secao: 'Corrida', reps: 1, passos: [passo(z, 'E', { dist_m: km * 1000, nota: `FC abaixo de ${tetoFc} bpm` })] }];
}
// longo misto: começa pelo ritmo (metade, no máximo 5 km, até o corredor mostrar que segura mais) e termina pela FC. É o formato padrão do longo:
// com calor e cansaço a FC sobe no mesmo ritmo (deriva cardíaca), então dali em diante quem manda é a FC, não o pace.
// lr: { km, plano_km } do último longo (feedback.js): segurou o ritmo com a FC no teto por mais km que o plano → +1 km
// por ritmo; não chegou ao fim da parte por ritmo → −1. No máximo 1 km por longo, nunca menos de 3, e sobram 3+ km pela FC.
export const ritmoInicial = (km) => Math.min(5, Math.floor(km / 2));
export function kmPorRitmo(km, lr) {
  const antes = lr?.plano_km || 5;
  if (lr?.km == null) return { km: ritmoInicial(km), motivo: null };
  const quer = Math.max(3, Math.min(antes + 1, Math.max(antes - 1, lr.km)));
  const fica = Math.max(Math.min(3, Math.floor(km / 2)), Math.min(quer, km - 3));
  const motivo = fica > antes ? `segurou o ritmo com a FC no teto até o km ${lr.km} → ${fica} km por ritmo (eram ${antes})`
    : fica < antes && quer < antes ? `o ritmo com a FC no teto foi só até o km ${lr.km} → ${fica} km por ritmo (eram ${antes})` : null;
  return { km: fica, motivo };
}
export function longoMisto(z, km, tetoFc, iniKm = ritmoInicial(km)) {
  const dist = km * 1000, ini = iniKm * 1000;
  return {
    titulo: `Longo misto ${km} km`, zona: 'E',
    porque: `Os primeiros ${ini / 1000} km no ritmo leve (${fmtPace(z.E.min)}–${fmtPace(z.E.max)}/km), porque no começo a FC ainda não reflete o esforço. O resto pela FC, até ${tetoFc} bpm: com o calor e a deriva cardíaca o pace cai, e é isso que mantém o longo no aeróbico baixo. A velocidade fica para os treinos de tiros e de limiar.`,
    estrutura: [
      { secao: '1ª parte · ritmo', reps: 1, passos: [passo(z, 'E', { dist_m: ini, nota: 'ritmo leve' })] },
      { secao: '2ª parte · FC', reps: 1, passos: [{ zona: 'Z2', dist_m: dist - ini, fc_max: tetoFc, min: z.E.min, max: z.E.max + 60, nota: `FC até ${tetoFc} bpm; aceite o pace cair` }] },
    ],
  };
}
export const porqueLongo = (cfg, semana, km) => {
  const fim = cfg?.ritmoNoLongo?.[semana - 1] || 0;
  return fim && km - fim >= 5 ? `${PORQUE.longo} Os ${fim} km finais no ritmo de ${cfg.nome} ensinam o corpo a sustentar o ritmo da prova já cansado.` : PORQUE.longo;
};

function longo(z, semana, bloco, tetoFc, cfg = PROVAS[5000], vdot) {
  const base = Math.min(cfg.longo.base[semana - 1] + Math.min(Math.max(0, bloco - 1), 1), cfg.longo.max);
  const fim = cfg.ritmoNoLongo?.[semana - 1] || 0;
  if (!(fim && base - fim >= 5)) {
    const g = longoMisto(z, base, tetoFc);
    return semana === 4 ? { ...g, porque: `${PORQUE.descarga} ${g.porque}` } : g;
  }
  return { titulo: `Longo ${base} km (${fim} finais no ritmo de prova)`, zona: 'E', porque: semana === 4 ? PORQUE.descarga : porqueLongo(cfg, semana, base),
    estrutura: estruturaLongo(z, base, tetoFc, semana, cfg, vdot) };
}

// teste de fim de bloco: aquecimento + distância em esforço de prova
function treinoTeste(z, dist, vdot) {
  const km = dist / 1000;
  return {
    titulo: `Teste de ${km} km`, zona: 'P',
    porque: `Teste de fim de bloco, na semana leve (pernas descansadas). Corra os ${km} km no seu melhor ritmo sustentável: comece controlado e acelere só no último quarto. O resultado mede o seu VDOT real: se melhorou, os ritmos sobem sozinhos; se bater a meta, o app avisa.`,
    estrutura: [
      { secao: 'Aquecimento', reps: 1, passos: [passo(z, 'E', { tempo_s: 15 * 60, nota: 'trote leve + 4 acelerações de 20 s' })] },
      { secao: 'Teste', reps: 1, passos: [{ zona: 'P', dist_m: dist, nota: 'melhor ritmo sustentável; acelere só no fim' }] },
      { secao: 'Desaquecimento', reps: 1, passos: [passo(z, 'E', { tempo_s: 10 * 60, nota: 'trote bem leve' })] },
    ],
  };
}

export function distanciaEstimada(estrutura) {
  let total = 0;
  for (const s of estrutura) for (const p of s.passos) {
    const d = p.dist_m || (p.tempo_s && p.min && p.max ? (p.tempo_s / ((p.min + p.max) / 2)) * 1000 : 0);
    total += d * (s.reps || 1);
  }
  return Math.round(total / 100) * 100;
}

const somarDias = (iso, n) => {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// semanaTipo: {"1":"leve","2":"tiros","4":"limiar","6":"longo"} (0 = domingo)
export function gerarBloco({ vdot, inicioSegunda, bloco = 1, semanaTipo, tetoFc = 152, fcZ2 = 142, carga = null, prova = PROVAS[5000], teste = null }) {
  const z = zonasDePace(vdot);
  const treinos = [];
  for (let semana = 1; semana <= 4; semana++) {
    for (const [diaStr, tipo] of Object.entries(semanaTipo)) {
      const dia = Number(diaStr);
      const offset = (semana - 1) * 7 + ((dia + 6) % 7);
      // segunda leve = aeróbico baixo pela FC; a carga só vale para a 1ª semana (as outras se ajustam quando você lançar a carga)
      const ehTeste = teste && semana === 4 && tipo === 'longo';
      const gen = ehTeste ? treinoTeste(z, teste.dist, vdot)
        : tipo === 'tiros' ? tiros(z, semana, bloco, prova)
        : tipo === 'limiar' ? limiar(z, semana, bloco, prova)
        : tipo === 'longo' ? longo(z, semana, bloco, tetoFc, prova, vdot)
        : dia === 1 ? treinoAerobicoBaixo({ z, fcZ2, carga: semana === 1 ? carga : null, semana })
        : leve(z, semana);
      const refs = [ehTeste ? REFERENCIAS.TESTE : REFERENCIAS[gen.zona]];
      if (gen.estrutura?.[0]?.passos?.[0]?.zona === 'Z2') refs.push(REFERENCIAS.FC);
      if (semana === 4) refs.push(REFERENCIAS.D);
      treinos.push({
        data: somarDias(inicioSegunda, offset),
        tipo: ehTeste ? 'prova' : tipo,
        titulo: gen.titulo,
        porque: gen.porque,
        referencia: refs.join('\n'),
        estrutura: gen.estrutura,
        distancia_m: distanciaEstimada(gen.estrutura),
        bloco,
        semana,
        descricao: `Bloco ${bloco} · semana ${semana}${semana === 4 ? ' (descarga)' : ''} · VDOT ${Number(vdot).toFixed(1).replace(".", ",")} · prova de ${prova.nome}`,
      });
    }
  }
  return treinos.sort((a, b) => a.data.localeCompare(b.data));
}
