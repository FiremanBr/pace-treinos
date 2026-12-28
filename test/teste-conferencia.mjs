// Conferência independente: não reclama de corrida certa e pega cada tipo de erro.
import assert from 'node:assert';
import { gerarFeedback } from '../docs/feedback.js';
import { textoNotificacao } from '../docs/analise.js';
import { conferir } from '../docs/conferencia.js';
import { longoMisto, sessaoQualidade, passo, trote } from '../docs/plano.js';
import { zonasDePace } from '../docs/vdot.js';
const perfil = { vdot: 41.6, fc_teto_longo: 150, fc_z2_max: 150 }, z = zonasDePace(41.6);
const V = (d, p, fc) => ({ tipo: 'WORK', dist_m: d, tempo_s: Math.round((d * p) / 1000), pace_s_km: p, fc_media: fc });
const corrida = (vs, nome) => { const d = vs.reduce((s, v) => s + v.dist_m, 0), t = vs.reduce((s, v) => s + v.tempo_s, 0); return { nome, data: '2026-12-27', distancia_m: d, tempo_mov_s: t, pace_s_km: (t / d) * 1000, fc_media: 143, fc_max: 156, intervalos: vs, extras: { fc_max_atleta: 180 } }; };
const longo = { id: 'l', tipo: 'longo', data: '2026-12-26', status: 'realizado', distancia_m: 11000, ...longoMisto(z, 11, 150) };
const a = corrida([361, 363, 363, 383, 378, 397, 400, 417, 439, 458, 441].map((p) => V(1000, p, 145)), 'Porto Alegre - Longo misto 11 km');
const fb = gerarFeedback({ treino: longo, atividade: a, perfil });
const c = conferir({ atividade: a, treino: longo, fb, treinos: [longo] });
assert.deepEqual(c.avisos, []); assert.equal(c.linhas.length, 11); assert.equal(c.linhas[4].pedido, '5:56–6:31'); assert.equal(c.linhas[5].pedido, 'FC até 150');
const tem = (x, re) => assert.ok(conferir({ atividade: a, treino: longo, fb, treinos: [longo], ...x }).avisos.some((t) => re.test(t)), String(re));
tem({ treino: null, fb: null, treinos: [{ ...longo, status: 'perdido' }] }, /ficou sem treino, mas parece ser/);
tem({ atividade: { ...a, nome: 'Porto Alegre - Outro treino' } }, /O relógio gravou "Outro treino"/);
tem({ fb: { ...fb, nota: 84 } }, /as partes somam/);
tem({ fb: { ...fb, nota: null } }, /ficou sem nota/);
tem({ fb: { ...fb, nota: 84, detalhes: { nota_partes: [{ nome: 'Volume', pts: 45, max: 45 }, { nome: 'Ritmo', pts: 13.7, max: 30 }, { nome: 'FC', pts: 25, max: 25 }] } } }, /Ritmo: pela conferência seriam 30,0 de 30/);
tem({ atividade: { ...a, fc_max: 200 } }, /leitura errada do sensor/);
tem({ atividade: { ...a, distancia_m: 12000 } }, /As voltas somam/);
tem({ treino: { ...longo, adaptado_em: '2026-12-26T12:00:00Z', enviado_em: '2026-12-25T12:00:00Z' } }, /outra versão/);
tem({ treino: { ...longo, estrutura: [{ reps: 1, passos: [passo(z, 'E', { dist_m: 11000 })] }] }, situacao: { alto: 'excesso' } }, /saiu todo por ritmo/);
// tiros: conta e ritmo de cada bloco
const tiros = { id: 't', tipo: 'tiros', titulo: '4 × 800 m (I)', data: '2026-12-27', status: 'realizado', distancia_m: 7900, estrutura: sessaoQualidade(z, 4, passo(z, 'I', { dist_m: 800 }), { ...trote(z), tempo_s: 180 }) };
const vt = [V(1000, 380, 125), V(1000, 380, 138), ...[272, 272, 285, 286].flatMap((p) => [V(800, p, 162), { tipo: 'RECOVERY', dist_m: 380, tempo_s: 180, pace_s_km: 474, fc_media: 148 }]), V(1000, 385, 145)];
const at = corrida(vt, 'Porto Alegre - 4 × 800 m (I)'), ft = gerarFeedback({ treino: tiros, atividade: at, perfil });
assert.deepEqual(conferir({ atividade: at, treino: tiros, fb: ft, treinos: [tiros] }).avisos, []);
assert.ok(conferir({ atividade: at, treino: tiros, fb: { ...ft, detalhes: { ...ft.detalhes, reps: ft.detalhes.reps.slice(0, 3) } }, treinos: [tiros] }).avisos.some((x) => /achou 4 de 4 blocos fortes, e a nota contou 3/.test(x)));
// aviso no celular leva o resultado da conferência
const an = { icone: '🛣️', titulo: 'Longo de 11 km · nota 100', manchete: 'Longo misto bem executado.' };
assert.equal(textoNotificacao(an, { ok: true, avisos: [] }).corpo, 'Longo misto bem executado. ✅ Conferida: treino, corrida e nota batem.');
assert.match(textoNotificacao(an, { ok: false, avisos: ['A nota é 84, mas as partes somam 100,0.'] }).corpo, /🔎 Confira: A nota é 84/);
assert.match(textoNotificacao(an).corpo, /Toque para ver/);
assert.ok(textoNotificacao({ ...an, manchete: 'x'.repeat(300) }, { ok: false, avisos: ['y'.repeat(300)] }).corpo.length <= 180);
console.log('OK: conferência');

// aviso da revisão do Claude
{
  const { textoRevisao } = await import('../docs/analise.js');
  assert.deepEqual(textoRevisao({ ok: true, texto: '**Nota 100** correta.\nTudo bate.' }), { titulo: '🤖 Revisão do Claude: tudo certo', corpo: 'Nota 100 correta. Tudo bate.' });
  assert.match(textoRevisao({ ok: false, texto: 'x' }).titulo, /atenção/);
  assert.equal(textoRevisao({ ok: true, texto: 'y'.repeat(900) }).corpo.length, 400);
  console.log('OK: revisão do Claude');
}
