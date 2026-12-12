// Owner: Member 2 (Backend Developer) - end-to-end API + Socket.IO test (auth, chat, groups, files, presence, security rules)
import { io } from 'socket.io-client';
import assert from 'node:assert/strict';

// Run the server first (npm run dev), then: npm test --prefix server
const API = process.env.API_URL || 'http://localhost:5000';
const sfx = Date.now().toString().slice(-6);
const j = async (path, { method = 'GET', body, token } = {}) => {
  const r = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json() };
};
const connect = (token) =>
  new Promise((res, rej) => {
    const s = io(API, { auth: { token }, transports: ['websocket'] });
    s.on('presence:list', (l) => { s.__list = l; });
    s.on('connect', () => res(s));
    s.on('connect_error', rej);
  });
const once = (s, ev, pred = () => true, ms = 3000) =>
  new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout waiting ' + ev)), ms);
    const h = (d) => { if (pred(d)) { clearTimeout(t); s.off(ev, h); res(d); } };
    s.on(ev, h);
  });
const emit = (s, ev, p) => new Promise((res) => s.emit(ev, p, res));
const ok = (m) => console.log('  ✓', m);

// ---- auth
const reg = async (n) => (await j('/api/auth/register', { method: 'POST', body: { username: n + sfx, email: `${n}${sfx}@x.com`, password: 'password123' } }));
const A = await reg('alice'), B = await reg('bob'), C = await reg('carol');
assert.equal(A.status, 201); ok('register');
assert.equal((await reg('alice')).status, 409); ok('duplicate rejected');
assert.equal((await j('/api/auth/register', { method: 'POST', body: { username: 'x', email: 'bad', password: '1' } })).status, 400); ok('validation');
const login = await j('/api/auth/login', { method: 'POST', body: { email: `alice${sfx}@x.com`, password: 'password123' } });
assert.equal(login.status, 200); assert.ok(!('password_hash' in login.data.user)); ok('login, no hash leaked');
assert.equal((await j('/api/auth/login', { method: 'POST', body: { email: `alice${sfx}@x.com`, password: 'nope' } })).status, 401); ok('bad password 401');
assert.equal((await j('/api/users/me')).status, 401); ok('protected route 401');
const ta = A.data.token, tb = B.data.token, tc = C.data.token;
const ida = A.data.user.id, idb = B.data.user.id, idc = C.data.user.id;

const s = await j(`/api/users?q=bob${sfx}`, { token: ta });
assert.equal(s.data.users.length, 1); ok('user search');
const up = await j('/api/users/me', { method: 'PUT', token: ta, body: { avatar_url: 'javascript:alert(1)' } });
assert.equal(up.status, 400); ok('bad avatar rejected');

// ---- socket auth
await assert.rejects(connect('garbage')); ok('socket rejects bad token');

// ---- DM, delivery while offline, presence
const sa = await connect(ta);
const dm = await j('/api/conversations/direct', { method: 'POST', token: ta, body: { userId: idb } });
assert.equal(dm.status, 201); const cid = dm.data.conversation.id;
const dm2 = await j('/api/conversations/direct', { method: 'POST', token: ta, body: { userId: idb } });
assert.equal(dm2.data.conversation.id, cid); ok('DM reused, not duplicated');

const r1 = await emit(sa, 'message:send', { conversationId: cid, body: 'hello bob (offline)' });
assert.equal(r1.ok, true); assert.equal(r1.message.status, 'sent'); ok('send to offline user -> status sent');

// bob comes online: gets presence list, sees alice, ticks become delivered
const stP = once(sa, 'message:status', (d) => d.conversationId === cid);
const presP = once(sa, 'presence:update', (d) => d.userId === idb && d.online);
const sb = await connect(tb);
const st = await stP; assert.equal(st.statuses[0].status, 'delivered'); ok('offline msg marked delivered on connect');
await presP; ok('presence:update online broadcast');
await new Promise((r) => setTimeout(r, 300)); assert.ok(sb.__list.includes(ida)); ok('presence:list contains alice');

const convs = await j('/api/conversations', { token: tb });
assert.equal(convs.data.conversations[0].unread, 1);
assert.equal(convs.data.conversations[0].name, 'alice' + sfx); ok('bob sees unread=1 and DM named after alice');

