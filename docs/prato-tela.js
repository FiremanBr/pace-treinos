// Aba Prato: registro por fala ou texto, saldo do dia e jejum. As contas ficam em prato.js.
import { metasNutri, micros, medidasDe, quantidadeDe, contavel, emUnidade, itemContado, outroNome, falaDe, trechoFinal, itemProduto, buscarProdutos, apelidosCom, conferirProduto, lerOFF, mesmoCodigo, produtoDoCodigo, contaFecha, textoMais, diaCompleto, lerRefeicoes, diasAdiante, buscarAlimento, item, somar, refeicaoDaHora, REFEICOES, HORA_TIPICA, ROTINAS, OBJETIVOS, ATIVIDADES, kcalAtividade, completo, metaBase, saldoDoDia, costumaDepois, tendencia, jejumAtual, quebraJejum, historicoJejum, resumoJejum, textoHoras, terminoEm, avaliarJejum, JEJUM_MAX, idadeEm, INICIO, FIM, fechamento, aguaDoDia, aguaIdeal, avaliarAgua, resumoAgua, aguaUltimaHora, textoMl, AGUA_MIN, AGUA_MAX } from './prato.js';
import { PELO_ID } from './alimentos.js';
import { lerRotulo, lidos, juntarLeituras } from './rotulo.js';
import { codigoValido, ligarCamera, lerDaFoto } from './codigo.js';

const REFS = ['cafe', 'almoco', 'lanche', 'jantar', 'ceia'];
const COR = { cafe: 'var(--alerta)', almoco: 'var(--acento)', lanche: 'var(--ok)', jantar: 'var(--info)', ceia: 'var(--prova)' };
const METAS_JEJUM = [0, 12, 13, 14, 15, 16, 18, 20];
const n0 = (x) => Math.round(x).toLocaleString('pt-BR');
const n1 = (x) => (Math.round(x * 10) / 10).toLocaleString('pt-BR');
const SP = { timeZone: 'America/Sao_Paulo' };
const horaDe = (d) => new Date(d).toLocaleTimeString('pt-BR', { ...SP, hour: '2-digit', minute: '2-digit' });
const diaDe = (d) => new Date(d).toLocaleDateString('en-CA', SP);
const isoDe = (dia, hora) => new Date(`${dia}T${hora}:00-03:00`).toISOString();
const BARRAS = '<svg class="barras" viewBox="0 0 24 18" aria-hidden="true"><path d="M1 1h2v16H1zM5 1h1v16H5zM8 1h3v16H8zM13 1h1v16h-1zM16 1h2v16h-2zM20 1h1v16h-1zM22 1h1v16h-1z" fill="currentColor"/></svg>';
const numero = (v) => { const t = String(v ?? '').trim().replace(',', '.'); return t === '' ? NaN : Number(t); };

