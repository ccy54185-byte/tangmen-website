import { lite } from './device.js';
import { products, productIndex, productPath, photosFor } from './catalog.js';

const $ = selector => document.querySelector(selector);
const root = document.documentElement;
const nav = [...document.querySelectorAll('nav a')];
const points = document.querySelectorAll('.point');
const thumbs = [...document.querySelectorAll('.angles button')];
const gallery = $('#gallery');
const contact = $('#contact');
const viewport = $('.viewport');
const full = $('#full');
const asset = (name, size = '') => '/products/' + name + size + '.webp';
const pad = n => String(n).padStart(2, '0');
root.classList.toggle('lite', lite);

let current, product, photos, angle, picture;
const nextIndex = delta => (current + products.length + delta) % products.length;

// Keep detail shots out of the initial download, including on direct product links.
const deferred = new Map();
const observer = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting && deferred.has(target)) {
      target.src = deferred.get(target);
      deferred.delete(target);
      observer.unobserve(target);
    }
  }
}, { rootMargin: '180px 0px' });

function setPhoto(el, name, alt, lazy = false) {
  const compact = lite || (innerWidth <= 1240 && devicePixelRatio <= 1 && el.id !== 'closeup');
  const url = asset(name, compact ? '-small' : '');
  el.alt = alt;
  if (el.getAttribute('src') === url) return;
  if (!lazy || !observer) {
    el.src = url;
  } else {
    el.removeAttribute('src');
    deferred.set(el, url);
    observer.observe(el);
  }
}

