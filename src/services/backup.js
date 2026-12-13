// Bazaning to'liq nusxasi: JSON (gzip) fayl, yopiq Telegram kanalga yuboriladi.
// Faqat dastur sxemasidagi jadvallar olinadi. Tiklash: `npm run restore -- fayl.json.gz`
const zlib = require('zlib');
const { query } = require('../db/pool');
const config = require('../config');
const notify = require('../lib/notify');

const channelId = () => process.env.BACKUP_CHANNEL_ID || process.env.STORAGE_CHANNEL_ID || null;
const enabled = () => !!channelId();

async function tableNames(q = query) {
  const { rows } = await q(
    `SELECT table_name AS t FROM information_schema.tables WHERE table_schema=$1 AND table_type='BASE TABLE' ORDER BY 1`, [config.dbSchema]);
  return rows.map(r => r.t);
}

// Jadvallarni tashqi kalit bo'yicha tartiblaydi: avval bog'lanilganlar (tiklashda kerak)
async function orderedTables(q = query) {
  const all = await tableNames(q);
  const { rows } = await q(
    `SELECT c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent
     FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE c.contype='f' AND n.nspname=$1`, [config.dbSchema]);
  const strip = n => n.replace(/^"?[^".]+"?\./, '').replace(/"/g, '');
  const deps = new Map(all.map(t => [t, new Set()]));
  for (const r of rows) { const ch = strip(r.child), pa = strip(r.parent); if (ch !== pa && deps.has(ch)) deps.get(ch).add(pa); }
  const out = [], seen = new Set();
  const visit = t => { if (seen.has(t)) return; seen.add(t); for (const d of deps.get(t) || []) visit(d); out.push(t); };
  all.forEach(visit);
  return out;
}

async function make() {
  const tables = {};
  let total = 0;
  for (const t of await orderedTables()) {
    const { rows } = await query(`SELECT * FROM "${t}"`);
    tables[t] = rows; total += rows.length;
  }
  const json = JSON.stringify({ app: 'kurator', version: 1, schema: config.dbSchema, createdAt: new Date().toISOString(), tables });
  return { buf: zlib.gzipSync(json), tables: Object.keys(tables).length, rows: total };
}

// Nusxani kanalga yuboradi. Natija: { ok, ... } yoki { ok:false, reason }
async function sendToChannel() {
  if (!enabled()) return { ok: false, reason: "Kanal sozlanmagan (BACKUP_CHANNEL_ID)" };
  const { buf, tables, rows } = await make();
  if (buf.length > 49 * 1024 * 1024) return { ok: false, reason: 'Nusxa 50 MB dan katta' };
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const name = `kurator-zaxira-${stamp}.json.gz`;
  const r = await notify.sendDocument(channelId(), buf, name,
    `🗄 Baza zaxirasi\n${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · ${tables} jadval · ${rows} qator · ${(buf.length / 1024) | 0} KB`);
  if (!r || r.blocked) return { ok: false, reason: "Kanalga yuborib bo'lmadi: bot kanalda admin ekanini tekshiring" };
  return { ok: true, tables, rows, bytes: buf.length };
}

// Tiklash (skript uchun): jadvallarni tozalab, nusxadagi qatorlarni qaytaradi
async function restore(buf, { withTransaction }) {
  const data = JSON.parse(zlib.gunzipSync(buf).toString());
  if (data.app !== 'kurator') throw new Error('Bu Kurator zaxira fayli emas');
  await withTransaction(async c => {
    const order = await orderedTables(c.query.bind(c));
    for (const t of [...order].reverse()) await c.query(`TRUNCATE "${t}" RESTART IDENTITY CASCADE`);
    for (const t of order) {
      const rows = data.tables[t];
      if (!rows || !rows.length) continue;
      await c.query(`INSERT INTO "${t}" SELECT * FROM jsonb_populate_recordset(NULL::"${t}", $1::jsonb)`, [JSON.stringify(rows)]);
      const seq = await c.query(
        `SELECT a.attname AS col, pg_get_serial_sequence('"${config.dbSchema}"."${t}"', a.attname) AS seq
         FROM pg_attribute a WHERE a.attrelid=('"${config.dbSchema}"."${t}"')::regclass AND a.attnum>0 AND NOT a.attisdropped`);
      for (const s of seq.rows.filter(x => x.seq))
        await c.query(`SELECT setval($1, COALESCE((SELECT max("${s.col}") FROM "${t}"), 1), (SELECT count(*) > 0 FROM "${t}"))`, [s.seq]);
    }
  });
  return Object.fromEntries(Object.entries(data.tables).map(([t, r]) => [t, r.length]));
}

module.exports = { make, sendToChannel, restore, enabled, orderedTables };
