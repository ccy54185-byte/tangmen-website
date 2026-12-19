import { $, api, takePassword, message } from './account.js';

const statuses = { '': '全部', pending: '待审核', approved: '已通过', rejected: '已拒绝', revoked: '已注销' };
const actions = { approve: '通过', reject: '拒绝', revoke: '注销' };
const policy = $('#auto');
let section = 'accounts';
let filter = '';
let page = 1;
let requestId = 0;

function setDashboard(visible) {
  if (visible) takePassword();
  document.body.classList.toggle('dashboard', visible);
  $('#desk').hidden = $('#signOut').hidden = !visible;
  $('#lock').hidden = visible;
  if (!visible) {
    requestId++;
    $('#rows').replaceChildren();
    $('#filters').replaceChildren();
    $('#search').value = '';
    $('#notice').textContent = '';
    $('dialog').close('cancel');
  }
}

function confirmAction(title, text, label, style) {
  const dialog = $('dialog');
  $('#promptTitle').textContent = title;
  $('#promptText').textContent = text;
  $('#confirm').textContent = label;
  $('#confirm').className = style;
  dialog.returnValue = 'cancel';
  dialog.showModal();
  return new Promise(resolve => {
    dialog.onclose = () => resolve(dialog.returnValue === 'yes');
  });
}

function element(name, text = '', className = '') {
  const node = document.createElement(name);
  node.textContent = text;
  node.className = className;
  return node;
}

function formatDate(value) {
  const date = new Date(value.replace(' ', 'T') + 'Z');
  return date.toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short', hour12: false });
}

function renderFilters(data) {
  const total = Object.values(data.counts).reduce((sum, count) => sum + count, 0);
  const counts = { ...data.counts, '': total };
  $('#filters').replaceChildren();
  for (const [value, label] of Object.entries(statuses)) {
    const button = element('button', label);
    button.append(element('span', counts[value] || 0));
    button.setAttribute('aria-pressed', value === filter);
    button.onclick = () => {
      filter = value;
      page = 1;
      load();
    };
    $('#filters').append(button);
  }
  const pages = Math.ceil((counts[filter] || 0) / data.pageSize);
  $('#pagination').hidden = pages <= 1;
  $('#previous').disabled = page <= 1;
  $('#next').disabled = page >= pages;
  $('#page').textContent = `${page} / ${pages}`;
}

function renderRows(items) {
  const columns = {
    accounts: ['用户名', '职位', '申请时间', '状态', '操作'],
    members: ['用户名', '身份', '头衔', '简介', '申请时间', '操作'],
    applications: ['用户名', '保人', '申请理由', '申请时间', '操作']
  }[section];
  $('#columns').replaceChildren(...columns.map(title => element('th', title)));
  $('#empty').hidden = items.length > 0;
  $('#empty').textContent = section === 'accounts' ? '没有符合条件的账号' : '暂无待审核的申请';
  $('#rows').replaceChildren();
  for (const item of items) {
    const row = element('tr');
    const cells = columns.map(label => {
      const td = element('td');
      td.dataset.label = label;
      row.append(td);
      return td;
    });
    const created = formatDate(item.created_at);
    const name = item.nickname || item.applicant_name;
    const values = section === 'accounts' ? [name, item.position, created] :
      section === 'members' ? [name, item.role, item.title, item.bio, created] :
        [name, item.guarantor_name, item.reason, created];
    values.forEach((text, i) => { cells[i].textContent = text || '—'; });
    const status = section === 'accounts' ? item.status : 'pending';
    if (section === 'accounts') {
      const badge = element('span', statuses[status], 'status ' + status);
      if (item.reviewed_at) badge.title = '处理时间 ' + formatDate(item.reviewed_at);
      cells[3].append(badge);
    }
    const options = status === 'pending' ? ['approve', 'reject'] : status === 'approved' ? ['revoke'] : [];
    if (options.length) {
      const buttons = element('div', '', 'actions');
      for (const action of options) {
        const button = element('button', actions[action], action);
        button.onclick = () => review(section, item.id, name, action);
        buttons.append(button);
      }
      cells.at(-1).append(buttons);
    }
    $('#rows').append(row);
  }
}

