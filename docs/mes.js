// Relatório do mês: km, notas, ritmo na mesma FC e distância até a meta. Só faz contas; a tela fica em app.js.
import { preverTempo } from './vdot.js';
import { provaDoPerfil } from './prova.js';

const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const TIPO = { leve: 'aeróbico baixo', tiros: 'tiros', limiar: 'limiar', longo: 'longo', prova: 'prova/teste' };
const br = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
const dia = (iso) => new Date(iso + 'T12:00:00Z');
const iso = (d) => d.toISOString().slice(0, 10);
const somar = (i, n) => { const d = dia(i); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const entre = (a, b) => Math.round((dia(b) - dia(a)) / 86400000) + 1; // dias, contando os dois
const media = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

export const mesDe = (data) => data.slice(0, 7);
export const mesAntes = (m) => iso(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 2, 1, 12))).slice(0, 7);
export const fimDoMes = (m) => iso(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0, 12)));
export const nomeMes = (m, ano = false) => NOMES[+m.slice(5) - 1] + (ano ? ` de ${m.slice(0, 4)}` : '');

// meses com corrida que foram carregados por inteiro (mais novo primeiro)
export function mesesComRelatorio(atividades, desde) {
  return [...new Set((atividades || []).map((a) => mesDe(a.data)))].filter((m) => `${m}-01` >= desde).sort().reverse();
}

const tipoDe = (a, treinos) => treinos.find((t) => t.id === a.treino_id)?.tipo || a.fb?.detalhes?.tipo_inferido || 'livre';

// Ritmo na mesma FC: voltas do 2º ao 6º km das corridas leves e longas, só as que ficaram na faixa de 10 bpm
// abaixo do topo da zona 2 do corredor. Fora o 1º km (a FC ainda está subindo) e o fim do longo (cansaço).
function ritmoNaFc(ats, treinos, topo) {
  let d = 0, t = 0; const corridas = new Set(), temps = [];
  for (const a of ats) {
    if (!['leve', 'longo'].includes(tipoDe(a, treinos))) continue;
    let ini = 0, usou = false;
    for (const v of a.intervalos || []) {
      const dist = Number(v.dist_m) || 0, comeco = ini; ini += dist;
      if (dist < 800 || comeco < 900 || comeco > 5500 || !v.pace_s_km || !v.fc_media) continue;
      if (v.fc_media < topo - 10 || v.fc_media > topo) continue;
      d += dist; t += (Number(v.pace_s_km) * dist) / 1000; usou = true;
    }
    if (usou) { corridas.add(a.id); if (a.extras?.temp_media != null) temps.push(Number(a.extras.temp_media)); }
  }
  return { pace: d ? Math.round((t / d) * 1000) : null, km: d / 1000, corridas: corridas.size, temp: temps.length ? Math.round(media(temps)) : null, ok: corridas.size >= 2 && d >= 4000 };
}

function numeros(m, atividades, treinos, perfil, hoje, primeira) {
  const ini = `${m}-01`, ultimo = fimDoMes(m), fim = hoje < ultimo ? hoje : ultimo;
  const ats = atividades.filter((a) => a.data >= ini && a.data <= fim);
  const de = primeira > ini && primeira <= fim ? primeira : ini; // antes da 1ª corrida no Pace não há o que contar
  const dias = Math.max(1, entre(de, fim));
  const dist = ats.reduce((s, a) => s + Number(a.distancia_m || 0), 0) / 1000;
  return { mes: m, ini, fim, de, dias, ats, km: dist, tempo: ats.reduce((s, a) => s + Number(a.tempo_mov_s || 0), 0), corridas: ats.length,
    kmSemana: (dist / dias) * 7, fc: perfil.fc_z2_max ? ritmoNaFc(ats, treinos, perfil.fc_z2_max) : null };
}

