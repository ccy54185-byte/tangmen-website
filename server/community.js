import { check, field, json } from './http.js';

const roles = ['门主', '唐主', '道官', '财政管理人员', '长老', '内门弟子', '外门弟子'];

function notify(db, id, type, title, content, relatedId) {
  return db.prepare(`INSERT INTO notifications(user_id, type, title, content, related_id)
    VALUES (?, ?, ?, ?, ?)`).bind(id, type, title, content, relatedId);
}

export async function notifications({ db, user, url }) {
  const unread = db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0').bind(user.id);
  if (url.searchParams.get('summary') === '1') {
    return json({ unread_count: await unread.first('n') });
  }
  const [count, list] = await db.batch([
    unread,
    db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50').bind(user.id)
  ]);
  return json({ unread_count: count.results[0].n, notifications: list.results });
}

export async function markRead({ db, user, body }) {
  const { mark_all, notification_id } = body;
  check(mark_all === true || Number.isSafeInteger(notification_id), '请选择通知');
  await db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND (? = 1 OR id = ?)')
    .bind(user.id, Number(mark_all === true), notification_id || 0).run();
  return json();
}

export async function applications({ db, user }) {
  const list = await db.prepare('SELECT * FROM applications WHERE applicant_id = ? ORDER BY id DESC')
    .bind(user.id).all();
  return json({ applications: list.results });
}

export async function apply({ db, user, body }) {
  const name = field(body.guarantor_name, '保人昵称', 20);
  const reason = field(body.reason, '申请理由', 1000);
  const guarantor = name && await db.prepare(`SELECT u.id FROM users u JOIN account_reviews r
    ON u.id = r.user_id WHERE u.nickname = ? AND r.status = 'approved'`).bind(name).first();
  check(!name || guarantor, '保人不存在，请检查昵称');
  check(guarantor?.id !== user.id, '不能指定自己为保人');
  const application = await db.prepare(`INSERT INTO applications
    (applicant_id, applicant_name, guarantor_id, guarantor_name, reason, status)
    SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS
      (SELECT 1 FROM applications WHERE applicant_id = ? AND status IN ('pending_guarantor','pending_review'))
    RETURNING id`).bind(user.id, user.nickname, guarantor?.id ?? null, name, reason,
      name ? 'pending_guarantor' : 'pending_review', user.id).first();
  check(application, '您已有待处理的申请', 409);
  const notices = [notify(db, user.id, 'application_submitted', '申请已提交',
    name ? `等待保人 ${name} 确认` : '申请已提交，等待审核', application.id)];
  if (name) notices.push(notify(db, guarantor.id, 'guarantor_request', `${user.nickname} 请求您做保人`,
    `申请人：${user.nickname}\n理由：${reason || '无'}`, application.id));
  await db.batch(notices);
  return json({ application_id: application.id }, 201);
}

export async function guarantorRequests({ db, user }) {
  const list = await db.prepare(`SELECT * FROM applications WHERE guarantor_id = ?
    AND status = 'pending_guarantor' ORDER BY id DESC`).bind(user.id).all();
  return json({ requests: list.results });
}

export async function guarantee({ db, user, body }) {
  const { action, application_id } = body;
  check(Number.isSafeInteger(application_id) && ['confirm', 'reject'].includes(action), '无效的操作');
  const confirm = action === 'confirm';
  const app = await db.prepare(`UPDATE applications SET status = ?, updated_at = CURRENT_TIMESTAMP,
    guarantor_confirmed_at = CASE WHEN ? THEN CURRENT_TIMESTAMP END
    WHERE id = ? AND guarantor_id = ? AND status = 'pending_guarantor' RETURNING applicant_id`)
    .bind(confirm ? 'pending_review' : 'rejected', Number(confirm), application_id, user.id).first();
  check(app, '申请不存在或已处理', 409);
  await notify(db, app.applicant_id, confirm ? 'guarantor_confirmed' : 'guarantor_rejected',
    `保人 ${user.nickname} 已${confirm ? '确认' : '拒绝'}`,
    confirm ? '您的申请已进入审核阶段' : '您的申请已被保人拒绝', application_id).run();
  return json();
}

