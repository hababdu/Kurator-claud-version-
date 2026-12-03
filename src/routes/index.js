const express = require('express');
const { auth } = require('../middleware/auth');

const router = express.Router();
router.use(auth);
router.use(require('./me'));
router.use(require('./groups'));
router.use(require('./lessons'));

module.exports = router;
