// Prato: lê o que a pessoa contou (fala ou texto), soma as calorias, calcula o saldo do dia e o jejum.
// Só contas, sem tela e sem rede. Teste: node test/teste-prato.mjs
import { MICROS } from './micros.js';
import { ALIMENTOS, PELO_ID } from './alimentos.js';

export const REFEICOES = { cafe: 'Café da manhã', almoco: 'Almoço', lanche: 'Lanche', jantar: 'Jantar', ceia: 'Ceia', marca: 'Marcação de horário' };
export const HORA_TIPICA = { cafe: '08:00', almoco: '12:30', lanche: '16:00', jantar: '20:00', ceia: '22:30' };

// ---------- leitura do texto ----------
const semAcento = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const RADICAL = { paes: 'pao', maes: 'mae', gas: 'gas', arroz: 'arroz', mais: 'mais', tres: 'tres', nozes: 'noz', colheres: 'colher', acai: 'acai', pasteis: 'pastel', mes: 'mes', as: 'as', capuccinos: 'capuccino', japones: 'japones' };
export function radical(t) {
  if (RADICAL[t]) return RADICAL[t];
  if (t.length < 4 || !t.endsWith('s')) return t;
  if (/(oes|aes)$/.test(t)) return t.slice(0, -3) + 'ao';
  if (/eis$/.test(t)) return t.slice(0, -3) + 'el';
  if (/[ao]is$/.test(t) && t.length > 4) return t.slice(0, -2) + 'l';
  if (/[rz]es$/.test(t) && t.length > 4) return t.slice(0, -2);
  if (/ss$/.test(t)) return t;
  return t.slice(0, -1);
}
const chave = (s) => semAcento(s).replace(/[^a-z0-9%]+/g, ' ').trim().split(' ').map(radical).join(' ');
const FALADOS = new Map();
for (const a of ALIMENTOS) for (const n of a.ap) FALADOS.set(chave(n), a.id);
for (const a of ALIMENTOS) if (!FALADOS.has(chave(a.nome))) FALADOS.set(chave(a.nome), a.id);

const NUM = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, oitocentos: 800, novecentos: 900, mil: 1000 };
function numerosEmDigitos(txt) {
  const p = txt.split(' '), out = [];
  for (let i = 0; i < p.length; i++) {
    if (NUM[p[i]] === undefined) { out.push(p[i]); continue; }
    let v = NUM[p[i]], ordem = v >= 100 ? 100 : v >= 20 ? 10 : 1;
    while (p[i + 1] === 'e' && NUM[p[i + 2]] > 0) {
      const n = NUM[p[i + 2]], o = n >= 100 ? 100 : n >= 20 ? 10 : 1;
      if (o >= ordem || (ordem === 100 && v % 100)) break;
      v += n; ordem = o; i += 2;
    }
    out.push(String(v));
  }
  return out.join(' ');
}
const hm = (h, m) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
const minutos = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

// devolve o texto com marcas: @refeicao, #HH:MM (|p = a pessoa disse manhã/tarde/noite)
function preparar(texto, agora) {
  let s = ' ' + semAcento(texto).replace(/(\d)[.,](\d)/g, '$1_$2').replace(/(\d)\s*\/\s*(\d)/g, (_, a, b) => String(a / b).replace('.', '_')).replace(/[;.!?\n]/g, ' , ').replace(/,/g, ' , ').replace(/[^a-z0-9_:,%]+/g, ' ').replace(/:(?!\d)|(?<!\d):/g, ' , ')
    .replace(/(\d)(kcal|cal|kg|g|gr|ml|l)\b/g, '$1 $2').replace(/\s+/g, ' ').trim() + ' ';
  s = ' ' + numerosEmDigitos(s.trim()) + ' ';
  const marca = (h, m, per) => {
    h = Number(h); m = m === 'meia' ? 30 : Number(m || 0);
    if (h > 24 || m > 59) return null;
    if (per && /tarde|noite/.test(per) && h < 12) h += 12;
    return ` #${hm(h % 24, m)}${per ? '|p' : ''} `;
  };
  const atras = (n, min) => { const d = new Date(agora.getTime() - n * (min ? 1 : 60) * 60000); return ` #${hm(d.getHours(), d.getMinutes())}|p `; };
  const N = (x) => Number(String(x).replace('_', '.'));
  s = s.replace(/ (?:ha|faz) (\d[\d_]*) (horas?|minutos?)(?: atras)? /g, (_, n, u) => atras(N(n), u[0] === 'm')).replace(/ (\d[\d_]*) (horas?|minutos?) atras /g, (_, n, u) => atras(N(n), u[0] === 'm'))
    .replace(/ (?:agora ha pouco|agora mesmo|agora pouco|agora) /g, atras(0, true))
    .replace(/ (?:ao |a |por volta do |perto do )?meio dia( e meia)? /g, (_, m) => ` #12:${m ? '30' : '00'}|p `).replace(/ (?:a )?meia noite( e meia)? /g, (_, m) => ` #00:${m ? '30' : '00'}|p `);
  const PER = '(?: (?:d[ae]|a) (manha|tarde|noite|madrugada))?', PRE = '(?:as |a |pelas |la pelas |umas |por volta das |perto das )?';
  s = s.replace(new RegExp(` ${PRE}(\\d{1,2}) ?(?::|h) ?(\\d{2}) ?(?:h|horas|min|minutos)?${PER}(?= )`, 'g'), (t, h, m, p) => marca(h, m, p) ?? t)
    .replace(new RegExp(` ${PRE}(\\d{1,2}) ?(?:h|horas?)(?: e (\\d{2}|meia))?${PER}(?= )`, 'g'), (t, h, m, p) => marca(h, m, p) ?? t)
    .replace(new RegExp(` ${PRE}(\\d{1,2})(?: e (\\d{2}|meia))? (?:d[ae]) (manha|tarde|noite|madrugada)(?= )`, 'g'), (t, h, m, p) => marca(h, m, p) ?? t)
    .replace(/ (?:as|pelas|la pelas|por volta das) (\d{1,2})(?: e (\d{2}|meia))?(?= )(?! (?:gramas?|g|ml|fatias?|colher|colheres|copos?|unidades?) )/g, (t, h, m) => marca(h, m) ?? t);
  const PREP = '(?:de |do |no |na |pro |pra |para o |para a |depois do |depois da |a )?';
  const M = (re, id) => { s = s.replace(new RegExp(` ${re}(?= )`, 'g'), ` @${id}`); };
  M(`${PREP}cafe da manha`, 'cafe'); M(`${PREP}desjejum`, 'cafe'); M(`${PREP}(?:lanche|cafe) da tarde`, 'lanche'); M(`${PREP}lanche da manha`, 'lanche'); M(`${PREP}lanche da noite`, 'ceia');
  M('(?:no|pro|para o) cafe(?! (?:com|preto|puro) )', 'cafe'); M(`${PREP}(?:almoco|almocei|almocar)`, 'almoco'); M(`${PREP}(?:jantar|janta|jantei)`, 'jantar'); M(`${PREP}ceia`, 'ceia'); M('antes de dormir', 'ceia');
  M('(?:no|de|pro) lanche', 'lanche'); M('(?:lanchei|lanche)', 'lanche'); M('(?:durante a|pela|a|de|na) tarde(?: toda| inteira)?', 'lanche'); M('(?:pela|de|a|na) noite', 'jantar'); M('(?:pela|de) manha', 'cafe');
  return s.trim().split(/\s+/).filter(Boolean);
}

