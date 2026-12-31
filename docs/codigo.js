// Código de barras pela câmera do aparelho. A imagem não sai daqui: só o número lido vai para a busca (prato-tela.js).
// Android/Chrome tem leitor próprio (BarcodeDetector); iPhone e PC usam o ZXing, baixado só na hora.
const ZXING = 'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.6/dist/es/ponyfill.js';
const FORMATOS = ['ean_13', 'ean_8', 'upc_a'];
const reserva = async () => { const { BarcodeDetector: B } = await import(ZXING); return { d: new B({ formats: FORMATOS }), proprio: false }; };
let pronto = null;
async function leitor() {
  if (pronto) return pronto;
  try {
    const tem = 'BarcodeDetector' in window ? await window.BarcodeDetector.getSupportedFormats() : [];
    if (tem.includes('ean_13')) return pronto = { d: new window.BarcodeDetector({ formats: FORMATOS.filter((x) => tem.includes(x)) }), proprio: true };
  } catch { /* usa a reserva */ }
  return pronto = await reserva();
}
// o último número confere os outros: leitura torta não passa
export function codigoValido(c) {
  if (!/^(\d{8}|\d{12,14})$/.test(c) || /^0+$/.test(c)) return false;
  const n = [...c].map(Number), dv = n.pop();
  return (10 - n.reverse().reduce((s, x, i) => s + x * (i % 2 ? 1 : 3), 0) % 10) % 10 === dv;
}
async function detectar(fonte) {
  const l = await leitor();
  try { return (await l.d.detect(fonte)).map((x) => x.rawValue).find(codigoValido) || null; }
  catch (e) { if (!l.proprio) throw e; pronto = await reserva(); return null; } // leitor do aparelho indisponível
}
export async function lerDaFoto(arq) {
  const img = await createImageBitmap(arq); try { return await detectar(img) || await detectar(img); } finally { img.close(); }
}
// liga a câmera no <video> e chama aoLer(codigo) uma vez. Desliga sozinha quando o vídeo sai da tela.
export async function ligarCamera(video, { aoLer, aoPausar, aoFalhar, aoLuz, aoAbrir }) {
  const fluxo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  const parar = () => fluxo.getTracks().forEach((t) => t.stop()), trilha = fluxo.getVideoTracks()[0];
  if (!video.isConnected) return parar();
  aoAbrir(); video.srcObject = fluxo; video.play().catch(() => {});
  const pode = trilha.getCapabilities?.() || {};
  if (pode.focusMode?.includes('continuous')) trilha.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  if (pode.torch) { let acesa = false; aoLuz(() => { acesa = !acesa; trilha.applyConstraints({ advanced: [{ torch: acesa }] }).catch(() => {}); return acesa; }); }
  let antes = null, erros = 0;
  while (video.isConnected) {
    if (document.hidden || trilha.readyState === 'ended') { parar(); aoPausar(); return; }
    if (video.readyState >= 2) {
      try {
        const c = await detectar(video); erros = 0;
        if (c && c === antes && video.isConnected) { parar(); navigator.vibrate?.(60); aoLer(c); return; } // duas leituras iguais seguidas
        if (c) antes = c;
      } catch (e) { if (++erros >= 3) { parar(); if (video.isConnected) aoFalhar(e); return; } }
    }
    await new Promise((r) => { setTimeout(r, 120); });
  }
  parar();
}
