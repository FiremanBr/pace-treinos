// VDOT automático: sobe com prova/teste ou dois treinos de qualidade seguidos; nunca baixa; +1 por bloco nos treinos.
import assert from 'assert';
import { vdotAutomatico } from '../docs/vdot-auto.js';

const perfil = { vdot: 41.6, vdot_auto: true, vdot_data: '2026-12-20' };
const q = (id, data, vs, tipo = 'tiros') => ({ id, data, treino_id: id, distancia_m: 8000, tempo_mov_s: 2800, fb: { nota: 95, detalhes: vs ? { vdot_sugerido: vs } : {} } });
const trs = (...ids) => ids.map((id) => ({ id, tipo: id.startsWith('l') ? 'limiar' : 'tiros' }));
const run = (ats, p = perfil, hoje = '2027-01-10') => vdotAutomatico({ perfil: p, atividades: ats, treinos: trs(...ats.map((a) => a.id)), hoje });

// prova: 5 km em 22:30 → VDOT ~42,6
const prova = { id: 'p', data: '2027-01-03', treino_id: null, distancia_m: 5000, tempo_mov_s: 1350, fb: { nota: null, detalhes: { tipo_inferido: 'prova', vdot_estimado: 42.9 } } };
const r = vdotAutomatico({ perfil, atividades: [prova], treinos: [], hoje: '2027-01-10' });
assert.strictEqual(r.vdot, 42.9); assert.strictEqual(r.fonte, 'prova');
// prova pior que o atual: não baixa
assert.strictEqual(vdotAutomatico({ perfil, atividades: [{ ...prova, fb: { detalhes: { tipo_inferido: 'prova', vdot_estimado: 40 } } }], treinos: [], hoje: '2027-01-10' }), null);
// prova antes da última mudança: ignorada
assert.strictEqual(vdotAutomatico({ perfil, atividades: [{ ...prova, data: '2026-12-19' }], treinos: [], hoje: '2027-01-10' }), null);
// limite de +3 numa prova só
assert.strictEqual(vdotAutomatico({ perfil, atividades: [{ ...prova, fb: { detalhes: { tipo_inferido: 'prova', vdot_estimado: 50 } } }], treinos: [], hoje: '2027-01-10' }).vdot, 44.6);

// treinos: um só não basta; dois seguidos sim, até +1
assert.strictEqual(run([q('t1', '2026-12-22', 43)]), null);
assert.strictEqual(run([q('t1', '2026-12-22', 43), q('l2', '2026-12-24', 42.4)]).vdot, 42.4);
assert.strictEqual(run([q('t1', '2026-12-22', 43.1), q('l2', '2026-12-24', 43.1)]).vdot, 42.6);
// o último treino de qualidade sem sugestão quebra a sequência
assert.strictEqual(run([q('t1', '2026-12-22', 43), q('l2', '2026-12-24', 43), q('t3', '2026-12-29', null)]), null);
// já subiu pelos treinos há menos de 4 semanas: espera
assert.strictEqual(run([q('t1', '2027-01-05', 43), q('l2', '2027-01-07', 43)], { ...perfil, vdot_fonte: 'treinos', vdot_data: '2026-12-24' }), null);
// desligado
assert.strictEqual(run([q('t1', '2026-12-22', 43), q('l2', '2026-12-24', 43)], { ...perfil, vdot_auto: false }), null);
console.log('OK: VDOT automático');