// Show a new photograph only after the browser has loaded it.
function fadeIn(element) {
  if (lite || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  element.animate([{ opacity: .25 }, { opacity: 1 }], { duration: 400, easing: 'ease-out' });
}
for (const image of [$('#mainPhoto'), $('#study'), full]) {
  image.addEventListener('load', () => fadeIn(image));
}

function showAngle(index) {
  angle = index;
  const [name, label, alt] = photos[index];
  const image = $('#mainPhoto');
  if (product.id === 'lotus') image.dataset.view = index;
  else delete image.dataset.view;
  setPhoto(image, name, alt);
  $('.art').setAttribute('aria-label', '全屏查看' + product.title + ' · ' + label);
  thumbs.forEach((button, i) => button.setAttribute('aria-pressed', i === index));
}

function comparison(rows) {
  const table = document.createElement('table');
  table.setAttribute('aria-label', '火莲与前代对照');
  rows.forEach((row, i) => {
    const tr = table.insertRow();
    row.forEach((value, j) => {
      const cell = document.createElement(i && j ? 'td' : 'th');
      if (!i || !j) cell.scope = i ? 'row' : 'col';
      cell.textContent = value;
      tr.append(cell);
    });
  });
  return table;
}

function renderNotes() {
  const chapters = $('#chapters');
  chapters.replaceChildren();
  function updateStudy(name) {
    const photo = photos.find(view => view[0] === name) || photos[0];
    setPhoto($('#study'), photo[0], photo[2], true);
  }
  product.chapters.forEach(([title, body, id, image], index) => {
    const chapter = document.createElement('details');
    chapter.name = 'product-notes';
    if (id) chapter.id = id;
    const heading = document.createElement('summary');
    heading.textContent = title;
    chapter.append(heading);
    if (id === 'compare') {
      chapter.append(comparison(product.comparison));
    } else {
      const paragraph = document.createElement('p');
      paragraph.textContent = body;
      chapter.append(paragraph);
    }
    chapter.addEventListener('toggle', () => {
      if (chapter.open && chapter.isConnected && image) updateStudy(image);
    });
    chapters.append(chapter);
    chapter.open = index === 0;
    if (chapter.open) updateStudy(image);
  });
}

function render(index) {
  current = index;
  product = products[index];
  photos = photosFor(product);
  root.dataset.item = product.id;
  root.style.setProperty('--accent', product.accent);
  root.style.setProperty('--glow', product.glow);
  root.style.setProperty('--step', index * 100 + '%');
  document.title = product.title + ' · 唐门练器阁';
  $('meta[name=description]').content = product.text;
  nav.forEach((link, i) => {
    if (i === index) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  showAngle(0);
  $('.angles').hidden = product.id !== 'lotus';
  if (!$('.angles').hidden) {
    thumbs.forEach((button, i) => {
      button.querySelector('img').src = asset(photos[i][0], '-thumb');
    });
  }
  $('#current').textContent = pad(index + 1);
  $('#english').textContent = product.english;
  $('h1').textContent = product.title;
  $('#line').textContent = product.line;
  $('#edition').textContent = product.edition;
  $('#detailTitle').textContent = product.heading;
  $('#detailText').textContent = product.text;
  $('#storyTitle').textContent = product.notes;
  setPhoto($('#closeup'), product.id + '-detail', product.detail, true);
  product.points.forEach(([x, y, label], i) => {
    const point = points[i];
    point.style.left = x + '%';
    point.style.top = y + '%';
    point.setAttribute('aria-label', '放大查看' + label);
    point.firstElementChild.textContent = label;
  });
  renderNotes();
  const next = products[nextIndex(1)];
  $('#nextPhoto').src = asset(next.id, '-thumb');
  $('#nextTitle').textContent = next.title;
  $('.more').href = productPath(next);
  $('#prev').setAttribute('aria-label', '上一件新品 · ' + products[nextIndex(-1)].title);
  $('#next').setAttribute('aria-label', '下一件新品 · ' + next.title);
}

function go(index) {
  if (index !== current || location.hash) history.pushState(null, '', productPath(products[index]));
  if (index !== current) {
    render(index);
    fadeIn($('.hero-content'));
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

for (const a of [...nav, $('.more')]) {
  a.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button) return;
    event.preventDefault();
    go(productIndex(a.search));
    if (a === $('.more')) nav[current].focus({ preventScroll: true });
  });
}
$('#prev').addEventListener('click', () => go(nextIndex(-1)));
$('#next').addEventListener('click', () => go(nextIndex(1)));
thumbs.forEach((button, i) => button.addEventListener('click', () => showAngle(i)));

// Native dialogs retain focus and support Escape without a global keyboard trap.
function reserve() {
  $('#reservationPhoto').src = asset(product.id, '-thumb');
  $('#contactTitle').textContent = '预约' + product.title;
  $('#send').href = 'mailto:' + $('#email').textContent + '?subject=' + encodeURIComponent('唐门新品预约 · ' + product.title);
  $('#copy').textContent = '复制邮箱';
  contact.showModal();
}
document.querySelectorAll('.reserve').forEach(link => link.addEventListener('click', event => {
  event.preventDefault();
  reserve();
}));
$('#copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#email').textContent);
    $('#copy').textContent = '已复制';
  } catch {
    window.getSelection().selectAllChildren($('#email'));
    $('#copy').textContent = '请手动复制';
  }
});
contact.addEventListener('close', () => {
  if (location.hash === '#contact') history.replaceState(null, '', location.pathname + location.search);
});
document.querySelectorAll('.dismiss').forEach(button => {
  button.addEventListener('click', () => button.closest('dialog').close());
});
contact.addEventListener('click', event => {
  if (event.target !== contact) return;
  const box = contact.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) contact.close();
});

// Keep the inspected detail centered, independent of any letterboxing in the viewer.
function zoom(enlarge, x = .5, y = .5) {
  viewport.classList.toggle('zoomed', enlarge);
  $('#zoom').setAttribute('aria-pressed', enlarge);
  $('#zoom').setAttribute('aria-label', enlarge ? '还原图片' : '放大图片');
  full.style.width = full.style.height = '';
  if (!enlarge || !full.naturalWidth) return;
  const ratioX = viewport.clientWidth / full.naturalWidth;
  const ratioY = viewport.clientHeight / full.naturalHeight;
  const factor = Math.max(Math.min(ratioX, ratioY) * 2.25, ratioX, ratioY);
  full.style.width = Math.ceil(factor * full.naturalWidth) + 'px';
  full.style.height = Math.ceil(factor * full.naturalHeight) + 'px';
  viewport.scrollLeft = full.clientWidth * x - viewport.clientWidth / 2;
  viewport.scrollTop = full.clientHeight * y - viewport.clientHeight / 2;
}

