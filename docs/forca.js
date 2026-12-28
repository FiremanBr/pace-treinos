// Força para corredor: monta as sessões, sugere a carga e pula os dias perto de prova ou teste. Só faz contas; a tela fica em app.js.
// Base: carga alta (≥80% de 1RM) e trabalho combinado com saltos melhoram a economia de corrida (Llanos-Lahens 2024, Sports Med;
// Eihara 2022, Sports Med Open), com efeito pequeno e certeza moderada a baixa, e pedem 10 semanas ou mais.
// Fases por sessão feita, e não por data: quem falta não pula etapa.
const somar = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const entre = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000);
const dow = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay();

export const FASES = [
  { id: 'aprender', nome: 'Aprender os movimentos', ate: 1, series: 2, reps: 8, tempo: 20, esforco: 'Barra vazia ou halteres leves. Hoje o que conta é a técnica.' },
  { id: 'adaptacao', nome: 'Adaptação', ate: 9, series: 3, reps: 10, tempo: 30, esforco: 'Carga leve: termine cada série com umas 4 repetições de sobra.' },
  { id: 'base', nome: 'Base', ate: 17, series: 3, reps: 8, tempo: 40, saltos: 3, esforco: 'Carga média: umas 3 repetições de sobra.' },
  { id: 'forca', nome: 'Força', ate: Infinity, series: 3, reps: 5, tempo: 45, saltos: 4, esforco: 'Carga alta: 2 repetições de sobra, sem chegar à falha. Descanse 2 a 3 minutos entre as séries.' },
];

const yt = (id) => `https://www.youtube.com/watch?v=${id}`;
export const EXERCICIOS = [
  { id: 'agachamento', nome: 'Agachamento com barra', carga: 'kg com a barra', passo: 2.5, video: yt('bxq2eVZl9nY'),
    como: ['Barra apoiada no trapézio, pés na largura dos ombros.', 'Desça levando o quadril para trás, com a coluna firme e os joelhos na direção dos pés.', 'Vá até onde mantém a postura e suba empurrando o chão.'] },
  { id: 'terra_romeno', nome: 'Levantamento terra romeno', carga: 'kg com a barra', passo: 2.5, video: yt('3YmW6SEkat0'),
    como: ['Barra junto às coxas e joelhos levemente dobrados.', 'Leve o quadril para trás e desça a barra rente às pernas, com as costas retas.', 'Pare quando sentir alongar atrás da coxa e volte apertando o glúteo.'] },
  { id: 'avanco', nome: 'Avanço com halteres', carga: 'kg em cada mão', passo: 1, porLado: true, video: yt('dcTdcq3giMg'),
    como: ['Um halter em cada mão, tronco ereto.', 'Dê um passo à frente e desça até o joelho de trás quase tocar o chão.', 'Empurre com o pé da frente para voltar. O joelho da frente não cai para dentro.'] },
  { id: 'panturrilha', nome: 'Panturrilha em pé, uma perna', carga: 'kg na mão', passo: 1, porLado: true, video: yt('Xb-nuSxLVSY'),
    como: ['Ponta do pé num degrau, calcanhar para fora, mão apoiada.', 'Suba até o alto e segure 1 segundo.', 'Desça devagar, em 3 segundos, até o calcanhar passar do degrau.'] },
  { id: 'saltos', nome: 'Pular corda', saltos: true, video: null,
    como: ['Saltos baixos, com os dois pés, tocando o chão o mínimo de tempo.', 'Joelhos macios e corpo reto.', 'Faça logo depois do aquecimento, com as pernas descansadas.'] },
  { id: 'prancha', nome: 'Prancha', tempo: true, video: yt('thZZtS9gapk'),
    como: ['Antebraços no chão, cotovelos embaixo dos ombros.', 'Corpo reto da cabeça ao calcanhar, abdômen e glúteo firmes.', 'Respire normalmente. Se o quadril cair, encerre a série.'] },
  { id: 'prancha_lateral', nome: 'Prancha lateral', tempo: true, porLado: true, video: yt('A0RGKVDnUok'),
    como: ['De lado, apoiado no antebraço, cotovelo embaixo do ombro.', 'Suba o quadril até o corpo ficar em linha.', 'Se for difícil, apoie o joelho de baixo no chão.'] },
];
export const SENSACOES = { sobrou: 'Sobrou', certo: 'Na medida', pesado: 'Pesado', dor: 'Senti dor' };
const PARADA = 21; // dias sem força que fazem voltar à adaptação

