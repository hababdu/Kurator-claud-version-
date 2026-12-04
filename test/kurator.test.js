// Haqiqiy Postgres kerak: TEST_DATABASE_URL bo'lmasa o'tkazib yuboriladi.
const URL = process.env.TEST_DATABASE_URL;
if (URL) { process.env.DATABASE_URL = URL; process.env.DEV = '1'; process.env.DB_SCHEMA = 'kurator_t_main'; }

const test = require('node:test');
const assert = require('node:assert');

test('Kurator: to\'lov, davomat, chellenj, statistika, eslatmalar', { skip: !URL && "TEST_DATABASE_URL yo'q" }, async t => {
  const config = require('../src/config');
  const { createApp } = require('../src/app');
  const { migrate } = require('../src/db/migrate');
  const { pool, query } = require('../src/db/pool');
  const users = require('../src/services/users');
  const groups = require('../src/services/groups');
  const payments = require('../src/services/payments');
  const attendance = require('../src/services/attendance');
  const challenges = require('../src/services/challenges');
  const activity = require('../src/services/activity');
  const stats = require('../src/services/stats');
  const settings = require('../src/services/settings');
  const jobs = require('../src/jobs');
  const notify = require('../src/lib/notify');
  const dates = require('../src/lib/dates');

  await query(`DROP SCHEMA IF EXISTS ${config.dbSchema} CASCADE`);
  await migrate();
  const server = createApp().listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = (method, path, body) => fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined
  });

  // Botni soxta yuboruvchi bilan almashtiramiz
  const sent = [];
  notify.setBot({ api: { sendMessage: async (chatId, text, extra) => { sent.push({ chatId, text, extra }); return { message_id: 700 + sent.length }; } } });
  t.after(async () => { server.close(); await pool.end(); });

  // Boshlang'ich ma'lumot
  const admin = await users.upsertFromTelegram({ id: 1, first_name: 'Admin' });
  await query(`UPDATE users SET is_admin = true WHERE id=$1`, [admin.id]);
  const teacher = await users.upsertFromTelegram({ id: 20, first_name: 'Ustoz' });
  const [s1, s2, s3] = [await users.upsertFromTelegram({ id: 31, first_name: 'Ali' }),
    await users.upsertFromTelegram({ id: 32, first_name: 'Vali' }), await users.upsertFromTelegram({ id: 33, first_name: 'Sardor' })];
  const gid = (await groups.registerChat(-500, 'A1')).id;
  await query(`UPDATE groups SET status='active' WHERE id=$1`, [gid]);
  for (const u of [teacher, s1, s2, s3]) await groups.addMember(gid, u.id);
  await groups.setMemberRole(gid, teacher.id, 'teacher');
  await query(`UPDATE group_members SET joined_at = now() - interval '60 days' WHERE group_id=$1`, [gid]);

  /* ---- To'lovlar ---- */
  let r = await call('PUT', `/admin/groups/${gid}/students/${s1.id}/plan`, { kind: 'monthly', amount: 500000, payDay: 5 });
  assert.strictEqual(r.status, 200);
  let charges = await (await call('GET', `/admin/charges?status=upcoming&groupId=${gid}`)).json();
  assert.strictEqual(charges.length, 1);
  assert.strictEqual(charges[0].amount, 500000);

  // To'langanda keyingi oy qarzi paydo bo'ladi, ikki marta bosilsa takrorlanmaydi
  await call('PATCH', `/admin/charges/${charges[0].id}`, { paid: true });
  await call('PATCH', `/admin/charges/${charges[0].id}`, { paid: true });
  const all = (await query(`SELECT due_date, paid_at FROM charges WHERE user_id=$1 ORDER BY due_date`, [s1.id])).rows;
  assert.strictEqual(all.length, 2);
  assert.strictEqual(all[1].due_date, dates.addMonths(all[0].due_date, 1));
  assert.ok(all[0].paid_at && !all[1].paid_at);

  // Bo'lib to'lash va xato sana
  assert.strictEqual((await call('PUT', `/admin/groups/${gid}/students/${s2.id}/plan`, { kind: 'installments', items: [{ date: 'xx', amount: 1 }] })).status, 400);
  r = await call('PUT', `/admin/groups/${gid}/students/${s2.id}/plan`, {
    kind: 'installments', items: [{ date: dates.addDays(dates.today(), 10), amount: 300000 }, { date: dates.addDays(dates.today(), 40), amount: 200000 }, { date: dates.addDays(dates.today(), 70), amount: 100000 }]
  });
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await query(`SELECT amount FROM payment_plans WHERE user_id=$1`, [s2.id])).rows[0].amount, 600000);

  // Guruh uchun bir xil oylik: rejasi yo'qlarga (s3), mavjudlarga tegmaydi
  assert.deepStrictEqual(await payments.applyGroupMonthly(gid, { amount: 400000, payDay: 10 }), { applied: 1 });
  assert.strictEqual((await query(`SELECT amount FROM payment_plans WHERE user_id=$1`, [s1.id])).rows[0].amount, 500000);
  assert.strictEqual((await query(`SELECT default_amount FROM groups WHERE id=$1`, [gid])).rows[0].default_amount, 400000);

  // Kechikkan qarz
  await query(`INSERT INTO charges(group_id,user_id,title,amount,due_date) VALUES ($1,$2,'Eski qarz',250000,$3)`, [gid, s3.id, dates.addDays(dates.today(), -4)]);
  const overdue = await payments.listCharges({ status: 'overdue' });
  assert.strictEqual(overdue.length, 1);
  assert.strictEqual((await payments.summary()).overdueSum, 250000);

  /* ---- Davomat ---- */
  const lessonIds = [];
  for (let i = 1; i <= 3; i++) {
    lessonIds.push((await query(
      `INSERT INTO lessons(group_id,title,starts_at,status,checkin_sent_at) VALUES ($1,$2, now() - make_interval(days => $3), 'done', now()) RETURNING id`,
      [gid, `${i}-dars`, i * 3])).rows[0].id);
  }
  for (const l of lessonIds) await attendance.mark(l, s2.id, 'present', teacher.id);
  await attendance.mark(lessonIds[0], s1.id, 'present', teacher.id);
  await attendance.mark(lessonIds[1], s1.id, 'absent', teacher.id);
  await attendance.mark(lessonIds[1], s1.id, null, teacher.id); // belgini olib tashlash
  await assert.rejects(() => attendance.mark(lessonIds[0], teacher.id, 'present', 1)); // ustoz talaba emas
  await activity.record(gid, s2.id, { messages: 12, reactions: 3 });
  await activity.record(gid, s3.id, { messages: 2 });

  const risk = await stats.atRisk();
  const byUser = Object.fromEntries(risk.map(x => [x.userId, x.flags]));
  assert.deepStrictEqual(byUser[s1.id].sort(), ['attendance', 'inactive']); // 1/3 qatnashgan, faollik yo'q
  assert.deepStrictEqual(byUser[s3.id].sort(), ['attendance', 'overdue']);  // 0/3, qarzi bor, lekin faol
  assert.strictEqual(byUser[s2.id], undefined);                             // 3/3 va faol: e'tibor shart emas

  const detail = await stats.studentDetail(gid, s1.id);
  assert.strictEqual(detail.metrics.attendancePct, 33);
  assert.strictEqual(detail.plan.kind, 'monthly');
  assert.strictEqual(detail.lessons.length, 3);

  // Dars boshlanganda "Darsdaman" tugmasi
  const live = (await query(
    `INSERT INTO lessons(group_id,title,starts_at,status,checkin_sent_at) VALUES ($1,'Jonli dars', now() - interval '2 minutes','planned',now()) RETURNING id`, [gid])).rows[0].id;
  assert.match(await attendance.checkin({ lessonId: live, chatId: -500, tgUser: { id: 31, first_name: 'Ali' } }), /Belgilandi/);
  assert.match(await attendance.checkin({ lessonId: live, chatId: -500, tgUser: { id: 31, first_name: 'Ali' } }), /allaqachon/);
  assert.match(await attendance.checkin({ lessonId: live, chatId: -500, tgUser: { id: 20, first_name: 'Ustoz' } }), /ustoz/);
  assert.match(await attendance.checkin({ lessonId: live, chatId: -999, tgUser: { id: 31, first_name: 'Ali' } }), /topilmadi/);
  assert.strictEqual((await query(`SELECT source FROM attendance WHERE lesson_id=$1 AND user_id=$2`, [live, s1.id])).rows[0].source, 'button');

  // Bot dars boshlanishini o'zi yuboradi
  await query(`INSERT INTO lessons(group_id,title,starts_at) VALUES ($1,'Yangi dars', now() - interval '1 minute')`, [gid]);
  sent.length = 0;
  await jobs.runCheckins();
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].chatId, -500);
  assert.ok(JSON.stringify(sent[0].extra.reply_markup).includes('att:'));
  await jobs.runCheckins();
  assert.strictEqual(sent.length, 1); // qayta yuborilmaydi

  /* ---- Chellenj ---- */
  const { id: cid } = await challenges.create(admin, { title: 'Eng toza konspekt', points: 15, maxWinners: 2, groupIds: [gid] });
  assert.ok(sent.some(m => m.chatId === -500 && m.text.includes('Eng toza konspekt'))); // guruhga e'lon
  await assert.rejects(() => challenges.award(s1, cid, gid, [s2.id]));                    // talaba o'tkaza olmaydi
  assert.deepStrictEqual(await challenges.award(teacher, cid, gid, [s1.id, s2.id]), { awarded: 2 });
  await assert.rejects(() => challenges.award(teacher, cid, gid, [s3.id]), /ko'pi bilan 2/); // limit
  assert.strictEqual((await query(`SELECT sum(amount)::int AS n FROM points WHERE user_id=$1 AND reason='challenge'`, [s1.id])).rows[0].n, 15);
  await challenges.removeWinner(teacher, cid, gid, s1.id);
  assert.strictEqual((await query(`SELECT count(*)::int AS n FROM points WHERE user_id=$1 AND reason='challenge'`, [s1.id])).rows[0].n, 0);
  await challenges.finishGroup(teacher, cid, gid);
  assert.strictEqual((await query(`SELECT status FROM challenges WHERE id=$1`, [cid])).rows[0].status, 'closed');
  assert.strictEqual((await challenges.list(s2)).length, 1); // talaba o'z guruhi chellenjini ko'radi

  /* ---- To'lov eslatmalari ---- */
  await settings.update({ remindHour: 0, remindBefore: [3], overdueEvery: 2 });
  await query(`DELETE FROM charges`);
  await query(`INSERT INTO charges(group_id,user_id,title,amount,due_date) VALUES
    ($1,$2,'3 kun qoldi',100000,$5), ($1,$3,'Kechikkan',200000,$6), ($1,$4,'Uzoq',300000,$7)`,
    [gid, s1.id, s2.id, s3.id, dates.addDays(dates.today(), 3), dates.addDays(dates.today(), -2), dates.addDays(dates.today(), 20)]);
  sent.length = 0;
  await jobs.runReminders();
  const dms = sent.filter(m => m.chatId !== -500);
  assert.ok(dms.some(m => m.chatId === 31 && /eslatmasi/.test(m.text)));      // 3 kun qoldi
  assert.ok(dms.some(m => m.chatId === 32 && /muddati o'tgan/.test(m.text))); // kechikkan (2 kun, har 2 kunda)
  assert.ok(!dms.some(m => m.chatId === 33));                                  // 20 kun: hali erta
  assert.ok(dms.some(m => Number(m.chatId) === 1 && /hisoboti/.test(m.text)));         // adminga hisobot
  const n = sent.length;
  await jobs.runReminders();
  assert.strictEqual(sent.length, n);                                          // kuniga bir marta
  await settings.setRaw('reminders_last_run', 'x');
  await jobs.runReminders();
  assert.strictEqual(sent.filter(m => m.chatId === 31).length, 1);            // reminder_log takrorni to'sdi
});
