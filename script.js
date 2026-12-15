/* ==========================================================================
   Solar System — interactions and 3D scenes
   ========================================================================== */

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const narrowScreen = () => window.matchMedia("(max-width: 819px)").matches;

/* --------------------------------------------------------------------------
   1. Page chrome: nav menu, scroll state, back-to-top, scroll reveals
   -------------------------------------------------------------------------- */

const navWrap = document.getElementById("navbar");
const navToggle = document.getElementById("nav-toggle");
const navList = document.getElementById("nav-list");
const toTop = document.getElementById("to-top");

function closeNav() {
  if (!navWrap) return;
  navWrap.classList.remove("is-open");
  navToggle?.setAttribute("aria-expanded", "false");
  navToggle?.setAttribute("aria-label", "Open menu");
}

navToggle?.addEventListener("click", () => {
  const open = navWrap.classList.toggle("is-open");
  navToggle.setAttribute("aria-expanded", String(open));
  navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
});

navList?.addEventListener("click", (event) => {
  if (event.target.closest("a")) closeNav();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeNav();
});

window.addEventListener("resize", () => {
  if (!narrowScreen()) closeNav();
});

function onScroll() {
  const y = window.scrollY || 0;
  navWrap?.classList.toggle("is-stuck", y > 8);
  toTop?.classList.toggle("show", y > 600);
}

window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

toTop?.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
});

/* Stagger the reveal delay per group of siblings */
const revealEls = Array.from(document.querySelectorAll(".reveal"));
const seen = new Map();
revealEls.forEach((el) => {
  const parent = el.parentElement;
  const index = seen.get(parent) || 0;
  el.style.setProperty("--i", String(Math.min(index, 5)));
  seen.set(parent, index + 1);
});

const pendingReveals = new Set(revealEls);

function reveal(el) {
  el.classList.add("is-visible");
  pendingReveals.delete(el);
}

if ("IntersectionObserver" in window && !reduceMotion) {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          reveal(entry.target);
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
  );
  revealEls.forEach((el) => revealObserver.observe(el));

  /* Safety net for fast or programmatic jumps: anything already on screen
     is shown even if the observer callback was skipped. */
  let sweepQueued = false;
  const sweep = () => {
    sweepQueued = false;
    const limit = window.innerHeight * 0.94;
    pendingReveals.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < limit && rect.bottom > 0) reveal(el);
    });
  };
  const queueSweep = () => {
    if (sweepQueued || pendingReveals.size === 0) return;
    sweepQueued = true;
    requestAnimationFrame(sweep);
  };
  window.addEventListener("scroll", queueSweep, { passive: true });
  window.addEventListener("resize", queueSweep);
  window.addEventListener("load", queueSweep);
  queueSweep();
} else {
  revealEls.forEach((el) => el.classList.add("is-visible"));
}

requestAnimationFrame(() => document.body.classList.add("is-ready"));

/* --------------------------------------------------------------------------
   1b. 3D support: decide up front, and keep a designed page either way
   -------------------------------------------------------------------------- */

const stageEl = document.getElementById("stage");
const stageNote = document.getElementById("stage-note");

/* ?no3d=1 or #no3d forces the illustrated view. It is the same code path the
   WebGL check takes, and it is what a device without WebGL gets. */
const forceIllustration = /[?&#]no3d(=1)?(&|#|$)/.test(
  window.location.search + window.location.hash
);

function supportsWebGL() {
  if (forceIllustration) return false;
  try {
    const probe = document.createElement("canvas");
    const gl =
      probe.getContext("webgl2") ||
      probe.getContext("webgl") ||
      probe.getContext("experimental-webgl");
    if (!gl) return false;
    const lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
    return true;
  } catch (error) {
    return false;
  }
}

/* Stops the illustrated orbits once they are hidden behind the 3D scene. */
function stopFallbackMotion() {
  document
    .querySelectorAll(".stage-fallback animateTransform")
    .forEach((node) => node.remove());
}

/* The illustrated Solar System is already painted by the time this runs; this
   only labels it and removes the 3D canvas so nothing empty can show. */
function useFallback(reason) {
  if (stageEl) {
    stageEl.classList.remove("has-3d");
    stageEl.classList.add("no-3d");
    stageEl.dataset.fallback = reason;
  }
  document
    .querySelectorAll(".planet-visual")
    .forEach((el) => el.classList.remove("is-live"));
  if (stageNote) {
    stageNote.textContent =
      reason === "unsupported"
        ? "3D is not available on this device, so this is an illustrated view."
        : "The 3D view could not start here, so this is an illustrated view.";
    stageNote.hidden = false;
  }
  stopFallbackMotion();
}