const KCAL = new Set(['kcal', 'cal', 'caloria', 'calorias', 'kcals', 'quilocaloria']);
const PESO = { g: 1, gr: 1, grama: 1, kg: 1000, quilo: 1000, kilo: 1000, ml: 1, mililitro: 1, l: 1000, litro: 1000 };
// unidade falada -> [medida do IBGE, gramas quando o alimento não tem a medida (null = porção padrão)]
const MEDIDA = { concha: ['concha', 100], escumadeira: ['escumadeira', 80], prato: ['prato_fundo', null, 200], pratinho: ['prato_de_sobremesa', null], copo: ['copo_medio', 200], copinho: ['copo_de_cafezinho', 80], xicara: ['', 150], caneca: ['caneca', 300],
  fatia: ['fatia', null], pedaco: ['pedaco', null], pedacinho: ['', null, 0, 0.5], porcao: ['', null], unidade: ['unidade', null], file: ['file', null], bife: ['bife', null], posta: ['', null], gomo: ['gomo', null], folha: ['folha', 8], rodela: ['rodela', 10], ramo: ['ramo', 10],
  lata: ['lata_350ml', null], latinha: ['lata_350ml', null], garrafa: ['garrafa_600ml', 600], garrafinha: ['', 500], taca: ['', 150], dose: ['', 50], scoop: ['', 30], medidor: ['', 30], punhado: ['punhado', 30], mao: ['punhado', 30], pote: ['', 170], potinho: ['', 100], pegador: ['', 110], sache: ['', null], pacote: ['', null],
  barra: ['', null], barrinha: ['', null], tigela: ['', 300], cuia: ['', 300], bola: ['', 60], fio: ['', 8], cacho: ['cacho', null], espeto: ['', 80], marmita: ['', null, 0, 1] };
const COLHER = { sopa: ['colher_de_sopa', 15], sobremesa: ['colher_de_sobremesa', 10], cha: ['colher_de_cha', 5], cafe: ['colher_de_cafe', 2], servir: ['colher_de_arroz', 45] };
const EXTRA = { e8: { unidade: 880, fatia: 110 }, e13: { unidade: 25, fatia: 25 }, 53: { fatia: 15 }, 16: { fatia: 60 }, 17: { fatia: 60 }, 18: { fatia: 60 }, 277: { lata_350ml: 120, unidade: 120 }, 319: { lata_350ml: 84 }, 495: { unidade: 25, barra: 90 }, 498: { barra: 90 }, 8: { unidade: 6 }, 9: { unidade: 13 }, 13: { unidade: 7 }, 45: { lata_350ml: 170 }, 588: { unidade: 2.5 }, 589: { unidade: 4 }, 558: { unidade: 1 }, 587: { unidade: 1.2 }, 521: { unidade: 4 }, 395: { unidade: 10 }, 401: { unidade: 100 }, e34: { unidade: 25 }, e54: { unidade: 0.5 }, e55: { unidade: 8 } };
const IGNORAR = new Set(('de do da dos das o a os as um uns umas comi comemos comendo comer tomei tomar tomando bebi beber ingeri foi foram era que eu ai dai entao tambem depois mais so apenas no na nos nas ao pro pra para por hoje ontem amanha vou vai quero pretendo planejo ali la bem tipo assim ne mesmo minha meu possui contem total cada junto dentro cima inteiro inteira toda todo tudo cheia cheio rasa raso '
  + 'grelhado grelhada assado assada cozido cozida refogado refogada caseiro caseira gostoso gostosa simples normal natural fresco fresca quente gelado gelada magro magra light temperado temperada picado picada fatiado fatiada feito feita passado passada frito frita puro pura branco branca integral pequeno pequena medio media grande caprichado caprichada '
  + 'meio meia cerca aproximadamente mais ou menos acho comecei terminei teve tinha estava estou fiz peguei pedi acompanhado acompanhada sopa sobremesa cha servir bastante muito muita pouco pouquinho pouca algum alguma alguns algumas outro outra fui quebrei jejum hora horas tarde noite manha durante nao nada ja pos treino pre antes corrida correr refeicao mim dia vez vezes copo').split(' ').map(radical));
const TAMANHO = { pequeno: 0.75, pequena: 0.75, grande: 1.3, caprichado: 1.4, caprichada: 1.4 };
const VAGO = { pouco: 0.5, pouquinho: 0.4, pouca: 0.5, bastante: 1.5, muito: 1.5, muita: 1.5 };

export function item(id, g, extra = {}) {
  const a = PELO_ID.get(String(id)), q = Math.round(g * 10) / 10, f = q / 100, r = (x) => Math.round(x * f * 10) / 10;
  return { id: a.id, nome: a.nome, g: q, kcal: Math.round(a.k * f), p: r(a.p), c: r(a.c), gord: r(a.g), ...(a.est ? { est: true } : {}), ...extra };
}
const r1 = (x) => Math.round(x * 10) / 10;

// ---------- unidade em que a quantidade aparece na conferência ----------
// x.un = unidade escolhida, x.q = quantidade nela; x.g continua sempre em g (ou ml) e é o que vale para as contas
const NOME_UN = { unidade: 'unid.', unidade_pequena: 'unid. pequena', porcao: 'porção', metade: 'metade', fatia: 'fatia', pedaco: 'pedaço', bife: 'bife', file: 'filé', gomo: 'gomo', folha: 'folha', rodela: 'rodela', ramo: 'ramo', cacho: 'cacho', punhado: 'punhado', barra: 'barra',
  colher_de_sopa: 'colher de sopa', colher_de_sobremesa: 'colher de sobremesa', colher_de_cha: 'colher de chá', colher_de_cafe: 'colher de café', colher_de_arroz: 'colher de servir', concha: 'concha', escumadeira: 'escumadeira', prato_fundo: 'prato fundo', prato_raso: 'prato raso', prato_de_sobremesa: 'prato de sobremesa',
  copo_medio: 'copo médio', copo_americano: 'copo americano', copo_grande: 'copo grande', copo_de_requeijao: 'copo de requeijão', copo_de_cafezinho: 'copinho de café', xicara_de_cha: 'xícara de chá', xicara_de_cafe: 'xícara de café', caneca: 'caneca', lata_350ml: 'lata', garrafa_600ml: 'garrafa' };
const LIQUIDO = /^(leite|cafe|cha|suco|refrigerante|guarana|cerveja|agua|vinho|destilado|caipirinha|vitamina|energetico|capuccino|bebida|cana|caldo de cana|chimarrao|isotonico)\b/;
const liquido = (x) => LIQUIDO.test(chave(x.nome)) && !/\b(em )?po\b/.test(chave(x.nome));
const pesoUnidade = (a) => EXTRA[a.id]?.unidade ?? a.med.unidade;
// quanto pesa 1 de cada medida: [[chave, nome, g]]; peso 0 = não se sabe (calorias aprendidas sem peso)
export function medidasDe(x, produtos = []) {
  const a = PELO_ID.get(String(x.id)), out = [];
  if (a) {
    const med = { ...a.med, ...(EXTRA[a.id] || {}) }, un = pesoUnidade(a);
    if (un) out.push(['unidade', 'unid.', un]);
    for (const k in NOME_UN) if (k !== 'unidade' && med[k]) out.push([k, NOME_UN[k], med[k]]);
    if (!un) out.push(['porcao', 'porção', a.porcao]);
  } else {
    const meu = produtos.find((y) => y.id === x.id), pu = x.pu ?? meu?.porcao;
    if (pu != null) out.push(x.id === 'meu' ? ['unidade', 'unid.', pu] : ['porcao', 'porção', pu]);
    if (meu?.emb && meu.emb !== pu) out.push(['embalagem', 'embalagem', meu.emb]);
  }
  const l = [['g', 'gramas', 1], ['kg', 'quilos', 1000]], m = [['ml', 'ml', 1], ['l', 'litros', 1000]];
  return [...out, ...(liquido(x) ? [...m, ...l] : [...l, ...m])];
}
export const contavel = (un) => un === 'unidade' || un === 'porcao';
// unidade e quantidade a mostrar; o que já foi escolhido vale, e o resto aparece em gramas ou ml
export function quantidadeDe(x, produtos) {
  const l = medidasDe(x, produtos), m = l.find(([k]) => k === x.un);
  if (m && x.q > 0 && (!m[2] || Math.abs(x.q * m[2] - x.g) <= Math.max(0.1, x.g * 0.01))) return { un: m[0], q: x.q, l };
  const un = m && m[2] ? m[0] : l.find(([, , g]) => g === 1)[0], g = m && m[2] ? m[2] : 1;
  return { un, q: x.g ? emUnidade(x.g, g) : null, l };
}
export const emUnidade = (g, peso) => (peso === 1 ? g : Number((g / peso).toPrecision(3)));
// 1 ovo, 2 pães: quando a unidade tem peso parecido com o da porção, é nela que a pessoa conta
export function itemContado(id, q = 1) {
  const a = PELO_ID.get(String(id)), u = pesoUnidade(a), conta = u && u >= a.porcao * 0.6 && u <= a.porcao * 1.7;
  return { ...item(a.id, (conta ? u : a.porcao) * q, { padrao: true }), vezes: q, ...(conta ? { un: 'unidade', q } : {}) };
}
const pesoDe = (a, med) => a.med[med] ?? EXTRA[a.id]?.[med];
function gramas(a, q, un, mult) {
  if (un?.peso) return [q * un.peso, false];
  const n = q ?? 1;
  if (!un) {
    if (q == null) return [a.porcao * mult, true];
    const u = EXTRA[a.id]?.unidade ?? a.med.unidade ?? a.porcao;
    return [n * u * mult, false];
  }
  const [med, geral, minimo = 0, fator = 1] = un.m;
  let base = (med && (EXTRA[a.id]?.[un.nome] ?? pesoDe(a, med))) || EXTRA[a.id]?.[un.nome] || geral || Math.max(a.porcao, minimo);
  return [n * base * fator * mult, false];
}

