# 🚀 ConnectX – Real-Time Chat Application

A full-stack messaging platform with private and group chats, live typing indicators, online status, file sharing, read receipts and group member management.

**🌐 Live demo:** https://connect-x-real-time-chat-app.vercel.app
**API:** https://connectx-2if0.onrender.com/api/health

> The backend runs on a free Render instance, which sleeps after 15 minutes without traffic. The first request after a pause can take about a minute to wake up.

![ConnectX light mode](docs/screenshots/chat-light.png)

<p>
  <img src="docs/screenshots/chat-dark.png" width="62%" alt="Dark mode" />
  <img src="docs/screenshots/mobile-chat.png" width="22%" alt="Mobile view" />
</p>

## ✨ Features

| Area | What it does |
|---|---|
| **Authentication** | Register, login, logout, JWT sessions (you stay signed in, even if the free server is asleep when you open the site), bcrypt password hashing, profile (username + photo) |
| **Messaging** | Instant 1-to-1 and group chat, timestamps, typing indicators, delivery status (✓ sent, ✓✓ delivered, blue ✓✓ read) |
| **Online status** | Online/offline dots, "last seen", live member count in groups |
| **Group management** | See the member list, add people, remove members (admin only), leave a group. If the admin leaves, the longest-standing member becomes admin |
| **Voice & video calls** | Call a chat partner from the chat header or contact info (WebRTC: audio / video goes directly between the two browsers, Socket.IO only relays the connection setup). Ringing screen, accept / decline, mute, camera on / off, call timer |
| **Block contacts** | Block / unblock from contact info. A blocked person cannot message or call you; blocking also ends a running call. Groups are not affected |
| **Contact info** | Click a person's photo or name (chat header, group member, or a sender's name in a group) to see their big photo (click to enlarge), About, online / last seen, member-since date and the photos & files you share |
| **About & password** | Set your own About line, and change your password from the profile window |
| **Reply & reactions** | Reply to a specific message (quoted above your text, tap the quote to jump to the original) and react with 👍 ❤️ 😂 😮 😢 🙏 like WhatsApp |
| **Files** | Send images (shown inline) and documents (download card), 10 MB limit, safe-type allowlist. Files are stored in the database, so profile photos and pictures are never lost when the host restarts |
| **Extras** | User search, create groups, edit & delete messages, emoji picker, dark/light mode, unread counters, desktop notifications, fully responsive |

## 🧱 Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, React Router, plain CSS (CSS variables) |
| Backend | Node.js, Express, Socket.IO, JWT, bcryptjs, multer, Helmet, express-rate-limit |
| Database | PostgreSQL (`pg`) |
| Hosting | Neon (database), Render (API), Vercel (frontend) |

## 🏗️ Architecture

```
React (client)
  │  REST (fetch + JWT)       ─►  Express routes → controllers → models (SQL) ─► PostgreSQL
  │  Socket.IO (live events)  ─►  sockets/* ───────────────────► models (SQL) ─► PostgreSQL
```

## 📁 Project structure

```
ConnectX/
├── client/                    React app (Vite)
│   ├── vercel.json            SPA fallback (page refresh keeps working on Vercel)
│   └── src/
│       ├── components/        Sidebar, ChatWindow, MessageBubble, MessageInput, GroupInfoModal…
│       ├── pages/             Login, Register, Chat
│       ├── context/           AuthContext, ThemeContext, ChatContext (socket + chat state)
│       ├── hooks/             useChat
│       ├── services/          api.js (REST), socket.js
│       └── utils/             date / size formatting
├── server/
│   ├── config/                db.js (pool), initDb.js
│   ├── controllers/           auth, user, conversation, message, upload
│   ├── middleware/            auth (JWT), upload (multer)
│   ├── models/                all SQL lives here
│   ├── routes/                incl. fileRoutes (serves /uploads from the database)
│   ├── sockets/               index (auth + rooms + presence), messageHandlers, presence
│   ├── tests/                 end-to-end API + socket test
│   └── server.js
├── database/schema.sql        8 tables (users, conversations, members, messages, attachments, status, reactions, files)
└── docs/screenshots/
```

