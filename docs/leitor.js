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
function lerLimiar(dados) {
  const t = dados.text.replace(/\s+/g, ' ');
  const res = {};
  const fcs = [...t.matchAll(/(\d{3})\s*b\s*\.?\s*p\s*\.?\s*m/gi)].map((m) => Number(m[1])).filter((x) => x > 100 && x < 220);
  if (fcs.length) res.fc = fcs[0];
  const pc = t.match(/(\d{1,2})\s*[:.]\s*(\d{2})\s*\/?\s*km/i);
  if (pc) res.pace_s = Number(pc[1]) * 60 + Number(pc[2]);
  if (!res.fc && !res.pace_s) throw new Error('Não encontrei a FC nem o ritmo de limiar neste print.');
  return res;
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
  const { c, ctx, W } = await arquivoParaCanvas(arquivo);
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
  if (t === 'limiar') return { tipo: t, ...lerLimiar(data) };
  if (t === 'zonas') { aoProgredir('Lendo os tempos de cada zona…'); return { tipo: t, ...(await lerZonas(data, w, W)) }; }
  throw new Error('Não reconheci esta tela do Garmin Connect.');
}
