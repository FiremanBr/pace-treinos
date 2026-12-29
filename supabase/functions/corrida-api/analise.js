// Análise de uma corrida: uma manchete (o que mais importa neste dia), a comparação com o treino anterior do mesmo tipo,
// o que ajustar (só quando algo chama atenção), o que muda no próximo treino e de onde veio a nota.
// Nada de texto fixo: calor, intensidade e nota só ganham frase quando explicam o resultado.
// Mesma cópia usada no servidor (supabase/functions/corrida-api/analise.js). O desenho fica em analise-tela.js.
import { fmtPace } from './vdot.js';
import { aplicarCalor } from './calor.js';

const TIPOS = { leve: 'Leve', longo: 'Longo', tiros: 'Tiros', limiar: 'Limiar', prova: 'Teste', livre: 'Corrida' };
const ICONES = { leve: '🟢', longo: '🛣️', tiros: '⚡', limiar: '🔥', prova: '🏁', livre: '🏃' };
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const br = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
const km = (m) => br(Number(m) / 1000, Number(m) >= 10000 ? 1 : 2).replace(/,0+$/, '');
const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const diaSem = (iso) => DIAS[new Date(iso + 'T12:00:00').getDay()];
const somarDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const soma = (v, f) => v.reduce((s, x) => s + f(x), 0);
const EXTENSO = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez'];
const extenso = (n) => EXTENSO[n] || String(n);

// FC de repouso do dia (ou a mais próxima nos 3 dias antes), senão a do perfil
function fcRepouso(data, bemestar, perfil) {
  for (let i = 0; i <= 3; i++) { const b = (bemestar || []).find((x) => x.data === somarDias(data, -i) && Number(x.fc_repouso) > 25); if (b) return Number(b.fc_repouso); }
  return Number(perfil?.fc_repouso) || null;
}
// voltas de 1 km, numeradas pela distância já corrida
export function kmsDaCorrida(a) {
  let p = 0; const out = [];
  for (const v of a?.intervalos || []) {
    const d = Number(v.dist_m) || 0, ini = p; p += d;
    if (d < 900 || d > 1100 || !v.pace_s_km || Math.abs(ini / 1000 - Math.round(ini / 1000)) > 0.25) continue;
    out.push({ km: Math.round(ini / 1000) + 1, pace: Number(v.pace_s_km), fc: v.fc_media || null, dist: d });
  }
  return out;
}
const mediaKms = (ks) => { const c = ks.filter((x) => x.fc), d = soma(ks, (x) => x.dist); return ks.length ? { pace: soma(ks, (x) => x.pace * x.dist) / d, fc: c.length === ks.length ? soma(c, (x) => x.fc * x.pace * x.dist) / soma(c, (x) => x.pace * x.dist) : null } : null; };
// miolo comparável: do 2º ao 6º km (no 1º a FC ainda sobe; depois pesa o cansaço), só os km que as duas corridas têm
const ponto = (x) => ({ km: x.km, pace: Math.round(x.pace), fc: x.fc });
const MIOLO = (k) => k.km >= 2 && k.km <= 6;
// batimentos acima do repouso gastos em cada km: menor = mais ritmo com menos coração
const custo = (m, rep) => (m?.fc && rep && m.fc - rep >= 20 ? ((m.fc - rep) * m.pace) / 60 : null);
const temperatura = (a, b) => { const c = [a, b].map((x) => x.extras?.temp_media); return c.every((x) => x != null) ? c[0] - c[1] : null; };

function distribuicao(a) {
  const z = a.extras?.zonas;
  if (!z?.length) return null;
  const p = (f) => z.filter(f).reduce((s, x) => s + (x.pct || 0), 0);
  return { baixo: p((x) => x.zona <= 2), forte: p((x) => x.zona >= 3) };
}
function partesNota(fb) {
  const partes = fb?.detalhes?.nota_partes;
  if (fb?.nota == null || !partes?.length) return null;
  const perdas = partes.map((x) => ({ nome: x.nome, pts: Math.round(x.max - x.pts), motivo: x.motivo })).filter((x) => x.pts >= 1).sort((p, q) => q.pts - p.pts);
  return { nota: fb.nota, partes: partes.map((x) => x.nome), perdas };
}
const passos = (t) => (t?.estrutura || []).flatMap((s) => (s.passos || []).map((p) => ({ ...p, reps: s.reps || 1 })));
const passoForte = (t) => passos(t).find((p) => ['R', 'I', 'T', 'P'].includes(p.zona) && p.min && p.max);
const quedaReps = (r) => (r?.length >= 2 ? r.at(-1).pace - r[0].pace : 0);

