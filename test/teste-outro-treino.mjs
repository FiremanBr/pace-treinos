// Relógio rodou um treino diferente do planejado (24/12/2026: plano de 15 min contínuos, feito 3 × 1000 m)
// e progressão do limiar presa ao último feito.
import assert from 'node:assert/strict';
import { gerarFeedback } from '../docs/feedback.js';
import { gerarBloco } from '../docs/plano.js';
import { adaptarSemana } from '../docs/adaptar.js';
const perfil = { vdot: 41.6, fc_z2_max: 150, fc_teto_longo: 150, meta_dist_m: 5000 };
let id = 0;
const bloco = gerarBloco({ vdot: 41.6, inicioSegunda: '2026-12-14', semanaTipo: { 1: 'leve', 2: 'tiros', 4: 'limiar', 6: 'longo' } }).map((t) => ({ ...t, id: 't' + id++, status: t.data <= '2026-12-24' ? 'realizado' : 'planejado' }));
const em = (d) => bloco.find((t) => t.data === d);
const E = { zona: 'E', min: 356, max: 391 };
const q = em('2026-12-24'); q.titulo = '15 min contínuos no limiar';
q.estrutura = [{ secao: 'Aquecimento', reps: 1, passos: [{ ...E, dist_m: 2000 }] }, { secao: 'Principal', reps: 1, passos: [{ zona: 'T', min: 294, max: 302, tempo_s: 900 }] }, { secao: 'Desaquecimento', reps: 1, passos: [{ ...E, dist_m: 1000 }] }];
const ler = (voltas, treino = q) => gerarFeedback({ treino, perfil, atividade: { nome: 'Porto Alegre - Intervalado Longo', distancia_m: voltas.reduce((s, v) => s + v[0], 0), tempo_mov_s: voltas.reduce((s, v) => s + v[1], 0), pace_s_km: 356,
  intervalos: voltas.map(([dist_m, tempo_s, fc_media]) => ({ tipo: 'WORK', dist_m, tempo_s, pace_s_km: (tempo_s / dist_m) * 1000, fc_media })) } });
const dia24 = [[1021.6, 381, 124], [997.5, 349, 146], [496.3, 183, 149], [980.4, 294, 162], [105.8, 85, 149], [987.3, 297, 161], [118.9, 87, 148], [1012, 304, 162], [118.2, 87, 155], [1006.8, 378, 153], [565.3, 215, 160]];
const fb = ler(dia24);
console.log(fb.nota, fb.resumo, fb.pontos.map((p) => p.texto), fb.detalhes);
assert.deepEqual(fb.detalhes.feito, { reps: 3, dist_m: 1000, rec: 90 });
assert.deepEqual(fb.detalhes.reps.map((r) => r.status), ['alvo', 'alvo', 'alvo']);
assert.ok(fb.nota >= 95);
// ritmo fora do alvo perde nota; metade da dose também
assert.ok(ler(dia24.map((v, i) => ([3, 5, 7].includes(i) ? [v[0], v[1] * 1.06, v[2]] : v))).nota < 65);
assert.ok(ler(dia24.slice(0, 6)).nota < 85);
// sem desenho claro (blocos desiguais, sem pausa, só trote) continua sem nota
assert.equal(ler([[1000, 370], [1000, 298], [200, 110], [400, 118], [1000, 370]]).nota, null);
assert.equal(ler([[1000, 370], [1000, 372], [1000, 368]]).nota, null);

