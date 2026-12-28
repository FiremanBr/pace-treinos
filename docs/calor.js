// Ajuste do ritmo pelo calor. Só faz contas: a previsão é buscada pelo servidor (index.ts).
// Mesma cópia usada no servidor (supabase/functions/corrida-api/calor.js).
//
// Base: soma da temperatura com o ponto de orvalho em °F, tabela prática de treinadores (TrainingPeaks): abaixo de 130, sem
// ajuste; 130–150, 2–3%; 150–165, 3–5%. O Pace usa uma curva contínua e para em 4%. Os estudos (Ely 2007, El Helou 2012)
// mostram que o calor deixa mais lento, e mais ainda quem corre mais devagar, mas foram feitos em maratonas: a parcela dos
// tiros (70% no ritmo de VO₂máx, 50% nos tiros curtos, que têm pausa longa) é estimativa do Pace.
// Só o limite lento da faixa se abre na nota: quem segurou o ritmo original no calor também está certo.

const r1 = (x) => Math.round(x * 10) / 10;
export const PARCELA = { E: 1, T: 1, P: 1, I: 0.7, R: 0.5 };
export const TETO = 4;
const CURVA = [[125, 0], [140, 2.5], [157.5, 4]];

// ponto de orvalho (°C) pela fórmula de Magnus
export function orvalho(temp, ur) {
  const g = Math.log(Math.max(1, Math.min(100, ur)) / 100) + (17.62 * temp) / (243.12 + temp);
  return r1((243.12 * g) / (17.62 - g));
}
const soma = (temp, ur) => temp * 1.8 + 32 + orvalho(temp, ur) * 1.8 + 32;

// % a mais no ritmo contínuo (leve e limiar); menos de 1% não vale mexer
export function pctCalor(temp, ur) {
  if (temp == null || ur == null) return 0;
  const s = soma(temp, ur);
  let p = TETO;
  if (s <= CURVA[0][0]) p = 0;
  else for (let i = 1; i < CURVA.length; i++) if (s <= CURVA[i][0]) { const [x0, y0] = CURVA[i - 1], [x1, y1] = CURVA[i]; p = y0 + ((s - x0) / (x1 - x0)) * (y1 - y0); break; }
  p = Math.round(p * 2) / 2;
  return p < 1 ? 0 : p;
}
// calor em que o melhor é trocar de horário ou fazer só o leve
export const calorForte = (temp, ur) => temp != null && ur != null && (soma(temp, ur) >= 165 || temp >= 34);

const mais = (ritmo, zona, pct) => Math.round(ritmo * (1 + ((PARCELA[zona] || 0) * pct) / 100));
const cada = (estrutura, f) => (estrutura || []).map((s) => ({ ...s, passos: (s.passos || []).map((p) => (PARCELA[p.zona] && p.min && p.max ? f(p) : p)) }));

// treino que vai para o relógio e para a tela: a faixa inteira anda. Etapas pela FC e recuperação não mudam.
export const aplicarCalor = (estrutura, pct) => (!pct ? estrutura || [] : cada(estrutura, (p) => ({ ...p, min: mais(p.min, p.zona, pct), max: mais(p.max, p.zona, pct) })));
// treino que vale na nota: do limite rápido original ao limite lento com calor
export const folgaCalor = (estrutura, pct) => (!pct ? estrutura || [] : cada(estrutura, (p) => ({ ...p, max: mais(p.max, p.zona, pct), max_base: p.max })));

// s/km a mais no limite lento da etapa principal do treino (a mais forte)
export function segundosCalor(estrutura, pct) {
  const ps = (estrutura || []).flatMap((s) => s.passos || []).filter((p) => PARCELA[p.zona] && p.min && p.max);
  const p = ps.find((x) => ['R', 'I', 'T', 'P'].includes(x.zona)) || ps[0];
  return p && pct ? mais(p.max, p.zona, pct) - p.max : 0;
}

// na nota vale o maior: o ajuste mandado ao relógio ou o calor que fez de fato na hora da corrida
export function calorDaNota(treino, atividade) {
  const c = atividade?.extras?.clima, enviado = Number(treino?.calor?.pct) || 0, real = c ? pctCalor(c.temp, c.ur) : 0;
  const pct = treino && treino.tipo !== 'prova' ? Math.max(enviado, real) : 0;
  return pct ? { pct, temp: c?.temp ?? treino.calor?.temp ?? null, ur: c?.ur ?? treino.calor?.ur ?? null, fonte: c ? 'hora da corrida' : 'previsão', seg: segundosCalor(treino.estrutura, pct) } : null;
}

// hora em que o corredor costuma fazer este tipo de treino (mediana das 3 últimas; senão, das 5 últimas corridas)
// atividades: com .inicio (ISO) e .tipo
export function horaDeCostume(tipo, atividades, fuso = 'America/Sao_Paulo') {
  const hora = (a) => { const [h, m] = new Date(a.inicio).toLocaleTimeString('en-GB', { timeZone: fuso, hour: '2-digit', minute: '2-digit' }).split(':').map(Number); return h + m / 60; };
  const ord = (atividades || []).filter((a) => a.inicio).sort((p, q) => String(q.inicio).localeCompare(String(p.inicio)));
  const doTipo = ord.filter((a) => a.tipo === tipo).slice(0, 3);
  const hs = (doTipo.length ? doTipo : ord.slice(0, 5)).map(hora).sort((a, b) => a - b);
  return hs.length ? Math.floor(hs[Math.floor((hs.length - 1) / 2)]) : null;
}

