// Ball tizimi: davomat, vazifa, joker, streak, reyting, fayllar, eslatmalar. Haqiqiy Postgres kerak.
const URL = process.env.TEST_DATABASE_URL;
if (URL) { process.env.DATABASE_URL = URL; process.env.DEV = '1'; process.env.DB_SCHEMA = 'kurator_t_ball'; }

const test = require('node:test');
const assert = require('node:assert');

test('Ball tizimi', { skip: !URL && "TEST_DATABASE_URL yo'q" }, async t => {
  const config = require('../src/config');
  const { createApp } = require('../src/app');
  const { migrate } = require('../src/db/migrate');
  const { pool, query } = require('../src/db/pool');
  const users = require('../src/services/users');
  const groups = require('../src/services/groups');
  const rating = require('../src/services/rating');
  const attach = require('../src/services/attachments');
  const jobs = require('../src/jobs');
  const notify = require('../src/lib/notify');

  await query(`DROP SCHEMA IF EXISTS ${config.dbSchema} CASCADE`);
  await migrate();
  const server = createApp().listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = (method, path, who, body) => fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(who ? { 'X-Dev-User': String(who) } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const sent = [], files = [];
  notify.setBot({ api: {
    sendMessage: async (chat, text) => { sent.push({ chat: String(chat), text }); return { message_id: 1 }; },
    sendPhoto: async (chat, id) => { files.push({ chat: String(chat), id }); return { message_id: 2 }; }
  } });
  t.after(async () => { server.close(); await pool.end(); });

  const teacher = await users.upsertFromTelegram({ id: 20, first_name: 'Ustoz' });
  const [ali, vali, sardor] = [await users.upsertFromTelegram({ id: 31, first_name: 'Ali' }),
    await users.upsertFromTelegram({ id: 32, first_name: 'Vali' }), await users.upsertFromTelegram({ id: 33, first_name: 'Sardor' })];
  const gid = (await groups.registerChat(-700, 'B1')).id;
  await query(`UPDATE groups SET status='active' WHERE id=$1`, [gid]);
  for (const u of [teacher, ali, vali, sardor]) await groups.addMember(gid, u.id);
  await groups.setMemberRole(gid, teacher.id, 'teacher');
  await query(`UPDATE group_members SET joined_at = now() - interval '30 days' WHERE group_id=$1`, [gid]);
  await query(`UPDATE users SET bot_started=true`);

  const mkLesson = async (title, daysAgo) => (await query(
    `INSERT INTO lessons(group_id,title,starts_at,status,checkin_sent_at) VALUES ($1,$2, now() - make_interval(days => $3),'done', now()) RETURNING id`,
    [gid, title, daysAgo])).rows[0].id;
  const pts = async u => rating.balance(gid, u.id);

  /* Davomat: o'z vaqtida +5, kechikkan 0, bekor qilinsa olinadi */
  const l1 = await mkLesson('1-dars', 5), l2 = await mkLesson('2-dars', 3);
  assert.strictEqual((await call('PUT', `/lessons/${l1}/attendance/${ali.id}`, 20, { status: 'present' })).status, 200);
  assert.strictEqual(await pts(ali), 5);
  await call('PUT', `/lessons/${l1}/attendance/${ali.id}`, 20, { status: 'present' });
  assert.strictEqual(await pts(ali), 5, 'takror belgilash ball qo\'shmaydi');
  await call('PUT', `/lessons/${l1}/attendance/${vali.id}`, 20, { status: 'late' });
  assert.strictEqual(await pts(vali), 0);
  await call('PUT', `/lessons/${l1}/attendance/${ali.id}`, 20, { status: 'absent' });
  assert.strictEqual(await pts(ali), 0);

  /* Vazifa: baho% × 10; qayta baholash yangilaydi; qayta topshirsa ball bekor */
  const task = await (await call('POST', `/groups/${gid}/assignments`, 20, { title: 'Mashq', lessonId: l1, kind: 'audio', dueAt: new Date(Date.now() + 864e5).toISOString() })).json();
  assert.strictEqual(task.kind, 'audio');
  assert.ok(sent.some(m => m.chat === '-700' && m.text.includes('Yangi vazifa')), 'guruhga e\'lon');
  assert.strictEqual((await call('POST', `/assignments/${task.id}/submissions`, 31, { answer: 'javob' })).status, 200);
  let g = await (await call('PUT', `/assignments/${task.id}/submissions/${ali.id}/grade`, 20, { grade: 80 })).json();
  assert.strictEqual(g.points, 8);
  assert.strictEqual(await pts(ali), 8);
  await call('PUT', `/assignments/${task.id}/submissions/${ali.id}/grade`, 20, { grade: 100 });
  assert.strictEqual(await pts(ali), 10);
  assert.ok(sent.some(m => m.chat === '31' && m.text.includes('baholandi')), 'talabaga xabar');
  await call('POST', `/assignments/${task.id}/submissions`, 31, { answer: 'yangi javob' });
  assert.strictEqual(await pts(ali), 0, 'qayta topshirilsa eski ball bekor');
  await call('PUT', `/assignments/${task.id}/submissions/${ali.id}/grade`, 20, { grade: 100 });

  const list = await (await call('GET', `/groups/${gid}/assignments`, 31)).json();
  assert.strictEqual(list[0].my_submitted, true);
  assert.strictEqual(list[0].my_grade, 100);

  /* Kechikkan topshirish: muddat o'tgan -> bloklanadi; joker ball kerak; joker bilan topshirsa vaqtida */
  const late = await (await call('POST', `/groups/${gid}/assignments`, 20, { title: 'Eski', lessonId: l2 })).json();
  await query(`UPDATE assignments SET due_at = now() - interval '1 day' WHERE id=$1`, [late.id]);
  assert.strictEqual((await call('POST', `/assignments/${late.id}/submissions`, 32, { answer: 'x' })).status, 400);
  assert.strictEqual((await call('POST', `/assignments/${late.id}/joker`, 32)).status, 400, 'ball yetmaydi');
  assert.strictEqual((await call('POST', `/groups/${gid}/points`, 31, { userId: vali.id, category: 'help' })).status, 403, 'talaba ball bera olmaydi');
  assert.strictEqual((await call('POST', `/groups/${gid}/points`, 20, { userId: vali.id, category: 'help', amount: 60, note: 'Yordam berdi' })).status, 200);
  assert.strictEqual(await pts(vali), 60);
  assert.strictEqual((await call('POST', `/assignments/${late.id}/joker`, 32)).status, 200);
  assert.strictEqual(await pts(vali), 10);
  assert.strictEqual((await call('POST', `/assignments/${late.id}/joker`, 32)).status, 400, 'ikki marta emas');
  assert.strictEqual((await call('POST', `/assignments/${late.id}/submissions`, 32, { answer: 'kech' })).status, 200);
  assert.strictEqual((await query(`SELECT on_time FROM assignment_submissions WHERE assignment_id=$1`, [late.id])).rows[0].on_time, true);

  /* Streak: 2 ta ketma-ket "to'g'ri" dars -> +15 (chegara 2 ga tushiriladi) */
  assert.strictEqual((await call('PUT', '/admin/settings', null, { points: { streakLen: 2 } })).status, 200);
  await call('PUT', `/lessons/${l1}/attendance/${ali.id}`, 20, { status: 'present' });
  await call('PUT', `/lessons/${l2}/attendance/${ali.id}`, 20, { status: 'present' });
  assert.strictEqual(await rating.currentStreak(gid, ali.id), 0, 'l2 vazifasi topshirilmagan');
  await call('POST', `/assignments/${late.id}/joker`, 31).catch(() => {});
  await query(`UPDATE assignments SET due_at = NULL WHERE id=$1`, [late.id]);
  await call('POST', `/assignments/${late.id}/submissions`, 31, { answer: 'ikkinchi' });
  assert.strictEqual(await rating.currentStreak(gid, ali.id), 2);
  const sp = (await query(`SELECT amount FROM points WHERE user_id=$1 AND reason='streak'`, [ali.id])).rows;
  assert.deepStrictEqual(sp.map(x => x.amount), [15]);
  await rating.checkStreak(gid, ali.id);
  assert.strictEqual((await query(`SELECT count(*)::int n FROM points WHERE user_id=$1 AND reason='streak'`, [ali.id])).rows[0].n, 1, 'streak takrorlanmaydi');

  /* Reyting: teng ballar bir xil o'rin */
  const board = await (await call('GET', `/groups/${gid}/leaderboard`, 31)).json();
  assert.strictEqual(board.rows[0].rank, 1);
  assert.strictEqual(board.rows[0].user_id, ali.id);
  assert.ok(board.rows.length === 3);
  await query(`INSERT INTO points(group_id,user_id,amount,reason) VALUES ($1,$2,$3,'manual')`, [gid, sardor.id, await pts(vali)]);
  const b2 = (await (await call('GET', `/groups/${gid}/leaderboard?period=week`, 20)).json()).rows;
  const rv = b2.find(r => r.user_id === vali.id), rs = b2.find(r => r.user_id === sardor.id);
  assert.strictEqual(rv.rank, rs.rank);
  const prof = await (await call('GET', '/me/profile', 31)).json();
  assert.strictEqual(prof[0].rank, 1);
  assert.strictEqual(prof[0].total, 3);
  assert.ok(prof[0].history.length > 0);
  assert.strictEqual((await call('GET', `/groups/${gid}/leaderboard`, 99)).status, 404);

  /* Fayllar: ustoz vazifaga, talaba javobga biriktiradi (bot orqali) */
  const t2 = await (await call('POST', `/groups/${gid}/assignments`, 20, { title: 'Rasmli' })).json();
  await assert.rejects(attach.begin(ali, `t_${t2.id}`), /ustoz/i, 'talaba vazifaga fayl biriktira olmaydi');
  assert.ok(await attach.begin(teacher, `t_${t2.id}`));
  const before = files.length;
  assert.match(await attach.handleMessage(teacher, { photo: [{ file_id: 'small' }, { file_id: 'BIG' }] }), /biriktirildi/);
  assert.strictEqual(files.length, before + 1, 'guruhga ham yuboriladi');
  assert.strictEqual((await query(`SELECT files FROM assignments WHERE id=$1`, [t2.id])).rows[0].files[0].file_id, 'BIG');
  assert.strictEqual(await attach.handleMessage(ali, { text: 'salom' }), null, 'rejim yo\'q');

  assert.ok(await attach.begin(sardor, `s_${t2.id}`));
  assert.match(await attach.handleMessage(sardor, { photo: [{ file_id: 'S1' }] }), /qabul/);
  assert.match(await attach.handleMessage(sardor, { text: 'izoh' }), /qabul/);
  const sub = (await call('GET', `/assignments/${t2.id}/submissions`, 20).then(r => r.json()))[0];
  assert.strictEqual(sub.files.length, 1);
  assert.strictEqual(sub.answer, 'izoh');
  const before2 = files.length;
  assert.strictEqual((await call('POST', `/assignments/${t2.id}/submissions/${sardor.id}/send-files`, 20)).status, 200);
  assert.strictEqual(files.at(-1).chat, '20');
  assert.strictEqual(files.length, before2 + 1);
  assert.strictEqual((await call('POST', `/assignments/${t2.id}/submissions/${sardor.id}/send-files`, 31)).status, 403);

  /* Eslatmalar: muddat yaqin -> topshirmaganlarga bir marta; reyting e'loni */
  const t3 = await (await call('POST', `/groups/${gid}/assignments`, 20, { title: 'Shoshilinch', dueAt: new Date(Date.now() + 2 * 36e5).toISOString() })).json();
  sent.length = 0;
  await jobs.runDeadlineReminders();
  const n1 = sent.filter(m => m.text.includes('muddati tugayapti')).length;
  assert.strictEqual(n1, 3, 'uchala talabaga');
  await jobs.runDeadlineReminders();
  assert.strictEqual(sent.filter(m => m.text.includes('muddati tugayapti')).length, n1, 'takrorlanmaydi');
  sent.length = 0;
  assert.strictEqual((await call('POST', `/groups/${gid}/leaderboard/announce`, 20)).status, 200);
  assert.ok(sent[0].text.includes('reyting') && sent[0].text.includes('ball'));
  assert.strictEqual((await call('POST', `/groups/${gid}/leaderboard/announce`, 31)).status, 403);

  /* Ustoz paneli va talaba bosh sahifasi */
  const ov = await (await call('GET', '/teacher/overview', 20)).json();
  assert.ok(ov.pending.total >= 1, 'tekshirilmagan ishlar bor');
  assert.ok(ov.pending.items[0].title);
  assert.ok(ov.deadlines.some(d => d.title === 'Shoshilinch'));
  assert.ok(Array.isArray(ov.at_risk));
  const pr = await call('GET', `/teacher/groups/${gid}/students/${ali.id}`, 20);
  assert.strictEqual(pr.status, 200);
  const prj = await pr.json();
  assert.ok(prj.history && prj.tasks && prj.metrics);
  assert.strictEqual(prj.charges, undefined, "to'lov ma'lumoti ustozga berilmaydi");
  assert.strictEqual(prj.plan, undefined);
  assert.strictEqual((await call('GET', `/teacher/groups/${gid}/students/${ali.id}`, 31)).status, 403);
  await query(`INSERT INTO payment_plans(group_id,user_id,kind,amount,pay_day) VALUES ($1,$2,'monthly',400000,5)`, [gid, vali.id]);
  await query(`INSERT INTO charges(group_id,user_id,plan_id,title,amount,due_date) VALUES ($1,$2,(SELECT id FROM payment_plans WHERE user_id=$2),'Oylik',400000,current_date - 2)`, [gid, vali.id]);
  const so = await (await call('GET', '/me/overview', 32)).json();
  assert.strictEqual(so.payments.overdue.length, 1);
  assert.strictEqual(so.payments.overdue[0].amount, 400000);
  assert.ok(so.lessons !== undefined, 'lessons'); assert.strictEqual(so.attendance.length, 1, JSON.stringify(so.attendance)); assert.strictEqual(so.botStarted, true, 'botStarted');
  const so2 = await (await call('GET', '/me/overview', 33)).json();
  assert.strictEqual(so2.payments.overdue.length, 0, "boshqa talabaning to'lovi ko'rinmaydi");
  assert.ok(so2.deadlines.some(d => d.title === 'Shoshilinch'));

  /* Sozlamalar */
  const cfg = await (await call('GET', '/admin/settings', null)).json();
  assert.strictEqual(cfg.points.streakLen, 2);
  assert.strictEqual(cfg.points.task, 10);
  assert.strictEqual((await call('PUT', '/admin/settings', null, { points: { task: 500 } })).status, 400);
});
