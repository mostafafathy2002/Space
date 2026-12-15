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
/* Set once the illustrated orbits are running, so 3D can stop them. */
let illustrationStopper = null;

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
  if (illustrationStopper) illustrationStopper();
}


/* --------------------------------------------------------------------------
   1c. The in-page planet card: four facts, then the way out to Wikipedia
   -------------------------------------------------------------------------- */

const sheetEl = document.getElementById("planet-sheet");
const sheetTitle = document.getElementById("planet-sheet-title");
const sheetFacts = document.getElementById("planet-facts");
const sheetLink = document.getElementById("planet-sheet-link");
const sheetClose = document.getElementById("planet-sheet-close");
let sheetReturnFocus = null;

function openPlanetSheet(key) {
  const data = PLANET_FACTS[key];
  if (!sheetEl || !data) return;
  const card = document.querySelector('[data-planet-open="' + key + '"]');
  const wiki = card ? card.getAttribute("href") : "";

  sheetTitle.textContent = data.name;
  sheetFacts.textContent = "";
  data.facts.forEach((fact) => {
    const li = document.createElement("li");
    li.textContent = fact;
    sheetFacts.appendChild(li);
  });
  if (wiki) {
    sheetLink.href = wiki;
    sheetLink.hidden = false;
  } else {
    sheetLink.hidden = true;
  }

  sheetReturnFocus = document.activeElement;
  sheetEl.hidden = false;
  document.body.classList.add("sheet-open");
  requestAnimationFrame(() => sheetEl.classList.add("is-open"));
  if (sheetClose) sheetClose.focus({ preventScroll: true });
}

function closePlanetSheet() {
  if (!sheetEl || sheetEl.hidden) return;
  sheetEl.classList.remove("is-open");
  document.body.classList.remove("sheet-open");
  window.setTimeout(() => {
    sheetEl.hidden = true;
  }, 180);
  if (sheetReturnFocus && sheetReturnFocus.focus) {
    sheetReturnFocus.focus({ preventScroll: true });
  }
}

document.addEventListener("click", (event) => {
  const closer = event.target.closest("[data-sheet-close], #planet-sheet-close");
  if (closer) {
    event.preventDefault();
    closePlanetSheet();
    return;
  }
  const trigger = event.target.closest("[data-planet-open], .fallback-arm[data-planet]");
  if (!trigger) return;
  const key = trigger.dataset.planetOpen || trigger.dataset.planet;
  if (!PLANET_FACTS[key]) return;
  event.preventDefault();
  openPlanetSheet(key);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closePlanetSheet();
});

/* --------------------------------------------------------------------------
   1d. The illustrated orbits, driven from here so they always turn
   -------------------------------------------------------------------------- */

function startIllustrationMotion() {
  const arms = Array.from(
    document.querySelectorAll(".stage-fallback .fallback-arm")
  );
  if (!arms.length) return null;

  /* Each arm keeps its own pace, taken from the SVG before the SVG's own
     animation elements are removed: one clock, one source of truth. */
  const speeds = arms.map((arm) => {
    const node = arm.querySelector("animateTransform");
    const duration = node ? parseFloat(node.getAttribute("dur")) : 24;
    return 360 / (duration > 0 ? duration : 24);
  });
  arms.forEach((arm) => {
    arm.querySelectorAll("animateTransform").forEach((node) => node.remove());
  });

  const stage = document.getElementById("stage");
  let startedAt = null;
  let running = false;
  let rafId = 0;

  const frame = (now) => {
    if (startedAt === null) startedAt = now;
    const seconds = ((now - startedAt) / 1000) * (reduceMotion ? 0.4 : 1);
    arms.forEach((arm, index) => {
      const spin = arm.firstElementChild;
      if (!spin) return;
      const angle = (-seconds * speeds[index]).toFixed(3);
      spin.setAttribute("transform", "rotate(" + angle + " 50 50)");
    });
    rafId = requestAnimationFrame(frame);
  };

  const start = () => {
    if (running) return;
    running = true;
    rafId = requestAnimationFrame(frame);
  };
  const stop = () => {
    if (!running) return;
    running = false;
    cancelAnimationFrame(rafId);
  };

  if ("IntersectionObserver" in window && stage) {
    new IntersectionObserver(
      (entries) => entries.forEach((entry) => (entry.isIntersecting ? start() : stop())),
      { threshold: 0 }
    ).observe(stage);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });

  start();
  return stop;
}

illustrationStopper = startIllustrationMotion();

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

