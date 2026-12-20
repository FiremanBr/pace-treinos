// Prova-alvo: o que muda no plano conforme a distância (3, 5, 10, 21 ou 42 km) e a data da prova.
// Mesma cópia usada no servidor (supabase/functions/corrida-api/prova.js).
// Bases: Daniels' Running Formula (4ª ed., 2022) para a ênfase de cada distância;
// Bosquet et al., Med Sci Sports Exerc 2007 (meta-análise de polimento: 8–14 dias, volume 41–60% menor,
// intensidade mantida); Frandsen et al., Br J Sports Med 2025 (longo até +10% do maior treino dos últimos 30 dias).
import { preverTempo, fmtPace } from './vdot.js';

// tiros: semana 1, 2 e 3 do bloco (a 4ª é descarga) · d = metros, n = repetições, mn/mx = limites, rec = recuperação (s)
// limiar: reps = n × 1600 m nas semanas 1, 3 e 4; cont = minutos contínuos na semana 2 (+contInc por bloco)
// longo: base = km nas semanas 1–4 do 1º bloco; max = teto do longo; alvo = longo que a preparação busca
// ritmoNoLongo: km finais no ritmo de prova, por semana do bloco (0 = longo todo leve)
export const PROVAS = {
  3000: {
    dist: 3000, nome: '3 km',
    tiros: [{ d: 400, n: 10, mn: 8, mx: 14, rec: 120 }, { d: 800, n: 5, mn: 4, mx: 6, rec: 180 }, { d: 400, n: 12, mn: 8, mx: 14, rec: 120 }],
    limiar: { reps: [2, null, 3, 2], repsMax: 4, cont: 15, contInc: 3, contMax: 25 },
    longo: { base: [6, 7, 8, 5], max: 12, alvo: 9 },
    ritmoNoLongo: [0, 0, 0, 0],
    foco: 'Nos 3 km, velocidade e VO₂máx mandam: mais tiros curtos de 400 m em ritmo de repetição, tiros de 800 m perto do VO₂máx, limiar curto de apoio e longo moderado.',
    tiros_I: 'Tiros de 2 a 4 minutos perto do VO₂máx sobem o teto aeróbico. Nos 3 km você corre acima dele, então este teto e a velocidade dos 400 m andam juntos.',
    limiar_porque: 'Um limiar curto mantém a base aeróbica e ajuda a recuperar entre os tiros, sem tirar energia dos treinos de velocidade, que são o centro da preparação para os 3 km.',
  },
  5000: {
    dist: 5000, nome: '5 km',
    tiros: [{ d: 400, n: 8, mn: 6, mx: 12, rec: 120 }, { d: 800, n: 5, mn: 4, mx: 7, rec: 180 }, { d: 1000, n: 5, mn: 4, mx: 6, rec: 180 }],
    limiar: { reps: [3, null, 4, 2], repsMax: 5, cont: 20, contInc: 4, contMax: 30 },
    longo: { base: [7, 8, 9, 6], max: 13, alvo: 10 },
    ritmoNoLongo: [0, 0, 0, 0],
    foco: 'Nos 5 km, o que mais limita é o VO₂máx: o centro da semana são os tiros (de 400 m a 1000 m), com o limiar de apoio e o longo como base.',
    tiros_I: 'Esforços de 3 a 5 minutos perto do VO₂máx são o estímulo principal para subir o seu teto aeróbico, que é o que mais limita os 5 km.',
    limiar_porque: 'Correr no limiar de lactato aumenta o ritmo que você sustenta sem acumular fadiga. É a base para segurar o pace nos 3 km finais da prova.',
  },
  10000: {
    dist: 10000, nome: '10 km',
    tiros: [{ d: 800, n: 6, mn: 4, mx: 8, rec: 150 }, { d: 1000, n: 5, mn: 4, mx: 7, rec: 180 }, { d: 1200, n: 4, mn: 3, mx: 6, rec: 180 }],
    limiar: { reps: [3, null, 4, 2], repsMax: 6, cont: 25, contInc: 5, contMax: 40 },
    longo: { base: [9, 10, 11, 7], max: 16, alvo: 14 },
    ritmoNoLongo: [0, 0, 2, 0],
    foco: 'Nos 10 km, VO₂máx e limiar pesam quase igual: tiros mais longos (800 m a 1200 m), limiar mais longo e um longo maior, com final no ritmo de prova.',
    tiros_I: 'Tiros de 3 a 5 minutos perto do VO₂máx sobem o teto aeróbico. Nos 10 km, o ritmo de prova fica entre o limiar e o VO₂máx, e estes tiros deixam esse ritmo mais confortável.',
    limiar_porque: 'O limiar é o ritmo que mais se parece com o de 10 km: treiná-lo aumenta o quanto você sustenta sem acumular fadiga até o fim da prova.',
  },
  21097: {
    dist: 21097, nome: '21 km',
    tiros: [{ d: 800, n: 5, mn: 4, mx: 6, rec: 150 }, { d: 1000, n: 5, mn: 4, mx: 6, rec: 180 }, { d: 1200, n: 4, mn: 3, mx: 5, rec: 180 }],
    limiar: { reps: [4, null, 5, 2], repsMax: 6, cont: 25, contInc: 5, contMax: 45 },
    longo: { base: [11, 13, 15, 9], max: 21, alvo: 18 },
    ritmoNoLongo: [0, 3, 5, 0],
    foco: 'Na meia maratona, quem decide é a resistência aeróbica e o limiar: o longo cresce até 18–21 km, com trechos no ritmo de prova, e o limiar ganha mais volume. Os tiros ficam de apoio.',
    tiros_I: 'Tiros perto do VO₂máx mantêm o teto aeróbico alto, o que deixa o ritmo de meia (bem abaixo do VO₂máx) mais fácil de sustentar.',
    limiar_porque: 'Na meia maratona você corre um pouco abaixo do limiar por mais de uma hora e meia. Subir o limiar é o que mais melhora o seu ritmo de prova.',
  },
  42195: {
    dist: 42195, nome: '42 km',
    tiros: [{ d: 800, n: 5, mn: 4, mx: 6, rec: 150 }, { d: 1000, n: 5, mn: 4, mx: 6, rec: 180 }, { d: 1200, n: 4, mn: 3, mx: 5, rec: 180 }],
    limiar: { reps: [4, null, 5, 2], repsMax: 7, cont: 30, contInc: 5, contMax: 50 },
    longo: { base: [14, 16, 18, 12], max: 32, alvo: 30 },
    ritmoNoLongo: [0, 6, 10, 0],
    polimentoDias: 21,
    foco: 'Na maratona, o que decide é a resistência: o longo cresce até 28–32 km, com trechos longos no ritmo de maratona, e o limiar sustenta o ritmo. Os tiros ficam de apoio e o polimento é de 3 semanas.',
    tiros_I: 'Tiros perto do VO₂máx mantêm o teto aeróbico alto, o que deixa o ritmo de maratona (bem abaixo dele) mais econômico.',
    limiar_porque: 'Subir o limiar faz o ritmo de maratona ficar mais longe do seu limite, e é isso que evita a quebra nos quilômetros finais.',
  },
};

