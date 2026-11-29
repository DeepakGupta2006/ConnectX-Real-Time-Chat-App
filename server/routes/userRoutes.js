// Owner: Member 2 (Backend Developer)
const router = require('express').Router();
const auth = require('../middleware/auth');
const { me, search, updateMe } = require('../controllers/userController');

router.use(auth);
router.get('/me', me);
router.put('/me', updateMe);
router.get('/', search); // GET /api/users?q=ali

module.exports = router;
