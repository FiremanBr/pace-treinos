// Leitura do print de rótulo/Google: texto -> valores da porção
import assert from 'node:assert/strict';
import { lerRotulo, juntarLeituras } from '../docs/rotulo.js';
const v = (t) => { const x = lerRotulo(t); return [x.porcao, x.kcal, x.p, x.c, x.gord]; };
// rótulo novo, duas colunas
const novo = `INFORMAÇÃO NUTRICIONAL
Porções por embalagem: 5
Porção: 30 g (3 unidades)
100 g 30 g %VD*
Valor energético (kcal) 456 137 7
Carboidratos (g) 60 18 6
Açúcares totais (g) 30 9
Proteínas (g) 7 2,1 4
Gorduras totais (g) 21 6,3 10
Gorduras saturadas (g) 10 3 15
Sódio (mg) 200 60 3
*Percentual de valores diários fornecidos pela porção.`;
assert.deepEqual(v(novo), [30, 137, 2.1, 18, 6.3]);
assert.deepEqual(v(novo.replace('100 g 30 g', '30 g 100 g').replace('456 137', '137 456').replace('60 18', '18 60').replace('7 2,1', '2,1 7').replace('21 6,3', '6,3 21')), [30, 137, 2.1, 18, 6.3]);
// rótulo antigo, com kJ e base de 2.000 kcal
assert.deepEqual(v('Porção de 30g (3 biscoitos)\nQuantidade por porção %VD\nValor energético 137 kcal = 575 kJ 7%\nCarboidratos 18g 6%\nProteínas 2,1g 3%\nGorduras totais 6,3g 11%\nGorduras saturadas 3g 14%\n*% Valores diários com base em uma dieta de 2.000 kcal ou 8.400 kJ'), [30, 137, 2.1, 18, 6.3]);
// FatSecret
assert.deepEqual(v('Tamanho da Porção 1 unidade (19,5g)\nPor porção\nEnergia 435 kj\n104 kcal\nProteínas 1,20g\nCarboidratos 12,00g\nAçúcar 9,00g\nGorduras 5,80g\nGordura Saturada 3,10g'), [19.5, 104, 1.2, 12, 5.8]);
// texto do Google
assert.deepEqual(v('Um bombom Negresco (19,5 g) tem cerca de 104 calorias.\nCalorias: 104 kcal\nCarboidratos: 12 g\nProteínas: 1,2 g\nGorduras totais: 5,8 g'), [19.5, 104, 1.2, 12, 5.8]);
assert.deepEqual(v('A porção de 20 g contém 105 kcal, com 12 g de carboidratos, 1,2 g de proteínas e 6 g de gorduras.'), [20, 105, 1.2, 12, 6]);
assert.deepEqual(v('Uma unidade tem 90 calorias e custa 3 reais'), [null, 90, null, null, null]);
// erros comuns do leitor: g vira 9, 0 vira O, quebra de linha
assert.deepEqual(v('Porção 309\nValor energético 137 kcal\nCarboidratos 189\nProteínas 2,19\nGorduras totais 6,39'), [30, 137, 2.1, 18, 6.3]);
assert.deepEqual(v('Porção de 350 ml\nValor energético 149 kcal\nCarboidratos 37 g\nProteínas Og\nGorduras totais Og'), [350, 149, 0, 37, 0]);
assert.deepEqual(v('Porção 30 g\nCalorias\n137\nProteínas\n2,1 g'), [30, 137, 2.1, null, null]);
assert.equal(lerRotulo('Porção 30 g\nCarboidratos 19 g\nProteínas 9 g\nGorduras totais 9 g\nValor energético 193 kcal').c, 19); // 9 de verdade fica
assert.equal(v('Porção 100 g\nValor energético 575 kJ')[1], 137); assert.equal(v('receita de bolo da vovó')[1], null);
assert.equal(lerRotulo('Porção 30 g\nValor energético 137 kcal\nCarboidratos 80 g\nProteínas 2 g\nGorduras 6 g').duvida, true);
assert.equal(juntarLeituras(lerRotulo('Porção 30 g\n137 kcal'), lerRotulo('Porção 30 g\nProteínas 2 g')).p, 2);
console.log('OK: leitura do rótulo');
// texto copiado: valor na linha de baixo, abreviações, tabulação
assert.deepEqual(v('1 porção (20 g)\nCals\n104\nGord\n5,80g\nCarbs\n12,00g\nProt\n1,20g'), [20, 104, 1.2, 12, 5.8]);
assert.deepEqual(v('Porção\t30 g\nValor energético\t137 kcal\nCarboidratos\t18 g\nProteínas\t2,1 g\nGorduras totais\t6,3 g'), [30, 137, 2.1, 18, 6.3]);
// vírgula perdida
assert.deepEqual(v(novo.replace('7 2,1 4', '7 21 4')), [30, 137, 2.1, 18, 6.3]);
const im = (t) => { const x = lerRotulo(t, true); return [x.porcao, x.kcal, x.p, x.c, x.gord]; };
assert.deepEqual(im('Porção 19,5 g\nCalorias: 104 kcal\nCarboidratos: 12 g\nProteínas: 12 g\nGorduras totais: 5,8 g'), [19.5, 104, 1.2, 12, 5.8]);
// "10 g" de proteína lido como 100, com e sem os outros valores; no texto copiado nada é mexido
assert.deepEqual(im('Porção 30 g\nCalorias 120 kcal\nProteínas 100'), [30, 120, 10, null, null]); assert.deepEqual(im('Calorias 120 kcal\nProteínas 100 g\nCarboidratos 15 g\nGorduras totais 2 g'), [null, 120, 10, 15, 2]);
assert.deepEqual(lerRotulo('Porção 30 g\nCalorias 120 kcal\nProteínas 100', true).corrigidos, ['p']); assert.equal(v('Porção 250 g\nCalorias 400 kcal\nProteínas 100 g')[2], 100);
console.log('OK: texto colado');