function handleError(error) {
  if (error.status === 401 && document.body.classList.contains('dashboard')) setDashboard(false);
  message(error.message);
}

async function load(initial = false) {
  const current = ++requestId;
  const accounts = section === 'accounts';
  const params = new URLSearchParams({ page, status: filter, q: $('#search').value.trim() });
  $('#refresh').disabled = true;
  $('#rows').replaceChildren();
  $('#empty').hidden = false;
  $('#empty').textContent = '正在加载…';
  $('#pagination').hidden = true;
  try {
    const result = await api(accounts ? 'admin/accounts?' + params : section + '?status=pending');
    if (current !== requestId) return;
    if (accounts && page > 1 && !result.accounts.length) {
      page = 1;
      return load();
    }
    setDashboard(true);
    $('#tools').hidden = !accounts;
    $('#description').hidden = accounts;
    if (accounts) {
      policy.setAttribute('aria-checked', result.autoApprove);
      renderFilters(result);
    } else {
      $('#description').textContent = section === 'members'
        ? '登记通过后，身份和简介将公开显示在首页的门派架构中。'
        : '这里显示无需保人或已由保人确认的入门申请。';
    }
    renderRows(result[section]);
  } catch (error) {
    if (current !== requestId) return;
    $('#empty').textContent = '加载失败，请刷新重试';
    if (!initial || error.status !== 401) handleError(error);
  } finally {
    if (current === requestId) $('#refresh').disabled = false;
  }
}

async function review(type, id, name, action) {
  const label = actions[action];
  const subject = { accounts: '注册申请', members: '身份登记', applications: '入门申请' }[type];
  const prompt = action === 'revoke'
    ? `注销后，“${name}”将立即退出所有设备。密码和头像会被清除，用户名及审核记录将保留。此操作不可撤销。`
    : `确认${label}“${name}”的${subject}吗？`;
  if (!await confirmAction(action === 'revoke' ? '注销账号' : label + subject, prompt, '确认' + label, action)) return;
  try {
    if (type === 'accounts') await api('admin/accounts', { id, action });
    else await api(type, { [type === 'members' ? 'registration_id' : 'application_id']: id, action }, 'PUT');
    message(`已${label} · ${name}`, true);
    await load();
  } catch (error) {
    handleError(error);
    if (error.status === 409) await load();
  }
}

policy.onclick = async () => {
  const enabled = policy.getAttribute('aria-checked') !== 'true';
  if (enabled && !await confirmAction('开启自动通过', '新账号提交注册后即可登录。已有的待审核申请仍需手动处理。', '确认开启', 'approve')) return;
  policy.disabled = true;
  try {
    await api('admin/settings', { autoApprove: enabled }, 'PUT');
    policy.setAttribute('aria-checked', enabled);
    message(enabled ? '新注册将自动通过' : '已恢复手动审核', true);
  } catch (error) {
    handleError(error);
  } finally {
    policy.disabled = false;
  }
};

$('#adminForm').onsubmit = async event => {
  event.preventDefault();
  const submit = $('#adminForm [type=submit]');
  submit.disabled = true;
  message('');
  try {
    await api('admin/login', { password: takePassword() });
    await load();
  } catch (error) {
    handleError(error);
  } finally {
    submit.disabled = false;
  }
};
$('#signOut').onclick = async () => {
  try {
    await api('admin/logout', {});
    setDashboard(false);
    location.replace('/admin');
  } catch (error) {
    handleError(error);
  }
};
const sections = document.querySelectorAll('[data-section]');
for (const button of sections) {
  button.onclick = () => {
    for (const other of sections) other.setAttribute('aria-pressed', other === button);
    section = button.dataset.section;
    message('');
    load();
  };
}
$('#searchForm').onsubmit = event => {
  event.preventDefault();
  page = 1;
  load();
};
let timer;
$('#search').oninput = () => {
  clearTimeout(timer);
  timer = setTimeout(() => $('#searchForm').requestSubmit(), 300);
};
$('#previous').onclick = () => { page--; load(); };
$('#next').onclick = () => { page++; load(); };
$('#refresh').onclick = () => { message(''); load(); };
window.addEventListener('pagehide', () => setDashboard(false));
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
load(true);