export function relatorioMes({ mes, atividades = [], treinos = [], perfil = {}, hoje }) {
  if (!atividades.length) return null;
  const primeira = atividades.reduce((x, a) => (a.data < x ? a.data : x), atividades[0].data);
  const n = numeros(mes, atividades, treinos, perfil, hoje, primeira);
  if (!n.corridas) return null;
  const parcial = n.fim < fimDoMes(mes);
  const ma = mesAntes(mes);
  const p = numeros(ma, atividades, treinos, perfil, hoje, primeira);
  const ant = p.corridas && p.dias >= 14 ? p : null; // menos de 2 semanas de dados não serve de comparação

  // km por semana de calendário (segunda a domingo), cortada nas pontas do mês e no 1º dia de uso
  const semanas = [];
  for (let a = n.de; a <= n.fim;) {
    const dow = (dia(a).getUTCDay() + 6) % 7, dom = somar(a, 6 - dow), b = dom < n.fim ? dom : n.fim;
    semanas.push({ de: a, ate: b, km: n.ats.filter((x) => x.data >= a && x.data <= b).reduce((s, x) => s + Number(x.distancia_m || 0), 0) / 1000 });
    a = somar(b, 1);
  }

  const plano = treinos.filter((t) => t.data >= n.ini && t.data <= n.fim && (t.data < hoje || t.status === 'realizado'));
  const comNota = n.ats.filter((a) => a.fb?.nota != null);
  const porTipo = Object.keys(TIPO).map((k) => { const xs = comNota.filter((a) => tipoDe(a, treinos) === k).map((a) => a.fb.nota); return xs.length ? { tipo: k, nome: TIPO[k], n: xs.length, media: Math.round(media(xs)) } : null; }).filter(Boolean);
  const notas = comNota.length ? { n: comNota.length, media: Math.round(media(comNota.map((a) => a.fb.nota))), cumpridos: comNota.filter((a) => a.fb.nota >= 85).length, porTipo } : null;

  const difKm = ant ? Math.round(((n.kmSemana - ant.kmSemana) / ant.kmSemana) * 100) : null;
  let fc = null;
  if (n.fc?.ok) {
    fc = { ...n.fc, de: perfil.fc_z2_max - 10, ate: perfil.fc_z2_max, ant: ant?.fc?.ok ? ant.fc : null };
    fc.dif = fc.ant ? fc.pace - fc.ant.pace : null; // negativo = mais rápido
  }

  // meta: só no mês corrente, porque o Pace não guarda o VDOT de cada mês passado
  let meta = null;
  if (mesDe(hoje) === mes && perfil.vdot) {
    const cfg = provaDoPerfil(perfil), prev = preverTempo(Number(perfil.vdot), cfg.dist);
    meta = { nome: cfg.nome, previsto: prev, alvo: perfil.meta_tempo_s || null, falta: perfil.meta_tempo_s ? Math.max(0, Math.round(prev - perfil.meta_tempo_s)) : null };
  }

  const resumo = [];
  if (difKm != null) resumo.push(Math.abs(difKm) < 5 ? `Você manteve o volume de ${nomeMes(ma)}: cerca de ${br(n.kmSemana, 0)} km por semana.`
    : `Você correu ${difKm > 0 ? 'mais' : 'menos'} que em ${nomeMes(ma)}: ${br(n.kmSemana, 0)} km por semana, contra ${br(ant.kmSemana, 0)}.`);
  if (fc?.dif != null) {
    const s = Math.abs(fc.dif);
    let t = s < 4 ? `Na mesma FC, o ritmo ficou igual ao de ${nomeMes(ma)}.` : `Na mesma FC, você correu ${s} s/km mais ${fc.dif < 0 ? 'rápido' : 'devagar'} que em ${nomeMes(ma)}${fc.dif < 0 ? ', sinal de base aeróbica melhorando' : ''}.`;
    if (fc.temp != null && fc.ant.temp != null && Math.abs(fc.temp - fc.ant.temp) >= 3) t += ` Os meses tiveram temperaturas diferentes (${fc.temp} °C contra ${fc.ant.temp} °C no relógio), e isso também mexe na FC.`;
    resumo.push(t);
  }
  const fraco = porTipo.filter((x) => x.n >= 2 && x.media < 85).sort((a, b) => a.media - b.media)[0];
  if (fraco) resumo.push(`O ponto a melhorar é o treino de ${fraco.nome}: nota média ${fraco.media}.`);
  else if (notas && porTipo.every((x) => x.media >= 85)) resumo.push('Todos os tipos de treino ficaram com nota média de 85 ou mais.');

  return { mes, titulo: nomeMes(mes, true), parcial, ini: n.ini, fim: n.fim, desde: n.de > n.ini ? n.de : null, corridas: n.corridas, km: n.km, tempo: n.tempo, kmSemana: n.kmSemana,
    maior: Math.max(...n.ats.map((a) => Number(a.distancia_m || 0))) / 1000, ant: ant && { mes: ma, nome: nomeMes(ma), km: ant.km, kmSemana: ant.kmSemana, desde: ant.de > ant.ini ? ant.de : null }, difKm,
    semanas, plano: plano.length ? { total: plano.length, feitos: plano.filter((t) => t.status === 'realizado').length } : null, notas, fc, meta, resumo };
}

// aviso do dia 1º (servidor)
export function avisoDoMes(r) {
  if (!r) return null;
  const pt = [`${br(r.km, 0)} km em ${r.corridas} corridas`];
  if (r.notas) pt.push(`nota média ${r.notas.media}`);
  if (r.fc?.dif != null && Math.abs(r.fc.dif) >= 4) pt.push(`${Math.abs(r.fc.dif)} s/km mais ${r.fc.dif < 0 ? 'rápido' : 'devagar'} na mesma FC`);
  return { titulo: `📊 Seu ${nomeMes(r.mes)} no Pace`, corpo: `${pt.join(' · ')}. Toque para ver o relatório.` };
}
