// Motor de feedback: compara a atividade realizada com o treino planejado.
// Mesma cópia usada no servidor (supabase/functions/corrida-api/feedback.js).
import { zonasDePace, fmtPace, calcularVdot, vdotPorPace } from './vdot.js';
import { passoPrincipal } from './estrutura.js';

const TOL = 3; // tolerância em s/km fora da faixa
const media = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const r1 = (x) => Math.round(x * 10) / 10;
const br = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
const kmt = (m) => br(m / 1000, 2);

function classificar(pace, min, max) {
  if (pace < min - TOL) return 'rapido';
  if (pace > max + TOL) return 'lento';
  return 'alvo';
}

// Identifica os esforços principais nos intervalos da atividade
function esforcos(atividade, alvo) {
  const ints = (atividade.intervalos || []).filter((i) => i.pace_s_km && i.dist_m > 50);
  let work = ints.filter((i) => i.tipo === 'WORK');
  if (!work.length && alvo) {
    // sem marcação de WORK: pega trechos próximos da distância/duração planejada e mais rápidos que o leve
    work = ints.filter((i) => {
      const parecido = alvo.dist_m ? Math.abs(i.dist_m - alvo.dist_m) <= alvo.dist_m * 0.25
        : Math.abs(i.tempo_s - alvo.tempo_s) <= alvo.tempo_s * 0.25;
      return parecido && i.pace_s_km < alvo.max + 25;
    });
  }
  return work;
}

// longo: ≥ 9 km ou ≥ 60 min · tiros: 4+ esforços rápidos · resto: leve
export function inferirTipo(atividade, z) {
  const work = (atividade.intervalos || []).filter((i) => i.tipo === 'WORK' && i.pace_s_km && i.dist_m > 100);
  const rapidos = work.filter((i) => i.pace_s_km < z.T.max && i.tempo_s < 420);
  if (rapidos.length >= 4) return 'tiros';
  if (atividade.distancia_m >= 9000 || atividade.tempo_mov_s >= 3600) return 'longo';
  return 'leve';
}

// zonas do Garmin, temperatura e metades (vindos do fluxo segundo a segundo)
function pontosExtras(atividade, add, detalhes) {
  const x = atividade.extras || {};
  if (x.zonas?.length) {
    const acima = x.zonas.filter((zz) => zz.zona >= 3).reduce((s, zz) => s + (zz.pct || 0), 0);
    detalhes.pct_acima_z2 = acima;
    return { acima, temp: x.temp_media };
  }
  return { acima: null, temp: x.temp_media };
}

