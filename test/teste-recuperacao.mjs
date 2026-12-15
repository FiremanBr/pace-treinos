// Check-in de domingo, FC de repouso/sono do relógio e limiar de lactato no motor adaptativo
import assert from 'node:assert/strict';
import { gerarBloco } from '../docs/plano.js';
import { adaptarSemana, sinaisRecuperacao, efeitoCheckin } from '../docs/adaptar.js';
const perfil = { vdot: 41.6, fc_z2_max: 150, fc_teto_longo: 152 };
let id = 0;
const treinos = gerarBloco({ vdot: 41.6, inicioSegunda: '2026-12-21', semanaTipo: { 1: 'leve', 2: 'tiros', 4: 'limiar', 6: 'longo' } }).map((t) => ({ ...t, id: 't' + id++, status: 'planejado' }));
const hoje = '2026-12-20';
const show = (titulo, m) => { console.log('\n' + titulo); m.filter((x) => treinos.find((t) => t.id === x.id).data <= '2026-12-27').forEach((x) => console.log(' ', treinos.find((t) => t.id === x.id).data, x.antes.padEnd(24), '→', x.titulo.padEnd(40), '|', x.ajuste)); };
const semana1 = (m) => Object.fromEntries(m.filter((x) => treinos.find((t) => t.id === x.id).data <= '2026-12-27').map((x) => [treinos.find((t) => t.id === x.id).tipo + '@' + treinos.find((t) => t.id === x.id).data, x]));

// 1) dor 5/10 no joelho: sem tiros/limiar, longo 30% menor
let m = adaptarSemana({ treinos, atividades: [], perfil, carga: null, status: null, hoje, checkin: { data: hoje, cansaco: 5, dor_nivel: 5, dor_local: 'Joelho' } });
show('DOR 5/10 (joelho):', m);
let s = semana1(m);
assert.match(s['tiros@2026-12-22'].titulo, /Rodagem leve 35 min \(no lugar dos tiros\)/);
assert.match(s['limiar@2026-12-24'].titulo, /no lugar do limiar/);
assert.ok(s['longo@2026-12-26'].distancia_m < treinos.find((t) => t.data === '2026-12-26').distancia_m, 'longo menor');
// o check-in não vale além de 8 dias
assert.ok(!m.some((x) => treinos.find((t) => t.id === x.id).data > '2026-12-28' && /check-in/.test(x.ajuste)), 'check-in só na semana seguinte');

// 2) dor 8/10: tudo vira rodagem curta, inclusive o leve de quarta (se houver) e o longo
m = adaptarSemana({ treinos, atividades: [], perfil, carga: null, status: null, hoje, checkin: { data: hoje, cansaco: 4, dor_nivel: 8, dor_local: 'Canela' } });
show('DOR 8/10 (canela):', m);
s = semana1(m);
assert.ok(Object.values(s).every((x) => /Rodagem leve 25 min/.test(x.titulo)), 'tudo rodagem curta');

// 3) desfaz: check-in sem dor depois → leve de terça volta ao normal (simula treino já alterado)
const alterado = [...treinos, { id: 'qua', data: '2026-12-23', tipo: 'leve', semana: 1, bloco: 1, status: 'planejado', titulo: 'Rodagem leve 25 min (só se não doer)', ajuste: 'check-in: dor 8/10', estrutura: [] }];
m = adaptarSemana({ treinos: alterado, atividades: [], perfil, carga: null, status: null, hoje, checkin: { data: hoje, cansaco: 3, dor_nivel: 0 } });
const volta = m.find((x) => alterado.find((t) => t.id === x.id).data === '2026-12-23');
assert.ok(volta && /^Leve \d km$/.test(volta.titulo), 'leve volta ao normal');
console.log('\nDesfaz o ajuste do check-in:', volta.antes, '→', volta.titulo);

// 4) cansaço 8: um passo atrás e longo 15% menor
m = adaptarSemana({ treinos, atividades: [], perfil, carga: null, status: null, hoje, checkin: { data: hoje, cansaco: 8, dor_nivel: 0 } });
show('CANSAÇO 8/10:', m);
s = semana1(m);
assert.match(s['tiros@2026-12-22'].ajuste, /cansaço 8\/10/);

// 5) FC de repouso alta e sono curto (só nos próximos 3 dias)
const bem = [];
for (let i = 30; i >= 0; i--) { const d = new Date('2026-12-20T12:00:00'); d.setDate(d.getDate() - i); bem.push({ data: d.toLocaleDateString('en-CA'), fc_repouso: i <= 1 ? 58 : 50, sono_s: i <= 1 ? 4.5 * 3600 : 7.2 * 3600 }); }
const r = sinaisRecuperacao(bem, '2026-12-21');
console.log('\nSinais do relógio:', r.motivos.join(' · '));
assert.equal(r.freio, 2);
m = adaptarSemana({ treinos, atividades: [], perfil, carga: null, status: null, hoje: '2026-12-21', bemestar: bem });
show('FC REPOUSO +8 E SONO 4h30 (hoje 21/12):', m);
assert.ok(m.some((x) => /FC de repouso/.test(x.ajuste)), 'freio aplicado');
assert.ok(!m.some((x) => treinos.find((t) => t.id === x.id).data > '2026-12-23' && /FC de repouso/.test(x.ajuste)), 'só 3 dias');

// 6) limiar de lactato do Garmin mais lento que o do VDOT
m = adaptarSemana({ treinos, atividades: [], perfil: { ...perfil, limiar_pace_s: 330, limiar_data: '2026-12-15' }, carga: null, status: null, hoje });
show('LIMIAR GARMIN 5:30/km:', m);
const lim = m.find((x) => treinos.find((t) => t.id === x.id).tipo === 'limiar');
assert.ok(lim && /limiar de lactato do Garmin/.test(lim.ajuste));
const p = lim.estrutura.flatMap((sec) => sec.passos).find((q) => q.zona === 'T');
assert.equal(p.min, 325); assert.equal(p.max, 335);
// sem dados novos: nada muda
assert.equal(adaptarSemana({ treinos, atividades: [], perfil, carga: null, status: null, hoje }).filter((x) => /check-in|FC de repouso|limiar de lactato/.test(x.ajuste)).length, 0);
console.log('\nOK: todos os testes de recuperação passaram');
