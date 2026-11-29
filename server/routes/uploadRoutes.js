// Owner: Member 2 (Backend Developer)
const router = require('express').Router();
const auth = require('../middleware/auth');
const upload = require('../middleware/upload');
const { uploadFile } = require('../controllers/uploadController');

router.post('/', auth, upload.single('file'), uploadFile);

module.exports = router;
