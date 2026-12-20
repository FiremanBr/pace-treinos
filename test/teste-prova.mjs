// Prova-alvo: ênfase por distância, polimento, semana da prova, dia da prova e limite de +10% no longo.
import assert from 'assert';
import { gerarBloco } from '../docs/plano.js';
import { adaptarTreino } from '../docs/adaptar.js';
import { provaDoPerfil, faseDaProva, prazoDoLongo } from '../docs/prova.js';

const st = { 1: 'leve', 2: 'tiros', 4: 'limiar', 6: 'longo' };
const tit = (dist) => gerarBloco({ vdot: 41.6, inicioSegunda: '2027-01-11', bloco: 1, semanaTipo: st, tetoFc: 150, fcZ2: 150, prova: provaDoPerfil({ meta_dist_m: dist }) }).map((t) => t.titulo);
const b3 = tit(3000), b5 = tit(5000), b10 = tit(10000), b21 = tit(21097), b42 = tit(42195);
assert.deepStrictEqual(b5.filter((x) => /×/.test(x)).slice(0, 3), ['8 × 400 m (R)', '3 × 1600 m no limiar', '5 × 800 m (I)']);
assert(!b10.some((x) => /400 m \(R\)/.test(x)), '10 km sem 400 m R');
assert(b21.some((x) => /finais no ritmo de prova/.test(x)), '21 km com final no ritmo de prova');
assert(b3.filter((x) => /400 m \(R\)/.test(x)).length >= 2, '3 km com mais tiros curtos');
assert(b42.some((x) => /Longo 1[68] km \(\d+ finais/.test(x)), '42 km com longo no ritmo de maratona');
assert.strictEqual(provaDoPerfil({ meta_dist_m: 3000 }).dist, 3000);
assert.strictEqual(provaDoPerfil({ meta_dist_m: 42195 }).dist, 42195);
console.log('3 km :', b3.join(' | '));
console.log('5 km :', b5.join(' | '));
console.log('10 km:', b10.join(' | '));
console.log('21 km:', b21.join(' | '));
console.log('42 km:', b42.join(' | '));
// maratona: polimento de 3 semanas, a 3ª semana antes corta menos
const c42 = provaDoPerfil({ meta_dist_m: 42195 });
assert.deepStrictEqual([faseDaProva('2027-03-01', '2027-03-20', c42).vol, faseDaProva('2027-03-08', '2027-03-20', c42).vol], [0.8, 0.7]);
assert.strictEqual(faseDaProva('2027-03-01', '2027-03-20').fase, 'normal');

assert.strictEqual(faseDaProva('2027-01-17', '2027-01-17').fase, 'prova');
assert.strictEqual(faseDaProva('2027-01-12', '2027-01-17').fase, 'semana_prova');
assert.strictEqual(faseDaProva('2027-01-05', '2027-01-17').fase, 'polimento');
assert.strictEqual(faseDaProva('2027-01-02', '2027-01-17').fase, 'normal');

const perfil = { vdot: 41.6, fc_teto_longo: 150, fc_z2_max: 150, meta_dist_m: 21097, meta_data: '2027-01-17' };
const tiros = { tipo: 'tiros', data: '2027-01-05', semana: 3, bloco: 1, titulo: '', estrutura: [] };
const normal = adaptarTreino({ treino: { ...tiros, data: '2026-12-29' }, perfil });
const pol = adaptarTreino({ treino: tiros, perfil });
const n = (t) => Number(t.titulo.split(' ')[0]);
assert(n(pol) < n(normal), 'polimento reduz as repetições');
assert(/polimento/.test(pol.ajuste));
const sp = adaptarTreino({ treino: { ...tiros, data: '2027-01-12' }, perfil });
assert(/ritmo de prova/.test(sp.titulo), sp.titulo);
const dia = adaptarTreino({ treino: { tipo: 'longo', data: '2027-01-17', semana: 2, bloco: 1, titulo: '', estrutura: [] }, perfil });
assert.strictEqual(dia.tipo, 'prova');
const vespera = adaptarTreino({ treino: { tipo: 'longo', data: '2027-01-16', semana: 2, bloco: 1, titulo: '', estrutura: [] }, perfil });
assert(/Soltura/.test(vespera.titulo));

// longo nunca passa 10% do maior treino dos últimos 30 dias
const lg = adaptarTreino({ treino: { tipo: 'longo', data: '2026-12-26', semana: 3, bloco: 2, titulo: '', estrutura: [] }, perfil: { ...perfil, meta_data: null },
  longos: { lista: [10, 11, 12], media: 11, maior: 12 } });
assert(Number(lg.titulo.match(/(\d+) km/)[1]) <= 13, lg.titulo);

const pz = prazoDoLongo(12.4, provaDoPerfil({ meta_dist_m: 21097 }), 28);
assert(pz.curto && pz.alcancavel < 18);
console.log('OK: prova-alvo');
