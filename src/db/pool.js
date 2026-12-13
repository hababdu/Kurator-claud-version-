const { Pool, types } = require('pg');

// DATE ustunlari 'YYYY-MM-DD' matn bo'lib qaytsin (vaqt mintaqasi bilan siljimasligi uchun)
types.setTypeParser(1082, v => v);
// BIGINT (Telegram ID'lar) son bo'lib qaytsin: ular 2^53 dan ancha kichik
types.setTypeParser(20, v => Number(v));
const config = require('../config');

const isLocal = !config.databaseUrl || /localhost|127\.0\.0\.1/.test(config.databaseUrl);

const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: isLocal ? false : { rejectUnauthorized: false },
  max: 10
});
// Har bir ulanishda dastur sxemasiga o'tamiz (sxema yo'q bo'lsa ham SET xato bermaydi; migrate uni yaratadi)
pool.on('connect', client => client.query(`SET search_path TO ${config.dbSchema}`));
pool.on('error', err => console.error('Baza ulanishida kutilmagan xato:', err.message));

// Sxemani har so'rov bilan birga (bitta tranzaksiyada) o'rnatamiz: Neon pooler (pgbouncer) sessiya sozlamasini
// yo'qotib qo'yishi mumkin, shunda «relation "groups" does not exist» xatosi chiqardi.
const SCHEMA_SQL = `SET LOCAL search_path TO ${config.dbSchema}`;
async function query(text, params) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(SCHEMA_SQL);
    const result = await client.query(text, params);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(SCHEMA_SQL);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, withTransaction };