## ⚙️ Run it locally

You need **Node.js 18+** and **PostgreSQL 14+**.

```bash
# 1. install everything
npm run install:all

# 2. create the database
psql -U postgres -c "CREATE DATABASE connectx;"

# 3. configure the server
cp server/.env.example server/.env      # then edit DATABASE_URL and JWT_SECRET

# 4. create the tables
npm run db:init

# 5. start server (port 5000) + client (port 5173)
npm run dev
```

On Windows PowerShell use `copy server\.env.example server\.env` for step 3.

Open <http://localhost:5173>, register two accounts in two different browsers (or one normal + one private window) and start chatting.

### Tests

With the server running (`npm run dev`), run the automated API and socket test in a second terminal:

```bash
npm test --prefix server
```

It runs 90 end-to-end checks (auth, chats, messages, file storage, replies, reactions, groups and member management, sockets).

### Environment variables

| Where | Variable | Purpose |
|---|---|---|
| Server | `DATABASE_URL` | PostgreSQL connection string |
| Server | `DB_SSL` | `true` for hosted databases such as Neon |
| Server | `JWT_SECRET` | Long random string used to sign tokens |
| Server | `JWT_EXPIRES_IN` | Token lifetime, for example `7d` |
| Server | `CLIENT_URL` | Allowed frontend origin (CORS), exact site address with no trailing slash |
| Client | `VITE_API_URL` | Backend URL, used at build time, no trailing slash |

Never commit `.env` files.

## 🔌 REST API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Create account → `{ token, user }` |
| POST | `/api/auth/login` | Log in → `{ token, user }` |
| GET / PUT | `/api/users/me` | Get / update my profile (username, photo, About) |
| PUT | `/api/users/me/password` | Change password |
| GET | `/api/users/blocked` | Ids of the people I blocked |
| POST / DELETE | `/api/users/:id/block` | Block / unblock a person |
| GET | `/api/users/:id` | Public profile of a person (no email) |
| GET | `/api/users?q=` | Search users by username |
| GET | `/api/conversations` | My chats (last message, unread count, members) |
| POST | `/api/conversations/direct` | Open or create a 1-to-1 chat `{ userId }` |
| POST | `/api/conversations/group` | Create a group `{ name, memberIds }` |
| POST | `/api/conversations/:id/members` | Add members to a group `{ userIds }` |
| DELETE | `/api/conversations/:id/members/:userId` | Remove a member (admin) or leave the group (yourself) |
| GET | `/api/conversations/:id/media` | Photos & files shared in a chat |
| GET | `/api/conversations/:id/messages?before=&limit=` | Message history (cursor pagination) |
| POST | `/api/upload` | Upload a file (multipart `file`), stored in the database |
| GET | `/uploads/:name` | Download / show an uploaded file (public link with a random name) |

All endpoints except register/login need `Authorization: Bearer <token>`.

## 📡 Socket.IO events

| Direction | Event | Payload |
|---|---|---|
| client → server | `message:send` | `{ conversationId, body, attachment, replyToId? }` (with ack) |
| client → server | `call:invite` / `call:accept` / `call:reject` / `call:end` | `{ toUserId, video? }` start, answer or finish a call |
| client ↔ server ↔ client | `call:signal` | `{ toUserId, data }` WebRTC offer / answer / ICE relay |
| server → client | `call:incoming` / `call:accepted` / `call:ended` / `call:handled` | ringing, answered, hung up, answered on another tab |
| client → server | `message:react` | `{ id, emoji }` (`emoji: null` removes my reaction) |
| client → server | `message:edit` / `message:delete` | `{ id, body }` / `{ id }` |
| client → server | `typing` | `{ conversationId, isTyping }` |
| client → server | `conversation:read` | `{ conversationId }` |
| server → client | `message:new` / `message:updated` | message object |
| server → client | `message:reaction` | `{ conversationId, messageId, reactions: [{ user_id, emoji }] }` |
| server → client | `message:status` | `{ conversationId, statuses: [{ id, status }] }` |
| server → client | `typing` | `{ conversationId, userId, username, isTyping }` |
| server → client | `presence:list` / `presence:update` | online ids / `{ userId, online, last_seen }` |
| server → client | `conversation:new` | conversation object (also sent to newly added members) |
| server → client | `conversation:updated` | updated group (members or admin changed) |
| server → client | `conversation:removed` | `{ conversationId }` (you were removed or the group was deleted) |

