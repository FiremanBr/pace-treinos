// VDOT automático: sobe sozinho quando os treinos mostram evolução; nunca baixa sozinho.
//  • prova ou teste com VDOT maior que o atual → atualiza na hora (no máximo +3 de uma vez, contra erro de GPS);
//  • tiros/limiar: dois treinos de qualidade seguidos indicando VDOT maior → sobe para o menor dos dois,
//    no máximo +1 ponto, e só uma vez a cada 4 semanas (um bloco).
// Só olha corridas depois da última mudança do VDOT (ou dos últimos 42 dias, se nunca mudou).
// Mesma cópia usada no servidor (supabase/functions/corrida-api/vdot-auto.js).

const r1 = (x) => Math.round(x * 10) / 10;
const somar = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const br = (x) => Number(x).toFixed(1).replace('.', ',');
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const dataCurta = (iso) => { const d = new Date(iso + 'T12:00:00Z'); return `${DIAS[d.getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`; };

export function vdotAutomatico({ perfil, atividades, treinos, hoje }) {
  if (perfil?.vdot_auto === false) return null;
  const atual = Number(perfil.vdot);
  if (!atual) return null;
  const desde = perfil.vdot_data || somar(hoje, -42);
  const tipoDe = (a) => treinos.find((t) => t.id === a.treino_id)?.tipo || a.fb?.detalhes?.tipo_inferido;
  const novas = atividades.filter((a) => a.data > desde && a.data <= hoje && a.fb).sort((p, q) => p.data.localeCompare(q.data));

  // 1) prova ou teste
  const provas = novas.filter((a) => tipoDe(a) === 'prova' && Number(a.fb.detalhes?.vdot_estimado) > atual + 0.2);
  if (provas.length) {
    const melhor = provas.reduce((m, a) => (Number(a.fb.detalhes.vdot_estimado) > Number(m.fb.detalhes.vdot_estimado) ? a : m));
    const v = r1(Math.min(Number(melhor.fb.detalhes.vdot_estimado), atual + 3));
    const km = (Number(melhor.distancia_m) / 1000).toFixed(1).replace('.', ',').replace(',0', '');
    return { vdot: v, fonte: 'prova', data: melhor.data, atividade: melhor,
      motivo: `prova/teste de ${km} km em ${dataCurta(melhor.data)} indicou VDOT ${br(melhor.fb.detalhes.vdot_estimado)}` };
  }

  // 2) dois treinos de qualidade seguidos acima do VDOT atual (no máximo +1, uma vez por bloco)
  if (perfil.vdot_fonte === 'treinos' && perfil.vdot_data && perfil.vdot_data > somar(hoje, -28)) return null;
  const qual = novas.filter((a) => ['tiros', 'limiar'].includes(tipoDe(a)) && a.fb.nota != null);
  const [pen, ult] = qual.slice(-2);
  const s1 = Number(pen?.fb.detalhes?.vdot_sugerido), s2 = Number(ult?.fb.detalhes?.vdot_sugerido);
  if (pen && ult && s1 > atual && s2 > atual) {
    const v = r1(Math.min(s1, s2, atual + 1));
    if (v > atual) {
      return { vdot: v, fonte: 'treinos', data: ult.data, atividade: ult,
        motivo: `dois treinos de qualidade seguidos (${dataCurta(pen.data)} e ${dataCurta(ult.data)}) acima do ritmo-alvo, indicando VDOT ${br(Math.min(s1, s2))}` };
    }
  }
  return null;
}
