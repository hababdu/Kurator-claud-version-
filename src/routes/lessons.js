const router = require('express').Router();
const { asyncHandler, parseId } = require('../lib/errors');
const lessons = require('../services/lessons');
const attendance = require('../services/attendance');

router.patch('/lessons/:id', asyncHandler(async (req, res) => {
  await lessons.update(req.user, parseId(req.params.id), req.body);
  res.json({ ok: true });
}));

router.delete('/lessons/:id', asyncHandler(async (req, res) => {
  await lessons.remove(req.user, parseId(req.params.id));
  res.json({ ok: true });
}));

// Davomat: ustoz/admin ko'radi va belgilaydi
router.get('/lessons/:id/attendance', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  await lessons.loadForManage(req.user, id);
  res.json(await attendance.forLesson(id));
}));

router.put('/lessons/:id/attendance/:userId', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  await lessons.loadForManage(req.user, id);
  await attendance.mark(id, parseId(req.params.userId), req.body.status === null ? null : req.body.status, req.user.id);
  res.json({ ok: true });
}));

module.exports = router;
