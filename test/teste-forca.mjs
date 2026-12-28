// Força: calendário, fases, descarga, provas, sugestão de carga e dor.
import assert from 'node:assert';
import { sessoesForca, sugestao, contagem, faseDe, EXERCICIOS, doseTxt } from '../docs/forca.js';
const cfg = { ativo: true, inicio: '2027-01-03', dias: [0, 4] };
const T = (data, tipo, semana) => ({ data, tipo, semana });
const treinos = [T('2026-12-28', 'leve', 3), T('2026-12-31', 'limiar', 3), T('2027-01-02', 'longo', 3), T('2027-01-04', 'leve', 4), T('2027-01-07', 'limiar', 4), T('2027-01-09', 'prova', 4), T('2027-01-11', 'leve', 1)];
const s = sessoesForca({ cfg, treinos, feitas: [], hoje: '2026-12-28', dias: 20 });
assert.deepEqual(s.map((x) => [x.data, x.estado, x.fase?.id]), [['2027-01-03', 'prevista', 'aprender'], ['2027-01-07', 'pulada', undefined], ['2027-01-10', 'prevista', 'adaptacao'], ['2027-01-14', 'prevista', 'adaptacao'], ['2027-01-17', 'prevista', 'adaptacao']]);
assert.match(s[1].motivo, /faltam 2 dias/); assert.equal(s[2].descarga, true); assert.equal(s[3].descarga, false);
assert.equal(doseTxt(s[0].itens[0]), '2 × 8'); assert.equal(doseTxt(s[3].itens.find((x) => x.id === 'avanco')), '3 × 10 cada lado'); assert.equal(doseTxt(s[0].itens.find((x) => x.id === 'prancha')), '2 × 20 s');
assert.ok(!s[0].itens.some((x) => x.saltos)); assert.deepEqual(sessoesForca({ cfg: { ativo: false }, treinos, hoje: '2027-01-03' }), []); assert.deepEqual(sessoesForca({ cfg: null, hoje: '2027-01-03' }), []);
// fases por sessão feita e recomeço depois de parar
const f = (data, itens = {}, fase = 'base') => ({ data, itens, fase });
const duas = (n, ini = '2027-01-10') => Array.from({ length: n }, (_, i) => { const d = new Date(ini + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + Math.floor(i / 2) * 7 + (i % 2 ? 4 : 0)); return f(d.toISOString().slice(0, 10)); });
assert.equal(faseDe(0).id, 'aprender'); assert.equal(faseDe(1).id, 'adaptacao'); assert.equal(faseDe(9).id, 'base'); assert.equal(faseDe(17).id, 'forca'); assert.equal(faseDe(99).id, 'forca');
assert.equal(contagem(duas(12), '2027-02-20'), 12); assert.equal(contagem(duas(12), '2027-04-20'), 1);
// carga
const ag = EXERCICIOS[0], hal = EXERCICIOS.find((e) => e.id === 'avanco'), kg = (ex, item, o = {}) => sugestao(ex, [f('2027-02-01', { [ex.id]: item })], { data: '2027-02-04', ...o });
assert.equal(kg(ag, { kg: 40, sens: 'sobrou' }).kg, 42.5); assert.equal(kg(ag, { kg: 100, sens: 'sobrou' }).kg, 105); assert.equal(kg(ag, { kg: 40, sens: 'certo' }).kg, 40); assert.equal(kg(ag, { kg: 40, sens: 'pesado' }).kg, 35);
assert.equal(kg(hal, { kg: 8, sens: 'sobrou' }).kg, 9); assert.equal(kg(ag, { kg: 40, sens: 'sobrou' }, { descarga: true }).kg, 40); assert.equal(kg(ag, { kg: 40, sens: 'sobrou' }, { data: '2027-03-10' }).kg, 30);
assert.equal(sugestao(ag, [], {}).kg, null);
const dor = kg(ag, { kg: 40, sens: 'dor' }); assert.ok(dor.suspenso); assert.equal(kg(ag, { kg: 40, sens: 'dor' }, { cfg: { liberados: { agachamento: '2027-02-03' } } }).kg, 20);
// menos de 48 h e sessão atrasada
const h = sessoesForca({ cfg: { ...cfg, inicio: '2027-01-01' }, treinos: [], feitas: [f('2027-02-03')], hoje: '2027-02-04' }); assert.equal(h.find((x) => x.data === '2027-02-04').estado, 'pulada');
assert.equal(sessoesForca({ cfg, treinos: [], feitas: [], hoje: '2027-02-05' })[0].estado, 'atrasada'); assert.ok(!sessoesForca({ cfg, treinos: [], feitas: [f('2027-02-05')], hoje: '2027-02-05' }).some((x) => x.estado === 'atrasada'));
console.log('OK: força');
