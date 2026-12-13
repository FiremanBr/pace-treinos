// Motor adaptativo: cada treino da próxima semana é refeito com base
//  1) no resultado do último treino do mesmo tipo (progride, repete ou recua),
//  2) no Foco de carga do Garmin (déficit/excesso de anaeróbico, aeróbico alto e aeróbico baixo),
//  3) no Status de treinamento (freio quando a carga está alta ou o status é improdutivo).
// Travas: muda no máximo 1 nível por semana; semana de descarga nunca aumenta; nunca dois dias fortes seguidos.
import { zonasDePace, fmtPace } from './vdot.js';
import { REFERENCIAS, PORQUE, passo, trote, sessaoQualidade, treinoAerobicoBaixo, distanciaEstimada, avaliarCarga } from './plano.js';

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const lim = (x, a, b) => Math.max(a, Math.min(b, x));
// compara estruturas sem depender da ordem das chaves (o banco reordena o JSON)
const estavel = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined).sort(([a], [b]) => a.localeCompare(b))) : x));

// déficit / ok / excesso por categoria
export function situacaoCarga(c) {
  if (!c) return { baixo: null, alto: null, anaer: null };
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
  if (!fb || fb.nota == null) return { n: 0, txt: null };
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

const R = (n, dist, z, rec) => ({
  titulo: `${n} × ${dist} m (${dist <= 400 ? 'R' : 'I'})`, zona: dist <= 400 ? 'R' : 'I',
  estrutura: sessaoQualidade(z, n, passo(z, dist <= 400 ? 'R' : 'I', { dist_m: dist }), { ...trote(z), tempo_s: rec }),
});

function adaptarTiros({ z, semana, bloco, sc, nivel, motivos }) {
  const extra = Math.max(0, bloco - 1);
  if (semana === 4) {
    const n = lim(6 + Math.min(nivel, 0), 4, 6);
    return { ...R(n, 200, z, 90), titulo: `${n} × 200 m soltos (R)`, porque: PORQUE.descarga + ' Os 200 m mantêm a ativação neuromuscular.' };
  }
  let tipo = semana === 1 ? 400 : semana === 2 ? 800 : 1000;
  if (sc.anaer === 'deficit' && tipo !== 400) { tipo = 400; motivos.push('anaeróbico abaixo do ideal → tiros curtos de 1 a 2 min, que estimulam a capacidade anaeróbica'); }
  else if (sc.anaer === 'excesso' && tipo === 400) { tipo = 800; motivos.push('anaeróbico acima do ideal → tiros mais longos, de VO₂máx'); }
  else if (sc.alto === 'deficit' && tipo === 400) { tipo = 1000; motivos.push('aeróbico alto abaixo do ideal → tiros longos (mais de 3 min)'); }
  const base = tipo === 400 ? 8 + extra : tipo === 800 ? 5 + extra : 5 + extra;
  const [mn, mx] = tipo === 400 ? [6, 12] : tipo === 800 ? [4, 7] : [4, 6];
  const n = lim(base + nivel, mn, mx);
  const rec = tipo === 400 ? 120 : 180;
  return { ...R(n, tipo, z, rec), porque: tipo === 400 ? PORQUE.tiros_R : PORQUE.tiros_I };
}

function adaptarLimiar({ z, semana, bloco, sc, nivel, motivos }) {
  const extra = Math.max(0, bloco - 1);
  let ajuste = nivel;
  if (sc.alto === 'excesso') { ajuste = Math.min(ajuste, 0) - 1; motivos.push('aeróbico alto acima do ideal → limiar mais curto'); }
  else if (sc.alto === 'deficit' && semana !== 4) { ajuste += 1; motivos.push('aeróbico alto abaixo do ideal → limiar mais longo'); }
  ajuste = lim(ajuste, -1, 1);
  if (semana === 2) {
    const min = lim(20 + 4 * extra + 5 * ajuste, 15, 30);
    return { titulo: `${min} min contínuos no limiar`, zona: 'T', porque: PORQUE.limiar, estrutura: sessaoQualidade(z, 1, passo(z, 'T', { tempo_s: min * 60 })) };
  }
  const base = semana === 1 ? 3 + extra : semana === 3 ? 4 + extra : 2;
  const n = lim(base + (semana === 4 ? Math.min(ajuste, 0) : ajuste), 2, 5);
  return { titulo: `${n} × 1600 m no limiar`, zona: 'T', porque: semana === 4 ? PORQUE.descarga : PORQUE.limiar,
    estrutura: sessaoQualidade(z, n, passo(z, 'T', { dist_m: 1600 }), { ...trote(z), tempo_s: 60 }) };
}

function adaptarLongo({ z, semana, bloco, sc, nivel, tetoFc, motivos, vesperaForte, longos }) {
  const ajusteN = semana === 4 ? Math.min(nivel, 0) : nivel;
  let km = lim([7, 8, 9, 6][semana - 1] + Math.min(Math.max(0, bloco - 1), 1) + ajusteN, 5, 12);
  // não corta o volume que você já sustenta: parte da média dos últimos longos e progride até +10% do maior
  if (longos?.media) {
    const teto = Math.max(km, Math.floor(longos.maior * 1.1));
    const pelaBase = lim(Math.round(longos.media) + [0, 1, 1, -2][semana - 1] + ajusteN, 6, teto);
    if (pelaBase > km) {
      km = pelaBase;
      motivos.push(`seus últimos longos: ${longos.lista.map((d) => String(d).replace('.', ',')).join(', ')} km → longo de ${km} km${semana === 4 ? ' (descarga)' : ''}`);
    }
  }
  const dist = km * 1000;
  // 1) aeróbico baixo em déficit: longo misto (metade por ritmo, metade pela FC)
  if (sc.baixo === 'deficit') {
    motivos.push('aeróbico baixo abaixo do ideal → longo misto: 1ª metade no ritmo leve, 2ª metade pela FC');
    const meia = Math.round(dist / 2000) * 1000;
    return {
      titulo: `Longo misto ${km} km`, zona: 'E',
      porque: `Primeira metade no ritmo leve (${fmtPace(z.E.min)}–${fmtPace(z.E.max)}/km), porque no começo a FC ainda não reflete o esforço. Segunda metade pela FC, até ${tetoFc} bpm: com a deriva cardíaca o pace cai um pouco, e é isso que mantém o longo no aeróbico baixo.`,
      estrutura: [
        { secao: '1ª metade · ritmo', reps: 1, passos: [passo(z, 'E', { dist_m: meia, nota: 'ritmo leve' })] },
        { secao: '2ª metade · FC', reps: 1, passos: [{ zona: 'Z2', dist_m: dist - meia, fc_max: tetoFc, min: z.E.min, max: z.E.max + 60, nota: `FC até ${tetoFc} bpm; aceite o pace cair` }] },
      ],
    };
  }
  // 2) "sábado mais forte": anaeróbico ou aeróbico alto ainda em déficit (nunca na descarga nem depois de dia forte)
  if (semana !== 4 && !vesperaForte && (sc.anaer === 'deficit' || sc.alto === 'deficit')) {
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
  return { titulo: `Longo ${km} km`, zona: 'E', porque: semana === 4 ? PORQUE.descarga : PORQUE.longo,
    estrutura: [{ secao: 'Corrida', reps: 1, passos: [passo(z, 'E', { dist_m: dist, nota: `FC abaixo de ${tetoFc} bpm` })] }] };
}

// treino: linha de corrida_treinos · perfil · carga (último Foco de carga) · status (último Status de treinamento)
// ultimoFb: feedback do último treino realizado do mesmo tipo · vesperaForte: dia anterior tem treino de qualidade
export function adaptarTreino({ treino, perfil, carga, status, ultimoFb, vesperaForte = false, longos = null }) {
  if (!['leve', 'tiros', 'limiar', 'longo'].includes(treino.tipo)) return null;
  const z = zonasDePace(Number(perfil.vdot));
  const semana = treino.semana || 1, bloco = treino.bloco || 1;
  const sc = situacaoCarga(carga);
  const motivos = [];
  const fbN = nivelPeloFeedback(ultimoFb), stN = freioPeloStatus(status);
  if (fbN.txt) motivos.push(fbN.txt);
  if (stN.txt) motivos.push(stN.txt);
  let nivel = lim(fbN.n + stN.n, -1, 1);
  if (semana === 4) nivel = Math.min(nivel, 0);
  // excesso de intensidade com falta de base: não progride a intensidade
  if (sc.baixo === 'deficit' && sc.alto === 'excesso' && ['tiros', 'limiar'].includes(treino.tipo)) nivel = Math.min(nivel, 0);

  let gen;
  const dow = new Date(treino.data + 'T12:00:00').getDay();
  if (treino.tipo === 'leve') {
    if (dow !== 1) return null; // só a segunda é guiada pela carga
    gen = treinoAerobicoBaixo({ z, fcZ2: perfil.fc_z2_max || 142, carga, semana });
    motivos.push(`segunda pelo aeróbico baixo (${gen.carga_nivel.replace('_', ' ')})`);
  } else if (treino.tipo === 'tiros') gen = adaptarTiros({ z, semana, bloco, sc, nivel, motivos });
  else if (treino.tipo === 'limiar') gen = adaptarLimiar({ z, semana, bloco, sc, nivel, motivos });
  else gen = adaptarLongo({ z, semana, bloco, sc, nivel, tetoFc: perfil.fc_teto_longo || 152, motivos, vesperaForte: vesperaForte || stN.n < 0, longos });

  const refs = [REFERENCIAS[gen.zona] || REFERENCIAS.E];
  if (carga || gen.estrutura.some((s) => s.passos.some((p) => p.zona === 'Z2'))) refs.push(REFERENCIAS.FC);
  if (semana === 4) refs.push(REFERENCIAS.D);
  return {
    titulo: gen.titulo, porque: gen.porque, estrutura: gen.estrutura,
    distancia_m: distanciaEstimada(gen.estrutura), referencia: refs.join('\n'),
    ajuste: motivos.length ? motivos.join(' · ') : 'sem ajustes: seguindo o bloco',
  };
}

// longos realizados nas 5 semanas anteriores à data (os 3 mais recentes)
export function longosRecentes(atividades, treinos, antesDe) {
  const ini = new Date(antesDe + 'T12:00:00'); ini.setDate(ini.getDate() - 35);
  const desde = ini.toLocaleDateString('en-CA');
  const lista = atividades
    .filter((x) => x.data < antesDe && x.data >= desde && (treinos.find((t) => t.id === x.treino_id)?.tipo || x.fb?.detalhes?.tipo_inferido) === 'longo')
    .sort((p, q) => q.data.localeCompare(p.data)).slice(0, 3)
    .map((x) => Math.round(Number(x.distancia_m) / 100) / 10);
  if (!lista.length) return null;
  return { lista: lista.reverse(), media: lista.reduce((a, b) => a + b, 0) / lista.length, maior: Math.max(...lista) };
}

// Lista os treinos dos próximos dias (padrão: 4 semanas, o bloco) que mudam com os dados atuais
export function adaptarSemana({ treinos, atividades, perfil, carga, status, hoje, dias = 28 }) {
  const ate = new Date(hoje + 'T12:00:00'); ate.setDate(ate.getDate() + dias);
  const limite = ate.toLocaleDateString('en-CA');
  const fbPorTipo = (tipo, antesDe) => {
    const a = atividades
      .filter((x) => x.fb && x.data < antesDe && (treinos.find((t) => t.id === x.treino_id)?.tipo || x.fb.detalhes?.tipo_inferido) === tipo)
      .sort((p, q) => q.data.localeCompare(p.data))[0];
    return a?.fb || null;
  };
  const qualidade = new Set(treinos.filter((t) => ['tiros', 'limiar'].includes(t.tipo)).map((t) => t.data));
  const mudancas = [];
  for (const t of treinos) {
    if (t.data < hoje || t.data > limite || !['planejado', 'enviado'].includes(t.status)) continue;
    const vespera = new Date(t.data + 'T12:00:00'); vespera.setDate(vespera.getDate() - 1);
    const novo = adaptarTreino({ treino: t, perfil, carga, status, ultimoFb: fbPorTipo(t.tipo, t.data <= hoje ? t.data : hoje), vesperaForte: qualidade.has(vespera.toLocaleDateString('en-CA')),
      longos: t.tipo === 'longo' ? longosRecentes(atividades, treinos, hoje) : null });
    if (!novo) continue;
    const mudou = novo.titulo !== t.titulo || estavel(novo.estrutura) !== estavel(t.estrutura) || novo.ajuste !== t.ajuste;
    if (mudou) mudancas.push({ id: t.id, antes: t.titulo, ...novo });
  }
  return mudancas;
}
