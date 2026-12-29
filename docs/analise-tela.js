// Desenho da análise da corrida (analise.js faz as contas): manchete, gráfico, o que ajustar, próximo treino e nota.
import { fmtPace } from './vdot.js';

// largura: a do desenho em px; o texto do gráfico fica do mesmo tamanho no celular e no computador
function graficoKm(g, L, baixo) {
  const n = g.atual.at(-1).km, x0 = 44, X = (k) => x0 + 14 + ((k - 1) / Math.max(1, n - 1)) * (L - 30 - x0);
  const cada = Math.ceil(n / Math.floor((L - 60) / 34)), mostra = (k) => (k - 1) % cada === 0, data = g.rotuloAntes?.split(' ').at(-1);
  // um quadro por medida, os dois com o menor valor em cima: linha mais alta = mais rápido e com menos batimentos
  const quadro = ({ campo, H, passos, fmt, titulo, dica }) => {
    const A = g.atual.filter((q) => q[campo]), B = g.antes.filter((q) => q[campo]), v = [...A, ...B].map((q) => q[campo]), a = Math.min(...v), b = Math.max(...v), passo = b - a > passos[1] * 3 ? passos[1] : passos[0];
    const lo = Math.floor(a / passo) * passo, hi = Math.max(lo + passo * 2, Math.ceil(b / passo) * passo), Y = (p) => 8 + ((p - lo) / (hi - lo)) * H;
    const linha = (l, c, quem) => (l.length ? `<polyline points="${l.map((q) => `${X(q.km)},${Y(q[campo])}`).join(' ')}" class="g-s ${c}"/>${l.map((q) => `<circle cx="${X(q.km)}" cy="${Y(q[campo])}" r="${n > 14 ? 3.5 : 5}" class="g-p ${c}"><title>${quem} · km ${q.km}: ${fmtPace(q.pace)}/km${q.fc ? ` · ${q.fc} bpm` : ''}</title></circle>`).join('')}` : '');
    const nums = (l, y, c, r) => `<text x="0" y="${y}" class="g-b ${c}">${r}</text>${l.filter((q) => mostra(q.km)).map((q) => `<text x="${X(q.km)}" y="${y}" text-anchor="middle" class="g-b ${c}">${fmt(q[campo])}</text>`).join('')}`;
    let o = ''; for (let p = lo; p <= hi; p += passo) o += `<line x1="${x0}" x2="${L}" y1="${Y(p)}" y2="${Y(p)}" class="g-l"/><text x="${x0 - 6}" y="${Y(p) + 4}" text-anchor="end" class="g-t">${fmt(p)}</text>`;
    o += linha(B, 'antes', g.rotuloAntes) + linha(A, 'agora', 'esta corrida') + `<text x="0" y="${H + 30}" class="g-t">km</text>${g.atual.filter((q) => mostra(q.km)).map((q) => `<text x="${X(q.km)}" y="${H + 30}" text-anchor="middle" class="g-t">${q.km}</text>`).join('')}`;
    o += nums(A, H + 52, 'c-agora', 'esta') + (B.length ? nums(B, H + 71, 'c-antes', data) : '');
    return `<div class="an-q-t"><b>${titulo}</b> <span class="muted">${dica}</span></div><svg viewBox="0 0 ${L} ${H + (B.length ? 78 : 58)}" role="img" aria-label="${titulo}">${o}</svg>`;
  };
  return `<div class="an-leg"><span><i class="agora"></i>esta corrida</span>${g.antes.length ? `<span><i class="antes"></i>${g.rotuloAntes}</span>` : ''}</div>`
    + quadro({ campo: 'pace', H: baixo ? 108 : 130, passos: [15, 30], fmt: fmtPace, titulo: 'Ritmo em cada km', dica: 'mais alto = mais rápido' })
    + (g.atual.some((q) => q.fc) ? quadro({ campo: 'fc', H: baixo ? 88 : 110, passos: [10, 20], fmt: String, titulo: 'Batimentos em cada km', dica: 'mais alto = menos bpm' }) : '');
}
function graficoReps(g, L) {
  const ps = [...g.reps.map((r) => r.pace), g.alvo.min, g.alvo.max], a = Math.min(...ps) - 4, b = Math.max(...ps) + 4, H = 120, n = g.reps.length, X = (i) => 26 + (n > 1 ? (i / (n - 1)) * (L - 52) : (L - 52) / 2), Y = (p) => 26 + ((p - a) / (b - a)) * H, cada = Math.ceil(n / Math.floor(L / 46));
  const o = `<rect x="0" y="${Y(g.alvo.min)}" width="${L}" height="${Math.max(3, Y(g.alvo.max) - Y(g.alvo.min))}" rx="4" class="g-alvo"/><polyline points="${g.reps.map((r, i) => `${X(i)},${Y(r.pace)}`).join(' ')}" class="g-s agora"/>`
    + g.reps.map((r, i) => `<circle cx="${X(i)}" cy="${Y(r.pace)}" r="5" class="g-p agora"><title>${i + 1}º ${g.nome}: ${fmtPace(r.pace)}/km${r.fc ? ` · ${r.fc} bpm` : ''}</title></circle>${i % cada ? '' : `<text x="${X(i)}" y="${Y(r.pace) - 11}" text-anchor="middle" class="g-b">${fmtPace(r.pace)}</text><text x="${X(i)}" y="${H + 52}" text-anchor="middle" class="g-t">${i + 1}º</text>${r.fc ? `<text x="${X(i)}" y="${H + 70}" text-anchor="middle" class="g-t">${r.fc}</text>` : ''}`}`).join('');
  return `<div class="an-leg"><span><i class="agora"></i>cada ${g.nome}, com a FC embaixo</span><span><i class="alvo"></i>alvo ${fmtPace(g.alvo.min)} a ${fmtPace(g.alvo.max)}</span></div><svg viewBox="0 0 ${L} ${H + 76}" role="img" aria-label="Ritmo de cada ${g.nome} e faixa do alvo">${o}</svg>`;
}