The JWT is sent once in the connection handshake (`auth: { token }`) and verified before the socket is accepted.

## 🔒 Security notes

- Passwords hashed with bcrypt; login errors never reveal whether an email exists
- Rate limiting on login/register and on socket messages
- Server always uses the user id from the verified token, never one sent by the client
- Membership is checked before reading history, sending, typing, or changing a group
- Only the group admin can remove other members
- Uploads: extension allowlist, random file names, `nosniff` header; avatar/attachment URLs must point to our own `/uploads/`
- Helmet security headers, CORS limited to `CLIENT_URL`

## ☁️ Deployment

| Part | Service | Settings |
|---|---|---|
| Database | **Neon** (PostgreSQL) | Direct connection string (pooling off). Run `npm run db:init` once against it |
| Backend | **Render** web service | Root directory `server`, build `npm install`, start `npm start`, env: `DATABASE_URL`, `DB_SSL=true`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL` |
| Frontend | **Vercel** | Root directory `client`, framework Vite, build `npm run build`, output `dist`, env: `VITE_API_URL` (type Config) |

Every merge into `main` redeploys the sites automatically.

**Free-tier limits:** the Render backend sleeps after 15 minutes of inactivity (the first load afterwards takes up to a minute; the app waits and keeps you signed in). Uploaded files are stored in PostgreSQL, so they survive restarts, but the Neon free plan has 1 GB of storage in total. For heavy use, move uploads to Cloudinary or S3.

## 🌿 Git workflow

- `main` is production and always deployable.
- `develop` is where finished features are combined.
- Each task is built on a `feature/…` branch, merged into `develop` by pull request, and `develop` is merged into `main` for releases.

## 👥 Our Team

| Contributor | Role | GitHub |
|---|---|---|
| Deepak Gupta | Frontend Developer, project lead | [@DeepakGupta2006](https://github.com/DeepakGupta2006) |
| Shivam D Mallah | Backend Developer | [@Shivam-Mallah](https://github.com/Shivam-Mallah) |
| Ajay Bhuyan | Database Developer | [@AjayBhuyan2006](https://github.com/AjayBhuyan2006) |
| Siddhesh Chavan | Real-Time Developer | [@chavansiddhesh554-cell](https://github.com/chavansiddhesh554-cell) |

## 📊 GitHub Contributors

[![Contributors](https://contrib.rocks/image?repo=DeepakGupta2006/ConnectX-Real-Time-Chat-App)](https://github.com/DeepakGupta2006/ConnectX-Real-Time-Chat-App/graphs/contributors)

## 📄 License

This project was built for learning and as a team project. Add a license file if you plan to share it publicly.

## 📞 About calls (important notes)
- Calls use **WebRTC** with free Google STUN servers. They work on the same Wi-Fi and on most networks.
- Some strict mobile / office networks block direct connections ("Connecting…" then "Connection lost"). For those, add a free **TURN** server (Metered Open Relay free plan, 20 GB / month). In Vercel → Settings → Environment Variables (type **Config**) add:
  - `VITE_TURN_URL` = `turn:standard.relay.metered.ca:80,turn:standard.relay.metered.ca:443,turns:standard.relay.metered.ca:443?transport=tcp`
  - `VITE_TURN_USER` = your TURN username
  - `VITE_TURN_PASS` = your TURN credential
  then redeploy.
- Browsers only allow the microphone and camera on **https** pages (Vercel is https) or `localhost`.
- You can only call people you already have a one-to-one chat with, and only when they are online.
