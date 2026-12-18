// Motor adaptativo: cada treino da próxima semana é refeito com base
//  1) no resultado do último treino do mesmo tipo (progride, repete ou recua),
//  2) no Foco de carga do Garmin (déficit/excesso de anaeróbico, aeróbico alto e aeróbico baixo),
//  3) no Status de treinamento (freio quando a carga está alta ou o status é improdutivo),
//  4) no check-in de domingo (cansaço e dor) e nos dados do relógio (FC de repouso e sono),
//  5) no limiar de lactato do Garmin (ritmo do limiar, quando ele for mais lento que o do VDOT).
// Travas: muda no máximo 1 nível por semana; semana de descarga nunca aumenta; nunca dois dias fortes seguidos.
import { zonasDePace, fmtPace } from './vdot.js';
import { REFERENCIAS, PORQUE, passo, trote, sessaoQualidade, treinoAerobicoBaixo, distanciaEstimada, avaliarCarga, leve } from './plano.js';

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

function adaptarLongo({ z, semana, bloco, sc, nivel, tetoFc, motivos, vesperaForte, longos, fator = 1 }) {
  // com corte de volume pelo check-in, o corte substitui o passo atrás (não soma os dois)
  const ajusteN = fator < 1 ? 0 : semana === 4 ? Math.min(nivel, 0) : nivel;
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
  if (fator < 1) km = Math.max(4, Math.round(km * fator));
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
  return { titulo: `Longo ${km} km`, zona: 'E', porque: semana === 4 ? PORQUE.descarga : PORQUE.longo,
    estrutura: [{ secao: 'Corrida', reps: 1, passos: [passo(z, 'E', { dist_m: dist, nota: `FC abaixo de ${tetoFc} bpm` })] }] };
}

// treino: linha de corrida_treinos · perfil · carga (último Foco de carga) · status (último Status de treinamento)
// ultimoFb: feedback do último treino realizado do mesmo tipo · vesperaForte: dia anterior tem treino de qualidade
export function adaptarTreino({ treino, perfil, carga, status, ultimoFb, vesperaForte = false, longos = null, checkin = null, recuperacao = null }) {
  if (!['leve', 'tiros', 'limiar', 'longo'].includes(treino.tipo)) return null;
  const z0 = zonasDePace(Number(perfil.vdot));
  const lt = zonasComLimiar(z0, perfil, treino.data);
  const z = treino.tipo === 'limiar' ? lt.z : z0;
  const semana = treino.semana || 1, bloco = treino.bloco || 1;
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
  // leve que não é a segunda: só muda para desfazer um ajuste antigo do check-in
  if (treino.tipo === 'leve' && dowT !== 1) return /check-in/.test(treino.ajuste || '') ? fim(leve(z0, semana)) : null;
  if (ck?.trocarQualidade && ['tiros', 'limiar'].includes(treino.tipo)) { motivos.push(...ck.motivos); return fim(rodagemNoLugar(treino.tipo, fcZ2, ck, z0), [REFERENCIAS.REC]); }
  const fbN = nivelPeloFeedback(ultimoFb), stN = freioPeloStatus(status);
  if (fbN.txt) motivos.push(fbN.txt);
  if (stN.txt) motivos.push(stN.txt);
  const nivelBase = lim(fbN.n + stN.n, -1, 1);
  const freio = Math.max(ck?.freio || 0, recuperacao?.freio || 0);
  const fator = ck?.fator ?? 1;
  const ajustaNivel = (n, f) => {
    if (f === 2) n = lim(Math.min(n, 0) - 1, -1, 1);
    else if (f === 1) n = Math.min(n, 0);
    if (semana === 4) n = Math.min(n, 0);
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
      if (fat < 1) {
        const p = g.estrutura[0].passos[0], min = Math.max(25, Math.round((p.tempo_s / 60) * fat / 5) * 5);
        p.tempo_s = min * 60; g.titulo = `Aeróbico baixo ${min} min`;
      }
      return g;
    }
    if (treino.tipo === 'tiros') return adaptarTiros({ z, semana, bloco, sc, nivel, motivos: mot });
    if (treino.tipo === 'limiar') return adaptarLimiar({ z, semana, bloco, sc, nivel, motivos: mot });
    return adaptarLongo({ z, semana, bloco, sc, nivel, tetoFc: perfil.fc_teto_longo || 152, motivos: mot, vesperaForte: vesperaForte || stN.n < 0 || f > 0, longos, fator: fat });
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
  motivos.push(...motCom);
  const extra = [];
  if (mudou) extra.push(REFERENCIAS.REC);
  if (treino.tipo === 'limiar' && lt.motivo) extra.push(REFERENCIAS.LT);
  return fim(gen, extra);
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
export function adaptarSemana({ treinos, atividades, perfil, carga, status, hoje, dias = 28, checkin = null, bemestar = [] }) {
  const rec = sinaisRecuperacao(bemestar, hoje);
  const ateRec = somar(hoje, 2); // sinais do relógio valem para os próximos 3 dias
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
      longos: t.tipo === 'longo' ? longosRecentes(atividades, treinos, hoje) : null, checkin, recuperacao: t.data <= ateRec ? rec : null });
    if (!novo) continue;
    const mudou = novo.titulo !== t.titulo || estavel(novo.estrutura) !== estavel(t.estrutura) || novo.ajuste !== t.ajuste;
    if (mudou) mudancas.push({ id: t.id, antes: t.titulo, ...novo });
  }
  return mudancas;
}