function lerItens(tokens, apelidos) {
  const grupos = [];
  let g = { hora: null, dito: false, itens: [], desconhecidos: [] }, pend = {}, resto = [], negar = false, ultimo = null, sep = true, solto = null, colado = null;
  const ditos = new WeakMap(); // como a pessoa chamou cada item reconhecido
  // calorias ditas pela pessoa valem como estão, sem conta por peso
  const meu = (d, kcal) => ({ id: 'meu', nome: d.termo.charAt(0).toUpperCase() + d.termo.slice(1), g: d.peso || 0, kcal, p: 0, c: 0, gord: 0, fixo: true, termo: d.termo, vezes: d.peso ? 1 : d.q || 1 });
  const temItem = () => g.itens.length || g.desconhecidos.length;
  const soltar = () => {
    if (resto.length) {
      const d = { termo: resto.join(' ').replace(/( de)+$/, ''), q: pend.q ?? null, peso: pend.un?.peso ? pend.q * pend.un.peso : null };
      if (pend.kcal != null) { ultimo = meu(d, pend.kcal); g.itens.push(ultimo); solto = null; } else { g.desconhecidos.push(d); solto = d; ditos.set(d, colado); ultimo = null; }
      pend = {}; colado = null;
    }
    resto = [];
  };
  const achar = (i) => {
    for (let n = Math.min(6, tokens.length - i); n > 0; n--) {
      const c = tokens.slice(i, i + n).map(radical).join(' ');
      if (apelidos.has(c)) return { n, ap: apelidos.get(c) };
      if (FALADOS.has(c)) return { n, id: FALADOS.get(c) };
    }
    return null;
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i], r = radical(t);
    if (t[0] === '#') {
      soltar();
      const depois = tokens.slice(i + 1).some((x, k) => achar(i + 1 + k));
      if (temItem() && (g.hora || depois)) { grupos.push(g); g = { hora: null, dito: false, itens: [], desconhecidos: [] }; }
      g.hora = t.slice(1, 6); g.dito = t.endsWith('|p'); pend = {}; ultimo = null; sep = true; continue;
    }
    if (t === ',' || t === 'e' || t === 'com' || t === 'mais') { 
      // "um pão e meio" (mas não "um pão e meia maçã")
      if (t === 'e' && ultimo && !sep && /^mei[ao]$/.test(tokens[i + 1] || '') && !achar(i + 2) && !MEDIDA[radical(tokens[i + 2] || '')] && radical(tokens[i + 2] || '') !== 'duzia') { for (const k of ['g', 'kcal', 'p', 'c', 'gord']) ultimo[k] = Math.round(ultimo[k] * 15) / 10; ultimo.kcal = Math.round(ultimo.kcal); delete ultimo.padrao; i++; continue; }
      if (t === 'e' && pend.q != null && /^mei[ao]$/.test(tokens[i + 1] || '')) { pend.q += 0.5; i++; continue; }
      soltar(); if (t === ',' || t === 'com') negar = false; sep = true; continue;
    }
    if (t === 'sem') { soltar(); negar = true; continue; }
    if (/^\d/.test(t)) {
      const q = Number(t.replace('_', '.')), un = radical(tokens[i + 1] || '');
      // "arroz 150 gramas": o peso veio depois do alimento
      if (PESO[un] && ultimo?.padrao && !sep && !resto.length && tokens[i + 2] !== 'de') { const novo = item(ultimo.id, q * PESO[un]); delete ultimo.padrao; Object.assign(ultimo, novo); i++; continue; }
      if (KCAL.has(un)) {
        const k = Math.round(Number(t.replace(/^(\d)_(\d{3})$/, '$1$2').replace('_', '.')));
        if (tokens[i + 2] === 'de' && !resto.length) { soltar(); pend = { kcal: k }; i++; continue; } // "90 calorias de bombom"
        const pesoSolto = pend.un?.peso && !resto.length ? pend.q * pend.un.peso : null; soltar();
        if (solto) {
          // "bombom xablau 90 calorias": é um alimento só, não um bombom da tabela mais um desconhecido
          const c = ditos.get(solto); if (c && g.itens.includes(c)) { g.itens.splice(g.itens.indexOf(c), 1); solto.termo = `${ditos.get(c)} ${solto.termo}`; solto.q ??= c.vezes ?? null; g.desconhecidos.at(-1) !== solto && g.desconhecidos.push(solto); }
          g.desconhecidos.splice(g.desconhecidos.indexOf(solto), 1); ultimo = meu({ ...solto, peso: solto.peso || pesoSolto }, k); g.itens.push(ultimo); solto = null; }
        else if (ultimo) { ultimo.kcal = k; ultimo.fixo = true; delete ultimo.padrao; if (pesoSolto) ultimo.g = pesoSolto; }
        if (ultimo && tokens[i + 2] === 'cada') { ultimo.kcal *= ultimo.vezes || 1; i++; }
        pend = {}; i++; continue;
      }
      soltar(); pend = { q, mult: 1 }; continue;
    }
    if (/^mei[ao]$/.test(t)) { if (radical(tokens[i + 1] || '') === 'duzia') { pend = { q: 6 }; i++; } else if (pend.un) pend.q = (pend.q ?? 1) + 0.5; else pend = { q: 0.5 }; continue; }
    if (t === 'metade') { pend = { q: 0.5 }; continue; }
    if (r === 'duzia') { pend.q = (pend.q ?? 1) * 12; continue; }
    const a = achar(i);
    // unidade: "2 fatias de", "1 bife" (alimento) x "1 bife de fígado" (unidade)
    if (PESO[r] && pend.q != null) { pend.un = { peso: PESO[r], nome: { l: 'l', litro: 'l', ml: 'ml', mililitro: 'ml', kg: 'kg', quilo: 'kg', kilo: 'kg' }[r] || 'g' }; continue; }
    if (r === 'colher' || r === 'colherada' || r === 'colherzinha') {
      soltar(); let k = i + 1; while (['cheia', 'rasa', 'de'].includes(radical(tokens[k] || ''))) k++;
      const tipo = COLHER[tokens[k]] && (tokens[k] !== 'cafe' && tokens[k] !== 'cha' || tokens[k + 1] === 'de') ? tokens[k] : null;
      pend = { q: pend.q ?? 1, un: { nome: 'colher', m: COLHER[tipo || (r === 'colherzinha' ? 'cha' : 'sopa')] }, mult: 1 }; if (tipo) i = k; continue;
    }
    if (MEDIDA[r] && (!a || a.n === 1)) {
      const prox = tokens[i + 1] === 'de' || TAMANHO[tokens[i + 1]];
      if (!a || prox) { soltar(); pend = { q: pend.q ?? 1, un: { nome: r, m: MEDIDA[r] }, mult: 1 }; if (TAMANHO[tokens[i + 1]]) { pend.mult = TAMANHO[tokens[i + 1]]; i++; } continue; }
    }
    if (a) {
      soltar(); const fala = tokens.slice(i, i + a.n).join(' '); i += a.n - 1;
      if (negar) { negar = false; pend = {}; continue; }
      // "pizza de frango", "bolo de cenoura": o que vem depois do "de" só detalha
      if (tokens[i + 1] === 'de' && /^[a-z]/.test(tokens[i + 2] || '')) { const d = achar(i + 2); i += 1 + (d ? d.n : 1); }
      let mult = pend.mult ?? 1; const seg = tokens[i + 1];
      if (TAMANHO[seg]) { mult *= TAMANHO[seg]; i++; }
      if (a.ap?.kcal != null) { const f = pend.un?.peso ? (pend.q ?? 1) * pend.un.peso / (a.ap.g || 1) : (pend.q ?? 1) * mult; ultimo = { ...a.ap, pu: a.ap.g || 0, ...(pend.un?.peso ? {} : { un: a.ap.id === 'meu' ? 'unidade' : 'porcao', q: f, vezes: f }), g: r1(a.ap.g * f), kcal: Math.round(a.ap.kcal * f), p: r1((a.ap.p || 0) * f), c: r1((a.ap.c || 0) * f), gord: r1((a.ap.gord || 0) * f) }; }
      else { const al = PELO_ID.get(a.id || a.ap.id), [gr, padrao] = gramas(al, pend.q, pend.un, mult); ultimo = item(al.id, gr, padrao || pend.vago ? { padrao: true } : {}); if (!pend.un) ultimo.vezes = (pend.q ?? 1) * mult;
        const n = pend.q ?? 1, cont = !pend.un && pend.q == null && mult === 1 && !pend.vago ? itemContado(al.id) : null;
        if (cont?.un) ultimo = cont;
        else if (pend.un?.peso) { const l = pend.un.nome; if (l) Object.assign(ultimo, { un: l, q: n * pend.un.peso / (l === 'l' || l === 'kg' ? 1000 : 1) }); }
        else if (pend.un || (pend.q != null && mult === 1)) { // "2 ovos", "uma concha de feijão": mostra do jeito que foi dito
          const k = pend.un ? pend.un.m[0] || pend.un.nome : pesoUnidade(al) ? 'unidade' : 'porcao', m = medidasDe(ultimo).find((y) => y[0] === k); if (m && Math.abs(m[2] * n - ultimo.g) <= 0.1) Object.assign(ultimo, { un: k, q: n });
        } }
      solto = null; ditos.set(ultimo, fala); if (pend.kcal != null) { ultimo.kcal = pend.kcal; ultimo.fixo = true; delete ultimo.padrao; }
      if (r === 'churrasco' && !pend.un) ultimo.geral = true;
      g.itens.push(ultimo); pend = {}; sep = false; continue;
    }
    if (VAGO[t] && (tokens[i + 1] === 'de' || tokens[i + 1])) { pend = { mult: VAGO[t], vago: true }; continue; }
    if (TAMANHO[t]) { pend.mult = (pend.mult ?? 1) * TAMANHO[t]; continue; }
    if (t === 'nao') { negar = true; continue; }
    if (IGNORAR.has(r)) { if (resto.length && t === 'de') resto.push(t); continue; }
    if (negar) { negar = false; continue; }
    if (!resto.length && !sep && ultimo && g.itens.at(-1) === ultimo) colado = ultimo;
    resto.push(t);
  }
  soltar(); grupos.push(g);
  for (const x of grupos) x.desconhecidos = x.desconhecidos.map((d) => ({ ...d, termo: d.termo.replace(/( de)+$/, '') })).filter((d) => d.termo.length > 2);
  // "churrasco com picanha e linguiça": conta só as carnes ditas
  for (const x of grupos) { if (x.itens.length > 1) x.itens = x.itens.filter((k) => !k.geral); x.itens.forEach((k) => delete k.geral); }
  return grupos.filter((x) => x.itens.length || x.desconhecidos.length || x.hora);
}