// typing + live message + read receipts
const typP = once(sb, 'typing'); sa.emit('typing', { conversationId: cid, isTyping: true });
assert.equal((await typP).isTyping, true); ok('typing indicator');
const newP = once(sb, 'message:new');
const r2 = await emit(sa, 'message:send', { conversationId: cid, body: 'hello bob (online)' });
assert.equal(r2.message.status, 'delivered'); assert.equal((await newP).body, 'hello bob (online)'); ok('live message, status delivered');
const readP = once(sa, 'message:status', (d) => d.statuses.some((x) => x.status === 'read'));
await emit(sb, 'conversation:read', { conversationId: cid });
await readP; ok('sender gets read receipt');
assert.equal((await j('/api/conversations', { token: tb })).data.conversations[0].unread, 0); ok('unread reset to 0');

// edit / delete rules
const updP = once(sa, 'message:updated');
assert.equal((await emit(sb, 'message:edit', { id: r1.message.id, body: 'hax' })).ok, false); ok("can't edit others' messages");
await emit(sa, 'message:edit', { id: r1.message.id, body: 'hello bob (edited)' });
const upd = await updP; assert.ok(upd.edited_at); ok('edit broadcast');
await emit(sa, 'message:delete', { id: r2.message.id });
const hist = await j(`/api/conversations/${cid}/messages`, { token: tb });
const del = hist.data.messages.find((m) => m.id === r2.message.id);
assert.equal(del.deleted, true); assert.equal(del.body, null); ok('soft delete hides body');

// attachment validation + real upload
assert.equal((await emit(sa, 'message:send', { conversationId: cid, attachment: { file_url: 'javascript:alert(1)' } })).ok, false); ok('malicious attachment url rejected');
const fd = new FormData(); fd.append('file', new Blob(['hello file']), 'note.txt');
const upl = await fetch(API + '/api/upload', { method: 'POST', headers: { Authorization: `Bearer ${ta}` }, body: fd });
assert.equal(upl.status, 201); const file = await upl.json();
const fd2 = new FormData(); fd2.append('file', new Blob(['<script>']), 'evil.html');
assert.equal((await fetch(API + '/api/upload', { method: 'POST', headers: { Authorization: `Bearer ${ta}` }, body: fd2 })).status, 400); ok('html upload blocked');
const rf = await emit(sa, 'message:send', { conversationId: cid, attachment: file });
assert.equal(rf.ok, true);
const dl = await fetch(API + file.file_url); assert.equal(await dl.text(), 'hello file'); ok('upload -> send -> download');

// pagination
let limited = 0;
for (let i = 0; i < 40; i++) { const r = await emit(sa, 'message:send', { conversationId: cid, body: 'spam' + i }); if (!r.ok && r.error === 'Slow down a little') limited++; }
assert.ok(limited > 0); ok('rate limiter kicks in on spam (' + limited + ' blocked)');
for (let k = 0; k < 3; k++) { const x = await connect(ta); for (let i = 0; i < 12; i++) await emit(x, 'message:send', { conversationId: cid, body: 'm' + k + '-' + i }); x.disconnect(); }
const p1 = (await j(`/api/conversations/${cid}/messages?limit=30`, { token: tb })).data;
assert.equal(p1.messages.length, 30); assert.equal(p1.hasMore, true);
const p2 = (await j(`/api/conversations/${cid}/messages?limit=30&before=${p1.messages[0].id}`, { token: tb })).data;
assert.ok(p2.messages.length > 0 && p2.messages.at(-1).id < p1.messages[0].id); ok('cursor pagination');

// ---- group + access control
const sc = await connect(tc);
const grpP = once(sc, 'conversation:new');
const g = await j('/api/conversations/group', { method: 'POST', token: ta, body: { name: 'Team', memberIds: [idb, idc] } });
assert.equal(g.status, 201);
assert.equal((await grpP).name, 'Team'); ok('group created, carol sidebar updated live');
const gid = g.data.conversation.id;
const gm = once(sc, 'message:new');
const sa2 = await connect(ta); await emit(sa2, 'message:send', { conversationId: gid, body: 'hi team' });
assert.equal((await gm).body, 'hi team'); ok('group message reaches members');

