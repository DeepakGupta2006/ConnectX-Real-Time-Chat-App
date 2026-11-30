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

| Area                 | What it does                                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Authentication**   | Register, login, logout, JWT sessions, bcrypt password hashing, profile (username + photo)                                                  |
| **Messaging**        | Instant 1-to-1 and group chat, timestamps, typing indicators, delivery status (✓ sent, ✓✓ delivered, blue ✓✓ read)                          |
| **Online status**    | Online/offline dots, "last seen", live member count in groups                                                                               |
| **Group management** | See the member list, add people, remove members (admin only), leave a group. If the admin leaves, the longest-standing member becomes admin |
| **Files**            | Send images (shown inline) and documents (download card), 10 MB limit, safe-type allowlist                                                  |
| **Extras**           | User search, create groups, edit & delete messages, emoji picker, dark/light mode, unread counters, desktop notifications, fully responsive |

## 🧱 Tech stack

| Layer    | Technology                                                                     |
| -------- | ------------------------------------------------------------------------------ |
| Frontend | React 18, Vite, React Router, plain CSS (CSS variables)                        |
| Backend  | Node.js, Express, Socket.IO, JWT, bcryptjs, multer, Helmet, express-rate-limit |
| Database | PostgreSQL (`pg`)                                                              |
| Hosting  | Neon (database), Render (API), Vercel (frontend)                               |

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
│   ├── routes/
│   ├── sockets/               index (auth + rooms + presence), messageHandlers, presence
│   ├── tests/                 end-to-end API + socket test
│   └── server.js
├── database/schema.sql        6 tables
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

It runs 41 end-to-end checks (auth, chats, messages, uploads, groups and member management, sockets).

### Environment variables

| Where  | Variable         | Purpose                                                                   |
| ------ | ---------------- | ------------------------------------------------------------------------- |
| Server | `DATABASE_URL`   | PostgreSQL connection string                                              |
| Server | `DB_SSL`         | `true` for hosted databases such as Neon                                  |
| Server | `JWT_SECRET`     | Long random string used to sign tokens                                    |
| Server | `JWT_EXPIRES_IN` | Token lifetime, for example `7d`                                          |
| Server | `CLIENT_URL`     | Allowed frontend origin (CORS), exact site address with no trailing slash |
| Client | `VITE_API_URL`   | Backend URL, used at build time, no trailing slash                        |

Never commit `.env` files.

## 🔌 REST API

| Method    | Endpoint                                         | Description                                           |
| --------- | ------------------------------------------------ | ----------------------------------------------------- |
| POST      | `/api/auth/register`                             | Create account → `{ token, user }`                    |
| POST      | `/api/auth/login`                                | Log in → `{ token, user }`                            |
| GET / PUT | `/api/users/me`                                  | Get / update my profile                               |
| GET       | `/api/users?q=`                                  | Search users by username                              |
| GET       | `/api/conversations`                             | My chats (last message, unread count, members)        |
| POST      | `/api/conversations/direct`                      | Open or create a 1-to-1 chat `{ userId }`             |
| POST      | `/api/conversations/group`                       | Create a group `{ name, memberIds }`                  |
| POST      | `/api/conversations/:id/members`                 | Add members to a group `{ userIds }`                  |
| DELETE    | `/api/conversations/:id/members/:userId`         | Remove a member (admin) or leave the group (yourself) |
| GET       | `/api/conversations/:id/messages?before=&limit=` | Message history (cursor pagination)                   |
| POST      | `/api/upload`                                    | Upload a file (multipart `file`)                      |

All endpoints except register/login need `Authorization: Bearer <token>`.

## 📡 Socket.IO events

| Direction       | Event                               | Payload                                                          |
| --------------- | ----------------------------------- | ---------------------------------------------------------------- |
| client → server | `message:send`                      | `{ conversationId, body, attachment }` (with ack)                |
| client → server | `message:edit` / `message:delete`   | `{ id, body }` / `{ id }`                                        |
| client → server | `typing`                            | `{ conversationId, isTyping }`                                   |
| client → server | `conversation:read`                 | `{ conversationId }`                                             |
| server → client | `message:new` / `message:updated`   | message object                                                   |
| server → client | `message:status`                    | `{ conversationId, statuses: [{ id, status }] }`                 |
| server → client | `typing`                            | `{ conversationId, userId, username, isTyping }`                 |
| server → client | `presence:list` / `presence:update` | online ids / `{ userId, online, last_seen }`                     |
| server → client | `conversation:new`                  | conversation object (also sent to newly added members)           |
| server → client | `conversation:updated`              | updated group (members or admin changed)                         |
| server → client | `conversation:removed`              | `{ conversationId }` (you were removed or the group was deleted) |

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

| Part     | Service                | Settings                                                                                                                                          |
| -------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database | **Neon** (PostgreSQL)  | Direct connection string (pooling off). Run `npm run db:init` once against it                                                                     |
| Backend  | **Render** web service | Root directory `server`, build `npm install`, start `npm start`, env: `DATABASE_URL`, `DB_SSL=true`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL` |
| Frontend | **Vercel**             | Root directory `client`, framework Vite, build `npm run build`, output `dist`, env: `VITE_API_URL` (type Config)                                  |

Every merge into `main` redeploys the sites automatically.

**Free-tier limits:** the Render backend sleeps after 15 minutes of inactivity, and files uploaded to the server disk are lost when it restarts. For permanent storage, move `middleware/upload.js` to Cloudinary or S3.

## 🌿 Git workflow

- `main` is production and always deployable.
- `develop` is where finished features are combined.
- Each task is built on a `feature/…` branch, merged into `develop` by pull request, and `develop` is merged into `main` for releases.

## 👥 Our Team

| Contributor     | Role                             | GitHub                                                               |
| --------------- | -------------------------------- | -------------------------------------------------------------------- |
| Deepak Gupta    | Frontend Developer, project lead | [@DeepakGupta2006](https://github.com/DeepakGupta2006)               |
| Shivam Mallah   | Backend Developer                | [@Shivam-Mallah](https://github.com/Shivam-Mallah)                   |
| Ajay Bhuyan     | Database Developer               | [@AjayBhuyan2006](https://github.com/AjayBhuyan2006)                 |
| Siddhesh Chavan | Real-Time Developer              | [@chavansiddhesh554-cell](https://github.com/chavansiddhesh554-cell) |

## 📊 GitHub Contributors

[![Contributors](https://contrib.rocks/image?repo=DeepakGupta2006/ConnectX-Real-Time-Chat-App)](https://github.com/DeepakGupta2006/ConnectX-Real-Time-Chat-App/graphs/contributors)

## 📄 License

This project was built for learning and as a team project. Add a license file if you plan to share it publicly.