/* Called once the scene has actually drawn a frame, never before. */
function mark3dReady() {
  if (stageEl) {
    stageEl.classList.remove("no-3d");
    stageEl.classList.add("has-3d");
  }
  if (stageNote) {
    stageNote.hidden = true;
    stageNote.textContent = "";
  }
  stopFallbackMotion();
}

if (reduceMotion) stopFallbackMotion();

/* --------------------------------------------------------------------------
   2. Shared helpers for the 3D scenes
   -------------------------------------------------------------------------- */

const TEXTURES = [
  "mercury",
  "venus",
  "earth",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
  "sun",
];

const textureUrl = (key) =>
  `assets/textures/${narrowScreen() || window.devicePixelRatio < 1.5 ? "small/" : ""}${key}.jpg`;

function ringTexture(THREE) {
  const size = 512;
  const radius = size / 2;
  const inner = 0.62;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);

  const steps = 420;
  const band = (radius * (1 - inner)) / steps + 1.4;

  for (let i = 0; i < steps; i += 1) {
    const f = inner + (1 - inner) * (i / steps);
    const n =
      Math.sin(f * 92) * 0.5 + Math.sin(f * 31 + 1.2) * 0.34 + Math.sin(f * 187) * 0.16;
    let alpha = Math.max(0, Math.min(1, 0.5 + n * 0.5));
    if (f > 0.855 && f < 0.895) alpha *= 0.1; // Cassini-style division
    if (f < inner + 0.02) alpha *= 0.35;
    const shade = Math.round(206 + n * 40);
    ctx.strokeStyle = `rgba(${shade}, ${Math.round(shade * 0.94)}, ${Math.round(
      shade * 0.8
    )}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = band;
    ctx.beginPath();
    ctx.arc(radius, radius, f * radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

function glowTexture(THREE) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255, 246, 214, 0.95)");
  g.addColorStop(0.22, "rgba(255, 199, 94, 0.55)");
  g.addColorStop(0.5, "rgba(255, 146, 46, 0.2)");
  g.addColorStop(1, "rgba(255, 120, 20, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/* --------------------------------------------------------------------------
   3. The hero: Sun spinning in place, eight planets orbiting it
   -------------------------------------------------------------------------- */

const PLANET_DATA = [
  { key: "mercury", radius: 0.42, orbit: 4.6, speed: 0.34, spin: 0.22, tilt: 0.002, phase: 0.4 },
  { key: "venus", radius: 0.64, orbit: 6.1, speed: 0.25, spin: 0.12, tilt: 0.05, phase: 2.1 },
  { key: "earth", radius: 0.68, orbit: 7.8, speed: 0.2, spin: 0.32, tilt: 0.41, phase: 3.9 },
  { key: "mars", radius: 0.52, orbit: 9.5, speed: 0.16, spin: 0.3, tilt: 0.44, phase: 5.4 },
  { key: "jupiter", radius: 1.72, orbit: 13.1, speed: 0.086, spin: 0.6, tilt: 0.05, phase: 1.1 },
  {
    key: "saturn",
    radius: 1.42,
    orbit: 16.8,
    speed: 0.064,
    spin: 0.55,
    tilt: 0.47,
    phase: 2.9,
    ring: [1.75, 2.65],
  },
  { key: "uranus", radius: 0.9, orbit: 19.9, speed: 0.045, spin: 0.4, tilt: 1.71, phase: 4.6 },
  { key: "neptune", radius: 0.88, orbit: 22.6, speed: 0.036, spin: 0.42, tilt: 0.49, phase: 0.8 },
];

const SUN_RADIUS = 2.6;
const HALF_SPAN = 23.6;

async function initHero(THREE) {
  const canvas = document.getElementById("solar-canvas");
  const stage = canvas?.parentElement;
  if (!canvas || !stage) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
  } catch (error) {
    console.warn("WebGL unavailable for the hero scene", error);
    useFallback("unsupported");
    return;
  }

  let drewFrame = false;
  const reportReady = () => {
    if (drewFrame) return;
    drewFrame = true;
    mark3dReady();
  };

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    console.warn("The hero 3D context was lost; switching to the illustration");
    stop();
    useFallback("lost");
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 900);

   Solar System — interactions and 3D scenes
   ========================================================================== */

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const narrowScreen = () => window.matchMedia("(max-width: 819px)").matches;

/* --------------------------------------------------------------------------
   1. Page chrome: nav menu, scroll state, back-to-top, scroll reveals
   -------------------------------------------------------------------------- */

const navWrap = document.getElementById("navbar");
const navToggle = document.getElementById("nav-toggle");
const navList = document.getElementById("nav-list");
const toTop = document.getElementById("to-top");

function closeNav() {
  if (!navWrap) return;
  navWrap.classList.remove("is-open");
  navToggle?.setAttribute("aria-expanded", "false");
  navToggle?.setAttribute("aria-label", "Open menu");
}

navToggle?.addEventListener("click", () => {
  const open = navWrap.classList.toggle("is-open");
  navToggle.setAttribute("aria-expanded", String(open));
  navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
});

navList?.addEventListener("click", (event) => {
  if (event.target.closest("a")) closeNav();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeNav();
});

window.addEventListener("resize", () => {
  if (!narrowScreen()) closeNav();
});

function onScroll() {
  const y = window.scrollY || 0;
  navWrap?.classList.toggle("is-stuck", y > 8);
  toTop?.classList.toggle("show", y > 600);
}

window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

toTop?.addEventListener("click", () => {
  window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
});

/* Stagger the reveal delay per group of siblings */
const revealEls = Array.from(document.querySelectorAll(".reveal"));
const seen = new Map();
revealEls.forEach((el) => {
  const parent = el.parentElement;
  const index = seen.get(parent) || 0;
  el.style.setProperty("--i", String(Math.min(index, 5)));
  seen.set(parent, index + 1);
});

const pendingReveals = new Set(revealEls);

function reveal(el) {
  el.classList.add("is-visible");
  pendingReveals.delete(el);
}

if ("IntersectionObserver" in window && !reduceMotion) {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          reveal(entry.target);
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
  );
  revealEls.forEach((el) => revealObserver.observe(el));

  /* Safety net for fast or programmatic jumps: anything already on screen
     is shown even if the observer callback was skipped. */
  let sweepQueued = false;
  const sweep = () => {
    sweepQueued = false;
    const limit = window.innerHeight * 0.94;
    pendingReveals.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < limit && rect.bottom > 0) reveal(el);
    });
  };
  const queueSweep = () => {
    if (sweepQueued || pendingReveals.size === 0) return;
    sweepQueued = true;
    requestAnimationFrame(sweep);
  };
  window.addEventListener("scroll", queueSweep, { passive: true });
  window.addEventListener("resize", queueSweep);
  window.addEventListener("load", queueSweep);
  queueSweep();
} else {
  revealEls.forEach((el) => el.classList.add("is-visible"));
}

requestAnimationFrame(() => document.body.classList.add("is-ready"));

/* --------------------------------------------------------------------------
   1b. 3D support: decide up front, and keep a designed page either way
   -------------------------------------------------------------------------- */

const stageEl = document.getElementById("stage");
const stageNote = document.getElementById("stage-note");

/* ?no3d=1 or #no3d forces the illustrated view. It is the same code path the
   WebGL check takes, and it is what a device without WebGL gets. */
const forceIllustration = /[?&#]no3d(=1)?(&|#|$)/.test(
  window.location.search + window.location.hash
);

function supportsWebGL() {
  if (forceIllustration) return false;
  try {
    const probe = document.createElement("canvas");
    const gl =
      probe.getContext("webgl2") ||
      probe.getContext("webgl") ||
      probe.getContext("experimental-webgl");
    if (!gl) return false;
    const lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
    return true;
  } catch (error) {
    return false;
  }
}

/* Stops the illustrated orbits once they are hidden behind the 3D scene. */
function stopFallbackMotion() {
  document
    .querySelectorAll(".stage-fallback animateTransform")
    .forEach((node) => node.remove());
}

/* The illustrated Solar System is already painted by the time this runs; this
   only labels it and removes the 3D canvas so nothing empty can show. */
function useFallback(reason) {
  if (stageEl) {
    stageEl.classList.remove("has-3d");
    stageEl.classList.add("no-3d");
    stageEl.dataset.fallback = reason;
  }
  document
    .querySelectorAll(".planet-visual")
    .forEach((el) => el.classList.remove("is-live"));
  if (stageNote) {
    stageNote.textContent =
      reason === "unsupported"
        ? "3D is not available on this device, so this is an illustrated view."
        : "The 3D view could not start here, so this is an illustrated view.";
    stageNote.hidden = false;
  }
}

/* Called once the scene has actually drawn a frame, never before. */
function mark3dReady() {
  if (stageEl) {
    stageEl.classList.remove("no-3d");
    stageEl.classList.add("has-3d");
  }
  if (stageNote) {
    stageNote.hidden = true;
    stageNote.textContent = "";
  }
  stopFallbackMotion();
}


/* --------------------------------------------------------------------------
   2. Shared helpers for the 3D scenes
   -------------------------------------------------------------------------- */

const TEXTURES = [
  "mercury",
  "venus",
  "earth",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
  "sun",
];

const textureUrl = (key) =>
  `assets/textures/${narrowScreen() || window.devicePixelRatio < 1.5 ? "small/" : ""}${key}.jpg`;

function ringTexture(THREE) {
  const size = 512;
  const radius = size / 2;
  const inner = 0.62;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);

  const steps = 420;
  const band = (radius * (1 - inner)) / steps + 1.4;

  for (let i = 0; i < steps; i += 1) {
    const f = inner + (1 - inner) * (i / steps);
    const n =
      Math.sin(f * 92) * 0.5 + Math.sin(f * 31 + 1.2) * 0.34 + Math.sin(f * 187) * 0.16;
    let alpha = Math.max(0, Math.min(1, 0.5 + n * 0.5));
    if (f > 0.855 && f < 0.895) alpha *= 0.1; // Cassini-style division
    if (f < inner + 0.02) alpha *= 0.35;
    const shade = Math.round(206 + n * 40);
    ctx.strokeStyle = `rgba(${shade}, ${Math.round(shade * 0.94)}, ${Math.round(
      shade * 0.8
    )}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = band;
    ctx.beginPath();
    ctx.arc(radius, radius, f * radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

function glowTexture(THREE) {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255, 246, 214, 0.95)");
  g.addColorStop(0.22, "rgba(255, 199, 94, 0.55)");
  g.addColorStop(0.5, "rgba(255, 146, 46, 0.2)");
  g.addColorStop(1, "rgba(255, 120, 20, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/* --------------------------------------------------------------------------
   3. The hero: Sun spinning in place, eight planets orbiting it
   -------------------------------------------------------------------------- */

const PLANET_DATA = [
  { key: "mercury", radius: 0.42, orbit: 4.6, speed: 0.34, spin: 0.22, tilt: 0.002, phase: 0.4 },
  { key: "venus", radius: 0.64, orbit: 6.1, speed: 0.25, spin: 0.12, tilt: 0.05, phase: 2.1 },
  { key: "earth", radius: 0.68, orbit: 7.8, speed: 0.2, spin: 0.32, tilt: 0.41, phase: 3.9 },
  { key: "mars", radius: 0.52, orbit: 9.5, speed: 0.16, spin: 0.3, tilt: 0.44, phase: 5.4 },
  { key: "jupiter", radius: 1.72, orbit: 13.1, speed: 0.086, spin: 0.6, tilt: 0.05, phase: 1.1 },
  {
    key: "saturn",
    radius: 1.42,
    orbit: 16.8,
    speed: 0.064,
    spin: 0.55,
    tilt: 0.47,
    phase: 2.9,
    ring: [1.75, 2.65],
  },
  { key: "uranus", radius: 0.9, orbit: 19.9, speed: 0.045, spin: 0.4, tilt: 1.71, phase: 4.6 },
  { key: "neptune", radius: 0.88, orbit: 22.6, speed: 0.036, spin: 0.42, tilt: 0.49, phase: 0.8 },
];

const SUN_RADIUS = 2.6;
const HALF_SPAN = 23.6;

async function initHero(THREE) {
  const canvas = document.getElementById("solar-canvas");
  const stage = canvas?.parentElement;
  if (!canvas || !stage) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
  } catch (error) {
    console.warn("WebGL unavailable for the hero scene", error);
    useFallback("unsupported");
    return;
  }

  let drewFrame = false;
  const reportReady = () => {
    if (drewFrame) return;
    drewFrame = true;
    mark3dReady();
  };

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    console.warn("The hero 3D context was lost; switching to the illustration");
    stop();
    useFallback("lost");
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 900);

  const loader = new THREE.TextureLoader();
  const loadTexture = (key) =>
    new Promise((resolve) => {
      loader.load(
        textureUrl(key),
        (texture) => {
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
          resolve(texture);
        },
        undefined,
        () => resolve(null)
      );
    });

  /* Sun */
  const sunTexture = await loadTexture("sun");
  const sunMaterial = new THREE.MeshBasicMaterial({
    map: sunTexture,
    color: sunTexture ? 0xffffff : 0xffb347,
  });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(SUN_RADIUS, 64, 48), sunMaterial);
  scene.add(sun);

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(THREE),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    })
  );
  glow.scale.setScalar(SUN_RADIUS * 7.5);
  scene.add(glow);

  /* Lights: the Sun itself, plus a dim fill so night sides stay readable */
  const sunLight = new THREE.PointLight(0xfff2d4, 2.7, 0, 0);
  scene.add(sunLight);
  scene.add(new THREE.AmbientLight(0x2b3a63, 0.9));
  const fill = new THREE.DirectionalLight(0x7f9bff, 0.35);
  fill.position.set(-1, 0.6, -1);
  scene.add(fill);

  /* Starfield */
  const starCount = narrowScreen() ? 900 : 1600;
  const positions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i += 1) {
    const r = 60 + Math.random() * 120;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const stars = new THREE.Points(
    starGeometry,
    new THREE.PointsMaterial({
      color: 0xdfe8ff,
      size: 0.85,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  scene.add(stars);

  /* Planets */
  const system = new THREE.Group();
  system.rotation.z = 0.04;
  scene.add(system);

  const orbitMaterial = new THREE.LineBasicMaterial({
    color: 0x4a6ea8,
    transparent: true,
    opacity: 0.28,
  });

  const rings = ringTexture(THREE);
  const planets = [];

  await Promise.all(
    PLANET_DATA.map(async (data) => {
      const pivot = new THREE.Group();
      pivot.rotation.y = -data.phase;
      system.add(pivot);

      const points = [];
      for (let i = 0; i <= 128; i += 1) {
        const angle = (i / 128) * Math.PI * 2;
        points.push(
          new THREE.Vector3(Math.cos(angle) * data.orbit, 0, Math.sin(angle) * data.orbit)
        );
      }
      const orbitLine = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(points),
        orbitMaterial
      );
      system.add(orbitLine);

      const texture = await loadTexture(data.key);
      const material = new THREE.MeshStandardMaterial({
        map: texture,
        color: texture ? 0xffffff : 0x8f9bb3,
        roughness: 0.95,
        metalness: 0,
      });
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(data.radius, 48, 32),
        material
      );
      mesh.position.x = data.orbit;
      mesh.rotation.z = data.tilt;
      pivot.add(mesh);

      if (data.ring) {
        const ringMesh = new THREE.Mesh(
          new THREE.RingGeometry(data.ring[0], data.ring[1], 96),
          new THREE.MeshBasicMaterial({
            map: rings,
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        ringMesh.rotation.x = Math.PI / 2;
        ringMesh.rotation.z = data.tilt;
        mesh.add(ringMesh);
      }

      planets.push({ ...data, pivot, mesh });
    })
  );

  /* Framing: keep the whole system in view on wide screens, zoom into the
     inner system on tall/narrow ones so the Sun is still legible. */
  function resize() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    const aspect = width / height;
    camera.aspect = aspect;
    const vFov = (camera.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const portrait = aspect < 1;
    const elevation = portrait ? 1.14 : 0.66;
    const halfWidth = HALF_SPAN * (portrait ? 0.62 : 1);
    const halfHeight = HALF_SPAN * Math.sin(elevation) * (portrait ? 0.8 : 0.62);
    const distance =
      Math.max(halfWidth / Math.tan(hFov / 2), halfHeight / Math.tan(vFov / 2)) * 1.05;
    camera.position.set(0, Math.sin(elevation) * distance, Math.cos(elevation) * distance);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    reportReady();
  }

  resize();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(stage);

  /* Gentle pointer tilt (mouse or finger), smoothed in the loop */
  const pointer = { x: 0, y: 0 };
  const target = { x: 0, y: 0 };
  const onPointer = (event) => {
    const rect = stage.getBoundingClientRect();
    target.x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    target.y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
  };
  stage.addEventListener("pointermove", onPointer, { passive: true });
  stage.addEventListener("pointerleave", () => {
    target.x = 0;
    target.y = 0;
  });

  const basePosition = new THREE.Vector3();
  const clock = new THREE.Clock();
  let elapsed = 0;
  let running = false;

  function frame() {
    const delta = Math.min(clock.getDelta(), 0.06);
    elapsed += delta * (reduceMotion ? 0.4 : 1);

    sun.rotation.y += delta * 0.07;
    stars.rotation.y += delta * 0.005;

    planets.forEach((planet) => {
      planet.pivot.rotation.y = -(elapsed * planet.speed + planet.phase);
      planet.mesh.rotation.y += delta * planet.spin;
    });

    pointer.x += (target.x - pointer.x) * 0.05;
    pointer.y += (target.y - pointer.y) * 0.05;
    basePosition.copy(camera.position);
    const azimuth = pointer.x * 0.18;
    const lift = pointer.y * 0.12;
    camera.position.set(
      Math.sin(azimuth) * basePosition.z,
      basePosition.y + lift * basePosition.y * 0.35,
      Math.cos(azimuth) * basePosition.z
    );
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
    reportReady();
  }

  function start() {
    if (running) return;
    running = true;
    clock.getDelta();
    renderer.setAnimationLoop(frame);
  }

  function stop() {
    running = false;
    renderer.setAnimationLoop(null);
  }

  const heroObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => (entry.isIntersecting ? start() : stop()));
    },
    { threshold: 0.02 }
  );
  heroObserver.observe(stage);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else if (stage.getBoundingClientRect().bottom > 0) start();
  });

  if (reduceMotion) renderer.render(scene, camera);
}

