const router = require('express').Router();
const { asyncHandler, parseId } = require('../lib/errors');
const { requireAdmin } = require('../middleware/auth');
const challenges = require('../services/challenges');

router.get('/challenges', asyncHandler(async (req, res) => res.json(await challenges.list(req.user))));

router.post('/challenges', requireAdmin, asyncHandler(async (req, res) => {
  res.status(201).json(await challenges.create(req.user, req.body));
}));

router.get('/challenges/:id', asyncHandler(async (req, res) => {
  res.json(await challenges.detail(req.user, parseId(req.params.id)));
}));

router.post('/challenges/:id/close', requireAdmin, asyncHandler(async (req, res) => {
  await challenges.close(parseId(req.params.id));
  res.json({ ok: true });
}));

// Guruh ustozi (yoki admin) g'oliblarni belgilaydi / olib tashlaydi / yakunlaydi
router.post('/challenges/:id/groups/:gid/winners', asyncHandler(async (req, res) => {
  res.json(await challenges.award(req.user, parseId(req.params.id), parseId(req.params.gid), req.body.userIds));
}));

router.delete('/challenges/:id/groups/:gid/winners/:uid', asyncHandler(async (req, res) => {
  await challenges.removeWinner(req.user, parseId(req.params.id), parseId(req.params.gid), parseId(req.params.uid));
  res.json({ ok: true });
}));

router.post('/challenges/:id/groups/:gid/finish', asyncHandler(async (req, res) => {
  await challenges.finishGroup(req.user, parseId(req.params.id), parseId(req.params.gid));
  res.json({ ok: true });
}));

module.exports = router;