const sOut = await connect((await reg('dave')).data.token);
assert.equal((await emit(sOut, 'message:send', { conversationId: gid, body: 'intrude' })).ok, false); ok("non-member can't send");
const outsiderToken = (await reg('erin')).data.token;
assert.equal((await j(`/api/conversations/${gid}/messages`, { token: outsiderToken })).status, 403); ok("non-member can't read history");

// ---- group member management (add / remove / leave / admin hand-over)
const F = await reg('fran'); const tf = F.data.token, idf = F.data.user.id;
assert.equal((await j(`/api/conversations/${gid}/members`, { method: 'POST', token: outsiderToken, body: { userIds: [idf] } })).status, 404); ok("outsider can't add members");
const sf = await connect(tf);
const fNewP = once(sf, 'conversation:new', (c) => c.id === gid);
const gUpdP = once(sc, 'conversation:updated', (c) => c.id === gid && c.members.length === 4);
const addR = await j(`/api/conversations/${gid}/members`, { method: 'POST', token: ta, body: { userIds: [idf, idf, 999999] } });
assert.equal(addR.status, 200); assert.deepEqual(addR.data.added, [idf]); assert.equal(addR.data.conversation.members.length, 4);
assert.equal((await fNewP).name, 'Team'); assert.equal((await gUpdP).created_by, ida); ok('member added: new member sees the group, others see 4 members live');
const fMsg = once(sc, 'message:new', (m) => m.body === 'hello from fran');
assert.equal((await emit(sf, 'message:send', { conversationId: gid, body: 'hello from fran' })).ok, true);
assert.equal((await fMsg).conversation_id, gid); ok('new member can chat right away');

assert.equal((await j(`/api/conversations/${gid}/members/${idb}`, { method: 'DELETE', token: tc })).status, 403); ok("non-admin can't remove others");

const fGone = once(sf, 'conversation:removed', (d) => d.conversationId === gid);
const gUpd2 = once(sc, 'conversation:updated', (c) => c.id === gid && c.members.length === 3);
const rmR = await j(`/api/conversations/${gid}/members/${idf}`, { method: 'DELETE', token: ta });
assert.equal(rmR.status, 200); assert.equal(rmR.data.conversation.members.length, 3);
await fGone; await gUpd2; ok('admin removed fran: her sidebar loses the group live, others update');
assert.equal((await emit(sf, 'message:send', { conversationId: gid, body: 'still here?' })).ok, false); ok('removed member can no longer send');
assert.equal((await j(`/api/conversations/${gid}/messages`, { token: tf })).status, 403); ok('removed member can no longer read');

const gUpd3 = once(sc, 'conversation:updated', (c) => c.id === gid && c.members.length === 2);
assert.equal((await j(`/api/conversations/${gid}/members/${idb}`, { method: 'DELETE', token: tb })).status, 200); await gUpd3; ok('member can leave on their own');

const gUpd4 = once(sc, 'conversation:updated', (c) => c.id === gid && c.created_by === idc);
assert.equal((await j(`/api/conversations/${gid}/members/${ida}`, { method: 'DELETE', token: ta })).status, 200);
assert.equal((await gUpd4).members.length, 1); ok('admin left: admin role passes to the next member');

assert.equal((await j(`/api/conversations/${gid}/members/${idc}`, { method: 'DELETE', token: tc })).status, 200);
assert.equal((await j('/api/conversations', { token: tc })).data.conversations.some((c) => c.id === gid), false); ok('last member left: empty group is deleted');

