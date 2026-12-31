// Leitura das voltas: volta automática de 1 km, aquecimento, pausas e desaquecimento não podem virar tiro.
import assert from 'node:assert/strict';
import { gerarFeedback } from '../docs/feedback.js';

const perfil = { vdot: 41.6, fc_teto_longo: 150, fc_z2_max: 150 };
const E = { zona: 'E', min: 356, max: 391 }, rec = (tempo_s) => ({ zona: 'rec', min: 391, max: 481, tempo_s });
const plano = (reps, passo, pausa) => [
  { secao: 'Aquecimento', reps: 1, passos: [{ ...E, dist_m: 2000 }] },
  { secao: 'Principal', reps, passos: pausa ? [passo, rec(pausa)] : [passo] },
  { secao: 'Desaquecimento', reps: 1, passos: [{ ...E, dist_m: 1000 }] },
];
const T = { zona: 'T', min: 292, max: 300 }, R = { zona: 'R', min: 253, max: 261 };
const ativ = (voltas, tipo = 'WORK') => {
  const intervalos = voltas.map(([dist_m, tempo_s, fc_media]) => ({ tipo, dist_m, tempo_s, pace_s_km: (tempo_s / dist_m) * 1000, fc_media }));
  const distancia_m = voltas.reduce((s, v) => s + v[0], 0), tempo_mov_s = voltas.reduce((s, v) => s + v[1], 0);
  return { distancia_m, tempo_mov_s, pace_s_km: (tempo_mov_s / distancia_m) * 1000, intervalos };
};
const av = (tipo, estrutura, voltas) => {
  const fb = gerarFeedback({ treino: { tipo, distancia_m: 6500, estrutura }, atividade: ativ(voltas), perfil });
  return { ...fb, d: fb.detalhes.reps.map((r) => r.dist_m), p: fb.detalhes.reps.map((r) => r.pace) };
};

// 1) 17/12/2026: 2 × 1600 m com volta automática de 1 km
const l1 = [[1025.6, 370, 125], [998.85, 346, 143], [999.26, 298, 160], [594.14, 189, 162], [137.83, 63, 155], [970.85, 299, 161], [620.94, 184, 166], [94.32, 59, 161], [986.68, 361, 152]];
let f = av('limiar', plano(2, { ...T, dist_m: 1600 }, 60), l1);
console.log('2 × 1600 m:', f.nota, f.resumo, f.sugestao, JSON.stringify(f.detalhes.reps), f.pontos.map((x) => x.texto));
assert.deepEqual(f.d, [1593, 1592]);
assert.deepEqual(f.p, [306, 303]);
assert.equal(f.detalhes.queda_s_km, 0);

// 2) o mesmo treino bem mais lento que o alvo continua sendo lido pelos tiros, não pelo aquecimento
f = av('limiar', plano(2, { ...T, dist_m: 1600 }, 60), l1.map((v, k) => ([2, 3, 5, 6].includes(k) ? [v[0], v[1] * 1.06, v[2]] : v)));
assert.equal(f.d.length, 2);

// 3) 15/12/2026: 8 × 400 m
const t1 = [[1018, 390], [1002, 344], [400, 107], [222, 117], [382, 99], [186, 116], [410, 104], [207, 114], [396, 98], [207, 120], [400, 101], [233, 117], [380, 93], [206, 121], [388, 101], [187, 118], [376, 94], [177, 124], [985, 362]];
f = av('tiros', plano(8, { ...R, dist_m: 400 }, 120), t1);
assert.deepEqual(f.d, [400, 382, 410, 396, 400, 380, 388, 376]);

// 4) limiar contínuo por tempo, partido em 4 voltas
f = av('limiar', plano(1, { ...T, tempo_s: 900 }), [[1010, 370], [990, 350], [1000, 297], [1000, 296], [1000, 298], [30, 9], [1000, 365]]);
assert.equal(f.d.length, 1); assert.equal(f.detalhes.reps[0].tempo_s, 900); assert.equal(f.detalhes.cumprimento, 100);

// 5) 5 × 1000 m: volta automática coincide com a etapa
f = av('tiros', plano(5, { zona: 'I', min: 269, max: 276, dist_m: 1000 }, 150),
  [[1010, 370], [990, 350], ...Array.from({ length: 5 }, () => [[995, 272], [250, 150]]).flat(), [1000, 365]]);
assert.deepEqual(f.d, [995, 995, 995, 995, 995]);

// 6) parou depois do 1º tiro: acusa repetição faltando
f = av('limiar', plano(2, { ...T, dist_m: 1600 }, 60), l1.slice(0, 5));
assert.equal(f.d.length, 1); assert.ok(f.pontos.some((x) => /1 de 2 repetições/.test(x.texto)));

// 7) fora do treino estruturado (aquecimento diferente): junta as voltas fortes
f = av('limiar', plano(2, { ...T, dist_m: 1600 }, 60), [[1000, 360], [500, 180], ...l1.slice(2)]);
assert.deepEqual(f.d, [1593, 1592]);

// 8) só trote, sem tiro nenhum: não inventa repetição
f = gerarFeedback({ treino: { tipo: 'limiar', distancia_m: 6500, estrutura: plano(2, { ...T, dist_m: 1600 }, 60) }, atividade: ativ([[1000, 370], [1000, 372], [1000, 368], [1000, 371], [300, 115]]), perfil });
assert.equal(f.detalhes.reps.length, 0); assert.equal(f.nota, null);

// 9) 31/12/2026: 3 × 1200 m; o 1º tiro veio em 1029 + 180 m, com a ponta bem mais lenta. Os 3 tiros foram completos
const l9 = [[997.2, 359, 125], [6.98, 3, 139], [1000.4, 345, 142], [1028.77, 299, 157], [180.49, 62, 159], [194.32, 87, 141], [987.97, 297, 153], [194.16, 61, 157], [179.96, 87, 144], [996.29, 297, 155], [208.5, 68, 159], [193.5, 85, 146], [983.17, 365, 146], [0, 1, 149]];
const p9 = plano(3, { ...T, min: 294, max: 302, dist_m: 1200 }, 90);
f = av('limiar', p9, l9);
assert.deepEqual(f.d, [1209, 1182, 1205]); assert.deepEqual(f.p, [299, 303, 303]);
assert.equal(f.nota, 100); assert.equal(f.detalhes.cumprimento, 100);
assert.ok(f.detalhes.nota_partes.every((x) => !x.motivo));

// 10) tiro encerrado pelo relógio com poucos metros a menos no GPS conta inteiro
f = av('tiros', plano(8, { ...R, dist_m: 400 }, 120), t1);
assert.equal(f.detalhes.nota_partes[0].pts, 35);

// 11) quem interrompe o tiro antes da hora (1000 de 1200 m) continua perdendo volume
f = av('limiar', p9, l9.filter((_, k) => k !== 10));
assert.ok(f.detalhes.cumprimento < 100 && f.detalhes.nota_partes[0].motivo, JSON.stringify(f.detalhes));
console.log('OK: leitura das voltas');
