export const $ = selector => document.querySelector(selector);

export async function api(path, data, method = data ? 'POST' : 'GET') {
  if (!window.isSecureContext) throw new Error('请使用 HTTPS 访问本站');
  const upload = data instanceof FormData;
  const response = await fetch('/api/' + path, {
    method, cache: 'no-store', mode: 'same-origin', redirect: 'error',
    headers: upload ? { 'X-Upload': 'avatar' } : { 'Content-Type': 'application/json' },
    body: upload ? data : JSON.stringify(data)
  }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!result?.success) {
    const error = new Error(result?.error || '无法连接服务，请稍后重试');
    error.status = response?.status;
    throw error;
  }
  return result;
}

export function message(text, success = false) {
  const box = document.querySelector('.dashboard #notice') || $('.message');
  box.classList.toggle('success', success);
  box.textContent = text;
}

function hidePassword() {
  $('#password').type = 'password';
  $('.eye').setAttribute('aria-label', '显示密码');
  $('.eye use').setAttribute('href', '/icons.svg#eye');
}

$('.eye').addEventListener('click', () => {
  if ($('#password').type === 'text') return hidePassword();
  $('#password').type = 'text';
  $('.eye').setAttribute('aria-label', '隐藏密码');
  $('.eye use').setAttribute('href', '/icons.svg#hide');
});

// Clear the field before waiting on the network, including failed and cancelled requests.
export function takePassword() {
  const value = $('#password').value;
  $('#password').value = '';
  hidePassword();
  return value;
}

window.addEventListener('pagehide', () => { takePassword(); });