export function analiseHtml(an, { esc, hoje, amanha, largura, baixo }) {
  if (!an) return '';
  const g = an.grafico, p = an.proximo, q = an.proximoDoTipo, n = an.nota, quando = (x) => (x.data === hoje ? 'Hoje' : x.data === amanha ? 'Amanhã' : `Próximo treino, ${x.quando}`);
  const blocos = [
    an.ajustar ? `<section><h4>O que ajustar</h4><p>${esc(an.ajustar)}</p></section>` : '',
    n?.perdas.length ? `<section><h4>Onde a nota caiu</h4>${n.perdas.map((x) => `<p><b>−${x.pts}</b> ${esc(x.nome)}${x.motivo ? `: ${esc(x.motivo)}` : ''}</p>`).join('')}</section>` : '',
    p ? `<section class="prox"><h4>${quando(p)}: ${esc(p.titulo)}</h4><p>${esc(p.texto)}</p>${q ? `<p class="an-q"><b>Próximo ${esc(q.nome)}, ${q.quando}:</b> ${esc(q.titulo)}. ${esc(q.texto)}</p>` : ''}</section>` : '',
  ].filter(Boolean);
  const pe = [n && !n.perdas.length ? `<span><b>Nota ${n.nota}:</b> ${esc(n.partes.join(', ').replace(/, ([^,]*)$/, ' e $1'))} sem perda</span>` : '', an.intensidade ? `<span><b>${an.intensidade.pct}%</b> ${an.intensidade.texto}</span>` : ''].filter(Boolean);
  return `<div class="an"><div class="an-m">${esc(an.manchete)}</div>${an.texto ? `<p class="an-t">${esc(an.texto)}</p>` : ''}
    ${g ? `<div class="an-g">${g.tipo === 'km' ? graficoKm(g, largura, baixo) : graficoReps(g, largura)}</div>` : ''}
    ${blocos.length ? `<div class="analise n${Math.min(blocos.length, 3)}">${blocos.join('')}</div>` : ''}${pe.length ? `<div class="an-pe">${pe.join('')}</div>` : ''}</div>`;
}
