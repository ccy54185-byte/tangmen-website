// Choose before initializing visual effects. Missing hardware hints do not imply a slow device.
export const lite = matchMedia('(prefers-reduced-motion: reduce), (update: slow), (pointer: coarse), (max-width: 760px)').matches
  || navigator.connection?.saveData === true
  || navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4
  || !('IntersectionObserver' in window);

document.documentElement.classList.toggle('lite', lite);
const hero = document.querySelector('.hero');
const nav = document.querySelector('#nav');
const progress = document.querySelector('#scrollProgress');
const ambient = document.querySelector('.ambient-bg');

nav.classList.add('show');
if (hero.id === 'heroSection') {
  function reveal() {
    hero.classList.add('doors-open');
    hero.querySelector('.hero-content').classList.add('reveal');
    hero.querySelector('.hero-scroll').classList.add('reveal');
  }
  if (lite) reveal();
  else setTimeout(reveal, 500);
}

if (!lite) {
  new IntersectionObserver(([entry]) => {
    hero.classList.toggle('paused', !entry.isIntersecting);
    ambient?.classList.toggle('paused', !entry.isIntersecting);
  }).observe(hero);
}

// Coalesce scroll/resize events. Scale the progress bar without changing layout.
let frame;
function paintScroll() {
  frame = null;
  const scroll = window.scrollY;
  const range = progress && document.documentElement.scrollHeight - innerHeight;
  nav.classList.toggle('scrolled', scroll > 90);
  if (progress && range > 0) progress.style.transform = 'scaleX(' + Math.min(1, Math.max(0, scroll / range)) + ')';
}
function scheduleScroll() {
  frame ??= requestAnimationFrame(paintScroll);
}
window.addEventListener('scroll', scheduleScroll, { passive: true });
window.addEventListener('resize', scheduleScroll);
scheduleScroll();

function countUp(el) {
  const target = Number(el.dataset.target);
  const decimals = Number(el.dataset.decimals || 0);
  if (lite) {
    el.textContent = target.toFixed(decimals);
    return;
  }
  const start = performance.now();
  function paint(now) {
    const fraction = Math.min(1, Math.max(0, (now - start) / 1500));
    const value = (target * (1 - (1 - fraction) ** 3)).toFixed(decimals);
    if (el.textContent !== value) el.textContent = value;
    if (fraction < 1) requestAnimationFrame(paint);
  }
  requestAnimationFrame(paint);
}

function revealItem(el) {
  if (el.matches('.reveal-up')) el.classList.add('in');
  if (el.matches('.counter')) countUp(el);
  if (el.matches('.stat-bar')) el.classList.add('active');
  if (el.matches('.weapon-stat, .compare-item')) {
    el.querySelectorAll('[data-width]').forEach(fill => {
      fill.style.width = fill.dataset.width + '%';
      fill.classList.add('active');
    });
  }
  el.classList.add('visible');
}

const revealObserver = !lite && new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    revealObserver.unobserve(entry.target);
    revealItem(entry.target);
  }
}, { rootMargin: '0px 0px -24px' });
const animated = '.reveal-up, .sr, .counter, .stat-bar, .weapon-stat, .weapon-svg, .formation-ring, .formation-node, '
  + '.power-glyph, .power-stage-num, .power-stage-title, .power-stage-desc, .power-stage-spec, .compare-item, .tech-card';
document.querySelectorAll(animated).forEach(el => {
  if (lite) revealItem(el);
  else revealObserver.observe(el);
});

const tabs = document.querySelectorAll('.tab-btn');
const panels = document.querySelectorAll('.tab-panel');
for (const tab of tabs) {
  tab.addEventListener('click', () => {
    tabs.forEach(other => other.classList.toggle('active', tab === other));
    panels.forEach(panel => panel.classList.toggle('active', panel.dataset.panel === tab.dataset.tab));
    scheduleScroll();
  });
}

if (!lite && matchMedia('(hover: hover)').matches) {
  // Read only the hovered card's bounds, at most once per frame.
  for (const card of document.querySelectorAll('.trial-card, .ally-card, .launch-card, .lg-card, .glass-card')) {
    let moveFrame = null;
    card.addEventListener('mousemove', e => {
      if (moveFrame !== null) return;
      moveFrame = requestAnimationFrame(() => {
        moveFrame = null;
        const rect = card.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        const y = (e.clientY - rect.top) / rect.height;
        if (card.classList.contains('glass-card')) {
          card.style.setProperty('--mouse-x', x * 100 + '%');
          card.style.setProperty('--mouse-y', y * 100 + '%');
        } else {
          card.style.transition = 'none';
          card.style.transform = `perspective(800px) rotateX(${5 - y * 10}deg) rotateY(${x * 10 - 5}deg) scale(1.02)`;
        }
      });
    });
    card.addEventListener('mouseleave', () => {
      cancelAnimationFrame(moveFrame);
      moveFrame = null;
      card.style.transition = '';
      card.style.transform = '';
    });
  }
}