function openGallery(index, focus) {
  picture = (index + photos.length) % photos.length;
  const [name, label, alt] = photos[picture];
  full.onload = null;
  full.src = asset(name);
  full.alt = alt;
  $('#pictureName').textContent = product.title + ' · ' + label;
  $('#fraction').textContent = pad(picture + 1) + ' / ' + pad(photos.length);
  if (!gallery.open) gallery.showModal();
  zoom(false);
  if (focus) {
    const [x, y, title] = focus;
    $('#pictureName').textContent = product.title + ' · ' + title;
    full.onload = () => {
      full.onload = null;
      if (gallery.open) zoom(true, x / 100, y / 100);
    };
    if (full.complete && full.naturalWidth) full.onload();
  }
}

points.forEach((button, i) => button.addEventListener('click', () => {
  openGallery(photos.length - 1, product.points[i]);
}));
window.addEventListener('resize', () => { if (gallery.open) zoom(false); });
$('.art').addEventListener('click', () => openGallery(angle));
$('.expand').addEventListener('click', () => openGallery(angle));
$('.inspect').addEventListener('click', () => openGallery(photos.length - 1));
$('#prevPhoto').addEventListener('click', () => openGallery(picture - 1));
$('#nextPhoto').addEventListener('click', () => openGallery(picture + 1));
const enlarged = () => viewport.classList.contains('zoomed');
$('#zoom').addEventListener('click', () => zoom(!enlarged()));
let drag, moved;
full.addEventListener('pointerdown', event => {
  moved = false;
  if (!enlarged() || event.pointerType !== 'mouse') return;
  full.setPointerCapture(event.pointerId);
  drag = { x: event.clientX + viewport.scrollLeft, y: event.clientY + viewport.scrollTop };
});
full.addEventListener('pointermove', event => {
  if (!drag) return;
  moved = true;
  viewport.scrollLeft = drag.x - event.clientX;
  viewport.scrollTop = drag.y - event.clientY;
});
full.addEventListener('lostpointercapture', () => { drag = null; });
full.addEventListener('click', event => {
  if (moved || !full.naturalWidth) return;
  const fit = Math.min(full.clientWidth / full.naturalWidth, full.clientHeight / full.naturalHeight);
  zoom(!enlarged(), .5 + (event.offsetX - full.clientWidth / 2) / (full.naturalWidth * fit),
    .5 + (event.offsetY - full.clientHeight / 2) / (full.naturalHeight * fit));
});

window.addEventListener('keydown', event => {
  if (event.ctrlKey || event.altKey || event.metaKey || contact.open) return;
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  if (gallery.open) {
    if (!enlarged()) openGallery(picture + step);
  } else if (scrollY < innerHeight / 2) {
    go(nextIndex(step));
    if (nav.includes(document.activeElement)) nav[current].focus();
  }
});

function swipe(element, change) {
  let start;
  element.addEventListener('touchstart', event => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  element.addEventListener('touchend', event => {
    if (!start) return;
    const dx = start.clientX - event.changedTouches[0].clientX;
    const dy = start.clientY - event.changedTouches[0].clientY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.6) change(Math.sign(dx));
    start = null;
  }, { passive: true });
}
swipe($('.art'), step => go(nextIndex(step)));
swipe(viewport, step => { if (!enlarged()) openGallery(picture + step); });

function restorePage() {
  gallery.close();
  contact.close();
  const index = productIndex(location.search);
  if (index !== current) render(index);
  if (location.hash === '#contact') reserve();
  const section = document.getElementById(location.hash.slice(1));
  if (section?.matches('details')) {
    section.open = true;
    section.scrollIntoView({ behavior: 'instant' });
  }
}
window.addEventListener('popstate', restorePage);
restorePage();
