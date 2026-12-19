import { check, checkTransport, HttpError, json, readBody } from './http.js';
import { login, register, adminLogin, logout, requireMember, requireAdmin } from './auth.js';
import { accounts, reviewAccount, setPolicy } from './admin.js';
import { profile, avatar } from './profile.js';
import * as community from './community.js';

const routes = new Map([
  ['POST /api/auth/register', ['public', register]],
  ['POST /api/auth/login', ['public', login]],
  ['POST /api/auth/logout', ['public', ctx => logout(ctx, 'member')]],
  ['GET /api/auth/me', ['member', profile]],
  ['POST /api/auth/avatar', ['member', avatar]],
  ['POST /api/admin/login', ['public', adminLogin]],
  ['POST /api/admin/logout', ['public', ctx => logout(ctx, 'admin')]],
  ['GET /api/admin/accounts', ['admin', accounts]],
  ['POST /api/admin/accounts', ['admin', reviewAccount]],
  ['PUT /api/admin/settings', ['admin', setPolicy]],
  ['GET /api/notifications', ['member', community.notifications]],
  ['POST /api/notifications', ['member', community.markRead]],
  ['GET /api/applications', ['member', community.applications]],
  ['POST /api/applications', ['member', community.apply]],
  ['GET /api/guarantor', ['member', community.guarantorRequests]],
  ['POST /api/guarantor', ['member', community.guarantee]],
  ['GET /api/members/avatar', ['public', community.memberAvatar]],
  ['GET /api/members', ['public', community.directory]],
  ['POST /api/members', ['member', community.registerMember]],
  ['GET /api/members?status=pending', ['admin', community.pendingMembers]],
  ['GET /api/applications?status=pending', ['admin', community.pendingApplications]],
  ['PUT /api/members', ['admin', community.reviewCommunity]],
  ['PUT /api/applications', ['admin', community.reviewCommunity]]
]);

export async function api(request, env) {
  try {
    const url = new URL(request.url);
    checkTransport(request, url);
    let route = request.method + ' ' + url.pathname;
    if (['GET /api/members', 'GET /api/applications'].includes(route) && url.searchParams.get('status') === 'pending') {
      route += '?status=pending';
    }
    check(routes.has(route), '接口不存在', 404);
    const [scope, handler] = routes.get(route);
    const ctx = { request, url, env, db: env.DB };
    if (scope === 'admin') await requireAdmin(ctx);
    if (scope === 'member') ctx.user = await requireMember(ctx);
    if (request.method !== 'GET' && handler !== avatar) ctx.body = await readBody(request);
    return await handler(ctx);
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    // Never log request bodies, cookies or raw exceptions from the database.
    console.error('API failure', request.method, new URL(request.url).pathname, error.name);
    return json({ error: '服务暂时不可用，请稍后重试' }, 500);
  }
}

export default {
  fetch(request, env) {
    return new URL(request.url).pathname.startsWith('/api/') ? api(request, env) : env.ASSETS.fetch(request);
  }
};
