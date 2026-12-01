// Simulador da fila de pedidos do painel (index.html) — Spotify e Supabase FALSOS.
// Carrega o JavaScript real do index.html num ambiente isolado (vm do Node) em que
// fetch, Supabase, DOM e relógio são substituídos. Nada aqui acessa a internet nem
// mexe em produção. Os cenários ficam em cenarios.js.
const fs = require('fs');
const vm = require('vm');

const T = (id, name, artist, durS) => ({ id, name, artists: [{ name: artist }], duration_ms: durS * 1000, album: { images: [] }, uri: 'spotify:track:' + id });
const PLAYLIST = Array.from({ length: 30 }, (_, i) => T('p' + (i + 1), 'Playlist ' + String(i + 1).padStart(2, '0'), 'Banda P', 180));
const V = {
  A: T('va', 'Votada A', 'Artista A', 150),
  B: T('vb', 'Votada B', 'Artista B', 150),
  X: T('vx', 'Votada X', 'Artista X', 150),
  Y: T('vy', 'Votada Y', 'Artista Y', 150),
};
const CATALOGO = Object.fromEntries([...PLAYLIST, ...Object.values(V)].map(t => [t.id, t]));

const flush = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); };

// ── Supabase falso (só o que o painel usa) ───────────────────────────────────
class Q {
  constructor(db, table) { this.db = db; this.table = table; this.op = 'select'; this.f = []; this.ord = null; this.lim = null; this.one = false; this.payload = null; }
  select() { return this; }
  update(o) { this.op = 'update'; this.payload = o; return this; }
  upsert(rows) { this.op = 'upsert'; this.payload = rows; return this; }
  insert(rows) { this.op = 'insert'; this.payload = rows; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c, v) { this.f.push(r => r[c] === v); return this; }
  neq(c, v) { this.f.push(r => r[c] !== v); return this; }
  gt(c, v) { this.f.push(r => r[c] != null && r[c] > v); return this; }
  gte(c, v) { this.f.push(r => r[c] != null && r[c] >= v); return this; }
  lt(c, v) { this.f.push(r => r[c] != null && r[c] < v); return this; }
  is(c, v) { this.f.push(r => (r[c] ?? null) === v); return this; }
  in(c, arr) { this.f.push(r => arr.includes(r[c])); return this; }
  ilike(c, v) { this.f.push(r => String(r[c] ?? '').toLowerCase() === String(v).toLowerCase()); return this; }
  order(c, o = {}) { this.ord = { c, asc: o.ascending !== false }; return this; }
  limit(n) { this.lim = n; return this; }
  maybeSingle() { this.one = true; return this; }
  single() { this.one = true; return this; }
  then(res, rej) { return Promise.resolve().then(() => this.exec()).then(res, rej); }
  exec() {
    const rows = this.db[this.table] || (this.db[this.table] = []);
    if (this.op === 'upsert' || this.op === 'insert') {
      for (const row of [].concat(this.payload)) {
        const k = row.chave !== undefined ? 'chave' : 'id';
        const i = this.op === 'upsert' ? rows.findIndex(r => r[k] === row[k]) : -1;
        if (i >= 0) rows[i] = { ...rows[i], ...row }; else rows.push({ ...row });
      }
      return { data: null, error: null };
    }
    let m = rows.filter(r => this.f.every(fn => fn(r)));
    if (this.op === 'update') { m.forEach(r => Object.assign(r, this.payload)); return { data: m, error: null }; }
    if (this.op === 'delete') { this.db[this.table] = rows.filter(r => !m.includes(r)); return { data: m, error: null }; }
    if (this.ord) m = [...m].sort((a, b) => (a[this.ord.c] > b[this.ord.c] ? 1 : a[this.ord.c] < b[this.ord.c] ? -1 : 0) * (this.ord.asc ? 1 : -1));
    if (this.lim) m = m.slice(0, this.lim);
    m = m.map(r => ({ ...r }));
    return { data: this.one ? (m[0] || null) : m, error: null };
  }
}

