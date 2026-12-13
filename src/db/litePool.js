// pg.Pool o'rnini bosuvchi: Postgres (PGlite) jarayon ichida ishlaydi, nusxasi ChannelStore orqali kanalda saqlanadi.
// Bitta ulanish bor, shuning uchun tranzaksiya (connect) boshqa so'rovlarni kutdirib turadi.
const READ_ONLY = /^\s*(select|show|set|begin|commit|rollback)\b/i;

class LitePool {
  constructor(store, schema) {
    this.store = store;
    this.schema = schema;
    this.tail = Promise.resolve();
  }

  init() { return (this.ready = this.ready || this._init()); }

  async _init() {
    const { PGlite, types } = require('@electric-sql/pglite');
    const data = await this.store.load();
    this.db = new PGlite({
      // pg bilan bir xil: DATE matn, BIGINT son
      parsers: { [types.DATE]: v => v, [types.INT8]: v => Number(v) },
      ...(data ? { loadDataDir: new Blob([data]) } : {})
    });
    await this.db.waitReady;
    await this.db.exec(`SET search_path TO ${this.schema}`);
    this.store.snapshot = async () => {
      const f = await this.lock(() => this.db.dumpDataDir('gzip'));
      return Buffer.from(await f.arrayBuffer());
    };
  }

  // Navbat: bitta ishni tugatib, keyingisiga o'tadi
  lock(fn) {
    const run = this.tail.then(fn);
    this.tail = run.catch(() => {});
    return run;
  }

  async _run(text, params) {
    if (!READ_ONLY.test(text)) this.store.markDirty();
    let r;
    if (params && params.length) r = await this.db.query(text, params);
    else { const all = await this.db.exec(text); r = all[all.length - 1] || { rows: [] }; }
    const rows = r.rows || [];
    return { rows, rowCount: r.affectedRows > 0 ? r.affectedRows : rows.length };
  }

  async query(text, params) { await this.init(); return this.lock(() => this._run(text, params)); }

  // Tranzaksiya tugaguncha (release) boshqa so'rovlar kutadi
  async connect() {
    await this.init();
    let release;
    const held = new Promise(res => { release = res; });
    await new Promise(ready => { this.lock(() => { ready(); return held; }); });
    return { query: (t, p) => this._run(t, p), release };
  }

  on() {}

  async end() {
    await this.store.flush().catch(() => {});
    await this.db.close();
  }
}

module.exports = { LitePool };
