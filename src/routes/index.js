const express = require('express');
const { auth } = require('../middleware/auth');

const router = express.Router();
router.use(auth);
router.use(require('./me'));
router.use(require('./groups'));
router.use(require('./lessons'));
router.use(require('./assignments'));
router.use(require('./admin'));
router.use(require('./challenges'));

module.exports = router;
