// Gerador de blocos de 4 semanas (3 de progressão + 1 de descarga), paces pelo VDOT atual.
import { zonasDePace } from './vdot.js';

export const REFERENCIAS = {
  R: 'Daniels, J. Daniels\' Running Formula, 4ª ed. (2022) — treino de repetição (R).',
  I: 'Daniels (2022) — intervalado (I); Buchheit & Laursen, Sports Med 2013 — HIIT.',
  T: 'Daniels (2022) — ritmo de limiar (T); Seiler, IJSPP 2010 — distribuição de intensidade.',
  E: 'Seiler, IJSPP 2010; Kenneally et al., IJSPP 2018; Oliveira et al., Sports Med 2024 — maior parte do volume em baixa intensidade.',
  D: 'Bompa & Buzzichelli, Periodização (6ª ed.) — semana de descarga a cada 3–4 semanas.',
};

const PORQUE = {
  tiros_R: 'Tiros curtos em ritmo de repetição melhoram a velocidade e a economia de corrida. A recuperação é longa para que todos saiam com a mesma qualidade.',
  tiros_I: 'Esforços de 3 a 5 minutos perto do VO₂máx são o estímulo principal para subir o seu teto aeróbico, que é o que mais limita os 5 km.',
  limiar: 'Correr no limiar de lactato aumenta o ritmo que você sustenta sem acumular fadiga. É a base para segurar o pace nos 3 km finais da prova.',
  leve: 'Rodagem leve constrói a base aeróbica e acelera a recuperação dos treinos fortes. Leve de verdade: deve dar para conversar.',
  longo: 'O longo amplia a capacidade aeróbica (capilares, mitocôndrias) com baixo estresse. A FC abaixo do teto garante que continue sendo aeróbico.',
  descarga: 'Semana de descarga: volume menor para o corpo assimilar as 3 semanas anteriores. É aqui que a adaptação acontece.',
};

const passo = (z, zona, extra) => ({ zona, min: z[zona]?.min, max: z[zona]?.max, ...extra });

function trote(z) {
  // recuperação: trote mais lento que o leve
  return { zona: 'rec', min: z.E.max, max: z.E.max + 90, nota: 'trote ou caminhada' };
}

function sessaoQualidade(z, reps, passoTrabalho, recuperacao) {
  return [
    { secao: 'Aquecimento', reps: 1, passos: [passo(z, 'E', { dist_m: 2000, nota: 'trote leve + 4 acelerações de 20 s' })] },
    { secao: 'Principal', reps, passos: recuperacao ? [passoTrabalho, recuperacao] : [passoTrabalho] },
    { secao: 'Desaquecimento', reps: 1, passos: [passo(z, 'E', { dist_m: 1000 })] },
  ];
}

function tiros(z, semana, bloco) {
  const extra = Math.max(0, bloco - 1);
  if (semana === 1) {
    const n = Math.min(8 + extra, 12);
    return { titulo: `${n} × 400 m (R)`, zona: 'R', porque: PORQUE.tiros_R,
      estrutura: sessaoQualidade(z, n, passo(z, 'R', { dist_m: 400 }), { ...trote(z), tempo_s: 120 }) };
  }
  if (semana === 2) {
    const n = Math.min(5 + extra, 7);
    return { titulo: `${n} × 800 m (I)`, zona: 'I', porque: PORQUE.tiros_I,
      estrutura: sessaoQualidade(z, n, passo(z, 'I', { dist_m: 800 }), { ...trote(z), tempo_s: 180 }) };
  }
  if (semana === 3) {
    const n = Math.min(5 + extra, 6);
    return { titulo: `${n} × 1000 m (I)`, zona: 'I', porque: PORQUE.tiros_I,
      estrutura: sessaoQualidade(z, n, passo(z, 'I', { dist_m: 1000 }), { ...trote(z), tempo_s: 180 }) };
  }
  return { titulo: '6 × 200 m soltos (R)', zona: 'R', porque: PORQUE.descarga + ' Os 200 m mantêm a ativação neuromuscular.',
    estrutura: sessaoQualidade(z, 6, passo(z, 'R', { dist_m: 200 }), { ...trote(z), tempo_s: 90 }) };
}

function limiar(z, semana, bloco) {
  const extra = Math.max(0, bloco - 1);
  if (semana === 2) {
    const min = Math.min(20 + 4 * extra, 30);
    return { titulo: `${min} min contínuos no limiar`, zona: 'T', porque: PORQUE.limiar,
      estrutura: sessaoQualidade(z, 1, passo(z, 'T', { tempo_s: min * 60 })) };
  }
  const n = semana === 1 ? Math.min(3 + extra, 4) : semana === 3 ? Math.min(4 + extra, 5) : 2;
  return { titulo: `${n} × 1600 m no limiar`, zona: 'T', porque: semana === 4 ? PORQUE.descarga : PORQUE.limiar,
    estrutura: sessaoQualidade(z, n, passo(z, 'T', { dist_m: 1600 }), { ...trote(z), tempo_s: 60 }) };
}

function leve(z, semana) {
  const d = semana === 4 ? 4000 : 5000;
  return { titulo: `Leve ${d / 1000} km`, zona: 'E', porque: semana === 4 ? PORQUE.descarga : PORQUE.leve,
    estrutura: [{ secao: 'Corrida', reps: 1, passos: [passo(z, 'E', { dist_m: d, nota: 'ritmo de conversa' })] }] };
}

function longo(z, semana, bloco, tetoFc) {
  const base = [7, 8, 9, 6][semana - 1] + Math.min(Math.max(0, bloco - 1), 1);
  return { titulo: `Longo ${base} km`, zona: 'E', porque: semana === 4 ? PORQUE.descarga : PORQUE.longo,
    estrutura: [{ secao: 'Corrida', reps: 1, passos: [passo(z, 'E', { dist_m: base * 1000, nota: `FC abaixo de ${tetoFc} bpm` })] }] };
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
export function gerarBloco({ vdot, inicioSegunda, bloco = 1, semanaTipo, tetoFc = 152 }) {
  const z = zonasDePace(vdot);
  const treinos = [];
  for (let semana = 1; semana <= 4; semana++) {
    for (const [diaStr, tipo] of Object.entries(semanaTipo)) {
      const dia = Number(diaStr);
      const offset = (semana - 1) * 7 + ((dia + 6) % 7);
      const gen = tipo === 'tiros' ? tiros(z, semana, bloco)
        : tipo === 'limiar' ? limiar(z, semana, bloco)
        : tipo === 'longo' ? longo(z, semana, bloco, tetoFc)
        : leve(z, semana);
      const refs = [REFERENCIAS[gen.zona]];
      if (semana === 4) refs.push(REFERENCIAS.D);
      treinos.push({
        data: somarDias(inicioSegunda, offset),
        tipo,
        titulo: gen.titulo,
        porque: gen.porque,
        referencia: refs.join('\n'),
        estrutura: gen.estrutura,
        distancia_m: distanciaEstimada(gen.estrutura),
        bloco,
        semana,
        descricao: `Bloco ${bloco} · semana ${semana}${semana === 4 ? ' (descarga)' : ''} · VDOT ${Number(vdot).toFixed(1).replace(".", ",")}`,
      });
    }
  }
  return treinos.sort((a, b) => a.data.localeCompare(b.data));
}
