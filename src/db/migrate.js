const fs = require('fs');
const path = require('path');
const { pool, query } = require('./pool');
const config = require('../config');

const DIR = path.join(__dirname, 'migrations');

// migrations/*.sql ni nomi bo'yicha bajaradi; bajarilganlari schema_migrations'da belgilanadi.
// Yangi o'zgarish: 002_nom.sql qo'shing. Eski fayllarni o'zgartirmang.
async function migrate() {
  await pool.query(`CREATE SCHEMA IF NOT EXISTS ${config.dbSchema}`);
  await query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const done = new Set((await query('SELECT name FROM schema_migrations')).rows.map(r => r.name));

  for (const file of fs.readdirSync(DIR).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SET LOCAL search_path TO ${config.dbSchema}`);
      await client.query(fs.readFileSync(path.join(DIR, file), 'utf8'));
      await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log('Migratsiya bajarildi:', file);
    } catch (e) {
      await client.query('ROLLBACK');
      throw new Error(`${file}: ${e.message}`);
    } finally {
      client.release();
    }
  }
}

module.exports = { migrate };
