const router = require('express').Router();
const { asyncHandler } = require('../lib/errors');
const groups = require('../services/groups');
const users = require('../services/users');
const { requireAdmin } = require('../middleware/auth');

router.get('/me', asyncHandler(async (req, res) => {
  const u = req.user;
  res.json({
    user: { id: u.id, firstName: u.first_name, lastName: u.last_name, username: u.username, isAdmin: u.is_admin },
    groups: await groups.listForUser(u)
  });
}));

// Admin o'z adminligini bekor qilishi mumkin. Qayta admin qilishni boshqa admin tasdiqlaydi.
router.delete('/me/admin', requireAdmin, asyncHandler(async (req, res) => {
  await users.setAdmin(req.user.id, false);
  res.json({ ok: true });
}));

module.exports = router;