const ordenadas = (feitas) => (feitas || []).slice().sort((a, b) => a.data.localeCompare(b.data));
// quantas sessões valem para a fase (depois de parar mais de 21 dias, recomeça na adaptação)
export function contagem(feitas, hoje) {
  let n = 0, ant = null;
  for (const s of [...ordenadas(feitas), { data: hoje, _fim: true }]) {
    if (ant && entre(ant, s.data) > PARADA) n = Math.min(n, 1);
    if (!s._fim) { n++; ant = s.data; }
  }
  return n;
}
export const faseDe = (n) => FASES.find((f) => n < f.ate);

// carga sugerida a partir da última vez e de como ela foi
export function sugestao(ex, feitas, { cfg = {}, descarga = false, data } = {}) {
  const ult = ordenadas(feitas).reverse().map((s) => ({ data: s.data, ...(s.itens || {})[ex.id] })).find((x) => x.kg != null || x.sens);
  if (!ult) return { kg: null };
  const liberado = cfg.liberados?.[ex.id];
  if (ult.sens === 'dor' && !(liberado && liberado >= ult.data)) return { suspenso: true, desde: ult.data, kg: null };
  if (ult.kg == null || !ex.passo) return { kg: null };
  const passo = ex.passo, baixo = (x) => Math.max(0, Math.floor(x / passo + 1e-9) * passo);
  let kg = Number(ult.kg), motivo = 'igual à última';
  if (data && entre(ult.data, data) > PARADA) { kg = baixo(kg * 0.8); motivo = 'menor, depois da pausa'; }
  else if (ult.sens === 'dor') { kg = baixo(kg * 0.5); motivo = 'metade, na volta depois da dor'; }
  else if (ult.sens === 'pesado') { kg = baixo(kg * 0.9); motivo = 'um pouco menor, porque pesou'; }
  else if (ult.sens === 'sobrou' && !descarga) { kg = Math.max(kg + passo, baixo(kg * 1.05)); motivo = 'sobe um degrau, porque sobrou'; }
  return { kg, motivo };
}

// Sessões de hoje−2 até hoje+dias. treinos: plano de corrida (tipo, data, semana) · feitas: linhas de corrida_forca
export function sessoesForca({ cfg, treinos = [], feitas = [], hoje, dias = 13 }) {
  if (!cfg?.ativo || !cfg.inicio) return [];
  const out = [], provas = treinos.filter((t) => t.tipo === 'prova').map((t) => t.data);
  if (cfg.meta_data) provas.push(cfg.meta_data);
  let n = contagem(feitas, hoje), ultima = ordenadas(feitas).at(-1)?.data || null;
  for (let i = -2; i <= dias; i++) {
    const data = somar(hoje, i);
    const feita = feitas.find((s) => s.data === data);
    if (feita) { out.push({ data, estado: 'feita', feita, fase: FASES.find((f) => f.id === feita.fase) || FASES[0] }); continue; }
    if (data < cfg.inicio || !(cfg.dias || []).includes(dow(data))) continue;
    const prova = provas.filter((p) => p >= data && entre(data, p) <= 3).sort()[0];
    if (prova) { if (i >= 0) out.push({ data, estado: 'pulada', motivo: entre(data, prova) ? `faltam ${entre(data, prova)} dia${entre(data, prova) > 1 ? 's' : ''} para a prova ou teste` : 'dia de prova ou teste' }); continue; }
    if (ultima && Math.abs(entre(ultima, data)) < 2) { if (i >= 0) out.push({ data, estado: 'pulada', motivo: 'menos de 48 h depois da última sessão' }); continue; }
    const seg = somar(data, -((dow(data) + 6) % 7)), dom = somar(seg, 6);
    const descarga = treinos.some((t) => Number(t.semana) === 4 && t.data >= seg && t.data <= dom);
    const fase = faseDe(n);
    const itens = EXERCICIOS.filter((e) => !e.saltos || fase.saltos).map((e) => {
      const s = sugestao(e, feitas, { cfg, descarga, data }), series = e.saltos ? (descarga ? 2 : fase.saltos) : descarga ? 2 : fase.series;
      return { ...e, series, dose: e.saltos ? '30 s' : e.tempo ? `${fase.tempo} s` : `${fase.reps}`, lado: !!e.porLado, ...s };
    });
    out.push({ data, estado: i < 0 ? 'atrasada' : 'prevista', fase, descarga, itens, numero: n + 1 });
    if (i >= 0) { n++; ultima = data; }
  }
  // sessão atrasada só aparece se nada foi feito depois dela
  return out.filter((s) => s.estado !== 'atrasada' || !feitas.some((f) => f.data >= s.data));
}
export const doseTxt = (it) => `${it.series} × ${it.dose}${it.lado ? ' cada lado' : ''}`;
