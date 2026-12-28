// Análise ampla de uma corrida: o que aconteceu, comparação com o treino anterior do mesmo tipo,
// tendência aeróbica, condições, recuperação e o que muda no plano.
// Mesma cópia usada no servidor (supabase/functions/corrida-api/analise.js).
import { fmtPace } from './vdot.js';
import { textoEsforco } from './esforco.js';

const TIPOS = { leve: 'Leve', longo: 'Longo', tiros: 'Tiros', limiar: 'Limiar', prova: 'Teste', livre: 'Corrida' };
const ICONES = { leve: '🟢', longo: '🛣️', tiros: '⚡', limiar: '🔥', prova: '🏁', livre: '🏃' };
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const br = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
const km = (m) => br(Number(m) / 1000, Number(m) >= 10000 ? 1 : 2).replace(/,0+$/, '');
const dataCurta = (iso) => { const d = new Date(iso + 'T12:00:00'); return `${DIAS[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
const tempo = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60; return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`; };
const r1d = (x) => Math.round(x * 10) / 10;
const sinal = (x, d = 0) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${br(Math.abs(x), d)}`;

// eficiência aeróbica: metros por minuto a cada batimento (maior = mais rápido com a mesma FC)
export function eficiencia(a) {
  if (!a.fc_media || !a.pace_s_km) return null;
  return (60000 / Number(a.pace_s_km)) / a.fc_media;
}

// Para comparar corridas em ritmos diferentes, conta só os batimentos acima da FC de repouso:
// a FC não parte do zero (parada você já tem ~45 bpm), então dividir pela FC inteira faz
// qualquer corrida mais lenta parecer "menos eficiente" mesmo quando não é.
export function eficienciaReserva(a, fcRep) {
  if (!a.fc_media || !a.pace_s_km || !fcRep || a.fc_media - fcRep < 20) return null;
  return (60000 / Number(a.pace_s_km)) / (a.fc_media - fcRep);
}

// FC de repouso do dia (ou a mais próxima nos 3 dias antes), senão a do perfil
function fcRepouso(data, bemestar, perfil) {
  for (let i = 0; i <= 3; i++) {
    const d = new Date(data + 'T12:00:00'); d.setDate(d.getDate() - i);
    const b = (bemestar || []).find((x) => x.data === d.toLocaleDateString('en-CA') && Number(x.fc_repouso) > 25);
    if (b) return Number(b.fc_repouso);
  }
  return Number(perfil?.fc_repouso) || null;
}

function distribuicao(a) {
  const z = a.extras?.zonas;
  if (!z?.length) return null;
  const p = (f) => z.filter(f).reduce((s, x) => s + (x.pct || 0), 0);
  return { baixo: p((x) => x.zona <= 2), alto: p((x) => x.zona === 3 || x.zona === 4), anaer: p((x) => x.zona >= 5), z45: p((x) => x.zona >= 4) };
}

// atividade: linha de corrida_atividades · fb: feedback desta atividade · treino: planejado (ou null)
// anteriores: atividades anteriores com .fb e .tipo, mais recentes primeiro · proximos: treinos futuros (data crescente)
// situacao: { baixo, alto, anaer } do Foco de carga (deficit/ok/excesso) ou null
export function analisarAmplo({ atividade: a, fb, treino, perfil, anteriores = [], proximos = [], situacao = null, bemestar = [] }) {
  const tipo = treino?.tipo || fb?.detalhes?.tipo_inferido || 'livre';
  const nome = TIPOS[tipo] || 'Corrida';
  const nota = fb?.nota;
  const secoes = [];
  const add = (icone, titulo, texto) => texto && secoes.push({ icone, titulo, texto });

  // 1) como foi
  const fc = a.fc_media ? `, FC média ${a.fc_media} bpm${a.fc_max ? ` (máx. ${a.fc_max})` : ''}` : '';
  add('📋', 'Como foi',
    `${km(a.distancia_m)} km em ${tempo(a.tempo_mov_s)} (${fmtPace(a.pace_s_km)}/km)${fc}. ${fb?.resumo || ''}${fb?.sugestao ? ` ${fb.sugestao}` : ''}`.trim());

  // 1b) de onde vem a nota
  const partes = fb?.detalhes?.nota_partes;
  if (nota != null && partes?.length) {
    const fmt = (x) => br(x, Number.isInteger(x) ? 0 : 1).replace(/,0$/, '');
    const pts = (x) => (x.max - x.pts < 0.5 ? x.max : x.pts); // diferença de arredondamento não conta como perda
    const perdas = partes.filter((x) => pts(x) < x.max);
    let t = partes.map((x) => `${x.nome} ${fmt(pts(x))} de ${x.max}`).join(' · ') + ` → nota ${nota}.`;
    t += perdas.length ? ' ' + perdas.map((x) => `${x.nome}: perdeu ${fmt(r1d(x.max - x.pts))} ponto${x.max - x.pts >= 1.5 ? 's' : ''}${x.motivo ? ` (${x.motivo})` : ''}.`).join(' ')
      : ' Nenhum ponto perdido: o treino saiu como o plano pedia.';
    add('🧮', 'Como saiu a nota', t);
  }

  // 2) intensidade e foco de carga
  const dist = distribuicao(a);
  if (dist) {
    // treinos de qualidade contam pelo esforço principal, não pela média (o aquecimento puxa para baixo)
    const maior = ['tiros', 'limiar', 'prova'].includes(tipo) ? (dist.anaer >= 8 || tipo === 'tiros' && fb?.detalhes?.alvo?.zona === 'R' ? 'anaer' : 'alto')
      : dist.alto >= 30 ? 'misto' : dist.baixo >= dist.alto ? 'baixo' : 'alto';
    const nomeCat = { baixo: 'aeróbico baixo', alto: 'aeróbico alto', anaer: 'anaeróbico (com parte em aeróbico alto)', misto: 'uma mistura de aeróbico baixo e alto' }[maior];
    let t = `${dist.baixo}% do tempo nas zonas 1–2, ${dist.alto}% nas zonas 3–4 e ${dist.anaer}% na zona 5. No Foco de carga do Garmin, esta corrida tende a contar como ${nomeCat}.`;
    if (situacao?.baixo === 'deficit') t += maior === 'baixo' ? ' Isso ajuda a reduzir o seu déficit de aeróbico baixo.'
      : maior === 'misto' ? ' Ajudou só em parte no déficit de aeróbico baixo: o tempo acima da zona 2 foi para o aeróbico alto.'
      : ' Ela não mexe no déficit de aeróbico baixo; quem repõe essa base são as corridas com a FC até o teto da zona 2.';
    if (situacao?.alto === 'excesso' && (maior === 'alto' || maior === 'misto')) t += ' Como o aeróbico alto já está acima do ideal, o motor vai segurar a intensidade nos próximos treinos.';
    if (situacao?.anaer === 'deficit' && dist.anaer >= 5) t += ' O tempo na zona 5 também soma no anaeróbico, que está abaixo do ideal.';
    add('🎯', 'Intensidade', t);
  }

  // 2b) esforço medido (esforco.js): em observação, ainda não muda o plano
  add('💓', 'Esforço medido', textoEsforco(fb?.detalhes?.esforco, nome.toLowerCase()));

  // 3) comparação com o último do mesmo tipo
  const ant = anteriores.find((x) => x.tipo === tipo && x.id !== a.id);
  if (ant) {
    const quando = dataCurta(ant.data);
    let t = '';
    if (tipo === 'tiros' || tipo === 'limiar') {
      const p1 = fb?.detalhes?.pace_medio_tiros, p0 = ant.fb?.detalhes?.pace_medio_tiros;
      if (p1 && p0) t += `Ritmo médio dos ${tipo === 'limiar' ? 'blocos' : 'tiros'}: ${fmtPace(p1)}/km, contra ${fmtPace(p0)}/km em ${quando} (${sinal(p1 - p0)} s/km). `;
      const q1 = fb?.detalhes?.queda_s_km, q0 = ant.fb?.detalhes?.queda_s_km;
      if (q1 != null && q0 != null) t += q1 <= 5 && q0 > 5 ? 'Desta vez você segurou o ritmo até o fim. ' : q1 > 5 && q0 <= 5 ? 'Desta vez o ritmo caiu no final. ' : '';
    } else if (tipo === 'prova') {
      const v1 = fb?.detalhes?.vdot_estimado, v0 = ant.fb?.detalhes?.vdot_estimado;
      if (v1 && v0) t += `VDOT ${br(v1)}, contra ${br(v0)} no teste de ${quando}. `;
    } else {
      t += `Pace ${fmtPace(a.pace_s_km)}/km com FC ${a.fc_media || '—'}, contra ${fmtPace(ant.pace_s_km)}/km com FC ${ant.fc_media || '—'} em ${quando}. `;
      // 1) mesmo ritmo: a comparação mais direta (metades das duas corridas com pace parecido)
      const m1 = a.extras?.metades, m0 = ant.extras?.metades;
      let par = null;
      if (m1?.length === 2 && m0?.length === 2) {
        for (const [i, x] of m1.entries()) for (const [j, y] of m0.entries()) {
          if (!x.pace || !y.pace || !x.fc || !y.fc) continue;
          const dif = Math.abs(x.pace - y.pace);
          if (dif <= 8 && (!par || dif < par.dif)) par = { dif, x, y, i, j };
        }
      }
      if (par) {
        const dFc = par.x.fc - par.y.fc;
        t += `No mesmo ritmo (${par.i ? '2ª' : '1ª'} metade desta corrida a ${fmtPace(par.x.pace)}/km, ${par.j ? '2ª' : '1ª'} metade de ${quando} a ${fmtPace(par.y.pace)}/km), a FC foi ${par.x.fc} contra ${par.y.fc}: `
          + (Math.abs(dFc) <= 1 ? 'praticamente igual. ' : dFc < 0 ? `${-dFc} bpm a menos. ` : `${dFc} bpm a mais. `);
      }
      // 2) eficiência pela FC de reserva (batimentos acima do repouso), que permite comparar ritmos diferentes
      const r1 = fcRepouso(a.data, bemestar, perfil), r0 = fcRepouso(ant.data, bemestar, perfil);
      const reserva = !!(eficienciaReserva(a, r1) && eficienciaReserva(ant, r0));
      const e1 = reserva ? eficienciaReserva(a, r1) : eficiencia(a), e0 = reserva ? eficienciaReserva(ant, r0) : eficiencia(ant);
      if (e1 && e0) {
        const d = ((e1 - e0) / e0) * 100;
        const base = reserva ? ' (velocidade por batimento acima da FC de repouso)' : '';
        t += Math.abs(d) < 1.5 ? `Eficiência praticamente igual${base}. `
          : d > 0 ? `Eficiência ${br(d)}% melhor${base}: mais velocidade para cada batimento. `
          : `Eficiência ${br(Math.abs(d))}% menor${base}: menos velocidade para cada batimento. `;
        const t1 = a.extras?.temp_media, t0 = ant.extras?.temp_media;
        if (t1 != null && t0 != null && Math.abs(t1 - t0) >= 4) {
          const pior = t1 > t0;
          t += `E nesta corrida fez ${Math.round(t1)} °C, contra ${Math.round(t0)} °C: ${pior ? (d > 1.5 ? 'mesmo com o calor jogando contra, melhorou. ' : d > -1.5 ? 'mesmo com o calor jogando contra, se manteve. ' : 'o calor sozinho sobe a FC, então parte da diferença é dele. ')
            : (d > 1.5 ? 'parte da melhora é do tempo mais fresco. ' : 'mesmo no tempo mais fresco, não melhorou; vale observar. ')}`;
        }
      }
    }
    if (nota != null && ant.fb?.nota != null) t += `Nota ${nota}, contra ${ant.fb.nota}.`;
    add('↔️', `Comparado com o ${nome.toLowerCase()} anterior`, t.trim());
  }

  // 4) tendência aeróbica (leves e longos das últimas 6 semanas)
  const ini = new Date(a.data + 'T12:00:00'); ini.setDate(ini.getDate() - 42);
  const desde = ini.toLocaleDateString('en-CA');
  const efTend = (x) => eficienciaReserva(x, fcRepouso(x.data, bemestar, perfil)) || eficiencia(x);
  const serie = [a, ...anteriores].filter((x) => ['leve', 'longo'].includes(x === a ? tipo : x.tipo) && x.data >= desde && eficiencia(x))
    .sort((p, q) => p.data.localeCompare(q.data));
  if (serie.length >= 4 && ['leve', 'longo'].includes(tipo)) {
    const metade = Math.floor(serie.length / 2);
    const m = (arr) => arr.reduce((s, x) => s + efTend(x), 0) / arr.length;
    const d = ((m(serie.slice(-metade)) - m(serie.slice(0, metade))) / m(serie.slice(0, metade))) * 100;
    add('📈', 'Tendência aeróbica',
      `Nas últimas ${serie.length} corridas leves e longas, a eficiência ${Math.abs(d) < 1.5 ? 'ficou estável' : d > 0 ? `subiu ${br(d)}%` : `caiu ${br(Math.abs(d))}%`}. ${d > 1.5 ? 'Sinal de base aeróbica melhorando.' : d < -1.5 ? 'Pode ser calor, cansaço acumulado ou leves rápidos demais; vale observar.' : 'Com treino consistente, o esperado é subir aos poucos.'}`);
  }

  // 5) condições
  const x = a.extras || {};
  const cond = [];
  if (x.temp_media != null && x.temp_media >= 25) cond.push(`Calor de ${Math.round(x.temp_media)} °C${x.temp_max ? ` (até ${Math.round(x.temp_max)} °C)` : ''}: a FC sobe alguns batimentos só pela temperatura. Hidrate-se bem hoje e, nos treinos com mais de uma hora no calor, leve água.`);
  if (x.elev_ganho != null && x.elev_ganho >= 80) cond.push(`Percurso com ${Math.round(x.elev_ganho)} m de subida${x.gap_pace ? `; no plano, equivaleria a ${fmtPace(x.gap_pace)}/km` : ''}.`);
  if (a.desacoplamento != null && Number(a.desacoplamento) > 10 && ['leve', 'longo'].includes(tipo)) cond.push(fb?.detalhes?.desac_ritmo
    ? `Desacoplamento de ${br(a.desacoplamento)}%: o ritmo caiu e a FC ficou quase igual, sinal de calor, cansaço ou desidratação.`
    : fb?.detalhes?.fc_guiado
    ? `Desacoplamento de ${br(a.desacoplamento)}%: com o teto de FC, ele aparece como ritmo caindo na parte guiada pela FC. É o efeito do calor e da fadiga, não erro de execução.`
    : `Desacoplamento de ${br(a.desacoplamento)}%: na 2ª metade a FC subiu bem mais que o ritmo, sinal de cansaço, calor ou desidratação.`);
  if (cond.length) add('🌡️', 'Condições', cond.join(' '));

  // 6) recuperação
  const forte = ['tiros', 'limiar', 'prova'].includes(tipo) || (dist && dist.z45 >= 15) || (tipo === 'longo' && a.distancia_m >= 10000);
  add('🛌', 'Recuperação', forte
    ? 'Treino exigente. Dê cerca de 48 horas antes do próximo treino forte: o dia seguinte é de descanso ou leve de verdade. Priorize uma boa noite de sono e hidratação.'
    : 'Treino de baixo estresse: em 24 horas você está pronto para o próximo treino do plano.');

  // 7) o que muda no plano
  const prox = proximos.filter((t) => t.data > a.data && ['planejado', 'enviado'].includes(t.status));
  const p1 = prox[0], pTipo = prox.find((t) => t.tipo === tipo);
  if (p1) {
    let t = `Próximo treino: ${dataCurta(p1.data)}, ${p1.titulo}.`;
    if (pTipo && pTipo.ajuste) t += ` Próximo ${nome.toLowerCase()} (${dataCurta(pTipo.data)}): ${pTipo.titulo}, ajustado assim: ${pTipo.ajuste}.`;
    add('🗓️', 'O que muda no plano', t);
  }

  const manchete = fb?.resumo || `${nome} de ${km(a.distancia_m)} km.`;
  return {
    v: 1, tipo, nome, icone: ICONES[tipo] || '🏃', nota: nota ?? null,
    titulo: `${nome} de ${km(a.distancia_m)} km${nota != null ? ` · nota ${nota}` : ''}`,
    manchete, secoes,
  };
}

// texto curto para a notificação
// conferencia: resultado de conferencia.js ({ ok, avisos }); sem ela, o aviso sai como antes
export function textoNotificacao(an, conferencia = null) {
  const corte = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
  const sel = !conferencia ? 'Toque para ver a análise completa.'
    : conferencia.ok ? '✅ Conferida: treino, corrida e nota batem.' : `🔎 Confira: ${corte(conferencia.avisos?.[0] || 'algo não bate.', 110)}`;
  return { titulo: `${an.icone} ${an.titulo}`, corpo: `${corte(an.manchete, 178 - sel.length)} ${sel}` };
}

// aviso da revisão feita pelo Claude depois da corrida (texto gravado por pace_registrar_revisao)
export function textoRevisao(rev) {
  const t = String(rev.texto || '').replace(/[*_`#]+/g, '').replace(/\s+/g, ' ').trim();
  return { titulo: rev.ok ? '🤖 Revisão do Claude: tudo certo' : '🤖 Revisão do Claude: precisa de atenção', corpo: t.length > 400 ? t.slice(0, 399) + '…' : t };
}