// ---- v2: files live in the database (profile photos survive restarts)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const fdp = new FormData(); fdp.append('file', new Blob([PNG], { type: 'image/png' }), 'me.png');
const pu = await fetch(API + '/api/upload', { method: 'POST', headers: { Authorization: `Bearer ${ta}` }, body: fdp });
assert.equal(pu.status, 201); const png = await pu.json();
const pg = await fetch(API + png.file_url);
assert.equal(pg.status, 200); assert.equal(pg.headers.get('content-type'), 'image/png');
assert.equal(pg.headers.get('x-content-type-options'), 'nosniff'); assert.ok(pg.headers.get('cache-control').includes('immutable'));
assert.deepEqual(Buffer.from(await pg.arrayBuffer()), PNG); ok('image stored in database and served with the right headers');
assert.equal((await fetch(API + '/uploads/doesnotexist.png')).status, 404); ok('missing file -> 404');
const txt = await fetch(API + file.file_url); assert.equal(txt.headers.get('content-disposition'), 'attachment'); ok('documents download instead of opening');
const av = await j('/api/users/me', { method: 'PUT', token: ta, body: { avatar_url: png.file_url } });
assert.equal(av.status, 200); assert.equal((await j('/api/users/me', { token: ta })).data.user.avatar_url, png.file_url); ok('profile photo saved and returned');

// ---- v2: reply to a message
const ra = await connect(ta), rb = await connect(tb);
const orig = (await emit(ra, 'message:send', { conversationId: cid, body: 'original question' })).message;
const repP = once(ra, 'message:new', (m) => m.reply?.id === orig.id);
const rep = await emit(rb, 'message:send', { conversationId: cid, body: 'my answer', replyToId: orig.id });
assert.equal(rep.ok, true); assert.equal(rep.message.reply.id, orig.id);
assert.equal(rep.message.reply.body, 'original question'); assert.equal(rep.message.reply.sender_name, 'alice' + sfx);
await repP; ok('reply is delivered live with the quoted message');
assert.equal((await emit(rb, 'message:send', { conversationId: cid, body: 'x', replyToId: 99999999 })).ok, false); ok('reply to a missing message rejected');
const dm3 = (await j('/api/conversations/direct', { method: 'POST', token: ta, body: { userId: idc } })).data.conversation.id;
const foreign = (await emit(ra, 'message:send', { conversationId: dm3, body: 'private to carol' })).message;
assert.equal((await emit(rb, 'message:send', { conversationId: cid, body: 'x', replyToId: foreign.id })).ok, false); ok('cannot reply to a message from a different chat');
const histR = (await j(`/api/conversations/${cid}/messages?limit=100`, { token: ta })).data.messages;
assert.equal(histR.find((m) => m.id === rep.message.id).reply.body, 'original question'); ok('reply quote is part of the history');

// ---- v2: reactions
const reactP = once(ra, 'message:reaction', (d) => d.messageId === rep.message.id && d.reactions.length === 1);
assert.equal((await emit(rb, 'message:react', { id: rep.message.id, emoji: '👍' })).ok, true);
const r1d = await reactP; assert.deepEqual(r1d.reactions, [{ user_id: idb, emoji: '👍' }]); ok('reaction broadcast live');
await emit(rb, 'message:react', { id: rep.message.id, emoji: '❤️' });
let rh = (await j(`/api/conversations/${cid}/messages?limit=100`, { token: ta })).data.messages.find((m) => m.id === rep.message.id);
assert.deepEqual(rh.reactions, [{ user_id: idb, emoji: '❤️' }]); ok('a new reaction replaces my old one');
await emit(ra, 'message:react', { id: rep.message.id, emoji: '😂' });
rh = (await j(`/api/conversations/${cid}/messages?limit=100`, { token: ta })).data.messages.find((m) => m.id === rep.message.id);
assert.equal(rh.reactions.length, 2); ok('two people can react to the same message');
assert.equal((await emit(ra, 'message:react', { id: rep.message.id, emoji: '💩' })).ok, false); ok('unknown emoji rejected');
assert.equal((await emit(sc, 'message:react', { id: rep.message.id, emoji: '👍' })).ok, false); ok('non-member cannot react');
await emit(ra, 'message:react', { id: rep.message.id, emoji: null });
rh = (await j(`/api/conversations/${cid}/messages?limit=100`, { token: tb })).data.messages.find((m) => m.id === rep.message.id);
assert.equal(rh.reactions.length, 1); ok('reaction can be removed');
await emit(ra, 'message:delete', { id: orig.id });
const afterDel = (await j(`/api/conversations/${cid}/messages?limit=100`, { token: tb })).data.messages.find((m) => m.id === rep.message.id);
assert.equal(afterDel.reply.deleted, true); assert.equal(afterDel.reply.body, null); ok('quote of a deleted message hides its text');
assert.equal((await emit(rb, 'message:react', { id: orig.id, emoji: '👍' })).ok, false); ok('cannot react to a deleted message');
ra.disconnect(); rb.disconnect();

