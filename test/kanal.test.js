// Baza yopiq kanalda: soxta Telegram bilan butun aylanish (yuklash, yozish, nusxa, qayta tiklash)
process.env.STORAGE = 'channel'; process.env.BOT_TOKEN = '1:test'; process.env.STORAGE_CHANNEL_ID = '-100777';
process.env.DEV = '1'; process.env.DB_SCHEMA = 'kurator_t_kanal';
const test = require('node:test');
const assert = require('node:assert');

// Kanal o'rniga xotira: pin qilingan xabar, fayllar, o'chirishlar
function fakeChannel() {
  const msgs = new Map(); let next = 1, pinned = null; const removed = [];
  return {
    msgs, removed, get pinned() { return pinned; },
    api: {
      getPinned: async () => pinned && { fileId: 'f' + pinned, messageId: pinned, seq: msgs.get(pinned).seq, caption: msgs.get(pinned).caption },
      download: async id => msgs.get(Number(id.slice(1))).buf,
      upload: async (buf, name, caption) => { const id = next++; msgs.set(id, { buf, caption, seq: Number(/-(\d+)\./.exec(name)[1]) }); return id; },
      pin: async id => { pinned = id; },
      remove: async id => { removed.push(id); msgs.delete(id); }
    }
  };
}
const quiet = { log() {}, warn() {}, error() {} };

test('Baza kanalda saqlanadi va qayta tiklanadi', async t => {
  const { ChannelStore } = require('../src/db/channelStore');
  const { LitePool } = require('../src/db/litePool');
  const ch = fakeChannel();
  const open = async () => {
    const store = new ChannelStore(ch.api, { debounceMs: 20, minGapMs: 0, log: quiet });
    const pool = new LitePool(store, 'kurator_t_kanal');
    await pool.init();
    return { store, pool };
  };

  // 1) bo'sh kanal: yangi baza, migratsiya, ma'lumot
  let a = await open();
  await a.pool.query(`CREATE SCHEMA IF NOT EXISTS kurator_t_kanal`);
  await a.pool.query(`CREATE TABLE t(id SERIAL PRIMARY KEY, d DATE, b BIGINT, n TEXT UNIQUE)`);
  await a.pool.query(`INSERT INTO t(d,b,n) VALUES ($1,$2,$3)`, ['2026-12-01', 123456789012, 'x']);
  // tranzaksiya: orqaga qaytariladi
  const c = await a.pool.connect();
  await c.query('BEGIN'); await c.query(`INSERT INTO t(n) VALUES ('yoq')`); await c.query('ROLLBACK'); c.release();
  const dup = await a.pool.query(`INSERT INTO t(n) VALUES ('x')`).catch(e => e);
  assert.equal(dup.code, '23505');
  const r = await a.pool.query(`SELECT d, b FROM t`);
  assert.equal(r.rows[0].d, '2026-12-01'); assert.equal(r.rows[0].b, 123456789012);
  assert.equal((await a.pool.query(`UPDATE t SET n='y' WHERE n='x'`)).rowCount, 1);

  await a.store.flush();
  assert.ok(ch.pinned, 'nusxa pin qilindi');
  assert.equal(a.store.seq, 1);

  // 2) o'zgarish yo'q: yangi nusxa yuborilmaydi
  await a.store.flush();
  assert.equal(a.store.seq, 1);

  // 3) debounce: tez-tez yozilsa ham bitta nusxa
  for (let i = 0; i < 5; i++) await a.pool.query(`INSERT INTO t(n) VALUES ($1)`, ['n' + i]);
  for (let i = 0; i < 150 && a.store.seq < 2; i++) await new Promise(r => setTimeout(r, 100)); // nusxa olish bir necha soniya
  assert.equal(a.store.seq, 2);
  await a.pool.end();

  // 4) qayta ishga tushish: ma'lumot kanaldan tiklanadi
  const b = await open();
  const rows = (await b.pool.query(`SELECT n FROM t ORDER BY id`)).rows.map(x => x.n);
  assert.deepEqual(rows, ['y', 'n0', 'n1', 'n2', 'n3', 'n4']);
  assert.equal(b.store.seq, 2);

  // 5) eski nusxalar tozalanadi (oxirgi 3 tasi qoladi)
  for (let i = 0; i < 4; i++) { await b.pool.query(`INSERT INTO t(n) VALUES ($1)`, ['z' + i]); await b.store.flush(); }
  assert.ok(ch.msgs.size <= 3, 'eski nusxalar o\'chirildi: ' + ch.msgs.size);
  assert.ok(ch.removed.length >= 1);

  // 6) eskirgan nusxa yangisining ustidan yozmaydi
  const stale = await open();
  await b.pool.query(`INSERT INTO t(n) VALUES ('yangi')`); await b.store.flush();
  const pinnedBefore = ch.pinned;
  await stale.pool.query(`INSERT INTO t(n) VALUES ('eski')`);
  await stale.store.flush();
  assert.equal(ch.pinned, pinnedBefore);
  assert.equal(stale.store.fenced, true);
  await b.pool.end();
  await stale.pool.end().catch(() => {});
});
