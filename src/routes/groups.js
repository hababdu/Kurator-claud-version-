const router = require('express').Router();
const { asyncHandler, parseId } = require('../lib/errors');
const { requireAdmin } = require('../middleware/auth');
const groups = require('../services/groups');
const users = require('../services/users');
const lessons = require('../services/lessons');

router.get('/groups/:id', asyncHandler(async (req, res) => {
  res.json(await groups.getDetail(req.user, parseId(req.params.id)));
}));

router.patch('/groups/:id', requireAdmin, asyncHandler(async (req, res) => {
  await groups.update(parseId(req.params.id), req.body);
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