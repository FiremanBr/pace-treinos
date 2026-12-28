// Calor: tamanho do ajuste, treino do relógio, nota, conferência e quando reenviar.
import assert from 'node:assert';
import * as C from '../docs/calor.js';
import { gerarFeedback } from '../docs/feedback.js';
import { conferir } from '../docs/conferencia.js';
import { textoIntervals } from '../docs/estrutura.js';
import { estimarLimiar } from '../docs/limiar.js';
import { sessaoQualidade, passo, trote, longoMisto } from '../docs/plano.js';
import { zonasDePace } from '../docs/vdot.js';
assert.ok(Math.abs(C.orvalho(30, 60) - 21.4) < 0.3);
assert.equal(C.pctCalor(18, 60), 0); assert.equal(C.pctCalor(null, 60), 0);
assert.ok(C.pctCalor(26, 65) >= 1.5 && C.pctCalor(26, 65) <= 3); assert.equal(C.pctCalor(38, 60), 4);
for (let t = 10, a = 0; t < 40; t++) { const p = C.pctCalor(t, 60); assert.ok(p >= a && p <= 4); a = p; } // mais calor nunca aperta
assert.ok(C.calorForte(35, 40) && !C.calorForte(28, 60));
const perfil = { vdot: 41.6, fc_teto_longo: 150, fc_z2_max: 150 }, z = zonasDePace(41.6);
const est = sessaoQualidade(z, 4, passo(z, 'I', { dist_m: 800 }), { ...trote(z), tempo_s: 180 }), I = est.flatMap((s) => s.passos).find((p) => p.zona === 'I');
const quente = C.aplicarCalor(est, 4), Iq = quente.flatMap((s) => s.passos).find((p) => p.zona === 'I');
assert.equal(I.max, 276); assert.equal(Iq.max, 284); assert.equal(Iq.min, 277); assert.equal(C.segundosCalor(est, 4), 8);
assert.equal(JSON.stringify(quente).includes('max_base'), false); assert.deepEqual(C.aplicarCalor(est, 0), est);
assert.match(textoIntervals(quente), /4 tiros 0?\.?8?0?0?.*4:44-4:37\/km Pace/);
const lm = longoMisto(z, 11, 150).estrutura, lq = C.aplicarCalor(lm, 3);
assert.deepEqual(lq[1], lm[1]); assert.ok(lq[0].passos[0].max > lm[0].passos[0].max); // a parte pela FC não muda
// 4 × 800 de 22/12 (4:31, 4:38, 4:49, 4:49), sem e com calor
const v = (d, p, fc, tipo = 'WORK') => ({ tipo, dist_m: d, tempo_s: Math.round((d * p) / 1000), pace_s_km: p, fc_media: fc });
const corr = (ps, clima) => { const iv = [v(1000, 388, 124), v(1000, 354, 143), ...ps.flatMap((p) => [v(800, p, 162), { tipo: 'RECOVERY', dist_m: 380, tempo_s: 180, pace_s_km: 474, fc_media: 148 }]), v(1000, 419, 145)];
  const d = iv.reduce((s, x) => s + x.dist_m, 0), t = iv.reduce((s, x) => s + x.tempo_s, 0); return { nome: 'Porto Alegre - 4 × 800 m (I)', data: '2026-12-29', distancia_m: d, tempo_mov_s: t, pace_s_km: (t / d) * 1000, fc_media: 148, intervalos: iv, extras: clima ? { clima } : {} }; };
