const router = require('express').Router();
const { asyncHandler, parseId } = require('../lib/errors');
const { requireAdmin } = require('../middleware/auth');
const stats = require('../services/stats');
const payments = require('../services/payments');
const settings = require('../services/settings');

router.use('/admin', requireAdmin);

router.get('/admin/groups', asyncHandler(async (req, res) => {
  const status = ['pending','active','archived'].includes(req.query.status) ? req.query.status : 'pending';
  const { rows } = await require('../db/pool').query(
    `SELECT g.id,g.title,g.status,
      (SELECT count(*)::int FROM group_members m WHERE m.group_id=g.id AND m.status='active' AND m.role='student') AS students,
      (SELECT count(*)::int FROM group_members m WHERE m.group_id=g.id AND m.status='active' AND m.role='teacher') AS teachers
     FROM groups g WHERE g.status=$1 ORDER BY g.title`, [status]);
  res.json(rows);
}));

router.get('/admin/overview', asyncHandler(async (req, res) => {
  const [overview, pay, risk] = await Promise.all([stats.overview(), payments.summary(), stats.atRisk()]);
  res.json({ ...overview, payments: pay, atRiskCount: risk.length, atRisk: risk.slice(0, 5) });
}));

router.get('/admin/at-risk', asyncHandler(async (req, res) => res.json(await stats.atRisk())));

router.get('/admin/charges', asyncHandler(async (req, res) => {
  const status = ['overdue', 'upcoming', 'paid'].includes(req.query.status) ? req.query.status : 'overdue';
  res.json(await payments.listCharges({ status, groupId: req.query.groupId ? parseId(req.query.groupId) : null }));
}));

router.patch('/admin/charges/:id', asyncHandler(async (req, res) => {
  await payments.setPaid(parseId(req.params.id), req.body.paid !== false, req.body.note);
  res.json({ ok: true });
}));

router.get('/admin/groups/:gid/students/:uid', asyncHandler(async (req, res) => {
  res.json(await stats.studentDetail(parseId(req.params.gid), parseId(req.params.uid)));
}));

router.put('/admin/groups/:gid/students/:uid/plan', asyncHandler(async (req, res) => {
  await payments.setPlan(parseId(req.params.gid), parseId(req.params.uid), req.body);
  res.json({ ok: true });
}));

router.delete('/admin/groups/:gid/students/:uid/plan', asyncHandler(async (req, res) => {
  await payments.removePlan(parseId(req.params.gid), parseId(req.params.uid));
  res.json({ ok: true });
}));

router.post('/admin/groups/:gid/plans/apply', asyncHandler(async (req, res) => {
  res.json(await payments.applyGroupMonthly(parseId(req.params.gid), req.body));
}));

router.post('/admin/backup', asyncHandler(async (req, res) => {
  const r = await require('../services/backup').sendToChannel();
  if (!r.ok) throw require('../lib/errors').badRequest(r.reason);
  res.json(r);
}));

router.get('/admin/settings', asyncHandler(async (req, res) => res.json(await settings.get())));
router.put('/admin/settings', asyncHandler(async (req, res) => res.json(await settings.update(req.body))));

module.exports = router;
