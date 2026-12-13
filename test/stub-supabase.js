// Stub do supabase-js para testar a interface sem rede
const uid = 'u1';
const H = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const add = (n) => { const d = new Date(H + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const db = window.__DB || {
  corrida_perfil: [{ user_id: uid, nome: 'José Luiz', vdot: 41.6, prova_ref_dist_m: 5000, prova_ref_tempo_s: 1399, meta_tempo_s: 1319, fc_teto_longo: 152,
    semana_tipo: { 1: 'leve', 2: 'tiros', 4: 'limiar', 6: 'longo' }, intervals_athlete_id: window.__CONECTADO ? 'i123456' : null, intervals_nome: 'José Luiz', envio_auto: true, ultima_sync: new Date().toISOString() }],
  corrida_treinos: [], corrida_atividades: [], corrida_carga: [], corrida_status: [], corrida_zonas: [],
};
window.__DB = db;
class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select'; this.payload = null; this.um = false; }
  select() { return this; } order() { return this; } limit() { return this; }
  eq(c, v) { this.f.push((r) => r[c] == v); return this; }
  gte(c, v) { this.f.push((r) => r[c] >= v); return this; }
  in(c, v) { this.f.push((r) => v.includes(r[c])); return this; }
  maybeSingle() { this.um = true; return this; }
  insert(p) { this.op = 'insert'; this.payload = p; return this; }
  update(p) { this.op = 'update'; this.payload = p; return this; }
  upsert(p) { this.op = 'insert'; this.payload = p; return this; }
  delete() { this.op = 'delete'; return this; }
  then(res) {
    const tab = db[this.t] ||= [];
    let out;
    if (this.op === 'insert') { const arr = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((r, i) => ({ id: 'n' + tab.length + '_' + i, status: 'planejado', ...r })); tab.push(...arr); out = arr; }
    else if (this.op === 'update') { out = tab.filter((r) => this.f.every((f) => f(r))); out.forEach((r) => Object.assign(r, this.payload)); }
    else if (this.op === 'delete') { db[this.t] = tab.filter((r) => !this.f.every((f) => f(r))); out = []; }
    else out = tab.filter((r) => this.f.every((f) => f(r)));
    if (this.t === 'corrida_atividades') out = out.map((a) => ({ ...a, corrida_feedbacks: a.fb }));
    return Promise.resolve({ data: this.um ? out[0] ?? null : out, error: null }).then(res);
  }
}
Q.prototype.single = function () { this.um = true; return this; };
export function createClient() {
  const sessao = { user: { id: uid, email: 'joseluizpurific@gmail.com' }, access_token: 't' };
  return {
    auth: {
      getSession: async () => ({ data: { session: sessao } }),
      onAuthStateChange: (cb) => setTimeout(() => cb('SIGNED_IN', window.__LOGOUT ? null : sessao), 0),
      signInWithPassword: async () => ({}), signOut: async () => {},
    },
    from: (t) => new Q(t),
    storage: { from: () => ({ upload: async () => ({ data: {}, error: null }) }) },
  };
}
