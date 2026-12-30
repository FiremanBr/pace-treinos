// Texto colado ou lido de um print (tabela do rótulo, Google, FatSecret...) -> valores de UMA porção. Só contas: a leitura da imagem fica em leitor.js.
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const r1 = (x) => Math.round(x * 10) / 10;
const num = (s) => Number(/^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s.replace(',', '.'));
const N = '\\d{1,3}(?:\\.\\d{3})+(?![\\d,])|\\d+(?:[.,]\\d+)?';
const numeros = (t) => [...t.matchAll(new RegExp(`(${N})\\s*(kcal|calorias?|cal\\b|kj|mg|mcg|ml\\b|g\\b|%)?`, 'g'))].map((m) => ({ s: m[1], v: num(m[1]), u: m[2] || '' }));
const ROTULOS = {
  gord: /gorduras?\s*tota\w*|lipidi\w*|\bgorduras?\b(?!\s*(?:sat|tran|mono|poli|insat|nao))|\bgord\b/,
  c: /carb[oa]i?dratos?(?:\s*tota\w*)?|\bcarb(?:o?s)?\b/,
  p: /prote[il1]nas?|\bprot\b/,
};
const OUTRO = /prote[il1]na|carb[oa]i?drat|\bcarb(?:o?s)?\b|gordura|\bgord\b|\bprot\b|\bcals\b|lipidi|acucar|fibra|sodio|colesterol|calori|energ|kcal/;
const ateOutro = (t) => { const i = t.search(OUTRO); return i < 0 ? t : t.slice(0, i); };

function acharPorcao(ls, t) {
  for (const m of t.matchAll(/porc(?:ao|oes)/g)) {
    const j = ateOutro(t.slice(m.index + m[0].length, m.index + 80)), x = numeros(j).find((n) => (n.u === 'g' || n.u === 'ml') && n.v > 0);
    if (x) return x.v;
    const nove = /^[^\d]{0,12}(\d{1,3})\s?9(?![\d.,])/.exec(j); if (nove) return Number(nove[1]); // o "g" costuma ser lido como 9: "30 9", "309"
  }
  for (const l of ls) { const h = numeros(l).filter((n) => n.u === 'g' || n.u === 'ml'); if (!OUTRO.test(l) && h.length >= 2 && h.some((n) => n.v === 100)) return (h.find((n) => n.v !== 100) || h[0]).v; }
  const m = new RegExp(`\\(\\s*(?:cerca de |aprox\\w*\\.? )?(${N})\\s*(?:g|ml)\\s*\\)`).exec(t) || new RegExp(`(?:por|em|a cada|unidade de|barra de|lata de|pacote de|bombom de)\\s+(${N})\\s*(?:g|ml)\\b(?!\\s*de)`).exec(t);
  if (m) return num(m[1]);
  return ls.some((l) => !OUTRO.test(l) && /^\W*100\s*(g|ml)\b/.test(l)) ? 100 : null;
}

// tabela com duas colunas (100 g e porção): escolhe a da porção pela proporção entre elas; sem isso, pelo cabeçalho
function escolher(ns, porcao, col) {
  if (ns.length < 2 || !porcao) return ns[0];
  const f = porcao / 100, perto = (a, b) => Math.abs(a - b) <= Math.max(0.6, b * 0.08);
  if (porcao !== 100) { 
    if (perto(ns[0].v * f, ns[1].v) && ns[0].v) return ns[1]; if (perto(ns[1].v * f, ns[0].v) && ns[1].v) return ns[0];
    // vírgula perdida na leitura: "2,1" vira "21", e a proporção com a outra coluna mostra
    for (const [a, b] of [[0, 1], [1, 0]]) if (/^\d{2,}$/.test(ns[b].s) && ns[a].v && Math.abs(ns[a].v * f - ns[b].v / 10) <= Math.max(0.15, ns[b].v * 0.008)) return { ...ns[b], v: ns[b].v / 10, s: String(ns[b].v / 10), certo: true };
  }
  return ns[Math.min(col, ns.length - 1)];
}

