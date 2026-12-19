export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function check(condition, message, status = 400) {
  if (!condition) throw new HttpError(status, message);
}

export function json(data = {}, status = 200, cookie) {
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (cookie) headers['Set-Cookie'] = cookie;
  return Response.json({ success: status < 400, ...data }, { status, headers });
}

export function field(value, label, max, required = false) {
  const text = value ?? '';
  check(typeof text === 'string' && text.trim().length <= max, `${label}最多 ${max} 个字符`);
  check(!required || text.trim(), `请填写${label}`);
  return text.trim();
}

export async function readBody(request) {
  const origin = request.headers.get('Origin');
  check(!origin || origin === new URL(request.url).origin, '请在本站提交', 403);
  const type = request.headers.get('Content-Type')?.split(';')[0].toLowerCase();
  check(type === 'application/json', '请提交 JSON 数据', 415);
  check(Number(request.headers.get('Content-Length')) <= 16384, '提交内容过长', 413);
  const body = await request.json().catch(() => null);
  check(body && typeof body === 'object' && !Array.isArray(body), '无效的请求数据');
  return body;
}