export function criarPrato({ S, sb, esc, hoje, somarDias, dataCurta, toast, comCarga, abrirSheet, fecharSheet, render, salvarPerfil, $sheet }) {
  const cfg = () => S.perfil?.prato || {};
  // refs = o que aconteceu; planejadas só contam depois de confirmadas ("Comi agora")
  const todas = () => S.refeicoes || [];
  const refs = () => todas().filter((r) => !r.planejada);
  const planejadas = (d) => todas().filter((r) => r.planejada && r.data === d);
  const doDia = () => (dia() > hoje() ? todas() : refs()); // dia que ainda não chegou: a tela mostra o plano
  const DIAS_FRENTE = 7, chegou = (em) => Date.parse(em) <= Date.now() + 15 * 60000;
  const dia = () => S.pratoDia || hoje();
  const dados = () => ({ atividades: S.atividades, forca: S.forca });
  const saldo = (d) => saldoDoDia(d, cfg(), d > hoje() ? todas() : refs(), dados());
  let rev = null, voz = null, prod = null; // prod = produto em cadastro: { id, para: 'g,i' da conferência ou null, dados }
  const produtos = () => cfg().produtos || [];

  async function carregar() {
    const { data, error } = await sb.from('corrida_refeicoes').select('*').gte('data', somarDias(hoje(), -35)).order('comido_em', { ascending: false }); // o corte de 1000 linhas do banco cai nas antigas
    if (error) throw error;
    S.refeicoes = (data || []).map((r) => ({ ...r, itens: r.itens || [] })).sort((a, b) => Date.parse(a.comido_em) - Date.parse(b.comido_em));
  }
  async function gravar(fn, msg) { const { error } = await fn; if (error) throw error; await carregar(); render(); if (msg) toast(msg); }

  // ---------- tela ----------
  function prato(s) {
    const R = 104, C = 2 * Math.PI * R, passou = s.resta < 0, total = Math.max(s.limite, s.comido, 1);
    let ini = 0;
    const partes = REFS.map((k) => ({ k, v: somar(doDia().filter((r) => r.data === dia() && r.refeicao === k).flatMap((r) => r.itens)).kcal })).filter((x) => x.v > 0);
    const arcos = partes.map(({ k, v }) => { const t = v / total * C, o = `<circle cx="150" cy="130" r="${R}" fill="none" stroke="${COR[k]}" stroke-width="16" stroke-dasharray="${Math.max(t - 2, 1)} ${C}" stroke-dashoffset="${-ini}" transform="rotate(-90 150 130)"/>`; ini += t; return o; }).join('');
    const marcaLim = passou ? (() => { const a = s.limite / s.comido * 2 * Math.PI - Math.PI / 2, p = (r) => `${150 + r * Math.cos(a)} ${130 + r * Math.sin(a)}`; return `<path d="M${p(92)}L${p(118)}" stroke="var(--tx)" stroke-width="3"/>`; })() : '';
    return `<svg class="prato-svg" viewBox="0 0 300 260" role="img" aria-label="${passou ? `Passou ${n0(-s.resta)} calorias do limite` : `Restam ${n0(s.resta)} de ${n0(s.limite)} calorias`}">
      <g fill="var(--tx3)"><path d="M10 62v46a9 9 0 0 0 6 8.500V204a4 4 0 0 0 8 0V116.500a9 9 0 0 0 6-8.500V62h-4v38h-4V62h-4v38h-4V62z"/><path d="M276 60c10 8 14 28 14 48 0 12-3 20-7 23v73a4 4 0 0 1-8 0V60z"/></g>
      <circle cx="150" cy="130" r="${R}" fill="none" stroke="var(--linha)" stroke-width="16"/>${arcos}${marcaLim}
      <circle cx="150" cy="130" r="88" fill="var(--bg2)"/><circle cx="150" cy="130" r="74" fill="var(--card)" stroke="var(--linha)"/>
      <text x="150" y="108" class="ps">${passou ? 'passou' : dia() >= hoje() ? 'ainda pode' : 'sobraram'}</text><text x="150" y="146" class="pn" ${passou ? 'fill="var(--erro)"' : 'fill="var(--tx)"'}>${n0(Math.abs(s.resta))}</text><text x="150" y="168" class="ps">kcal</text></svg>
      <div class="prato-comido"><span>${dia() > hoje() ? 'Planejado' : dia() === hoje() ? 'Você já comeu' : 'Você comeu'}</span><b class="num">${n0(s.comido)} kcal</b><span>do limite de ${n0(s.limite)} kcal</span></div>${linhaPlano(s)}
      ${partes.length ? `<div class="prato-leg">${partes.map(({ k, v }) => `<span><i style="background:${COR[k]}"></i>${REFEICOES[k]} <b class="num">${n0(v)}</b></span>`).join('')}</div>` : ''}`;
  }
  function linhaPlano(s) {
    const k = dia() === hoje() ? Math.round(somar(planejadas(dia()).flatMap((r) => r.itens)).kcal) : 0; if (!k) return '';
    const r = s.resta - k;
    return `<p class="plano-linha">Planejado: <b class="num">+${n0(k)} kcal</b>. Se comer isso, ${r < 0 ? `passa <b style="color:var(--erro)">${n0(-r)}</b> do limite` : `ainda sobram <b>${n0(r)}</b>`}.</p>`;
  }
  const treinoPrevisto = (d) => (S.treinos || []).find((t) => t.data === d && ['planejado', 'enviado'].includes(t.status) && t.distancia_m);
  function cardSaldo(s) {
    const alvo = metasNutri(cfg(), s.limite, s.idade), mi = micros(doDia().filter((r) => r.data === dia() && REFS.includes(r.refeicao)).flatMap((r) => r.itens)), prev = dia() >= hoje() && !S.atividades.some((a) => a.data === dia()) && treinoPrevisto(dia());
    return `<div class="card">${prato(s)}
      <div class="prato-conta"><div><span>Meta base</span><b class="num">${n0(s.base)}</b></div><i>+</i><div><span>Treino</span><b class="num" style="color:var(--ok)">${n0(s.treino)}</b></div><i>=</i><div><span>Limite</span><b class="num">${n0(s.limite)}</b></div></div>
      ${prev ? `<p class="pequeno muted" style="margin:10px 0 0">Se fizer o treino ${dia() === hoje() ? 'de hoje' : 'deste dia'} (${n1(prev.distancia_m / 1000)} km), o limite sobe cerca de <b>${n0(prev.distancia_m / 1000 * cfg().peso)}</b> kcal.</p>` : ''}
      <div class="prato-macros">${[['Proteína', s.p, alvo.p, 'g'], ['Carboidrato', s.c, alvo.c, 'g'], ['Gordura', s.gord, alvo.gord, 'g'], ['Fibra', mi.fib, alvo.fib, 'g'], ['Cálcio', mi.ca, alvo.ca, 'mg'], ['Ferro', mi.fe, alvo.fe, 'mg']].map(([r, v, a, u]) => `<div><span>${r}</span><b class="num">${u === 'mg' && a < 100 ? n1(v) : n0(v)} ${u}</b><span>de ${n0(a)} ${u}</span></div>`).join('')}</div>
      ${mi.semDado.length ? `<p class="pequeno muted" style="margin:8px 0 0">Fibra, cálcio e ferro sem contar: ${esc(mi.semDado.join(', '))}.</p>` : ''}
      <details class="prato-como"><summary class="pequeno">De onde vêm as recomendações</summary><div class="conta-meta">${[['Proteína', `${n0(alvo.p)} g`, '1,6 g por kg de peso, para manter músculo treinando.'], ['Gordura', `${n0(alvo.gord)} g`, `25% das calorias do dia. A OMS sugere não passar de 30% (${n0(s.limite * 0.3 / 9)} g).`], ['Carboidrato', `${n0(alvo.c)} g`, 'O que resta das calorias do dia. Sobe quando você treina.'], ['Fibra', '25 g', 'Mínimo por dia para adultos (OMS).'], ['Cálcio', `${n0(alvo.ca)} mg`, 'Recomendado para a sua idade e sexo (IOM).'], ['Ferro', `${n0(alvo.fe)} mg`, 'Recomendado para a sua idade e sexo (IOM).']].map(([r, v, t]) => `<div class="conta-l"><span><b>${r}</b><span class="pequeno muted">${t}</span></span><b class="num">${v}</b></div>`).join('')}</div>
        <p class="ref">Fibra, cálcio e ferro são estimados pela tabela de alimentos; produtos e calorias que você digitou não entram. O sódio não aparece porque a tabela mede quase tudo sem sal. São valores para pessoas saudáveis. Quem tem doença nos rins ou outra condição deve usar a meta do médico ou nutricionista.</p></details>
      <details class="prato-como"><summary class="pequeno">De onde vem a meta</summary>${contaMeta(s)}
        <p class="ref">É uma estimativa: o gasto real pode variar uns 10% ou mais. Se o peso não mudar como o esperado em 3 ou 4 semanas, ajuste o objetivo. Não substitui nutricionista.</p></details></div>`;
  }
  function contaMeta(s) {
    const rot = ROTINAS[cfg().rotina] || ROTINAS.sentado, obj = OBJETIVOS[cfg().objetivo] || OBJETIVOS.manter, sinal = (x) => `${x < 0 ? '−' : '+'}${n0(Math.abs(x))}`;
    const l = (nome, v, sub, cls = '') => `<div class="conta-l ${cls}"><span><b>${nome}</b><span class="pequeno muted">${sub}</span></span><b class="num">${v}</b></div>`;
    const corte = s.motivo === 'piso' ? `O corte cheio seria de ${n0(-s.pedido)}, mas a meta não fica abaixo do gasto do corpo parado. Com este corte, a conta dá cerca de ${n1(-s.ajuste * 7 / 7700)} kg por semana.` : s.motivo ? 'Pelo seu peso ou idade, o Pace não aplica corte de calorias.' : obj[0];
    return `<div class="conta-meta">
      ${l('Corpo parado', n0(s.repouso), `O que você gastaria deitado o dia todo, só para viver (${s.idade} anos, ${n1(cfg().peso)} kg, ${cfg().altura} cm).`)}
      ${l('Seu dia normal', sinal(s.gasto - s.repouso), `Trabalhar, andar, tarefas de casa. Rotina escolhida: ${rot[0].toLowerCase()}.`)}
      ${l('Gasto em dia sem treino', n0(s.gasto), 'Comendo isso, o peso tende a ficar igual.', 'soma')}
      ${s.ajuste || s.motivo ? l('Seu objetivo', s.ajuste ? sinal(s.ajuste) : '0', corte) : ''}
      ${l('Meta base', n0(s.base), 'Quanto comer em dia sem treino. Quando você treina, as calorias do treino somam ao limite daquele dia.', 'soma')}</div>
      <p class="pequeno muted">A rotina e o objetivo mudam em “Meus dados”. Corpo parado: fórmula de Mifflin-St Jeor.</p>`;
  }
  function cardRegistro() {
    const vistos = new Set(), rep = [];
    for (const r of [...refs()].reverse()) { if (!REFS.includes(r.refeicao) || !r.itens.length) continue; const k = r.itens.map((x) => x.nome).join(', '); if (!vistos.has(k)) { vistos.add(k); rep.push([r.id, k]); } if (rep.length === 3) break; }
    return `<div class="card"><h2>${dia() > hoje() ? 'O que você vai comer?' : 'O que você comeu?'}</h2>
      <textarea id="prato-texto" rows="2" placeholder="Ex.: 2 ovos e um pão; meio-dia, arroz e feijão">${esc(S.pratoTexto || '')}</textarea>
      <div id="prato-sug" class="prato-sug"></div>
      <div id="prato-voz" class="pequeno muted" role="status"></div>
      <div class="prato-botoes tres"><button class="btn" id="prato-falar" data-acao="prato-falar">🎤 Falar</button><button class="btn" data-acao="cod-ler" aria-label="Ler código de barras">${BARRAS} Código</button><button class="btn prim" data-acao="prato-ler">Calcular</button></div>
      ${rep.length ? `<div class="pequeno muted" style="margin:14px 0 6px">Comer de novo</div><div class="prato-rep">${rep.map(([id, k]) => `<button class="btn peq" data-acao="prato-repetir" data-id="${id}"><span>${esc(k)}</span></button>`).join('')}</div>` : ''}
      <details class="prato-mais" data-lembra ${lembra() ? 'open' : ''}><summary>Google, calorias ou rótulo</summary>
        <form id="form-kcal" class="kcal-direto" novalidate><input name="nome" maxlength="80" enterkeyhint="search" placeholder="Ex.: bombom Negresco" aria-label="O que você comeu" autocomplete="off"><button type="button" class="btn" data-acao="google-kcal">🔎 Google</button><input name="kcal" inputmode="decimal" placeholder="Calorias (kcal)" aria-label="Calorias" autocomplete="off"><button class="btn prim">Lançar</button>${cxColar()}</form></details>
      <button class="prato-link" data-acao="produtos">Meus produtos${produtos().length ? ` (${produtos().length})` : ''} ›</button></div>`;
  }
  // "Google, calorias ou rótulo" fica como a pessoa deixou neste aparelho
  const lembra = (v) => { try { if (v != null) localStorage.setItem('pace-prato-mais', v ? '1' : ''); return !!localStorage.getItem('pace-prato-mais'); } catch { return !!v; } };
  document.addEventListener('toggle', (e) => {
    const t = e.target; if (!t.isConnected) return;
    if (t.matches?.('[data-lembra]')) lembra(t.open);
    if (t.matches?.('[data-hist]')) (S.histAberto ||= new Set())[t.open ? 'add' : 'delete'](t.dataset.hist);
  }, true);
  const quandoFoi = (d) => `${diaDe(d) === hoje() ? 'hoje' : diaDe(d) === somarDias(hoje(), -1) ? 'ontem' : diaDe(d) === somarDias(hoje(), 1) ? 'amanhã' : dataCurta(diaDe(d))}, ${horaDe(d)}`;
  // no banco a marcação guarda o fim/início da refeição; na tela, o início/término do jejum
  const nomeMarca = (t) => (t === FIM ? 'Início do jejum' : t === INICIO ? 'Término do jejum' : t || 'Horário marcado');
  const nomeReg = (r) => (r.refeicao === 'marca' ? 'marcado por você' : REFEICOES[r.refeicao]);
  const linhaReg = (rot, r) => `<button class="item prato-item" data-acao="${r.refeicao === 'marca' ? 'jejum-editar' : 'prato-editar'}" data-id="${r.id}"><span class="corpo"><b>${rot}: ${quandoFoi(r.comido_em)}</b><span class="pequeno muted">${esc(nomeReg(r))}</span></span><span class="jejum-ed">Editar</span></button>`;
  // um toque marca a hora de agora; para corrigir, toca no horário
  function marcarAgora(el, tipo, quando = null) {
    if (tipo === INICIO && !inicioAtual()) { toast('Não há jejum em andamento.'); return; }
    if (tipo === FIM && inicioAtual()) { toast(`Já tem um jejum contando desde ${quandoFoi(inicioAtual())}.`); return; }
    const em = quando || new Date().toISOString(), meta = alvoDe(Date.parse(em)).horas;
    comCarga(el, () => gravar(sb.from('corrida_refeicoes').insert({ user_id: S.sessao.user.id, data: diaDe(em), refeicao: 'marca', comido_em: em, itens: [], kcal: 0, texto: tipo }), `Jejum ${tipo === FIM ? 'iniciado' : 'terminado'} às ${horaDe(em)}.${tipo === FIM && meta ? ` Fecha ${dizHoras(meta)} ${quandoFoi(Date.parse(em) + meta * 3600000).replace(', ', ' às ')}.` : ''}`));
  }
  function sheetMarca(r) {
    abrirSheet(`<h3 style="font-size:22px;margin:0 0 12px">${nomeMarca(r.texto)}</h3>
      <form class="form" id="form-jejum" data-id="${r.id}" data-tipo="${r.texto}" novalidate>
      <div class="grade2"><label class="campo">Dia<input type="date" name="dia" value="${diaDe(r.comido_em)}" min="${somarDias(hoje(), -34)}" max="${hoje()}"></label><label class="campo">Hora<input type="time" name="hora" value="${horaDe(r.comido_em)}"></label></div>
      <button class="btn prim">Salvar</button>
      <button type="button" class="btn perigo" data-acao="jejum-apagar" data-id="${r.id}">Apagar</button></form>`);
  }
  function salvarMarca(e) {
    e.preventDefault(); const f = e.target, id = f.dataset.id;
    comCarga(f.querySelector('button.prim'), async () => {
      if (!f.dia.value || !f.hora.value) throw new Error('Preencha o dia e a hora completos.');
      const em = isoDe(f.dia.value, f.hora.value), antes = jejumAtual(refs(), new Date(), 0, cancelados());
      if (Date.parse(em) > Date.now()) throw new Error('Esse horário ainda não chegou. Confira a hora ou o dia.');
      await gravar(sb.from('corrida_refeicoes').update({ data: diaDe(em), comido_em: em }).eq('id', id).eq('user_id', S.sessao.user.id), 'Horário corrigido.');
      fecharSheet();
      const u = jejumAtual(refs(), new Date(), 0, cancelados());
      // início corrigido para antes de um cancelamento: o cancelado é o jejum anterior, não este
      if (u?.cancelado && !antes?.cancelado && String(u.reg.id) === id) { await salvarCancelados(cancelados().map((c) => (Date.parse(c) >= Date.parse(em) ? new Date(Date.parse(em) - 1).toISOString() : c)), 'Horário corrigido.'); }
      if (u?.parado && f.dataset.tipo === FIM && Date.parse(em) < u.desde.getTime() && !antes?.parado) toast(`Salvo. Esse jejum terminou ${quandoFoi(u.ultimo?.ate || u.desde)}, porque há comida anotada depois do início.`);
    });
  }
  // alvo do jejum que começou em 'desde': o horário escolhido, enquanto valer para ele, ou a meta em horas
  const alvoDe = (desde) => { const ate = Date.parse(cfg().jejumAte || ''), h = (ate - desde) / 3600000; return h > 0 && h <= JEJUM_MAX ? { horas: h, ate } : { horas: cfg().jejum ?? 0, ate: null }; };
  const dizHoras = (h) => (Math.abs(h - Math.round(h)) < 1 / 120 ? `${Math.round(h)} horas` : textoHoras(h + 1 / 120));
  const forteEm = (d) => { const t = treinoPrevisto(d); return t && ['tiros', 'limiar', 'longo', 'prova'].includes(t.tipo) ? t.titulo : null; };
  const inicioAtual = () => { const u = jejumAtual(refs(), new Date(), 0, cancelados()); return u && !u.parado && !u.cancelado && !u.semRegistro ? u.desde.getTime() : null; };
  // conta do campo "Até que horas?": do início do jejum (ou de agora) até o horário digitado
  function simular(hhmm) {
    if (!/^\d\d:\d\d$/.test(hhmm || '')) return null;
    const ini = inicioAtual(), desde = ini ?? Date.now(), ate = terminoEm(desde, hhmm), horas = (ate - desde) / 3600000, f = avaliarJejum(horas, cfg().jejum ?? 0, forteEm(diaDe(ate)));
    if (ate <= Date.now()) return { ok: false, texto: `Esse horário já passou. Do início até agora já são ${textoHoras((Date.now() - desde) / 3600000)}.` };
    return { ...f, ate, titulo: `${ini ? `Das ${horaDe(desde)}` : 'Começando agora'} até ${quandoFoi(ate).replace(', ', ' às ')}: ${dizHoras(horas)}` };
  }
  function mostrarSimulacao() {
    const c = document.getElementById('jejum-ate'), o = document.getElementById('jejum-sim'), b = document.getElementById('jejum-usar'); if (!c || !o) return;
    const s = simular(c.value); o.innerHTML = s ? `${s.titulo ? `<b>${s.titulo}</b><br>` : ''}${esc(s.texto)}` : ''; o.hidden = !s; b.disabled = !s?.ok;
  }
  const cancelados = () => cfg().jejumCancelados || [];
  const salvarCancelados = (l, msg) => salvarPerfil({ prato: { ...cfg(), jejumCancelados: l.filter((c) => diaDe(c) >= somarDias(hoje(), -35)) } }, msg);
  function textoJejum() {
    const u = jejumAtual(refs(), new Date(), 0, cancelados()), alvo = u && !u.parado ? alvoDe(u.desde.getTime()) : { horas: 0 }, meta = alvo.horas, j = u && jejumAtual(refs(), new Date(), meta, cancelados());
    const p = 'Para começar, toque em “Iniciar jejum”.';
    if (!j) return { h: '—', t: `Nenhum jejum em andamento. ${p}`, pc: 0, parado: true };
    if (j.parado) {
      const l = j.ultimo?.ate && diaDe(j.ultimo.ate) >= somarDias(hoje(), -1) ? j.ultimo : null, comeu = [...refs()].reverse().find((r) => r.refeicao !== 'marca' && quebraJejum(r) && Date.parse(r.comido_em) <= Date.now());
      const h = comeu ? (Date.now() - Date.parse(comeu.comido_em)) / 3600000 : 0;
      return { h: '—', t: `${l ? `Último jejum: ${textoHoras(l.horas)}, terminou ${quandoFoi(l.ate)}.` : 'Nenhum jejum em andamento.'} ${p}`, pc: 0, parado: true, reg: l && l.regAte.refeicao === 'marca' ? l.regAte : null, comeu: h >= 0.25 && h <= JEJUM_MAX ? comeu : null };
    }
    const quando = quandoFoi(j.desde);
    if (j.cancelado) return { h: '—', t: 'Nenhum jejum em andamento: você cancelou o último. Para começar outro, toque em “Iniciar jejum”.', pc: 0, cancelado: true };
    if (j.semRegistro) return { h: '—', t: `O jejum iniciado ${quando} passou de 36 horas sem término. Anote o que comeu depois ou inicie outro.`, pc: 0, reg: j.reg };
    return { h: textoHoras(j.horas), t: `Em jejum desde ${quando}.${meta ? (j.falta > 0 ? ` Faltam ${textoHoras(j.falta)}.` : ' Meta cumprida.') : ''}`, pc: meta ? Math.min(100, j.horas / meta * 100) : 0, reg: j.reg, fim: j.fim, meta, ate: alvo.ate, ok: meta && !j.falta };
  }
  function cardJejum() {
    const j = textoJejum(), meta = cfg().jejum ?? 0;
    const forte = [hoje(), somarDias(hoje(), 1)].map((d) => [d, treinoPrevisto(d)]).find(([, t]) => t && ['tiros', 'limiar', 'longo', 'prova'].includes(t.tipo));
    return `<div class="card"><h2>Jejum</h2><div class="linha entre"><div class="jejum-num num" id="jejum-h" ${j.ok ? 'style="color:var(--ok)"' : ''}>${j.h}</div>
        <label class="campo jejum-meta">Meta<select id="jejum-meta">${METAS_JEJUM.map((m) => `<option value="${m}" ${m === meta ? 'selected' : ''}>${m ? `${m} horas` : 'Sem meta'}</option>`).join('')}</select></label></div>
      ${j.meta || meta ? `<div class="jejum-barra"><i id="jejum-b" style="width:${j.pc}%"></i></div>` : ''}<p class="pequeno muted" id="jejum-t" style="margin:8px 0 0">${j.t}</p>
      ${j.fim ? `<div class="jejum-fim"><span id="jejum-f">${j.ok ? 'Fechou' : 'Vai fechar'} ${dizHoras(j.meta)}</span><b class="num">${quandoFoi(j.fim).replace(', ', ' às ')}</b></div>` : ''}
      <button class="btn cheio prim" style="margin-top:10px" data-acao="jejum-marcar" data-txt="${inicioAtual() ? INICIO : FIM}">${inicioAtual() ? 'Terminar jejum' : 'Iniciar jejum'}</button>
      ${j.comeu ? `<button class="btn cheio" style="margin-top:8px" data-acao="jejum-desde" data-em="${j.comeu.comido_em}">Já estou em jejum desde ${horaDe(j.comeu.comido_em)} (${esc(REFEICOES[j.comeu.refeicao])})</button>` : ''}
      ${j.reg ? `<div class="lista" style="margin-top:10px">${linhaReg(j.parado ? 'Término do jejum' : 'Início do jejum', j.reg)}</div>${j.parado ? '' : '<button class="btn cheio perigo" style="margin-top:8px" data-acao="jejum-cancelar">Cancelar jejum</button>'}` : ''}
      ${j.cancelado ? '<button class="btn cheio" style="margin-top:8px" data-acao="jejum-retomar">Desfazer cancelamento</button>' : ''}
      <div class="jejum-prog"><label class="campo">Até que horas você quer ir?<input type="time" id="jejum-ate" value="${j.ate ? horaDe(j.ate) : ''}"></label><button class="btn" id="jejum-usar" data-acao="jejum-programar" disabled>Usar</button></div>
      <div id="jejum-sim" class="jejum-sim" role="status" hidden></div>
      ${j.ate ? `<button class="btn peq" style="margin-top:8px" data-acao="jejum-meta-horas">${meta ? `Voltar para a meta de ${meta} horas` : 'Tirar o horário'}</button>` : ''}
      ${!j.ate && meta >= 14 && forte ? `<div class="ajuste">${forte[0] === hoje() ? 'Hoje' : 'Amanhã'} tem treino forte (${esc(forte[1].titulo)}). Nesses dias, vale encurtar o jejum e comer antes ou logo depois.</div>` : ''}
      <p class="ref">O jejum só começa quando você toca em “Iniciar jejum”. Termina no seu toque ou quando você anota comida. Para mudar a hora, toque no horário. Café, chá e chimarrão sem açúcar e água não quebram o jejum. Tontura, tremor ou fraqueza: coma. Quem usa remédio para diabetes ou para baixar a glicose deve falar com o médico antes de jejuar.</p></div>`;
  }
  function cardControleJejum() {
    const meta = cfg().jejum ?? 0, curta = (d) => dataCurta(d).replace(/^[^,]+, /, '');
    const sem = [0, 1, 2, 3].map((k) => { const dias = Array.from({ length: 7 }, (_, i) => somarDias(hoje(), i - 6 - 7 * k)), h = historicoJejum(refs(), dias, diaDe, cancelados()); return { h, nome: k ? `${curta(dias[0])} a ${curta(dias[6])}` : 'Últimos 7 dias', ...resumoJejum(h, meta) }; });
    if (!sem.some((x) => x.dias)) return '<div class="card"><h2>Controle do jejum</h2><p class="muted" style="margin:0">Quando você terminar o primeiro jejum, ele aparece aqui.</p></div>';
    const a = sem[0], topo = Math.max(16, meta, a.maior || 0), antes = sem.slice(1).filter((x) => x.dias), dif = a.cumpridos - sem[1].cumpridos;
    return `<div class="card"><h2>Controle do jejum</h2>
      <p style="margin:0 0 4px"><b class="jejum-dias num">${a.cumpridos}</b> de 7 dias com ${a.alvo} horas ou mais</p>
      <p class="pequeno muted" style="margin:0">${sem[1].dias ? (dif ? `${Math.abs(dif)} ${Math.abs(dif) > 1 ? 'dias' : 'dia'} ${dif > 0 ? 'a mais' : 'a menos'} que nos 7 dias anteriores.` : 'Igual aos 7 dias anteriores.') : 'Nos últimos 7 dias.'}${meta ? '' : ' Escolha uma meta no cartão do jejum para contar por ela.'}</p>
      <div class="prato-macros">${[['Média', a.media], ['Mais longo', a.maior]].map(([r, v]) => `<div><span>${r}</span><b class="num">${v ? textoHoras(v) : '—'}</b></div>`).join('')}<div><span>Jejuns</span><b class="num">${a.dias}</b></div></div>
      <h4 class="mes-sub">Cada jejum (o traço é ${meta ? 'a meta' : 'a marca de 12 horas'})</h4><div class="mes-barras">${a.h.map((x) => `<button class="mes-barra prato-bar" data-acao="jejum-dia" data-dia-jejum="${x.dia}" ${x.horas ? '' : 'disabled'}><span>${dataCurta(x.dia).replace(/ \w+$/, '')}</span><div><i style="width:${(x.horas || 0) / topo * 100}%;${x.horas >= a.alvo ? 'background:var(--ok)' : ''}"></i><u style="left:${a.alvo / topo * 100}%"></u></div><b class="num">${x.horas ? textoHoras(x.horas) : '—'}</b>${x.horas ? `<small class="num">das ${horaDe(x.de)} às ${horaDe(x.ate)}</small>` : ''}</button>`).join('')}</div>
      ${antes.length ? `<h4 class="mes-sub">Semanas anteriores</h4>${antes.map((x) => `<div class="conta-l"><span><b>${x.nome}</b><span class="pequeno muted">média ${textoHoras(x.media)} · mais longo ${textoHoras(x.maior)}</span></span><b class="num">${x.cumpridos} de 7</b></div>`).join('')}` : ''}
      <p class="pequeno muted" style="margin:10px 0 0">O jejum conta no dia em que termina; o que está em andamento entra quando terminar. Toque em um dia para corrigir.</p></div>`;
  }
  function cardDia(s) {
    const plano = planejadas(dia()).sort((a, b) => Date.parse(a.comido_em) - Date.parse(b.comido_em)), futuro = dia() > hoje();
    const l = refs().filter((r) => r.data === dia() && !['treino', 'agua'].includes(r.refeicao)).sort((a, b) => a.comido_em < b.comido_em ? -1 : 1);
    // a mesma refeição fica numa faixa só; cada lançamento é uma linha dela, com o seu horário, e abre para corrigir
    const grupos = [];
    for (const r of l) { const g = r.refeicao !== 'marca' && grupos.find((x) => x[0].refeicao === r.refeicao); if (g) g.push(r); else grupos.push([r]); }
    const nomes = (r) => esc(r.itens.map((x) => x.nome).join(', ')), kcal = (rs) => n0(somar(rs.flatMap((r) => r.itens)).kcal);
    const faixa = (g) => {
      const r = g[0], m = r.refeicao === 'marca';
      if (g.length === 1) return `<button class="item prato-item" data-acao="${m ? 'jejum-editar' : 'prato-editar'}" data-id="${r.id}"><span class="num prato-hora">${horaDe(r.comido_em)}</span><span class="corpo"><b>${m ? esc(nomeMarca(r.texto)) : REFEICOES[r.refeicao]}</b><span class="pequeno muted">${m ? 'toque para editar ou apagar' : nomes(r)}</span></span>${m ? '' : `<b class="num">${kcal(g)}</b>`}</button>`;
      return `<div class="item prato-item prato-faixa"><div class="faixa-topo"><b>${REFEICOES[r.refeicao]}</b><b class="num">${kcal(g)}</b></div>${g.map((x) => `<button class="faixa-l" data-acao="prato-editar" data-id="${x.id}"><span class="num prato-hora">${horaDe(x.comido_em)}</span><span class="corpo pequeno muted">${nomes(x)}</span><span class="num pequeno muted">${kcal([x])}</span></button>`).join('')}</div>`;
    };
    return `<div class="card"><h2>${dia() === hoje() ? 'Hoje' : dataCurta(dia())}</h2><div class="lista">
      ${grupos.map(faixa).join('')}
      ${(s?.treinos || []).map((t) => `<div class="item prato-item"><span class="prato-hora">🏃</span><span class="corpo"><b>${esc(t.nome)}</b><span class="pequeno muted">${t.fonte === 'relógio' ? 'calorias do relógio' : t.fonte}</span></span><b class="num" style="color:var(--ok)">+${n0(t.kcal)}</b>${t.id ? `<button class="btn peq" data-acao="prato-apagar" data-id="${t.id}" aria-label="Apagar atividade">✕</button>` : ''}</div>`).join('')}
      ${plano.map((r) => { const passou = chegou(r.comido_em); return `<div class="plano"><button class="item prato-item" data-acao="prato-editar" data-id="${r.id}"><span class="num prato-hora">${horaDe(r.comido_em)}</span><span class="corpo"><b>${REFEICOES[r.refeicao]}</b><span class="chip" style="--c:var(--info)">planejado</span><span class="pequeno muted">${esc(r.itens.map((x) => x.nome).join(', '))}</span></span><b class="num muted">${n0(somar(r.itens).kcal)}</b></button>
        ${futuro ? '' : `<div class="plano-bt">${dia() === hoje() ? `<button class="btn peq" data-acao="plano-comi" data-id="${r.id}" data-agora="1">Comi agora</button>` : ''}${passou ? `<button class="btn peq" data-acao="plano-comi" data-id="${r.id}">Comi às ${horaDe(r.comido_em)}</button>` : ''}</div>`}</div>`; }).join('')}
      ${plano.length && !futuro ? '<p class="pequeno muted" style="margin:2px 0 0">O planejado só entra nas calorias e no jejum quando você confirmar.</p>' : ''}
      ${!l.length && !plano.length && !s?.treinos.length ? `<div class="vazio">Nada ${futuro ? 'planejado' : 'anotado'} neste dia.</div>` : ''}</div>
      ${s && !futuro ? '<div class="acoes"><button class="btn peq" data-acao="prato-atividade">+ Outra atividade física</button></div>' : ''}</div>`;
  }
  // ---------- água ----------
  const agua = (d) => aguaDoDia(d, cfg(), refs(), dados());
  function cardAgua() {
    const a = agua(dia()), h = dia() === hoje(), ok = a.total >= a.meta, pc = Math.min(100, a.total / a.meta * 100), copos = Math.ceil(a.falta / 400);
    const frase = a.total > a.meta + 1500 ? 'Bem acima da meta. Não precisa beber mais por obrigação; siga a sede.' : ok ? 'Meta batida.' : `Faltam <b>${textoMl(a.falta)}</b>${h ? `: ${copos > 1 ? `cerca de ${copos} copos` : 'um copo'} de 400 ml` : ''}.`;
    return `<div class="card"><h2>Hidratação</h2>
      <div class="agua-topo"><b class="jejum-num num" ${ok ? 'style="color:var(--ok)"' : ''}>${a.total ? textoMl(a.total) : '0 ml'}</b><span class="muted">de ${textoMl(a.meta)}</span></div>
      <div class="jejum-barra agua-barra" role="img" aria-label="${n0(pc)}% da meta de água"><i style="width:${pc}%${ok ? ';background:var(--ok)' : ''}"></i></div>
      <p class="pequeno muted" style="margin:8px 0 0">${frase}</p>
      <div class="prato-botoes">${[400, 500].map((m) => `<button class="btn" data-acao="agua-somar" data-ml="${m}">+ ${m} ml</button>`).join('')}</div>
      <form class="jejum-prog agua-outro" id="form-agua" novalidate><label class="campo">Outra quantidade (ml)<input name="ml" inputmode="decimal" placeholder="Ex.: 300" autocomplete="off"></label><button class="btn">Somar</button></form>
      ${a.regs.length ? `<div class="agua-regs">${a.regs.map((r) => `<button class="btn peq" data-acao="agua-editar" data-id="${r.id}" aria-label="Editar ${r.ml} ml das ${horaDe(r.em)}"><span class="muted num">${horaDe(r.em)}</span> <b class="num">${n0(r.ml)} ml</b></button>`).join('')}</div><p class="pequeno muted" style="margin:6px 0 0">Toque em um lançamento para corrigir ou apagar.</p>` : ''}
      ${a.nasRefeicoes ? `<p class="pequeno muted" style="margin:6px 0 0">Já conta ${textoMl(a.nasRefeicoes)} de água, café, chá ou chimarrão anotados nas refeições.</p>` : ''}
      <details class="prato-como"><summary class="pequeno">De onde vem a meta</summary><div class="conta-meta">
        <div class="conta-l"><span><b>${cfg().aguaMeta ? 'Meta escolhida por você' : 'Seu dia normal'}</b><span class="pequeno muted">${cfg().aguaMeta ? `Pelo seu peso, o Pace sugere ${textoMl(aguaIdeal(cfg()))}.` : `35 ml por kg (${n1(cfg().peso)} kg), descontando os 20% que costumam vir da comida.`}</span></span><b class="num">${textoMl(a.base)}</b></div>
        <div class="conta-l"><span><b>Treino do dia</b><span class="pequeno muted">${a.treino ? 'Pelo tempo de treino e pela temperatura.' : 'Entra sozinho quando o treino chega: de 400 a 800 ml por hora, mais no calor.'}</span></span><b class="num">+${textoMl(a.treino)}</b></div>
        <div class="conta-l soma"><span><b>Meta do dia</b></span><b class="num">${textoMl(a.meta)}</b></div></div>
        <button class="btn peq" data-acao="agua-meta">Mudar a meta</button>
        <p class="ref">É uma estimativa: a necessidade muda com o calor e com o suor de cada um. Referências: EFSA (2010), água para adultos; ACSM (2007), reposição no exercício; os 35 ml por kg são uma regra prática de nutrição. Urina clara é bom sinal; escura, beba mais. Espalhe ao longo do dia. Vômito, diarreia ou remédio que dá enjoo aumentam o risco de desidratar. Quem tem problema de coração ou de rim, ou toma diurético, deve seguir a meta do médico.</p></details></div>`;
  }
  function cardControleAgua() {
    const curta = (d) => dataCurta(d).replace(/^[^,]+, /, ''), aberto = fechados()[hoje()] ? null : hoje();
    const sem = [0, 1, 2, 3].map((k) => { const v = Array.from({ length: 7 }, (_, i) => agua(somarDias(hoje(), i - 6 - 7 * k))); return { v, nome: `${curta(v[0].dia)} a ${curta(v[6].dia)}`, ...resumoAgua(v, aberto) }; });
    if (!sem.some((x) => x.dias)) return '<div class="card"><h2>Controle da hidratação</h2><p class="muted" style="margin:0">Lance a primeira água e o controle dos dias aparece aqui.</p></div>';
    const a = sem[0], topo = Math.max(...a.v.map((x) => Math.max(x.meta, x.anotou ? x.total : 0))), antes = sem.slice(1).filter((x) => x.dias);
    return `<div class="card"><h2>Controle da hidratação</h2>
      <p style="margin:0"><b class="jejum-dias num">${a.cumpridos}</b> de 7 dias com a meta batida</p>
      <div class="prato-macros">${[['Média por dia', a.media], ['Maior dia', a.maior]].map(([r, v]) => `<div><span>${r}</span><b class="num">${v ? textoMl(v) : '—'}</b></div>`).join('')}<div><span>Dias anotados</span><b class="num">${a.dias}</b></div></div>
      <h4 class="mes-sub">Água em 7 dias (o traço é a meta do dia)</h4><div class="mes-barras">${a.v.map((x) => `<button class="mes-barra prato-bar" data-acao="prato-dia" data-dia-prato="${x.dia}"><span>${dataCurta(x.dia).replace(/ \w+$/, '')}</span><div><i style="width:${x.anotou ? x.total / topo * 100 : 0}%;background:var(--${x.total >= x.meta ? 'ok' : 'info'})"></i><u style="left:${x.meta / topo * 100}%"></u></div><b class="num">${x.anotou ? textoMl(x.total) : '—'}</b></button>`).join('')}</div>
      ${antes.length ? `<h4 class="mes-sub">Semanas anteriores</h4>${antes.map((x) => `<div class="conta-l"><span><b>${x.nome}</b><span class="pequeno muted">média ${textoMl(x.media)} em ${x.dias} ${x.dias > 1 ? 'dias anotados' : 'dia anotado'}</span></span><b class="num">${x.cumpridos} de 7</b></div>`).join('')}` : ''}
      <p class="pequeno muted" style="margin:10px 0 0">${aberto ? 'O dia de hoje só entra na média depois de fechado ou amanhã. ' : ''}Toque em um dia para abrir e corrigir.</p></div>`;
  }
  function feedbackAgua(d) {
    const a = agua(d), f = avaliarAgua(a);
    return `<h4 class="mes-sub">Hidratação</h4>${f ? `<div class="fecha" style="--c:${COR_F[f.nivel]}"><b class="fecha-t">${f.titulo}</b><p>${f.texto}</p></div><div class="conta-l"><span>Bebeu</span><b class="num">${textoMl(a.total)} de ${textoMl(a.meta)}</b></div>` : '<p class="pequeno muted" style="margin:0">Nenhuma água anotada neste dia.</p>'}`;
  }
  // aceita 300, 1.500, 1,5 (litros)
  function lerMl(t) {
    const x = String(t ?? '').trim(), v = numero(/^\d{1,2}\.\d{3}$/.test(x) ? x.replace('.', '') : x), ml = Math.round(v > 0 && v <= 5 ? v * 1000 : v);
    if (!(ml >= 30 && ml <= 3000)) throw new Error('Digite a quantidade em ml, de 30 a 3000.');
    return ml;
  }
  const itensAgua = (ml) => [{ id: 'e28', nome: 'Água', g: ml, kcal: 0, p: 0, c: 0, gord: 0 }];
  function somarAgua(el, valor) {
    comCarga(el, async () => {
      const ml = lerMl(valor), h = dia() === hoje(), em = h ? new Date().toISOString() : isoDe(dia(), '12:00');
      await gravar(sb.from('corrida_refeicoes').insert({ user_id: S.sessao.user.id, data: dia(), refeicao: 'agua', comido_em: em, itens: itensAgua(ml), kcal: 0, texto: null }));
      const a = agua(dia());
      if (h && aguaUltimaHora(a.regs, Date.now()) > 1500) toast('Mais de 1,5 L em uma hora é muito. Espere um pouco e espalhe o resto pelo dia.', true);
      else toast(`+${n0(ml)} ml. ${a.falta ? `Faltam ${textoMl(a.falta)}.` : 'Meta batida!'}`);
    });
  }
  function sheetAgua(r) {
    abrirSheet(`<h3 style="font-size:22px;margin:0 0 12px">Água</h3><form class="form" id="form-agua-reg" data-id="${r.id}" novalidate>
      <div class="grade2"><label class="campo">Quantidade (ml)<input name="ml" inputmode="decimal" value="${r.itens.reduce((s, x) => s + (Number(x.g) || 0), 0)}"></label><label class="campo">Hora<input type="time" name="hora" value="${horaDe(r.comido_em)}"></label></div>
      <button class="btn prim">Salvar</button><button type="button" class="btn perigo" data-acao="prato-apagar" data-id="${r.id}">Apagar</button></form>`);
  }
  function salvarAgua(e) {
    e.preventDefault(); const f = e.target, r = refs().find((x) => String(x.id) === f.dataset.id);
    comCarga(f.querySelector('button.prim'), async () => {
      const ml = lerMl(f.ml.value); if (!f.hora.value) throw new Error('Preencha a hora.');
      const em = f.hora.value === horaDe(r.comido_em) ? r.comido_em : isoDe(r.data, f.hora.value); if (Date.parse(em) > Date.now()) throw new Error('Esse horário ainda não chegou.');
      await gravar(sb.from('corrida_refeicoes').update({ itens: itensAgua(ml), comido_em: em }).eq('id', r.id).eq('user_id', S.sessao.user.id), 'Água corrigida.'); fecharSheet();
    });
  }
  function salvarMetaAgua(e) {
    e.preventDefault(); const f = e.target;
    comCarga(f.querySelector('button.prim'), async () => {
      const t = f.ml.value.trim(); let v = null;
      if (t) { v = numero(/^\d\.\d{3}$/.test(t) ? t.replace('.', '') : t); v = Math.round(v <= 5 ? v * 1000 : v); if (!(v >= AGUA_MIN && v <= AGUA_MAX)) throw new Error('Escolha uma meta de 1 a 5 litros.'); }
      await salvarPerfil({ prato: { ...cfg(), aguaMeta: v } }, v ? `Meta de água: ${textoMl(v)}, mais o treino.` : 'Voltou para a meta sugerida.'); fecharSheet();
    });
  }
  const fechados = () => cfg().fechados || {};
  const COR_F = { bom: 'var(--ok)', ok: 'var(--ok)', atencao: 'var(--alerta)', pouco: 'var(--alerta)', acima: 'var(--erro)' };
  function feedbackDia(s) {
    const f = fechamento(s); if (!f) return '<p class="muted">Não há refeição anotada neste dia.</p>';
    const alvoP = 1.6 * cfg().peso, seg = treinoPrevisto(somarDias(dia(), 1)), forte = seg && ['tiros', 'limiar', 'longo', 'prova'].includes(seg.tipo);
    const l = (a, b) => `<div class="conta-l"><span>${a}</span><b class="num">${b}</b></div>`;
    return `<div class="fecha" style="--c:${COR_F[f.nivel]}"><b class="fecha-t">${f.titulo}</b><p>${f.texto}</p></div>
      ${l('Comeu', `${n0(s.comido)} kcal`)}${l('Limite do dia', `${n0(s.limite)} kcal`)}${l(s.treino ? 'Gastou, com o treino' : 'Gastou', `${n0(s.gastoTotal)} kcal`)}${l(f.dif < 0 ? 'Comeu a menos do que gastou' : 'Comeu a mais do que gastou', `${n0(Math.abs(f.dif))} kcal`)}
      ${f.nivel !== 'pouco' && f.gramas >= 10 ? `<p class="pequeno muted">Isso equivale a cerca de ${f.gramas} g de peso ${f.dif < 0 ? 'a menos' : 'a mais'}. A balança de amanhã pode mostrar outra coisa, por causa da água e do sal. O que vale é a média da semana.</p>` : ''}
      <p class="pequeno">${s.p >= alvoP * 0.9 ? `<b>Proteína boa:</b> ${n0(s.p)} g de ${n0(alvoP)} g.` : `<b>Proteína abaixo:</b> ${n0(s.p)} g de ${n0(alvoP)} g. Ela ajuda a perder gordura sem perder músculo.`}</p>
      ${forte && ['pouco', 'ok'].includes(f.nivel) && s.resta > 200 ? `<div class="ajuste">${dia() === hoje() ? 'Amanhã' : 'No dia seguinte'} tem treino forte (${esc(seg.titulo)}). Com a comida abaixo do limite, ele pode render menos.</div>` : ''}`;
  }
  // dias com comida anotada, do mais novo para o mais antigo; só hoje fica de fora quando está aberto, porque já tem o quadro Hoje
  function cardHistorico(ok) {
    const por = {};
    for (const r of refs()) if (REFS.includes(r.refeicao) && !(r.data === hoje() && dia() === hoje())) (por[r.data] ||= []).push(r);
    const dias = Object.keys(por).sort().reverse(), n = S.pratoHist || 7;
    if (!dias.length) return '';
    const vis = dias.slice(0, n).map((d) => ({ d, l: por[d].sort((a, b) => (a.comido_em < b.comido_em ? -1 : 1)), kcal: somar(por[d].flatMap((r) => r.itens)).kcal, lim: ok ? saldo(d).limite : null }));
    const topo = Math.max(...vis.map((x) => Math.max(x.kcal, x.lim || 0)), 1), sem = vis.filter((x) => x.d >= somarDias(hoje(), -7) && diaCompleto(x.l)), dentro = sem.filter((x) => x.kcal <= x.lim).length;
    return `<div class="card"><h2>Dias anteriores</h2>
      ${sem.length > 1 ? `<p class="hist-res">Na última semana, média de <b>${n0(sem.reduce((t, x) => t + x.kcal, 0) / sem.length)}</b> kcal por dia${ok ? ` e <b>${dentro} de ${sem.length}</b> dias dentro do limite` : ''}.</p>` : ''}
      <div class="hist">${vis.map(({ d, l, kcal, lim }) => { const passou = lim && kcal > lim; return `<details data-hist="${d}" ${S.histAberto?.has(d) ? 'open' : ''}><summary><span>${d === hoje() ? 'Hoje' : d === somarDias(hoje(), -1) ? 'Ontem' : d < somarDias(hoje(), -7) ? `${d.slice(8)}/${d.slice(5, 7)}` : dataCurta(d).replace(/ \w+$/, '')}</span><span class="hist-b"><i style="width:${kcal / topo * 100}%;${passou ? 'background:var(--erro)' : ''}"></i>${lim ? `<u style="left:${lim / topo * 100}%"></u>` : ''}</span><b class="num">${n0(kcal)}</b></summary>
        ${lim ? `<p class="pequeno muted">${passou ? `${n0(kcal - lim)} acima` : `${n0(lim - kcal)} abaixo`} do limite de ${n0(lim)} kcal</p>` : ''}
        ${l.map((r) => `<div class="hist-l"><button class="hist-ref" data-acao="prato-editar" data-id="${r.id}"><b>${REFEICOES[r.refeicao]}</b> <span class="num">${horaDe(r.comido_em)} · ${n0(somar(r.itens).kcal)} kcal</span><span>${esc(r.itens.map((x) => x.nome).join(', '))}</span></button><button class="btn peq" data-acao="prato-repetir" data-id="${r.id}" aria-label="Comer de novo: ${esc(REFEICOES[r.refeicao])}">Repetir</button></div>`).join('')}
        ${d === dia() ? '' : `<button class="prato-link" data-acao="prato-dia" data-dia-prato="${d}">Abrir este dia ›</button>`}</details>`; }).join('')}</div>
      <p class="pequeno muted" style="margin:10px 0 0">${ok ? 'O traço é o limite do dia. ' : ''}Toque no dia para ver as refeições.</p>${dias.length > n ? '<button class="prato-link" data-acao="hist-mais">Ver mais dias ›</button>' : ''}</div>`;
  }
  function cardFechar(s) {
    const h = dia() === hoje();
    if (!fechados()[dia()]) return s.refeicoes || agua(dia()).regs.length ? `<div class="card"><h2>Fechamento do dia</h2><p class="muted" style="margin:0 0 12px">${h ? 'Não vai comer nem beber mais nada hoje?' : 'Já anotou tudo deste dia?'} Feche o dia e veja como foi.</p><button class="btn prim cheio" data-acao="dia-fechar">Fechar o dia</button></div>` : '';
    return `<div class="card"><h2>Dia fechado</h2>${feedbackDia(s)}${feedbackAgua(dia())}<button class="btn peq" style="margin-top:10px" data-acao="dia-reabrir">Reabrir o dia</button></div>`;
  }
  function cardProjecao(s) {
    const dias = Array.from({ length: 7 }, (_, i) => ({ dia: somarDias(hoje(), i - 6) })).map((d) => ({ ...d, ...saldo(d.dia) }));
    const c = costumaDepois(refs(), hoje(), new Date()), fechou = !!fechados()[hoje()], t = tendencia(dias.slice(0, fechou ? 7 : 6), refs(), fechados());
    const fim = c.kcal != null ? s.comido + c.kcal : null, dif = fim != null ? s.limite - fim : 0;
    return `<div class="card"><h2>Projeção</h2>
      <p style="margin:0 0 6px">${fechou ? `Dia fechado com <b>${n0(s.comido)}</b> kcal.` : fim == null ? `Com mais ${3 - c.dias} dia(s) bem anotado(s), o Pace passa a prever como o dia deve fechar.` : `No seu costume, ${dia() === hoje() ? 'o dia' : 'hoje'} fecha perto de <b>${n0(fim)}</b> kcal, ${Math.abs(dif) < 75 ? 'bem no limite' : dif > 0 ? `${n0(dif)} abaixo do limite` : `<b style="color:var(--erro)">${n0(-dif)} acima</b> do limite`}.`}</p>
      <p class="pequeno muted" style="margin:0">${t.kgSemana == null ? 'A tendência de peso aparece depois de 3 dias completos na semana.' : Math.abs(t.kgSemana) < 0.05 ? `Média dos ${t.dias} dias completos: perto do gasto, peso estável.` : `Média dos ${t.dias} dias completos: ${n0(Math.abs(t.media))} kcal ${t.media < 0 ? 'abaixo' : 'acima'} do gasto por dia. Nesse ritmo, cerca de ${Math.abs(t.kgSemana).toLocaleString('pt-BR')} kg ${t.media < 0 ? 'a menos' : 'a mais'} por semana.`}</p></div>`;
  }
  function formDados() {
    const c = cfg(), op = (o, v) => Object.entries(o).map(([k, [t]]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('');
    return `<form class="form" id="form-prato"><div class="grade2">
        <label class="campo">Nascimento<input type="date" name="nasc" required value="${esc(c.nasc || '')}"></label>
        <label class="campo">Sexo (para a fórmula)<select name="sexo" required><option value="">Escolha</option><option value="m" ${c.sexo === 'm' ? 'selected' : ''}>Masculino</option><option value="f" ${c.sexo === 'f' ? 'selected' : ''}>Feminino</option></select></label>
        <label class="campo">Peso (kg)<input name="peso" inputmode="decimal" required value="${c.peso ? String(c.peso).replace('.', ',') : ''}"></label>
        <label class="campo">Altura (cm)<input name="altura" inputmode="numeric" required value="${c.altura || ''}"></label></div>
      <label class="campo">Seu dia, sem contar o treino<select name="rotina">${op(ROTINAS, c.rotina || 'misto')}</select></label>
      <label class="campo">Objetivo<select name="objetivo">${op(OBJETIVOS, c.objetivo || 'manter')}</select></label>
      <button class="btn prim">Salvar</button></form>`;
  }
  // no PC, cada .pc-col é uma coluna, por assunto: comida, comida, água, jejum; no celular elas somem e vale a ordem dada em styles.css
  const bloco = (n, html) => (html ? `<div class="o${n}">${html}</div>` : '');
  function tela() {
    const ok = completo(cfg()), s = ok ? saldo(dia()) : null, h = dia() === hoje(), passou = dia() <= hoje(); // dia anterior mostra os mesmos quadros de hoje
    return `<header class="topo"><div><h1>Prato</h1><div class="sub">${h ? 'Hoje' : `${dia() === somarDias(hoje(), 1) ? 'Amanhã, ' : ''}${dataCurta(dia())}`}</div></div><div class="linha" style="gap:6px">
        <button class="btn peq" data-acao="prato-dia" data-dia-prato="${somarDias(dia(), -1)}" aria-label="Dia anterior" ${dia() <= somarDias(hoje(), -34) ? 'disabled' : ''}>‹</button><button class="btn peq" data-acao="prato-dia" data-dia-prato="${somarDias(dia(), 1)}" aria-label="Dia seguinte" ${dia() >= somarDias(hoje(), DIAS_FRENTE) ? 'disabled' : ''}>›</button>${ok ? '<button class="btn peq" data-acao="prato-dados">Meus dados</button>' : ''}</div></header>
    <main class="tela-prato${passou ? '' : ' dois'}">${S.pratoErro ? '<div class="ajuste">Não consegui abrir as suas refeições. Verifique a internet e abra o Pace de novo.</div>' : ''}${h ? '' : `<div class="ajuste linha entre outro-dia"><span>Você está vendo <b>${dia() === somarDias(hoje(), -1) ? 'ontem' : dia() === somarDias(hoje(), 1) ? 'amanhã' : 'outro dia'}</b>, ${dataCurta(dia())}.</span><button class="btn peq" data-acao="prato-dia" data-dia-prato="${hoje()}">Voltar para hoje</button></div>`}
      <div class="pc-col"><div class="o1">${ok ? cardSaldo(s) : `<div class="card"><h2>Seus dados</h2><p class="muted pequeno" style="margin:0 0 12px">Para calcular quanto o seu corpo gasta por dia.</p>${formDados()}</div>`}</div>${bloco(6, ok && passou ? cardProjecao(saldo(hoje())) : '')}${bloco(5, ok && dia() <= hoje() ? cardFechar(s) : '')}</div>
      <div class="pc-col">${bloco(4, cardDia(s))}${bloco(2, cardRegistro())}${dia() <= hoje() ? bloco(8, cardHistorico(ok)) : ''}</div>
      <div class="pc-col">${dia() > hoje() ? bloco(8, cardHistorico(ok)) : ''}${bloco(9, ok && dia() <= hoje() ? cardAgua() : '')}${bloco(10, ok && passou ? cardControleAgua() : '')}</div>
      ${passou ? `<div class="pc-col larga">${bloco(3, cardJejum())}${bloco(7, cardControleJejum())}</div>` : ''}
      <p class="ref">Calorias: TACO, 4ª edição (NEPA/UNICAMP, 2011). Medidas caseiras: IBGE, POF 2008-2009, com a correspondência do projeto taco-br-mcp. Itens marcados como “estimativa” não estão na TACO e usam uma média aproximada. Busca na internet: <a href="https://br.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a>, base aberta (licença ODbL). Por enquanto, só você vê esta aba.</p></main>`;
  }

  // ---------- conferência ----------
  function horarioPadrao(ref) {
    const ult = [...refs()].reverse().find((r) => r.refeicao === ref);
    return ult ? horaDe(ult.comido_em) : HORA_TIPICA[ref];
  }
  function montar(g) {
    const agora = new Date(), hAgora = horaDe(agora), min = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));
    const refeicao = g.refeicao || refeicaoDaHora(g.hora || (dia() === hoje() && !rev?.amanha ? hAgora : '12:30'));
    const amanha = rev?.adiante > 0 && dia() === hoje(), plano = !!rev?.amanha;
    let hora = g.hora || (g.refeicao || dia() !== hoje() || plano ? horarioPadrao(refeicao) : hAgora), data = amanha ? somarDias(hoje(), rev.adiante) : dia();
    if (data === hoje() && !plano && min(hora) > min(hAgora) + 10) { if (!g.hora && min(hora) - min(hAgora) <= 180) hora = hAgora; else data = somarDias(data, -1); }
    return { refeicao, data, hora, conferir: !g.hora, itens: g.itens, desconhecidos: g.desconhecidos || [] };
  }
  const txtQ = (v) => (v == null ? '' : String(Math.round(v * 1000) / 1000).replace('.', ','));
  // "= 90 g" embaixo do nome quando a quantidade está em unidades, colheres, litros...
  const equivale = (x, un) => (un === 'g' || un === 'ml' || !(x.g > 0) ? '' : `= ${n1(x.g)} ${medidasDe(x, produtos()).find(([, , g]) => g === 1)[0]}`);
  const linhaItem = (x, g, i) => { const u = quantidadeDe(x, produtos()); return `<div class="pr-item"><div class="pr-nome"><button type="button" class="pr-troca" data-acao="pr-trocar" data-p="${g},${i}" aria-label="Trocar ${esc(x.nome)}"><b>${esc(x.nome)}</b><span>trocar</span></button><span class="pr-eq" data-pr-eq="${g},${i}">${equivale(x, u.un)}</span>${x.padrao ? '<span class="chip" style="--c:var(--alerta)">porção padrão</span>' : ''}${x.est ? '<span class="chip" style="--c:var(--info)">estimativa</span>' : ''}</div>
    <div class="pr-q"><input inputmode="decimal" data-pr-g="${g},${i}" value="${txtQ(u.q)}" placeholder="—" aria-label="Quantidade de ${esc(x.nome)}"><select data-pr-un="${g},${i}" aria-label="Unidade de ${esc(x.nome)}">${u.l.map(([k, nome]) => `<option value="${k}" ${k === u.un ? 'selected' : ''}>${nome}</option>`).join('')}</select></div><label class="pr-g"><input inputmode="decimal" data-pr-k="${g},${i}" value="${Math.round(x.kcal)}" aria-label="Calorias de ${esc(x.nome)}"><span>kcal</span></label><button type="button" class="btn peq" data-acao="pr-tirar" data-p="${g},${i}" aria-label="Tirar ${esc(x.nome)}">✕</button></div><div class="pr-troca-cx" data-troca="${g},${i}" hidden></div>`; };
  function conferir(topo) {
    const p = $sheet.querySelector('.painel'), y = topo ? 0 : p?.scrollTop || 0;
    abrirSheet(`<h3 style="font-size:22px;margin:0">Confira e salve</h3><p class="muted pequeno" style="margin:4px 0 0">Corrija a quantidade, a unidade ou as calorias. As calorias que você digitar ficam como estão.</p>
      ${rev.grupos.map((g, gi) => `<div class="card pr-grupo"><div class="pr-topo"><label class="campo">Refeição<select data-pr="${gi},refeicao">${REFS.map((k) => `<option value="${k}" ${k === g.refeicao ? 'selected' : ''}>${REFEICOES[k]}</option>`).join('')}</select></label>
        <label class="campo">Dia<input type="date" data-pr="${gi},data" value="${g.data}" max="${somarDias(hoje(), DIAS_FRENTE)}"></label><label class="campo">Hora<input type="time" data-pr="${gi},hora" value="${g.hora}"></label></div>
        <p class="plano-aviso" data-pr-plano="${gi}" hidden>Esse horário ainda não chegou: vai ficar como <b>planejado</b>. Quando comer, toque em “Comi agora”.</p>
        ${g.conferir ? '<p class="pequeno pr-semhora" style="margin:6px 0 0;color:var(--alerta)">Você não disse a hora. Confira, porque um jejum em andamento termina nela.</p>' : ''}
        ${g.itens.map((x, i) => linhaItem(x, gi, i)).join('')}
        ${g.desconhecidos.map((d, i) => `<div class="pr-desc"><b>Não reconheci “${esc(d.termo)}”</b><div class="pequeno muted">Se sabe as calorias, digite aqui. Ou escolha uma opção abaixo. O Pace lembra na próxima vez.</div>
          <div class="linha" style="margin:8px 0"><input inputmode="decimal" data-pr-kcal="${gi},${i}" placeholder="kcal" aria-label="Calorias de ${esc(d.termo)}"><button type="button" class="btn peq" data-acao="pr-kcal" data-p="${gi},${i}">Usar</button><button type="button" class="btn peq" data-acao="pr-ignorar" data-p="${gi},${i}">Ignorar</button></div><input data-pr-busca="${gi},${i}" value="${esc(d.termo)}" placeholder="Buscar alimento" aria-label="Buscar alimento para ${esc(d.termo)}"><div class="pr-res">${opcoes(d.termo, `${gi},${i}`)}</div></div>`).join('')}
        <div class="pr-add"><input data-pr-busca="${gi},n" placeholder="+ Adicionar alimento" aria-label="Adicionar alimento"><button type="button" class="btn" data-acao="cod-ler" data-p="${gi},n" aria-label="Adicionar pelo código de barras">${BARRAS}</button><div class="pr-res"></div></div>
        <div class="linha entre" style="margin-top:12px"><span class="muted">Total</span><b class="num" style="font-size:20px" data-pr-t="${gi}">${n0(somar(g.itens).kcal)} kcal</b></div></div>`).join('')}
      <button class="btn prim cheio" style="margin-top:14px" data-acao="pr-salvar">Salvar</button>${rev.id ? `<button class="btn cheio perigo" style="margin-top:8px" data-acao="prato-apagar" data-id="${rev.id}">Apagar refeição</button>` : ''}`);
    $sheet.querySelector('.painel').scrollTop = y; pintarPlano(); webSozinho();
  }
  function pintarPlano() {
    const f = rev.grupos.map((g) => !chegou(isoDe(g.data, g.hora))), b = $sheet.querySelector('[data-acao="pr-salvar"]');
    f.forEach((x, i) => { const p = $sheet.querySelector(`[data-pr-plano="${i}"]`); if (p) p.hidden = !x; });
    if (b) b.textContent = f.length && f.every(Boolean) ? 'Salvar como planejado' : 'Salvar';
  }
  const caminhos = (p, web) => `<div class="pr-fora"><button type="button" class="btn peq" data-acao="cod-ler" data-p="${p}">${BARRAS} Código de barras</button><button type="button" class="btn peq" data-acao="pr-web" data-p="${p}">🔎 ${web}</button><button type="button" class="prato-link" data-acao="pr-novo" data-p="${p}">Digitar o rótulo</button><button type="button" class="prato-link" data-acao="pr-google">Ver no Google ↗</button></div>`;
  // resultados da busca: produtos da pessoa, tabela e, no fim, os caminhos para o que não está nela
  function opcoes(q, p) {
    if (q.trim().length < 2) return '';
    const meus = buscarProdutos(produtos(), q).slice(0, 4), tab = buscarAlimento(q, 8);
    return meus.map((x) => `<button type="button" class="btn peq" data-acao="pr-meu" data-p="${p}" data-prod="${x.id}">${esc(x.nome)} <span class="muted">seu · ${n0(x.kcal)} kcal em ${n1(x.porcao)} g/ml</span></button>`).join('')
      + tab.map((a) => { const o = outroNome(a, q); return `<button type="button" class="btn peq" data-acao="pr-usar" data-p="${p}" data-al="${a.id}"><span>${esc(a.nome)}${o ? ` <span class="muted">(${esc(o)})</span>` : ''}</span> <span class="muted">${n0(a.k)} kcal/100 g</span></button>`; }).join('')
      + (meus.length || tab.length ? '' : '<span class="pequeno muted" data-sem-tabela>Não está na tabela.</span>')
      + caminhos(p, 'Buscar na internet');
  }
  // Open Food Facts: base aberta de rótulos, consultada direto do aparelho. A busca antiga (cgi/search.pl) e os filtros por país recusam quem não tem conta lá.
  const web = {}, webCache = new Map(); let relogioWeb = 0; // web[para] = resultados na tela; o que já respondeu não é pedido de novo
  const CAMPOS = 'fields=code,product_name,product_name_pt,brands,serving_quantity,product_quantity,product_quantity_unit,nutriments&app_name=PaceTreinos';
  async function buscarNaInternet(q) {
    const campos = CAMPOS, cod = q.replace(/\s/g, '');
    const pega = async (url) => { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); if (r.status === 404) return []; if (!r.ok) throw new Error(`HTTP ${r.status}`); return lerOFF(await r.json()); };
    if (/^\d{8,14}$/.test(cod)) return pega(`https://world.openfoodfacts.org/api/v2/product/${cod}.json?${campos}`);
    // a busca exige todas as palavras; sem resultado, tenta de novo sem a última (quase sempre a marca)
    const busca = (t) => pega(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(t.replace(/[^\p{L}\p{N} ]+/gu, ' ').trim())}&page_size=30&${campos}`), ps = q.trim().split(/\s+/), l = await busca(q);
    return l.length || ps.length < 3 ? l : busca(ps.slice(0, -1).join(' '));
  }
  async function abrirWeb(caixa) {
    const campo = caixa.parentElement.querySelector('[data-pr-busca]'), p = campo.dataset.prBusca, q = campo.value.trim(), c = q.toLowerCase();
    const fora = caminhos(p, 'Buscar de novo');
    let msg = '', l = webCache.get(c);
    if (!l) {
      caixa.innerHTML = `<span class="pequeno muted">Procurando “${esc(q)}” na internet…</span>`;
      try { l = (await buscarNaInternet(q)).slice(0, 8); webCache.set(c, l); } catch (e) { console.warn('off', e); l = []; msg = 'A busca na internet não respondeu agora. Tente de novo em um minuto ou cadastre pelo rótulo.'; }
    }
    if (!caixa.isConnected || campo.value.trim() !== q) return; // a pessoa já mudou o texto
    web[p] = l;
    caixa.innerHTML = l.map((x, k) => `<button type="button" class="btn peq" data-acao="pr-web-usar" data-p="${p}" data-k="${k}"><span>${esc(x.nome)}</span> <span class="muted">${n0(x.kcal)} kcal em ${n1(x.porcao)} g/ml</span></button>`).join('')
      + `<span class="pequeno muted">${msg || (l.length ? 'Da internet: Open Food Facts, preenchido por voluntários. Confira com o rótulo.' : 'Não achei na tabela nem na internet. Tente a marca, o código de barras ou cadastre pelo rótulo.')}</span>${fora}`;
  }
  // sem nada na tabela, procura sozinho: depois de uma pausa na digitação ou ao abrir a conferência (um por vez, no máximo 3)
  const semTabela = (caixa) => !!caixa.querySelector('[data-sem-tabela]') && caixa.parentElement.querySelector('[data-pr-busca]').value.trim().length >= 4;
  async function webSozinho() { for (const c of [...$sheet.querySelectorAll('.pr-desc .pr-res')].filter(semTabela).slice(0, 3)) if (c.isConnected) await abrirWeb(c); }
  function sheetProduto(d = {}, para = null, id = null) {
    prod = { id, para, cod: d.cod || null, mais: d.mais || null, emb: d.emb || null, base: !id && d.cod && d.kcal != null ? { ...d } : null, mexidos: new Set() }; const v = (x) => (x == null || x === '' ? '' : String(x).replace('.', ','));
    abrirSheet(`<h3 style="font-size:22px;margin:0">${id ? 'Editar produto' : 'Cadastrar produto'}</h3><p class="muted pequeno" style="margin:4px 0 12px">${d.aviso ? d.aviso : d.cod && !id ? 'Veio da internet. Confira com o rótulo e ajuste o que precisar.' : 'Cole o texto ou o print do produto, ou digite os valores de uma porção.'}</p>
      <form class="form" id="form-produto" novalidate>${prod.base ? '' : cxColar()}<label class="campo">Nome (como você costuma falar)<input name="nome" maxlength="80" value="${esc(d.nome || '')}" placeholder="Ex.: barra de cereal Nutry"></label>
      <div class="grade2"><label class="campo">Porção (g ou ml)<input name="porcao" inputmode="decimal" value="${v(d.porcao)}" placeholder="Ex.: 22"></label><label class="campo">Calorias da porção (kcal)<input name="kcal" inputmode="decimal" value="${v(d.kcal)}" placeholder="Ex.: 78"></label></div>
      <div class="grade3"><label class="campo">Proteína (g)<input name="p" inputmode="decimal" value="${v(d.p)}"></label><label class="campo">Carboidrato (g)<input name="c" inputmode="decimal" value="${v(d.c)}"></label><label class="campo">Gordura (g)<input name="gord" inputmode="decimal" value="${v(d.gord)}"></label></div>
      ${d.mais ? `<p class="pequeno" style="margin:0" data-mais>${esc(textoMais(d.mais, d.porcao))}</p>` : ''}
      ${prod.base && d.p != null && d.c != null && d.gord != null ? '' : '<p class="pequeno muted" style="margin:0">Proteína, carboidrato e gordura são opcionais, mas sem a proteína a sua meta do dia fica incompleta.</p>'}
      <button class="btn prim">${para ? 'Salvar e usar' : 'Salvar'}</button><button type="button" class="btn" data-acao="produto-voltar">Cancelar</button>${id ? '<button type="button" class="btn perigo" data-acao="produto-apagar">Apagar produto</button>' : ''}</form>`);
  }
  // ---------- código de barras ----------
  // para = onde pôr o produto ("grupo,n" na conferência) ou null (só cadastrar, em Meus produtos)
  let codPara = null;
  const dizerCod = (m, erro) => { const e = $sheet.querySelector('[data-cod-m]'); if (e) { e.textContent = m; e.style.color = erro ? 'var(--alerta)' : ''; } };
  function sheetCodigo(para) {
    codPara = para;
    abrirSheet(`<h3 style="font-size:22px;margin:0 0 10px">Código de barras</h3>
      <div class="cod-cam"><video playsinline muted autoplay></video><i></i><button type="button" class="btn peq" data-cod-luz hidden>🔦 Luz</button><button type="button" class="btn prim" data-acao="cod-camera" hidden>Abrir a câmera</button></div>
      <p data-cod-m role="status" style="margin:10px 0">Abrindo a câmera…</p>
      <form id="form-cod" class="cod-num" novalidate><input name="cod" inputmode="numeric" maxlength="18" autocomplete="off" placeholder="Ou digite o número" aria-label="Número do código de barras"><button class="btn">Buscar</button></form>
      <label class="prato-link">Ler de uma foto<input type="file" accept="image/*" data-cod-foto hidden></label>
      <button type="button" class="btn cheio" style="margin-top:10px" data-acao="cod-voltar">Cancelar</button>`);
    camera();
  }
  async function camera() {
    const cx = $sheet.querySelector('.cod-cam'), video = cx.querySelector('video'), luz = cx.querySelector('[data-cod-luz]'), bt = cx.querySelector('[data-acao="cod-camera"]');
    const semCamera = (m, denovo) => { if (!cx.isConnected) return; cx.classList.add('parada'); luz.hidden = true; bt.hidden = !denovo; dizerCod(m, !denovo); };
    bt.hidden = true; cx.classList.remove('parada');
    if (!navigator.mediaDevices?.getUserMedia) return semCamera('Este navegador não abre a câmera aqui. Digite o número que fica embaixo das barras.');
    try {
      await ligarCamera(video, {
        aoLer: (c) => { cx.classList.add('parada'); acharCodigo(c); },
        aoPausar: () => semCamera('A câmera foi desligada.', true),
        aoFalhar: (e) => { console.warn('codigo', e); semCamera('O leitor não abriu. Verifique a internet ou digite o número que fica embaixo das barras.'); },
        aoLuz: (alternar) => { luz.hidden = false; luz.onclick = () => luz.classList.toggle('prim', alternar()); },
        aoAbrir: () => dizerCod('Aponte para as barras do produto. A leitura é automática.'),
      });
    } catch (e) {
      console.warn('camera', e.name);
      semCamera(e.name === 'NotAllowedError' ? 'A câmera está bloqueada para o Pace. Libere nas permissões do site, no navegador, ou digite o número que fica embaixo das barras.' : 'Não encontrei uma câmera livre. Digite o número que fica embaixo das barras.', e.name === 'NotAllowedError');
    }
  }
  // já é produto da pessoa: vai direto; senão procura na base aberta; se não estiver lá, cadastra com o código guardado
  async function acharCodigo(cod) {
    const para = codPara, R = rev, painel = $sheet.querySelector('.painel'), meu = produtos().find((y) => mesmoCodigo(y.cod, cod));
    if (meu) { if (!para) return sheetProduto(meu, null, meu.id); toast(`${meu.nome}, dos seus produtos.`); delete rev.avulso; return usarProduto(meu, para); }
    dizerCod(`Procurando ${cod}…`); let j;
    try {
      const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${cod}.json?${CAMPOS}`, { signal: AbortSignal.timeout(15000) });
      if (!r.ok && r.status !== 404) throw new Error(`HTTP ${r.status}`); j = r.status === 404 ? null : await r.json();
    } catch (e) {
      console.warn('off', e); if (!painel.isConnected) return;
      const c = $sheet.querySelector('#form-cod [name=cod]'); if (c) c.value = cod; $sheet.querySelector('.cod-cam')?.classList.add('parada');
      return dizerCod('Li o código, mas a busca não respondeu. Toque em Buscar para tentar de novo.', true);
    }
    if (!painel.isConnected || rev !== R) return; // a pessoa já saiu
    const x = produtoDoCodigo(j, cod);
    if (x && !x.semTabela) return sheetProduto({ ...x, aviso: `Achei pelo código ${cod}. ${contaFecha(x) ? 'Os dados são de uma base aberta: confira com o rótulo.' : '<b style="color:var(--alerta)">As calorias não batem com proteína, carboidrato e gordura: confira no rótulo antes de salvar.</b>'}` }, para);
    sheetProduto({ ...(x || {}), cod, aviso: `${x ? 'Achei o produto, mas sem a tabela nutricional.' : `O código ${cod} ainda não está na base aberta.`} Copie os valores do rótulo ou tente uma foto da tabela. Da próxima vez, é só ler o código.` }, para);
  }
  function lerCodigo(cod) {
    const c = cod.replace(/\D/g, ''); if (codigoValido(c)) { $sheet.querySelector('.cod-cam video')?.remove(); $sheet.querySelector('.cod-cam')?.classList.add('parada'); acharCodigo(c); return; }
    dizerCod('Esse número não confere. Veja se digitou todos os algarismos que ficam embaixo das barras.', true);
  }
  // ---------- colar: texto copiado de uma página ou print do rótulo ----------
  const cxColar = () => `<div class="colar"><textarea data-colar rows="2" aria-label="Colar texto ou print do produto" placeholder="Cole aqui o texto ou o print do produto"></textarea><div class="colar-b"><button type="button" class="btn peq" data-acao="colar">📋 Colar</button><label class="btn peq">📷 Escolher print<input type="file" accept="image/*" data-colar-img hidden></label></div><div class="pequeno colar-m" data-colar-m role="status"></div></div>`;
  const NOMES = { porcao: 'porção', kcal: 'calorias', p: 'proteína', c: 'carboidrato', gord: 'gordura' }, juntarE = (l) => l.join(', ').replace(/, ([^,]*)$/, ' e $1');
  const avisoColar = (m, erro) => { const e = (($sheet.hidden ? null : $sheet) || document).querySelector('[data-colar-m]'); if (e) { e.textContent = m; e.style.color = erro ? 'var(--alerta)' : ''; } };
  const refeicaoAvulsa = () => { rev = { texto: null, novos: {}, grupos: [], avulso: true }; rev.grupos = [montar({ refeicao: null, hora: dia() === hoje() ? horaDe(new Date()) : null, itens: [] })]; };
  // da tela principal, abre o cadastro já apontando para a refeição de agora (ou do dia aberto)
  function abrirCadastroColado() {
    const f = document.getElementById('form-kcal'), nm = f?.nome.value.trim() || '';
    refeicaoAvulsa(); sheetProduto({ nome: nm.charAt(0).toUpperCase() + nm.slice(1) }, '0,n');
  }
  const aConferir = (x) => x.duvida || !!x.corrigidos?.length || x.porcao == null || x.kcal == null;
  function resumoLido(x) {
    const ks = Object.keys(NOMES), tem = ks.filter((k) => x[k] != null), falta = ks.filter((k) => x[k] == null);
    return `Li ${juntarE(tem.map((k) => NOMES[k]))}.${falta.length ? ` Faltou ${juntarE(falta.map((k) => NOMES[k]))}: ${falta.some((k) => k === 'porcao' || k === 'kcal') ? 'complete abaixo.' : 'complete se souber.'}` : ''}${x.corrigidos?.length ? ` Corrigi ${juntarE(x.corrigidos.map((k) => NOMES[k]))}, que saiu com um valor impossível no print: compare.` : ''}${x.duvida ? ' As calorias não batem com proteína, carboidrato e gordura: confira.' : ' Confira antes de salvar.'}`;
  }
  function preencher(x, form) {
    const ks = Object.keys(NOMES), tem = ks.filter((k) => x[k] != null), falta = ks.filter((k) => x[k] == null);
    if (x.kcal == null && tem.length < 2) return avisoColar('Não achei as calorias aí. Copie o trecho que mostra a porção e as calorias, ou digite abaixo.', true);
    if (prod) prod.base = null;
    for (const k of ks) form[k].value = x[k] == null ? '' : String(x[k]).replace('.', ',');
    avisoColar(resumoLido(x), aConferir(x));
    (form.nome.value.trim() ? falta.includes('porcao') ? form.porcao : falta.includes('kcal') ? form.kcal : null : form.nome)?.focus({ preventScroll: true });
  }
  function colarTexto(t) {
    if (!document.querySelector('#form-produto')) { if (lerRotulo(t).kcal == null) return avisoColar('Não achei as calorias nesse texto. Copie o trecho que mostra a porção e as calorias.', true); const el = document.querySelector('#form-kcal [data-colar]'); if (el) el.value = ''; abrirCadastroColado(); }
    preencher(lerRotulo(t), document.getElementById('form-produto'));
  }
  async function lerImagem(arq) {
    const { lerTextoDoPrint } = await import('./leitor.js'), x = lerRotulo(await lerTextoDoPrint(arq), true);
    if (lidos(x) === 5 && !x.duvida) return x;
    const y = lerRotulo(await lerTextoDoPrint(arq, true), true); return x.duvida && !y.duvida && lidos(y) === 5 ? y : juntarLeituras(x, y);
  }
  async function colarImagem(arq) {
    if (!document.querySelector('#form-produto')) abrirCadastroColado();
    const form = document.getElementById('form-produto'); avisoColar('Lendo o print… na primeira vez demora um pouco mais.');
    try {
      const x = await lerImagem(arq);
      if (form.isConnected) preencher(x, form);
    } catch (e) { console.warn('print', e); if (form.isConnected) avisoColar('Não consegui ler esse print. Tente colar o texto ou digite abaixo.', true); }
  }
  async function colarDaMemoria(el) {
    const campo = el.closest('.colar').querySelector('[data-colar]');
    try {
      const itens = await navigator.clipboard.read();
      for (const it of itens) { const tp = it.types.find((x) => x.startsWith('image/')); if (tp) return void colarImagem(await it.getType(tp)); }
      for (const it of itens) if (it.types.includes('text/plain')) { const t = await (await it.getType('text/plain')).text(); if (t.trim()) { campo.value = t; return void colarTexto(t); } }
      avisoColar('Não há nada copiado. Copie o texto ou o print e toque de novo.', true);
    } catch { avisoColar('O navegador não deixou ler o que você copiou. Segure o dedo no campo e escolha Colar.', true); campo.focus(); }
  }
  let relogioColar = 0;
  document.addEventListener('input', (e) => { // vale para colar pelo teclado do celular, que não avisa como "colar"
    if (!e.target.matches?.('[data-colar]')) return;
    clearTimeout(relogioColar); const el = e.target; relogioColar = setTimeout(() => { if (el.isConnected && el.value.trim().length >= 6) colarTexto(el.value); }, 600);
  });
  document.addEventListener('change', async (e) => {
    if (!e.target.matches?.('[data-cod-foto]') || !e.target.files[0]) return;
    const a = e.target.files[0]; e.target.value = ''; dizerCod('Lendo a foto…');
    try { const c = await lerDaFoto(a); if (!$sheet.querySelector('#form-cod')) return; if (c) lerCodigo(c); else dizerCod('Não achei as barras nessa foto. Tente mais de perto, com luz, ou digite o número.', true); }
    catch (er) { console.warn('foto', er); dizerCod('Não consegui ler essa foto. Digite o número.', true); }
  });
  document.addEventListener('change', (e) => { if (e.target.matches?.('[data-colar-img]') && e.target.files[0]) { const a = e.target.files[0]; e.target.value = ''; colarImagem(a); } });
  // Ctrl+V de um print em qualquer lugar da aba ou do cadastro
  document.addEventListener('paste', (e) => {
    const a = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
    if (a && ($sheet.hidden ? document.getElementById('form-kcal') : $sheet.querySelector('#form-produto'))) { e.preventDefault(); colarImagem(a); }
  });
  function listaProdutos() {
    prod = null; rev = null; const aprendidos = Object.entries(cfg().apelidos || {}).filter(([, x]) => x.id === 'meu');
    abrirSheet(`<h3 style="font-size:22px;margin:0">Meus produtos</h3><p class="muted pequeno" style="margin:4px 0 12px">Depois de cadastrado, é só falar o nome: “2 barras de cereal Nutry”.</p>
      <div class="lista">${[...produtos()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((x) => `<button class="item prato-item" data-acao="produto-editar" data-prod="${x.id}"><span class="corpo"><b>${esc(x.nome)}</b><span class="pequeno muted">${n0(x.kcal)} kcal em ${n1(x.porcao)} g/ml</span></span><span class="jejum-ed">Editar</span></button>`).join('') || '<div class="vazio">Nenhum produto ainda.</div>'}</div>
      <div class="prato-botoes"><button class="btn" data-acao="cod-ler" data-p="">${BARRAS} Ler código</button><button class="btn prim" data-acao="produto-novo">+ Cadastrar</button></div>
      ${aprendidos.length ? `<h4 class="mes-sub">Aprendidos pelas calorias que você digitou</h4>${aprendidos.map(([t, x]) => `<div class="conta-l"><span><b>${esc(x.nome)}</b><span class="pequeno muted">${n0(x.kcal)} kcal${x.g ? ` em ${n1(x.g)} g/ml` : ' por unidade'}</span></span><button class="btn peq perigo" data-acao="aprendido-apagar" data-termo="${esc(t)}">Apagar</button></div>`).join('')}` : ''}`);
  }
  // para = "grupo,n" (acrescentar), "grupo,3" (o 3º não reconhecido) ou "grupo,t3" (trocar o item 3, mantendo o peso ou o número de unidades dito)
  function colocar(para, ensina, criar) {
    const [g, i] = par(para), G = rev.grupos[g];
    if (i === 'n') G.itens.push(criar(null, 1));
    else if (String(i)[0] === 't') { const k = Number(i.slice(1)), v = G.itens[k]; G.itens[k] = v.vezes ? criar(null, v.vezes) : criar(v.g, 1); }
    else { const d = G.desconhecidos[i]; G.itens.push(criar(d.peso, d.q || 1)); rev.novos[d.termo] = ensina; G.desconhecidos.splice(i, 1); }
    conferir();
  }
  // põe o produto na refeição que está sendo conferida, na quantidade dita
  function usarProduto(x, para) {
    colocar(para, { produto: x.id }, (peso, q) => ({ ...itemProduto(x, peso || x.porcao * q), pu: x.porcao, ...(peso ? {} : { vezes: q, un: 'porcao', q }) }));
  }
  function salvarProduto(e) {
    e.preventDefault(); const f = e.target, { id, para, cod, mais, emb } = prod;
    comCarga(f.querySelector('button.prim'), async () => {
      const z = (k) => (f[k].value.trim() ? numero(f[k].value) : 0), x = { id: id || `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, nome: f.nome.value.trim(), porcao: numero(f.porcao.value), kcal: numero(f.kcal.value), p: z('p'), c: z('c'), gord: z('gord'), ...(cod ? { cod } : {}), ...(mais ? { mais } : {}), ...(emb ? { emb } : {}) };
      const erro = conferirProduto(x); if (erro) throw new Error(erro);
      if (produtos().some((y) => y.id !== x.id && y.nome.toLowerCase() === x.nome.toLowerCase())) throw new Error('Você já tem um produto com esse nome.');
      await salvarPerfil({ prato: { ...cfg(), produtos: [...produtos().filter((y) => y.id !== x.id), x] } }, `${x.nome} salvo.`);
      if (para && rev) { prod = null; delete rev.avulso; usarProduto(x, para); } else listaProdutos();
    });
  }
  const limpo = ({ base, padrao, vezes, fixo, termo, ...x }) => x;
  const porUn = (x, k) => Math.round((x[k] || 0) / (x.vezes || 1) * 10) / 10;
  const aprendido = (x) => ({ id: 'meu', nome: x.nome, g: Math.round(x.g / (x.vezes || 1) * 10) / 10, kcal: Math.round(x.kcal / (x.vezes || 1)), p: porUn(x, 'p'), c: porUn(x, 'c'), gord: porUn(x, 'gord') });
  // nome + calorias, sem mais nada: hoje salva na hora; em outro dia abre a conferência para escolher o horário
  async function lancar(nm, kcal, mac = {}) {
    if (nm.length < 2) throw new Error('Escreva o que você comeu.'); if (!(kcal >= 0 && kcal <= 5000)) throw new Error('Digite as calorias, de 0 a 5000.');
    const lido = lerRefeicoes(nm, { apelidos: apelidosCom(cfg().apelidos, produtos()) }), m = /^(?:(\d{1,2})\s+)?([^\d]{3,60})$/.exec(nm), d = m && lido.some((g) => g.desconhecidos.length) ? { termo: m[2].toLowerCase(), q: Number(m[1]) || 1 } : null;
    // só aprende nome que ainda não conhece: "arroz 300" não muda o arroz da tabela
    return registrar({ id: 'meu', nome: nm.charAt(0).toUpperCase() + nm.slice(1), g: 0, kcal: Math.round(kcal), p: 0, c: 0, gord: 0, ...mac, fixo: true, vezes: d?.q || 1, ...(d ? { termo: d.termo } : {}) });
  }
  // põe um item na refeição de agora; em outro dia abre a conferência e devolve null
  async function registrar(x) {
    if (dia() !== hoje()) { rev = { texto: null, novos: {}, grupos: [] }; rev.grupos = [montar({ refeicao: null, hora: null, itens: [x] })]; conferir(true); return null; }
    const agora = new Date(), refeicao = refeicaoDaHora(horaDe(agora)), uid = S.sessao.user.id;
    await gravar(sb.from('corrida_refeicoes').insert({ user_id: uid, data: hoje(), refeicao, comido_em: agora.toISOString(), itens: [limpo(x)], kcal: x.kcal, texto: null, planejada: false }));
    if (x.termo) { const { data } = await sb.from('corrida_perfil').update({ prato: { ...cfg(), apelidos: { ...cfg().apelidos, [x.termo]: aprendido(x) } } }).eq('user_id', uid).select().single(); if (data) S.perfil = data; }
    render(); const msg = `${x.nome}: ${n0(x.kcal)} kcal em ${REFEICOES[refeicao]}, ${horaDe(agora)}.`; toast(msg); return msg;
  }
  function lancarDireto(e) { e.preventDefault(); const f = e.target; comCarga(f.querySelector('button'), () => lancar(f.nome.value.trim(), numero(f.kcal.value))); }

  // ---------- Google ao lado (PC) ----------
  // O navegador não deixa manter o Google por cima, nem mostrá-lo dentro de outro site. Quem fica sempre por cima é esta janelinha do Pace (Document Picture-in-Picture:
  // Chrome e Edge no PC); o Google abre encostado nela e não some enquanto a pessoa digita. Um clique só abre uma janela: se o navegador segurar o Google, o botão da janelinha abre.
  let jan = null, janPara = null; // janPara = { para, rev } quando veio de um alimento não reconhecido
  const urlGoogle = (t) => `https://www.google.com/search?q=${encodeURIComponent(`${t} calorias por porção tabela nutricional`)}`;
  function googleAoLado(t) { // sempre pela página do Pace: a permissão de pop-up é dela, a janelinha não tem endereço próprio
    const W = Math.min(jan.outerWidth || 350, 520), X = jan.screenX, x0 = screen.availLeft || 0, L = Math.min(620, screen.availWidth - W - 40), dir = X + W / 2 > x0 + screen.availWidth / 2;
    const w = window.open(urlGoogle(t), 'pace-google', `popup,width=${L},height=${Math.round(screen.availHeight * 0.85)},left=${Math.round(dir ? Math.max(x0, X - L - 24) : X + W + 12)},top=${(screen.availTop || 0) + 30}`);
    if (w) w.focus(); return !!w;
  }
  async function abrirJanela(t, para) {
    janPara = para ? { para, rev } : null;
    if (!jan || jan.closed) {
      jan = await window.documentPictureInPicture.requestWindow({ width: 350, height: 460 }); const D = jan.document; D.documentElement.lang = 'pt-BR'; D.title = 'Pace';
      const l = D.createElement('style'); l.textContent = [...document.styleSheets].flatMap((c) => { try { return [...c.cssRules].map((r) => r.cssText); } catch { return []; } }).join('\n'); D.head.append(l);
      D.body.className = 'flutua'; const cp = (n, r, ph = '') => `<label class="campo">${r}<input name="${n}" inputmode="decimal" autocomplete="off" placeholder="${ph}"></label>`;
      D.body.innerHTML = `<form class="form" novalidate><div class="flutua-g"><input name="nome" maxlength="80" autocomplete="off" placeholder="Nome do produto" aria-label="Nome do produto"><button type="button" class="btn prim" data-g>🔎 Google</button></div>
        <input name="cola" autocomplete="off" placeholder="Cole aqui o texto ou o print (Ctrl+V)" aria-label="Cole aqui o texto ou o print">
        <div class="grade2">${cp('kcal', 'Calorias (kcal)')}${cp('porcao', 'Porção (g ou ml)', 'opcional')}</div><div class="grade3">${cp('p', 'Proteína')}${cp('c', 'Carbo')}${cp('gord', 'Gordura')}</div>
        <button class="btn prim cheio" data-l>Lançar</button><div class="pequeno" data-m role="status"></div></form>`;
      const f = D.querySelector('form'), g = () => { const n = f.nome.value.trim(); if (!n) return dizer('Escreva o nome do produto.', true); if (googleAoLado(n)) dizer('Digite o que aparecer no Google. Esta janelinha fica sempre por cima.'); else dizer('O navegador bloqueou a janela do Google. Libere pop-ups para o Pace.', true); };
      D.querySelector('[data-g]').addEventListener('click', g);
      f.nome.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); g(); } });
      const por = (x, vazio) => { f.cola.value = ''; if (x.kcal == null && lidos(x) < 2) return dizer(vazio, true); for (const k of Object.keys(NOMES)) f[k].value = x[k] == null ? '' : String(x[k]).replace('.', ','); dizer(resumoLido(x).replace('complete abaixo', 'complete acima'), aConferir(x)); };
      const ler = (v) => por(lerRotulo(v), 'Não achei as calorias nesse texto.');
      D.addEventListener('paste', async (e) => { // vale em qualquer ponto da janelinha; o texto ainda tem as quebras de linha, que separam os valores
        const img = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')), v = e.clipboardData?.getData('text/plain');
        if (img) {
          e.preventDefault(); const J = jan, nm = f.nome.value; dizer('Lendo o print… na primeira vez demora um pouco mais.');
          try { const x = await lerImagem(img); if (jan === J && f.nome.value === nm) por(x, 'Não achei as calorias nesse print. Recorte só a parte da tabela ou digite acima.'); } catch (er) { console.warn('print', er); if (jan === J) dizer('Não consegui ler esse print. Cole o texto ou digite acima.', true); }
        } else if (v && (e.target === f.cola || !e.target.matches?.('input'))) { e.preventDefault(); ler(v); }
      });
      f.cola.addEventListener('input', () => { if (f.cola.value.trim().length >= 6) ler(f.cola.value); });
      f.addEventListener('submit', lancarDaJanela);
      jan.addEventListener('pagehide', () => { jan = null; janPara = null; });
    }
    const f = jan.document.querySelector('form'); for (const k of ['kcal', 'porcao', 'p', 'c', 'gord', 'cola']) f[k].value = ''; f.nome.value = t; f.querySelector('[data-l]').textContent = para ? 'Usar na refeição' : 'Lançar';
    if (!t) { f.nome.focus(); return dizer('Escreva o nome e aperte Enter: o Google abre ao lado.'); }
    let ok = false; try { ok = googleAoLado(t); } catch { /* bloqueado */ }
    dizer(ok ? 'Digite o que aparecer no Google. Esta janelinha fica sempre por cima.' : 'O navegador segurou o Google: clique no botão Google aqui em cima. Para abrir tudo com um clique, uma vez só: no Pace, clique no aviso de pop-up bloqueado, no fim da barra de endereço, marque “Sempre permitir” e confirme.');
  }
  const dizer = (m, erro) => { const e = jan?.document.querySelector('[data-m]'); if (e) { e.textContent = m; e.style.color = erro ? 'var(--alerta)' : ''; } };
  async function lancarDaJanela(e) {
    e.preventDefault(); const f = e.target, b = f.querySelector('[data-l]'), alvo = janPara; if (S.ocupado) return; S.ocupado = true; b.disabled = true;
    try {
      const z = (k) => (f[k].value.trim() ? numero(f[k].value) : 0), nm = f.nome.value.trim(), kcal = numero(f.kcal.value), mac = { p: z('p'), c: z('c'), gord: z('gord') };
      if (nm.length < 2) throw new Error('Escreva o nome do produto.'); if (!(kcal >= 0 && kcal <= 5000)) throw new Error('Digite as calorias, de 0 a 5000.');
      if (Object.values(mac).some((v) => !(v >= 0 && v <= 500))) throw new Error('Confira proteína, carboidrato e gordura.');
      if (alvo && alvo.rev !== rev) throw new Error('A conferência da refeição foi fechada no Pace. Feche esta janelinha e pesquise de novo.');
      let x = null, msg = null; const nome = nm.charAt(0).toUpperCase() + nm.slice(1);
      if (f.porcao.value.trim()) { // com a porção dá para guardar em Meus produtos
        const antes = produtos().find((y) => y.nome.toLowerCase() === nome.toLowerCase()); x = { id: antes?.id || `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, nome, porcao: numero(f.porcao.value), kcal, ...mac };
        const erro = conferirProduto(x); if (erro) throw new Error(erro);
        await salvarPerfil({ prato: { ...cfg(), produtos: [...produtos().filter((y) => y.id !== x.id), x] } }, `${nome} salvo.`);
      }
      if (alvo) {
        if (x) usarProduto(x, alvo.para); else { const un = { id: 'meu', nome, g: 0, kcal: Math.round(kcal), ...mac }; colocar(alvo.para, un, (peso, q) => ({ ...un, g: peso || 0, kcal: Math.round(kcal * (peso ? 1 : q)), ...Object.fromEntries(Object.entries(mac).map(([k, v]) => [k, v * (peso ? 1 : q)])), fixo: true, vezes: peso ? 1 : q })); }
        jan.close(); window.focus(); return;
      }
      msg = x ? await registrar(itemProduto(x)) : await lancar(nm, kcal, mac);
      if (!msg) { jan.close(); window.focus(); return; } // outro dia: a conferência abriu no Pace
      for (const k of ['nome', 'kcal', 'porcao', 'p', 'c', 'gord']) f[k].value = ''; f.nome.focus(); dizer(`✓ ${msg}${x ? ' Guardado em Meus produtos.' : ''}`);
    } catch (er) { dizer(er.message || String(er), true); } finally { S.ocupado = false; b.disabled = false; }
  }
  // no PC, janelinha + Google ao lado; sem suporte (Firefox, Safari), só a janela do Google; no celular, uma aba por cima: voltar traz ao Pace
  function abrirGoogle(t, campo, para = null) {
    if (innerWidth >= 1100 && window.documentPictureInPicture) { abrirJanela(t, para).catch((e) => { console.warn('janela', e); jan = null; googleSolto(t, campo); }); return; }
    googleSolto(t, campo);
  }
  function googleSolto(t, campo) {
    const url = urlGoogle(t), L = Math.min(620, Math.round(screen.availWidth * 0.36));
    const w = innerWidth >= 1100 ? window.open(url, 'pace-google', `popup,width=${L},height=${Math.round(screen.availHeight * 0.85)},left=${(screen.availLeft || 0) + screen.availWidth - L - 20},top=${(screen.availTop || 0) + 40}`) : window.open(url, '_blank', 'noopener');
    if (w) { try { w.opener = null; } catch { /* já isolada */ } w.focus(); }
    campo?.focus({ preventScroll: true }); // ao voltar, é só digitar o número
  }
  const par = (s) => s.split(',').map((x) => (/^[nt]/.test(x) ? x : Number(x)));
  $sheet.addEventListener('input', (e) => {
    const t = e.target;
    // veio da internet: mudar a porção refaz as contas; o que a pessoa já corrigiu fica
    if (prod?.base && t.form?.id === 'form-produto') {
      if (t.name !== 'porcao') prod.mexidos.add(t.name);
      else { const g = numero(t.value); if (g > 0 && g <= 2000) for (const k of ['kcal', 'p', 'c', 'gord']) if (prod.base[k] != null && !prod.mexidos.has(k)) { const v = prod.base[k] * g / prod.base.porcao; t.form[k].value = String(k === 'kcal' ? Math.round(v) : Math.round(v * 10) / 10).replace('.', ','); } }
    }
    if (t.name === 'porcao' && prod?.mais) { const m = $sheet.querySelector('[data-mais]'), g = numero(t.value); if (m && g > 0) m.textContent = textoMais(prod.mais, g); }
    if (!rev) return;
    if (t.dataset.prG) {
      const [g, i] = par(t.dataset.prG), v = numero(t.value), x = rev.grupos[g].itens[i];
      if (!(v >= 0)) return;
      const un = $sheet.querySelector(`[data-pr-un="${g},${i}"]`).value, m = medidasDe(x, produtos()).find(([k]) => k === un), peso = Math.round(v * m[2] * 10) / 10;
      if (peso > 5000 || v > 5000) return;
      const base = x.base ||= { g: x.g || 0, vezes: x.vezes || 1, kcal: x.kcal, p: x.p || 0, c: x.c || 0, gord: x.gord || 0 };
      x.un = un; x.q = v; delete x.padrao;
      if (x.fixo || (!base.g && m[2])) { x.g = peso; x.fixo = true; } // calorias digitadas: a quantidade não mexe nelas
      else {
        const f = m[2] ? peso / base.g : v / base.vezes; // sem peso conhecido, conta pelas unidades
        if (PELO_ID.has(String(x.id))) Object.assign(x, item(x.id, peso)); else { x.g = peso; for (const k of ['kcal', 'p', 'c', 'gord']) x[k] = Math.round(base[k] * f * 10) / 10; }
        if (contavel(un) && v > 0) x.vezes = v; else delete x.vezes;
        $sheet.querySelector(`[data-pr-k="${g},${i}"]`).value = Math.round(x.kcal); $sheet.querySelector(`[data-pr-t="${g}"]`).textContent = `${n0(somar(rev.grupos[g].itens).kcal)} kcal`;
      }
      $sheet.querySelector(`[data-pr-eq="${g},${i}"]`).textContent = equivale(x, un);
    } else if (t.dataset.prUn) { // trocar a unidade converte o número; a comida continua a mesma
      const [g, i] = par(t.dataset.prUn), x = rev.grupos[g].itens[i], m = medidasDe(x, produtos()).find(([k]) => k === t.value), c = $sheet.querySelector(`[data-pr-g="${g},${i}"]`);
      x.un = m[0]; x.q = m[2] ? (x.g > 0 ? emUnidade(x.g, m[2]) : null) : x.vezes || 1;
      c.value = txtQ(x.q); $sheet.querySelector(`[data-pr-eq="${g},${i}"]`).textContent = equivale(x, m[0]); c.focus({ preventScroll: true }); c.select();
    } else if (t.dataset.prK) {
      const [g, i] = par(t.dataset.prK), v = numero(t.value), x = rev.grupos[g].itens[i]; if (!(v >= 0 && v <= 5000)) return;
      x.kcal = Math.round(v); x.fixo = true; $sheet.querySelector(`[data-pr-t="${g}"]`).textContent = `${n0(somar(rev.grupos[g].itens).kcal)} kcal`;
    } else if (t.dataset.pr) { const [g, k] = t.dataset.pr.split(','); if (t.value) { rev.grupos[g][k] = t.value; if (k === 'hora') { rev.grupos[g].conferir = false; t.closest('.pr-grupo').querySelector('.pr-semhora')?.remove(); } pintarPlano(); } } else if (t.dataset.prBusca) {
      const cx = t.parentElement.querySelector('.pr-res'); cx.innerHTML = opcoes(t.value, t.dataset.prBusca);
      clearTimeout(relogioWeb); if (semTabela(cx)) relogioWeb = setTimeout(() => { if (cx.isConnected && semTabela(cx)) abrirWeb(cx); }, 900);
    }
  });
  $sheet.addEventListener('submit', (e) => {
    if (e.target.id === 'form-prato') enviarDados(e);
    if (e.target.id === 'form-jejum') salvarMarca(e);
    if (e.target.id === 'form-produto') salvarProduto(e);
    if (e.target.id === 'form-cod') { e.preventDefault(); lerCodigo(e.target.cod.value); }
    if (e.target.id === 'form-agua-reg') salvarAgua(e);
    if (e.target.id === 'form-agua-meta') salvarMetaAgua(e);
    if (e.target.id === 'form-ativ') {
      e.preventDefault(); const f = e.target;
      comCarga(f.querySelector('button'), async () => {
        const min = numero(f.min.value), rel = numero(f.kcal.value), kcal = rel > 0 ? Math.round(rel) : kcalAtividade(f.tipo.value, min, cfg().peso);
        if (!(kcal > 0 && kcal <= 8000)) throw new Error('Informe os minutos ou as calorias do relógio.');
        await gravar(sb.from('corrida_refeicoes').insert({ user_id: S.sessao.user.id, data: dia(), refeicao: 'treino', comido_em: isoDe(dia(), '12:00'), itens: [], kcal, texto: `${ATIVIDADES[f.tipo.value][0]}${min > 0 ? ` · ${n0(min)} min` : ''}` }), `+${n0(kcal)} kcal no limite do dia.`);
        fecharSheet();
      });
    }
  });
  function enviarDados(e) {
    e.preventDefault(); const f = e.target;
    comCarga(f.querySelector('button.prim'), async () => {
      const peso = numero(f.peso.value); let altura = numero(f.altura.value); if (altura < 3) altura = Math.round(altura * 100);
      if (!(peso >= 30 && peso <= 300)) throw new Error('Confira o peso.');
      if (!(altura >= 120 && altura <= 230)) throw new Error('Confira a altura, em centímetros.');
      const id = idadeEm(f.nasc.value, hoje()); if (!(id >= 14 && id <= 100)) throw new Error('Confira a data de nascimento.');
      const novo = { ...cfg(), nasc: f.nasc.value, sexo: f.sexo.value, peso, altura: Math.round(altura), rotina: f.rotina.value, objetivo: f.objetivo.value };
      await salvarPerfil({ prato: novo }, `Meta base: ${n0(metaBase(novo, hoje()).base)} kcal, mais o que gastar no treino.`); fecharSheet();
    });
  }

  // ---------- fala ----------
  function pararVoz() { if (voz) { const v = voz; voz = null; try { v.rec.stop(); } catch (_) { /* já parou */ } } pintarVoz(''); }
  function pintarVoz(msg) {
    const b = document.getElementById('prato-falar'), m = document.getElementById('prato-voz');
    if (b) { b.textContent = voz ? '■ Parar' : '🎤 Falar'; b.classList.toggle('gravando', !!voz); }
    if (m) m.textContent = msg;
  }
  // enquanto digita: os tipos do alimento do fim do texto; tocar completa o nome
  function sugerir() {
    const cx = document.getElementById('prato-sug'), c = document.getElementById('prato-texto'); if (!cx || !c) return;
    const t = c.value, f = c.selectionEnd === t.length ? trechoFinal(t, (q) => buscarProdutos(produtos(), q).length || buscarAlimento(q, 1).length) : null;
    if (!f) { cx.innerHTML = ''; return; }
    const l = [...buscarProdutos(produtos(), f.q).slice(0, 3).map((x) => ({ nome: x.nome, fala: x.nome })), ...buscarAlimento(f.q, 12).map((a) => { const o = outroNome(a, f.q); return { nome: o ? `${a.nome} (${o})` : a.nome, fala: falaDe(a, f.q) }; }).filter((x) => x.fala)].slice(0, 8);
    cx.innerHTML = l.map((x) => `<button type="button" class="btn peq" data-acao="prato-sug" data-ini="${f.ini}" data-fala="${esc(x.fala)}">${esc(x.nome)}</button>`).join('');
  }
  function escrever(t) { S.pratoTexto = t; const c = document.getElementById('prato-texto'); if (c) { c.value = t; c.scrollTop = c.scrollHeight; } }
  function falar() {
    if (voz) return pararVoz();
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition, teclado = (m) => { voz = null; pintarVoz(m); document.getElementById('prato-texto')?.focus(); };
    if (!Rec) return teclado('Toque no microfone do teclado do celular e fale.');
    const v = voz = { rec: null, base: (S.pratoTexto || '').trim(), erro: null };
    const ouvir = () => {
      const rec = v.rec = new Rec(); rec.lang = 'pt-BR'; rec.interimResults = true; rec.continuous = false; let atual = '';
      rec.onresult = (e) => { if (voz !== v && !atual) return; atual = [...e.results].map((x) => x[0].transcript).join(' ').trim(); escrever([v.base, atual].filter(Boolean).join(', ')); };
      rec.onerror = (e) => { v.erro = e.error; };
      // o navegador para sozinho nas pausas: continua ouvindo até a pessoa tocar em Parar
      rec.onend = () => {
        if (atual) v.base = [v.base, atual].filter(Boolean).join(', ');
        if (voz !== v) return;
        if (['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported'].includes(v.erro)) return teclado(v.erro === 'not-allowed' ? 'O microfone está bloqueado para este site. Libere nas configurações ou use o microfone do teclado.' : 'A fala não funcionou aqui. Use o microfone do teclado do celular.');
        if (!atual) { voz = null; return pintarVoz(v.base ? 'Pronto. Confira o texto e toque em Calcular.' : 'Não ouvi nada. Toque em Falar para tentar de novo.'); }
        ouvir();
      };
      rec.start();
    };
    try { ouvir(); pintarVoz('Ouvindo… diga a refeição, a quantidade e a hora.'); } catch (_) { teclado('Use o microfone do teclado do celular.'); }
  }

  // ---------- ações ----------
  function acao(nome, el) {
    if (nome === 'prato-falar') { falar(); return true; }
    if (nome === 'prato-dia') { pararVoz(); S.pratoDia = el.dataset.diaPrato === hoje() ? null : el.dataset.diaPrato; render(); return true; }
    if (nome === 'prato-dados') { abrirSheet(`<h3 style="font-size:22px;margin:0 0 12px">Meus dados</h3>${formDados()}`); return true; }
    if (nome === 'prato-ler') {
      pararVoz(); const t = (document.getElementById('prato-texto')?.value || '').trim(); S.pratoTexto = t;
      if (!t) { toast('Fale ou escreva o que você comeu.', true); return true; }
      if (codigoValido(t.replace(/\s/g, ''))) { escrever(''); refeicaoAvulsa(); sheetCodigo('0,n'); lerCodigo(t); return true; } // digitou o número das barras
      const g = lerRefeicoes(t, { apelidos: apelidosCom(cfg().apelidos, produtos()) });
      if (!g.length) { toast('Não achei nenhum alimento. Diga, por exemplo: 2 ovos e um pão.', true); return true; }
      const amanha = /(^|[^a-z])amanh[ãa](?![a-z])/i.test(t.normalize('NFC'));
      rev = { texto: t, novos: {}, amanha, adiante: diasAdiante(t, horaDe(new Date())) }; rev.grupos = g.map(montar); conferir(true); return true;
    }
    if (nome === 'prato-repetir' || nome === 'prato-editar') {
      const r = todas().find((x) => String(x.id) === el.dataset.id); if (!r) return true;
      rev = null; const itens = r.itens.map((x) => ({ ...x }));
      rev = nome === 'prato-editar' ? { id: r.id, texto: r.texto, novos: {}, grupos: [{ refeicao: r.refeicao, data: r.data, hora: horaDe(r.comido_em), itens, desconhecidos: [] }] } : { texto: null, novos: {}, grupos: [montar({ refeicao: dia() === hoje() ? null : r.refeicao, hora: null, itens })] };
      conferir(true); return true;
    }
    if (nome === 'pr-tirar') { const [g, i] = par(el.dataset.p); rev.grupos[g].itens.splice(i, 1); conferir(); return true; }
    if (nome === 'pr-ignorar') { const [g, i] = par(el.dataset.p); rev.grupos[g].desconhecidos.splice(i, 1); conferir(); return true; }
    if (nome === 'prato-sug') {
      const c = document.getElementById('prato-texto'); escrever(`${c.value.slice(0, Number(el.dataset.ini))}${el.dataset.fala}`); document.getElementById('prato-sug').innerHTML = ''; c.focus(); return true;
    }
    if (nome === 'pr-trocar') {
      const cx = $sheet.querySelector(`[data-troca="${el.dataset.p}"]`), abrir = cx.hidden; $sheet.querySelectorAll('[data-troca]').forEach((x) => { x.hidden = true; x.innerHTML = ''; }); if (!abrir) return true;
      const [g, i] = par(el.dataset.p), q = rev.grupos[g].itens[i].nome.split(/[ ,(]/)[0], p = `${g},t${i}`; cx.hidden = false;
      cx.innerHTML = `<input data-pr-busca="${p}" value="${esc(q)}" aria-label="Buscar outro alimento"><div class="pr-res">${opcoes(q, p)}</div>`; return true;
    }
    if (nome === 'pr-usar') {
      const a = PELO_ID.get(el.dataset.al);
      colocar(el.dataset.p, { id: a.id }, (peso, q) => (peso ? item(a.id, peso) : itemContado(a.id, q))); return true;
    }
    if (nome === 'pr-meu') { const x = produtos().find((y) => y.id === el.dataset.prod); if (x) usarProduto(x, el.dataset.p); return true; }
    if (nome === 'pr-web') { abrirWeb(el.closest('.pr-res')); return true; }
    if (nome === 'pr-web-usar') { sheetProduto(web[el.dataset.p][Number(el.dataset.k)], el.dataset.p); return true; }
    if (nome === 'pr-google') { const cx = el.closest('.pr-res').parentElement; abrirGoogle(cx.querySelector('[data-pr-busca]').value.trim(), cx.querySelector('[data-pr-kcal]'), cx.querySelector('[data-pr-busca]').dataset.prBusca); return true; }
    if (nome === 'google-kcal') { const f = document.getElementById('form-kcal'), t = f.nome.value.trim(); if (t || (innerWidth >= 1100 && window.documentPictureInPicture)) abrirGoogle(t, f.kcal); else toast('Escreva o nome do alimento primeiro.', true); return true; }
    if (nome === 'aprendido-apagar') {
      const { [el.dataset.termo]: _, ...resto } = cfg().apelidos || {}; comCarga(el, async () => { await salvarPerfil({ prato: { ...cfg(), apelidos: resto } }, 'Apagado.'); listaProdutos(); }); return true;
    }
    if (nome === 'pr-novo') { const q = el.closest('.pr-res').parentElement.querySelector('[data-pr-busca]').value.trim(); sheetProduto({ nome: /^\d+$/.test(q) ? '' : q.charAt(0).toUpperCase() + q.slice(1) }, el.dataset.p); return true; }
    if (nome === 'produtos') { listaProdutos(); return true; }
    if (nome === 'cod-ler') { const p = el.dataset.p; pararVoz(); if (p == null) refeicaoAvulsa(); sheetCodigo(p == null ? '0,n' : p || null); return true; }
    if (nome === 'cod-camera') { sheetCodigo(codPara); return true; }
    if (nome === 'cod-voltar') { if (rev?.avulso) { rev = null; fecharSheet(); } else if (codPara) conferir(); else listaProdutos(); return true; }
    if (nome === 'colar') { colarDaMemoria(el); return true; }
    if (nome === 'produto-novo') { sheetProduto(); return true; }
    if (nome === 'produto-editar') { const x = produtos().find((y) => y.id === el.dataset.prod); if (x) sheetProduto(x, null, x.id); return true; }
    if (nome === 'produto-voltar') { if (prod?.para && rev && !rev.avulso) { prod = null; conferir(); } else if (rev?.avulso) { prod = null; rev = null; fecharSheet(); } else listaProdutos(); return true; }
    if (nome === 'produto-apagar') {
      if (!confirm('Apagar este produto? As refeições já anotadas continuam.')) return true;
      const id = prod.id; comCarga(el, async () => { await salvarPerfil({ prato: { ...cfg(), produtos: produtos().filter((y) => y.id !== id) } }, 'Produto apagado.'); listaProdutos(); }); return true;
    }
    if (nome === 'pr-kcal') {
      const [g, i] = par(el.dataset.p), G = rev.grupos[g], d = G.desconhecidos[i], k = Math.round(numero($sheet.querySelector(`[data-pr-kcal="${g},${i}"]`).value));
      if (!(k >= 0 && k <= 5000)) { toast('Digite as calorias.', true); return true; }
      G.itens.push({ id: 'meu', nome: d.termo.charAt(0).toUpperCase() + d.termo.slice(1), g: d.peso || 0, kcal: k, p: 0, c: 0, gord: 0, fixo: true, termo: d.termo, vezes: d.peso ? 1 : d.q || 1 }); G.desconhecidos.splice(i, 1); conferir(); return true;
    }
    if (nome === 'pr-salvar') {
      comCarga(el, async () => {
        if (rev.grupos.some((g) => g.desconhecidos.length)) throw new Error('Resolva ou ignore o que não foi reconhecido.');
        // alimento novo com calorias digitadas: guarda o valor de uma unidade para reconhecer da próxima vez
        for (const x of rev.grupos.flatMap((g) => g.itens)) if (x.termo) rev.novos[x.termo] = aprendido(x);
        const l = rev.grupos.filter((g) => g.itens.length).map((g) => { const itens = g.itens.map(limpo), em = isoDe(g.data, g.hora); if (g.data > somarDias(hoje(), DIAS_FRENTE)) throw new Error(`Dá para planejar até ${DIAS_FRENTE} dias à frente. Confira o dia.`); return { planejada: !chegou(em), data: g.data, refeicao: g.refeicao, comido_em: em, itens, kcal: Math.round(somar(itens).kcal), texto: rev.texto }; });
        if (!l.length) throw new Error('Não sobrou nenhum alimento.');
        const uid = S.sessao.user.id;
        const { error } = rev.id ? await sb.from('corrida_refeicoes').update(l[0]).eq('id', rev.id).eq('user_id', uid) : await sb.from('corrida_refeicoes').insert(l.map((x) => ({ ...x, user_id: uid })));
        if (error) throw error;
        if (!rev.id && rev.texto) S.pratoTexto = '';
        const novos = rev.novos; rev = null; await carregar();
        if (Object.keys(novos).length) { const { data } = await sb.from('corrida_perfil').update({ prato: { ...cfg(), apelidos: { ...cfg().apelidos, ...novos } } }).eq('user_id', uid).select().single(); if (data) S.perfil = data; }
        fecharSheet(); render(); toast(`${l.every((x) => x.planejada) ? `Planejado para ${quandoFoi(l[0].comido_em).replace(', ', ' às ')}` : l.length === 1 ? `Salvo em ${REFEICOES[l[0].refeicao]}, ${quandoFoi(l[0].comido_em)}` : 'Salvo'}: ${n0(l.reduce((s, x) => s + x.kcal, 0))} kcal.`);
      }); return true;
    }
    if (nome === 'plano-comi') {
      const r = todas().find((x) => String(x.id) === el.dataset.id); if (!r) return true;
      const em = el.dataset.agora ? new Date().toISOString() : r.comido_em;
      comCarga(el, () => gravar(sb.from('corrida_refeicoes').update({ planejada: false, comido_em: em, data: diaDe(em) }).eq('id', r.id).eq('user_id', S.sessao.user.id), `${REFEICOES[r.refeicao]} às ${horaDe(em)}: ${n0(somar(r.itens).kcal)} kcal no dia.`)); return true;
    }
    if (nome === 'prato-apagar' || nome === 'jejum-apagar') {
      if (!confirm('Apagar este registro?')) return true;
      comCarga(el, async () => { await gravar(sb.from('corrida_refeicoes').delete().eq('id', el.dataset.id).eq('user_id', S.sessao.user.id), 'Apagado.'); rev = null; fecharSheet(); }); return true;
    }
    if (nome === 'agua-somar') { somarAgua(el, el.dataset.ml); return true; }
    if (nome === 'agua-editar') { const r = refs().find((x) => String(x.id) === el.dataset.id); if (r) sheetAgua(r); return true; }
    if (nome === 'agua-meta') {
      abrirSheet(`<h3 style="font-size:22px;margin:0">Meta de água</h3><p class="muted pequeno" style="margin:4px 0 12px">Para dia sem treino; o treino soma sozinho. Pelo seu peso, o Pace sugere ${textoMl(aguaIdeal(cfg()))}.</p>
        <form class="form" id="form-agua-meta" novalidate><label class="campo">Meta em ml (vazio usa a sugerida)<input name="ml" inputmode="decimal" value="${cfg().aguaMeta || ''}" placeholder="${aguaIdeal(cfg())}"></label><button class="btn prim">Salvar</button></form>`); return true;
    }
    if (nome === 'hist-mais') { S.pratoHist = (S.pratoHist || 7) + 7; render(); return true; }
    if (nome === 'dia-fechar') {
      const d = dia();
      comCarga(el, async () => {
        const f = Object.fromEntries(Object.entries({ ...fechados(), [d]: new Date().toISOString() }).filter(([k]) => k >= somarDias(hoje(), -35)));
        await salvarPerfil({ prato: { ...cfg(), fechados: f } }, 'Dia fechado.');
        abrirSheet(`<h3 style="font-size:22px;margin:0 0 12px">Fechamento${d === hoje() ? ' de hoje' : ` · ${dataCurta(d)}`}</h3>${feedbackDia(saldo(d))}${feedbackAgua(d)}<button type="button" class="btn prim cheio" style="margin-top:12px" data-fechar>Pronto</button>`);
      }); return true;
    }
    if (nome === 'dia-reabrir') { const { [dia()]: _, ...f } = fechados(); comCarga(el, () => salvarPerfil({ prato: { ...cfg(), fechados: f } }, 'Dia reaberto.')); return true; }
    if (nome === 'jejum-desde') { marcarAgora(el, FIM, el.dataset.em); return true; }
    if (nome === 'jejum-marcar') { marcarAgora(el, el.dataset.txt); return true; }
    if (nome === 'jejum-programar') {
      const x = simular(document.getElementById('jejum-ate')?.value); if (!x?.ok) return true;
      comCarga(el, () => salvarPerfil({ prato: { ...cfg(), jejumAte: new Date(x.ate).toISOString() } }, `${inicioAtual() ? 'Combinado' : 'Combinado, conta quando você iniciar'}: até ${quandoFoi(x.ate).replace(', ', ' às ')}.`)); return true;
    }
    if (nome === 'jejum-meta-horas') { comCarga(el, () => salvarPerfil({ prato: { ...cfg(), jejumAte: null } }, 'Horário tirado.')); return true; }
    if (nome === 'jejum-editar') { const r = refs().find((x) => String(x.id) === el.dataset.id); if (r) sheetMarca(r); return true; }
    if (nome === 'jejum-cancelar') {
      if (!confirm('Cancelar este jejum? As refeições anotadas continuam.')) return true;
      comCarga(el, async () => { await salvarPerfil({ prato: { ...cfg(), jejumAte: null, jejumCancelados: [...cancelados(), new Date().toISOString()].filter((c) => diaDe(c) >= somarDias(hoje(), -35)) } }, 'Jejum cancelado.'); render(); }); return true;
    }
    if (nome === 'jejum-retomar') {
      const u = jejumAtual(refs(), new Date(), 0);
      comCarga(el, async () => { await salvarCancelados(cancelados().filter((c) => Date.parse(c) < u.desde.getTime()), 'O jejum voltou a contar.'); render(); }); return true;
    }
    if (nome === 'jejum-descartar') {
      comCarga(el, async () => { await salvarCancelados([...cancelados(), new Date(Number(el.dataset.t)).toISOString()], 'Jejum tirado do histórico.'); fecharSheet(); render(); }); return true;
    }
    if (nome === 'jejum-dia') {
      const [x] = historicoJejum(refs(), [el.dataset.diaJejum], diaDe, cancelados()); if (!x.horas) return true;
      abrirSheet(`<h3 style="font-size:22px;margin:0">Jejum de ${textoHoras(x.horas)}</h3><p class="muted pequeno" style="margin:4px 0 12px">Toque no horário que precisa corrigir.</p><div class="lista">${linhaReg('Início', x.regDe)}${linhaReg('Término', x.regAte)}</div><button class="btn cheio perigo" style="margin-top:12px" data-acao="jejum-descartar" data-t="${x.ate.getTime() - 1}">Não contar este jejum</button>`); return true;
    }
    if (nome === 'prato-atividade') {
      abrirSheet(`<h3 style="font-size:22px;margin:0">Outra atividade física</h3><p class="muted pequeno">As corridas sincronizadas e a força do Pace já entram sozinhas. Anote aqui só o resto.</p>
        <form class="form" id="form-ativ"><label class="campo">Atividade<select name="tipo">${Object.entries(ATIVIDADES).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
        <div class="grade2"><label class="campo">Minutos<input name="min" inputmode="numeric"></label><label class="campo">Calorias do relógio (se tiver)<input name="kcal" inputmode="numeric"></label></div><button class="btn prim">Somar ao dia</button></form>`); return true;
    }
    return false;
  }
  function aoRenderizar() {
    document.getElementById('prato-texto')?.addEventListener('input', (e) => { S.pratoTexto = e.target.value; sugerir(); });
    document.querySelector('.tela-prato #form-prato')?.addEventListener('submit', enviarDados);
    document.getElementById('jejum-meta')?.addEventListener('change', (e) => comCarga(null, () => salvarPerfil({ prato: { ...cfg(), jejum: Number(e.target.value), jejumAte: null } }, 'Meta de jejum salva.')));
    document.getElementById('jejum-ate')?.addEventListener('input', mostrarSimulacao); mostrarSimulacao();
    document.getElementById('form-kcal')?.addEventListener('submit', lancarDireto);
    document.getElementById('form-kcal')?.nome.addEventListener('keydown', (e) => { const f = e.target.form; if (e.key === 'Enter' && e.target.value.trim() && !f.kcal.value.trim()) { e.preventDefault(); abrirGoogle(e.target.value.trim(), f.kcal); } });
    document.getElementById('form-agua')?.addEventListener('submit', (e) => { e.preventDefault(); somarAgua(e.target.querySelector('button'), e.target.ml.value); });
    if (voz) pintarVoz('Ouvindo…');
  }
  setInterval(() => {
    const h = document.getElementById('jejum-h'); if (!h) return;
    const j = textoJejum(), b = document.getElementById('jejum-b'); h.textContent = j.h; h.style.color = j.ok ? 'var(--ok)' : ''; document.getElementById('jejum-t').textContent = j.t; const f = document.getElementById('jejum-f'); if (f && j.ok) f.textContent = `Fechou ${dizHoras(j.meta)}`; if (b) b.style.width = `${j.pc}%`;
  }, 20000);
  return { tela, carregar, acao, aoRenderizar, parar: pararVoz };
}
