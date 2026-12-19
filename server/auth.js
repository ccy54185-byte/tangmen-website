import { check, field, json } from './http.js';

const encoder = new TextEncoder();
const hex = buffer => Array.from(new Uint8Array(buffer), n => n.toString(16).padStart(2, '0')).join('');
const random = bytes => hex(crypto.getRandomValues(new Uint8Array(bytes)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
const equal = (a, b) => crypto.subtle.timingSafeEqual(encoder.encode(a), encoder.encode(b));

async function passwordHash(password, salt = random(16)) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000
  }, key, 256);
  return `pbkdf2-sha256$100000$${salt}$${hex(bits)}`;
}

// Use the Cloudflare-provided address and expire buckets even if the caller keeps retrying.
async function throttle({ request, db }, scope, limit) {
  const bucket = await digest(scope + ':' + (request.headers.get('CF-Connecting-IP') || 'local'));
  const [, , attempt] = await db.batch([
    db.prepare('DELETE FROM auth_limits WHERE expires_at <= unixepoch()'),
    db.prepare('DELETE FROM sessions WHERE expires_at <= unixepoch()'),
    db.prepare(`INSERT INTO auth_limits VALUES (?, 1, unixepoch() + 300)
      ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1 RETURNING attempts`).bind(bucket)
  ]);
  check(attempt.results[0].attempts <= limit, '尝试次数过多，请在 5 分钟后重试', 429);
}

export async function register(ctx) {
  const { db, body } = ctx;
  const nickname = field(body.nickname, '用户名', 20, true);
  check(/^[\p{L}\p{N}_.·-]{2,20}$/u.test(nickname), '用户名需为 2–20 个字，可用中英文、数字和 _ . · -');
  check(!['admin', '超级管理员'].includes(nickname.normalize('NFKC').toLowerCase()), '该用户名为系统保留名称');
  const position = field(body.position, '职位', 30, true);
  check(!/[\p{C}<>]/u.test(position), '请填写有效的职位');
  const { password } = body;
  check(typeof password === 'string' && password.trim() && password.length >= 8 && password.length <= 128,
    '密码需为 8–128 个字符，不能全为空格');
  await throttle(ctx, 'register', 10);
  const hash = await passwordHash(password);
  try {
    // D1 batches are transactional. Read the current policy inside the same write transaction.
    const [, review] = await db.batch([
      db.prepare('INSERT INTO users (nickname, password_hash) VALUES (?, ?)').bind(nickname, hash),
      db.prepare(`INSERT INTO account_reviews (user_id, position, status, reviewed_at)
        SELECT u.id, ?, CASE WHEN s.auto_approve THEN 'approved' ELSE 'pending' END,
          CASE WHEN s.auto_approve THEN CURRENT_TIMESTAMP END
        FROM users u CROSS JOIN registration_settings s WHERE u.nickname = ? AND s.id = 1
        RETURNING status`).bind(position, nickname)
    ]);
    return json({ status: review.results[0].status }, 201);
  } catch (error) {
    check(!error.message.includes('UNIQUE constraint failed: users.nickname'), '该用户名已被使用', 409);
    throw error;
  }
}

// A separate, short-lived admin cookie lets the owner also use an ordinary member account.
// Rotating ADMIN_PASSWORD invalidates all existing admin sessions.
function cookieName(ctx, scope) {
  const secure = ctx.url.protocol === 'https:';
  return (secure ? '__Host-' : '') + 'tm_' + scope;
}

function cookie(ctx, scope, token, seconds) {
  const secure = ctx.url.protocol === 'https:' ? '; Secure' : '';
  return `${cookieName(ctx, scope)}=${token}; Max-Age=${seconds}; Path=/; HttpOnly; SameSite=Strict${secure}`;
}

async function tokenHash(ctx, scope, token) {
  return digest(scope === 'admin' ? token + ':' + ctx.env.ADMIN_PASSWORD : token);
}

function sessionKey(ctx, scope) {
  const name = cookieName(ctx, scope) + '=';
  const entry = ctx.request.headers.get('Cookie')?.split(/;\s*/).find(c => c.startsWith(name));
  return entry ? tokenHash(ctx, scope, entry.slice(name.length)) : null;
}

async function issue(ctx, scope, userId) {
  const token = random(32);
  const seconds = scope === 'admin' ? 3600 : 7 * 86400;
  const hash = await tokenHash(ctx, scope, token);
  const previous = await sessionKey(ctx, scope);
  const statements = [];
  if (previous) statements.push(ctx.db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(previous));
  statements.push(ctx.db.prepare(`INSERT INTO sessions(token_hash, scope, user_id, expires_at)
    VALUES (?, ?, ?, unixepoch() + ?)`).bind(hash, scope, userId, seconds));
  await ctx.db.batch(statements);
  return json({}, 200, cookie(ctx, scope, token, seconds));
}

export async function login(ctx) {
  const { db, body } = ctx;
  const nickname = field(body.nickname, '用户名', 20, true);
  const { password } = body;
  check(typeof password === 'string' && password.length > 0 && password.length <= 1024, '请输入有效的密码');
  await throttle(ctx, 'login', 20);
  const user = await db.prepare(`SELECT u.id, u.password_hash, r.status FROM users u
    JOIN account_reviews r ON r.user_id = u.id WHERE u.nickname = ?`).bind(nickname).first();
  const stored = user?.password_hash || '';
  const legacy = /^[a-f0-9]{64}$/.test(stored);
  const hash = legacy ? await digest(password + nickname) : await passwordHash(password, stored.split('$')[2]);
  check(stored.length === hash.length && equal(hash, stored), '用户名或密码错误', 401);
  check(user.status !== 'pending', '申请正在审核中，通过后即可登录', 403);
  check(user.status === 'approved', '注册申请未通过，请联系管理员', 403);
  if (legacy) {
    await db.prepare('UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?')
      .bind(await passwordHash(password), user.id, stored).run();
  }
  return issue(ctx, 'member', user.id);
}

export async function adminLogin(ctx) {
  const secret = ctx.env.ADMIN_PASSWORD;
  check(secret?.trim().length >= 16, '管理后台尚未配置，请先设置 Cloudflare 密钥', 503);
  await throttle(ctx, 'admin', 8);
  const { password } = ctx.body;
  check(typeof password === 'string' && equal(await digest(password), await digest(secret)), '管理员密码错误', 401);
  return issue(ctx, 'admin', null);
}

export async function logout(ctx, scope) {
  const key = await sessionKey(ctx, scope);
  if (key) await ctx.db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(key).run();
  return json({}, 200, cookie(ctx, scope, '', 0));
}

export async function requireAdmin(ctx) {
  const key = await sessionKey(ctx, 'admin');
  const admin = key && ctx.env.ADMIN_PASSWORD?.trim().length >= 16 && await ctx.db.prepare(
    "SELECT 1 FROM sessions WHERE token_hash = ? AND scope = 'admin' AND expires_at > unixepoch()"
  ).bind(key).first();
  check(admin, '请先登录管理后台', 401);
}

export async function requireMember(ctx) {
  const key = await sessionKey(ctx, 'member');
  const user = key && await ctx.db.prepare(`SELECT u.id, u.nickname, r.position, u.created_at
    FROM sessions s JOIN users u ON u.id = s.user_id JOIN account_reviews r ON r.user_id = u.id
    WHERE s.token_hash = ? AND s.scope = 'member' AND s.expires_at > unixepoch() AND r.status = 'approved'`)
    .bind(key).first();
  check(user, '请先登录', 401);
  return user;
}