export function provaDoPerfil(perfil) {
  const d = Number(perfil?.meta_dist_m) || 5000;
  if (d >= 30000) return PROVAS[42195];
  if (d >= 15000) return PROVAS[21097];
  if (d >= 8000) return PROVAS[10000];
  if (d < 4000) return PROVAS[3000];
  return PROVAS[5000];
}

// ritmo de prova previsto pelo VDOT atual (s/km)
export function ritmoDeProva(vdot, cfg) {
  return Math.round(preverTempo(Number(vdot), cfg.dist) / (cfg.dist / 1000));
}
export const passoRitmoProva = (vdot, cfg, extra) => {
  const p = ritmoDeProva(vdot, cfg);
  return { zona: 'P', min: p - 5, max: p + 5, nota: `ritmo de ${cfg.nome} (${fmtPace(p)}/km)`, ...extra };
};

const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);

// fase do treino em relação à prova: normal · polimento (8–14 dias antes; na maratona, 8–21) · semana_prova (1–7) · prova (no dia)
// vol: quanto do volume normal fica no polimento (na maratona, a 3ª semana antes corta menos)
export function faseDaProva(dataTreino, metaData, cfg = null) {
  if (!metaData || !dataTreino) return { fase: 'normal', dias: null, vol: 1 };
  const dias = diasEntre(dataTreino, metaData);
  if (dias < 0) return { fase: 'normal', dias, vol: 1 };
  if (dias === 0) return { fase: 'prova', dias, vol: 1 };
  if (dias <= 7) return { fase: 'semana_prova', dias, vol: 1 };
  if (dias <= 14) return { fase: 'polimento', dias, vol: 0.7 };
  if (dias <= (cfg?.polimentoDias || 14)) return { fase: 'polimento', dias, vol: 0.8 };
  return { fase: 'normal', dias, vol: 1 };
}

// Quanto tempo leva para o longo chegar ao alvo da distância respeitando +10% por longo,
// com 1 semana de descarga a cada 4 e 2 semanas de polimento no fim.
export function prazoDoLongo(maiorAtual, cfg, diasAteProva) {
  const alvo = cfg.longo.alvo;
  let km = Math.max(5, Number(maiorAtual) || cfg.longo.base[0]);
  let semanas = 0;
  while (km < alvo && semanas < 60) {
    semanas++;
    if (semanas % 4 !== 0) km = Math.floor(km * 1.1 * 10) / 10;
  }
  const necessarias = semanas + Math.round((cfg.polimentoDias || 14) / 7);
  const disponiveis = diasAteProva != null ? Math.floor(diasAteProva / 7) : null;
  let alcancavel = Math.max(5, Number(maiorAtual) || cfg.longo.base[0]);
  if (disponiveis != null) for (let s = 1; s <= Math.max(0, disponiveis - Math.round((cfg.polimentoDias || 14) / 7)); s++) if (s % 4 !== 0) alcancavel = Math.min(alvo, Math.floor(alcancavel * 1.1 * 10) / 10);
  return { alvo, necessarias, disponiveis, alcancavel: Math.floor(alcancavel), curto: disponiveis != null && disponiveis < necessarias };
}
