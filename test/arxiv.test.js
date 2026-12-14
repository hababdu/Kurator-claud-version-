// Yuklangan fayllar yopiq kanalga saqlanadi
const URL = process.env.TEST_DATABASE_URL;
if (URL) { process.env.DATABASE_URL = URL; process.env.DEV = '1'; process.env.DB_SCHEMA = 'kurator_t_arxiv'; process.env.FILES_CHANNEL_ID = '-100321'; }
const test = require('node:test');
const assert = require('node:assert');

test('Fayllar kanalga saqlanadi', { skip: !URL && "TEST_DATABASE_URL yo'q" }, async t => {
  const config = require('../src/config');
  const { createApp } = require('../src/app');
  const { migrate } = require('../src/db/migrate');
  const { pool, query } = require('../src/db/pool');
  const notify = require('../src/lib/notify');
  const attach = require('../src/services/attachments');
  const users = require('../src/services/users');
  await query(`DROP SCHEMA IF EXISTS ${config.dbSchema} CASCADE`);
  await migrate();
  const server = createApp().listen(0);
  t.after(async () => { server.close(); await pool.end(); });
  const base = `http://localhost:${server.address().port}/api`;
  const call = (method, path, who, body) => fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(who ? { 'X-Dev-User': String(who) } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });

  const copies = []; let failDirect = false;
  notify.setBot({ api: {
    sendMessage: async () => ({ message_id: 1 }),
    copyMessage: async (to, from, id, extra) => { copies.push({ to: String(to), from, id, extra }); return { message_id: 900 + copies.length }; },
    sendDocument: async () => { if (failDirect) throw new Error('wrong file identifier'); return { message_id: 5 }; }
  } });

  const g = await (await call('POST', '/admin/groups', null, { title: 'Arxiv guruh', chatId: '-100777' })).json();
  await call('POST', `/groups/${g.id}/members`, null, { tgId: '2001', role: 'teacher' });
  await call('POST', `/groups/${g.id}/members`, null, { tgId: '3101' });
  const task = await (await call('POST', `/groups/${g.id}/assignments`, 2001, { title: 'Insho' })).json();
  const teacher = (await query(`SELECT * FROM users WHERE tg_id=2001`)).rows[0];
  const stud = (await query(`SELECT * FROM users WHERE tg_id=3101`)).rows[0];

  // ustoz fayli
  await attach.begin(teacher, `t_${task.id}`);
  await attach.handleMessage(teacher, { chat: { id: 2001 }, message_id: 7, document: { file_id: 'DOC1', file_name: 'a.pdf' }, caption: 'qo\'llanma' });
  assert.equal(copies.length, 1);
  assert.equal(copies[0].to, '-100321'); assert.equal(copies[0].id, 7);
  assert.match(copies[0].extra.caption, /Insho/); assert.match(copies[0].extra.caption, /Arxiv guruh/); assert.match(copies[0].extra.caption, /qo'llanma/);
  const f = (await query(`SELECT files FROM assignments WHERE id=$1`, [task.id])).rows[0].files[0];
  assert.deepEqual(f.archive, { chat: '-100321', message_id: 901 });

  // talaba javobi (fayl + matn)
  await attach.begin(stud, `s_${task.id}`);
  await attach.handleMessage(stud, { chat: { id: 3101 }, message_id: 8, photo: [{ file_id: 'P' }] });
  await attach.handleMessage(stud, { chat: { id: 3101 }, message_id: 9, text: 'javob matni' });
  assert.equal(copies.length, 3);
  assert.match(copies[1].extra.caption, /Talaba javobi/); assert.match(copies[1].extra.caption, new RegExp('#talaba' + stud.id));
  const sub = (await query(`SELECT files FROM assignment_submissions WHERE assignment_id=$1`, [task.id])).rows[0].files[0];
  assert.equal(sub.archive.message_id, 902);

  // kanal sozlanmagan bo'lsa ham ishlaydi
  const saved = process.env.FILES_CHANNEL_ID; delete process.env.FILES_CHANNEL_ID;
  await attach.handleMessage(stud, { chat: { id: 3101 }, message_id: 10, photo: [{ file_id: 'P2' }] });
  assert.equal(copies.length, 3);
  process.env.FILES_CHANNEL_ID = saved;

  // asl fayl yaroqsiz bo'lsa kanal nusxasidan yuboriladi
  failDirect = true;
  const r = await notify.sendFile(-100777, f, 'sarlavha');
  assert.ok(r && r.message_id);
  const last = copies.at(-1);
  assert.equal(last.to, '-100777'); assert.equal(last.from, '-100321'); assert.equal(last.id, 901);
});
