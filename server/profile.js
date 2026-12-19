import { check, json } from './http.js';

export async function profile({ db, user, url }) {
  if (url.searchParams.get('summary') === '1') return json({ user: { nickname: user.nickname } });
  const row = await db.prepare('SELECT avatar_url FROM users WHERE id = ?').bind(user.id).first();
  return json({ user: { ...user, avatar_url: row.avatar_url } });
}

export async function avatar({ request, db, user }) {
  check(request.headers.get('X-Upload') === 'avatar', '无效的上传请求', 403);
  check(Number(request.headers.get('Content-Length')) <= 1100000, '头像最大为 1 MB', 413);
  const form = await request.formData().catch(() => null);
  const file = form?.get('avatar');
  check(file && ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.type),
    '请选择 JPG、PNG、GIF 或 WebP 图片');
  check(file.size > 0 && file.size <= 1048576, '头像最大为 1 MB');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  const data = `data:${file.type};base64,${btoa(binary)}`;
  await db.prepare(`UPDATE users SET avatar_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    AND EXISTS (SELECT 1 FROM account_reviews WHERE user_id = users.id AND status = 'approved')`)
    .bind(data, user.id).run();
  return json({ avatar_url: data });
}
