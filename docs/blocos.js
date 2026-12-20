// Blocos automáticos: quando o bloco atual está na última semana, o próximo é criado sozinho
// (mesma semana de treino, VDOT atual, nível do bloco +1, distância da prova-alvo), até a meta ser atingida.
// Não cria quando há data de prova marcada (aí a preparação vai até a data) nem antes do 1º bloco.
// Mesma cópia usada no servidor (supabase/functions/corrida-api/blocos.js).
import { provaDoPerfil } from './prova.js';

const somar = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const segundaDe = (iso) => { const d = new Date(iso + 'T12:00:00Z'); return somar(iso, -((d.getUTCDay() + 6) % 7)); };
const proximaSegunda = (iso) => { const s = segundaDe(iso); return s === iso ? iso : somar(s, 7); };

// meta atingida: uma prova ou teste na distância da meta, no tempo da meta ou melhor
export function metaAtingida(perfil, atividades, treinos) {
  const meta = Number(perfil?.meta_tempo_s);
  if (!meta) return null;
  const dist = provaDoPerfil(perfil).dist;
  const ehProva = (a) => (treinos.find((t) => t.id === a.treino_id)?.tipo || a.fb?.detalhes?.tipo_inferido) === 'prova';
  return atividades.find((a) => ehProva(a) && Number(a.distancia_m) >= dist * 0.99 && Number(a.distancia_m) <= dist * 1.04
    && Number(a.tempo_mov_s) * (dist / Number(a.distancia_m)) <= meta) || null;
}

// situação do próximo bloco:
//  criar · aguardando (cria em `quando`) · prova (data de prova marcada) · meta (meta atingida) · sem_bloco (nenhum bloco ainda)
export function proximoBloco({ perfil, treinos, atividades, hoje }) {
  const doBloco = treinos.filter((t) => t.bloco);
  if (!doBloco.length || !perfil?.semana_tipo || !Object.keys(perfil.semana_tipo).length) return { estado: 'sem_bloco' };
  const fim = doBloco.reduce((m, t) => (t.data > m ? t.data : m), doBloco[0].data);
  const bloco = Math.max(...doBloco.map((t) => Number(t.bloco) || 1)) + 1;
  const inicio = [somar(segundaDe(fim), 7), proximaSegunda(hoje)].sort().pop();
  const base = { bloco, inicio, fim };
  if (perfil.meta_data && perfil.meta_data >= hoje) return { ...base, estado: 'prova' };
  const feito = metaAtingida(perfil, atividades, treinos);
  if (feito) return { ...base, estado: 'meta', atividade: feito };
  const quando = somar(fim, -6); // na última semana do bloco, para dar tempo de mandar a 1ª semana ao relógio
  if (hoje < quando) return { ...base, estado: 'aguardando', quando };
  return { ...base, estado: 'criar' };
}