// ── Spotify falso ────────────────────────────────────────────────────────────
// lockMs: quanto antes do fim a Spotify já "escolhe" a próxima faixa (pré-carregamento/
// crossfade). Músicas enfileiradas depois disso entram DEPOIS da próxima.
class FakeSpotify {
  constructor(clock, lockMs) { this.clock = clock; this.lockMs = lockMs; this.context = [...PLAYLIST]; this.ctxIdx = 0; this.userQueue = []; this.current = null; this.progress = 0; this.playing = true; this.locked = null; this.log = []; this.envios = []; this.falha = () => false; this.begin(this.fromSources(), null); }
  fromSources() { return this.userQueue.length ? this.userQueue.shift() : this.context[this.ctxIdx++ % this.context.length]; }
  begin(track, como) {
    if (this.current) { const l = this.log[this.log.length - 1]; l.tocouS = Math.round(this.progress / 1000); l.fim = como; }
    this.current = track; this.progress = 0; this.locked = null;
    this.log.push({ nome: track.name, id: track.id, fim: null, tocouS: null });
  }
  advance(dt) {
    if (!this.playing || !this.current) return;
    this.progress += dt;
    const d = this.current.duration_ms;
    if (!this.locked && this.progress >= d - this.lockMs) this.locked = this.fromSources();
    if (this.progress >= d) this.begin(this.locked || this.fromSources(), 'fim');
  }
  skip() { this.begin(this.locked || this.fromSources(), 'pulada'); }
  prev() {
    const ant = this.log[this.log.length - 2]; if (!ant) { this.progress = 0; return; }
    if (this.locked) { this.userQueue.unshift(this.locked); this.locked = null; }
    this.context.splice(this.ctxIdx, 0, this.current);
    this.begin(CATALOGO[ant.id], 'voltou(⏮)');
  }
  queueView() {
    const up = []; if (this.locked) up.push(this.locked); up.push(...this.userQueue);
    for (let i = 0; up.length < 20; i++) up.push(this.context[(this.ctxIdx + i) % this.context.length]);
    return { currently_playing: this.current, queue: up.slice(0, 20) };
  }
  restanteS() { return this.current ? Math.round((this.current.duration_ms - this.progress) / 100) / 10 : null; }
}

