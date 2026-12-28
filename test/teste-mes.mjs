// Relatório do mês: contas, comparação justa com mês incompleto e aviso do dia 1º.
import assert from 'node:assert';
import { relatorioMes, mesesComRelatorio, avisoDoMes, mesAntes, fimDoMes } from '../docs/mes.js';
assert.equal(mesAntes('2027-01'), '2026-12'); assert.equal(fimDoMes('2028-02'), '2028-02-29');
const perfil = { vdot: 41.6, fc_z2_max: 150, meta_dist_m: 5000, meta_tempo_s: 1319 };
let k = 0;
const leve = (data, pace, fc, nota = 100, n = 6, temp = 25) => ({ id: 'a' + ++k, data, distancia_m: n * 1000, tempo_mov_s: n * pace, extras: { temp_media: temp }, fb: { nota, detalhes: { tipo_inferido: 'leve' } },
  intervalos: Array.from({ length: n }, (_, i) => ({ dist_m: 1000, pace_s_km: i ? pace : 300, fc_media: i ? fc : 145 })) });
const tiro = (data, nota) => ({ id: 'a' + ++k, data, distancia_m: 7000, tempo_mov_s: 2600, fb: { nota, detalhes: { tipo_inferido: 'tiros' } }, intervalos: [{ dist_m: 1000, pace_s_km: 250, fc_media: 145 }] });
// novembro só a partir do dia 16 (15 dias): 2 corridas de 6 km + 1 de 18
const nov = [leve('2026-11-16', 400, 145), leve('2026-11-20', 400, 145), leve('2026-11-28', 400, 170, 90, 18)];
const dez = [leve('2026-12-02', 380, 145), leve('2026-12-10', 380, 145), tiro('2026-12-15', 70), tiro('2026-12-22', 80), leve('2026-12-31', 380, 160)];
const ats = [...nov, ...dez], hoje = '2027-01-01';
const treinos = [{ id: 't1', data: '2026-12-02', tipo: 'leve', status: 'realizado' }, { id: 't2', data: '2026-12-29', tipo: 'tiros', status: 'perdido' }];
const r = relatorioMes({ mes: '2026-12', atividades: ats, treinos, perfil, hoje });
assert.equal(r.km, 32); assert.equal(r.corridas, 5); assert.equal(r.parcial, false); assert.equal(r.meta, null);
assert.equal(+r.semanas.reduce((s, x) => s + x.km, 0).toFixed(3), 32); assert.equal(r.semanas[0].ate, '2026-12-06'); assert.equal(r.semanas.at(-1).de, '2026-12-28');
assert.equal(+r.ant.kmSemana.toFixed(2), 14); assert.equal(r.ant.desde, '2026-11-16'); // 30 km em 15 dias, e não em 30
assert.equal(r.fc.pace, 380); assert.equal(r.fc.ant.pace, 400); assert.equal(r.fc.dif, -20); // 1º km, tiros e FC fora da faixa não contam
assert.deepEqual(r.plano, { total: 2, feitos: 1 }); assert.equal(r.notas.cumpridos, 3); assert.equal(r.notas.porTipo.find((x) => x.tipo === 'tiros').media, 75);
assert.ok(r.resumo.some((t) => /20 s\/km mais rápido/.test(t)) && r.resumo.some((t) => /melhorar é o treino de tiros/.test(t)));
assert.match(avisoDoMes(r).corpo, /32 km em 5 corridas · nota média 90 · 20 s\/km mais rápido/);
// mês em andamento: parcial e com a meta; mês anterior com menos de 14 dias de dados não é comparado
const p = relatorioMes({ mes: '2026-12', atividades: [leve('2026-11-25', 400, 145), ...dez.slice(0, 4)], treinos, perfil, hoje: '2026-12-27' });
assert.equal(p.parcial, true); assert.equal(p.ant, null); assert.equal(p.difKm, null); assert.ok(p.meta.falta > 0);
// sem FC de zona 2, sem corrida no mês, aluno novo
assert.equal(relatorioMes({ mes: '2026-12', atividades: ats, treinos, perfil: { vdot: 35 }, hoje }).fc, null);
assert.equal(relatorioMes({ mes: '2026-10', atividades: ats, treinos, perfil, hoje }), null);
assert.equal(relatorioMes({ mes: '2026-12', atividades: [], treinos: [], perfil, hoje }), null); assert.equal(avisoDoMes(null), null);
assert.deepEqual(mesesComRelatorio(ats, '2026-11-02'), ['2026-12']);
console.log('OK: relatório do mês');
