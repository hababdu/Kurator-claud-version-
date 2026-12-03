const router = require('express').Router();
const { asyncHandler, parseId } = require('../lib/errors');
const lessons = require('../services/lessons');

router.patch('/lessons/:id', asyncHandler(async (req, res) => {
  await lessons.update(req.user, parseId(req.params.id), req.body);
  res.json({ ok: true });
}));

router.delete('/lessons/:id', asyncHandler(async (req, res) => {
  await lessons.remove(req.user, parseId(req.params.id));
  res.json({ ok: true });
}));

module.exports = router;
