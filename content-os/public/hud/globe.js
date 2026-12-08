// Rotating wireframe globe — the HUD centerpiece and Jarvis trigger.
// Decoupled from app.js/hud.js via window events:
//   emits  "globe:click"            when the user taps the globe
//   listens "assistant:state" {state} → idle | listening | thinking | speaking
import * as THREE from "three";

const canvas = document.getElementById("globeCanvas");
const wrap = document.getElementById("globeClick");
if (canvas && wrap) initGlobe(canvas, wrap);

function initGlobe(canvas, wrap) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.z = 3.0;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const globe = new THREE.Group();
  scene.add(globe);

  const RED = new THREE.Color(0xff2b2b);
  const WHITE = new THREE.Color(0xffffff);

  // Solid dark sphere core (so the back wireframe is occluded).
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.98, 48, 48),
    new THREE.MeshBasicMaterial({ color: 0x0a0608 })
  );
  globe.add(core);

  // Lat/long wireframe shell.
  const wire = new THREE.LineSegments(
    new THREE.WireframeGeometry(new THREE.SphereGeometry(1, 28, 20)),
    new THREE.LineBasicMaterial({ color: RED, transparent: true, opacity: 0.42 })
  );
  globe.add(wire);

  // Glowing surface points.
  const points = new THREE.Points(
    new THREE.SphereGeometry(1.01, 40, 30),
    new THREE.PointsMaterial({ color: WHITE, size: 0.012, transparent: true, opacity: 0.8 })
  );
  globe.add(points);

  // Equator highlight ring.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.18, 1.2, 96),
    new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
  );
  ring.rotation.x = Math.PI / 2.2;
  globe.add(ring);

  globe.rotation.z = 0.36; // subtle axial tilt

  // Expanding "sound waves" — concentric rings that pulse out on mic input.
  const waves = [];
  for (let i = 0; i < 3; i++) {
    const w = new THREE.Mesh(
      new THREE.RingGeometry(1.25, 1.27, 96),
      new THREE.MeshBasicMaterial({ color: RED, transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    w.rotation.x = Math.PI / 2.2;
    w.userData.phase = i / 3;
    globe.add(w);
    waves.push(w);
  }

  let baseSpeed = 0.0016;
  let speed = baseSpeed;
  let targetOpacity = 0.42;
  let micLevel = 0;      // 0..1 live mic amplitude
  let micSmooth = 0;

  let lastW = 0;
  let lastH = 0;
  let lastDpr = 0;

  function resize() {
    const w = wrap.clientWidth || 300;
    const h = wrap.clientHeight || 300;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w <= 0 || h <= 0) return;
    if (w === lastW && h === lastH && dpr === lastDpr) return;
    lastW = w;
    lastH = h;
    lastDpr = dpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener("resize", resize);
  // wrap can resize without a window resize (grid reflow) — observe it.
  if (window.ResizeObserver) new ResizeObserver(resize).observe(wrap);

  let spatialX = 0;
  let spatialY = 0;
  let spatialScale = 1.0;
  let spatialRotX = 0;
  let spatialHasRot = false;

  function animate() {
    requestAnimationFrame(animate);
    resize();
    globe.rotation.y += speed;
    speed += (baseSpeed - speed) * 0.05;
    wire.material.opacity += (targetOpacity - wire.material.opacity) * 0.08;
    ring.rotation.z += 0.002;

    // Smooth the mic level and use it to pulse the globe + emit waves.
    micSmooth += (micLevel - micSmooth) * 0.25;
    const pulse = (1 + micSmooth * 0.12) * spatialScale;
    globe.scale.setScalar(pulse);
    globe.position.x += (spatialX - globe.position.x) * 0.16;
    globe.position.y += (spatialY - globe.position.y) * 0.16;
    if (spatialHasRot) {
      globe.rotation.x += (spatialRotX - globe.rotation.x) * 0.16;
      globe.rotation.z += (0.36 - globe.rotation.z) * 0.08;
    }
    points.material.opacity = 0.55 + micSmooth * 0.45;
    const t = performance.now() / 1000;
    for (const w of waves) {
      const p = (t * 0.5 + w.userData.phase) % 1;          // 0→1 expansion cycle
      const s = 1 + p * (0.5 + micSmooth * 1.6);
      w.scale.setScalar(s);
      w.material.opacity = Math.max(0, (1 - p)) * 0.5 * micSmooth;
    }
    renderer.render(scene, camera);
  }
  animate();

  wrap.addEventListener("click", (e) => {
    if (e.detail === -1 || window.__cooperSuppressGlobeClick) return;
    window.dispatchEvent(new CustomEvent("globe:click"));
  });

  window.addEventListener("assistant:state", (e) => {
    const s = e.detail?.state;
    if (s === "listening") { speed = 0.012; targetOpacity = 0.85; wire.material.color.copy(WHITE); }
    else if (s === "thinking") { speed = 0.03; targetOpacity = 0.7; wire.material.color.copy(RED); }
    else if (s === "speaking") { speed = 0.008; targetOpacity = 0.6; wire.material.color.copy(RED); }
    else { targetOpacity = 0.42; wire.material.color.copy(RED); micLevel = 0; } // idle
  });

  // Live mic amplitude (0..1) from hud.js → drives the radiating waves.
  window.addEventListener("assistant:level", (e) => {
    micLevel = Math.max(0, Math.min(1, e.detail?.level || 0));
  });

  // IronHands & GestureEngine 3D manipulation interface
  window.cooperGlobe = {
    rotate(dx, dy) {
      globe.rotation.y += dx * 0.08;
      spatialRotX = Math.max(-1.1, Math.min(1.1, (spatialHasRot ? spatialRotX : globe.rotation.x) + dy * 0.08));
      spatialHasRot = true;
    },
    pan(dx, dy) {
      spatialX = Math.max(-0.9, Math.min(0.9, spatialX + dx));
      spatialY = Math.max(-0.7, Math.min(0.7, spatialY + dy));
    },
    setTransform(t = {}) {
      if (typeof t.x === "number") spatialX = Math.max(-0.9, Math.min(0.9, t.x * 0.45));
      if (typeof t.y === "number") spatialY = Math.max(-0.7, Math.min(0.7, t.y * 0.45));
      if (typeof t.scale === "number") spatialScale = Math.max(0.55, Math.min(1.85, t.scale));
      if (typeof t.rotY === "number") globe.rotation.y = t.rotY;
      if (typeof t.rotX === "number") {
        spatialRotX = Math.max(-1.1, Math.min(1.1, t.rotX));
        spatialHasRot = true;
      }
    },
    resetTransform() {
      spatialX = 0;
      spatialY = 0;
      spatialScale = 1.0;
      spatialRotX = 0;
      spatialHasRot = false;
    },
    zoom(delta) {
      camera.position.z = Math.max(1.6, Math.min(5.5, camera.position.z - delta * 3));
    },
  };
}

