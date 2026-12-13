const router = require('express').Router();
const { asyncHandler, parseId, forbidden, notFound, badRequest } = require('../lib/errors');
const { requireAdmin } = require('../middleware/auth');
const groups = require('../services/groups');
const users = require('../services/users');
const lessons = require('../services/lessons');
const stats = require('../services/stats');
const teacher = require('../services/teacher');

router.get('/teacher/overview', asyncHandler(async (req, res) => {
  const data = await teacher.teacherOverview(req.user.id);
  if (!req.user.is_admin && data.groups_count === 0) throw forbidden('Ustoz paneli faqat ustozlar uchun');
  res.json(data);
}));

router.get('/groups/:id', asyncHandler(async (req, res) => {
  res.json(await groups.getDetail(req.user, parseId(req.params.id)));
}));

router.patch('/groups/:id', requireAdmin, asyncHandler(async (req, res) => {
  await groups.update(parseId(req.params.id), req.body);
  res.json({ ok: true });
}));

router.post('/admin/groups', requireAdmin, asyncHandler(async (req, res) => {
  res.status(201).json(await groups.create(req.body));
}));

router.delete('/admin/groups/:id', requireAdmin, asyncHandler(async (req, res) => {
  await groups.remove(parseId(req.params.id));
  res.json({ ok: true });
}));

router.post('/groups/:id/members', requireAdmin, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  if (Array.isArray(req.body.items)) return res.status(201).json(await groups.addMembersBulk(id, req.body.items.slice(0, 300), req.body.role || 'student'));
  res.status(201).json(await groups.addMemberManually(id, req.body));
}));

// Guruh chatiga «men shu guruhdaman» tugmali xabar yuboradi: bosganlar a'zo bo'lib yoziladi
router.post('/groups/:id/roll-call', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  await groups.requireRole(req.user, id, ['admin', 'teacher']);
  const chat = await groups.tgChatId(id);
  if (!chat) throw badRequest("Guruh Telegram chatiga ulanmagan");
  const sent = await require('../lib/notify').send(chat,
    "👋 <b>A'zolarni ro'yxatga olish</b>\nGuruh a'zolari, iltimos, quyidagi tugmani bosing, shunda Kurator Assistant sizni guruh ro'yxatiga yozadi.",
    { reply_markup: { inline_keyboard: [[{ text: '✅ Men shu guruhdaman', callback_data: `join:${id}` }]] } });
  if (!sent || sent.blocked) throw badRequest("Guruhga xabar yuborib bo'lmadi: bot guruhda ekanini tekshiring");
  res.json({ ok: true });
}));

router.delete('/groups/:id/members/:userId', requireAdmin, asyncHandler(async (req, res) => {
  const ok = await groups.removeMember(parseId(req.params.id), parseId(req.params.userId));
  if (!ok) throw notFound("A'zo topilmadi");
  res.json({ ok: true });
}));

router.put('/groups/:id/members/:userId/role', requireAdmin, asyncHandler(async (req, res) => {
  await groups.setMemberRole(parseId(req.params.id), parseId(req.params.userId), req.body.role);
  res.json({ ok: true });
}));

// Admin guruh a'zosiga global admin huquqini berishi yoki olib qo'yishi mumkin.
router.put('/users/:userId/admin', requireAdmin, asyncHandler(async (req, res) => {
  if (typeof req.body.isAdmin !== 'boolean') {
    const err = new Error('isAdmin true yoki false bo\'lishi kerak');
    err.status = 400;
    throw err;
  }
  const ok = await users.setAdmin(parseId(req.params.userId), req.body.isAdmin);
  if (!ok) {
    const err = new Error('Foydalanuvchi topilmadi');
    err.status = 404;
    throw err;
  }
  res.json({ ok: true });
}));

// Ustoz faqat o'z guruhidagi talabalar bo'yicha moliyaviy bo'lmagan ma'lumotlarni ko'radi.
router.get('/teacher/groups/:gid/students/:uid', asyncHandler(async (req, res) => {
  const groupId = parseId(req.params.gid);
  const userId = parseId(req.params.uid);
  await groups.requireRole(req.user, groupId, ['teacher']);
  const detail = await stats.studentDetail(groupId, userId);
  if (detail.member.role !== 'student' || detail.member.status !== 'active') {
    const err = new Error("Faol talaba topilmadi");
    err.status = 404;
    throw err;
  }
  const metrics = detail.metrics ? {
    attendancePct: detail.metrics.attendancePct,
    attended: detail.metrics.attended,
    lessons: detail.metrics.lessons,
    messages30: detail.metrics.messages30,
    reactions30: detail.metrics.reactions30,
    activityLevel: detail.metrics.activityLevel,
    idleDays: detail.metrics.idleDays,
    points: detail.metrics.points
  } : null;
  res.json({
    member: detail.member,
    metrics,
    lessons: detail.lessons,
    events: detail.events,
    history: detail.history,
    tasks: detail.tasks
  });
}));

router.get('/groups/:id/lessons', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  await groups.requireRole(req.user, id);
  res.json(await lessons.list(id));
}));

router.post('/groups/:id/lessons', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  await groups.requireRole(req.user, id, ['admin', 'teacher']);
  res.status(201).json(await lessons.create(id, req.user, req.body));
}));

module.exports = router;