const FAIXA = { cafe: [240, 660], almoco: [630, 960], lanche: [540, 1140], jantar: [1020, 1439], ceia: [1200, 1439] };
export function refeicaoDaHora(h) {
  const m = minutos(h);
  return m < 240 ? 'ceia' : m < 630 ? 'cafe' : m < 660 ? 'lanche' : m < 900 ? 'almoco' : m < 1110 ? 'lanche' : m < 1350 ? 'jantar' : 'ceia';
}
// "jantei às 8" = 20h
function ajustarHora(ref, h, dito) {
  if (!h || dito || !FAIXA[ref]) return h;
  const m = minutos(h), [a, b] = FAIXA[ref];
  return m < a && m + 720 >= a && m + 720 <= b ? hm(Math.floor(m / 60) + 12, m % 60) : h;
}

// "amanhã" dito de madrugada (antes das 4h) é o dia que já começou no relógio
export const diasAdiante = (texto, hora) => (/(^|[^a-z])amanh[ãa](?![a-z])/i.test(String(texto).normalize('NFC')) && hora >= '04:00' ? 1 : 0);

// texto -> [{ refeicao|null, hora|null, itens, desconhecidos }]; apelidos: o que a pessoa já ensinou { termo: {id} | {nome,g,kcal,...} }
export function lerRefeicoes(texto, { agora = new Date(), apelidos = {} } = {}) {
  const ap = new Map(Object.entries(apelidos).map(([k, v]) => [chave(k), v]));
  const toks = preparar(texto, agora), partes = [{ ref: null, t: [] }];
  for (const t of toks) { if (t[0] === '@') partes.push({ ref: t.slice(1), t: [] }); else partes.at(-1).t.push(t); }
  const tem = (p) => lerItens(p.t, ap).some((x) => x.itens.length || x.desconhecidos.length);
  let segs;
  if (partes.length > 1 && tem(partes[0]) && !tem(partes.at(-1))) {
    // "2 ovos no café e arroz no almoço": a refeição vem depois do que comeu
    segs = partes.slice(1).map((p, i) => ({ ref: p.ref, t: i === partes.length - 2 ? [...partes[i].t, ...p.t] : partes[i].t }));
  } else {
    // "... e ao meio-dia almocei": a hora no fim do trecho é da próxima refeição, se combinar mais com ela
    for (let i = 0; i < partes.length - 1; i++) {
      const t = partes[i].t, k = t.findLastIndex((x) => x[0] === '#');
      if (k < 0 || t.slice(k + 1).some((x) => ![',', 'e', 'eu', 'ai', 'depois', 'comi', 'foi', 'o'].includes(x))) continue;
      const cabe = (ref) => { if (!ref) return false; const m = minutos(ajustarHora(ref, t[k].slice(1, 6), t[k].endsWith('|p'))); return m >= FAIXA[ref][0] && m <= FAIXA[ref][1]; };
      if (cabe(partes[i + 1].ref) && !cabe(partes[i].ref) || !partes[i].ref && !tem(partes[i])) partes[i + 1].t.unshift(...t.splice(k, 1));
    }
    segs = partes;
  }
  const out = [];
  for (const s of segs) for (const g of lerItens(s.t, ap)) {
    if (!g.itens.length && !g.desconhecidos.length) continue;
    const hora = ajustarHora(s.ref, g.hora, g.dito), igual = s.ref && out.find((o) => o.refeicao === s.ref && (!hora || !o.hora || o.hora === hora));
    if (igual) { igual.itens.push(...g.itens); igual.desconhecidos.push(...g.desconhecidos); igual.hora ||= hora; }
    else out.push({ refeicao: s.ref, hora, itens: g.itens, desconhecidos: g.desconhecidos });
  }
  return out;
}