// ---------- leve, longo e corrida livre ----------
function analisarContinua({ a, fb, tipo, nome, treino, ant, anteriores, rep, repDe, nota }) {
  const k1 = kmsDaCorrida(a), k0 = ant ? kmsDaCorrida(ant) : [], comuns = k1.filter((x) => MIOLO(x) && k0.some((y) => y.km === x.km)).map((x) => x.km);
  const m1 = mediaKms(k1.filter((x) => comuns.includes(x.km))), m0 = mediaKms(k0.filter((x) => comuns.includes(x.km)));
  const grafico = k1.length >= 2 ? { tipo: 'km', atual: k1.map(ponto), antes: k0.length >= 2 ? k0.filter((x) => x.km <= k1.at(-1).km).map(ponto) : [], rotuloAntes: ant ? `${diaSem(ant.data)} ${dm(ant.data)}` : null } : null;
  let manchete = null, texto = '';
  const pior = nota != null && nota.nota < 85 ? nota.perdas[0] : null;
  const e = passos(treino).find((p) => p.zona === 'E' && p.min && !p.fc_max), leveMin = e?.min || passos(treino).find((p) => p.min)?.min || null;

  if (comuns.length >= 3 && m1 && m0) {
    const dp = Math.round(m1.pace) - Math.round(m0.pace), df = m1.fc && m0.fc ? Math.round(m1.fc) - Math.round(m0.fc) : null, s = Math.abs(dp), b = Math.abs(df ?? 0);
    const c1 = custo(m1, rep), c0 = custo(m0, repDe(ant)), melhor = c1 && c0 ? (c1 / c0 - 1) * 100 : null;
    if (df == null) manchete = s < 5 ? `Mesmo ritmo do ${nome.toLowerCase()} anterior` : `${s} s/km mais ${dp < 0 ? 'rápido' : 'lento'} que no ${nome.toLowerCase()} anterior`;
    else if (s >= 5 && b <= 2) manchete = `${s} s/km mais ${dp < 0 ? 'rápido' : 'lento'}, com a mesma FC`;
    else if (s < 5 && b >= 3) manchete = `Mesmo ritmo, com ${b} bpm a ${df < 0 ? 'menos' : 'mais'}`;
    else if (s < 5) manchete = `Igual ao ${nome.toLowerCase()} anterior, no ritmo e na FC`;
    else if (dp < 0 && df < 0) manchete = 'Mais rápido e com a FC mais baixa';
    else if (dp > 0 && df > 0) manchete = 'Mais lento e com a FC mais alta';
    else if (dp < 0) manchete = melhor <= -2 ? `${s} s/km mais rápido, e valeu cada batimento` : `Mais rápido, mas o coração pagou: ${b} bpm a mais`;
    else manchete = `Mais solto: ${s} s/km mais lento e ${b} bpm a menos`;
    texto = `Do km ${comuns[0]} ao ${comuns.at(-1)}, você correu a ${fmtPace(Math.round(m1.pace))}/km${m1.fc ? ` com ${Math.round(m1.fc)} bpm` : ''}. No dia ${dm(ant.data)} foram ${fmtPace(Math.round(m0.pace))}/km${m0.fc ? ` com ${Math.round(m0.fc)} bpm` : ''}.`;
    // melhor relação entre ritmo e FC das últimas corridas leves e longas
    const outros = anteriores.filter((x) => ['leve', 'longo'].includes(x.tipo)).map((x) => custo(mediaKms(kmsDaCorrida(x).filter(MIOLO)), repDe(x))).filter(Boolean).slice(0, 9), eu = custo(mediaKms(k1.filter(MIOLO)), rep);
    if (['leve', 'longo'].includes(tipo) && eu && outros.length >= 4 && outros.every((x) => eu < x)) texto += ` É a melhor relação entre ritmo e FC das suas últimas ${outros.length + 1} corridas leves e longas.`;
    const dt = temperatura(a, ant), g = dt == null ? 0 : Math.floor(Math.abs(dt)), bom = melhor != null ? melhor < -1.5 : dp < 0, ruim = melhor != null ? melhor > 1.5 : dp > 0;
    if (g >= 3 && bom) texto += dt < 0 ? ` Parte disso é do tempo: estava uns ${g} °C mais fresco.` : dp >= 5 ? ` Estava uns ${g} °C mais quente, o que explica parte disso.` : ` E isso com uns ${g} °C a mais.`;
    if (g >= 3 && ruim) texto += dt > 0 ? ` Parte disso é do calor: estava uns ${g} °C mais quente.` : ` E estava uns ${g} °C mais fresco, então vale observar o cansaço.`;
  }
  // longo: a forma de distribuir o esforço conta mais que a média
  if (tipo === 'longo' && ant && !!ant.treino_id === !!a.treino_id && k1.length >= 8 && k0.length >= 8) {
    const f1 = mediaKms(k1.slice(-5)).pace, f0 = mediaKms(k0.slice(-5)).pace, dIni = k1[0].pace - k0[0].pace, dFim = Math.round(f1) - Math.round(f0), dKm = Math.round((a.distancia_m - ant.distancia_m) / 1000);
    if (Math.abs(dFim) >= 5) {
      if (dIni >= 8 && dFim < 0) manchete = 'Começou mais calmo e terminou melhor';
      else if (dIni <= -8 && dFim > 0) manchete = 'Começou mais forte e pagou no fim';
      else if (dFim < 0) manchete = `Final ${-dFim} s/km mais rápido que no longo anterior`;
      texto = `1º km a ${fmtPace(Math.round(k1[0].pace))}/km, contra ${fmtPace(Math.round(k0[0].pace))} no dia ${dm(ant.data)}. Os 5 km finais saíram a ${fmtPace(Math.round(f1))}/km, contra ${fmtPace(Math.round(f0))}${dKm >= 1 ? `, e com ${dKm} km a mais` : dKm <= -1 ? `, com ${-dKm} km a menos` : ''}.`;
    }
  }
  const maior = tipo === 'longo' && anteriores.filter((x) => x.tipo === 'longo').length >= 3 && anteriores.every((x) => a.distancia_m > Number(x.distancia_m) + 400);
  if (maior) texto += ` É a sua corrida mais longa das últimas ${Math.max(2, Math.round((new Date(a.data) - new Date(anteriores.at(-1).data)) / 6048e5))} semanas.`;
  // treino que saiu do plano: isso vem antes da comparação
  if (pior) {
    const t = /FC/.test(pior.nome) ? 'A FC passou do combinado' : /Ritmo/.test(pior.nome) ? 'O ritmo saiu do plano' : 'Ficou mais curto que o plano';
    manchete = t;
  }
  if (!manchete) manchete = !ant && ['leve', 'longo'].includes(tipo) ? `Seu primeiro ${nome.toLowerCase()} no Pace: vira a sua referência` : fb?.resumo?.replace(/\.$/, '') || `${nome} de ${km(a.distancia_m)} km`;

  // o que ajustar: só se algo chamou atenção
  let ajustar = null;
  if (['leve', 'longo'].includes(tipo)) {
    const ritmoAte = passos(treino).filter((p) => p.zona === 'E' && p.dist_m && !p.fc_max).reduce((s, p) => s + p.dist_m / 1000, 0);
    const ks = k1.filter((x) => x.km >= 2 && (tipo === 'leve' || x.km <= Math.max(5, ritmoAte))), dif = ks.slice(1).map((x, i) => x.pace - ks[i].pace);
    const trocas = dif.slice(1).filter((x, i) => x * dif[i] < 0).length, plano = a.extras?.elev_ganho == null ? null : a.extras.elev_ganho / (a.distancia_m / 1000) < 8;
    const rapidos = leveMin ? ks.filter((x) => x.pace < leveMin - 2).length : 0, dist = distribuicao(a);
    const teto = passos(treino).find((p) => p.fc_max)?.fc_max, fraseRapidos = rapidos ? ` ${extenso(rapidos)[0].toUpperCase()}${extenso(rapidos).slice(1)} km ${rapidos > 1 ? 'saíram mais rápidos' : 'saiu mais rápido'} que o seu leve (${fmtPace(leveMin)}/km).` : '';
    if (dif.length >= 3 && trocas >= 2 && soma(dif, Math.abs) / dif.length >= 18 && plano !== false) ajustar = `O ritmo foi um sobe e desce: ${ks.slice(0, 5).map((x) => fmtPace(Math.round(x.pace))).join(', ')}${plano ? ', num percurso quase plano' : ''}.${fraseRapidos} Tente deixar os km mais parecidos.`;
    else if (dist && dist.forte >= 20) ajustar = `Num treino ${nome.toLowerCase()}, reduza o ritmo ou caminhe quando a FC passar ${teto ? `de ${teto} bpm` : 'do teto'}. ${dist.forte}% do tempo foi acima disso.`;
    else if (rapidos >= 2 && rapidos >= ks.length / 2) ajustar = `${fraseRapidos.trim()} Guarde essa vontade para os dias de tiros e limiar.`;
  }
  return { manchete, texto, grafico, ajustar };
}

