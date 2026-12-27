// Longo: nota do ritmo volta a volta, longo misto como padrão e treino feito com atraso.
import assert from 'node:assert';
import fs from 'node:fs';
import { gerarFeedback } from '../docs/feedback.js';
import { gerarBloco, longoMisto, kmPorRitmo } from '../docs/plano.js';
import { adaptarSemana } from '../docs/adaptar.js';
import { zonasDePace } from '../docs/vdot.js';
const perfil = { vdot: 41.6, fc_teto_longo: 150, fc_z2_max: 150 }, z = zonasDePace(41.6);
const corrida = (paces, fcs, metades) => {
  const intervalos = paces.map((p, i) => ({ tipo: 'WORK', dist_m: 1000, tempo_s: p, pace_s_km: p, fc_media: fcs[i] ?? fcs[0] }));
  const t = paces.reduce((a, b) => a + b, 0);
  return { data: '2026-12-27', distancia_m: paces.length * 1000, tempo_mov_s: t, pace_s_km: t / paces.length, fc_media: 142, fc_max: 154, desacoplamento: 16.9, intervalos, extras: { metades } };
};
const partes = (f) => Object.fromEntries(f.detalhes.nota_partes.map((x) => [x.nome.split(' ')[0], x.pts]));
const todoRitmo = { tipo: 'longo', titulo: 'Longo 11 km', distancia_m: 11000, estrutura: [{ reps: 1, passos: [{ zona: 'E', min: 356, max: 391, dist_m: 11000 }] }] };
const met = [{ pace: 376, fc: 143 }, { pace: 444, fc: 146 }];
const paces = [361, 363, 363, 383, 378, 397, 400, 417, 439, 458, 441];
// 1) alvo de ritmo nos 11 km, só os 5 primeiros na faixa: perde no ritmo, e a FC (que não subiu) não perde de novo
let f = gerarFeedback({ treino: todoRitmo, atividade: corrida(paces, [142], met), perfil });
assert.deepEqual(partes(f), { Volume: 45, Ritmo: 13.6, FC: 25 }); assert.equal(f.nota, 84);
assert.match(f.pontos.map((p) => p.texto).join(' '), /5 de 11 km na faixa 5:56–6:31\/km\. Saiu dela no km 6/);
// 2) a mesma corrida num longo misto: só os 5 primeiros km são cobrados pelo ritmo
const misto = { tipo: 'longo', distancia_m: 11000, ...longoMisto(z, 11, 150) };
assert.deepEqual(misto.estrutura.map((s) => s.passos[0].dist_m), [5000, 6000]);
f = gerarFeedback({ treino: misto, atividade: corrida(paces, [142], met), perfil });
assert.deepEqual(partes(f), { Volume: 45, Ritmo: 30, FC: 25 }); assert.equal(f.nota, 100);
// 3) misto com a FC acima do teto só na 2ª parte: a média da corrida não esconde
f = gerarFeedback({ treino: misto, atividade: corrida(paces, [130, 130, 130, 130, 130, 130, 158, 158, 158, 158, 158], met), perfil });
assert.equal(partes(f).FC, 10);
// 4) sem treino planejado: sem alvo não há ponto a perder por ir devagar
f = gerarFeedback({ treino: null, atividade: corrida(paces, [142], met), perfil });
assert.equal(f.nota, 100); assert.ok(!/dentro do leve/.test(f.pontos.map((p) => p.texto).join(' ')));
// 5) FC subindo de verdade continua tirando ponto
f = gerarFeedback({ treino: todoRitmo, atividade: corrida(Array(11).fill(375), [142], [{ pace: 375, fc: 135 }, { pace: 375, fc: 152 }]), perfil });
assert.deepEqual(partes(f), { Volume: 45, Ritmo: 30, FC: 21.3 });
// 6) todos os longos do bloco (5 km) saem mistos
const b = gerarBloco({ vdot: 41.6, inicioSegunda: '2026-12-14', semanaTipo: { 2: 'tiros', 6: 'longo' } }).filter((t) => t.tipo === 'longo');
assert.ok(b.length === 4 && b.every((t) => t.estrutura.length === 2 && t.estrutura[1].passos[0].zona === 'Z2'));
// 7) sem progressão, o próximo longo repete a distância do último; com 85+ avança; abaixo de 65 diminui
const at = (data, km, id, nota) => ({ id: 'a' + data, data, distancia_m: km * 1000, treino_id: id, fb: { nota, detalhes: { cumprimento: 100, tipo_inferido: 'longo' } } });
const prox = (nota, semana = 3, carga = null) => adaptarSemana({ hoje: '2026-12-27', perfil: { ...perfil, semana_tipo: { 6: 'longo' } }, carga, status: null,
  treinos: [{ id: 'l', data: '2026-12-26', tipo: 'longo', titulo: 'Longo 11 km', status: 'realizado', semana: 2, bloco: 1 }, { id: 'p', data: '2027-01-02', tipo: 'longo', titulo: 'x', status: 'planejado', semana, bloco: 1 }],
  atividades: [at('2026-12-12', 12.4, null, 64), at('2026-12-19', 10, null, 88), at('2026-12-27', 11, 'l', nota)] })[0];