// imagem = veio de print: só aí vale desconfiar de vírgula perdida e de "g" lido como 0 ou 9 (texto copiado é exato)
export function lerRotulo(texto, imagem = false) {
  const ls = norm(texto).replace(/\b2[.,]?000\s*kcal|8[.,]?400\s*kj/g, ' ').split('\n').map((l) => l.replace(/\bo(?=(?:[.,]\d+)?\s*g\b)/g, '0').replace(/(\d)\s+([.,])\s*(?=\d)/g, '$1$2').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const t = ls.join(' '), porcao = acharPorcao(ls, t);
  const cab = ls.map((l) => (OUTRO.test(l) ? [] : numeros(l).filter((n) => n.u === 'g' || n.u === 'ml'))).find((h) => h.length >= 2 && h.some((n) => n.v === 100));
  const col = cab ? Math.max(0, cab.findIndex((n) => n.v === porcao)) : 0;

  // calorias: nunca kJ; "calorias de gordura" não é o total
  const ehKcal = (n) => /^(kcal|cal)/.test(n.u);
  let kcal = null, kj = null;
  for (let i = 0; i < ls.length && kcal == null; i++) {
    const m = /valor\s+energ\w*|energia|calorias?|\bcals\b/.exec(ls[i]); if (!m || /calorias? (?:de|da) gordura/.test(ls[i])) continue;
    let ns = numeros(ls[i]).filter(ehKcal);
    if (!ns.length) {
      const pos = ls[i].slice(m.index + m[0].length), soKj = /^\W*\(?\s*kj/.test(pos), depois = pos.replace(/\(\s*(kcal|kj)[^)]*\)/g, ' '), todos = numeros(/\d/.test(depois) ? depois : /^\W*\d[\d.,]*\s*(kcal|kj|cal\w*)?\W*$/.test(ls[i + 1] || '') ? ls[i + 1] : '');
      const j = todos.find((n) => n.u === 'kj') || (soKj ? todos[0] : null); if (j) kj ??= j.v;
      ns = soKj ? [] : todos.filter((n) => !n.u || ehKcal(n)); if (j && !ns.some(ehKcal)) ns = [];
    }
    if (ns.length) kcal = escolher(ns, porcao, col).v;
  }
  if (kcal == null) { const n = numeros(t).find(ehKcal); if (n) kcal = n.v; }
  if (kcal == null && kj) kcal = kj / 4.184;

  const achados = {};
  for (const [k, re] of Object.entries(ROTULOS)) {
    for (let i = 0; i < ls.length && !achados[k]; i++) {
      const m = re.exec(ls[i]); if (!m) continue;
      const antes = new RegExp(`(${N})\\s*g\\s+de\\s+$`).exec(ls[i].slice(0, m.index)); if (antes) { achados[k] = { s: antes[1], v: num(antes[1]), u: 'g' }; break; }
      const cru = ls[i].slice(m.index + m[0].length), emG = /^\W*\(\s*[g9]\s*\)/.test(cru);
      let ns = numeros(ateOutro(cru.replace(/\(\s*[g9]\s*\)/, ' ')));
      if (!ns.length && /^\W*\d[\d.,]*\s*g?\W*$/.test(ls[i + 1] || '')) ns = numeros(ls[i + 1]);
      ns = ns.filter((n) => n.u === 'g' || !n.u);
      if (ns.length) achados[k] = { ...escolher(ns, porcao, col), emG };
    }
  }
  // "12g" lido como "129" e "1,2" lido como "12": só troca quando a conta das calorias (4/4/9) não fecha com o lido e fecha com a correção
  const ks = Object.keys(achados), ops = ks.map((k) => { const a = achados[k]; const o = [a.v]; if (a.certo) return o;
    if (!a.u && !a.emG && /^\d+(?:[.,]\d+)?9$/.test(a.s)) o.push(num(a.s.slice(0, -1).replace(/[.,]$/, '')));
    if (imagem && /^\d{2,3}$/.test(a.s)) o.push(a.v / 10);
    return o; });
  const erro = (vs) => { const s = ks.reduce((q, k, i) => q + vs[i] * (k === 'gord' ? 9 : 4), 0); return Math.abs(s - kcal) / Math.max(kcal, 20); };
  const lido = ops.map((o) => o[0]); let melhor = lido;
  if (kcal && ks.length === 3 && erro(lido) > 0.2) for (const combo of ops.reduce((l, o) => l.flatMap((c) => o.map((v) => [...c, v])), [[]])) if (erro(combo) < erro(melhor) && (erro(combo) < 0.12)) melhor = combo;
  // valor impossível (mais calorias que o total, ou mais gramas que a porção): "10 g" lido como "100". Corrige se só há uma saída; senão deixa em branco
  const corrigidos = [];
  if (imagem) melhor = melhor.map((v, i) => {
    const k = ks[i], cabe = (x) => (kcal == null || x * (k === 'gord' ? 9 : 4) <= kcal * 1.2 + 4) && (!porcao || x <= porcao);
    if (v !== lido[i]) corrigidos.push(k); if (cabe(v)) return v;
    const l = [...new Set([v / 10, ...(/^\d+[09]$/.test(achados[k].s) ? [Math.floor(v / 10)] : [])])].filter(cabe);
    if (!corrigidos.includes(k)) corrigidos.push(k); return l.length === 1 ? l[0] : null;
  });
  const out = { porcao: porcao && porcao <= 2000 ? porcao : null, kcal: kcal != null && kcal <= 5000 ? Math.round(kcal) : null, p: null, c: null, gord: null };
  ks.forEach((k, i) => { out[k] = melhor[i] == null ? null : r1(melhor[i]); });
  out.corrigidos = corrigidos.filter((k) => out[k] != null);
  out.duvida = !!kcal && ks.length === 3 && erro(melhor) > 0.3;
  return out;
}
export const lidos = (x) => ['porcao', 'kcal', 'p', 'c', 'gord'].filter((k) => x[k] != null).length;
// a segunda leitura só preenche o que faltou na primeira, e só se a porção for a mesma
export function juntarLeituras(a, b) {
  if (a.kcal == null) return lidos(b) > lidos(a) || b.kcal != null ? b : a;
  if (a.porcao && b.porcao && a.porcao !== b.porcao) return a;
  return { ...Object.fromEntries(['porcao', 'kcal', 'p', 'c', 'gord'].map((k) => [k, a[k] ?? b[k]])), duvida: a.duvida, corrigidos: [...new Set([...(a.corrigidos || []), ...(b.corrigidos || []).filter((k) => a[k] == null)])] };
}