// ---------- tiros e limiar ----------
function analisarForte({ a, fb, tipo, treino, ant, anteriores }) {
  const d = fb?.detalhes || {}, reps = (d.reps || []).filter((r) => r.pace), alvo = d.alvo, blocos = tipo === 'limiar' ? 'blocos' : 'tiros';
  if (reps.length < 1 || !alvo) return null;
  const n = reps.length, bons = reps.filter((r) => r.status === 'alvo').length, rap = reps.filter((r) => r.status === 'rapido').length, len = n - bons - rap, queda = quedaReps(reps), max = alvo.max_calor || alvo.max;
  const media = (v) => Math.round(soma(v, (r) => r.pace * (r.dist_m || 1)) / soma(v, (r) => r.dist_m || 1)), p1 = media(reps);
  // só compara com sessão de blocos parecidos (mesma distância, com 15% de folga)
  const igual = anteriores.find((x) => x.tipo === tipo && x.fb?.detalhes?.reps?.length && Math.abs(x.fb.detalhes.reps[0].dist_m / reps[0].dist_m - 1) < 0.15), r0 = igual?.fb.detalhes.reps.filter((r) => r.pace), p0 = r0?.length ? media(r0) : null, dp = p0 ? p1 - p0 : null;
  let manchete;
  if (queda >= 8 && reps[0].status === 'rapido') manchete = `Saiu forte demais e perdeu ${queda} s/km até o fim`;
  else if (queda >= 8 && bons < n) manchete = `Começou ${reps[0].status === 'alvo' ? 'no alvo' : 'fora do alvo'} e perdeu ${queda} s/km`;
  else if (bons === n && dp != null && dp <= -2) manchete = `${n > 1 ? `Todos os ${n} no alvo` : 'No alvo'}, e ${-dp} s/km mais rápido que da última vez`;
  else if (bons === n) manchete = n > 1 ? `Todos os ${n} ${blocos} no alvo` : 'Bloco inteiro no alvo';
  else if (rap > n / 2) manchete = `Rápido demais: ${rap} de ${n} acima do ritmo pedido`;
  else manchete = `${bons} de ${n} ${blocos} no alvo`;
  let texto = `Média de ${fmtPace(p1)}/km para um alvo de ${fmtPace(alvo.min)} a ${fmtPace(max)}/km${alvo.max_calor ? ', já com a folga do calor' : ''}.`;
  if (bons < n && queda < 8) texto += ` ${[rap ? `${extenso(rap)} mais rápido${rap > 1 ? 's' : ''}` : '', len ? `${extenso(len)} mais lento${len > 1 ? 's' : ''}` : ''].filter(Boolean).join(' e ').replace(/^./, (c) => c.toUpperCase())} que o alvo.`;
  if (dp != null) texto += ` No dia ${dm(igual.data)}, em ${r0.length} × ${Math.round(r0[0].dist_m / 100) * 100} m, foram ${fmtPace(p0)}/km${Math.abs(dp) < 2 ? ': igual' : ''}.`;
  else if (ant) texto += ` O treino anterior (${dm(ant.data)}) tinha outro formato, por isso não comparo o ritmo.`;
  if (n >= 3 && queda < 5 && queda > -5 && bons === n) texto += ' O ritmo ficou firme do primeiro ao último.';
  let ajustar = null;
  if (queda >= 8) ajustar = `Faça os ${n >= 4 ? 'dois primeiros' : 'primeiros'} no lado lento do alvo (${fmtPace(max)}/km) e acelere só no fim. O treino rende mais com todos iguais.`;
  else if (rap > n / 2) ajustar = `Segure em ${fmtPace(alvo.min)}/km. Mais rápido que isso muda o estímulo do treino e cobra na recuperação.`;
  else if (len > n / 2) ajustar = `A maioria ficou mais lenta que o alvo. Se estava cansado ou com calor, tudo bem; se repetir, o Pace diminui o treino.`;
  return { manchete, texto, ajustar, grafico: { tipo: 'reps', reps: reps.map((r) => ({ n: r.n, pace: r.pace, fc: r.fc || null, status: r.status })), alvo: { min: alvo.min, max }, nome: tipo === 'limiar' ? 'bloco' : 'tiro' } };
}

