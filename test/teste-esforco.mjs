// Esforço medido: compara com o próprio normal, ignora a nota marcada no relógio e não inventa quando faltam dados.
import assert from 'node:assert';
import { medirEsforco, textoEsforco, sinais } from '../docs/esforco.js';
import { adaptarSemana } from '../docs/adaptar.js';
const perfil = { fc_repouso: 45 };
let n = 0;
const tiros = (data, reps, o = {}) => ({ id: 'a' + ++n, data, tipo: 'tiros', treino_id: 't' + n, intervalos: [], extras: { zonas: [{ zona: 4, pct: o.alto ?? 15 }], temp_media: o.temp ?? 28, rpe: o.rpe ?? 5 }, fb: { detalhes: { queda_s_km: o.queda ?? 0, reps: reps.map(([pace, fc]) => ({ pace, fc })) } } });
const m = (a, anteriores, p = perfil) => medirEsforco({ atividade: a, tipo: a.tipo, detalhes: a.fb.detalhes, anteriores, perfil: p });
const normal = ['2026-12-20', '2026-12-13', '2026-12-06', '2026-11-29'].map((d) => tiros(d, [[272, 160], [273, 161], [272, 160], [274, 161]]));
const igual = m(tiros('2026-12-27', [[272, 160], [273, 161], [273, 160], [273, 161]]), normal); assert.equal(igual.nivel, 'normal'); assert.ok(Math.abs(igual.nota - 5) <= 0.2); assert.equal(igual.provisorio, false);
const pesado = m(tiros('2026-12-27', [[272, 168], [278, 171], [289, 172], [290, 172]], { queda: 15, alto: 30 }), normal); assert.equal(pesado.nivel, 'muito_acima'); assert.match(textoEsforco(pesado, 'tiros'), /bem acima.*mais batimentos.*caiu 15 s\/km/);
const leve = m(tiros('2026-12-27', [[272, 148], [272, 149], [272, 149], [272, 150]], { alto: 2 }), normal); assert.equal(leve.nivel, 'abaixo');
// a nota marcada no relógio não entra
for (const rpe of [1, 10]) assert.deepEqual(m(tiros('2026-12-27', [[272, 168], [278, 171], [289, 172], [290, 172]], { queda: 15, alto: 30, rpe }), normal), pesado);
// calor comparado, poucas corridas, corrida solta, outro tipo, sem FC
assert.equal(m(tiros('2026-12-27', [[272, 165], [273, 166]], { temp: 34 }), normal).calor, 6);
assert.deepEqual(m(tiros('2026-12-27', [[272, 160], [272, 160]]), normal.slice(0, 1)), { v: 1, nota: null, faltam: 2 }); assert.match(textoEsforco({ nota: null, faltam: 2 }), /faltam 2 corridas/);
assert.equal(m(tiros('2026-12-27', [[272, 160], [272, 160]]), normal.map((x) => ({ ...x, treino_id: null }))).provisorio, true);
assert.equal(m({ ...tiros('2026-12-27', [[272, 160], [272, 160]]), tipo: 'prova' }, normal), null); assert.equal(m(tiros('2026-12-27', [[272, null], [272, null]]), normal), null); assert.equal(m(tiros('2026-12-27', [[272, 160], [272, 160]]), normal, {}), null);
// longo: quebra igual à de costume não pesa
const longo = (data, des) => ({ id: 'l' + ++n, data, tipo: 'longo', treino_id: 'x', desacoplamento: des, extras: { zonas: [{ zona: 3, pct: 5 }] }, intervalos: Array.from({ length: 10 }, () => ({ dist_m: 1000, pace_s_km: 370, fc_media: 145 })), fb: { detalhes: {} } });
const ls = ['2026-12-19', '2026-12-12', '2026-12-05'].map((d) => longo(d, 16)); assert.equal(m(longo('2026-12-27', 17), ls).nivel, 'normal'); assert.ok(m(longo('2026-12-27', 30), ls).nota > 6);
assert.equal(sinais(longo('2026-12-27', 5), 'longo', {}, 45).custo.toFixed(0), '617');
// em observação: o plano é o mesmo com e sem o esforço
const t = [{ id: 'f', data: '2026-12-22', tipo: 'tiros', status: 'realizado', titulo: '8 × 400 m (R)', bloco: 1, semana: 2, estrutura: [] }, { id: 'p', data: '2026-12-29', tipo: 'tiros', status: 'planejado', titulo: 'x', bloco: 1, semana: 3, estrutura: [] }];
const plano = (esforco) => adaptarSemana({ treinos: t, atividades: [{ id: 'a', treino_id: 'f', data: '2026-12-22', distancia_m: 7000, fb: { nota: 95, detalhes: { cumprimento: 100, esforco } } }], perfil: { vdot: 41.6 }, carga: null, status: null, hoje: '2026-12-28' });
assert.deepEqual(plano(pesado), plano(undefined));
console.log('OK: esforço medido');
