import assert from 'node:assert/strict';
import { ALIMENTOS, PELO_ID } from '../docs/alimentos.js';
import { lerRefeicoes, buscarAlimento, item, somar, metaBase, saldoDoDia, costumaDepois, tendencia, jejumAtual, historicoJejum, textoHoras, treinosDoDia, idadeEm, quebraJejum, fechamento, resumoJejum, terminoEm, avaliarJejum, aguaDoDia, aguaIdeal, aguaTreino, avaliarAgua, resumoAgua, aguaUltimaHora, textoMl, diasAdiante, outroNome, buscarProdutos, apelidosCom, itemProduto, conferirProduto, lerOFF, falaDe, trechoFinal } from '../docs/prato.js';
const ler = (t, o = {}) => lerRefeicoes(t, { agora: new Date(2027, 0, 10, 14, 0), ...o });
const curto = (t, o) => ler(t, o).map((g) => [g.refeicao, g.hora, g.itens.map((x) => `${x.nome} ${x.g}`)]);

// tabela
assert.equal(PELO_ID.size, ALIMENTOS.length);
for (const a of ALIMENTOS) for (const k of ['k', 'p', 'c', 'g', 'porcao']) assert.ok(Number.isFinite(a[k]) && a[k] >= 0, a.nome);
assert.equal(PELO_ID.get('3').k, 128); // arroz tipo 1 cozido, TACO

// várias refeições numa fala só
assert.deepEqual(curto('No café comi dois ovos e um pão francês com manteiga. No almoço, 150 gramas de arroz, uma concha de feijão e um filé de frango.'),
  [['cafe', null, ['Ovo cozido 90', 'Pão francês 50', 'Manteiga 8']], ['almoco', null, ['Arroz branco 150', 'Feijão 140', 'Peito de frango grelhado 100']]]);
assert.deepEqual(curto('dois ovos no café da manhã e arroz com feijão no almoço').map((x) => x[0]), ['cafe', 'almoco']);
assert.deepEqual(curto('às 8 e meia comi 2 ovos e ao meio-dia almocei cento e cinquenta gramas de arroz').map((x) => [x[1], x[2][0]]), [['08:30', 'Ovo cozido 90'], ['12:00', 'Arroz branco 150']]);
// hora, unidade e quantidade
assert.equal(ler('jantei às 8 duas fatias de pizza')[0].hora, '20:00');
assert.equal(ler('comi uma banana há 2 horas')[0].hora, '12:00');
assert.deepEqual(curto('uma latinha de coca zero')[0][2], ['Refrigerante zero 350']);
assert.deepEqual(curto('uma xícara de café com 2 colheres de chá de açúcar')[0][2], ['Café sem açúcar 150', 'Açúcar 10']);
assert.deepEqual(curto('um pão e meio com queijo')[0][2][0], 'Pão francês 75');
assert.deepEqual(curto('um pão e meia maçã')[0][2], ['Pão francês 50', 'Maçã 75']);
assert.deepEqual(curto('arroz 200 gramas')[0][2], ['Arroz branco 200']);
assert.deepEqual(curto('café sem açúcar')[0][2], ['Café sem açúcar 50']);
assert.deepEqual(ler('não comi nada'), []);
assert.deepEqual(ler(''), []);
assert.equal(ler('2 pedaços de xablau')[0].desconhecidos[0].termo, 'xablau');
assert.equal(ler('xablau', { apelidos: { xablau: { id: '3' } } })[0].itens[0].nome, 'Arroz branco');
assert.equal(ler('2 xablau', { apelidos: { xablau: { id: 'meu', nome: 'Xablau', g: 100, kcal: 200, p: 0, c: 0, gord: 0 } } })[0].itens[0].kcal, 400);
assert.equal(buscarAlimento('arroz')[0].nome.startsWith('Arroz'), true);