export async function registerMember({ db, user, body }) {
  const { role } = body;
  check(roles.includes(role), '请选择有效的身份');
  const title = field(body.title, '头衔', 60);
  const bio = field(body.bio, '简介', 500);
  const registration = await db.prepare(`INSERT INTO member_registrations (user_id, nickname, role, title, bio)
    SELECT ?, ?, ?, ?, ? WHERE NOT EXISTS
      (SELECT 1 FROM member_registrations WHERE user_id = ? AND status = 'pending')
    RETURNING id`).bind(user.id, user.nickname, role, title, bio, user.id).first();
  check(registration, '您已有待审核的登记，请等待审批', 409);
  await notify(db, user.id, 'registration_pending', '身份登记已提交',
    `您的 ${role} 身份登记已提交，等待后台审批`, registration.id).run();
  return json({}, 201);
}

// The directory never includes large base64 images. Only a published profile can serve an avatar.
const published = `FROM member_registrations m JOIN users u ON m.user_id = u.id
  JOIN account_reviews r ON r.user_id = u.id WHERE r.status = 'approved' AND m.status = 'approved'`;

export async function directory({ db }) {
  const list = await db.prepare(`SELECT m.nickname, m.role, m.title, m.bio, m.created_at,
    CASE WHEN u.avatar_url != '' THEN '/api/members/avatar?id=' || m.id ELSE '' END AS avatar_url
    ${published} ORDER BY m.id`).all();
  return json({ members: list.results });
}

export async function memberAvatar({ db, url }) {
  const id = Number(url.searchParams.get('id'));
  check(Number.isSafeInteger(id) && id > 0, '无效的头像编号');
  const row = await db.prepare(`SELECT u.avatar_url ${published} AND m.id = ?`).bind(id).first();
  const data = row?.avatar_url || '';
  const match = /^data:(image\/(?:jpeg|png|gif|webp));base64,/.exec(data);
  check(match, '无头像', 404);
  const bytes = Uint8Array.fromBase64(data.slice(match[0].length));
  return new Response(bytes, { headers: {
    'Content-Type': match[1],
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  } });
}

// Joining the group and publishing a profile are independent from getting login access.
export async function pendingMembers({ db }) {
  const list = await db.prepare(`SELECT m.* FROM member_registrations m JOIN account_reviews r
    ON m.user_id = r.user_id WHERE m.status = 'pending' AND r.status = 'approved' ORDER BY m.id`).all();
  return json({ members: list.results });
}

export async function pendingApplications({ db }) {
  const list = await db.prepare(`SELECT a.* FROM applications a JOIN account_reviews r ON a.applicant_id = r.user_id
    WHERE a.status = 'pending_review' AND r.status = 'approved' ORDER BY a.id`).all();
  return json({ applications: list.results });
}

export async function reviewCommunity({ db, body, url }) {
  const member = url.pathname === '/api/members';
  const id = member ? body.registration_id : body.application_id;
  check(Number.isSafeInteger(id) && ['approve', 'reject'].includes(body.action), '无效的操作');
  const approved = body.action === 'approve';
  const status = approved ? 'approved' : 'rejected';
  const table = member ? 'member_registrations' : 'applications';
  const userId = member ? 'user_id' : 'applicant_id';
  const item = await db.prepare(`UPDATE ${table} SET status = ?, reviewer_id = 0,
    reviewed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND status = ? AND ${userId} IN (SELECT user_id FROM account_reviews WHERE status = 'approved')
    RETURNING ${userId} AS recipient`).bind(status, id, member ? 'pending' : 'pending_review').first();
  check(item, '申请不存在或已处理', 409);
  const title = (member ? '身份登记' : '入门申请') + (approved ? '已通过' : '未通过');
  await notify(db, item.recipient, (member ? 'registration_' : 'application_') + status, title,
    member && approved ? '信息已展示在门派架构中' : `您的${title}`, id).run();
  return json();
}
