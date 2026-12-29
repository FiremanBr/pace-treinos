import assert from 'node:assert/strict';
import { analisarAmplo, kmsDaCorrida, textoNotificacao } from '../docs/analise.js';
const corrida = (id, data, tipo, ps, fcs, x = {}) => ({ id, data, tipo, treino_id: 't' + id, distancia_m: ps.length * 1000, tempo_mov_s: 1, pace_s_km: 370, fc_media: 140, intervalos: ps.map((p, i) => ({ dist_m: 1000, pace_s_km: p, fc_media: fcs[i] })), extras: { temp_media: 25, elev_ganho: 10, ...x }, fb: { nota: 100, resumo: 'Bem.', detalhes: { nota_partes: [{ nome: 'Volume', pts: 50, max: 50 }, { nome: 'FC', pts: 50, max: 50 }] } } });
const an = (a, ant = [], x = {}) => analisarAmplo({ atividade: a, fb: a.fb, treino: { id: 't', tipo: a.tipo, estrutura: [{ passos: [{ zona: 'Z2', min: 356, max: 451, fc_max: 150 }] }] }, perfil: { fc_repouso: 45 }, anteriores: ant, proximos: [], ...x });
const F = [118, 140, 141, 142, 143], b0 = corrida('0', '2027-01-04', 'leve', [380, 375, 375, 375, 375], F);

assert.equal(kmsDaCorrida({ intervalos: [{ dist_m: 1000, pace_s_km: 360 }, { dist_m: 400, pace_s_km: 270 }, { dist_m: 1000, pace_s_km: 360 }] }).length, 1); // volta quebrada não vira km
assert.equal(an(corrida('1', '2027-01-11', 'leve', [370, 360, 360, 360, 360], F), [b0]).manchete, '15 s/km mais rápido, com a mesma FC');
assert.equal(an(corrida('1', '2027-01-11', 'leve', [380, 375, 375, 375, 375], F.map((x) => x - 5)), [b0]).manchete, 'Mesmo ritmo, com 5 bpm a menos');
assert.equal(an(corrida('1', '2027-01-11', 'leve', [380, 375, 375, 375, 375], F), [b0]).manchete, 'Igual ao leve anterior, no ritmo e na FC');
assert.match(an(corrida('1', '2027-01-11', 'leve', [370, 360, 360, 360, 360], F, { temp_media: 21 }), [b0]).texto, /Parte disso é do tempo: estava uns 4 °C mais fresco/);
assert.match(an(corrida('1', '2027-01-11', 'leve', [370, 360, 360, 360, 360], F)).manchete, /primeiro leve/);
// nada chamou atenção: sem "o que ajustar"; sobe e desce: aparece
assert.equal(an(corrida('1', '2027-01-11', 'leve', [370, 360, 360, 360, 360], F), [b0]).ajustar, null);
assert.match(an(corrida('1', '2027-01-11', 'leve', [370, 348, 374, 352, 376], F), [b0]).ajustar, /sobe e desce: 5:48, 6:14, 5:52, 6:16.*Dois km saíram mais rápidos/);
// nota perdida pela FC vem antes da comparação
const ruim = corrida('1', '2027-01-11', 'leve', [370, 360, 360, 360, 360], F, { zonas: [{ zona: 2, pct: 40 }, { zona: 3, pct: 60 }] }); ruim.fb = { nota: 64, detalhes: { nota_partes: [{ nome: 'Volume', pts: 50, max: 50 }, { nome: 'FC', pts: 14, max: 50, motivo: '60% acima da zona 2' }] } };
const r = an(ruim, [b0]); assert.equal(r.manchete, 'A FC passou do combinado'); assert.deepEqual(r.nota.perdas, [{ nome: 'FC', pts: 36, motivo: '60% acima da zona 2' }]); assert.match(r.ajustar, /passar de 150 bpm/);
// longo: distribuição do esforço, só entre longos do mesmo formato
const L = (id, d, i, f) => corrida(id, d, 'longo', [i, 365, 365, 370, 370, f, f, f, f, f], Array(10).fill(142));
assert.equal(an(L('2', '2027-01-16', 361, 430), [L('1', '2027-01-09', 343, 440)]).manchete, 'Começou mais calmo e terminou melhor');
assert.notEqual(an(L('2', '2027-01-16', 361, 430), [{ ...L('1', '2027-01-09', 343, 440), treino_id: null }]).manchete, 'Começou mais calmo e terminou melhor');
// tiros
const T = (id, d, ps, st) => ({ ...corrida(id, d, 'tiros', [390, 390], [120, 130]), fb: { nota: 72, detalhes: { alvo: { min: 269, max: 276 }, reps: ps.map((p, i) => ({ n: i + 1, pace: p, fc: 160, dist_m: 800, status: st[i] })) } } });
const t1 = T('5', '2027-01-12', [271, 278, 289, 289], ['alvo', 'alvo', 'lento', 'lento']), at = an(t1);
assert.equal(at.manchete, 'Começou no alvo e perdeu 18 s/km'); assert.equal(at.grafico.reps.length, 4); assert.match(at.ajustar, /dois primeiros no lado lento/);
assert.equal(an(T('6', '2027-01-19', [272, 273, 273, 272], Array(4).fill('alvo')), [t1]).manchete, 'Todos os 4 no alvo, e 9 s/km mais rápido que da última vez');
// próximo treino: lembra o que deu errado da última vez e já mostra o alvo com o calor
const prox = { id: 'p', data: '2027-01-19', tipo: 'tiros', titulo: '4 × 800 m (I)', status: 'enviado', ajuste: 'último treino do tipo nota 72: repete o último treino (4 × 800 m) antes de avançar', calor: { pct: 3 }, estrutura: [{ reps: 4, passos: [{ zona: 'I', min: 269, max: 276, dist_m: 800 }] }] };
const p = an(corrida('7', '2027-01-18', 'leve', [370, 360, 360, 360, 360], F), [t1, b0], { proximos: [prox] }).proximo;
assert.match(p.texto, /^Repete o treino do dia 12\/01 \(nota 72\) antes de avançar\. Alvo 4:35 a 4:42\/km, já com o calor previsto\. Da última vez você começou a 4:31 e terminou a 4:49/);
// corrida sem FC, sem voltas e sem feedback não quebra
assert.ok(analisarAmplo({ atividade: { id: 'x', data: '2027-01-01', distancia_m: 3000 }, fb: null, treino: null }).manchete);
assert.ok(textoNotificacao(at).corpo.startsWith('Começou no alvo e perdeu 18 s/km. '));
console.log('OK: análise da corrida');
