// Owner: Member 2 (Backend Developer)
const router = require('express').Router();
const auth = require('../middleware/auth');
const { list, createDirect, createGroup } = require('../controllers/conversationController');
const { list: listMessages } = require('../controllers/messageController');

router.use(auth);
router.get('/', list);
router.post('/direct', createDirect);
router.post('/group', createGroup);
router.get('/:id/messages', listMessages);

module.exports = router;
