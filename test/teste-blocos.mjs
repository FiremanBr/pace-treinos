// Blocos automáticos: cria na última semana do bloco, pausa com data de prova, para quando a meta é atingida.
import assert from 'assert';
import { proximoBloco, metaAtingida } from '../docs/blocos.js';
import { gerarBloco } from '../docs/plano.js';

const st = { 1: 'leve', 2: 'tiros', 4: 'limiar', 6: 'longo' };
const b1 = gerarBloco({ vdot: 41.6, inicioSegunda: '2026-12-14', bloco: 1, semanaTipo: st }).map((t, i) => ({ ...t, id: 't' + i }));
const perfil = { vdot: 41.6, semana_tipo: st, meta_dist_m: 5000, meta_tempo_s: 1319, meta_data: null };
const pb = (hoje, p = perfil, ats = []) => proximoBloco({ perfil: p, treinos: b1, atividades: ats, hoje });

assert.strictEqual(pb('2026-12-20').estado, 'aguardando');
assert.strictEqual(pb('2026-12-20').quando, '2027-01-03');
assert.deepStrictEqual([pb('2027-01-04').estado, pb('2027-01-04').inicio, pb('2027-01-04').bloco], ['criar', '2027-01-11', 2]);
// plano parado há semanas: começa na próxima segunda
assert.strictEqual(pb('2027-02-03').inicio, '2027-02-08');
assert.strictEqual(pb('2027-01-04', { ...perfil, meta_data: '2027-03-07' }).estado, 'prova');
assert.strictEqual(pb('2027-01-04', { ...perfil, meta_data: '2026-12-01' }).estado, 'criar'); // prova já passou
assert.strictEqual(proximoBloco({ perfil, treinos: [], atividades: [], hoje: '2027-01-04' }).estado, 'sem_bloco');
// meta: prova de 5 km em 21:50
const prova = { id: 'a1', data: '2027-01-02', treino_id: null, distancia_m: 5030, tempo_mov_s: 1317, fb: { detalhes: { tipo_inferido: 'prova' } } };
assert(metaAtingida(perfil, [prova], b1));
assert.strictEqual(pb('2027-01-04', perfil, [prova]).estado, 'meta');
// 5 km em 22:30 não conta; longo de 10 km rápido não conta
assert.strictEqual(pb('2027-01-04', perfil, [{ ...prova, tempo_mov_s: 1365 }]).estado, 'criar');
assert.strictEqual(pb('2027-01-04', perfil, [{ ...prova, distancia_m: 10000, fb: { detalhes: { tipo_inferido: 'longo' } } }]).estado, 'criar');
console.log('OK: blocos automáticos');

// teste no sábado da semana de descarga (sem data de prova)
import { testeDoBloco } from '../docs/blocos.js';
import { cargaEstimada, situacaoCarga } from '../docs/adaptar.js';
const b2 = gerarBloco({ vdot: 41.6, inicioSegunda: '2027-01-11', bloco: 2, semanaTipo: st, teste: testeDoBloco(perfil) });
const t = b2.find((x) => x.tipo === 'prova');
assert(t && t.data === '2027-02-06' && t.titulo === 'Teste de 5 km', JSON.stringify(t));
assert.strictEqual(testeDoBloco({ ...perfil, meta_data: '2027-03-07' }, '2027-01-11'), null);
assert.deepStrictEqual(testeDoBloco({ ...perfil, meta_dist_m: 21097 }), { dist: 5000 });
assert.deepStrictEqual(testeDoBloco({ ...perfil, meta_dist_m: 3000 }), { dist: 3000 });

// foco de carga estimado pelas zonas de FC
const z = (b, a, n) => ({ data: '2026-12-10', extras: { zonas: [{ zona: 1, tempo_s: b / 2 }, { zona: 2, tempo_s: b / 2 }, { zona: 3, tempo_s: a }, { zona: 4, tempo_s: 0 }, { zona: 5, tempo_s: n }] } });
assert.strictEqual(cargaEstimada([z(60, 40, 0), z(60, 40, 0), z(60, 40, 0)], '2026-12-20'), null); // poucas corridas
const ce = cargaEstimada([z(60, 40, 0), z(60, 40, 0), z(60, 40, 0), z(60, 40, 0)], '2026-12-20');
assert.deepStrictEqual(situacaoCarga(ce), { baixo: 'deficit', alto: 'excesso', anaer: null });
assert.deepStrictEqual(situacaoCarga(cargaEstimada([z(85, 15, 0), z(85, 15, 0), z(85, 15, 0), z(85, 15, 0)], '2026-12-20')), { baixo: 'ok', alto: 'ok', anaer: null });
console.log('OK: teste no bloco e carga estimada');
