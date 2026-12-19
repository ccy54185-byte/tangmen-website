import { check, field, json } from './http.js';

export async function accounts({ db, url }) {
  const status = url.searchParams.get('status') || '';
  check(['', 'pending', 'approved', 'rejected', 'revoked'].includes(status), '无效的筛选条件');
  const query = field(url.searchParams.get('q'), '搜索内容', 30);
  const page = Number(url.searchParams.get('page') || 1);
  check(Number.isSafeInteger(page) && page > 0 && page <= 1000000, '无效的页码');
  const pageSize = 20;
  const source = `FROM account_reviews r JOIN users u ON u.id = r.user_id
    WHERE (instr(lower(u.nickname), lower(?1)) OR instr(lower(r.position), lower(?1)))`;
  const [policy, counts, rows] = await db.batch([
    db.prepare('SELECT auto_approve FROM registration_settings WHERE id = 1'),
    db.prepare(`SELECT r.status, count(*) AS total ${source} GROUP BY r.status`).bind(query),
    db.prepare(`SELECT u.id, u.nickname, u.created_at, r.position, r.status, r.reviewed_at
      ${source} AND (?2 = '' OR r.status = ?2)
      ORDER BY r.status = 'pending' DESC, u.id DESC LIMIT ?3 OFFSET ?4`)
      .bind(query, status, pageSize, (page - 1) * pageSize)
  ]);
  return json({
    autoApprove: Boolean(policy.results[0].auto_approve),
    counts: Object.fromEntries(counts.results.map(row => [row.status, row.total])),
    accounts: rows.results, pageSize
  });
}

export async function setPolicy({ db, body }) {
  check(typeof body.autoApprove === 'boolean', '请选择审核方式');
  await db.prepare('UPDATE registration_settings SET auto_approve = ? WHERE id = 1')
    .bind(Number(body.autoApprove)).run();
  return json();
}

export async function reviewAccount({ db, body }) {
  const { action, id } = body;
  check(Number.isSafeInteger(id) && id > 0 && ['approve', 'reject', 'revoke'].includes(action), '无效的操作');
  const status = { approve: 'approved', reject: 'rejected', revoke: 'revoked' }[action];
  const expected = action === 'revoke' ? 'approved' : 'pending';
  const statements = [
    db.prepare(`UPDATE account_reviews SET status = ?, reviewed_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND status = ? RETURNING user_id`).bind(status, id, expected)
  ];
  if (action === 'revoke') {
    // Keep the name reserved and retain the review record. Never mutate a pending account.
    const revoked = "SELECT user_id FROM account_reviews WHERE user_id = ? AND status = 'revoked'";
    statements.push(
      db.prepare(`DELETE FROM sessions WHERE user_id IN (${revoked})`).bind(id),
      db.prepare(`UPDATE users SET password_hash = '', avatar_url = '', updated_at = CURRENT_TIMESTAMP
        WHERE id IN (${revoked})`).bind(id)
    );
  }
  const [change] = await db.batch(statements);
  check(change.results.length, '该申请已处理或账号状态已改变，请刷新列表', 409);
  return json({ status });
}