// gasto: Mifflin-St Jeor conferido à mão: 700 + 1093,75 - 200 + 5 = 1598,75
const cfg = { sexo: 'm', nasc: '1987-01-01', altura: 175, peso: 70, rotina: 'sentado', objetivo: 'manter' }, D = '2027-01-10';
assert.equal(idadeEm('1987-01-11', D), 39);
assert.deepEqual([metaBase(cfg, D).repouso, metaBase(cfg, D).base], [1599, 1919]); // 1598,75 × 1,2 = 1918,5
assert.equal(metaBase({ ...cfg, objetivo: 'moderado' }, D).base, 1599); // não desce do repouso
assert.equal(metaBase({ ...cfg, peso: 52, objetivo: 'leve' }, D).motivo, 'imc');
// treino soma ao limite, o valor do relógio inteiro
const R = (data, h, refeicao, itens, x = {}) => ({ id: data + h, data, refeicao, comido_em: `${data}T${h}:00-03:00`, itens, ...x });
const s = saldoDoDia(D, cfg, [R(D, '08:00', 'cafe', [item('3', 100)]), R(D, '12:00', 'treino', [], { kcal: 100, texto: 'Bike' })], { atividades: [{ data: D, nome: 'Longão', distancia_m: 12000, extras: { calorias: 800 } }], forca: [] });
assert.deepEqual([s.treino, s.limite, s.comido, s.resta], [900, 1919 + 900, 128, 1919 + 900 - 128]);
assert.equal(treinosDoDia(D, { atividades: [{ data: D, distancia_m: 10000, extras: null }], peso: 70 })[0].kcal, 700);

// projeção e tendência
const passado = ['07', '08', '09'].flatMap((d) => [R(`2027-01-${d}`, '08:00', 'cafe', [{ id: '3', kcal: 600 }]), R(`2027-01-${d}`, '20:00', 'jantar', [{ id: '3', kcal: 900 }])]);
assert.equal(costumaDepois(passado, D, new Date(`${D}T14:00:00-03:00`)).kcal, 900);
assert.equal(costumaDepois(passado.slice(2), D, new Date()).kcal, null);
const td = tendencia(['07', '08', '09'].map((d) => ({ dia: `2027-01-${d}`, comido: 1500, gastoTotal: 2050 })), passado);
assert.deepEqual([td.media, td.kgSemana], [-550, -0.5]);