assert.equal(prox(84).titulo, 'Longo misto 11 km'); assert.match(prox(84).ajuste, /repete os 11 km do último longo/); assert.ok(!/12,4/.test(prox(84).ajuste));
assert.equal(prox(91).titulo, 'Longo misto 13 km');
assert.equal(prox(60).titulo, 'Longo misto 10 km');
assert.ok(Number(prox(84, 4).titulo.match(/\d+/)[0]) < 11);
// 7b) todo pelo ritmo só com o baixo em dia e o alto sem excesso
const c = (ab, aa) => ({ data: '2026-12-27', anaerobico: 200, an_min: 130, an_max: 400, aerobico_baixo: ab, ab_min: 433, ab_max: 956, aerobico_alto: aa, aa_min: 0, aa_max: 549 });
assert.equal(prox(84, 3, c(543, 400)).titulo, 'Longo 11 km');
assert.equal(prox(84, 3, c(543, 1398)).titulo, 'Longo misto 11 km'); assert.match(prox(84, 3, c(543, 1398)).ajuste, /aeróbico alto acima do ideal/);
assert.equal(prox(84, 3, c(300, 400)).titulo, 'Longo misto 11 km');
// 7c) a parte por ritmo cresce 1 km quando o ritmo e a FC seguram além do plano, e diminui 1 quando quebram antes
const lon = (ps, fs) => gerarFeedback({ treino: { tipo: 'longo', distancia_m: 11000, ...longoMisto(z, 11, 150) }, atividade: corrida(ps, fs, met), perfil }).detalhes.longo_ritmo;
const fc = Array(11).fill(145), P = (n) => Array.from({ length: 11 }, (_, i) => (i < n ? 380 : 430));
assert.deepEqual(lon(P(5), fc), { km: 5, plano_km: 5, teto: 150 });
assert.equal(lon(P(6), fc).km, 6); assert.equal(lon(P(3), fc).km, 3);
assert.equal(lon(P(11), fc.map((x, i) => (i < 7 ? 146 : 154))).km, 7); // ritmo certo, mas a FC passou do teto no km 8
assert.equal(lon(P(7).map((x, i) => (i === 2 ? 410 : x)), fc).km, 7); // um km fora, sozinho, não encerra
assert.equal(kmPorRitmo(12, { km: 6, plano_km: 5 }).km, 6); assert.equal(kmPorRitmo(12, { km: 11, plano_km: 5 }).km, 6); // no máximo +1
assert.equal(kmPorRitmo(12, { km: 5, plano_km: 5 }).km, 5); assert.equal(kmPorRitmo(12, { km: 2, plano_km: 5 }).km, 4); // no máximo −1
assert.equal(kmPorRitmo(12, { km: 1, plano_km: 3 }).km, 3); assert.equal(kmPorRitmo(8, { km: 8, plano_km: 6 }).km, 5); // piso de 3 e sobra pela FC
assert.equal(kmPorRitmo(12, null).km, 5);
// 8) treino feito em outro dia é reconhecido pelo nome gravado no relógio
const { stripTypeScriptTypes } = await import('node:module');
if (stripTypeScriptTypes) {
  const src = fs.readFileSync(new URL('../supabase/functions/corrida-api/index.ts', import.meta.url), 'utf8');
  const trecho = src.slice(src.indexOf('const normTitulo'), src.indexOf('async function sincronizar('));
  const somar = "const somarDias=(i,n)=>{const d=new Date(i+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};";
  const pelo = new Function(somar + stripTypeScriptTypes(trecho) + 'return treinoPeloNome;')();
  const leve = 'Aeróbico baixo 35 min';
  const ts = [{ id: 'seg1', data: '2026-12-21', titulo: leve, status: 'realizado' }, { id: 'l', data: '2026-12-26', titulo: 'Longo 11 km', status: 'perdido' },
    { id: 'seg2', data: '2026-12-28', titulo: leve, status: 'enviado' }, { id: 'l2', data: '2027-01-02', titulo: 'Longo 13 km', status: 'enviado' }];
  const id = (name, data, usados = []) => pelo({ name }, data, ts, new Set(usados))?.id ?? null;
  assert.equal(id('Porto Alegre - Longo 11 km', '2026-12-27'), 'l');   // domingo
  assert.equal(id('Porto Alegre - Longo 11 km', '2026-12-28'), 'l');   // segunda, mesmo com outro treino marcado no dia
  assert.equal(id('Porto Alegre - ' + leve, '2026-12-28'), 'seg2');    // o do próprio dia
  assert.equal(id('Porto Alegre - Longo 13 km', '2027-01-01'), 'l2');  // adiantado
  assert.equal(id('Porto Alegre Corrida', '2026-12-27'), null);
  assert.equal(id('Porto Alegre - Longo 11 km', '2027-01-03'), null);  // mais de 6 dias
  assert.equal(id('Porto Alegre - Longo 11 km', '2026-12-27', ['l']), null);
}
console.log('OK: longo');