// ---- multi-tab presence + last seen
const sb2 = await connect(tb);
sb.disconnect(); await new Promise((r) => setTimeout(r, 400));
assert.ok((await j('/api/users?q=bob' + sfx, { token: ta })).data.users.length === 1);
const offP = once(sa, 'presence:update', (d) => d.userId === idb && !d.online);
sb2.disconnect();
assert.ok((await offP).last_seen); ok('offline only after last tab closes, last_seen set');

// ---- v3: contact info, About, shared media, change password
const prof = await j(`/api/users/${idb}`, { token: ta });
assert.equal(prof.status, 200); assert.equal(prof.data.user.username, 'bob' + sfx);
assert.ok(!('email' in prof.data.user) && !('password_hash' in prof.data.user)); ok('public profile has no email / hash');
assert.equal(prof.data.user.about, 'Hey there! I am using ConnectX'); ok('default About');
assert.equal((await j('/api/users/999999', { token: ta })).status, 404); ok('unknown profile 404');
assert.equal((await j(`/api/users/${idb}`)).status, 401); ok('profile needs login');
assert.equal((await j('/api/users/me', { method: 'PUT', token: tb, body: { about: 'Busy coding' } })).data.user.about, 'Busy coding');
assert.equal((await j(`/api/users/${idb}`, { token: ta })).data.user.about, 'Busy coding'); ok('About saved and visible to others');
assert.equal((await j('/api/users/me', { method: 'PUT', token: tb, body: { about: 'x'.repeat(141) } })).status, 400); ok('About too long rejected');
assert.equal((await j('/api/users/me', { method: 'PUT', token: tb, body: { about: '   ' } })).status, 400); ok('empty About rejected');
const mem = (await j('/api/conversations', { token: ta })).data.conversations.find((c) => c.id === cid).members.find((m) => m.id === idb);
assert.equal(mem.about, 'Busy coding'); ok('About included in conversation members');
const med = await j(`/api/conversations/${cid}/media`, { token: ta });
assert.equal(med.status, 200); assert.ok(med.data.media.length >= 1 && med.data.media[0].file_url.startsWith('/uploads/')); ok('shared media listed');
assert.equal((await j(`/api/conversations/${cid}/media`, { token: tc })).status, 403); ok('media is members-only');
assert.equal((await j('/api/users/me/password', { method: 'PUT', token: ta, body: { currentPassword: 'wrong', newPassword: 'newpassword1' } })).status, 400); ok('wrong current password rejected');
assert.equal((await j('/api/users/me/password', { method: 'PUT', token: ta, body: { currentPassword: 'password123', newPassword: 'short' } })).status, 400); ok('short new password rejected');
assert.equal((await j('/api/users/me/password', { method: 'PUT', token: ta, body: { currentPassword: 'password123', newPassword: 'newpassword1' } })).status, 200); ok('password changed');
assert.equal((await j('/api/auth/login', { method: 'POST', body: { email: `alice${sfx}@x.com`, password: 'password123' } })).status, 401);
assert.equal((await j('/api/auth/login', { method: 'POST', body: { email: `alice${sfx}@x.com`, password: 'newpassword1' } })).status, 200); ok('login works only with the new password');

