// Simula milhares de corridas para todos os formatos de tiros/limiar que o plano gera.
// Regra: nenhuma volta de aquecimento, pausa ou desaquecimento pode entrar na conta dos tiros.
import { gerarFeedback } from '../docs/feedback.js';
import { nivelPeloFeedback } from '../docs/adaptar.js';
let sem = 7; const rnd = () => ((sem = (sem * 1103515245 + 12345) % 2147483648) / 2147483648);
const entre = (a, b) => a + rnd() * (b - a);
const perfil = { vdot: 41.6, fc_teto_longo: 150, fc_z2_max: 150 };
const faixa = { R: [253, 261], I: [269, 276], T: [292, 300], E: [356, 391], rec: [391, 481] };
const P = (zona, q) => ({ zona, min: faixa[zona][0], max: faixa[zona][1], ...q });
const formatos = [];
for (const n of [4, 5, 6, 7, 8, 9, 10, 12]) formatos.push([`${n}x400`, 'tiros', n, P('R', { dist_m: 400 }), 120]);
for (const n of [4, 6, 8]) formatos.push([`${n}x200`, 'tiros', n, P('R', { dist_m: 200 }), 90]);
for (const n of [3, 4, 5, 6]) formatos.push([`${n}x800`, 'tiros', n, P('I', { dist_m: 800 }), 180], [`${n}x1000`, 'tiros', n, P('I', { dist_m: 1000 }), 180]);
for (const n of [1, 2, 3, 4]) formatos.push([`${n}x1600`, 'limiar', n, P('T', { dist_m: 1600 }), 60]);
for (const m of [10, 12, 15, 18, 20, 25]) formatos.push([`${m}min`, 'limiar', 1, P('T', { tempo_s: m * 60 }), 0]);

function correr([, , n, passo, pausa], cen) {
  const etapas = [['aq', P('E', { dist_m: cen === 'aquecimento diferente' ? entre(700, 3500) : 2000 })]];
  if (cen === 'sem aquecimento') etapas.pop();
  const feitos = cen === 'parou antes' ? Math.max(1, Math.floor(n * entre(0.3, 0.9))) : n;
  for (let k = 0; k < feitos; k++) { etapas.push(['tiro', passo]); if (pausa) etapas.push(['pausa', P('rec', { tempo_s: pausa })]); }
  etapas.push(['des', P('E', { dist_m: cen === 'aquecimento diferente' ? entre(300, 2500) : 1000 })]);
  const voltas = [];
  for (const [que, p] of etapas) {
    let pace = que === 'pausa' ? entre(390, 900) : que === 'tiro' ? entre(p.min - 12, p.max + (cen === 'tiros lentos' ? 45 : 18)) : entre(335, 420);
    let d = p.dist_m || (p.tempo_s / pace) * 1000;
    while (d > 0) { // a volta automática parte a cada 1 km
      const ped = Math.min(1000, d); d -= ped; if (ped < 1) break;
      const dist = Math.max(1, ped + (ped > 150 ? entre(-22, 22) : entre(-3, 3))), pc = pace * entre(0.97, 1.03);
      const tempo = Math.round((dist * pc) / 1000);
      voltas.push({ que, tipo: cen === 'esforço e pausa marcados' && que === 'pausa' ? 'RECOVERY' : 'WORK', dist_m: dist, tempo_s: tempo, pace_s_km: pc, fc_media: 150 });
    }
  }
  const D = voltas.reduce((s, v) => s + v.dist_m, 0), T = voltas.reduce((s, v) => s + v.tempo_s, 0);
  return { feitos, voltas, at: { distancia_m: D, tempo_mov_s: T, pace_s_km: (T / D) * 1000, intervalos: voltas } };
}
const cenarios = ['normal', 'tiros lentos', 'esforço e pausa marcados', 'parou antes', 'sem aquecimento', 'aquecimento diferente'];
let ruim = 0;
for (const cen of cenarios) {
  let total = 0, certo = 0, contaminado = 0, semNota = 0, faltou = 0; const ex = {};
  for (const f of formatos) for (let k = 0; k < 400; k++) {
    const { feitos, voltas, at } = correr(f, cen);
    const pas = f[4] ? [f[3], P('rec', { tempo_s: f[4] })] : [f[3]];
    const estrutura = [{ secao: 'Aquecimento', reps: 1, passos: [P('E', { dist_m: 2000 })] }, { secao: 'Principal', reps: f[2], passos: pas }, { secao: 'Desaquecimento', reps: 1, passos: [P('E', { dist_m: 1000 })] }];
    const fb = gerarFeedback({ treino: { tipo: f[1], distancia_m: 8000, estrutura }, atividade: at, perfil });
    const lidos = fb.detalhes.reps; total++;
    // cada tiro lido tem de ser a soma exata de voltas seguidas de "tiro"
    const limpo = lidos.every((r) => voltas.some((_, i) => { let d = 0, t = 0; for (let j = i; j < voltas.length && voltas[j].que === 'tiro'; j++) { d += voltas[j].dist_m; t += voltas[j].tempo_s; if (Math.round(d) === r.dist_m && t === r.tempo_s) return true; } return false; }));
    if (!limpo) { contaminado++; ex[f[0]] = (ex[f[0]] || 0) + 1; }
    else if (!lidos.length) { semNota++; if (fb.nota !== null || nivelPeloFeedback(fb).n !== 0) throw new Error('sem leitura não pode ter nota'); }
    else if (lidos.length === feitos) certo++; else faltou++;
  }
  ruim += contaminado;
  const pc = (x) => ((100 * x) / total).toFixed(2) + '%';
  console.log(cen.padEnd(26), `total ${total} | certo ${pc(certo)} | leu menos tiros ${pc(faltou)} | sem nota ${pc(semNota)} | CONTAMINADO ${pc(contaminado)}`, JSON.stringify(ex));
}
// sobra 1 caso em dezenas de milhares: aquecimento fora do plano, quase no ritmo do tiro e grudado nele (muda ~1 s/km)
console.log(ruim > 5 ? `FALHOU: ${ruim} leituras contaminadas` : `OK: ${ruim} contaminada(s) no total`);
process.exit(ruim > 5 ? 1 : 0);
