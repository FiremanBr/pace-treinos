// Esforço medido: quanto a corrida custou ao corpo, comparado com o normal do próprio corredor no mesmo tipo de treino.
// Não usa a nota que a pessoa marca no relógio. 5 = o seu normal; mais que isso, custou mais.
// Mesma cópia usada no servidor (supabase/functions/corrida-api/esforco.js).
// Base: a relação entre FC e velocidade serve para dosar o treino de corredores amadores (Nuuttila 2022, MSSE), e a quebra
// dessa relação ao longo da corrida mede desgaste (Smyth 2022, Sports Med). FC não compara bem treinos de tipos diferentes
// (Sports Med Open 2025), por isso a conta é sempre contra o mesmo tipo. Os pesos são do Pace e estão EM OBSERVAÇÃO: o
// resultado aparece na tela e não muda o plano.
export const ESF_VERSAO = 1;
export const OBSERVACAO = true;
const FORTES = ['tiros', 'limiar'];
const media = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const mediana = (xs) => { const v = xs.slice().sort((a, b) => a - b), n = v.length; return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2; };
const lim = (x, a, b) => Math.max(a, Math.min(b, x));
const r1 = (x) => Math.round(x * 10) / 10;
const br = (x, d = 0) => Math.abs(x).toFixed(d).replace('.', ',');

// custo: batimentos acima do repouso por velocidade (tiros e blocos; ou 2º ao 6º km do leve e do longo)
// quebra: queda de ritmo da 1ª para a 2ª metade dos tiros (s/km), ou o desacoplamento do leve e do longo (%)
// alto: % do tempo acima da intensidade do treino (zona 4+ nos fortes, zona 3+ nos leves e longos)
export function sinais(a, tipo, detalhes, fcRepouso) {
  const forte = FORTES.includes(tipo), custoDe = (fc, pace) => ((fc - fcRepouso) * pace) / 60;
  let cs = [];
  if (forte) cs = (detalhes?.reps || []).filter((r) => r.fc && r.pace).map((r) => custoDe(r.fc, r.pace));
  else { let p = 0; for (const v of a.intervalos || []) { const ini = p; p += Number(v.dist_m) || 0; if (ini >= 900 && ini <= 5500 && v.dist_m >= 700 && v.fc_media && v.pace_s_km) cs.push(custoDe(v.fc_media, Number(v.pace_s_km))); } }
  const z = a.extras?.zonas, q = forte ? detalhes?.queda_s_km : a.desacoplamento;
  return {
    custo: fcRepouso && cs.length >= 2 ? media(cs) : null,
    quebra: q == null ? null : Number(q),
    alto: z?.length ? z.filter((x) => x.zona >= (forte ? 4 : 3)).reduce((s, x) => s + (x.pct || 0), 0) : null,
    temp: a.extras?.temp_media != null ? Number(a.extras.temp_media) : null,
  };
}

// anteriores: corridas mais antigas, da mais nova para a mais velha, com .tipo, .treino_id e .fb.detalhes
export function medirEsforco({ atividade: a, tipo, detalhes, anteriores = [], perfil }) {
  if (!['leve', 'longo', ...FORTES].includes(tipo)) return null;
  const rep = Number(perfil?.fc_repouso) || null, s = sinais(a, tipo, detalhes, rep);
  if (s.custo == null) return null;
  const d0 = new Date(a.data + 'T12:00:00Z'); d0.setUTCDate(d0.getUTCDate() - 90);
  const desde = d0.toISOString().slice(0, 10);
  const mesmas = anteriores.filter((x) => x.tipo === tipo && x.data >= desde && x.data <= a.data);
  // treinos do plano são comparáveis entre si; corridas soltas entram só enquanto faltam 3, e o resultado fica provisório
  const doPlano = mesmas.filter((x) => x.treino_id);
  const provisorio = doPlano.length < 3, refs = (provisorio ? mesmas : doPlano).slice(0, 6).map((x) => sinais(x, tipo, x.fb?.detalhes, rep)).filter((x) => x.custo != null);
  if (refs.length < 3) return { v: ESF_VERSAO, nota: null, faltam: 3 - refs.length };
  const ref = (k) => { const v = refs.map((x) => x[k]).filter((x) => x != null); return v.length >= 3 ? mediana(v) : null; };
  const forte = FORTES.includes(tipo), out = [];
  const add = (nome, pts, texto) => out.push({ nome, pts: r1(pts), texto });
  const dc = (s.custo / ref('custo') - 1) * 100;
  add('FC para o ritmo', lim(dc / 5, -1.5, 2), Math.abs(dc) < 2 ? 'FC normal para o ritmo' : `o mesmo ritmo custou ${br(dc)}% ${dc > 0 ? 'mais' : 'menos'} batimentos`);
  const q0 = ref('quebra');
  if (s.quebra != null && q0 != null) {
    const dq = s.quebra - q0, conta = dq <= 0 || s.quebra > 5; // quebra pequena não pesa, mesmo acima do normal
    const p = conta ? lim(dq / (forte ? 7 : 8), -0.5, 1.5) : 0;
    add('Quebra', p, forte ? (s.quebra > 5 ? `ritmo caiu ${br(s.quebra)} s/km no fim` : 'ritmo firme até o fim') : s.quebra > 5 ? `rendimento caiu ${br(s.quebra)}% na 2ª metade${dq < 4 ? ', como de costume' : ''}` : 'rendimento firme até o fim');
  }
  const a0 = ref('alto');
  if (s.alto != null && a0 != null) { const da = s.alto - a0; add('Tempo em intensidade alta', lim(da / 15, -1, 1.5), Math.abs(da) < 5 ? 'tempo em zona alta normal' : `${br(da)} pontos a ${da > 0 ? 'mais' : 'menos'} de tempo em zona alta`); }
  const nota = r1(lim(5 + out.reduce((t, x) => t + x.pts, 0), 0, 10));
  const nivel = nota >= 8.5 ? 'muito_acima' : nota >= 7 ? 'acima' : nota <= 3.5 ? 'abaixo' : 'normal';
  // mesma cinta ou relógio nos dois lados: o erro do sensor de temperatura se cancela na diferença
  const t0 = ref('temp'), dt = s.temp != null && t0 != null ? s.temp - t0 : null;
  return { v: ESF_VERSAO, nota, nivel, sinais: out, refs: refs.length, provisorio, ...(dt >= 3 ? { calor: Math.round(dt) } : {}) };
}

export const NIVEIS = { muito_acima: 'bem acima do seu normal', acima: 'acima do seu normal', normal: 'dentro do seu normal', abaixo: 'mais leve que o seu normal' };
export function textoEsforco(e, nomeTipo = 'este tipo de treino') {
  if (!e) return null;
  if (e.nota == null) return `Ainda conhecendo você: ${e.faltam === 1 ? 'falta 1 corrida' : `faltam ${e.faltam} corridas`} deste tipo para comparar.`;
  const pesou = e.sinais.filter((x) => (e.nota >= 5 ? x.pts >= 0.4 : x.pts <= -0.4)).map((x) => x.texto);
  return `${String(e.nota).replace('.', ',')} de 10, ${NIVEIS[e.nivel]} em ${nomeTipo} (5 é o normal)${pesou.length ? `: ${pesou.join('; ')}` : ''}.${e.calor && e.nota > 5 ? ` Estava ${e.calor} °C mais quente que nas corridas comparadas, e parte disso é calor.` : ''}`
    + (e.provisorio ? ' Provisório: a comparação ainda usa corridas de antes do plano.' : '');
}
