import { gerarBloco } from '../docs/plano.js';
import { adaptarSemana, situacaoCarga } from '../docs/adaptar.js';
const perfil = { vdot: 41.6, fc_z2_max: 142, fc_teto_longo: 152 };
const carga = { anaerobico: 242, aerobico_alto: 1412, aerobico_baixo: 312, an_min: 131, an_max: 403, aa_min: 401, aa_max: 804, ab_min: 334, ab_max: 737, status_texto: 'Déficit de aeróbica baixa' };
const status = { status: 'Mantendo', vo2max: 47, carga7d: 508, carga7d_class: 'Ideal' };
let id = 0;
const treinos = gerarBloco({ vdot: 41.6, inicioSegunda: '2026-12-14', semanaTipo: { 1: 'leve', 2: 'tiros', 4: 'limiar', 6: 'longo' }, carga }).map((t) => ({ ...t, id: 't' + id++, status: 'planejado' }));
console.log('situação:', situacaoCarga(carga));
const show = (m) => m.forEach((x) => console.log(' ', treinos.find((t) => t.id === x.id).data, x.antes.padEnd(26), '→', x.titulo.padEnd(30), '|', x.ajuste));
console.log('\nCENÁRIO 1 — seus números de hoje (semana de 14/12):'); show(adaptarSemana({ treinos, atividades: [], perfil, carga, status, hoje: '2026-12-13' }));

// cenário 2: semana 2, aeróbico baixo suprido, anaeróbico baixo; terça anterior nota 90
const c2 = { ...carga, anaerobico: 100, aerobico_alto: 700, aerobico_baixo: 450, status_texto: 'Déficit anaeróbico' };
const ativ = [{ data: '2026-12-15', treino_id: treinos.find((t) => t.data === '2026-12-15').id, fb: { nota: 92, detalhes: { cumprimento: 100, queda_s_km: 1 } } },
              { data: '2026-12-17', treino_id: treinos.find((t) => t.data === '2026-12-17').id, fb: { nota: 58, detalhes: { cumprimento: 75 } } }];
console.log('\nCENÁRIO 2 — semana de 21/12, aeróbico baixo ok, anaeróbico em déficit, terça anterior nota 92, quinta anterior nota 58:');
show(adaptarSemana({ treinos, atividades: ativ, perfil, carga: c2, status, hoje: '2026-12-20' }));

console.log('\nCENÁRIO 3 — mesmo do 2, mas status "Improdutivo":');
show(adaptarSemana({ treinos, atividades: ativ, perfil, carga: c2, status: { status: 'Improdutivo' }, hoje: '2026-12-20' }));
