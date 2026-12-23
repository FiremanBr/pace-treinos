// Regra das notas: 85+ avança · 65–84 repete o último treino feito · <65 versão menor
import assert from 'node:assert/strict';
import { gerarBloco } from '../docs/plano.js';
import { adaptarSemana } from '../docs/adaptar.js';
const perfil = { vdot: 41.6, fc_z2_max: 150, fc_teto_longo: 152, meta_dist_m: 5000 };
let id = 0;
const bloco = gerarBloco({ vdot: 41.6, inicioSegunda: '2026-12-14', semanaTipo: { 1: 'leve', 2: 'tiros', 4: 'limiar', 6: 'longo' } }).map((t) => ({ ...t, id: 't' + id++, status: 'planejado' }));
const em = (d) => bloco.find((t) => t.data === d);
const muda = (d, reps, titulo) => { const t = em(d); t.estrutura = structuredClone(t.estrutura); t.estrutura[1].reps = reps; t.titulo = titulo; };
muda('2026-12-22', 4, '4 × 800 m (I)'); muda('2026-12-17', 2, '2 × 1600 m no limiar');
for (const t of bloco) if (t.data <= '2026-12-22') t.status = 'realizado';
const rodar = (nTiros, { hoje = '2026-12-23', nLim = 77, det = {}, ...x } = {}) => {
  const atividades = [['2026-12-17', nLim, {}], ['2026-12-22', nTiros, det]].map(([data, nota, d]) => ({ data, treino_id: em(data).id, fb: { nota, detalhes: { cumprimento: 100, queda_s_km: 0, ...d } } }));
  const m = adaptarSemana({ treinos: bloco, atividades, perfil, carga: null, status: null, hoje, ...x });
  return (d) => ({ ...em(d), ...(m.find((q) => q.id === em(d).id) || {}) });
};
let v = rodar(72, { det: { queda_s_km: 15 } });
assert.equal(v('2026-12-29').titulo, '4 × 800 m (I)'); assert.match(v('2026-12-29').ajuste, /nota 72: repete o último/);
assert.equal(v('2026-12-29').estrutura[1].passos[1].tempo_s, 180);
assert.equal(v('2027-01-05').titulo, '6 × 200 m soltos (R)');           // descarga não muda
assert.equal(v('2026-12-24').titulo, '2 × 1600 m no limiar');           // o bloco pedia 20 min, mais que o último
assert.equal(v('2026-12-31').titulo, '4 × 1600 m no limiar'); assert.match(v('2026-12-31').ajuste, /previsão do bloco/);
assert.equal(rodar(72, { hoje: '2026-12-22' })('2026-12-29').titulo, '4 × 800 m (I)'); // a nota de hoje já conta
assert.match(rodar(92)('2026-12-29').titulo, /× 1000 m/);
assert.equal(rodar(50)('2026-12-29').titulo, '3 × 800 m (I)');
assert.equal(rodar(72, { checkin: { data: '2026-12-27', cansaco: 5, dor_nivel: 3, dor_local: 'Canela' } })('2026-12-29').titulo, '3 × 800 m (I)');
// aeróbico alto em excesso: o bloco cai para 15 min, que não passa do último (2 × 1600 m) → fica
const alto = { estimada: true, situacao: { baixo: 'ok', alto: 'excesso', anaer: null }, pct: { baixo: 70, alto: 30, anaer: 0 } };
assert.equal(rodar(72, { carga: alto })('2026-12-24').titulo, '15 min contínuos no limiar');
// depois da descarga, segue o bloco
const novo = [...bloco.map((t) => ({ ...t, status: 'realizado' })), { ...em('2026-12-15'), id: 'n1', data: '2027-01-12', bloco: 2, semana: 1, status: 'planejado' }];
const d = adaptarSemana({ treinos: novo, atividades: [{ data: '2027-01-05', treino_id: em('2027-01-05').id, fb: { nota: 70, detalhes: { cumprimento: 100 } } }], perfil, carga: null, status: null, hoje: '2027-01-06' });
assert.match(d.find((q) => q.id === 'n1').titulo, /× 400 m/);
console.log('OK: repetir o último treino');
