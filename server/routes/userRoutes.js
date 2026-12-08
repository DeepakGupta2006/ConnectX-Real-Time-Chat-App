// Owner: Member 2 (Backend Developer)
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const auth = require('../middleware/auth');
const { me, search, updateMe, getOne, changePassword } = require('../controllers/userController');

// guessing the current password is the thing to slow down
const pwLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts, try again later' },
});

router.use(auth);
router.get('/me', me);
router.put('/me', updateMe);
router.put('/me/password', pwLimiter, changePassword);
router.get('/', search); // GET /api/users?q=ali
router.get('/:id', getOne); // GET /api/users/5  (public profile)

module.exports = router;
