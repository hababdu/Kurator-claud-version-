const config = require('../config');

let pool, init = async () => {};

if (config.storage === 'channel') {
  // Baza jarayon ichida; nusxasi yopiq Telegram kanalda (STORAGE=channel)
  if (!config.botToken || !config.storageChannelId) throw new Error('STORAGE=channel uchun BOT_TOKEN va STORAGE_CHANNEL_ID kerak');
  const { ChannelStore, telegramApi } = require('./channelStore');
  const { LitePool } = require('./litePool');
  // STORAGE_FAKE=1: faqat testlar uchun, kanal o'rniga xotira
  const fake = process.env.STORAGE_FAKE === '1' && (() => {
    const m = new Map(); let pin = null, n = 1;
    return {
      getPinned: async () => pin && { fileId: String(pin), messageId: pin, ...m.get(pin) },
      download: async id => m.get(Number(id)).buf,
      upload: async (buf, name, caption) => { const id = n++; m.set(id, { buf, caption, seq: Number(/-(\d+)\./.exec(name)[1]) }); return id; },
      pin: async id => { pin = id; }, remove: async id => { m.delete(id); }
    };
  })();
  const store = new ChannelStore(fake || telegramApi(config.botToken, config.storageChannelId));
  pool = new LitePool(store, config.dbSchema);
  init = () => pool.init();
} else {
  const { Pool, types } = require('pg');

  // DATE ustunlari 'YYYY-MM-DD' matn bo'lib qaytsin (vaqt mintaqasi bilan siljimasligi uchun)
  types.setTypeParser(1082, v => v);
  // BIGINT (Telegram ID'lar) son bo'lib qaytsin: ular 2^53 dan ancha kichik
  types.setTypeParser(20, v => Number(v));

  const isLocal = !config.databaseUrl || /localhost|127\.0\.0\.1/.test(config.databaseUrl);

  pool = new Pool({
    connectionString: config.databaseUrl,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 10
  });
  // Har bir ulanishda dastur sxemasiga o'tamiz (sxema yo'q bo'lsa ham SET xato bermaydi; migrate uni yaratadi)
  pool.on('connect', client => client.query(`SET search_path TO ${config.dbSchema}`));
  pool.on('error', err => console.error('Baza ulanishida kutilmagan xato:', err.message));

  const query = (text, params) => pool.query(text, params);

  async function withTransaction(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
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

}

const query = (text, params) => pool.query(text, params);

async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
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

module.exports = { pool, query, withTransaction, init };
