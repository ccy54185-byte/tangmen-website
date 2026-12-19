import { $, api, takePassword, message } from './account.js';

const form = $('#authForm');
const password = $('#password');
const nickname = $('#nickname');
const submit = form.querySelector('[type=submit]');
let registering = false;

function switchMode() {
  registering = location.hash === '#register';
  $('#title').textContent = registering ? '注册账号' : '欢迎回来';
  $('#loginTab').setAttribute('aria-pressed', !registering);
  $('#registerTab').setAttribute('aria-pressed', registering);
  nickname.placeholder = registering ? '2–20 个字，可用中英文和数字' : '请输入用户名';
  nickname.minLength = registering ? 2 : 1;
  takePassword();
  password.autocomplete = registering ? 'new-password' : 'current-password';
  password.placeholder = registering ? '设置 8–128 位密码' : '请输入密码';
  password.minLength = registering ? 8 : 1;
  password.maxLength = registering ? 128 : 1024;
  $('#positionGroup').hidden = !registering;
  $('#position').disabled = !registering;
  $('#action').textContent = registering ? '提交注册申请' : '登录';
  document.title = (registering ? '注册' : '登录') + ' · 唐门 SUGARDOOR';
  message('');
}

$('#registerTab').onclick = () => { location.hash = 'register'; };
$('#loginTab').onclick = () => { location.hash = 'login'; };
window.addEventListener('hashchange', switchMode);
switchMode();

form.addEventListener('submit', async event => {
  event.preventDefault();
  submit.disabled = $('#loginTab').disabled = $('#registerTab').disabled = true;
  message('');
  try {
    if (registering) {
      const result = await api('auth/register', { nickname: nickname.value.trim(), password: takePassword(), position: $('#position').value.trim() });
      history.replaceState(null, '', location.pathname);
      switchMode();
      message(result.status === 'approved' ? '注册已通过，请输入密码登录。' : '申请已提交，请等待管理员审核。通过后即可登录。', true);
      password.focus();
    } else {
      await api('auth/login', { nickname: nickname.value.trim(), password: takePassword() });
      location.replace('/');
    }
  } catch (error) {
    message(error.message);
  } finally {
    submit.disabled = $('#loginTab').disabled = $('#registerTab').disabled = false;
  }
});

function showAvatar(url, name) {
  const target = $('#avatar');
  target.textContent = name.charAt(0);
  if (url && /^data:image\/(jpeg|png|gif|webp);base64,/.test(url)) {
    const img = new Image();
    img.alt = '头像';
    img.src = url;
    target.replaceChildren(img);
  }
}

async function checkSession() {
  try {
    const { user } = await api('auth/me');
    takePassword();
    $('#guest').hidden = true;
    $('#profile').hidden = false;
    $('#title').textContent = user.nickname;
    $('#job').textContent = user.position;
    showAvatar(user.avatar_url, user.nickname);
    document.title = '我的账号 · 唐门 SUGARDOOR';
  } catch (error) {
    if (error.status !== 401) message(error.message);
  }
}

$('.pick').onclick = () => $('#avatarFile').click();
$('#avatarFile').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  const data = new FormData();
  data.append('avatar', file);
  try {
    if (file.size > 1048576) throw new Error('头像最大为 1 MB');
    const result = await api('auth/avatar', data);
    showAvatar(result.avatar_url, $('#title').textContent);
    message('头像已更新', true);
  } catch (error) {
    message(error.message);
  }
  event.target.value = '';
};

$('#logout').onclick = async () => {
  try {
    await api('auth/logout', {});
    location.replace('/login');
  } catch (error) {
    message(error.message);
  }
};

window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
checkSession();
