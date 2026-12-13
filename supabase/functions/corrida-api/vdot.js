// Motor VDOT (Daniels & Gilbert, 1979; Daniels' Running Formula, 4ª ed.)
// Usado no site e na função do servidor (mesma cópia em supabase/functions/corrida-api).

const vo2Custo = (v) => -4.60 + 0.182258 * v + 0.000104 * v * v; // v em m/min
const fracaoSustentavel = (tMin) =>
  0.8 + 0.1894393 * Math.exp(-0.012778 * tMin) + 0.2989558 * Math.exp(-0.1932605 * tMin);

export function calcularVdot(distM, tempoS) {
  if (!distM || !tempoS) return null;
  const t = tempoS / 60;
  return vo2Custo(distM / t) / fracaoSustentavel(t);
}

function velocidadeParaVo2(vo2) {
  const a = 0.000104, b = 0.182258, c = -(4.60 + vo2);
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a); // m/min
}

// pace (s/km) para uma fração do VDOT
export const paceFracao = (vdot, f) => 60000 / velocidadeParaVo2(vdot * f);

// Faixas de treino. min = limite mais rápido, max = limite mais lento (s/km)
export function zonasDePace(vdot) {
  const p = (f) => Math.round(paceFracao(vdot, f));
  return {
    E: { nome: 'Leve (E)', min: p(0.70), max: p(0.62) },
    T: { nome: 'Limiar (T)', min: p(0.885) - 3, max: p(0.875) + 3 },
    I: { nome: 'Intervalado (I)', min: p(0.98) - 2, max: p(0.97) + 2 },
    R: { nome: 'Repetição (R)', min: p(1.06) - 2, max: p(1.04) + 2 },
  };
}

// Tempo previsto para uma distância com o VDOT dado
export function preverTempo(vdot, distM) {
  let lo = 60, hi = 30000;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (calcularVdot(distM, m) > vdot) lo = m; else hi = m;
  }
  return Math.round(lo);
}

// VDOT implícito por um pace sustentado numa fração conhecida (ex.: limiar = 0,88)
export function vdotPorPace(paceSkm, fracao) {
  const v = 60000 / paceSkm;
  return vo2Custo(v) / fracao;
}

export function fmtPace(s) {
  if (s == null || !isFinite(s)) return '—';
  s = Math.round(s);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function fmtTempo(s) {
  if (s == null) return '—';
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`;
}

export function lerTempo(txt) {
  // "23:19" ou "1:02:30" -> segundos
  const partes = String(txt).trim().split(':').map(Number);
  if (partes.some(isNaN)) return null;
  return partes.reduce((acc, n) => acc * 60 + n, 0);
}