const tr = { id: 't', tipo: 'tiros', titulo: '4 × 800 m (I)', data: '2026-12-29', status: 'realizado', estrutura: est };
const nota = (ps, clima, calor) => { const a = corr(ps, clima), t = { ...tr, calor }, fb = gerarFeedback({ treino: t, atividade: a, perfil }); const c = conferir({ atividade: a, treino: t, fb, treinos: [t] }); assert.deepEqual(c.avisos, []); return fb; };
const hot = { temp: 34, ur: 60 };
const seco = nota([271, 278, 289, 289]).nota; assert.ok(seco < 80); assert.equal(nota([271, 278, 289, 289]).detalhes.calor, undefined);
assert.equal(nota([271, 278, 289, 289], hot).nota, seco); // continua lento mesmo com o calor
assert.equal(nota([279, 281, 284, 285], hot).nota, 100); // no calor, dentro do alvo ajustado
assert.ok(nota([279, 281, 284, 285], { temp: 18, ur: 50 }).nota < 85); // no fresco, a mesma corrida é lenta
assert.equal(nota([279, 281, 284, 285], { temp: 18, ur: 50 }, { pct: 4 }).nota, 100); // o relógio pediu o alvo mais lento: não perde ponto
assert.equal(nota([270, 272, 273, 275], hot).nota, 100); // segurou o ritmo original no calor: também certo
const fb = nota([279, 281, 284, 285], hot);
assert.equal(fb.detalhes.alvo.max, 276); assert.equal(fb.detalhes.alvo.max_calor, 284); assert.ok(fb.pontos.some((p) => /34 °C/.test(p.texto) && /8 s\/km/.test(p.texto)));
const nf = JSON.stringify(gerarFeedback({ treino: { tipo: 'prova', titulo: 'Teste de 5 km', estrutura: [], calor: { pct: 4 } }, atividade: corr([271, 271, 271, 271], hot), perfil })); assert.ok(!/calor":/.test(nf)); // teste não muda
// longo misto no calor: parte por ritmo com folga, a FC igual
const lon = { id: 'l', tipo: 'longo', titulo: 'Longo misto 11 km', data: '2026-12-29', status: 'realizado', distancia_m: 11000, ...longoMisto(z, 11, 150) };
const la = (clima) => { const iv = [...Array(5).fill(400), ...Array(6).fill(430)].map((p) => v(1000, p, 145)); const t = iv.reduce((s, x) => s + x.tempo_s, 0); return { nome: 'Porto Alegre - Longo misto 11 km', data: '2026-12-29', distancia_m: 11000, tempo_mov_s: t, pace_s_km: t / 11, fc_media: 145, intervalos: iv, extras: { clima } }; };
for (const [cl, cond] of [[null, (n) => n < 85], [hot, (n) => n >= 95]]) { const a = la(cl), f = gerarFeedback({ treino: lon, atividade: a, perfil }); assert.ok(cond(f.nota), f.nota); assert.deepEqual(conferir({ atividade: a, treino: lon, fb: f, treinos: [lon] }).avisos, []); }
// hora de costume, troca de horário e reenvio
const at = (inicio, tipo) => ({ inicio, tipo });
assert.equal(C.horaDeCostume('tiros', [at('2026-12-22T20:53:00Z', 'tiros'), at('2026-12-15T20:28:00Z', 'tiros'), at('2026-12-27T14:22:00Z', 'longo')]), 17);
assert.equal(C.horaDeCostume('limiar', []), null);
const dia = Array.from({ length: 24 }, (_, h) => ({ hora: h, temp: h < 8 ? 21 : h < 19 ? 33 : 26, ur: h < 8 ? 85 : 55 }));
const p = C.planoDoCalor({ estrutura: est, hora: 17, clima: dia });
assert.equal(p.temp, 33); assert.ok(p.pct >= 3 && p.seg >= 6 && p.melhor.temp <= 26);
assert.equal(C.planoDoCalor({ estrutura: est, hora: 11, clima: dia, horaAgora: 20 }).hora, 20); assert.equal(C.planoDoCalor({ estrutura: est, hora: null, clima: dia }), null); assert.equal(C.planoDoCalor({ estrutura: est, hora: 11, clima: [] }), null);
assert.equal(C.mudouCalor(null, { pct: 0 }), false); assert.equal(C.mudouCalor({ pct: 3, hora: 11 }, { pct: 3.5, hora: 11 }), false); assert.equal(C.mudouCalor({ pct: 0 }, { pct: 2 }), true);
const j = { properties: { timeseries: [{ time: '2026-12-28T14:00:00Z', data: { instant: { details: { air_temperature: 30.1, relative_humidity: 61 } } } }, { time: 'x', data: {} }] } };
assert.deepEqual(C.lerPrevisao(j), [{ hora: '2026-12-28T14:00:00Z', temp: 30.1, ur: 61 }]); assert.deepEqual(C.lerPrevisao(null), []);
// explicação: 22 °C com 96% é a umidade; 34 °C seco é a temperatura; 15 °C é bom
const x = (temp, ur, o = {}) => C.explicarClima({ temp, ur, ritmo: 391, ...o }), txt = (e) => e.itens.map((i) => i.join(' ')).join(' | ');
assert.match(x(22, 96).titulo, /umidade|abafado/i); assert.match(txt(x(22, 96, { porFc: true })), /com o ar seco \(40%\), seria zero.*Na mesma FC, espere/); assert.equal(x(22, 96).icone, '💧');
assert.equal(x(36, 30).nivel, 'forte'); assert.match(txt(x(36, 30)), /sangue para a pele/); assert.equal(x(31, 40).icone, '🌡️');
assert.equal(x(15, 60).nivel, 'bom'); assert.ok(!/No seu treino/.test(txt(x(15, 60)))); assert.equal(x(3, 80).nivel, 'frio');
for (let t = -5; t <= 42; t += 1) for (let u = 5; u <= 100; u += 5) { const e = x(t, u); assert.ok(e.titulo && e.icone && !/undefined|NaN/.test(txt(e)), `${t} ${u}`); }
console.log('OK: calor');