function criarAmbiente(htmlPath, lockMs) {
  const clock = { now: Date.UTC(2026, 11, 1, 18, 0, 0) };
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(clock.now); else super(...a); }
    static now() { return clock.now; }
  }
  const sp = new FakeSpotify(clock, lockMs);
  const db = { pedidos: [], config: [], reacoes: [], banidos: [] };
  const toasts = []; let timerId = 0; const timers = [];
  const resp = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body, text: async () => JSON.stringify(body ?? '') });
  async function fakeFetch(url, opts = {}) {
    const method = (opts.method || 'GET').toUpperCase();
    const base = 'https://api.spotify.com/v1';
    if (!String(url).startsWith(base)) return resp(404, '');
    const path = url.slice(base.length);
    if (sp.falha(path, method)) return resp(500, {});
    if (path === '/me/player' && method === 'GET') return resp(200, { item: sp.current, progress_ms: Math.round(sp.progress), is_playing: sp.playing });
    if (path === '/me/player/queue' && method === 'GET') return resp(200, sp.queueView());
    if (path.startsWith('/me/player/queue?uri=') && method === 'POST') {
      const id = decodeURIComponent(path.split('uri=')[1]).split(':').pop();
      sp.envios.push({ musica: CATALOGO[id].name, duranteFaixa: sp.current.name, restanteS: sp.restanteS(), travada: !!sp.locked });
      sp.userQueue.push(CATALOGO[id]); return resp(204);
    }
    if (path === '/me/player/next') { sp.skip(); return resp(204); }
    if (path === '/me/player/previous') { sp.prev(); return resp(204); }
    if (path === '/me/player/pause') { sp.playing = false; return resp(204); }
    if (path === '/me/player/play') { sp.playing = true; return resp(204); }
    if (path === '/me') return resp(200, { display_name: 'Teste' });
    return resp(404, '');
  }
  const fakeEl = () => ({
    style: {}, dataset: {}, textContent: '', innerHTML: '', value: '', children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    appendChild() {}, removeChild() {}, addEventListener() {}, insertAdjacentElement() {}, insertAdjacentHTML() {},
    setAttribute() {}, getAttribute() { return null; }, querySelector() { return fakeEl(); }, querySelectorAll() { return []; },
    click() {}, focus() {}, remove() {}, parentElement: { insertAdjacentElement() {}, appendChild() {} },
  });
  const els = {};
  const document = { getElementById: id => els[id] || (els[id] = fakeEl()), querySelector: () => fakeEl(), querySelectorAll: () => [], createElement: () => fakeEl(), addEventListener() {}, body: fakeEl(), title: '', hidden: false };
  const store = {};
  const localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  const ctx = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    Date: FakeDate, URLSearchParams, AbortController, Blob: class {}, URL: { createObjectURL() { return ''; } },
    setTimeout: (fn, ms = 0) => { const id = ++timerId; timers.push({ id, at: clock.now + ms, fn }); return id; },
    clearTimeout: id => { const t = timers.find(x => x.id === id); if (t) t.cancel = true; },
    setInterval: () => 0, clearInterval: () => {},
    fetch: fakeFetch, localStorage, document, navigator: {},
    location: { pathname: '/painel-radio/', search: '', href: 'https://exemplo/painel-radio/', origin: 'https://exemplo', reload() {} },
    alert() {}, confirm() { return true; }, prompt() { return null; },
    indexedDB: { open() { return {}; } }, Audio: class { play() { return Promise.resolve(); } pause() {} }, AudioContext: class {},
    btoa: s => Buffer.from(String(s)).toString('base64'), atob: s => Buffer.from(String(s), 'base64').toString(),
    supabase: { createClient: () => ({ from: t => new Q(db, t), channel: () => ({ on() { return this; }, subscribe() {} }), auth: {} }) },
    Worker: class {},
  };
  ctx.window = ctx; ctx.self = ctx;
  ctx.addEventListener = () => {}; ctx.removeEventListener = () => {};
  ctx.matchMedia = () => ({ matches: false, addEventListener() {} });
  vm.createContext(ctx);
  const html = fs.readFileSync(htmlPath, 'utf8');
  for (const [, code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(code, ctx);
  ctx.showToast = (m) => toasts.push(m);
  vm.runInContext("accessToken = 'token-falso';", ctx);
  const run = code => vm.runInContext(code, ctx);
  async function runTimers() {
    for (const t of timers.filter(t => !t.done && !t.cancel && t.at <= clock.now)) { t.done = true; try { await t.fn(); } catch (e) {} }
  }
  let nPedido = 0;
  const votar = (track, aluno) => db.pedidos.push({
    id: ++nPedido, aluno_google_id: aluno, spotify_track_id: track.id, musica_nome: track.name,
    artista_nome: track.artists.map(a => a.name).join(', '), status: 'pendente',
    criado_em: new FakeDate().toISOString(), enviado_em: null, tocado_em: null,
  });
  return { clock, sp, db, toasts, run, runTimers, votar };
}

async function simular(htmlPath, tickMs, cen) {
  const env = criarAmbiente(htmlPath, cen.lockMs ?? 3000);
  await env.run('fetchCurrentTrack()'); await flush();
  const passo = 250;
  for (let t = passo; t <= cen.duracaoMs; t += passo) {
    env.clock.now += passo; env.sp.advance(passo);
    await env.runTimers(); await flush();
    for (const e of cen.eventos) if (!e.feito && e.quando(env.sp)) { e.feito = true; e.acao(env); await flush(); }
    if (t % 3000 === 0) { await env.run('fetchCurrentTrack()'); await flush(); }
    if (t % tickMs === 0) { await env.run('enviarPedidosParaFila()'); await flush(); }
  }
  for (const e of cen.eventos) e.feito = false; // permite reusar o cenário
  return env;
}

// Auxiliares para escrever os cenários
const tocando = (id, progS) => sp => sp.current.id === id && sp.progress >= progS * 1000;
const faltando = (id, s) => sp => sp.current.id === id && sp.current.duration_ms - sp.progress <= s * 1000;
const voto = (quando, track, aluno) => ({ quando, acao: env => env.votar(track, aluno) });

module.exports = { simular, V, PLAYLIST, tocando, faltando, voto };