const alto = { estimada: true, situacao: { baixo: 'ok', alto: 'excesso', anaer: null }, pct: { baixo: 70, alto: 30, anaer: 0 } };
const prox = (f, x = {}) => { const m = adaptarSemana({ treinos: bloco, atividades: [{ data: '2026-12-24', treino_id: q.id, fb: f }], perfil, carga: null, status: null, hoje: '2026-12-24', ...x }); return (d) => ({ ...em(d), ...(m.find((k) => k.id === em(d).id) || {}) }); };
const mostra = (n, t) => console.log(n, '→', t.titulo, '|', t.ajuste);
let p;
for (const carga of [null, alto]) { p = prox(fb, { carga })('2026-12-31'); mostra('nota alta', p); assert.equal(p.titulo, '3 × 1200 m no limiar'); assert.equal(p.estrutura[1].passos[1].tempo_s, 90); }
// freios seguram o degrau: check-in, sono, base em déficit com aeróbico alto em excesso
const base2 = { ...alto, situacao: { ...alto.situacao, baixo: 'deficit' } };
p = prox(fb, { carga: base2 })('2026-12-31'); mostra('base em déficit', p); assert.equal(p.titulo, '3 × 1000 m no limiar');
p = prox(fb, { checkin: { data: '2026-12-27', cansaco: 7, dor_nivel: 0 } })('2026-12-31'); mostra('cansaço 7', p); assert.equal(p.titulo, '3 × 1000 m no limiar');
p = prox(fb, { checkin: { data: '2026-12-27', cansaco: 5, dor_nivel: 3 } })('2026-12-31'); mostra('dor 3', p); assert.equal(p.titulo, '2 × 1000 m no limiar');
// a escada inteira, sempre com nota alta
let feito = { reps: 3, dist_m: 1000, rec: 90 }; const seq = [];
for (let i = 0; i < 4; i++) { p = prox({ ...fb, detalhes: { ...fb.detalhes, feito } })('2026-12-31'); seq.push(p.titulo.replace(' m no limiar', '')); feito = { reps: p.estrutura[1].reps, dist_m: p.estrutura[1].passos[0].dist_m, rec: 90 }; }
console.log(seq.join(' → ')); assert.deepEqual(seq, ['3 × 1200', '3 × 1400', '3 × 1600', '3 × 1600']); // teto com pouca quilometragem
// com quilometragem de sobra (60 km/semana) passa do teto
const corr = (feito, extra = {}, alvo = fb.detalhes.alvo) => ({ ...fb, ...extra, detalhes: { ...fb.detalhes, feito, alvo } });
const f1600 = { reps: 3, dist_m: 1600, rec: 90 }, rapido = { ...fb.detalhes.alvo, min: 304, max: 312 }; // antes corria a 5:08, agora o alvo é ~4:56
const mk = adaptarSemana({ treinos: bloco, atividades: [{ data: '2026-12-24', treino_id: q.id, distancia_m: 240000, fb: corr(f1600) }], perfil, carga: null, status: null, hoje: '2026-12-24' });
assert.equal(mk.find((k) => k.id === em('2026-12-31').id).titulo, '4 × 1400 m no limiar');
// ritmo mais rápido: volta ao 3 × 1200; quem ainda está no 3 × 1000 ou 3 × 1200 fica onde está
for (const nota of [100, 75]) { p = prox(corr(f1600, { nota }, rapido))('2026-12-31'); mostra('ritmo novo, nota ' + nota, p); assert.equal(p.titulo, '3 × 1200 m no limiar'); }
assert.equal(prox(corr({ reps: 3, dist_m: 1200, rec: 90 }, {}, rapido))('2026-12-31').titulo, '3 × 1200 m no limiar');
assert.equal(prox(corr({ reps: 3, dist_m: 1000, rec: 90 }, {}, rapido))('2026-12-31').titulo, '3 × 1000 m no limiar');
p = prox({ ...fb, nota: 75 })('2026-12-31'); mostra('nota 75', p); assert.equal(p.titulo, '3 × 1000 m no limiar');
p = prox({ ...fb, nota: 50 })('2026-12-31'); mostra('nota 50', p); assert.equal(p.titulo, '2 × 1000 m no limiar');
const semNota = { nota: null, detalhes: { v: 8, reps: [], cumprimento: 100 } };
for (const carga of [null, alto]) { p = prox(semNota, { carga })('2026-12-31'); mostra('sem nota', p); assert.equal(p.titulo, '15 min contínuos no limiar'); assert.match(p.ajuste, /sem nota/); }
// descarga nunca maior que o último feito
const b4 = bloco.map((t) => (t.data === '2026-12-31' ? { ...t, status: 'perdido' } : t));
const m = adaptarSemana({ treinos: b4, atividades: [{ data: '2026-12-24', treino_id: q.id, fb }], perfil, carga: null, status: null, hoje: '2027-01-01' });
p = m.find((k) => k.id === em('2027-01-07').id); mostra('descarga', p); assert.equal(p.titulo, '2 × 1000 m no limiar');
console.log('OK: outro treino no relógio');
