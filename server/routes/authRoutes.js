// Owner: Member 2 (Backend Developer)
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { register, login } = require('../controllers/authController');

// slow down password guessing / signup spam
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts, try again later' },
});

router.post('/register', limiter, register);
router.post('/login', limiter, login);

module.exports = router;