export function gerarFeedback({ treino, atividade, perfil }) {
  const z = zonasDePace(Number(perfil.vdot));
  const pontos = [];
  const detalhes = {};
  const add = (tipo, texto) => pontos.push({ tipo, texto });
  const fcTeto = perfil.fc_teto_longo || 152;

  // ---------- atividade sem treino planejado ----------
  // corrida sem plano: reconhece longo/leve pelos dados e avalia como tal
  if (!treino) {
    const t = inferirTipo(atividade, z);
    if (t === 'longo' || t === 'leve') {
      const fb = gerarFeedback({ treino: { tipo: t, distancia_m: atividade.distancia_m, estrutura: [], _inferido: true }, atividade, perfil });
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
  const cumprimento = tempoPlan ? Math.min(1, atividade.tempo_mov_s / tempoPlan)
    : distPlan ? Math.min(1, atividade.distancia_m / distPlan) : 1;
  detalhes.cumprimento = Math.round(cumprimento * 100);
  const feito = tempoPlan ? `${Math.round(atividade.tempo_mov_s / 60)} de ${Math.round(tempoPlan / 60)} min` : `${kmt(atividade.distancia_m)} de ${br(distPlan / 1000)} km`;
  if (treino._inferido) { /* sem plano: não há volume a cumprir */ }
  else if (cumprimento >= 0.95) add('ok', `Volume cumprido: ${feito}.`);
  else if (cumprimento >= 0.8) add('info', `Volume parcial: ${feito} (${detalhes.cumprimento}%).`);
  else add('alerta', `Volume abaixo do planejado: ${feito} (${detalhes.cumprimento}%).`);

  let nota, resumo, sugestao;

  // ---------- treinos de qualidade ----------
  if (treino.tipo === 'tiros' || treino.tipo === 'limiar') {
    const alvo = passoPrincipal(treino.estrutura) || { reps: 1, min: z.T.min, max: z.T.max, zona: 'T' };
    const work = esforcos(atividade, alvo);
    const reps = work.map((w, i) => ({
      n: i + 1, dist_m: Math.round(w.dist_m), tempo_s: Math.round(w.tempo_s), pace: Math.round(w.pace_s_km),
      fc: w.fc_media || null, status: classificar(w.pace_s_km, alvo.min, alvo.max),
    }));
    detalhes.reps = reps;
    detalhes.alvo = { min: alvo.min, max: alvo.max, zona: alvo.zona, reps: alvo.reps };

    if (!reps.length) {
      add('alerta', 'Não identifiquei os tiros nos dados. Rode o treino estruturado no relógio (ele separa cada etapa em uma volta) para eu conseguir avaliar tiro a tiro.');
      const p = atividade.pace_s_km;
      nota = Math.round(40 * cumprimento + 20);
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
      `${noAlvo} de ${reps.length} ${treino.tipo === 'limiar' ? 'blocos' : 'tiros'} na faixa ${fmtPace(alvo.min)}–${fmtPace(alvo.max)}/km (média ${fmtPace(detalhes.pace_medio_tiros)}/km).`);
    if (feitos < alvo.reps) add('alerta', `Foram ${reps.length} de ${alvo.reps} repetições planejadas.`);
    if (rapidos >= Math.ceil(reps.length / 2)) add('alerta', `${rapidos} acima do ritmo-alvo. Passar do alvo não aumenta o ganho e cobra na recuperação.`);
    if (lentos >= Math.ceil(reps.length / 2)) add('alerta', `${lentos} abaixo do ritmo-alvo — pode ser fadiga acumulada, calor, terreno ou um VDOT acima do momento atual.`);
    if (queda > 5) add('alerta', `Queda de ${Math.round(queda)} s/km da primeira para a segunda metade — você começou forte demais.`);
    else if (paces.length >= 4) add('ok', `Ritmo regular entre as repetições (variação de ±${Math.round(dp)} s/km).`);

    // VDOT implícito pelos tiros (se todos foram rápidos e consistentes)
    const fracao = alvo.zona === 'T' ? 0.88 : alvo.zona === 'I' ? 0.975 : 1.05;
    const vdotImpl = vdotPorPace(detalhes.pace_medio_tiros, fracao);
    if (rapidos >= Math.ceil(reps.length * 0.75) && queda <= 3 && vdotImpl > Number(perfil.vdot) + 0.5) {
      detalhes.vdot_sugerido = r1(Math.min(vdotImpl, Number(perfil.vdot) + 1.5));
      add('info', `Seus tiros indicam VDOT por volta de ${br(vdotImpl)}. Se isso se repetir, vale atualizar o VDOT para ${br(detalhes.vdot_sugerido)}.`);
    }

    const regular = queda <= 5 ? 1 : 0.5;
    nota = Math.round(35 * cumprimento + 45 * aderencia + 10 * regular + 10 * (feitos / alvo.reps));
    resumo = aderencia >= 0.8 && queda <= 5 ? 'Sessão de qualidade bem executada.'
      : queda > 5 ? 'Sessão com queda de ritmo na segunda metade.'
      : rapidos > lentos ? 'Sessão feita, mas forte demais em relação ao alvo.'
      : lentos > 0 ? 'Sessão abaixo do ritmo-alvo.' : 'Sessão parcialmente no alvo.';

    if (cumprimento < 0.8 || feitos < alvo.reps) sugestao = 'Repita esta sessão na mesma intensidade antes de progredir. Se foi cansaço, priorize sono e um leve de verdade antes do próximo treino forte.';
    else if (queda > 5) sugestao = 'Na próxima, faça os 2 primeiros tiros no limite mais lento da faixa e só acelere nos finais.';
    else if (rapidos >= Math.ceil(reps.length / 2) && !detalhes.vdot_sugerido) sugestao = 'Respeite o limite mais rápido da faixa. O objetivo é o estímulo certo, não o tiro mais rápido.';
    else if (detalhes.vdot_sugerido) sugestao = `Bom sinal de evolução. Se o próximo treino de qualidade vier igual, atualize o VDOT para ${br(detalhes.vdot_sugerido)} (no Perfil) e os paces se ajustam sozinhos.`;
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
      add('ok', `Evolução: o VDOT atual do plano é ${br(perfil.vdot)}. Atualize para ${br(v)} e todos os paces se ajustam.`);
    } else add('info', `Resultado coerente com o VDOT atual (${br(perfil.vdot)}).`);
    if (perfil.meta_tempo_s && atividade.distancia_m >= 4950 && atividade.distancia_m <= 5200) {
      const dif = atividade.tempo_mov_s - perfil.meta_tempo_s;
      add(dif <= 0 ? 'ok' : 'info', dif <= 0 ? 'Meta batida! 🎯' : `Faltam ${Math.round(dif)} s para a meta.`);
    }
    return { nota: null, resumo: `Prova/teste: VDOT ${br(v)}.`, pontos, sugestao: detalhes.vdot_sugerido ? 'Atualize o VDOT no Perfil e gere o próximo bloco.' : 'Mantenha o plano atual.', detalhes };
  }

  // ---------- leve / longo / livre ----------
  const p = atividade.pace_s_km;
  let notaPace = 1, notaFc = 1;
  const ex = pontosExtras(atividade, add, detalhes);
  if (ex.acima != null && ['longo', 'leve'].includes(treino.tipo)) {
    if (ex.acima > 25) notaFc = 0.6; else if (ex.acima > 15) notaFc = 0.85;
    if (ex.acima > 25) add('alerta', `${ex.acima}% do tempo acima da zona 2: para o Garmin, boa parte desta corrida contou como aeróbico alto, não baixo.`);
    else add('ok', `${100 - ex.acima}% do tempo nas zonas 1–2: aeróbico baixo de verdade.`);
  }
  if (ex.temp != null && ex.temp >= 25) add('info', `Corrida no calor (${Math.round(ex.temp)} °C de média): parte da subida da FC é do calor, não de falta de condicionamento.`);
  const met = atividade.extras?.metades;
  if (met?.length === 2) {
    const dPace = met[1].pace - met[0].pace, dFc = met[1].fc - met[0].fc;
    if (dPace < -5 && dFc > 6) add('info', `A 2ª metade foi ${Math.abs(dPace)} s/km mais rápida e a FC subiu ${dFc} bpm (${met[0].fc} → ${met[1].fc}): o final virou treino de intensidade.`);
  }
  if (atividade.desacoplamento != null && ['longo', 'leve'].includes(treino.tipo)) {
    const d = Number(atividade.desacoplamento);
    detalhes.desacoplamento = d;
    add(d < 5 ? 'ok' : d <= 10 ? 'info' : 'alerta',
      d < 5 ? `Desacoplamento ${br(d)}%: ritmo e FC andaram juntos até o fim. Boa resistência aeróbica.`
        : d <= 10 ? `Desacoplamento ${br(d)}%: a FC subiu em relação ao ritmo na 2ª metade (calor, hidratação ou limite atual da resistência).`
        : `Desacoplamento ${br(d)}%: na 2ª metade o esforço passou do aeróbico baixo.`);
  }
  if (passoFc) {
    const cap = passoFc.fc_max || perfil.fc_z2_max || 142;
    detalhes.fc_teto = cap;
    add('info', (treino.estrutura || []).some((sec) => sec.passos.some((q) => q.zona === 'E')) ? `Pace médio ${fmtPace(p)}/km (na 2ª metade o alvo era a FC).` : `Pace médio ${fmtPace(p)}/km (referência apenas, o alvo era a FC).`);
    if (!atividade.fc_media) add('alerta', 'Sem dados de FC nesta corrida: não dá para avaliar o aeróbico baixo.');
    else if (atividade.fc_media > cap) { notaFc = 0.4; add('alerta', `FC média ${atividade.fc_media} bpm, acima do teto de ${cap} bpm. A sessão saiu do aeróbico baixo.`); }
    else if (atividade.fc_max && atividade.fc_max > cap + 8) { notaFc = 0.85; add('info', `FC média ${atividade.fc_media} bpm dentro do teto, mas com picos até ${atividade.fc_max} bpm (subidas ou final acelerado).`); }
    else add('ok', `FC média ${atividade.fc_media} bpm, abaixo do teto de ${cap} bpm: aeróbico baixo de verdade.`);
    nota = Math.round(50 * cumprimento + 50 * notaFc);
    const alertas = pontos.some((x) => x.tipo === 'alerta');
    const acima = atividade.fc_media > cap;
    resumo = acima ? 'Volume feito, mas com FC acima da zona 2.' : cumprimento < 0.8 ? 'FC no lugar certo, mas tempo abaixo do planejado.'
      : !alertas && notaFc === 1 ? 'Aeróbico baixo bem executado.' : 'Aeróbico baixo com ressalvas.';
    sugestao = acima ? `Na próxima, comece mais devagar e caminhe sempre que passar de ${cap} bpm. No início parece lento demais, e é assim mesmo.`
      : cumprimento < 0.8 ? 'Tente completar o tempo, nem que seja caminhando parte dele. O que conta aqui é o tempo na zona 2.'
      : notaFc < 1 ? `Nas subidas, caminhe para não passar de ${cap} bpm.`
      : 'Perfeito. Lance a carga do Garmin no fim de semana para a próxima segunda se ajustar.';
    return { nota: Math.max(0, Math.min(100, nota)), resumo, pontos, sugestao, detalhes };
  }
  if (p < z.E.min - 5) {
    notaPace = 0.5;
    add('alerta', `Pace médio ${fmtPace(p)}/km, mais rápido que o leve (${fmtPace(z.E.min)}–${fmtPace(z.E.max)}/km). Leve rápido demais rouba recuperação dos treinos fortes.`);
  } else {
    add('ok', `Pace médio ${fmtPace(p)}/km dentro do leve (${fmtPace(z.E.min)}–${fmtPace(z.E.max)}/km).`);
  }
  if (treino.tipo === 'longo' && atividade.fc_media) {
    if (atividade.fc_media > fcTeto) {
      notaFc = Math.min(notaFc, 0.4);
      add('alerta', `FC média ${atividade.fc_media} bpm, acima do teto de ${fcTeto} bpm para o longo.`);
    } else if (atividade.fc_media > fcTeto - 4) {
      notaFc = Math.min(notaFc, 0.8);
      add('info', `FC média ${atividade.fc_media} bpm, perto do teto de ${fcTeto} bpm.`);
    } else {
      add('ok', `FC média ${atividade.fc_media} bpm, abaixo do teto de ${fcTeto} bpm — longo aeróbico de verdade.`);
    }
  } else if (atividade.fc_media) {
    add('info', `FC média ${atividade.fc_media} bpm${atividade.fc_max ? `, máxima ${atividade.fc_max}` : ''}.`);
  }
  nota = treino._inferido ? Math.round(40 * notaPace + 60 * notaFc) : Math.round(45 * cumprimento + 30 * notaPace + 25 * notaFc);
  const temAlerta = pontos.some((x) => x.tipo === 'alerta');
  resumo = !temAlerta ? (treino.tipo === 'longo' ? 'Longo bem conduzido.' : 'Treino leve bem conduzido.')
    : notaPace < 1 ? 'Volume feito, mas rápido demais para o objetivo do dia.'
    : (ex.acima ?? 0) > 25 ? 'Volume feito, mas com muito tempo acima da zona 2.'
    : atividade.fc_media > fcTeto ? 'Volume feito, com FC acima do teto.' : 'Treino feito com ressalvas.';
  if ((ex.acima ?? 0) > 25 && met?.length === 2 && met[1].pace < met[0].pace - 5) sugestao = `Segure o pace na 2ª metade: deixe a FC guiar (até ${perfil.fc_z2_max || 154} bpm, topo da zona 2) e aceite o ritmo cair um pouco. É isso que soma aeróbico baixo.`;
  else if (notaFc < 1) sugestao = `Na próxima, reduza o ritmo ou caminhe nas subidas para manter a FC abaixo de ${treino.tipo === 'longo' ? fcTeto : perfil.fc_z2_max || 154} bpm, mesmo que o pace fique mais lento.`;
  else if (notaPace < 1) sugestao = `Segure o ritmo em ${fmtPace(z.E.min)}/km ou mais lento. O leve só cumpre sua função se for leve.`;
  else if (cumprimento < 0.8) sugestao = 'Sem problema pontual. Se o volume faltar com frequência, ajustamos a distância dos leves.';
  else sugestao = 'Perfeito. Siga o plano.';
  return { nota: Math.max(0, Math.min(100, nota)), resumo, pontos, sugestao, detalhes };
}
