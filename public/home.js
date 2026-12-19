import './effects.js';

// ── 复制邮箱 ──────────────────────────────────────
const copyBtn = document.getElementById('copyBtn');
copyBtn.addEventListener('click', async () => {
  const email = document.getElementById('emailAddr').textContent.trim();
  try {
    await navigator.clipboard.writeText(email);
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = email;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
  copyBtn.textContent = '已复制';
  copyBtn.classList.add('copied');
  setTimeout(() => {
    copyBtn.textContent = '复制';
    copyBtn.classList.remove('copied');
  }, 1800);
});

let signedIn = false;

// ── 通知系统 ──────────────────────────────────────
let notifPanelOpen = false;
let notifications = [];

// 切换通知面板
function toggleNotifPanel() {
  const panel = document.getElementById('notifPanel');
  notifPanelOpen = !notifPanelOpen;
  if (notifPanelOpen) {
    panel.classList.add('show');
    loadNotifications();
  } else {
    panel.classList.remove('show');
  }
}

// 点击外部关闭面板
document.addEventListener('click', (e) => {
  const notifItem = document.getElementById('notifNavItem');
  if (notifPanelOpen && notifItem && !notifItem.contains(e.target)) {
    document.getElementById('notifPanel').classList.remove('show');
    notifPanelOpen = false;
  }
});

// 加载通知
async function loadNotifications() {
  if (!signedIn || document.hidden) return;
  const full = notifPanelOpen;
  try {
    const response = await fetch(full ? '/api/notifications' : '/api/notifications?summary=1');
    if (response.status === 401) {
      updateLogin(null);
      return;
    }
    const data = await response.json();

    if (data.success) {
      updateNotifBadge(data.unread_count);
      if (full && notifPanelOpen) {
        notifications = data.notifications;
        renderNotifications();
      }
    }
  } catch (error) {
    console.error('加载通知失败:', error);
  }
}

// 更新未读数量
function updateNotifBadge(count) {
  const badge = document.getElementById('notifBadge');
  if (count > 0) {
    badge.textContent = count > 99 ? '99+' : count;
    badge.style.display = 'flex';
  } else {
    badge.style.display = 'none';
  }
}

// 渲染通知列表
function renderNotifications() {
  const list = document.getElementById('notifList');
  if (!notifications || notifications.length === 0) {
    list.replaceChildren(element('div', 'notif-empty', '暂无通知'));
    return;
  }

  const typeIcons = {
    'guarantor_request': '🤝',
    'guarantor_confirmed': '✅',
    'guarantor_rejected': '❌',
    'application_submitted': '📝',
    'application_approved': '🎉',
    'application_rejected': '❌'
  };

  const typeClasses = {
    'guarantor_request': 'guarantor',
    'guarantor_confirmed': 'status',
    'guarantor_rejected': 'status',
    'application_submitted': 'application',
    'application_approved': 'status',
    'application_rejected': 'status'
  };

  list.replaceChildren();
  for (const n of notifications) {
    const unread = n.is_read === 0;
    const item = element('div', unread ? 'notif-item unread' : 'notif-item');
    const header = element('div', 'notif-item-header');
    const heading = element('div', 'notif-heading');
    heading.append(
      element('span', 'notif-type-icon ' + (typeClasses[n.type] || 'status'), typeIcons[n.type] || '📢'),
      element('span', 'notif-item-title', n.title)
    );
    header.append(heading, element('span', 'notif-item-time', formatTime(n.created_at)));
    item.append(header, element('div', 'notif-item-content', n.content));
    if (n.type === 'guarantor_request' && unread) {
      const actions = element('div', 'notif-item-actions');
      for (const [action, text] of [['confirm', '确认保人'], ['reject', '拒绝']]) {
        const button = element('button', 'notif-action-btn ' + action, text);
        button.onclick = () => handleGuarantorAction(n.related_id, action, n.id);
        actions.append(button);
      }
      item.append(actions);
    }
    list.append(item);
  }
}

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

// 格式化时间
function formatTime(dateStr) {
  const date = new Date(dateStr);
  const now = new Date();
  const diff = now - date;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes}分钟前`;
  if (hours < 24) return `${hours}小时前`;
  if (days < 7) return `${days}天前`;
  return date.toLocaleDateString('zh-CN');
}

// 标记全部已读
async function markAllRead() {
  if (!signedIn) return;

  try {
    await fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mark_all: true })
    });
    loadNotifications();
  } catch (error) {
    console.error('标记已读失败:', error);
  }
}

// 处理保人操作
async function handleGuarantorAction(applicationId, action, notificationId) {
  if (!signedIn) return;

  try {
    const response = await fetch('/api/guarantor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ application_id: applicationId, action })
    });

    const data = await response.json();
    if (data.success) {
      // 标记该通知已读
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notification_id: notificationId })
      });
      loadNotifications();
    } else {
      alert(data.error || '操作失败');
    }
  } catch (error) {
    alert('操作失败，请重试');
  }
}

// 打开申请弹窗
function openApplyModal() {
  if (!signedIn) {
    window.location.href = '/login';
    return;
  }
  document.getElementById('applyModal').classList.add('show');
}

// 关闭申请弹窗
function closeApplyModal() {
  document.getElementById('applyModal').classList.remove('show');
}

// 提交申请
async function submitApplication() {
  if (!signedIn) {
    window.location.href = '/login';
    return;
  }

  const guarantorName = document.getElementById('applyGuarantor').value.trim();
  const reason = document.getElementById('applyReason').value.trim();

  try {
    const response = await fetch('/api/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guarantor_name: guarantorName, reason })
    });

    const data = await response.json();
    if (data.success) {
      alert('申请已提交！');
      closeApplyModal();
      document.getElementById('applyGuarantor').value = '';
      document.getElementById('applyReason').value = '';
      loadNotifications();
    } else {
      alert(data.error || '提交失败');
    }
  } catch (error) {
    alert('提交失败，请重试');
  }
}

let poll;
function refreshNotifications() {
  clearInterval(poll);
  if (!signedIn || document.hidden) return;
  loadNotifications();
  poll = setInterval(loadNotifications, 30000);
}
document.addEventListener('visibilitychange', refreshNotifications);

// Defer the directory request until it approaches the viewport. Build only expanded groups.
let directory;
async function loadMembers() {
  if (directory) return directory;
  directory = fetch('/api/members').then(response => response.json()).then(data => {
    if (!data.success) throw new Error();
    const groups = new Map();
    for (const member of data.members) {
      if (!groups.has(member.role)) groups.set(member.role, []);
      groups.get(member.role).push(member);
    }
    for (const count of document.querySelectorAll('.member-count')) {
      count.textContent = (groups.get(count.dataset.role)?.length || 0) + '人';
    }
    return groups;
  }).catch(() => {
    directory = null;
    return null;
  });
  return directory;
}

async function toggleMembers(row) {
  const list = row.closest('.rank-section').querySelector('.member-list');
  const expanded = list.classList.toggle('expanded');
  row.classList.toggle('expanded', expanded);
  row.setAttribute('aria-expanded', expanded);
  if (!expanded || list.dataset.ready) return;
  list.textContent = '正在加载…';
  const groups = await loadMembers();
  if (!list.classList.contains('expanded') || list.dataset.ready) return;
  if (!groups) {
    list.textContent = '加载失败，请收起后重新展开';
    return;
  }
  list.dataset.ready = 'true';
  const members = groups.get(list.dataset.role) || [];
  list.replaceChildren();
  if (!members.length) list.append(element('div', 'member-empty', '暂无成员'));
  for (const member of members) {
    const card = element('div', 'member-card');
    const avatar = element('div', 'member-avatar');
    avatar.append(element('span', 'avatar-placeholder', member.nickname.charAt(0)));
    if (member.avatar_url) {
      const img = new Image(40, 40);
      img.loading = 'lazy';
      img.decoding = 'async';
      img.alt = '';
      img.onerror = () => { avatar.textContent = member.nickname.charAt(0); };
      img.src = member.avatar_url;
      avatar.replaceChildren(img);
    }
    const info = element('div', 'member-info');
    info.append(element('div', 'member-nickname', member.nickname));
    if (member.title) info.append(element('div', 'member-title', member.title));
    if (member.bio) info.append(element('div', 'member-bio', member.bio));
    card.append(avatar, info);
    list.append(card);
  }
}

// ── 身份登记 ──────────────────────────────────────
function openRegisterModal() {
  if (!signedIn) {
    window.location.href = '/login';
    return;
  }
  document.getElementById('registerModal').classList.add('show');
}

function closeRegisterModal() {
  document.getElementById('registerModal').classList.remove('show');
}

async function submitRegistration() {
  if (!signedIn) {
    window.location.href = '/login';
    return;
  }
  const role = document.getElementById('registerRole').value;
  const title = document.getElementById('registerTitle').value.trim();
  const bio = document.getElementById('registerBio').value.trim();

  try {
    const response = await fetch('/api/members', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role, title, bio })
    });
    const data = await response.json();
    if (data.success) {
      alert('身份登记已提交，等待审批');
      closeRegisterModal();
      document.getElementById('registerTitle').value = '';
      document.getElementById('registerBio').value = '';
      loadNotifications();
    } else {
      alert(data.error || '提交失败');
    }
  } catch (error) {
    alert('提交失败，请重试');
  }
}

function updateLogin(user) {
  signedIn = Boolean(user);
  const link = document.querySelector('#loginNavItem a');
  link.textContent = user ? user.nickname : '登录';
  link.title = user ? '我的账号 · ' + user.nickname : '登录或注册';
  document.getElementById('registerBtn').style.display = signedIn ? 'inline-block' : 'none';
  document.getElementById('notifNavItem').style.display = signedIn ? 'block' : 'none';
  refreshNotifications();
  if (!signedIn) {
    notifPanelOpen = false;
    document.getElementById('notifPanel').classList.remove('show');
    notifications = [];
    renderNotifications();
    closeApplyModal();
    closeRegisterModal();
  }
}

async function checkLoginStatus() {
  try {
    const response = await fetch('/api/auth/me?summary=1');
    const data = await response.json();
    updateLogin(data.user);
  } catch {
    updateLogin(null);
  }
}

document.querySelector('#notifBell').onclick = toggleNotifPanel;
document.querySelector('.notif-mark-all').onclick = markAllRead;
document.querySelector('#applyBtn').onclick = openApplyModal;
document.querySelector('.apply-cancel-btn').onclick = closeApplyModal;
document.querySelector('.apply-submit-btn').onclick = submitApplication;
document.querySelector('#registerBtn').onclick = openRegisterModal;
document.querySelector('.register-cancel-btn').onclick = closeRegisterModal;
document.querySelector('.register-submit-btn').onclick = submitRegistration;
for (const row of document.querySelectorAll('.rank-row')) {
  row.onclick = () => toggleMembers(row);
  row.setAttribute('aria-expanded', 'false');
  row.setAttribute('role', 'button');
  row.tabIndex = 0;
  row.onkeydown = event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggleMembers(row);
    }
  };
}
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      observer.disconnect();
      loadMembers();
    }
  }, { rootMargin: '400px' });
  observer.observe(document.querySelector('#hierarchy'));
} else {
  loadMembers();
}
checkLoginStatus();
window.addEventListener('pageshow', event => {
  if (event.persisted) checkLoginStatus();
});