// ---------- próximo treino ----------
function motivo(t, ult) {
  const j = t.ajuste || '', de = ult ? ` do dia ${dm(ult.data)}${ult.fb?.nota != null ? ` (nota ${ult.fb.nota})` : ''}` : '';
  if (/descarga/i.test(t.descricao || '')) return 'Semana de descarga: mais curto de propósito.';
  if (/passo atrás/.test(j)) { const p = j.match(/check-in: ([^·→]+)/); return `Um passo atrás${p ? ` por causa do check-in: ${p[1].trim()}` : ''}.`; }
  if (/repete|mesma dose/.test(j)) return `Repete o treino${de} antes de avançar.`;
  const g = j.match(/sobe um degrau: ([^·]+)/); if (g) return `Sobe um degrau: ${g[1].trim()}.`;
  if (/sem progressão|mantém/.test(j)) return 'Mantém a dose da última vez.';
  if (/progressão/.test(j)) return de ? `Avança em relação ao treino${de}.` : 'Avança um pouco.';
  return '';
}
function licao(t, ult, atual) {
  if (t.tipo === 'longo') { const p = passos(t), r = p.filter((x) => !x.fc_max && x.dist_m), f = p.filter((x) => x.fc_max && x.dist_m); return r.length && f.length ? `${soma(r, (x) => x.dist_m) / 1000} km pelo ritmo e ${soma(f, (x) => x.dist_m) / 1000} km pela FC, até ${f[0].fc_max} bpm.` : ''; }
  if (t.tipo === 'leve') { const f = passos(t).find((x) => x.fc_max); return f ? `Pela FC, até ${f.fc_max} bpm.` : ''; }
  const comCalor = passoForte({ estrutura: aplicarCalor(t.estrutura, t.calor?.pct) }); if (!comCalor) return '';
  const r = ult?.fb?.detalhes?.reps, q = quedaReps(r);
  return `Alvo ${fmtPace(comCalor.min)} a ${fmtPace(comCalor.max)}/km${t.calor?.pct ? ', já com o calor previsto' : ''}.${q >= 8 && !atual ? ` Da última vez você começou a ${fmtPace(r[0].pace)} e terminou a ${fmtPace(r.at(-1).pace)}: faça os primeiros no lado lento do alvo e guarde força para o fim.` : ''}`;
}