const NOMES = ALIMENTOS.map((a) => ({ a, t: chave(a.nome), todos: [chave(a.nome), ...a.ap.map(chave)] }));
export function buscarAlimento(q, n = 8) {
  const ps = chave(q).split(' ').filter((x) => x && x !== 'de');
  if (!ps.length) return [];
  const nota = ({ a, todos }) => Math.max(...todos.map((t) => { const w = t.split(' '); return ps.every((p) => w.some((x) => x.startsWith(p))) ? (t === ps.join(' ') ? 100 : w[0].startsWith(ps[0]) ? 50 : 20) + (ps.every((p) => w.includes(p)) ? 20 : 0) - t.length / 10 + (a.ap.length ? 15 : 0) : -1; }));
  return NOMES.map((x) => [nota(x), x.a]).filter(([s]) => s > -1).sort((x, y) => y[0] - x[0]).slice(0, n).map(([, a]) => a);
}
// nome falado que casou com a busca quando ele não aparece no nome da tabela ("caturra" -> Banana nanica)
export function outroNome(a, q) {
  const ps = chave(q).split(' ').filter((x) => x && x !== 'de'), casa = (t) => { const w = chave(t).split(' '); return ps.every((p) => w.some((x) => x.startsWith(p))); };
  return casa(a.nome) ? null : a.ap.find(casa) || null;
}

// jeito de escrever um alimento que o leitor entende de volta como ele mesmo (null se não houver)
export function falaDe(a, q = '') {
  const volta = (t) => { const g = lerRefeicoes(t); return g.length === 1 && g[0].itens.length === 1 && !g[0].desconhecidos.length && g[0].itens[0].id === a.id; };
  return [outroNome(a, q), a.nome.toLowerCase().replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim(), ...a.ap].find((t) => t && volta(t)) || null;
}
// o alimento que está sendo digitado no fim do texto: { q, ini } ou null
export function trechoFinal(texto, temResultado) {
  const m = [...String(texto).matchAll(/[\p{L}%]+/gu)], fim = m.at(-1); if (!fim || String(texto).slice(fim.index + fim[0].length).trim()) return null;
  const corta = new Set(['e', 'com', 'mais', 'sem', 'comi', 'tomei']), vazias = new Set(['de', 'do', 'da', 'um', 'uma', 'o', 'a', 'no', 'na', 'g', 'gr', 'ml', 'kg', 'gramas', 'grama']);
  let k = m.length; while (k > 0 && m.length - k < 4 && !corta.has(m[k - 1][0].toLowerCase()) && (k === m.length || /^\s+$/.test(texto.slice(m[k - 1].index + m[k - 1][0].length, m[k].index)))) k--;
  for (; k < m.length; k++) {
    if (vazias.has(m[k][0].toLowerCase())) continue;
    if (/^(caf[eé]|almo[cç]o|jantar?|lanche|ceia)$/i.test(m[k][0]) && /^(no|do|pro|na)$/i.test(m[k - 1]?.[0] || '')) return null;
    const q = texto.slice(m[k].index).trim(); if (q.length >= 3 && temResultado(q)) return { q, ini: m[k].index };
  }
  return null;
}

// ---------- produtos da pessoa e da internet ----------
// produto = { id, nome, porcao (g ou ml), kcal, p, c, gord } sempre por porção, como no rótulo
export const itemProduto = (x, g = x.porcao, nota = {}) => { const f = g / x.porcao; return { id: x.id, nome: x.nome, g: r1(g), kcal: Math.round(x.kcal * f), p: r1((x.p || 0) * f), c: r1((x.c || 0) * f), gord: r1((x.gord || 0) * f), ...nota }; };
export function buscarProdutos(l, q) {
  const ps = chave(q).split(' ').filter((x) => x && x !== 'de');
  return ps.length ? l.filter((x) => { const w = chave(x.nome).split(' '); return ps.every((p) => w.some((y) => y.startsWith(p))); }) : [];
}
// junta o que a pessoa ensinou com os produtos dela; { produto: id } aponta para o cadastro, que pode mudar ou sumir
export function apelidosCom(apelidos = {}, produtos = []) {
  const por = new Map(produtos.map((x) => [x.id, x])), out = Object.fromEntries(produtos.map((x) => [x.nome, itemProduto(x)]));
  for (const [k, v] of Object.entries(apelidos)) { if (!v.produto) out[k] = v; else if (por.has(v.produto)) out[k] = itemProduto(por.get(v.produto)); }
  return out;
}
export function conferirProduto(x) {
  if (!x.nome || x.nome.length < 3) return 'Dê um nome ao produto.';
  if (!(x.porcao > 0 && x.porcao <= 2000)) return 'Confira a porção, em gramas ou ml.';
  if (!(x.kcal >= 0 && x.kcal <= 5000)) return 'Informe as calorias da porção.';
  if ([x.p, x.c, x.gord].some((v) => !(v >= 0))) return 'Confira proteína, carboidrato e gordura.';
  if (x.kcal / x.porcao > 9.3) return `${Math.round(x.kcal)} kcal em ${r1(x.porcao)} g não é possível: nem gordura pura chega a isso. Confira se pegou kcal, e não kJ, e a porção certa.`;
  if (x.p + x.c + x.gord > x.porcao * 1.05) return 'Proteína, carboidrato e gordura somam mais que o peso da porção. Confira o rótulo.';
  return null;
}
// resposta do Open Food Facts (busca ou código de barras) -> produtos por porção
export function lerOFF(j) {
  const vistos = new Set();
  return (j?.hits || (j?.product ? [j.product] : [])).map((x) => {
    const n = x.nutriments || {}, num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
    const k = num(n['energy-kcal_100g']) ?? (num(n['energy-kj_100g'] ?? n.energy_100g) != null ? (n['energy-kj_100g'] ?? n.energy_100g) / 4.184 : null), base = String(x.product_name_pt || x.product_name || '').trim(), marca = String((Array.isArray(x.brands) ? x.brands[0] : x.brands) || '').split(',')[0].replace(/^[a-z]{2}:/, '').replace(/-/g, ' ').trim().replace(/^./, (c) => c.toUpperCase());
    const q = num(x.serving_quantity), porcao = q > 0 && q <= 2000 ? r1(q) : 100, f = porcao / 100, m = (c) => { const v = num(n[`${c}_100g`]); return v == null ? null : r1(v * f); };
    const mais = Object.fromEntries([['acucar', 'sugars', 1], ['sat', 'saturated-fat', 1], ['fibra', 'fiber', 1], ['sodio', 'sodium', 1000]].map(([c, o, k]) => [c, num(n[`${o}_100g`]) == null ? null : r1(num(n[`${o}_100g`]) * k)]).filter(([, v]) => v != null && v >= 0));
    const emb = /^(g|ml)$/i.test(x.product_quantity_unit || 'g') ? num(x.product_quantity) : null;
    if (!base || k == null || k < 0 || k > 905) return null;
    return { nome: (marca && !chave(base).includes(chave(marca)) ? `${base} ${marca}` : base).slice(0, 80), porcao, kcal: Math.round(k * f), p: m('proteins'), c: m('carbohydrates'), gord: m('fat'), cod: String(x.code || j.code || ''), ...(Object.keys(mais).length ? { mais } : {}), ...(emb >= 5 && emb <= 2000 ? { emb: r1(emb) } : {}) };
  }).filter((x) => { if (!x) return false; const c = `${chave(x.nome)}|${x.porcao}|${x.kcal}`; if (vistos.has(c)) return false; vistos.add(c); return true; })
    .sort((a, b) => /^(789|790)/.test(b.cod) - /^(789|790)/.test(a.cod)); // códigos do Brasil primeiro
}
// código de barras: o mesmo produto pode vir com ou sem zeros à esquerda (UPC de 12 dígitos, EAN de 13)
const semZeros = (c) => String(c || '').replace(/\D/g, '').replace(/^0+/, '');
export const mesmoCodigo = (a, b) => !!semZeros(a) && semZeros(a) === semZeros(b);
// resposta da busca por código -> produto preenchido; só com o nome, se a base não tem a tabela nutricional; ou null
export function produtoDoCodigo(j, cod) {
  const [x] = lerOFF(j); if (x) return { ...x, cod };
  const p = j?.product, nome = String(p?.product_name_pt || p?.product_name || '').trim(), marca = String(p?.brands || '').split(',')[0].trim();
  return nome ? { nome: (marca && !chave(nome).includes(chave(marca)) ? `${nome} ${marca}` : nome).slice(0, 80), cod, semTabela: true } : null;
}
// calorias que não fecham com proteína, carboidrato e gordura (4/4/9): dado de voluntário com erro de digitação
export const contaFecha = (x) => [x.p, x.c, x.gord].some((v) => v == null) || Math.abs(x.p * 4 + x.c * 4 + x.gord * 9 - x.kcal) <= Math.max(25, x.kcal * 0.3);
const MAIS = { acucar: ['açúcares', 'g'], sat: ['gordura saturada', 'g'], fibra: ['fibra', 'g'], sodio: ['sódio', 'mg'] };
export const textoMais = (mais, porcao) => Object.entries(MAIS).filter(([k]) => mais?.[k] != null).map(([k, [t, u]]) => { const v = mais[k] * porcao / 100; return `${t} ${(u === 'mg' ? Math.round(v) : r1(v)).toLocaleString('pt-BR')} ${u}`; }).join(' · ');
export const somar = (itens) => itens.reduce((s, x) => ({ kcal: s.kcal + (x.kcal || 0), p: s.p + (x.p || 0), c: s.c + (x.c || 0), gord: s.gord + (x.gord || 0) }), { kcal: 0, p: 0, c: 0, gord: 0 });

