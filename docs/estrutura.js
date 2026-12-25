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

// Nome e tipo de cada passo no relógio. "4 tiros" é de onde o visor Pace Alvo tira o total do "TIRO 1/4";
// sem o tipo, o Garmin não sabe o que é tiro e o que é recuperação.
function rotuloPasso(sec, p, i, n) {
  if (sec.reps > 1) return p.zona === 'rec' ? ['Recuperação', 'recovery'] : [`${sec.reps} tiros`, 'interval'];
  if (n > 1 && i === 0 && /^aquec/i.test(sec.secao)) return ['Aquecimento', 'warmup'];
  if (n > 1 && i === n - 1 && /^desaquec/i.test(sec.secao)) return ['Desaquecimento', 'cooldown'];
  return ['', ''];
}

// Texto no formato do construtor de treinos do Intervals.icu
export function textoIntervals(estrutura, nota) {
  const linhas = [];
  if (nota) linhas.push(nota.replace(/\n/g, ' '), '');
  estrutura.forEach((sec, i) => {
    linhas.push(sec.reps > 1 ? `${sec.secao} ${sec.reps}x` : sec.secao);
    for (const p of sec.passos) {
      const qt = p.dist_m ? km(p.dist_m) : dur(p.tempo_s);
      // FC: o Intervals.icu não aceita bpm absoluto; "Z2 HR" usa a zona 2 de FC do atleta
      const alvo = p.zona === 'Z2' ? ' Z2 HR' : p.min && p.max ? ` ${fmtPace(p.max)}-${fmtPace(p.min)}/km Pace` : '';
      const [nome, tipo] = rotuloPasso(sec, p, i, estrutura.length);
      linhas.push(`- ${nome ? nome + ' ' : ''}${qt}${alvo}${tipo ? ` intensity=${tipo}` : ''}`);
    }
    linhas.push('');
  });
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