/* Four short facts per planet, one easy line each, for the in-page card. */
const PLANET_FACTS = {
  mercury: {
    name: "Mercury",
    facts: [
      "Diameter: 4,879 km, the smallest planet.",
      "One year there: 88 Earth days.",
      "One spin on its axis: 59 Earth days.",
      "Almost no air: 430 C by day, -180 C at night. No moons.",
    ],
  },
  venus: {
    name: "Venus",
    facts: [
      "Diameter: 12,104 km, close to the size of Earth.",
      "One year there: 225 Earth days.",
      "One spin: 243 Earth days, and it spins backwards.",
      "The hottest planet: about 465 C under thick clouds.",
    ],
  },
  earth: {
    name: "Earth",
    facts: [
      "Diameter: 12,742 km.",
      "One year: 365.25 days.",
      "One spin: 24 hours.",
      "The only planet with liquid water on its surface. One moon.",
    ],
  },
  mars: {
    name: "Mars",
    facts: [
      "Diameter: 6,779 km, about half of Earth.",
      "One year there: 687 Earth days.",
      "One spin: 24.6 hours, close to an Earth day.",
      "Two small moons, and the tallest volcano we know of.",
    ],
  },
  jupiter: {
    name: "Jupiter",
    facts: [
      "Diameter: 139,820 km, the largest planet.",
      "One year there: 11.9 Earth years.",
      "One spin: 9.9 hours, the fastest of the eight.",
      "The Great Red Spot is a storm wider than the whole Earth.",
    ],
  },
  saturn: {
    name: "Saturn",
    facts: [
      "Diameter: 116,460 km.",
      "One year there: 29.4 Earth years.",
      "One spin: 10.7 hours.",
      "Its rings are ice and rock, most of them only metres thick.",
    ],
  },
  uranus: {
    name: "Uranus",
    facts: [
      "Diameter: 50,724 km.",
      "One year there: 84 Earth years.",
      "One spin: 17.2 hours.",
      "It is tipped on its side, so it rolls around the Sun.",
    ],
  },
  neptune: {
    name: "Neptune",
    facts: [
      "Diameter: 49,244 km.",
      "One year there: 165 Earth years.",
      "One spin: 16 hours.",
      "The windiest planet: gusts of more than 2,000 km/h.",
    ],
  },
};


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
      mesh.userData.planetKey = data.key;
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

  /* A tap that does not drag is a click on a planet: open its card. */
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let pressedAt = null;
  stage.addEventListener("pointerdown", (event) => {
    pressedAt = { x: event.clientX, y: event.clientY };
  });
  stage.addEventListener("pointerup", (event) => {
    if (!pressedAt) return;
    const moved = Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y);
    pressedAt = null;
    if (moved > 9) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointerNdc.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(
      planets.map((planet) => planet.mesh),
      false
    );
    if (hits.length) openPlanetSheet(hits[0].object.userData.planetKey);
  });
  stage.addEventListener("pointerleave", () => {
    target.x = 0;
    target.y = 0;
  });

  const basePosition = new THREE.Vector3();
  const clock = new THREE.Clock();
  let elapsed = 0;
  let running = false;

  /* Opening: the Sun grows first, then the planets arrive one after another,
     and the camera settles into place over the same two seconds. */
  const INTRO = 2.1;
  const introStart = performance.now();
  let intro = 0;
  const easeOut = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
  const glowBase = glow.scale.x;

  function frame() {
    const delta = Math.min(clock.getDelta(), 0.06);
    elapsed += delta * (reduceMotion ? 0.4 : 1);
    intro = Math.min(INTRO, (performance.now() - introStart) / 1000);

    const sunT = easeOut(intro / 0.75);
    sun.scale.setScalar(0.2 + 0.8 * sunT);
    glow.scale.setScalar(glowBase * (0.45 + 0.55 * sunT));

    sun.rotation.y += delta * 0.07;
    stars.rotation.y += delta * 0.005;

    planets.forEach((planet, index) => {
      planet.pivot.rotation.y = -(elapsed * planet.speed + planet.phase);
      planet.mesh.rotation.y += delta * planet.spin;
      const arrive = easeOut((intro - (0.3 + index * 0.14)) / 0.6);
      planet.mesh.visible = arrive > 0.02;
      planet.mesh.scale.setScalar(arrive > 0.02 ? arrive : 0.02);
    });

    pointer.x += (target.x - pointer.x) * 0.05;
    pointer.y += (target.y - pointer.y) * 0.05;
    basePosition.copy(camera.position);
    const azimuth = pointer.x * 0.18;
    const lift = pointer.y * 0.12;
    const settle = 1 + 0.26 * (1 - easeOut(intro / 1.7));
    camera.position.set(
      Math.sin(azimuth) * basePosition.z * settle,
      (basePosition.y + lift * basePosition.y * 0.35) * settle,
      Math.cos(azimuth) * basePosition.z * settle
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