// ---- v4: block + calls (alice <-> bob have a DM; carol is a stranger to alice)
const cA = await connect((await j('/api/auth/login', { method: 'POST', body: { email: `alice${sfx}@x.com`, password: 'newpassword1' } })).data.token);
const cB = await connect(tb);
const inviteB = once(cB, 'call:incoming');
let r = await emit(cA, 'call:invite', { toUserId: idb, video: true });
assert.equal(r.ok, true); const inc = await inviteB; assert.equal(inc.from.id, ida); assert.equal(inc.video, true); ok('call invite rings the other person');
r = await emit(cA, 'call:invite', { toUserId: idb }); assert.equal(r.ok, false); ok('cannot start a second call');
const cC = await connect(tc);
r = await emit(cC, 'call:invite', { toUserId: idb }); assert.equal(r.ok, false); ok('stranger cannot ring (no chat together)');
const accepted = once(cA, 'call:accepted');
assert.equal((await emit(cB, 'call:accept', { toUserId: ida })).ok, true); await accepted; ok('accept reaches the caller');
const sig = once(cB, 'call:signal');
await emit(cA, 'call:signal', { toUserId: idb, data: { type: 'offer', sdp: 'x' } });
assert.equal((await sig).data.type, 'offer'); ok('signalling is relayed');
await emit(cC, 'call:signal', { toUserId: idb, data: { type: 'offer' } });
const ended = once(cA, 'call:ended');
await emit(cB, 'call:end', { toUserId: ida }); assert.equal((await ended).userId, idb); ok('hang up ends it for both');
assert.equal((await emit(cA, 'call:invite', { toUserId: idb })).ok, true); await emit(cB, 'call:reject', { toUserId: ida }); ok('reject frees both lines');
assert.equal((await j('/api/users/blocked', { token: tb })).data.ids.length, 0);
assert.equal((await j(`/api/users/${ida}/block`, { method: 'POST', token: tb })).status, 200); ok('bob blocks alice');
assert.deepEqual((await j('/api/users/blocked', { token: tb })).data.ids, [ida]); ok('blocked list');
assert.equal((await j(`/api/users/${ida}`, { token: tb })).data.user.blocked_by_me, true);
assert.equal((await j(`/api/users/${idb}`, { token: ta })).data.user.blocked_by_me, false); ok('profile shows blocked_by_me only for the blocker');
let m1 = await emit(cA, 'message:send', { conversationId: cid, body: 'hello?' });
assert.equal(m1.ok, false); assert.ok(!/block/i.test(m1.error)); ok('blocked person cannot send (and is not told why)');
m1 = await emit(cB, 'message:send', { conversationId: cid, body: 'hi' });
assert.equal(m1.ok, false); assert.ok(/unblock/i.test(m1.error)); ok('blocker is told to unblock first');
assert.equal((await emit(cA, 'call:invite', { toUserId: idb })).ok, false); assert.equal((await emit(cB, 'call:invite', { toUserId: ida })).ok, false); ok('no calls either way while blocked');
assert.equal((await j(`/api/users/${idb}/block`, { method: 'POST', token: tb })).status, 400); ok('cannot block yourself');
assert.equal((await j(`/api/users/${ida}/block`, { method: 'DELETE', token: tb })).status, 200);
assert.equal((await emit(cA, 'message:send', { conversationId: cid, body: 'back again' })).ok, true); ok('unblock restores chatting');
// block hangs up a running call
await emit(cA, 'call:invite', { toUserId: idb }); await emit(cB, 'call:accept', { toUserId: ida });
const hung = once(cA, 'call:ended');
await j(`/api/users/${ida}/block`, { method: 'POST', token: tb }); await hung; ok('blocking ends a running call');
await j(`/api/users/${ida}/block`, { method: 'DELETE', token: tb });
// a group chat is not affected by blocking
const bg = await j('/api/conversations/group', { method: 'POST', token: ta, body: { name: 'Mix', memberIds: [idb] } });
await j(`/api/users/${ida}/block`, { method: 'POST', token: tb });
assert.equal((await emit(cA, 'message:send', { conversationId: bg.data.conversation.id, body: 'group msg' })).ok, true); ok('groups still work with a blocked member');
await j(`/api/users/${ida}/block`, { method: 'DELETE', token: tb });
// hang up if a person goes offline in a call
await emit(cA, 'call:invite', { toUserId: idb }); await emit(cB, 'call:accept', { toUserId: ida });
const drop = once(cB, 'call:ended'); sa.close(); sa2.close(); cA.close(); assert.equal((await drop).userId, ida); ok('call ends when a person disconnects');
[cB, cC].forEach((s) => s.close());

console.log('\nALL BACKEND CHECKS PASSED');
process.exit(0);