// ---------- gasto e limite do dia ----------
export const ROTINAS = { sentado: ['Quase sempre sentado', 1.2], misto: ['Parte em pé, parte sentado', 1.35], pe: ['Em pé ou andando quase o dia todo', 1.5], pesado: ['Trabalho físico pesado', 1.7] };
export const OBJETIVOS = { manter: ['Manter o peso', 0], leve: ['Perder devagar (cerca de 0,25 kg por semana)', -275], moderado: ['Perder (cerca de 0,5 kg por semana)', -550], ganhar: ['Ganhar devagar (cerca de 0,25 kg por semana)', 275] };
export const idadeEm = (nasc, dia) => Number(dia.slice(0, 4)) - Number(nasc.slice(0, 4)) - (dia.slice(5) < nasc.slice(5) ? 1 : 0);
export const imc = (c) => c.peso / (c.altura / 100) ** 2;
export const completo = (c) => !!(c && c.peso && c.altura && c.nasc && c.sexo);
// Mifflin-St Jeor (1990) × rotina + objetivo; nunca abaixo do gasto em repouso
export function metaBase(c, dia) {
  const idade = idadeEm(c.nasc, dia), repouso = 10 * c.peso + 6.25 * c.altura - 5 * idade + (c.sexo === 'm' ? 5 : -161);
  const gasto = repouso * (ROTINAS[c.rotina] || ROTINAS.sentado)[1];
  let ajuste = (OBJETIVOS[c.objetivo] || OBJETIVOS.manter)[1], motivo = null;
  if (ajuste < 0 && (imc(c) < 18.5 || idade < 18)) { ajuste = 0; motivo = idade < 18 ? 'idade' : 'imc'; }
  const pedido = ajuste;
  let base = gasto + ajuste;
  if (base < repouso) { base = repouso; motivo = 'piso'; }
  return { idade, repouso: Math.round(repouso), gasto: Math.round(gasto), base: Math.round(base), ajuste: Math.round(base) - Math.round(gasto), pedido, motivo };
}
export const ATIVIDADES = { caminhada: ['Caminhada', 3.5], bike: ['Bicicleta', 7], musculacao: ['Musculação', 5], natacao: ['Natação', 7], futebol: ['Futebol', 8], funcional: ['Funcional / crossfit', 7], corrida: ['Corrida', 9.5], outra: ['Outra', 5] };
export const kcalAtividade = (tipo, min, peso) => Math.round(((ATIVIDADES[tipo] || ATIVIDADES.outra)[1] - 1) * peso * min / 60);
// tudo o que foi treinado no dia: corridas do relógio, força do Pace e o que a pessoa anotou
export function treinosDoDia(dia, { atividades = [], forca = [], extras = [], peso = 70 }) {
  const n = (x) => Number(x) || 0;
  return [...atividades.filter((a) => a.data === dia).map((a) => { const cal = n(a.extras?.calorias); return { nome: a.nome || 'Corrida', kcal: Math.round(cal || n(a.distancia_m) / 1000 * peso), fonte: cal ? 'relógio' : 'estimativa' }; }),
    ...forca.filter((f) => f.data === dia).map(() => ({ nome: 'Força', kcal: Math.round(2.5 * peso * 35 / 60), fonte: 'estimativa' })),
    ...extras.filter((x) => x.data === dia && x.refeicao === 'treino').map((x) => ({ id: x.id, nome: x.texto || 'Atividade', kcal: n(x.kcal), fonte: 'anotado' }))];
}
// metas do dia, que somam o limite de calorias: proteína por peso, gordura 25% das calorias (OMS 2023: até 30%; IOM: 20 a 35%), carboidrato com o que resta
// fibra: OMS 2023; cálcio e ferro: ingestão recomendada do IOM (2011 e 2001)
export function metasNutri(c, limite, idade) {
  const p = 1.6 * c.peso, gord = limite * 0.25 / 9, m = c.sexo === 'm', jovem = idade < 19;
  return { p, gord, c: Math.max(0, (limite - p * 4 - gord * 9) / 4), fib: 25, ca: jovem ? 1300 : idade > 70 || (!m && idade > 50) ? 1200 : 1000, fe: jovem ? (m ? 11 : 15) : m || idade > 50 ? 8 : 18 };
}
// pelo id e pelo peso, na hora de mostrar: vale também para o que foi anotado antes. semDado = alimentos que ficaram fora da conta
export function micros(itens) {
  const t = { fib: 0, ca: 0, fe: 0 }, semDado = new Set();
  for (const x of itens) {
    const m = MICROS[x.id]; if (!m || m.includes(null) || !(x.g > 0)) { if (x.kcal > 0) semDado.add(x.nome); if (!m) continue; }
    ['fib', 'ca', 'fe'].forEach((k, i) => { t[k] += (m[i] || 0) * (x.g || 0) / 100; });
  }
  return { ...t, semDado: [...semDado] };
}
const comida = (r) => !['treino', 'marca', 'agua'].includes(r.refeicao);
export function saldoDoDia(dia, cfg, refs, dados) {
  const b = metaBase(cfg, dia), treinos = treinosDoDia(dia, { ...dados, extras: refs, peso: cfg.peso });
  const treino = treinos.reduce((s, t) => s + t.kcal, 0), l = refs.filter((r) => r.data === dia && comida(r)), t = somar(l.flatMap((r) => r.itens));
  const limite = b.base + treino;
  return { ...b, treinos, treino, limite, gastoTotal: b.gasto + treino, ...t, comido: t.kcal, resta: limite - t.kcal, refeicoes: l.length };
}
const spHora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
export const diaCompleto = (l) => l.length >= 2 && somar(l.flatMap((r) => r.itens)).kcal >= 800;
// quanto a pessoa costuma comer depois desta hora (média dos últimos dias bem anotados)
export function costumaDepois(refs, hoje, agora) {
  const por = {}, h = spHora(agora);
  for (const r of refs) if (comida(r) && r.data < hoje) (por[r.data] ||= []).push(r);
  const dias = Object.keys(por).sort().reverse().filter((d) => diaCompleto(por[d])).slice(0, 14);
  if (dias.length < 3) return { dias: dias.length, kcal: null };
  const s = dias.reduce((t, d) => t + somar(por[d].filter((r) => spHora(r.comido_em) > h || spHora(r.comido_em) < '04:00').flatMap((r) => r.itens)).kcal, 0);
  return { dias: dias.length, kcal: Math.round(s / dias.length) };
}
// tendência: só dias já fechados e bem anotados (7700 kcal ≈ 1 kg)
export function tendencia(dias, refs, fechados = {}) {
  const v = dias.filter((d) => (fechados[d.dia] && d.comido > 0) || diaCompleto(refs.filter((r) => r.data === d.dia && comida(r))));
  if (v.length < 3) return { dias: v.length };
  const media = v.reduce((s, d) => s + d.comido - d.gastoTotal, 0) / v.length;
  return { dias: v.length, media: Math.round(media), kgSemana: Math.round(media * 7 / 77) / 100 };
}

