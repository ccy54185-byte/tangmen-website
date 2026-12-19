import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// Optional visuals only. Navigation, content and lightweight mode never depend on WebGL.
export function startGraphics(quality, onSlow) {
  const canvas = document.getElementById('threeCanvas');
  const mouse = new THREE.Vector2();
  const particleSystems = [];
  let totalParticles = 0;
  let fireParticles;
  const renderer = new THREE.WebGLRenderer({
    canvas, alpha: true, antialias: false, stencil: false, failIfMajorPerformanceCaveat: Boolean(onSlow)
  });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1000);
  camera.position.set(0, 0, 5);
  const presets = {
    low:    { fire: 30000,  ember: 10000, dust: 15000, vortex: 5000,  lotus: 8000,  pixelRatio: 1 },
    medium: { fire: 100000, ember: 30000, dust: 50000, vortex: 20000, lotus: 20000, pixelRatio: 1.5, bloom: 1.5, radius: 0.4 },
    ultra:  { fire: 200000, ember: 60000, dust: 80000, vortex: 40000, lotus: 40000, pixelRatio: 2, bloom: 2.5, radius: 0.5 }
  };
  const preset = presets[quality];
  const { fire: PARTICLE_COUNT, ember: EMBER_COUNT, dust: DUST_COUNT, vortex: VORTEX_COUNT } = preset;
  let composer;
  const events = new AbortController();
  const options = { signal: events.signal };
  let onScreen = true;
  const observer = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    resume();
  });

  function resize() {
    const ratio = Math.min(devicePixelRatio, preset.pixelRatio);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight);
    if (composer) {
      composer.setPixelRatio(ratio);
      composer.setSize(innerWidth, innerHeight);
    }
  }

  function init() {
    resize();
    if (preset.bloom) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), preset.bloom, preset.radius, 0.85));
    }
    createFireLotus();
    createFireParticles();
    createEmberParticles();
    createDustParticles();
    createVortexParticles();
    createPortalRings();
    createLightningArcs();
    window.addEventListener('resize', resize, options);
    document.addEventListener('mousemove', onMouseMove, options);
    document.addEventListener('visibilitychange', resume, options);
    observer.observe(document.getElementById('heroSection'));
  }

  // ── 火莲核心 3D ──────────────────────────────────────
  function createFireLotus() {
    var group = new THREE.Group();

    // 花瓣 — 使用自定义着色器
    var petalGeom = new THREE.BufferGeometry();
    var petalCount = preset.lotus;
    var petalPos = new Float32Array(petalCount * 3);
    var petalCol = new Float32Array(petalCount * 3);
    var petalSize = new Float32Array(petalCount);

    for (var i = 0; i < petalCount; i++) {
      var angle = Math.random() * Math.PI * 2;
      var radius = Math.random() * 1.5;
      var height = (Math.random() - 0.5) * 0.8;
      var petalAngle = angle * 8; // 8瓣
      var petalShape = Math.sin(petalAngle) * 0.5 + 0.5;

      petalPos[i * 3] = Math.cos(angle) * radius * petalShape;
      petalPos[i * 3 + 1] = height * petalShape;
      petalPos[i * 3 + 2] = Math.sin(angle) * radius * petalShape;

      var t = Math.random();
      if (t < 0.3) { petalCol[i*3] = 0.9; petalCol[i*3+1] = 0.2; petalCol[i*3+2] = 0.3; }
      else if (t < 0.6) { petalCol[i*3] = 1.0; petalCol[i*3+1] = 0.4; petalCol[i*3+2] = 0.1; }
      else { petalCol[i*3] = 0.95; petalCol[i*3+1] = 0.65; petalCol[i*3+2] = 0.3; }

      petalSize[i] = Math.random() * 8 + 3;
    }

    petalGeom.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
    petalGeom.setAttribute('color', new THREE.BufferAttribute(petalCol, 3));
    petalGeom.setAttribute('size', new THREE.BufferAttribute(petalSize, 1));

    var petalMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uMouse: { value: new THREE.Vector2(0,0) } },
      vertexShader: `
        attribute float size;
        attribute vec3 color;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uTime;
        void main() {
          vColor = color;
          vec3 pos = position;
          float dist = length(pos.xz);
          float angle = atan(pos.z, pos.x) + uTime * 0.3;
          pos.x = cos(angle) * dist;
          pos.z = sin(angle) * dist;
          pos.y += sin(uTime * 2.0 + dist * 5.0) * 0.1;
          vAlpha = smoothstep(1.5, 0.0, dist) * (0.5 + 0.5 * sin(uTime * 3.0 + dist * 10.0));
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = clamp(size * (300.0 / -mvPosition.z), 1.0, 16.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float glow = exp(-d * 4.0);
          float core = smoothstep(0.3, 0.0, d);
          vec3 col = vColor * (glow * 0.5 + core);
          float alpha = (glow * 0.4 + core * 0.6) * vAlpha;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    fireParticles = new THREE.Points(petalGeom, petalMat);
    group.add(fireParticles);
    totalParticles += petalCount;

    // 核心发光球
    var coreGeom = new THREE.SphereGeometry(0.15, 32, 32);
    var coreMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vPosition;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vPosition = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vPosition;
        uniform float uTime;
        void main() {
          float intensity = pow(0.7 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.0);
          vec3 fire = mix(vec3(1.0, 0.3, 0.1), vec3(1.0, 0.8, 0.4), intensity);
          fire += vec3(1.0) * pow(intensity, 3.0) * 0.5;
          float pulse = 0.8 + 0.2 * sin(uTime * 3.0);
          gl_FragColor = vec4(fire * pulse, 1.0);
        }
      `,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending
    });

    var core = new THREE.Mesh(coreGeom, coreMat);
    group.add(core);

    scene.add(group);
  }

  // ── 火焰粒子 100K ───────────────────────────────────
  function createFireParticles() {
    var geom = new THREE.BufferGeometry();
    var pos = new Float32Array(PARTICLE_COUNT * 3);
    var col = new Float32Array(PARTICLE_COUNT * 3);
    var sizes = new Float32Array(PARTICLE_COUNT);
    var phases = new Float32Array(PARTICLE_COUNT);

    for (var i = 0; i < PARTICLE_COUNT; i++) {
      var angle = Math.random() * Math.PI * 2;
      var r = Math.random() * 8;
      pos[i*3] = Math.cos(angle) * r;
      pos[i*3+1] = (Math.random() - 0.5) * 10;
      pos[i*3+2] = Math.sin(angle) * r;

      var t = Math.random();
      if (t < 0.33) { col[i*3] = 0.9; col[i*3+1] = 0.22; col[i*3+2] = 0.27; }
      else if (t < 0.66) { col[i*3] = 1.0; col[i*3+1] = 0.42; col[i*3+2] = 0.13; }
      else { col[i*3] = 0.96; col[i*3+1] = 0.64; col[i*3+2] = 0.38; }

      sizes[i] = Math.random() * 6 + 1;
      phases[i] = Math.random() * Math.PI * 2;
    }

    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geom.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('phase', new THREE.BufferAttribute(phases, 1));

    var mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uMouse: { value: new THREE.Vector2(0,0) } },
      vertexShader: `
        attribute float size;
        attribute float phase;
        attribute vec3 color;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uTime;
        uniform vec2 uMouse;
        void main() {
          vColor = color;
          vec3 pos = position;
          pos.x += sin(uTime * 0.5 + phase) * 0.3;
          pos.y += cos(uTime * 0.3 + phase * 1.5) * 0.2 + uTime * 0.1;
          pos.z += sin(uTime * 0.4 + phase * 0.7) * 0.3;
          pos.y = mod(pos.y + 5.0, 10.0) - 5.0;
          vec2 mDir = uMouse - pos.xz;
          float mDist = length(mDir);
          pos.xz += normalize(mDir + 0.001) * smoothstep(2.0, 0.0, mDist) * 0.5;
          vAlpha = 0.6 + 0.4 * sin(uTime * 2.0 + phase);
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = clamp(size * (200.0 / -mvPosition.z), 1.0, 16.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float glow = exp(-d * 5.0);
          float core = smoothstep(0.2, 0.0, d);
          gl_FragColor = vec4(vColor * (glow + core * 0.5), (glow * 0.3 + core * 0.5) * vAlpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    var system = new THREE.Points(geom, mat);
    scene.add(system);
    particleSystems.push(system);
    totalParticles += PARTICLE_COUNT;
  }

  // ── 灰烬粒子 30K ────────────────────────────────────
  function createEmberParticles() {
    var geom = new THREE.BufferGeometry();
    var pos = new Float32Array(EMBER_COUNT * 3);
    var col = new Float32Array(EMBER_COUNT * 3);
    var sizes = new Float32Array(EMBER_COUNT);

    for (var i = 0; i < EMBER_COUNT; i++) {
      pos[i*3] = (Math.random() - 0.5) * 20;
      pos[i*3+1] = Math.random() * 15 - 5;
      pos[i*3+2] = (Math.random() - 0.5) * 20;
      col[i*3] = 1.0; col[i*3+1] = 0.3 + Math.random() * 0.3; col[i*3+2] = 0.1;
      sizes[i] = Math.random() * 3 + 0.5;
    }

    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geom.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

    var mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        attribute float size;
        attribute vec3 color;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uTime;
        void main() {
          vColor = color;
          vec3 pos = position;
          pos.x += sin(uTime * 0.2 + position.y) * 0.5;
          pos.y += uTime * 0.15;
          pos.z += cos(uTime * 0.25 + position.x) * 0.5;
          pos.y = mod(pos.y + 5.0, 20.0) - 5.0;
          vAlpha = 0.4 + 0.3 * sin(uTime + position.x * 3.0);
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = clamp(size * (150.0 / -mvPosition.z), 1.0, 16.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float glow = exp(-d * 6.0);
          gl_FragColor = vec4(vColor * glow, glow * vAlpha * 0.6);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    var system = new THREE.Points(geom, mat);
    scene.add(system);
    particleSystems.push(system);
    totalParticles += EMBER_COUNT;
  }

  // ── 星尘粒子 50K ────────────────────────────────────
  function createDustParticles() {
    var geom = new THREE.BufferGeometry();
    var pos = new Float32Array(DUST_COUNT * 3);
    var col = new Float32Array(DUST_COUNT * 3);
    var sizes = new Float32Array(DUST_COUNT);

    for (var i = 0; i < DUST_COUNT; i++) {
      pos[i*3] = (Math.random() - 0.5) * 30;
      pos[i*3+1] = (Math.random() - 0.5) * 30;
      pos[i*3+2] = (Math.random() - 0.5) * 30;
      var brightness = 0.3 + Math.random() * 0.4;
      col[i*3] = brightness * 0.8; col[i*3+1] = brightness * 0.6; col[i*3+2] = brightness;
      sizes[i] = Math.random() * 2 + 0.3;
    }

    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geom.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

    var mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        attribute float size;
        attribute vec3 color;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uTime;
        void main() {
          vColor = color;
          vec3 pos = position;
          pos += sin(uTime * 0.1 + position * 0.5) * 0.3;
          vAlpha = 0.3 + 0.2 * sin(uTime * 0.5 + position.x + position.y);
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = clamp(size * (100.0 / -mvPosition.z), 1.0, 16.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float glow = exp(-d * 8.0);
          gl_FragColor = vec4(vColor * glow, glow * vAlpha * 0.4);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    var system = new THREE.Points(geom, mat);
    scene.add(system);
    particleSystems.push(system);
    totalParticles += DUST_COUNT;
  }

  // ── 涡旋粒子 20K ────────────────────────────────────
  function createVortexParticles() {
    var geom = new THREE.BufferGeometry();
    var pos = new Float32Array(VORTEX_COUNT * 3);
    var col = new Float32Array(VORTEX_COUNT * 3);
    var sizes = new Float32Array(VORTEX_COUNT);
    var phases = new Float32Array(VORTEX_COUNT);

    for (var i = 0; i < VORTEX_COUNT; i++) {
      var angle = (i / VORTEX_COUNT) * Math.PI * 2 * 20;
      var r = (i / VORTEX_COUNT) * 5;
      pos[i*3] = Math.cos(angle) * r;
      pos[i*3+1] = (i / VORTEX_COUNT - 0.5) * 8;
      pos[i*3+2] = Math.sin(angle) * r;
      col[i*3] = 0.9; col[i*3+1] = 0.15; col[i*3+2] = 0.2;
      sizes[i] = Math.random() * 4 + 1;
      phases[i] = angle;
    }

    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geom.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('phase', new THREE.BufferAttribute(phases, 1));

    var mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        attribute float size;
        attribute float phase;
        attribute vec3 color;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uTime;
        void main() {
          vColor = color;
          vec3 pos = position;
          float angle = phase + uTime * 0.5;
          float r = length(pos.xz);
          pos.x = cos(angle) * r;
          pos.z = sin(angle) * r;
          pos.y += sin(uTime * 0.3 + phase) * 0.2;
          vAlpha = smoothstep(5.0, 0.0, r) * (0.5 + 0.5 * sin(uTime * 2.0 + phase));
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = clamp(size * (200.0 / -mvPosition.z), 1.0, 16.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float glow = exp(-d * 5.0);
          float core = smoothstep(0.15, 0.0, d);
          gl_FragColor = vec4(vColor * (glow + core), (glow * 0.3 + core * 0.7) * vAlpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    var system = new THREE.Points(geom, mat);
    scene.add(system);
    particleSystems.push(system);
    totalParticles += VORTEX_COUNT;
  }

  // ── 传送门光环 ──────────────────────────────────────
  function createPortalRings() {
    for (var r = 0; r < 5; r++) {
      var ringGeom = new THREE.TorusGeometry(2 + r * 0.8, 0.02, 8, 128);
      var ringMat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uIndex: { value: r } },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vPos;
          void main() {
            vUv = uv;
            vPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec2 vUv;
          varying vec3 vPos;
          uniform float uTime;
          uniform float uIndex;
          void main() {
            float pulse = 0.5 + 0.5 * sin(uTime * 2.0 + uIndex * 1.5 + vUv.x * 20.0);
            float alpha = pulse * 0.4;
            vec3 col = mix(vec3(0.9, 0.22, 0.27), vec3(1.0, 0.65, 0.2), pulse);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      var ring = new THREE.Mesh(ringGeom, ringMat);
      ring.rotation.x = Math.PI * 0.5 + r * 0.2;
      scene.add(ring);
    }
  }

  // ── 闪电弧线 ────────────────────────────────────────
  function createLightningArcs() {
    for (var a = 0; a < 8; a++) {
      var points = [];
      var arcAngle = (a / 8) * Math.PI * 2;
      for (var p = 0; p < 50; p++) {
        var t = p / 49;
        var r = 1 + t * 3;
        points.push(new THREE.Vector3(
          Math.cos(arcAngle + t * 2) * r + (Math.random() - 0.5) * 0.3,
          (t - 0.5) * 4 + (Math.random() - 0.5) * 0.2,
          Math.sin(arcAngle + t * 2) * r + (Math.random() - 0.5) * 0.3
        ));
      }
      var curve = new THREE.CatmullRomCurve3(points);
      var tubeGeom = new THREE.TubeGeometry(curve, 50, 0.01, 4, false);
      var tubeMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.9, 0.3, 0.2),
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending
      });
      var tube = new THREE.Mesh(tubeGeom, tubeMat);
      scene.add(tube);
    }
  }

  // ── 鼠标追踪 ────────────────────────────────────────
  function onMouseMove(e) {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -((e.clientY / window.innerHeight) * 2 - 1);
  }

  let frame;
  let last;
  let elapsed = 0;
  let samples = 0;
  let duration = 0;
  let slowSeconds = 0;
  const interval = 1000 / (quality === 'low' ? 30 : 60);

  function resume() {
    cancelAnimationFrame(frame);
    last = null;
    if (onScreen && !document.hidden) frame = requestAnimationFrame(animate);
  }

  function animate(now) {
    frame = requestAnimationFrame(animate);
    if (last !== null && now - last < interval - 1) return;
    const dt = last === null ? 0 : (now - last) / 1000;
    last = now;
    elapsed += dt;
    for (const system of particleSystems) {
      const uniforms = system.material.uniforms;
      uniforms.uTime.value = elapsed;
      if (uniforms.uMouse) uniforms.uMouse.value = mouse;
    }
    fireParticles.material.uniforms.uTime.value = elapsed;
    camera.position.x = Math.sin(elapsed * 0.05) * 2;
    camera.position.y = Math.cos(elapsed * 0.03);
    camera.lookAt(0, 0, 0);
    if (composer) composer.render();
    else renderer.render(scene, camera);

    samples++;
    duration += dt;
    if (duration < 1) return;
    const fps = Math.round(samples / duration);
    document.getElementById('hudFps').textContent = fps;
    document.getElementById('hudParticles').textContent = totalParticles.toLocaleString();
    document.getElementById('hudDraw').textContent = renderer.info.render.calls;
    document.getElementById('hudTri').textContent = renderer.info.render.triangles.toLocaleString();
    const gpu = document.getElementById('hudGpu');
    gpu.textContent = fps >= 30 ? 'COOL' : fps >= 18 ? 'WARM' : 'HOT';
    gpu.className = fps >= 30 ? 'val' : 'hot';
    slowSeconds = fps < 18 ? slowSeconds + 1 : 0;
    duration = samples = 0;
    if (slowSeconds >= 3) onSlow?.();
  }

  function dispose() {
    observer.disconnect();
    events.abort();
    cancelAnimationFrame(frame);
    scene.traverse(obj => {
      obj.geometry?.dispose();
      obj.material?.dispose();
    });
    composer?.passes.forEach(pass => pass.dispose());
    composer?.dispose();
    renderer.dispose();
  }

  try {
    init();
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
