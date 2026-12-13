import { gerarBloco, treinoAerobicoBaixo, avaliarCarga } from '../docs/plano.js';
import { gerarFeedback } from '../docs/feedback.js';
import { textoIntervals } from '../docs/estrutura.js';
import { zonasDePace } from '../docs/vdot.js';
const z = zonasDePace(41.6);
for (const c of [null, { anaerobico: 120, aerobico_alto: 380, aerobico_baixo: 90, ab_min: 250, ab_max: 520 }, { anaerobico: 120, aerobico_alto: 380, aerobico_baixo: 200, ab_min: 250, ab_max: 520 }, { anaerobico: 120, aerobico_alto: 300, aerobico_baixo: 300, ab_min: 250, ab_max: 520 }, { anaerobico: 150, aerobico_alto: 400, aerobico_baixo: 100 }]) {
  const t = treinoAerobicoBaixo({ z, fcZ2: 142, carga: c });
  console.log(avaliarCarga(c).nivel.padEnd(12), t.titulo);
}
const b = gerarBloco({ vdot: 41.6, inicioSegunda: '2026-12-14', semanaTipo: { 1: 'leve', 2: 'tiros', 4: 'limiar', 6: 'longo' }, carga: { anaerobico: 120, aerobico_alto: 380, aerobico_baixo: 90, ab_min: 250, ab_max: 520 } });
const seg = b[0];
console.log(seg.data, seg.titulo, seg.distancia_m, '\n' + seg.porque + '\n' + seg.referencia);
console.log('---\n' + textoIntervals(seg.estrutura));
console.log(b.filter(t => t.tipo === 'leve').map(t => t.data + ' ' + t.titulo).join(' | '));
const perfil = { vdot: 41.6, fc_z2_max: 142 };
for (const at of [{ tempo_mov_s: 3320, distancia_m: 8900, pace_s_km: 373, fc_media: 138, fc_max: 145 }, { tempo_mov_s: 3300, distancia_m: 9700, pace_s_km: 340, fc_media: 149, fc_max: 160 }, { tempo_mov_s: 2100, distancia_m: 5600, pace_s_km: 375, fc_media: 136, fc_max: 155 }]) {
  const f = gerarFeedback({ treino: seg, atividade: { ...at, intervalos: [] }, perfil });
  console.log(f.nota, f.resumo, '|', f.pontos.map(p => p.texto).join(' / '), '|', f.sugestao);
}
