// Leitor de prints do Garmin Connect (roda no próprio aparelho, sem enviar a imagem a terceiros).
// Telas: Foco de carga · Status de treinamento · Tempo em zonas FC · Limiar de lactato.
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const OPCOES = {
  workerPath: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
  corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
  langPath: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int',
};

let workerPromessa = null;
function carregarScript(src) {
  return new Promise((ok, erro) => {
    if (window.Tesseract) return ok();
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => erro(new Error('Não consegui carregar o leitor de imagens. Verifique a internet.'));
    document.head.appendChild(s);
  });
}
async function worker() {
  if (!workerPromessa) {
    workerPromessa = (async () => {
      await carregarScript(TESS);
      return window.Tesseract.createWorker('por', 1, OPCOES);
    })();
  }
  return workerPromessa;
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

async function arquivoParaCanvas(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('Imagem inválida.')); i.src = url; });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    return { c, ctx, W: c.width, H: c.height };
  } finally { URL.revokeObjectURL(url); }
}

function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return { s: mx ? (mx - mn) / mx : 0, v: mx / 255 };
}

// Mede a barra colorida e o retângulo tracejado ("Intervalo ideal") numa faixa horizontal
function medirLinha(ctx, W, y0, y1, xIni) {
  const top = Math.max(0, y0 - 15), alt = y1 - y0 + 30;
  const { data } = ctx.getImageData(0, top, W, alt);
  // cor de fundo: mediana do brilho na margem esquerda da faixa
  const fundo = [];
  for (let y = 0; y < alt; y += 3) for (let x = 2; x < 20; x += 3) { const i = (y * W + x) * 4; fundo.push(hsv(data[i], data[i + 1], data[i + 2]).v); }
  fundo.sort((a, b) => a - b);
  const vf = fundo[Math.floor(fundo.length / 2)] ?? 0;
  const cor = new Set(), tracejado = new Set();
  for (let y = 0; y < alt; y++) for (let x = xIni; x < W; x++) {
    const i = (y * W + x) * 4;
    const { s, v } = hsv(data[i], data[i + 1], data[i + 2]);
    if (s > 0.35 && v > 0.35) cor.add(x);
    else if (s < 0.25 && Math.abs(v - vf) > 0.25) tracejado.add(x);
  }
  const trechos = (set) => {
    const xs = [...set].sort((a, b) => a - b), out = [];
    for (const x of xs) { if (out.length && x - out[out.length - 1][1] <= 12) out[out.length - 1][1] = x; else out.push([x, x]); }
    return out.filter(([a, b]) => b - a >= 6);
  };
  const tc = trechos(cor), tt = trechos(tracejado);
  return { barra: tc[0] || null, ideal: tt.length ? [tt[0][0], tt[tt.length - 1][1]] : null };
}

function numeroApos(texto, rotulo) {
  const t = norm(texto);
  const i = t.indexOf(rotulo);
  const m = (i >= 0 ? t.slice(i + rotulo.length) : t).match(/(\d{1,5})/);
  return m ? Number(m[1]) : null;
}