// ---------- fechamento do dia ----------
// s = saldoDoDia. Comer muito abaixo nunca sai como elogio: sem o treino, menos de 75% da meta base é "pouco demais".
export function fechamento(s) {
  if (!s.refeicoes || !(s.comido > 0)) return null;
  const n = (x) => Math.round(Math.abs(x)).toLocaleString('pt-BR'), folga = Math.max(100, s.limite * 0.05), dif = Math.round(s.comido - s.gastoTotal), lim = s.comido - s.limite;
  const R = (nivel, titulo, texto) => ({ nivel, titulo, texto, dif, gramas: Math.round(Math.abs(dif) / 7.7 / 5) * 5 });
  if (s.comido - s.treino < 0.75 * s.base) return R('pouco', 'Comeu pouco demais', `Ficou ${n(lim)} kcal abaixo do limite. Isso não é um bom atalho: comendo tão pouco, o corpo perde músculo junto com a gordura, recupera pior do treino e a fome costuma voltar mais forte. Se esqueceu de anotar algo, inclua; se foi só isso mesmo, procure chegar mais perto da meta amanhã.`);
  if (s.ajuste > 0) {
    if (dif < 0) return R('atencao', 'Faltou comida para ganhar peso', `Comeu ${n(dif)} kcal menos do que gastou. Para ganhar, precisa passar do gasto.`);
    if (lim < -folga) return R('ok', 'Quase no alvo', `Ficou ${n(lim)} kcal abaixo do planejado para ganhar peso.`);
    return lim <= folga ? R('bom', 'Dia no alvo', 'Comeu o planejado para ganhar peso devagar.') : R('atencao', 'Acima do planejado', `Passou ${n(lim)} kcal. O ganho extra tende a vir como gordura.`);
  }
  const perder = s.ajuste < 0;
  if (lim < -folga) return perder ? R('ok', 'Bom dia, com folga', `Ficou ${n(lim)} kcal abaixo do limite. Neste ritmo a perda de peso anda um pouco mais rápido que o planejado. De vez em quando tudo bem; todo dia assim pode atrapalhar o treino e a recuperação.`) : R('ok', 'Abaixo do gasto', `Comeu ${n(lim)} kcal menos do que gastou. Um dia não muda o peso; se repetir, ele começa a cair.`);
  if (lim <= folga) return perder ? R('bom', 'Dia no alvo', 'Comeu perto do limite, com corte suficiente para perder peso no ritmo planejado.') : R('bom', 'Dia no alvo', 'Comeu perto do que gastou. O peso tende a ficar estável.');
  if (dif < -50) return R('ok', 'Passou do limite, mas ainda ajudou', `Foram ${n(lim)} kcal acima do limite, e mesmo assim menos do que você gastou. A perda continua, só que mais devagar.`);
  if (dif <= folga) return R('atencao', 'Dia de manutenção', `Passou ${n(lim)} kcal do limite e comeu mais ou menos o que gastou. Hoje o peso não anda nem para cima nem para baixo.`);
  return R('acima', 'Acima do gasto', `Comeu ${n(dif)} kcal a mais do que gastou. Um dia só não estraga a semana: volte ao normal amanhã, sem pular refeição para compensar.`);
}

// ---------- água ----------
// Meta de líquidos: 35 ml/kg de água total, com 80% vindo do que se bebe; nunca abaixo da referência da EFSA (2010) para bebidas
// (2,0 L homens, 1,6 L mulheres). Acima de IMC 30 o peso extra não conta. Treino: 0,4 a 0,8 L por hora (ACSM, 2007), conforme o calor.
const BEBIDAS = new Set(['471', '475', '476', '478', 'e27', 'e28']); // sem calorias ou quase, e água de coco
const TAXA = (t) => (t == null ? 600 : t >= 27 ? 800 : t >= 20 ? 600 : 400);
export const AGUA_MIN = 1000, AGUA_MAX = 5000;
export function aguaTreino(dia, { atividades = [], forca = [], extras = [], peso = 70 }) {
  const n = (x) => Number(x) || 0;
  const ml = atividades.filter((a) => a.data === dia).reduce((s, a) => s + n(a.tempo_mov_s) / 3600 * TAXA(a.extras?.clima?.temp ?? a.extras?.temp_media ?? null), 0)
    + forca.filter((f) => f.data === dia).length * 35 / 60 * 400
    + extras.filter((x) => x.data === dia && x.refeicao === 'treino').reduce((s, x) => { const m = /(\d+) min/.exec(String(x.texto || '').replace(/\./g, '')); return s + (m ? Number(m[1]) / 60 : n(x.kcal) / (6 * peso)) * 600; }, 0);
  return Math.min(3000, Math.round(ml / 50) * 50);
}
export function aguaIdeal(c) {
  const conta = Math.min(c.peso, 30 * (c.altura / 100) ** 2) * 35 * 0.8;
  return Math.round(Math.min(3500, Math.max(c.sexo === 'm' ? 2000 : 1600, conta)) / 100) * 100;
}
export function aguaDoDia(dia, c, refs, dados) {
  const l = refs.filter((r) => r.data === dia), ml = (x) => Number(x.g) || 0;
  const regs = l.filter((r) => r.refeicao === 'agua').map((r) => ({ id: r.id, em: r.comido_em, ml: (r.itens || []).reduce((s, x) => s + ml(x), 0) })).sort((a, b) => Date.parse(a.em) - Date.parse(b.em));
  const bebidas = l.filter(comida).flatMap((r) => r.itens).filter((x) => BEBIDAS.has(String(x.id))), nasRefeicoes = Math.round(bebidas.reduce((s, x) => s + ml(x), 0));
  const base = c.aguaMeta || aguaIdeal(c), treino = aguaTreino(dia, { ...dados, extras: refs, peso: c.peso }), meta = base + treino, total = regs.reduce((s, r) => s + r.ml, 0) + nasRefeicoes;
  // só o cafezinho das refeições não quer dizer que a pessoa controlou a água naquele dia
  return { dia, regs, nasRefeicoes, total, base, treino, meta, falta: Math.max(0, meta - total), anotou: regs.length > 0 || bebidas.some((x) => String(x.id) === 'e28') };
}
export const textoMl = (ml) => (ml >= 1000 ? `${(Math.round(ml / 10) / 100).toLocaleString('pt-BR')} L` : `${Math.round(ml)} ml`);
export const aguaUltimaHora = (regs, agora) => regs.filter((r) => agora - Date.parse(r.em) >= 0 && agora - Date.parse(r.em) < 3600000).reduce((s, r) => s + r.ml, 0);
export function avaliarAgua(a) {
  if (!a.anotou) return null;
  const R = (nivel, titulo, texto) => ({ nivel, titulo, texto }), p = a.total / a.meta;
  if (a.total > a.meta + 1500) return R('atencao', 'Bem acima da meta', `Foram ${textoMl(a.total - a.meta)} além da meta. Mais água que isso não traz ganho, e muito em pouco tempo dilui o sódio do sangue. Fique perto da meta e siga a sede.`);
  if (p >= 1) return R('bom', 'Meta de água batida', a.treino ? 'Repôs também o que o treino pediu.' : 'Siga assim, espalhando ao longo do dia.');
  if (p >= 0.85) return R('ok', 'Quase na meta de água', `Faltaram só ${textoMl(a.falta)}.`);
  if (p >= 0.6) return R('atencao', 'Água abaixo da meta', `Faltaram ${textoMl(a.falta)}. Amanhã, comece mais cedo: um copo ao acordar e um em cada refeição já ajudam.`);
  return R('pouco', 'Bebeu pouca água', `Faltaram ${textoMl(a.falta)}. Se esqueceu de anotar, inclua. Não tente compensar tudo antes de dormir: volte à meta amanhã, aos poucos.`);
}
// v = lista de aguaDoDia; o dia ainda aberto conta se já bateu a meta, mas não puxa a média para baixo
export function resumoAgua(v, aberto = null) {
  const l = v.filter((x) => x.anotou), f = l.filter((x) => x.dia !== aberto);
  return { dias: l.length, cumpridos: l.filter((x) => x.total >= x.meta).length, media: f.length ? f.reduce((s, x) => s + x.total, 0) / f.length : null, maior: l.length ? Math.max(...l.map((x) => x.total)) : null };
}

