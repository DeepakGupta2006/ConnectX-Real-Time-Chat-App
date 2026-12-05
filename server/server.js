// Owner: Member 2 (Backend Developer)  -  entry point of the API + Socket.IO server
require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { Server } = require('socket.io');

if (!process.env.JWT_SECRET || !process.env.DATABASE_URL) {
  console.error('Missing JWT_SECRET or DATABASE_URL. Copy server/.env.example to server/.env first.');
  process.exit(1);
}

const initSockets = require('./sockets'); // Member 4

const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: CLIENT_URL, credentials: true } });
app.set('io', io);
// On Render (and most hosts) a proxy sits in front of the app and passes the real visitor IP in
// X-Forwarded-For. Trusting 1 proxy makes the login/register rate limit count each visitor
// separately instead of counting everyone as the proxy.
app.set('trust proxy', 1);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: CLIENT_URL, credentials: true }));
app.use(express.json({ limit: '100kb' }));

// uploaded files (profile photos, images, documents) are stored in the database and served here
app.use('/uploads', require('./routes/fileRoutes'));

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/conversations', require('./routes/conversationRoutes'));
app.use('/api/upload', require('./routes/uploadRoutes'));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// central error handler (multer errors, unexpected crashes)
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.name === 'MulterError' || err.message === 'This file type is not allowed') {
    return res.status(400).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

initSockets(io);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`🚀 ConnectX server running on http://localhost:${PORT}`));
