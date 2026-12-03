// Haqiqiy Postgres kerak: TEST_DATABASE_URL bo'lmasa o'tkazib yuboriladi.
// Misol: TEST_DATABASE_URL=postgresql://postgres:pw@localhost:5432/kurator_test npm test
const URL = process.env.TEST_DATABASE_URL;
if (URL) { process.env.DATABASE_URL = URL; process.env.DEV = '1'; process.env.DB_SCHEMA = 'kurator_t_api'; }

const test = require('node:test');
const assert = require('node:assert');

test('API: rollar, guruhlar, darslar', { skip: !URL && 'TEST_DATABASE_URL yo\'q' }, async t => {
  const { createApp } = require('../src/app');
  const { migrate } = require('../src/db/migrate');
  const { pool, query } = require('../src/db/pool');
  const groups = require('../src/services/groups');
  const users = require('../src/services/users');

  await query(`DROP SCHEMA IF EXISTS ${require('../src/config').dbSchema} CASCADE`);
  await migrate();
  const server = createApp().listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = (method, path, who, body) => fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who ? { 'X-Dev-User': String(who) } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  t.after(async () => { server.close(); await pool.end(); });

  // Bot guruhni ulaydi, a'zolar kiradi
  const reg = await groups.registerChat(-100, 'A1');
  assert.strictEqual(reg.created, true);
  const gid = reg.id;
  const teacher = await users.upsertFromTelegram({ id: 20, first_name: 'Ustoz' });
  const student = await users.upsertFromTelegram({ id: 30, first_name: 'Talaba' });
  assert.strictEqual(await groups.addMember(gid, teacher.id), true);
  assert.strictEqual(await groups.addMember(gid, student.id), true);
  assert.strictEqual(await groups.addMember(gid, student.id), false); // takror kirish voqea emas

  // Faollashtirilgunga qadar talaba ko'rmaydi
  assert.strictEqual((await call('GET', `/groups/${gid}`, 30)).status, 404);

  // Admin (ADMIN uchun dev foydalanuvchi id=1 header'siz) faollashtiradi va ustoz tayinlaydi
  assert.strictEqual((await call('PATCH', `/groups/${gid}`, null, { status: 'active' })).status, 200);
  assert.strictEqual((await call('PUT', `/groups/${gid}/members/${teacher.id}/role`, 30, { role: 'teacher' })).status, 403);
  assert.strictEqual((await call('PUT', `/groups/${gid}/members/${teacher.id}/role`, null, { role: 'teacher' })).status, 200);


  // Admin guruhlar katalogi: faqat admin kiradi va holat filtri ishlaydi
  const adminGroups = await call('GET', '/admin/groups?status=active', null);
  assert.strictEqual(adminGroups.status, 200);
  const adminGroupRows = await adminGroups.json();
  assert.ok(adminGroupRows.some(g => g.id === gid && g.students === 1 && g.teachers === 1));
  assert.strictEqual((await call('GET', '/admin/groups?status=active', 20)).status, 403);
  assert.strictEqual((await call('GET', '/admin/groups?status=invalid', null)).status, 200);

  // Dars: talaba qo'sha olmaydi, ustoz qo'shadi
  const lesson = { title: '1-dars', startsAt: '2030-01-10T10:00:00Z' };
  assert.strictEqual((await call('POST', `/groups/${gid}/lessons`, 30, lesson)).status, 403);
  const created = await call('POST', `/groups/${gid}/lessons`, 20, lesson);
  assert.strictEqual(created.status, 201);
  const { id: lid } = await created.json();
  assert.strictEqual((await call('POST', `/groups/${gid}/lessons`, 20, { title: 'x', startsAt: 'abc' })).status, 400);

  // Talaba ko'radi, o'zgartira olmaydi; begona ko'rmaydi
  assert.strictEqual((await (await call('GET', `/groups/${gid}/lessons`, 30)).json()).length, 1);
  assert.strictEqual((await call('PATCH', `/lessons/${lid}`, 30, { status: 'done' })).status, 403);
  assert.strictEqual((await call('GET', `/groups/${gid}`, 99)).status, 404);
  assert.strictEqual((await call('PATCH', `/lessons/${lid}`, 20, { status: 'done' })).status, 200);
  assert.strictEqual((await call('DELETE', `/lessons/${lid}`, 20)).status, 200);


  // Teacher dashboard, vazifa yaratish, topshirish va baholash
  const overview = await (await call('GET', '/teacher/overview', 20)).json();
  assert.strictEqual(overview.groups_count, 1);
  assert.strictEqual(overview.students_count, 1);
  assert.strictEqual((await call('GET', '/teacher/overview', 30)).status, 403);

  const taskRes = await call('POST', `/groups/${gid}/assignments`, 20, {
    title: 'Uyga vazifa', description: 'Mashqlarni bajaring'
  });
  assert.strictEqual(taskRes.status, 201);
  const task = await taskRes.json();
  assert.strictEqual((await call('POST', `/assignments/${task.id}/submissions`, 20, { answer: 'ustoz javobi' })).status, 403);
  assert.strictEqual((await call('POST', `/assignments/${task.id}/submissions`, 30, { answer: 'Talaba javobi' })).status, 200);
  assert.strictEqual((await call('GET', `/assignments/${task.id}/my-submission`, 30)).status, 200);
  const submissions = await (await call('GET', `/assignments/${task.id}/submissions`, 20)).json();
  assert.strictEqual(submissions.length, 1);
  assert.strictEqual((await call('PUT', `/assignments/${task.id}/submissions/${student.id}/grade`, 20, { grade: 95, feedback: 'Yaxshi' })).status, 200);
  assert.strictEqual((await call('PUT', `/assignments/${task.id}/submissions/${student.id}/grade`, 30, { grade: 100 })).status, 403);
  assert.strictEqual((await call('GET', `/groups/${gid}/assignments`, 99)).status, 404);

  // Chiqib ketgan a'zo guruhni ko'rmaydi
  await groups.removeMember(gid, student.id);
  assert.strictEqual((await call('GET', `/groups/${gid}`, 30)).status, 404);
});
