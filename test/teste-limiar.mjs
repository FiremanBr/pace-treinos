// Limiar automático: node test/teste-limiar.mjs
import assert from 'node:assert/strict';
import { estimarLimiar, camposLimiarAuto } from '../docs/limiar.js';
import { zonasComLimiar } from '../docs/adaptar.js';
import { zonasDePace } from '../docs/vdot.js';

const hoje = '2026-12-18';
const limiar = (data, reps) => ({ data, distancia_m: 6400, tempo_mov_s: 2100, fb: { detalhes: { alvo: { zona: 'T' }, reps } } });
const teste = (data, dist, tempo, fc2) => ({ data, distancia_m: dist, tempo_mov_s: tempo, extras: { metades: [{ fc: fc2 - 6 }, { fc: fc2 }] }, fb: { detalhes: { vdot_estimado: 43 } } });
const perfil = { vdot: 41.6, limiar_fc: 168, fc_z2_max: 150 };

// 1) só o VDOT
let e = estimarLimiar({ atividades: [], perfil, hoje });
assert.equal(e.fc, 168); assert.equal(e.pace_s, 296);

// 2) limiar no calor com FC na de limiar → um pouco mais lento que o VDOT
e = estimarLimiar({ atividades: [limiar('2026-12-17', [{ pace: 306, fc: 161, tempo_s: 487 }, { pace: 303, fc: 163, tempo_s: 483 }])], perfil, hoje });
assert.ok(e.pace_s > 296 && e.pace_s <= 305, `calor: ${e.pace_s}`);

// 3) blocos rápidos com FC bem abaixo da de limiar → limiar mais rápido, mas no máximo 12 s/km do VDOT
const rapidos = ['2026-12-03', '2026-12-10', '2026-12-17'].map((d) => limiar(d, [{ pace: 270, fc: 150, tempo_s: 480 }]));
e = estimarLimiar({ atividades: rapidos, perfil, hoje });
assert.ok(e.pace_s >= 284 && e.pace_s < 296, `rápido: ${e.pace_s}`);

// 4) teste de 5 km (23 min): FC de limiar = 98% da 2ª metade
e = estimarLimiar({ atividades: [teste('2026-12-13', 5000, 1380, 174)], perfil, hoje });
assert.equal(e.fc, Math.round(174 * 0.98));
const c = camposLimiarAuto(perfil, e, hoje);
assert.equal(c.fc_z2_max, Math.round(e.fc * 0.89)); assert.equal(c.limiar_fonte, 'auto');

// 5) desligado → não grava; sem mudança → não grava
assert.equal(camposLimiarAuto({ ...perfil, limiar_auto: false }, e, hoje), null);
assert.equal(camposLimiarAuto({ ...perfil, ...c }, e, hoje), null);

// 6) zonas: automático vale nos dois sentidos; Garmin só deixa mais lento
const z = zonasDePace(41.6);
assert.deepEqual(zonasComLimiar(z, { limiar_pace_s: 288, limiar_fonte: 'auto', limiar_data: hoje }, hoje).z.T.min, 284);
assert.equal(zonasComLimiar(z, { limiar_pace_s: 288, limiar_fonte: 'garmin', limiar_data: hoje }, hoje).motivo, null);
assert.equal(zonasComLimiar(z, { limiar_pace_s: 310, limiar_fonte: 'garmin', limiar_data: hoje }, hoje).z.T.max, 315);
console.log('limiar automático: ok');