// jejum
const f = [R('2027-01-09', '20:00', 'jantar', [item('3', 100)]), R(D, '08:00', 'cafe', [item('471', 50)]), R(D, '12:30', 'almoco', [item('3', 100)])];
assert.equal(quebraJejum(f[1]), false);
// comer não inicia jejum
assert.deepEqual([jejumAtual(f, new Date(`${D}T14:00:00-03:00`), 16).parado, jejumAtual(f, new Date(`${D}T14:00:00-03:00`), 16).ultimo], [true, null]);
const ini = { ...R('2027-01-09', '20:00', 'marca', []), texto: 'Fim da refeição' }, fj = [ini, ...f], j = jejumAtual(fj.slice(0, 3), new Date(`${D}T11:00:00-03:00`), 16);
assert.deepEqual([j.horas, j.falta], [15, 1]);
assert.equal(historicoJejum(fj, [D], (d) => d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }))[0].horas, 16.5);
assert.equal(jejumAtual([], new Date(), 16), null);
assert.equal(jejumAtual([ini], new Date('2027-01-12T11:00:00-03:00'), 16).semRegistro, true);
// marcações
const M = (d, h, texto) => ({ ...R(d, h, 'marca', []), texto });
const mk = [M('2027-01-09', '20:00', 'Fim da refeição'), M(D, '12:00', 'Início da refeição'), M(D, '20:00', 'Fim da refeição')], dSP = (d) => d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
for (const h of ['12:30', '14:30', '23:00']) { const x = jejumAtual([...mk.slice(0, 2), R(D, '12:05', 'almoco', [item('3', 100)])], new Date(`${D}T${h}:00-03:00`), 16); assert.deepEqual([x.parado, x.ultimo.horas], [true, 16], 'terminar e comer não abre outro'); }
assert.equal(jejumAtual(fj, new Date(`${D}T14:00:00-03:00`), 16).ultimo.horas, 16.5, 'comer termina o jejum iniciado');
const hm = historicoJejum(mk, [D], dSP)[0]; assert.deepEqual([hm.horas, hm.regDe.id, hm.regAte.id], [16, mk[0].id, mk[1].id]);
assert.equal(historicoJejum(mk.slice(1), [D], dSP)[0].horas, null);
// cancelado: sai da conta e do histórico; o seguinte conta normalmente
const can = [`${D}T10:00:00-03:00`];
assert.equal(jejumAtual(mk.slice(0, 1), new Date(`${D}T11:00:00-03:00`), 16, can).cancelado, true);
assert.equal(jejumAtual(mk, new Date(`${D}T21:00:00-03:00`), 16, can).cancelado, false);
assert.equal(historicoJejum(mk, [D], dSP, can)[0].horas, null);
assert.equal(historicoJejum([R(D, '12:30', 'almoco', [item('3', 100)]), R(D, '20:00', 'jantar', [item('3', 100)])], [D], dSP)[0].horas, null);
assert.equal(historicoJejum([M(D, '12:00', 'Fim da refeição'), M(D, '18:00', 'Início da refeição')], [D], dSP)[0].horas, 6);
const rj = resumoJejum([{ horas: 16.5 }, { horas: 13 }, { horas: null }], 16);
assert.deepEqual([rj.dias, rj.cumpridos, rj.media, rj.maior, resumoJejum([{ horas: 13 }], 0).cumpridos, resumoJejum([], 16).media], [2, 1, 14.75, 16.5, 1, null]);
// horário para terminar
const as21 = Date.parse('2026-12-28T21:00:00-03:00');
assert.equal((terminoEm(as21, '09:00') - as21) / 3600000, 12); assert.equal((terminoEm(as21, '21:00') - as21) / 3600000, 24); assert.equal((terminoEm(as21, '22:30') - as21) / 3600000, 1.5);
assert.match(avaliarJejum(12, 16).texto, /noturno.*4 horas a menos que a sua meta de 16/); assert.match(avaliarJejum(16, 16).texto, /Bate com a sua meta/); assert.match(avaliarJejum(12, 16, '4 × 800 m').texto, /Coma antes de correr/);
assert.equal(avaliarJejum(21, 16).ok, false); assert.match(avaliarJejum(18, 0).texto, /^Longo/);
// fechamento do dia: 1731 em repouso, 2078 de gasto
const F = (comido, treino = 0, x = {}) => fechamento({ base: 1731, ajuste: -347, gastoTotal: 2078 + treino, limite: 1731 + treino, treino, comido, refeicoes: 3, ...x })?.nivel;
assert.deepEqual([F(900), F(1500), F(1700), F(1950), F(2100), F(2600)], ['pouco', 'ok', 'bom', 'ok', 'atencao', 'acima']);
assert.equal(F(1700, 900), 'pouco'); assert.equal(F(2600, 900), 'bom'); assert.equal(F(0, 0, { refeicoes: 0 }), undefined);
const manter = { base: 2078, ajuste: 0, limite: 2078 }, ganhar = { base: 2353, ajuste: 275, limite: 2353 };
assert.deepEqual([F(2050, 0, manter), F(1800, 0, manter), F(2500, 0, manter), F(2000, 0, ganhar), F(2350, 0, ganhar)], ['bom', 'ok', 'acima', 'atencao', 'bom']);
// a conta mostrada na tela fecha
const mb = metaBase({ nasc: '1976-01-01', sexo: 'm', peso: 87, altura: 177, rotina: 'sentado', objetivo: 'moderado' }, '2026-12-28');
assert.deepEqual([mb.repouso, mb.gasto, mb.base, mb.gasto + mb.ajuste, mb.pedido, mb.motivo], [1731, 2078, 1731, 1731, -550, 'piso']);
assert.equal(textoHoras(16.5), '16h30');
// água
const eu = { peso: 87, altura: 177, sexo: 'm', nasc: '1976-01-01', rotina: 'sentado', objetivo: 'manter' };
assert.deepEqual([aguaIdeal(eu), aguaIdeal({ peso: 50, altura: 160, sexo: 'f' }), aguaIdeal({ peso: 60, altura: 175, sexo: 'm' }), aguaIdeal({ peso: 160, altura: 170, sexo: 'm' })], [2400, 1600, 2000, 2400]);
const cor = (min, temp) => ({ atividades: [{ data: D, tempo_mov_s: min * 60, extras: { clima: { temp } } }] });
assert.deepEqual([aguaTreino(D, cor(60, 30)), aguaTreino(D, cor(60, 22)), aguaTreino(D, cor(60, 10)), aguaTreino(D, {})], [800, 600, 400, 0]);
assert.equal(aguaTreino(D, { extras: [{ data: D, refeicao: 'treino', texto: 'Bicicleta · 60 min', kcal: 400 }] }), 600);
const W = (h, ml, d = D) => ({ ...R(d, h, 'agua', [{ id: 'e28', g: ml, kcal: 0 }]) }), ag = (l, x = {}) => aguaDoDia(D, eu, l, x);
const a1 = ag([W('08:00', 500), W('10:00', 400), R(D, '12:00', 'almoco', [item('3', 100), item('471', 50)])], cor(60, 30));
assert.deepEqual([a1.total, a1.nasRefeicoes, a1.meta, a1.falta, a1.anotou], [950, 50, 3200, 2250, true]);
assert.equal(ag([R(D, '08:00', 'cafe', [item('471', 50)])]).anotou, false);
assert.equal(aguaDoDia(D, { ...eu, aguaMeta: 3000 }, [], {}).meta, 3000);
assert.deepEqual([500, 1600, 2100, 2400, 4000].map((m) => avaliarAgua(ag([W('08:00', m)])).nivel), ['pouco', 'atencao', 'ok', 'bom', 'atencao']); assert.equal(avaliarAgua(ag([])), null);
assert.equal(quebraJejum(W('08:00', 500)), false); assert.equal(saldoDoDia(D, eu, [W('08:00', 500)], {}).refeicoes, 0);
const ra = resumoAgua([{ dia: 'a', anotou: true, total: 2400, meta: 2400 }, { dia: 'b', anotou: true, total: 400, meta: 2400 }, { dia: 'c', anotou: false, total: 0, meta: 2400 }], 'b');
assert.deepEqual([ra.dias, ra.cumpridos, ra.media, ra.maior], [2, 1, 2400, 2400]);
assert.equal(aguaUltimaHora(a1.regs, Date.parse(`${D}T10:30:00-03:00`)), 400); assert.deepEqual([textoMl(400), textoMl(1950), textoMl(2000)], ['400 ml', '1,95 L', '2 L']);
// planejar: "amanhã" não vira alimento e aponta o dia certo
assert.deepEqual([diasAdiante('amanhã no café', '21:00'), diasAdiante('amanhã no café', '00:35'), diasAdiante('café da manhã', '21:00')], [1, 0, 0]);
const pl = ler('amanhã no café vou comer 2 ovos e uma banana'); assert.deepEqual([pl.length, pl[0].refeicao, pl[0].desconhecidos.length, pl[0].itens.length], [1, 'cafe', 0, 2]);
// nomes daqui, produtos e internet
assert.deepEqual(curto('uma banana caturra, 2 bananas brancas e 2 ameixas secas')[0][2], ['Banana caturra (nanica) 86', 'Banana prata 150', 'Ameixa seca 16']);
assert.deepEqual([buscarAlimento('bergamota')[0].id, outroNome(PELO_ID.get('e23'), 'negrinho'), outroNome(PELO_ID.get('e23'), 'brigad')], ['238', 'negrinho', null]);
const nut = { id: 'p1', nome: 'Barra de cereal Nutry', porcao: 22, kcal: 78, p: 1.1, c: 17, gord: 0.8 }, apN = { apelidos: apelidosCom({ nutry: { produto: 'p1' }, velho: { produto: 'sumiu' } }, [nut]) };
const cal = (t) => ler(t, apN)[0].itens.map((x) => [x.nome, x.g, x.kcal]);
assert.deepEqual(cal('2 barras de cereal nutry'), [[nut.nome, 44, 156]]); assert.deepEqual(cal('uma nutry'), [[nut.nome, 22, 78]]); assert.deepEqual(cal('11 gramas de nutry e uma maçã'), [[nut.nome, 11, 39], ['Maçã', 150, 84]]);
assert.equal('velho' in apN.apelidos, false); assert.equal(buscarProdutos([nut], 'nutr').length, 1); assert.equal(itemProduto(nut, 44).p, 2.2);
assert.equal(conferirProduto(nut), null); assert.match(conferirProduto({ ...nut, kcal: 326 }), /kJ/); assert.match(conferirProduto({ ...nut, c: 40 }), /somam mais/);
const off = lerOFF({ hits: [{ code: '775', product_name: 'Impossível', nutriments: { 'energy-kcal_100g': 920 } }, { code: '7891', product_name: 'Barra aveia', brands: ['xx:nutry'], serving_quantity: 22, nutriments: { 'energy-kcal_100g': 354.5454, proteins_100g: 5, carbohydrates_100g: 77.27, fat_100g: 3.636 } }, { product_name: 'Sem calorias', nutriments: {} }, { product_name: 'Só kJ', nutriments: { energy_100g: 1000 } }] });
assert.deepEqual(off[0], { nome: 'Barra aveia Nutry', porcao: 22, kcal: 78, p: 1.1, c: 17, gord: 0.8, cod: '7891' }); assert.deepEqual([off.length, off[1].kcal, off[1].porcao], [2, 239, 100]);
// calorias ditas no texto
const kc = (t) => ler(t)[0].itens.map((x) => [x.nome, x.g, x.kcal]);
assert.deepEqual(kc('xablau 20 gramas 90 calorias'), [['Xablau', 20, 90]]); assert.deepEqual(kc('xablau 90kcal e uma maçã'), [['Xablau', 0, 90], ['Maçã', 150, 84]]); assert.deepEqual(kc('90 calorias de xablau'), [['Xablau', 0, 90]]);
assert.deepEqual(kc('20 gramas de xablau, 90 calorias'), [['Xablau', 20, 90]]); assert.deepEqual(kc('2 xablaus 90 calorias cada'), [['Xablaus', 0, 180]]); assert.deepEqual(kc('uma maçã de 100 calorias'.replace(' de', '')), [['Maçã', 150, 100]]); assert.deepEqual(kc('pizza 1.200 kcal')[0][2], 1200);
assert.deepEqual(kc('bombom xablau 20 g 90 calorias'), [['Bombom xablau', 20, 90]]); 
assert.equal(ler('bolo recheado 200 kcal')[0].itens.reduce((s, x) => s + x.kcal, 0), 200); assert.deepEqual(kc('bombom negresco'), [['Bombom Negresco', 19.5, 90]]);
// sugestões enquanto digita
const tem = (q) => buscarAlimento(q, 1).length > 0, tr = (t) => trechoFinal(t, tem)?.q ?? null;
assert.deepEqual(['banana', 'comi 2 ovos e uma banana', '15 gramas de aveia, ban', 'banana cat', 'comi no café', 'banana, ', 'um pão de queijo', 'xyzw'].map(tr), ['banana', 'banana', 'ban', 'banana cat', null, null, 'pão de queijo', null]);
const bn = buscarAlimento('banana', 7).map((a) => a.nome); assert.ok(['Banana prata', 'Banana caturra (nanica)', 'Banana ouro', 'Banana da terra'].every((x) => bn.includes(x)), bn.join());
for (const q of ['banana', 'arroz', 'queijo', 'leite', 'frango']) assert.ok(buscarAlimento(q, 12).filter((a) => falaDe(a, q)).length >= 4, q);
{ // metas somam o limite; micronutrientes pelo peso
  const P = await import('../docs/prato.js'), a = P.metasNutri({ peso: 87, sexo: 'm' }, 1731, 50);
  assert.equal(Math.round(a.p * 4 + a.c * 4 + a.gord * 9), 1731); assert.deepEqual([a.ca, a.fe], [1000, 8]);
  assert.deepEqual([P.metasNutri({ peso: 60, sexo: 'f' }, 1700, 55), P.metasNutri({ peso: 60, sexo: 'f' }, 1700, 30)].map((x) => [x.ca, x.fe]), [[1200, 8], [1000, 18]]);
  const m = P.micros([{ id: '561', nome: 'Feijão', g: 120, kcal: 91 }, { id: '488', nome: 'Ovo', g: 90, kcal: 131 }, { id: 'meu', nome: 'Pastel X', g: 80, kcal: 200 }]);
  assert.deepEqual([Math.round(m.fib * 10) / 10, Math.round(m.ca), Math.round(m.fe * 10) / 10, m.semDado], [10.2, 77, 2.9, ['Pastel X']]);
}
console.log('OK: prato, jejum e água');
