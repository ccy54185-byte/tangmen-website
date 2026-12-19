import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID, createHash } from 'node:crypto';
import { Miniflare } from 'miniflare';

const schema = (await readFile('schema.sql', 'utf8')).split(';').map(s => s.trim()).filter(Boolean);
const adminPassword = randomUUID();
const applicant = { nickname: '唐小七', password: randomUUID(), position: '门主' };

async function setup(t, secret = adminPassword) {
  const modules = {};
  for (const file of await readdir('server')) {
    modules[file] = { type: 'esm', contents: await readFile('server/' + file, 'utf8') };
  }
  const mf = new Miniflare({
    workers: [{ config: {
      name: 'site', compatibilityDate: '2026-05-01',
      manifest: { mainModule: 'worker.js', modulesRoot: process.cwd() + '/server', modules },
      env: { ADMIN_PASSWORD: { type: 'text', value: secret }, DB: { type: 'd1', id: 'DB' } },
      exports: {}
    } }]
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database('DB');
  const migrate = () => db.batch(schema.map(sql => db.prepare(sql)));
  await migrate();

  async function request(path, status, data, cookie = '', method = data ? 'POST' : 'GET', origin = 'https://site.test') {
    const res = await mf.dispatchFetch('https://site.test/api/' + path, {
      method, headers: { 'Content-Type': 'application/json', cookie, origin }, body: JSON.stringify(data)
    });
    const body = await res.json();
    assert.equal(res.status, status, `${method} ${path} returned ${res.status}: ${JSON.stringify(body)}`);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    assert.equal(body.success, status < 400);
    const setCookie = res.headers.get('Set-Cookie');
    if (setCookie) assert.match(setCookie, /; Path=\/; HttpOnly; SameSite=Strict; Secure/);
    return { ...body, cookie: setCookie?.split(';')[0] };
  }
  return { db, migrate, request };
}

test('manual review, access boundaries, profile approval and immediate revocation', async t => {
  const { request, db, migrate } = await setup(t);
  const { nickname, password } = applicant;
  const credentials = { nickname, password };
  const pending = await request('auth/register', 201, { ...applicant, status: 'approved', isAdmin: true });
  assert.equal(pending.status, 'pending');
  assert.equal(pending.cookie, undefined);
  await migrate();
  await request('auth/register', 409, applicant);
  await request('auth/login', 403, credentials);
  await request('auth/login', 401, { nickname, password: 'wrong' });
  await request('admin/accounts', 401);
  await request('admin/login', 401, { password: 'wrong' });
  const { cookie: admin } = await request('admin/login', 200, { password: adminPassword });
  const accounts = () => request('admin/accounts?q=门主', 200, undefined, admin);
  const list = await accounts();
  assert.equal(list.autoApprove, false);
  assert.equal(list.counts.pending, 1);
  assert.ok(!JSON.stringify(list).includes('password'));
  assert.equal(list.accounts[0].nickname, nickname);
  assert.equal(list.accounts[0].position, applicant.position);
  const id = list.accounts[0].id;
  await request('admin/accounts', 409, { id, action: 'revoke' }, admin);
  await request('admin/accounts', 200, { id, action: 'approve' }, admin);
  await request('admin/accounts', 409, { id, action: 'reject' }, admin);
  const { cookie } = await request('auth/login', 200, credentials);
  const second = await request('auth/login', 200, credentials);
  const me = await request('auth/me', 200, undefined, cookie);
  assert.equal(me.user.position, '门主');
  assert.equal(me.user.password_hash, undefined);
  await request('admin/accounts', 401, undefined, cookie);
  await request('admin/accounts', 401, { id, action: 'revoke' }, cookie);
  await request('admin/settings', 401, { autoApprove: true }, cookie, 'PUT');
  await request('members', 201, { role: '门主', title: '测试' }, cookie);
  await request('members?status=pending', 401, undefined, cookie);
  const review = { registration_id: 1, action: 'approve' };
  await request('members', 401, review, cookie, 'PUT');
  await request('members', 200, review, admin, 'PUT');
  assert.equal((await request('members', 200)).members.length, 1);
  await request('admin/accounts', 200, { id, action: 'revoke' }, admin);
  assert.equal((await accounts()).counts.revoked, 1);
  await request('auth/login', 401, credentials);
  await request('auth/me', 401, undefined, cookie);
  await request('notifications', 401, undefined, second.cookie);
  await request('applications', 401, {}, cookie);
  assert.equal((await request('members', 200)).members.length, 0);
  assert.equal((await db.prepare('SELECT password_hash FROM users').first()).password_hash, '');
  await request('admin/logout', 200, {}, admin);
  await request('admin/accounts', 401, undefined, admin);
});

test('auto approval only applies to new accounts, rejection and logout persist', async t => {
  const { request, migrate } = await setup(t);
  const { cookie: admin } = await request('admin/login', 200, { password: adminPassword });
  await request('auth/register', 201, applicant);
  await request('admin/settings', 403, { autoApprove: true }, admin, 'PUT', 'https://elsewhere.test');
  await request('admin/settings', 400, { autoApprove: 'false' }, admin, 'PUT');
  await request('admin/settings', 200, { autoApprove: true }, admin, 'PUT');
  await migrate();
  const other = { ...applicant, nickname: '新成员' };
  assert.equal((await request('auth/register', 201, other)).status, 'approved');
  const { cookie } = await request('auth/login', 200, other);
  await request('auth/logout', 200, {}, cookie);
  await request('auth/me', 401, undefined, cookie);
  const list = await request('admin/accounts?status=pending', 200, undefined, admin);
  assert.equal(list.accounts.length, 1);
  await request('admin/accounts', 200, { id: list.accounts[0].id, action: 'reject' }, admin);
  assert.match((await request('auth/login', 403, applicant)).error, /未通过/);
  await request('admin/settings', 200, { autoApprove: false }, admin, 'PUT');
  assert.equal((await request('auth/register', 201, { ...other, nickname: '新同学' })).status, 'pending');
});

test('legacy user can log in after migration and the password hash is upgraded', async t => {
  const { db, request, migrate } = await setup(t);
  const hash = createHash('sha256').update(applicant.password + applicant.nickname).digest('hex');
  await db.prepare('INSERT INTO users(nickname, password_hash) VALUES (?, ?)').bind(applicant.nickname, hash).run();
  await migrate();
  await request('auth/login', 200, applicant);
  assert.match((await db.prepare('SELECT password_hash FROM users').first()).password_hash, /^pbkdf2-sha256/);
});

test('no default administrator, invalid registration details are rejected', async t => {
  const { request } = await setup(t, '');
  await request('admin/login', 503, { password: '' });
  for (const fields of [{ nickname: 'Admin' }, { position: '' }, { password: 'short' }, { nickname: '<script>' }]) {
    await request('auth/register', 400, { ...applicant, ...fields });
  }
});

test('guarantor review precedes admin review and both members receive notifications', async t => {
  const { request } = await setup(t);
  const { cookie: admin } = await request('admin/login', 200, { password: adminPassword });
  await request('admin/settings', 200, { autoApprove: true }, admin, 'PUT');
  const sponsor = { ...applicant, nickname: '师兄' };
  await request('auth/register', 201, sponsor);
  await request('auth/register', 201, applicant);
  const { cookie: guarantor } = await request('auth/login', 200, sponsor);
  const { cookie: member } = await request('auth/login', 200, applicant);
  const { application_id } = await request('applications', 201, { guarantor_name: sponsor.nickname }, member);
  const pending = () => request('applications?status=pending', 200, undefined, admin);
  assert.equal((await pending()).applications.length, 0);
  await request('applications?status=pending', 401, undefined, guarantor);
  assert.equal((await request('notifications', 200, undefined, guarantor)).unread_count, 1);
  await request('guarantor', 409, { application_id, action: 'confirm' }, member);
  await request('guarantor', 200, { application_id, action: 'confirm' }, guarantor);
  assert.equal((await pending()).applications.length, 1);
  await request('applications', 200, { application_id, action: 'approve' }, admin, 'PUT');
  assert.equal((await request('applications', 200, undefined, member)).applications[0].status, 'approved');
  const notices = await request('notifications', 200, undefined, member);
  assert.equal(notices.notifications[0].type, 'application_approved');
  await request('notifications', 200, { mark_all: true }, member);
  assert.equal((await request('notifications', 200, undefined, member)).unread_count, 0);
});

test('expired sessions stop working and excessive admin attempts are limited', async t => {
  const { request, db } = await setup(t);
  const { cookie } = await request('admin/login', 200, { password: adminPassword });
  await db.prepare('UPDATE sessions SET expires_at = unixepoch() - 1').run();
  await request('admin/accounts', 401, undefined, cookie);
  for (let i = 0; i < 7; i++) await request('admin/login', 401, { password: 'wrong' });
  await request('admin/login', 429, { password: adminPassword });
  await db.prepare('UPDATE auth_limits SET expires_at = unixepoch() - 1').run();
  await request('admin/login', 200, { password: adminPassword });
});
