// Zaxira nusxa: kanalga yuborish va fayldan tiklash. Haqiqiy Postgres kerak.
const URL = process.env.TEST_DATABASE_URL;
if (URL) { process.env.DATABASE_URL = URL; process.env.DEV = '1'; process.env.DB_SCHEMA = 'kurator_t_zaxira'; process.env.BACKUP_CHANNEL_ID = '-100999'; }
const test = require('node:test');
const assert = require('node:assert');

test('Zaxira nusxa', { skip: !URL && "TEST_DATABASE_URL yo'q" }, async t => {
  const config = require('../src/config');
  const { createApp } = require('../src/app');
  const { migrate } = require('../src/db/migrate');
  const { pool, query, withTransaction } = require('../src/db/pool');
  const notify = require('../src/lib/notify');
  const backup = require('../src/services/backup');
  await query(`DROP SCHEMA IF EXISTS ${config.dbSchema} CASCADE`);
  await migrate();
  const server = createApp().listen(0);
  t.after(async () => { server.close(); await pool.end(); });
  const base = `http://localhost:${server.address().port}/api`;
  const call = (method, path, who, body) => fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(who ? { 'X-Dev-User': String(who) } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });

  const docs = [];
  notify.setBot({ api: { sendDocument: async (chat, file, extra) => { docs.push({ chat: String(chat), name: file.filename, extra }); return { message_id: 1 }; } } });

  // ma'lumot: guruh, a'zolar, dars (tashqi kalitlar bilan)
  const g = await (await call('POST', '/admin/groups', null, { title: 'Zaxira guruhi', chatId: '-100123456' })).json();
  await call('POST', `/groups/${g.id}/members`, null, { tgId: '9001', role: 'teacher' });
  await call('POST', `/groups/${g.id}/members`, null, { tgId: '9002' });
  await call('POST', `/groups/${g.id}/lessons`, null, { title: 'D1', startsAt: new Date(Date.now() + 864e5).toISOString() });
  const count = async tbl => (await query(`SELECT count(*)::int n FROM ${tbl}`)).rows[0].n;

  // faqat admin yubora oladi
  assert.equal((await call('POST', '/admin/backup', 77)).status, 403);
  const r = await call('POST', '/admin/backup', null);
  assert.equal(r.status, 200);
  assert.equal(docs.length, 1);
  assert.equal(docs[0].chat, '-100999');
  assert.match(docs[0].name, /^kurator-zaxira-.*\.json\.gz$/);

  const before = { groups: await count('groups'), members: await count('group_members'), lessons: await count('lessons'), users: await count('users') };
  const { buf } = await backup.make();
  // hamma narsani o'chiramiz va fayldan qaytaramiz
  await query(`DELETE FROM groups`); await query(`DELETE FROM users`);
  assert.equal(await count('groups'), 0);
  await backup.restore(buf, { withTransaction });
  assert.deepEqual({ groups: await count('groups'), members: await count('group_members'), lessons: await count('lessons'), users: await count('users') }, before);
  const gr = (await query(`SELECT title, tg_chat_id FROM groups`)).rows[0];
  assert.equal(gr.title, 'Zaxira guruhi'); assert.equal(String(gr.tg_chat_id), '-100123456');
  // ketma-ketlik davom etadi (ID to'qnashmaydi)
  const g2 = await (await call('POST', '/admin/groups', null, { title: 'Yangi' })).json();
  assert.ok(g2.id > g.id);
  // soxta fayl rad etiladi
  await assert.rejects(backup.restore(require('zlib').gzipSync('{"app":"boshqa"}'), { withTransaction }), /Kurator zaxira/);
});
