import { lite } from './effects.js';

// Preserve bookmarks to the former inline fire lotus chapters.
if (['#deconstruct', '#formation', '#power', '#compare', '#tech'].includes(location.hash)) {
  location.replace('/firelotus' + location.hash);
}

const buttons = document.querySelectorAll('.quality-btn');
const canvas = document.getElementById('threeCanvas');
const hud = document.getElementById('gpuHud');
let desired;
let stopGraphics;

async function switchQuality(quality, automatic = false) {
  if (quality === desired) return;
  desired = quality;
  stopGraphics?.();
  stopGraphics = null;
  canvas.hidden = hud.hidden = true;
  document.documentElement.classList.toggle('lite', quality === 'lite' || lite);
  for (const button of buttons) {
    button.classList.toggle('active', button.dataset.quality === quality);
    button.setAttribute('aria-pressed', button.dataset.quality === quality);
  }
  if (quality === 'lite') return;
  try {
    const { startGraphics } = await import('./assets/particles.js');
    if (desired !== quality || stopGraphics) return;
    const fallback = automatic ? () => switchQuality('lite') : undefined;
    stopGraphics = startGraphics(quality, fallback);
    canvas.hidden = hud.hidden = false;
  } catch {
    switchQuality('lite');
    document.querySelector('.quality-label').textContent = '3D 暂不可用';
  }
}

for (const button of buttons) {
  button.onclick = () => switchQuality(button.dataset.quality);
}
canvas.addEventListener('webglcontextlost', () => switchQuality('lite'));
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => {
  if (event.matches) switchQuality('lite');
});
// Let the hero finish painting first. Never override an explicit choice or load a hidden scene.
if (lite) switchQuality('lite');
else setTimeout(() => {
  if (!desired && !document.hidden && document.getElementById('heroSection').getBoundingClientRect().bottom > 0) {
    switchQuality('medium', true);
  }
}, 2800);

// Animate hover sparks only while there are live particles.
if (!lite && matchMedia('(hover: hover)').matches) {
  const overlay = document.getElementById('glassParticles');
  const ctx = overlay.getContext('2d');
  const sparks = [];
  let frame;
  const colors = ['#ffffff', '#e63946', '#ff6b35', '#f4a261'];
  function paint() {
    frame = null;
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    if (desired === 'lite' || document.hidden) {
      sparks.length = 0;
      return;
    }
    ctx.globalCompositeOperation = 'lighter';
    for (let i = sparks.length - 1; i >= 0; i--) {
      const spark = sparks[i];
      spark.x += spark.vx;
      spark.y -= spark.vy;
      spark.life -= 0.025;
      if (spark.life <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = spark.life * 0.6;
      ctx.fillStyle = spark.color;
      ctx.beginPath();
      ctx.arc(spark.x, spark.y, spark.life * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    if (sparks.length) frame = requestAnimationFrame(paint);
  }
  document.addEventListener('mousemove', event => {
    if (desired === 'lite') return;
    const card = event.target.closest('.lg-card, .trial-card, .ally-card, .hero-btn, .cta-btn, .nav-cta, .tab-btn, .quality-btn');
    if (!card) return;
    const bounds = card.getBoundingClientRect();
    card.style.setProperty('--lg-x', (event.clientX - bounds.left) / bounds.width * 100 + '%');
    card.style.setProperty('--lg-y', (event.clientY - bounds.top) / bounds.height * 100 + '%');
    if (!ctx || sparks.length >= 48 || Math.random() > 0.3) return;
    if (overlay.width !== innerWidth || overlay.height !== innerHeight) {
      overlay.width = innerWidth;
      overlay.height = innerHeight;
    }
    sparks.push({
      x: event.clientX, y: event.clientY, vx: Math.random() - 0.5, vy: Math.random() + 0.3,
      color: colors[Math.floor(Math.random() * colors.length)], life: 1
    });
    frame ??= requestAnimationFrame(paint);
  });
}