// ---------- jejum ----------
// café, chá e chimarrão sem açúcar, água, refrigerante zero e adoçante não quebram o jejum
const NEUTROS = new Set(['471', '475', '476', 'e27', 'e28', 'e58', 'e59']);
export const quebraJejum = (r) => r.refeicao === 'marca' || (comida(r) && r.itens.some((x) => !NEUTROS.has(x.id)));
const H = 3600000;
export const INICIO = 'Início da refeição', FIM = 'Fim da refeição';
const ehMarca = (r, txt) => r.refeicao === 'marca' && r.texto === txt;
const ordem = (r) => (ehMarca(r, INICIO) ? 0 : ehMarca(r, FIM) ? 2 : 1); // no mesmo minuto: término, comida, início
const vezes = (refs) => refs.filter(quebraJejum).map((r) => ({ t: Date.parse(r.comido_em), r })).sort((a, b) => a.t - b.t || ordem(a.r) - ordem(b.r));
// O jejum só começa quando a pessoa toca em "Iniciar jejum" (FIM). Termina no toque (INICIO) ou na primeira comida depois dele. Comer nunca inicia um jejum.
// cancelados: momentos (ISO) em que a pessoa desistiu; vale para o jejum que continha aquele momento
export function jejumAtual(refs, agora, meta, cancelados = []) {
  const v = vezes(refs).filter((x) => x.t <= agora.getTime());
  if (!v.length) return null;
  const { t: desde, r: reg } = v.at(-1), horas = (agora - desde) / H;
  if (!ehMarca(reg, FIM)) {
    const k = v.findLastIndex((x) => ehMarca(x.r, FIM)), ult = k >= 0 && !cancelados.some((c) => Date.parse(c) > v[k].t && Date.parse(c) < v[k + 1].t) ? { horas: (v[k + 1].t - v[k].t) / H, ate: new Date(v[k + 1].t), regAte: v[k + 1].r } : null;
    return { parado: true, reg, desde: new Date(desde), horas, ultimo: ult };
  }
  return { reg, cancelado: cancelados.some((c) => Date.parse(c) > desde), desde: new Date(desde), horas, falta: meta ? Math.max(0, meta - horas) : null, fim: meta ? new Date(desde + meta * H) : null, semRegistro: horas > 36 };
}
// horário escolhido para terminar: a primeira vez que o relógio marca hh:mm depois do início (Brasília)
export function terminoEm(desde, hhmm) {
  const dia = new Date(desde).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  let t = Date.parse(`${dia}T${hhmm}:00-03:00`); while (t <= new Date(desde).getTime()) t += 24 * H;
  return t;
}
export const JEJUM_MAX = 20;
// retorno sobre a duração escolhida; forte = treino de tiros, limiar, longo ou prova no dia em que o jejum termina
export function avaliarJejum(horas, meta, forte) {
  if (horas > JEJUM_MAX) return { ok: false, texto: `São mais de ${JEJUM_MAX} horas, e o Pace não programa jejum tão longo: atrapalha o treino e a recuperação. Escolha um horário mais cedo.` };
  let t = horas < 10 ? 'Curto: é pouco mais que uma noite de sono.' : horas < 13.99 ? 'Jejum noturno, tranquilo de manter.' : horas <= 16.5 ? 'Está na faixa mais usada, de 14 a 16 horas.' : 'Longo: faça só se estiver bem, com bastante água, e pare se sentir tontura, tremor ou fraqueza.';
  const dif = meta ? Math.round((horas - meta) * 60) : 0, d = Math.abs(dif);
  if (meta) t += d < 10 ? ` Bate com a sua meta de ${meta} horas.` : ` Dá ${d < 60 ? `${d} min` : d % 60 ? textoHoras(d / 60) : d === 60 ? '1 hora' : `${d / 60} horas`} ${dif < 0 ? 'a menos' : 'a mais'} que a sua meta de ${meta} horas.`;
  if (forte && horas >= 10) t += ` Nesse dia tem treino forte (${forte}). Coma antes de correr, mesmo que o jejum fique mais curto.`;
  return { ok: true, texto: t };
}
// maior jejum iniciado pela pessoa que terminou em cada dia
export function historicoJejum(refs, dias, diaDe, cancelados = []) {
  const v = vezes(refs), out = Object.fromEntries(dias.map((d) => [d, null]));
  for (let i = 1; i < v.length; i++) {
    if (!ehMarca(v[i - 1].r, FIM) || ehMarca(v[i].r, FIM)) continue; // só o que a pessoa iniciou; iniciar de novo recomeça
    if (cancelados.some((c) => Date.parse(c) > v[i - 1].t && Date.parse(c) < v[i].t)) continue;
    const h = (v[i].t - v[i - 1].t) / H, d = diaDe(new Date(v[i].t));
    if (d in out && h >= 1 && h <= 36 && h > (out[d]?.horas || 0)) out[d] = { horas: h, de: new Date(v[i - 1].t), ate: new Date(v[i].t), regDe: v[i - 1].r, regAte: v[i].r };
  }
  return dias.map((d) => ({ dia: d, ...(out[d] || { horas: null }) }));
}
// h = historicoJejum; sem meta escolhida, conta como cumprido o jejum de 12 h ou mais
export function resumoJejum(h, meta) {
  const v = h.filter((x) => x.horas), alvo = meta || 12;
  return { alvo, dias: v.length, cumpridos: v.filter((x) => x.horas >= alvo).length, media: v.length ? v.reduce((s, x) => s + x.horas, 0) / v.length : null, maior: v.length ? Math.max(...v.map((x) => x.horas)) : null };
}
export const textoHoras = (h) => { const m = Math.max(0, Math.floor(h * 60 + 1e-6)); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