// clima: [{ hora: 0–23, temp, ur }] do dia do treino · horaAgora: só quando o treino é hoje
export function planoDoCalor({ estrutura, hora, clima, horaAgora = null }) {
  if (hora == null || !clima?.length) return null;
  const h = horaAgora != null && horaAgora > hora ? horaAgora : hora; // passou da hora: vale a de agora
  const c = clima.find((x) => x.hora === h);
  if (!c) return null;
  const pct = pctCalor(c.temp, c.ur), forte = calorForte(c.temp, c.ur);
  let melhor = null;
  if (pct >= 2 || forte) {
    const m = clima.filter((x) => x.hora >= 6 && x.hora <= 21 && (horaAgora == null || x.hora > horaAgora)).sort((a, b) => soma(a.temp, a.ur) - soma(b.temp, b.ur) || Math.abs(a.hora - h) - Math.abs(b.hora - h))[0];
    if (m && m.temp <= c.temp - 3) melhor = { hora: m.hora, temp: Math.round(m.temp) };
  }
  return { hora: h, temp: Math.round(c.temp), ur: Math.round(c.ur), pct, seg: segundosCalor(estrutura, pct), forte, melhor };
}
// só reenvia ao relógio quando o ajuste muda de verdade (1 ponto ou mais)
export const mudouCalor = (a, b) => Math.abs((Number(a?.pct) || 0) - (Number(b?.pct) || 0)) >= 1;

// resposta do MET Norway (locationforecast compact) → linhas por hora
export function lerPrevisao(json, limite = 60) {
  return (json?.properties?.timeseries || []).slice(0, limite).map((x) => ({ hora: x.time, temp: x.data?.instant?.details?.air_temperature, ur: x.data?.instant?.details?.relative_humidity }))
    .filter((x) => x.hora && Number.isFinite(x.temp) && Number.isFinite(x.ur));
}

// Explicação do clima para a tela: o que pesa mais (temperatura ou umidade), por quê e o que esperar.
// ritmo: limite lento do ritmo leve do corredor (s/km), para dizer quanto o calor custa num treino guiado pela FC.
export function explicarClima({ temp, ur, ritmo = null, porFc = false }) {
  const pct = pctCalor(temp, ur), forte = calorForte(temp, ur), po = orvalho(temp, ur), seco = pctCalor(temp, 40);
  const daUmidade = pct - seco; // quanto do ajuste some se o ar estivesse seco (40%)
  const abafado = pct > 0 && daUmidade >= pct / 2;
  const nivel = forte ? 'forte' : pct >= 2.5 ? 'pesado' : pct > 0 ? 'atencao' : temp <= 5 ? 'frio' : 'bom';
  const titulo = { forte: 'Calor forte: risco de verdade', pesado: abafado ? 'Abafado: a umidade vai pesar' : 'Quente: vai pesar', atencao: abafado ? 'Um pouco abafado' : 'Um pouco quente', frio: 'Frio: capriche no aquecimento', bom: 'Clima bom para correr' }[nivel];
  const n = (x) => String(x).replace('.', ',');
  const itens = [
    ['Umidade', `Mais alta é pior no calor. O corpo se resfria quando o suor evapora; com o ar úmido, ele escorre sem evaporar, e o coração bate mais rápido no mesmo ritmo. ${po >= 21 ? `Com ${ur}% a ${temp} °C, evapora muito pouco.` : po >= 16 ? `Com ${ur}% a ${temp} °C, evapora mais devagar.` : ur < 30 ? `Com ${ur}%, o suor seca tão rápido que você nem percebe quanto perde: beba água.` : `Com ${ur}% a ${temp} °C, evapora bem.`}`],
    ['Temperatura', `${temp >= 28 ? 'Alta: o corpo manda mais sangue para a pele, para se resfriar, e sobra menos para as pernas.' : temp >= 20 ? 'Moderada: sozinha, pesa pouco. O que decide é a umidade junto com ela.' : temp > 5 ? 'Boa para correr: o corpo perde calor com facilidade.' : 'Baixa: o músculo demora a aquecer.'}`],
    ['Juntas', pct ? `Ponto de orvalho de ${n(Math.round(po))} °C (${po >= 21 ? 'muito abafado' : po >= 18 ? 'abafado' : po >= 13 ? 'começa a pesar' : 'ar leve'}). A ${temp} °C, o ajuste é de ${n(pct)}% no ritmo contínuo; ${seco >= pct ? 'mesmo com o ar seco (40%) seria igual: aqui quem manda é a temperatura' : `com o ar seco (40%), seria ${seco ? `de ${n(seco)}%` : 'zero'}`}.` : `Ponto de orvalho de ${n(Math.round(po))} °C. Hoje as duas somadas não pedem ajuste.`],
  ];
  if (pct && ritmo) { const s = Math.round((ritmo * pct) / 100); itens.push(['No seu treino', porFc ? `Na mesma FC, espere correr até uns ${s} s/km mais devagar. É normal: não force para compensar.` : 'O alvo do relógio já vem mais lento. Quem segura o ritmo de sempre faz mais esforço do que o treino pede.']); }
  itens.push(['O que fazer', nivel === 'forte' ? 'Se puder, troque o horário ou faça só o leve. Beba água antes e durante. Tontura, enjoo, arrepio ou confusão: pare, vá para a sombra e peça ajuda.' : pct ? 'Beba água antes de sair, use roupa clara e leve e comece mais devagar que o normal.' : temp <= 5 ? 'Aqueça por mais tempo e comece com uma camada que dê para tirar.' : 'Nada especial. Beba água normalmente.']);
  return { nivel, titulo, icone: { forte: '🥵', pesado: abafado ? '💧' : '🌡️', atencao: abafado ? '💧' : '🌡️', frio: '🥶', bom: '✅' }[nivel], itens };
}
