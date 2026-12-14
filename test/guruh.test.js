// Guruhni qo'shish / tahrirlash / o'chirish va a'zolarni qo'lda boshqarish
const URL = process.env.TEST_DATABASE_URL;
if (URL) { process.env.DATABASE_URL = URL; process.env.DEV = '1'; process.env.DB_SCHEMA = 'kurator_t_guruh'; }
const test = require('node:test');
const assert = require('node:assert');

test('Guruh boshqaruvi', { skip: !URL && "TEST_DATABASE_URL yo'q" }, async t => {
  const config = require('../src/config');
  const { createApp } = require('../src/app');
  const { migrate } = require('../src/db/migrate');
  const { pool, query } = require('../src/db/pool');
  await query(`DROP SCHEMA IF EXISTS ${config.dbSchema} CASCADE`);
  await migrate();
  const server = createApp().listen(0);
  t.after(() => { server.close(); });
  const base = `http://localhost:${server.address().port}/api`;
  const call = (method, path, who, body) => fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(who ? { 'X-Dev-User': String(who) } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });

  // yaratish (admin = X-Dev-User yo'q)
  let r = await call('POST', '/admin/groups', null, { title: '  Ingliz B1 ' });
  assert.equal(r.status, 201);
  const g = await r.json();
  assert.equal(g.title, 'Ingliz B1'); assert.equal(g.status, 'active');
  assert.equal((await call('POST', '/admin/groups', null, { title: ' ' })).status, 400);
  assert.equal((await call('POST', '/admin/groups', null, { title: 'X', chatId: 'abc' })).status, 400);
  // oddiy foydalanuvchi qila olmaydi
  assert.equal((await call('POST', '/admin/groups', 77, { title: 'Y' })).status, 403);

  // ikki guruhga bir xil chat
  assert.equal((await call('POST', '/admin/groups', null, { title: 'A', chatId: '-1001' + '00000' })).status, 201);
  assert.equal((await call('POST', '/admin/groups', null, { title: 'B', chatId: '-100100000' })).status, 409);

  // tahrirlash
  assert.equal((await call('PATCH', `/groups/${g.id}`, null, { title: 'Ingliz B2', chatId: '-100555555' })).status, 200);
  let d = await (await call('GET', `/groups/${g.id}`)).json();
  assert.equal(d.title, 'Ingliz B2'); assert.equal(String(d.chat_id), '-100555555');
  await call('PATCH', `/groups/${g.id}`, null, { chatId: null });
  d = await (await call('GET', `/groups/${g.id}`)).json();
  assert.equal(d.chat_id, null);

  // a'zo qo'shish: ID bilan, keyin username bilan
  r = await call('POST', `/groups/${g.id}/members`, null, { tgId: '9001', role: 'teacher' });
  assert.equal(r.status, 201);
  r = await call('POST', `/groups/${g.id}/members`, null, { tgId: '9002' });
  assert.equal(r.status, 201);
  assert.equal((await call('POST', `/groups/${g.id}/members`, null, { username: '@yoq_odam' })).status, 404);
  assert.equal((await call('POST', `/groups/${g.id}/members`, null, {})).status, 400);
  d = await (await call('GET', `/groups/${g.id}`)).json();
  assert.equal(d.members.length, 2);
  assert.equal(d.members.find(m => m.role === 'teacher').role, 'teacher');

  // a'zoni chiqarish
  const stu = d.members.find(m => m.role === 'student');
  assert.equal((await call('DELETE', `/groups/${g.id}/members/${stu.user_id}`, null)).status, 200);
  assert.equal((await call('DELETE', `/groups/${g.id}/members/${stu.user_id}`, null)).status, 404);
  d = await (await call('GET', `/groups/${g.id}`)).json();
  assert.equal(d.members.length, 1);

  // chatsiz guruhga xabar yuborish yiqilmasligi kerak
  await require('../src/lib/notify').send(null, 'salom');

  // o'chirish (darslar bilan birga)
  await call('POST', `/groups/${g.id}/lessons`, null, { title: 'D1', startsAt: new Date(Date.now() + 864e5).toISOString() });
  assert.equal((await call('DELETE', `/admin/groups/${g.id}`, 77)).status, 403);
  assert.equal((await call('DELETE', `/admin/groups/${g.id}`, null)).status, 200);
  assert.equal((await call('DELETE', `/admin/groups/${g.id}`, null)).status, 404);
  assert.equal((await call('GET', `/groups/${g.id}`)).status, 404);
  assert.equal((await query(`SELECT count(*)::int n FROM lessons WHERE group_id=$1`, [g.id])).rows[0].n, 0);
});

test('Guruhni ko\'chirish va ro\'yxatga olish', { skip: !URL && "TEST_DATABASE_URL yo'q" }, async t => {
  const config = require('../src/config');
  const { migrate } = require('../src/db/migrate');
  const { pool, query } = require('../src/db/pool');
  const groups = require('../src/services/groups');
  const users = require('../src/services/users');
  await migrate();
  // eski chat ma'lumotli faol guruh, yangi chat esa bot tomonidan «kutilmoqda» qilib yozilgan
  const old = (await groups.registerChat(-555, 'Eski')).id;
  await query(`UPDATE groups SET status='active' WHERE id=$1`, [old]);
  await groups.registerChat(-1000555, 'Yangi (dublikat)');
  assert.equal(await groups.migrateChat(-555, -1000555), true);
  const g = await groups.findByChat(-1000555);
  assert.equal(g.id, old); assert.equal(g.status, 'active');
  assert.equal(await groups.findByChat(-555), null);
  // «men shu guruhdaman» tugmasi
  const u = await users.upsertFromTelegram({ id: 4242, first_name: 'Dilnoza' });
  assert.ok(await groups.enrollFromChat(-1000555, u.id));
  assert.equal(await groups.enrollFromChat(-999, u.id), null);
  const m = (await query(`SELECT role, status FROM group_members WHERE group_id=$1 AND user_id=$2`, [old, u.id])).rows[0];
  assert.deepEqual(m, { role: 'student', status: 'active' });
  // ommaviy qo'shish
  const r = await groups.addMembersBulk(old, ['7001', '7002', '@yoq_user'], 'student');
  assert.equal(r.added, 2); assert.equal(r.failed.length, 1);
});

require('node:test').after(async () => { if (URL) await require('../src/db/pool').pool.end(); });

test("Superguruhga ko'chganda a'zolar qo'shiladi, arxiv tiklanadi", { skip: !URL && "TEST_DATABASE_URL yo'q" }, async () => {
  const { query } = require('../src/db/pool');
  const groups = require('../src/services/groups');
  const users = require('../src/services/users');
  const old = (await groups.registerChat(-888, 'Eski')).id;
  await query(`UPDATE groups SET status='archived' WHERE id=$1`, [old]); // bot eski chatdan «chiqdi»
  const dup = (await groups.registerChat(-1000888, 'Yangi')).id;
  const u1 = await users.upsertFromTelegram({ id: 5101, first_name: 'A' });
  const u2 = await users.upsertFromTelegram({ id: 5102, first_name: 'B' });
  await groups.addMember(dup, u1.id); await groups.addMember(dup, u2.id);
  assert.equal(await groups.migrateChat(-888, -1000888), true);
  const g = await groups.findByChat(-1000888);
  assert.equal(g.id, old); assert.equal(g.status, 'active');
  const n = (await query(`SELECT count(*)::int n FROM group_members WHERE group_id=$1`, [old])).rows[0].n;
  assert.equal(n, 2);
  assert.equal((await query(`SELECT count(*)::int n FROM groups WHERE id=$1`, [dup])).rows[0].n, 0);
});