/* --------------------------------------------------------------------------
   4. Planet cards: one small rotating 3D sphere each, built on demand
   -------------------------------------------------------------------------- */

function createPlanetViewer(THREE, container) {
  const canvas = container.querySelector("canvas");
  if (!canvas) return;

  const key = container.dataset.planet;
  const data = PLANET_DATA.find((planet) => planet.key === key);
  if (!data) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "low-power",
    });
  } catch (error) {
    console.warn(`WebGL unavailable for the ${key} card`, error);
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  camera.position.set(0, 0.12, key === "saturn" ? 8 : 5.1);
  camera.lookAt(0, 0, 0);

  const material = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.28, 56, 40), material);
  mesh.rotation.z = data.tilt;
  scene.add(mesh);

  scene.add(new THREE.AmbientLight(0x33456e, 1.1));
  const keyLight = new THREE.DirectionalLight(0xfff4dd, 2.6);
  keyLight.position.set(-2.4, 1.8, 3.2);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x6f8dff, 0.9);
  rimLight.position.set(2.6, -1.4, -2.2);
  scene.add(rimLight);

  if (key === "saturn") {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.55, 2.15, 96),
      new THREE.MeshBasicMaterial({
        map: ringTexture(THREE),
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = Math.PI / 2;
    mesh.add(ring);
  }

  const loader = new THREE.TextureLoader();
  loader.load(
    textureUrl(key),
    (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      material.map = texture;
      material.color.set(0xffffff);
      material.needsUpdate = true;
      renderer.render(scene, camera);
    },
    undefined,
    () => {
      material.color.set(0x8f9bb3);
    }
  );

  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  let visible = false;
  let last = 0;

  function frame(time) {
    if (reduceMotion) {
      renderer.render(scene, camera);
      return;
    }
    if (time - last < 33) return; // ~30fps is plenty for a slow spin
    last = time;
    mesh.rotation.y += 0.006;
    renderer.render(scene, camera);
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && !visible) {
          visible = true;
          container.classList.add("is-live");
          if (reduceMotion) renderer.render(scene, camera);
          else renderer.setAnimationLoop(frame);
        } else if (!entry.isIntersecting && visible) {
          visible = false;
          renderer.setAnimationLoop(null);
        }
      });
    },
    { threshold: 0.05 }
  );
  observer.observe(container);
}

async function initCards(THREE) {
  const containers = Array.from(document.querySelectorAll(".planet-visual[data-planet]"));
  containers.forEach((container) => createPlanetViewer(THREE, container));
}

/* --------------------------------------------------------------------------
   5. Boot
   -------------------------------------------------------------------------- */

async function boot() {
  /* No WebGL: keep the illustrated Solar System that is already on screen and
     skip downloading the 3D engine entirely. */
  if (!supportsWebGL()) {
    useFallback("unsupported");
    return;
  }

  let THREE;
  try {
    THREE = await import("./assets/js/three.module.min.js");
  } catch (error) {
    console.warn("three.js could not be loaded; keeping the illustration", error);
    useFallback("error");
    return;
  }

  try {
    await initHero(THREE);
  } catch (error) {
    console.warn("The hero scene failed to start", error);
    useFallback("error");
  }

  try {
    await initCards(THREE);
  } catch (error) {
    console.warn("The planet cards failed to start", error);
  }
}

boot();