function lerFoco(dados, ctx, W) {
  const rot = { anaerobico: 'anaerobico', aerobico_alto: 'aerobico alto', aerobico_baixo: 'aerobico baixo' };
  const res = {};
  const linhas = dados.lines;
  for (const [campo, r] of Object.entries(rot)) {
    const l = linhas.find((x) => norm(x.text).trim().startsWith(r));
    if (!l) continue;
    res[campo] = numeroApos(l.text, r);
    // onde termina o número na linha
    const palavraNum = (l.words || []).find((w) => /^\d{1,5}$/.test(w.text.trim()));
    const xIni = palavraNum ? palavraNum.bbox.x1 + 15 : Math.round(W * 0.47);
    res['_' + campo] = medirLinha(ctx, W, l.bbox.y0, l.bbox.y1, xIni);
  }
  // escala comum: (fim da barra − início) / valor
  const medidas = Object.keys(rot).map((k) => ({ v: res[k], m: res['_' + k] })).filter((x) => x.v > 0 && x.m?.barra);
  if (medidas.length) {
    const x0 = Math.min(...medidas.map((x) => x.m.barra[0]));
    const escalas = medidas.map((x) => (x.m.barra[1] - x0) / x.v).sort((a, b) => a - b);
    const esc = escalas[Math.floor(escalas.length / 2)];
    for (const k of Object.keys(rot)) {
      const id = res['_' + k]?.ideal;
      if (id && esc > 0) {
        const pre = { anaerobico: 'an', aerobico_alto: 'aa', aerobico_baixo: 'ab' }[k];
        res[pre + '_min'] = Math.max(0, Math.round((id[0] - x0) / esc));
        res[pre + '_max'] = Math.round((id[1] - x0) / esc);
      }
    }
  }
  for (const k of Object.keys(rot)) delete res['_' + k];
  const st = linhas.find((x) => /deficit|equilibrad|abaixo das metas|acima das metas|foco (aerobico|anaerobico)|sem foco/.test(norm(x.text)));
  if (st) res.status_texto = st.text.trim();
  const per = linhas.find((x) => /(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+\d/.test(norm(x.text)));
  if (per) res.periodo = per.text.trim();
  return res;
}

const STATUS_GARMIN = ['produtivo', 'mantendo', 'recuperacao', 'improdutivo', 'destreinando', 'pico', 'sobrecarga', 'esforco excessivo', 'sem status', 'tensionado'];
function lerStatus(dados) {
  const res = {};
  const L = dados.lines.map((l) => l.text.trim());
  const st = L.find((t) => STATUS_GARMIN.includes(norm(t).replace(/[^a-z ]/g, '').trim()));
  if (st) res.status = st;
  const iv = L.findIndex((t) => /^vo.{0,3}max/.test(norm(t).replace(/\s/g, '')));
  if (iv >= 0) {
    const m = (L[iv + 1] || '').match(/(\d{2})\s*[-–—]\s*([\p{L}]+)/u);
    if (m) { res.vo2max = Number(m[1]); res.vo2_class = m[2]; }
  }
  const ic = L.findIndex((t) => norm(t).includes('carga de treinamento de 7'));
  if (ic >= 0) {
    const m = (L[ic + 1] || '').match(/(\d{1,5})\s*[-–—]?\s*([\p{L}]+)?/u);
    if (m) { res.carga7d = Number(m[1]); if (m[2]) res.carga7d_class = m[2]; }
  }
  const ia = L.findIndex((t) => norm(t).includes('aclimatacao de calor'));
  if (ia >= 0) { const m = (L[ia + 1] || '').match(/(\d{1,3})\s*%/); if (m) res.aclimatacao = Number(m[1]); }
  return res;
}

// Limiar de lactato: FC (bpm) e ritmo (min/km)
// Os números grandes e coloridos do Garmin Connect (ex.: "168" em vermelho e "5:10" em azul,
// com "bpm" e "/km" pequenos embaixo) costumam sair truncados na leitura normal. Por isso:
// 1) procura o número junto da unidade (ao lado ou logo acima) ou do rótulo; 2) se faltar algo,
// lê de novo uma versão realçada da imagem (texto preto no fundo branco), em modo de texto esparso.
const FC_OK = (n) => n >= 120 && n <= 215;
const PACE_OK = (s) => s >= 150 && s <= 600;
const ehBpm = (t) => /^[bp6h8o][a-z]{0,2}[mn]$|^pm$|^bp[a-z]?$/.test(t);
const ehKm = (t) => /(^|\/|i|l|1)k(m|rn|n)$|^\/?km|min\/?k/.test(t);
const ehRotFC = (t) => /^(frequencia|cardiaca|fc|lthr|freq)$/.test(t);
const ehRotPace = (t) => /^(ritmo|pace)$/.test(t);
const corrigeDig = (t) => (/\d/.test(t) ? t.replace(/[oO]/g, '0').replace(/[lI|]/g, '1') : t);
const lerPaceTxt = (t) => { const m = corrigeDig(t).match(/^(\d{1,2})[:.;,'’](\d{2})/); return m && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null; };

function palavras(dados, escala = 1, dy = 0, H = Infinity) {
  const out = [];
  for (const w of dados.words || []) {
    const t = w.text.trim(); if (!t) continue;
    const b = { x0: w.bbox.x0 / escala, x1: w.bbox.x1 / escala, y0: w.bbox.y0 / escala + dy, y1: w.bbox.y1 / escala + dy };
    if (b.y1 < H * 0.06) continue; // barra de status (relógio do celular)
    out.push({ t, n: norm(t).replace(/[^a-z0-9:/.,;]/g, ''), ...b, h: b.y1 - b.y0, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2 });
  }
  // junta dígitos quebrados na mesma linha ("1 68" → "168", "5:1 0" → "5:10")
  const dig = (t) => /^[\d:.]+$/.test(corrigeDig(t)) && /\d/.test(t);
  let mudou = true;
  while (mudou) {
    mudou = false;
    for (const a of out) for (const b of out) {
      if (a === b || a.morto || b.morto || !dig(a.t) || !/^[\d0oOlI]+$/.test(b.t) || b.x0 <= a.x0) continue;
      const h = Math.max(a.h, b.h);
      if (Math.abs(a.cy - b.cy) > h * 0.5 || b.x0 - a.x1 > h * 0.6) continue;
      Object.assign(a, { t: a.t + b.t, n: a.n + b.n, x1: b.x1, y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) });
      a.h = a.y1 - a.y0; a.cx = (a.x0 + a.x1) / 2; a.cy = (a.y0 + a.y1) / 2; b.morto = mudou = true;
    }
  }
  return out.filter((x) => !x.morto);
}

// u (unidade/rótulo) está ao lado (mesma linha, à direita) ou logo abaixo do número?
function perto(num, u, rotulo = false) {
  const h = Math.max(num.h, u.h);
  const mesmaLinha = Math.abs(num.cy - u.cy) < h * 0.8 && u.x0 >= num.x0 && u.x0 - num.x1 < (rotulo ? 12 : 3) * h;
  const sobrepoeX = Math.min(num.x1, u.x1) - Math.max(num.x0, u.x0) > -h * 0.5;
  const abaixo = u.y0 >= num.y0 && u.y0 - num.y1 < 1.8 * h && sobrepoeX; // unidade embaixo do número
  const acima = num.y0 >= u.y0 && num.y0 - u.y1 < 2.5 * h && sobrepoeX; // rótulo em cima do número
  const antes = Math.abs(num.cy - u.cy) < h * 0.8 && u.x1 <= num.x0 + h && num.x0 - u.x1 < 14 * h; // rótulo à esquerda
  return rotulo ? acima || antes : mesmaLinha || abaixo;
}

function extrairLimiar(ws) {
  let fc = null, pace = null, fcNota = 0, paceNota = 0;
  for (const w of ws) {
    const txt = corrigeDig(w.n);
    // tudo junto numa palavra: "168bpm", "5:10/km", "5:10min/km"
    let m = txt.match(/^(\d{3})([bp6h][a-z]{0,2}[mn])$/);
    if (m && FC_OK(Number(m[1])) && fcNota < 3) { fc = Number(m[1]); fcNota = 3; }
    const ps = lerPaceTxt(w.t);
    if (ps && PACE_OK(ps) && /^\d{1,2}[:.;,'’]\d{2}(min)?[\/il1]?k?(m|rn|n)$/.test(corrigeDig(w.n)) && paceNota < 3) { pace = ps; paceNota = 3; }
    if (/^\d{3}$/.test(txt) && FC_OK(Number(txt))) {
      const nota = ws.some((u) => u !== w && ehBpm(u.n) && perto(w, u)) ? 3 : ws.some((u) => ehRotFC(u.n) && perto(w, u, true)) ? 2 : 0;
      if (nota > fcNota || (nota && nota === fcNota && w.cy > (fc?.cy ?? -1))) { fc = Number(txt); fcNota = nota; }
    }
    if (ps && PACE_OK(ps) && /^\d{1,2}[:.;,'’]\d{2}$/.test(corrigeDig(w.t))) {
      const nota = ws.some((u) => u !== w && ehKm(u.n) && perto(w, u)) ? 3 : ws.some((u) => ehRotPace(u.n) && perto(w, u, true)) ? 2 : 0;
      if (nota > paceNota) { pace = ps; paceNota = nota; }
    }
  }
  return { fc: fcNota ? fc : null, pace_s: paceNota ? pace : null };
}

// texto corrido (versão antiga, ainda útil quando tudo sai numa linha só)
function extrairTexto(texto) {
  const t = corrigeDig(texto.replace(/\s+/g, ' '));
  const fcs = [...t.matchAll(/(\d{3})\s*(?:b\s*\.?\s*p\s*\.?\s*m|ppm|bprn)/gi)].map((m) => Number(m[1])).filter(FC_OK);
  const pc = t.match(/(\d{1,2})\s*[:.]\s*(\d{2})\s*(?:min)?\s*\/?\s*k\s*m/i);
  const pace = pc ? Number(pc[1]) * 60 + Number(pc[2]) : null;
  return { fc: fcs[0] ?? null, pace_s: pace && PACE_OK(pace) ? pace : null };
}

// Imagem realçada: texto (branco, cinza ou colorido) vira preto sobre branco; amplia prints pequenos
function realcar(c, W, H, ini = 0.06, esc = W < 900 ? 2 : 1) {
  const top = Math.round(H * ini), alt = H - top;
  const o = document.createElement('canvas');
  o.width = W * esc; o.height = alt * esc;
  const octx = o.getContext('2d', { willReadFrequently: true });
  octx.imageSmoothingEnabled = true;
  octx.drawImage(c, 0, top, W, alt, 0, 0, o.width, o.height);
  const img = octx.getImageData(0, 0, o.width, o.height), d = img.data;
  const borda = [];
  for (let y = 0; y < o.height; y += 7) for (const x of [2, o.width - 3]) { const i = (y * o.width + x) * 4; borda.push((d[i] + d[i + 1] + d[i + 2]) / 3); }
  borda.sort((a, b) => a - b);
  const escuro = (borda[Math.floor(borda.length / 2)] ?? 255) < 128;
  for (let i = 0; i < d.length; i += 4) {
    const tinta = escuro ? Math.max(d[i], d[i + 1], d[i + 2]) : 255 - Math.min(d[i], d[i + 1], d[i + 2]);
    const v = tinta > 100 ? 0 : 255;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  octx.putImageData(img, 0, 0);
  return { canvas: o, esc, top };
}

async function lerLimiar(dados, w, c, W, H, aoProgredir) {
  const res = { fc: null, pace_s: null };
  const juntar = (r) => { if (res.fc == null && r.fc) res.fc = r.fc; if (res.pace_s == null && r.pace_s) res.pace_s = r.pace_s; };
  juntar(extrairLimiar(palavras(dados, 1, 0, H)));
  juntar(extrairTexto(dados.text));
  // 2ª leitura: imagem inteira realçada · 3ª: só a metade de baixo (onde ficam FC e ritmo), ampliada
  for (const [ini, esc] of [[0.06, W < 900 ? 2 : 1], [0.5, W < 900 ? 3 : 2]]) {
    if (res.fc != null && res.pace_s != null) break;
    aoProgredir('Lendo os números grandes…');
    const { canvas, top } = realcar(c, W, H, ini, esc);
    try {
      await w.setParameters({ tessedit_pageseg_mode: '11' });
      const { data } = await w.recognize(canvas);
      juntar(extrairLimiar(palavras(data, esc, top, H)));
      juntar(extrairTexto(data.text));
    } finally { await w.setParameters({ tessedit_pageseg_mode: '6' }); }
  }
  if (res.fc == null && res.pace_s == null) throw new Error('Não encontrei a FC nem o ritmo de limiar neste print.');
  const out = {};
  if (res.fc != null) out.fc = res.fc;
  if (res.pace_s != null) out.pace_s = res.pace_s;
  return out;
}

// Apaga as bordas de tabela (riscos finos e longos), que atrapalham a leitura dos números ao lado delas
function tirarRiscos(ctx, W, H) {
  const img = ctx.getImageData(0, 0, W, H), d = img.data, L = Math.max(40, Math.round(W * 0.06)), T = Math.max(4, Math.round(W / 130));
  const lum = (i) => (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3, hist = new Uint32Array(256);
  for (let i = 0; i < W * H; i += 3) hist[Math.round(lum(i))]++;
  const fundo = hist.indexOf(Math.max(...hist)), tinta = new Uint8Array(W * H), marca = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) tinta[i] = Math.abs(lum(i) - fundo) > 40 ? 1 : 0;
  const varrer = (nl, nc, em, bit) => {
    const longo = (l, c) => l >= 0 && l < nl && tinta[em(l, c)];
    for (let l = 0; l < nl; l++) for (let c = 0; c < nc;) {
      if (!tinta[em(l, c)]) { c++; continue; }
      let f = c; while (f < nc && tinta[em(l, f)]) f++;
      if (f - c >= L) for (let k = c; k < f; k++) {
        let g = 1; for (let q = l - 1; g <= T && longo(q, k); q--) g++; for (let q = l + 1; g <= T && longo(q, k); q++) g++;
        if (g <= T) marca[em(l, k)] |= bit;
      }
      c = f;
    }
  };
  varrer(H, W, (l, c) => l * W + c, 1); varrer(W, H, (l, c) => c * W + l, 2);
  for (let i = 0; i < W * H; i++) if (marca[i]) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = fundo;
  ctx.putImageData(img, 0, 0);
}

// Print de rótulo ou de página (qualquer tela): devolve o texto. forte = segunda tentativa, em preto e branco
export async function lerTextoDoPrint(arquivo, forte = false) {
  const w = await worker(), { c, ctx, W, H } = await arquivoParaCanvas(arquivo);
  tirarRiscos(ctx, W, H);
  const esc = Math.min(W < 800 ? 3 : W < 1000 || W > H ? 2 : 1, Math.max(1, Math.sqrt(12e6 / (W * H)))); // recorte pequeno do PC precisa ser ampliado
  let img;
  if (forte) img = realcar(c, W, H, 0, Math.max(1, Math.floor(esc))).canvas;
  else { img = document.createElement('canvas'); img.width = Math.round(W * esc); img.height = Math.round(H * esc); const x = img.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, img.width, img.height); }
  return (await w.recognize(img)).data.text;
}

const paraSeg = (t) => t.split(':').map(Number).reduce((a, n) => a * 60 + n, 0);
async function lerZonas(dados, w, W) {
  const zonas = [];
  for (const l of dados.lines) {
    const t = norm(l.text).replace(/\s+/g, ' ');
    const m = t.match(/zona\s*([1-5])\s*(>)?\s*(\d{2,3})\s*(?:-\s*(\d{2,3}))?\s*b.m/);
    if (!m) continue;
    const z = { zona: Number(m[1]), min: m[2] ? Number(m[3]) + 1 : Number(m[3]), max: m[4] ? Number(m[4]) : null };
    // linha do tempo logo abaixo do rótulo, lida só com dígitos
    const alt = Math.round((l.bbox.y1 - l.bbox.y0) * 2.6);
    const rect = { left: Math.round(W * 0.66), top: l.bbox.y1 + 4, width: W - Math.round(W * 0.66), height: alt };
    await w.setParameters({ tessedit_char_whitelist: '0123456789:% ' });
    const { data } = await w.recognize(dados._img, { rectangle: rect });
    await w.setParameters({ tessedit_char_whitelist: '' });
    const tm = data.text.match(/(\d{1,2}:\d{2}(?::\d{2})?)/);
    const pm = data.text.match(/(\d{1,3})\s*%/);
    if (tm) z.tempo_s = paraSeg(tm[1]);
    if (pm) z.pct = Number(pm[1]);
    zonas.push(z);
  }
  zonas.sort((a, b) => a.zona - b.zona);
  // tempo faltando: estima pelo % e pelo total das zonas lidas
  const ok = zonas.filter((z) => z.tempo_s != null && z.pct);
  const total = ok.length ? ok.reduce((s, z) => s + z.tempo_s, 0) / (ok.reduce((s, z) => s + z.pct, 0) / 100) : null;
  for (const z of zonas) if (z.tempo_s == null && z.pct != null && total) { z.tempo_s = Math.round((total * z.pct) / 100); z.estimado = true; }
  const soma = zonas.reduce((s, z) => s + (z.tempo_s || 0), 0);
  return { zonas, total_s: soma || (total ? Math.round(total) : null) };
}

export function detectarTipo(texto) {
  const t = norm(texto);
  if (t.includes('foco de carga') || (t.includes('aerobico baixo') && t.includes('anaerobico'))) return 'foco';
  if (t.includes('zonas fc') || /zona\s*2/.test(t)) return 'zonas';
  if (t.includes('status de treinamento') || t.includes('carga de treinamento de 7')) return 'status';
  if (t.includes('limiar de lactato')) return 'limiar';
  return null;
}

// Lê um print. tipoEsperado: 'foco' | 'status' | 'zonas' | 'limiar' (o tipo é conferido pelo texto)
export async function lerPrint(arquivo, tipoEsperado, aoProgredir = () => {}) {
  aoProgredir('Carregando o leitor…');
  const w = await worker();
  aoProgredir('Lendo a imagem…');
  const { c, ctx, W, H } = await arquivoParaCanvas(arquivo);
  const { data } = await w.recognize(c);
  data._img = c;
  const tipo = detectarTipo(data.text);
  if (tipoEsperado && tipo && tipo !== tipoEsperado && tipoEsperado !== 'limiar') {
    const nomes = { foco: 'Foco de carga', status: 'Status de treinamento', zonas: 'Tempo em zonas FC', limiar: 'Limiar de lactato' };
    throw new Error(`Este print parece ser de "${nomes[tipo]}", não de "${nomes[tipoEsperado]}".`);
  }
  const t = tipoEsperado || tipo;
  if (t === 'foco') return { tipo: t, ...lerFoco(data, ctx, W) };
  if (t === 'status') return { tipo: t, ...lerStatus(data) };
  if (t === 'limiar') return { tipo: t, ...(await lerLimiar(data, w, c, W, H, aoProgredir)) };
  if (t === 'zonas') { aoProgredir('Lendo os tempos de cada zona…'); return { tipo: t, ...(await lerZonas(data, w, W)) }; }
  throw new Error('Não reconheci esta tela do Garmin Connect.');
}
