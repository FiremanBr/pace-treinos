// Print novo do Foco de carga: o "Por quê" acompanha o número mesmo quando a sessão não muda (28/12: 496 → 543).
import assert from 'node:assert';
import { adaptarSemana } from '../docs/adaptar.js';
const perfil = { vdot: 41.6, fc_teto_longo: 150, fc_z2_max: 150, limiar_auto: false }, hoje = '2026-12-28';
const c = (ab, mn, mx) => ({ data: '2026-12-27', anaerobico: 206, aerobico_alto: 1398, aerobico_baixo: ab, ab_min: mn, ab_max: mx, aa_min: 0, aa_max: 549 });
let t = { id: 's', data: hoje, tipo: 'leve', titulo: 'x', status: 'enviado', bloco: 1, semana: 3, estrutura: [] };
const roda = (carga) => adaptarSemana({ treinos: [t], atividades: [], perfil, carga, status: null, hoje });
const [m1] = roda(c(496, 334, 738)); assert.ok(!m1.soTexto && /aeróbico baixo 496/.test(m1.porque)); t = { ...t, ...m1 }; assert.deepEqual(roda(c(496, 334, 738)), []);
const [m2] = roda(c(543, 433, 956)); assert.equal(m2.soTexto, true); assert.equal(m2.titulo, 'Aeróbico baixo 35 min'); assert.match(m2.porque, /543, dentro da faixa ideal \(433–956\)/);
t = { ...t, ...m2 }; assert.deepEqual(roda(c(543, 433, 956)), []); // não fica regravando
const [m3] = roda(c(300, 433, 956)); assert.ok(!m3.soTexto && m3.titulo === 'Aeróbico baixo 45 min'); // quando a situação muda, a sessão muda
console.log('OK: texto do treino acompanha o Foco de carga');
