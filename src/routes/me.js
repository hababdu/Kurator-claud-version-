const router = require('express').Router();
const { asyncHandler, parseId } = require('../lib/errors');
const groups = require('../services/groups');
const users = require('../services/users');
const { requireAdmin } = require('../middleware/auth');

router.get('/me', asyncHandler(async (req, res) => {
  const u = req.user;
  res.json({
    user: { id: u.id, firstName: u.first_name, lastName: u.last_name, username: u.username, isAdmin: u.is_admin, canRestoreAdmin: u.can_restore_admin },
    groups: await groups.listForUser(u),
    botUsername: require('../lib/notify').getBotUsername()
  });
}));

// Admin tanlangan guruhda ustoz/talaba rejimiga o'tadi; admin huquqlari vaqtincha o'chadi.
router.put('/me/role-mode', requireAdmin, asyncHandler(async (req, res) => {
  const groupId = parseId(req.body.groupId);
  await users.switchAdminMode(req.user.id, groupId, req.body.role);
  res.json({ ok: true });
}));

// Avval admin bo'lgan foydalanuvchi istalgan payt o'z adminligini qayta yoqadi.
router.post('/me/admin', asyncHandler(async (req, res) => {
  await users.restoreOwnAdmin(req.user.id);
  res.json({ ok: true });
}));

// Eski mijoz versiyalari uchun adminlikdan chiqish yo'li saqlanadi.
router.delete('/me/admin', requireAdmin, asyncHandler(async (req, res) => {
  await users.setAdmin(req.user.id, false, true);
  res.json({ ok: true });
}));

router.get('/me/overview', asyncHandler(async (req, res) => res.json(await require('../services/student').overview(req.user))));

module.exports = router;
