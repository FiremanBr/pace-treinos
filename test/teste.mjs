import { gerarBloco } from '../docs/plano.js';
import { gerarFeedback } from '../docs/feedback.js';
import { textoIntervals } from '../docs/estrutura.js';
import { zonasDePace, fmtPace } from '../docs/vdot.js';

const perfil = { vdot: 41.6, fc_teto_longo: 152, meta_tempo_s: 1319 };
const z = zonasDePace(41.6);
console.log(Object.entries(z).map(([k, v]) => `${k} ${fmtPace(v.min)}-${fmtPace(v.max)}`).join(' | '));

const bloco = gerarBloco({ vdot: 41.6, inicioSegunda: '2026-12-14', bloco: 1, semanaTipo: { 1: 'leve', 2: 'tiros', 4: 'limiar', 6: 'longo' } });
for (const t of bloco) console.log(t.data, t.tipo.padEnd(6), t.titulo.padEnd(28), t.distancia_m);
console.log('\n--- texto Intervals (tiros S1) ---\n' + textoIntervals(bloco[1].estrutura, 'teste'));
console.log('\n--- texto Intervals (limiar S2) ---\n' + textoIntervals(bloco[6].estrutura));

const tiros = bloco[1];
const mk = (paces) => ({
  distancia_m: 8400, tempo_mov_s: 2900, pace_s_km: 345, fc_media: 150,
  intervalos: paces.flatMap((p) => [
    { tipo: 'WORK', dist_m: 400, tempo_s: p * 0.4, pace_s_km: p, fc_media: 165 },
    { tipo: 'RECOVERY', dist_m: 250, tempo_s: 120, pace_s_km: 480 },
  ]),
});
console.log('\nOK:', JSON.stringify(gerarFeedback({ treino: tiros, atividade: mk([258, 259, 256, 258, 257, 259, 258, 257]), perfil }), null, 1));
console.log('\nQUEDA:', JSON.stringify(gerarFeedback({ treino: tiros, atividade: mk([248, 250, 252, 255, 262, 266, 268, 270]), perfil })));
console.log('\nRAPIDO:', JSON.stringify(gerarFeedback({ treino: tiros, atividade: mk([243, 244, 242, 243, 244, 243, 242, 244]), perfil })));
const longo = bloco.find((t) => t.tipo === 'longo');
console.log('\nLONGO:', JSON.stringify(gerarFeedback({ treino: longo, atividade: { distancia_m: 7050, tempo_mov_s: 2600, pace_s_km: 369, fc_media: 155, intervalos: [] }, perfil })));
console.log('\nPROVA:', JSON.stringify(gerarFeedback({ treino: { tipo: 'prova', distancia_m: 5000, estrutura: [] }, atividade: { distancia_m: 5010, tempo_mov_s: 1335, pace_s_km: 266.5, intervalos: [] }, perfil })));
console.log('\nLIVRE:', JSON.stringify(gerarFeedback({ treino: null, atividade: { distancia_m: 6000, tempo_mov_s: 1950, pace_s_km: 325, fc_media: 158, intervalos: [] }, perfil })));
