// Owner: Member 2 (Backend Developer)
const router = require('express').Router();
const auth = require('../middleware/auth');
const { list, createDirect, createGroup, addMembers, removeMember } = require('../controllers/conversationController');
const { list: listMessages } = require('../controllers/messageController');

router.use(auth);
router.get('/', list);
router.post('/direct', createDirect);
router.post('/group', createGroup);
router.post('/:id/members', addMembers);
router.delete('/:id/members/:userId', removeMember);
router.get('/:id/messages', listMessages);

module.exports = router;
