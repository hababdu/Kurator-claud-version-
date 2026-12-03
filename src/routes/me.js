const router = require('express').Router();
const { asyncHandler } = require('../lib/errors');
const groups = require('../services/groups');

router.get('/me', asyncHandler(async (req, res) => {
  const u = req.user;
  res.json({
    user: { id: u.id, firstName: u.first_name, lastName: u.last_name, username: u.username, isAdmin: u.is_admin },
    groups: await groups.listForUser(u)
  });
}));

module.exports = router;