// atividade: linha de corrida_atividades · fb: feedback desta atividade · treino: planejado (ou null)
// anteriores: atividades anteriores com .fb e .tipo, mais recentes primeiro · proximos: treinos futuros (data crescente)
export function analisarAmplo({ atividade: a, fb, treino, perfil, anteriores = [], proximos = [], bemestar = [] }) {
  const tipo = treino?.tipo || fb?.detalhes?.tipo_inferido || 'livre', nome = TIPOS[tipo] || 'Corrida', nota = partesNota(fb);
  const antes = anteriores.filter((x) => x.id !== a.id), ant = tipo === 'livre' ? null : (antes.find((x) => x.tipo === tipo && kmsDaCorrida(x).filter((k) => MIOLO(k) && kmsDaCorrida(a).some((y) => y.km === k.km)).length >= 3) || antes.find((x) => x.tipo === tipo)), repDe = (x) => fcRepouso(x.data, bemestar, perfil);
  let r = ['tiros', 'limiar'].includes(tipo) ? analisarForte({ a, fb, tipo, treino, ant, anteriores: antes }) : null;
  if (!r) r = analisarContinua({ a, fb, tipo, nome, treino, ant: ['tiros', 'limiar', 'prova'].includes(tipo) ? null : ant, anteriores: antes, rep: repDe(a), repDe, nota: ['leve', 'longo'].includes(tipo) ? nota : null });
  if (tipo === 'prova' && fb?.detalhes?.vdot_estimado) {
    const v1 = Number(fb.detalhes.vdot_estimado), v0 = Number(ant?.fb?.detalhes?.vdot_estimado) || null;
    r.manchete = v0 ? (v1 - v0 >= 0.3 ? `VDOT ${br(v1)}: subiu ${br(v1 - v0)} desde o último teste` : v1 - v0 <= -0.3 ? `VDOT ${br(v1)}: ${br(v0 - v1)} abaixo do último teste` : `VDOT ${br(v1)}: igual ao último teste`) : `VDOT ${br(v1)} neste teste`;
  }

  const prox = proximos.filter((t) => t.data > a.data && ['planejado', 'enviado'].includes(t.status)), p1 = prox[0], p2 = prox.find((t) => t.tipo === tipo && t !== p1);
  const item = (t) => { const u = t.tipo === tipo ? { ...a, fb, tipo } : antes.find((x) => x.tipo === t.tipo); return { data: t.data, quando: `${diaSem(t.data)} ${dm(t.data)}`, titulo: t.titulo, texto: [motivo(t, u), licao(t, u, t.tipo === tipo)].filter(Boolean).join(' ') }; };
  const dist = distribuicao(a);
  return {
    v: 2, tipo, nome, icone: ICONES[tipo] || '🏃', titulo: `${nome} de ${km(a.distancia_m)} km${fb?.nota != null ? ` · nota ${fb.nota}` : ''}`,
    manchete: r.manchete, texto: r.texto, grafico: r.grafico, ajustar: r.ajustar, proximo: p1 ? item(p1) : null, proximoDoTipo: p2 ? { ...item(p2), nome: nome.toLowerCase() } : null,
    nota, intensidade: dist ? (['tiros', 'limiar', 'prova'].includes(tipo) ? { pct: dist.forte, texto: 'do tempo acima da zona 2' } : { pct: dist.baixo, texto: 'do tempo no aeróbico baixo' }) : null,
  };
}

// texto curto para a notificação
// conferencia: resultado de conferencia.js ({ ok, avisos }); sem ela, o aviso sai como antes
export function textoNotificacao(an, conferencia = null) {
  const corte = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
  const sel = !conferencia ? 'Toque para ver a análise completa.'
    : conferencia.ok ? '✅ Conferida: treino, corrida e nota batem.' : `🔎 Confira: ${corte(conferencia.avisos?.[0] || 'algo não bate.', 110)}`;
  return { titulo: `${an.icone} ${an.titulo}`, corpo: `${corte(/[.!?]$/.test(an.manchete) ? an.manchete : `${an.manchete}.`, 178 - sel.length)} ${sel}` };
}

// aviso da revisão feita pelo Claude depois da corrida (texto gravado por pace_registrar_revisao)
export function textoRevisao(rev) {
  const t = String(rev.texto || '').replace(/[*_`#]+/g, '').replace(/\s+/g, ' ').trim();
  return { titulo: rev.ok ? '🤖 Revisão do Claude: tudo certo' : '🤖 Revisão do Claude: precisa de atenção', corpo: t.length > 400 ? t.slice(0, 399) + '…' : t };
}
