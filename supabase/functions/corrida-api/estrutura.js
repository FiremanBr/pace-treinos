// Conversão da estrutura do treino para texto legível e para o formato do Intervals.icu.
// Mesma cópia usada no servidor (supabase/functions/corrida-api/estrutura.js).
import { fmtPace } from './vdot.js';

const km = (m) => {
  const v = m / 1000;
  return (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')) + 'km';
};
const dur = (s) => {
  const m = Math.floor(s / 60), r = s % 60;
  return m && r ? `${m}m${r}s` : m ? `${m}m` : `${r}s`;
};

// Texto no formato do construtor de treinos do Intervals.icu
export function textoIntervals(estrutura, nota) {
  const linhas = [];
  if (nota) linhas.push(nota.replace(/\n/g, ' '), '');
  for (const sec of estrutura) {
    linhas.push(sec.reps > 1 ? `${sec.secao} ${sec.reps}x` : sec.secao);
    for (const p of sec.passos) {
      const qt = p.dist_m ? km(p.dist_m) : dur(p.tempo_s);
      // FC: o Intervals.icu não aceita bpm absoluto; "Z2 HR" usa a zona 2 de FC do atleta
      const alvo = p.zona === 'Z2' ? ' Z2 HR' : p.min && p.max ? ` ${fmtPace(p.max)}-${fmtPace(p.min)}/km Pace` : '';
      linhas.push(`- ${qt}${alvo}`);
    }
    linhas.push('');
  }
  return linhas.join('\n').trim();
}

// Texto curto para a tela
export function resumoPasso(p) {
  const qt = p.dist_m ? (p.dist_m >= 1000 ? km(p.dist_m).replace('km', ' km') : `${p.dist_m} m`) : dur(p.tempo_s).replace('m', ' min ').replace('s', ' s').trim();
  const alvo = p.zona === 'Z2' ? `FC ≤ ${p.fc_max} bpm` : p.min && p.max ? `${fmtPace(p.min)}–${fmtPace(p.max)}/km` : '';
  return { qt, alvo, nota: p.nota || '' };
}

// Passo "principal" (o primeiro com zona de qualidade) — usado no feedback
export function passoPrincipal(estrutura) {
  for (const sec of estrutura) {
    for (const p of sec.passos) {
      if (['R', 'I', 'T'].includes(p.zona)) return { ...p, reps: sec.reps || 1 };
    }
  }
  return null;
}
