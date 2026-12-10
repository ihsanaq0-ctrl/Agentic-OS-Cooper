/**
 * Stonic Ania v3.1.24 × Cooper AI Company OS — Unified 3-Column HUD Cockpit
 * Implements:
 *  - Left Column ("YOUR WORLD"): Dotted cyan 3D Earth globe canvas + proactive memory/web digest
 *  - Center-Left: 5 Neural Circuit Nodes (MEMORY, SKILLS, CHARACTER, SETTING, AGENT HUB)
 *  - Center Stage: Holographic Persona Bust ("Waves", "Silk", "Bob") + "new | classic" toggle
 *  - Bottom-Center ("VISUAL HUB | Gesture"): Isometric 3D cyan wireframe stack + live blueprint generator
 *  - Right Column ("VOICE | NOTES"): Bilingual Roman Urdu/Urdu/English assistant + Shared Brain Vault editor
 *  - Modals: Agent Hub (6 Departments, 23 5-Part SOPs, Autonomy Ladder, Sales CRM), Characters, 3D Look Carousel
 *  - SEC-01 Identity Checkpoint Biometric Gate (478-point cyan face mesh + L-01/P-02/F-03 telemetry + 6-digit numpad)
 */

const state = {
  overview: null,
  activeDept: "content",
  activeBrainDoc: "COMPANY.md",
  activeCharacterGender: "female",
  selectedCharacterId: "assistant",
  activeLook: "waves",
  stageMode: "new", // "new" (Ania Hologram) | "classic" (Cooper 3D Globe / Arc Reactor)
  awarenessEnabled: true,
  autonomousSubAgents: true,
  subAgentModel: "gemini-3.5-flash",
  selectedSopSlug: "content-scout",
  sec01Mode: "face", // "face" | "passcode"
  sec01PinBuffer: "",
  sec01Blinks: 0,
  sec01Ear: 0.31,
  sec01Yaw: 1,
  sec01Pitch: 0,
  sec01Roll: -1,
};

function playHudCue(cue = "select") {
  if (window.CooperSound?.play) {
    try { window.CooperSound.play(cue); } catch (_) {}
  }
}

function showToast(msg, type = "success") {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.className = `toast ${type}`;
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add("hidden"), 3200);
}

// ── 1. Fetch & Hydrate Company Overview + Brain Vault ────────────────────────
export async function fetchCompanyOverview() {
  try {
    const res = await fetch("/api/company/overview");
    if (!res.ok) return null;
    const data = await res.json();
    state.overview = data;
    if (data.activeLook) state.activeLook = data.activeLook;
    if (data.activeCharacter?.id) state.selectedCharacterId = data.activeCharacter.id;
    renderHeaderCharacterBadge();
    renderBrainVaultEditor();
    renderAgentHubModal();
    renderSkillsModal();
    renderCharactersModal();
    renderLookCarouselModal();
    return data;
  } catch (err) {
    console.warn("[StonicCockpit] Failed to load company overview:", err.message);
    return null;
  }
}

function renderHeaderCharacterBadge() {
  const char = state.overview?.activeCharacter || { name: "Cooper", role: "Executive Conductor", voice_name: "Aoede" };
  const badgeName = document.getElementById("stonicActiveCharName");
  const badgeLook = document.getElementById("stonicActiveLookTag");
  const stageTitle = document.getElementById("stonicStagePersonaTitle");
  if (badgeName) badgeName.textContent = `${char.name} · ${char.role}`;
  if (badgeLook) badgeLook.textContent = state.activeLook.toUpperCase();
  if (stageTitle) {
    stageTitle.textContent = state.stageMode === "new"
      ? `${char.name.toUpperCase()} // HOLOGRAM (${state.activeLook.toUpperCase()})`
      : "C · O · O · P · E · R // CORE";
  }
}

// ── 2. Procedural 3D Dotted Globe ("YOUR WORLD" Left Column) ─────────────────
function initWorldGlobeCanvas() {
  const canvas = document.getElementById("stonicWorldGlobeCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const points = [];
  for (let lat = -75; lat <= 75; lat += 10) {
    const rLat = (lat * Math.PI) / 180;
    const stepLon = Math.max(8, Math.round(12 / Math.max(0.25, Math.cos(rLat))));
    for (let lon = -180; lon < 180; lon += stepLon) {
      const rLon = (lon * Math.PI) / 180;
      // Pseudo-continent density mask so landmasses stand out clearly
      const continentSignal =
        Math.sin(rLat * 2.3 + 0.5) * Math.cos(rLon * 1.7 - 0.4) +
        0.5 * Math.cos(rLat * 3.5 - rLon * 2.1);
      const isLand = continentSignal > -0.15;
      points.push({ rLat, rLon, isLand });
    }
  }

  let rot = 0;
  function draw() {
    const w = (canvas.width = canvas.clientWidth || 210);
    const h = (canvas.height = canvas.clientHeight || 210);
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) * 0.41;

    // Outer ambient cyan ring
    const grad = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.18);
    grad.addColorStop(0, "rgba(0, 243, 255, 0.08)");
    grad.addColorStop(0.75, "rgba(0, 243, 255, 0.03)");
    grad.addColorStop(1, "rgba(0, 243, 255, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.18, 0, Math.PI * 2);
    ctx.fill();

    // Equatorial & meridian rings
    ctx.strokeStyle = "rgba(0, 243, 255, 0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();

    rot += 0.0045;
    for (const pt of points) {
      const lon = pt.rLon + rot;
      const x3 = Math.cos(pt.rLat) * Math.sin(lon);
      const y3 = Math.sin(pt.rLat);
      const z3 = Math.cos(pt.rLat) * Math.cos(lon);
      if (z3 < -0.15) continue;
      const sx = cx + x3 * R;
      const sy = cy - y3 * R;
      const alpha = z3 > 0 ? (pt.isLand ? 0.88 : 0.26) : 0.1;
      const size = pt.isLand && z3 > 0.2 ? 1.8 : 1.1;
      ctx.fillStyle = `rgba(0, 243, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Peshawar / Active node beacon
    const beaconLon = 1.24 + rot;
    const beaconLat = 0.59;
    const bx = cx + Math.cos(beaconLat) * Math.sin(beaconLon) * R;
    const by = cy - Math.sin(beaconLat) * R;
    const bz = Math.cos(beaconLat) * Math.cos(beaconLon);
    if (bz > 0) {
      ctx.strokeStyle = "rgba(34, 197, 94, 0.85)";
      ctx.beginPath();
      ctx.arc(bx, by, 4 + Math.sin(rot * 8) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#22c55e";
      ctx.beginPath();
      ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}

// ── 3. Procedural Volumetric Holographic Avatar Bust Canvas (Center Stage) ───
function buildHologramPoints(look = "waves") {
  const pts = [];
  // Head & facial contour ellipsoid
  for (let u = 0; u < Math.PI * 2; u += 0.18) {
    for (let v = -0.9; v <= 1.0; v += 0.14) {
      const rx = 0.34 * Math.cos(v * 1.15) * (1 - 0.15 * Math.max(0, -v));
      const ry = 0.46;
      const rz = 0.36 * Math.cos(v * 1.1);
      let x = rx * Math.sin(u);
      let y = -0.32 - ry * v;
      let z = rz * Math.cos(u);
      // Facial structure modulation (nose bridge, cheekbones, chin)
      if (z > 0.1) {
        const nose = Math.exp(-Math.pow(x * 7, 2) - Math.pow((v + 0.05) * 3.5, 2)) * 0.09;
        z += nose;
      }
      pts.push({ x, y, z, part: "face" });
    }
  }

  // Hair geometry varies by Look ("waves", "silk", "bob")
  const hairMaxV = look === "bob" ? 0.38 : look === "silk" ? 0.92 : 0.82;
  for (let u = -Math.PI * 0.82; u <= Math.PI * 0.82; u += 0.11) {
    if (Math.abs(u) < 0.52) continue; // Keep face front clear
    for (let t = 0; t <= 1; t += 0.07) {
      const spread = look === "waves"
        ? 0.42 + 0.14 * Math.sin(t * 7 + u * 2) + t * 0.18
        : look === "silk"
          ? 0.39 + t * 0.09
          : 0.41 - Math.pow(t, 2) * 0.08;
      const x = Math.sin(u) * spread;
      const y = -0.74 + t * (0.65 + hairMaxV * 0.55);
      const z = Math.cos(u) * 0.36 - t * 0.08;
      pts.push({ x, y, z, part: "hair" });
    }
  }

  // Neck & collarbone/shoulders bust
  for (let u = 0; u < Math.PI * 2; u += 0.16) {
    for (let t = 0; t <= 1; t += 0.1) {
      const rNeck = 0.16 + Math.pow(t, 1.7) * 0.52;
      const x = Math.sin(u) * rNeck;
      const y = 0.12 + t * 0.56;
      const z = Math.cos(u) * (0.15 + t * 0.14);
      pts.push({ x, y, z, part: "bust" });
    }
  }
  return pts;
}

function initHologramStageCanvas() {
  const canvas = document.getElementById("stonicHologramCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  let cachedLook = state.activeLook;
  let points = buildHologramPoints(cachedLook);
  let t = 0;

  function render() {
    if (cachedLook !== state.activeLook) {
      cachedLook = state.activeLook;
      points = buildHologramPoints(cachedLook);
    }
    const w = (canvas.width = canvas.clientWidth || 380);
    const h = (canvas.height = canvas.clientHeight || 420);
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h * 0.54;
    const scale = Math.min(w, h) * 0.62;
    t += 0.018;

    const statusText = (document.getElementById("assistantStatus")?.textContent || "Idle").toLowerCase();
    const isSpeaking = statusText.includes("speak") || statusText.includes("think") || statusText.includes("listen");
    const breath = Math.sin(t * 1.4) * 0.012;
    const yaw = Math.sin(t * 0.55) * 0.22;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    // Volumetric cyan pedestal glow at base
    const baseGrad = ctx.createRadialGradient(cx, h * 0.88, 6, cx, h * 0.88, w * 0.44);
    baseGrad.addColorStop(0, "rgba(0, 243, 255, 0.35)");
    baseGrad.addColorStop(0.5, "rgba(0, 200, 255, 0.11)");
    baseGrad.addColorStop(1, "rgba(0, 243, 255, 0)");
    ctx.fillStyle = baseGrad;
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.88, w * 0.38, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Concentric projection rings at pedestal
    for (let r = 0.18; r <= 0.36; r += 0.06) {
      ctx.strokeStyle = `rgba(0, 243, 255, ${(0.35 - r * 0.6).toFixed(2)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(cx, h * 0.88, w * r, 18 * r * 2.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Render 3D holographic point cloud & scanline filaments
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const rx = p.x * cosY + p.z * sinY;
      const rz = -p.x * sinY + p.z * cosY;
      const ry = p.y + breath;
      if (rz < -0.28) continue;

      const sx = cx + rx * scale;
      const sy = cy + ry * scale;
      const scanWave = 0.65 + 0.35 * Math.sin(sy * 0.18 - t * 4);
      const speakBoost = isSpeaking ? 0.22 * Math.sin(t * 14 + p.y * 10) : 0;
      const alpha = Math.min(0.95, Math.max(0.08, (rz + 0.35) * 0.82 * scanWave + speakBoost));
      const dotSize = p.part === "hair" ? 1.55 : p.part === "face" ? 1.45 : 1.3;

      ctx.fillStyle = p.part === "hair"
        ? `rgba(56, 235, 255, ${alpha.toFixed(2)})`
        : `rgba(0, 243, 255, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, dotSize, 0, Math.PI * 2);
      ctx.fill();
    }

    // Horizontal holographic scanlines across bust
    ctx.strokeStyle = "rgba(0, 243, 255, 0.07)";
    ctx.lineWidth = 1;
    const scanY = ((t * 48) % (h * 0.72)) + h * 0.14;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.32, scanY);
    ctx.lineTo(cx + w * 0.32, scanY);
    ctx.stroke();

    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);
}

// ── 4. Isometric 3D Wireframe Layer Stack Canvas (Visual Hub) ────────────────
function initIsoStackCanvas() {
  const canvas = document.getElementById("stonicIsoStackCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  let phase = 0;

  function drawIsoPlate(cx, cy, rx, ry, color, fillAlpha = 0.08) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();
    ctx.fillStyle = `rgba(0, 243, 255, ${fillAlpha})`;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Inner grid lines
    ctx.strokeStyle = "rgba(0, 243, 255, 0.22)";
    ctx.lineWidth = 0.7;
    for (let f = 0.25; f < 1; f += 0.25) {
      ctx.beginPath();
      ctx.moveTo(cx - rx * (1 - f), cy - ry * f);
      ctx.lineTo(cx + rx * f, cy + ry * (1 - f));
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + rx * (1 - f), cy - ry * f);
      ctx.lineTo(cx - rx * f, cy + ry * (1 - f));
      ctx.stroke();
    }
    ctx.restore();
  }

  function loop() {
    const w = (canvas.width = canvas.clientWidth || 150);
    const h = (canvas.height = canvas.clientHeight || 135);
    ctx.clearRect(0, 0, w, h);
    phase += 0.025;
    const cx = w * 0.5;
    const baseCy = h * 0.68;
    const rx = Math.min(w * 0.38, 52);
    const ry = rx * 0.5;

    // 4 floating isometric layers representing the 4 AI Company Map layers
    const offsets = [22, 6, -10, -26];
    offsets.forEach((off, idx) => {
      const floatY = Math.sin(phase + idx * 0.7) * 2.5;
      const color = idx === 3 ? "#00f3ff" : "rgba(0, 243, 255, 0.65)";
      drawIsoPlate(cx, baseCy + off + floatY, rx - idx * 2, ry - idx * 1, color, 0.06 + idx * 0.03);
    });

    // Vertical data beam through center
    ctx.strokeStyle = "rgba(0, 243, 255, 0.45)";
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cx, baseCy + 26);
    ctx.lineTo(cx, baseCy - 38);
    ctx.stroke();
    ctx.setLineDash([]);

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

// ── 5. Shared Markdown Brain Vault Editor ("VOICE | NOTES" Right Column) ─────
function renderBrainVaultEditor() {
  const editor = document.getElementById("stonicBrainEditor");
  const statusEl = document.getElementById("stonicBrainStatus");
  if (!editor || !state.overview?.brain) return;

  const doc = state.activeBrainDoc;
  const content =
    doc === "SOUL.md"
      ? state.overview.brain.soul
      : doc === "MEMORY.md"
        ? state.overview.brain.memory
        : state.overview.brain.company;

  if (document.activeElement !== editor) {
    editor.value = content || "";
  }
  if (statusEl) {
    statusEl.textContent = `brain/${doc} · Synced`;
  }

  document.querySelectorAll("[data-brain-doc]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-brain-doc") === doc);
  });
}

async function saveBrainDocument() {
  const editor = document.getElementById("stonicBrainEditor");
  const statusEl = document.getElementById("stonicBrainStatus");
  if (!editor) return;
  const doc = state.activeBrainDoc;
  if (statusEl) statusEl.textContent = `Saving brain/${doc}...`;
  try {
    const res = await fetch(`/api/brain/${encodeURIComponent(doc)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: editor.value }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to save Brain Vault file");
    if (state.overview) state.overview.brain = data;
    if (statusEl) statusEl.textContent = `brain/${doc} · Saved ✓`;
    playHudCue("engage");
    showToast(`Saved Shared Brain Vault (${doc})`);
  } catch (err) {
    if (statusEl) statusEl.textContent = `Error: ${err.message}`;
    showToast(err.message, "error");
  }
}

// ── 6. Visual Hub Live Blueprint Generator ───────────────────────────────────
async function runVisualHubBlueprint(promptTitle, type = "architecture") {
  const outBox = document.getElementById("stonicVisualHubOutput");
  const statusBadge = document.getElementById("stonicVisualHubStatus");
  if (statusBadge) statusBadge.textContent = "Drawing...";
  playHudCue("scan");

  const presets = {
    "Draw a SpaceX Starship blueprint": {
      title: "SpaceX Starship Block 3 Architecture",
      subtitle: "Super Heavy Booster · Raptor 3 Propulsion · Orbital Propellant Transfer",
      type: "layers",
      nodes: [
        { id: "payload", label: "Payload Bay & Header Tanks", subtitle: "150t Orbital Payload · CH4/LOX Headers", tag: "STAGE 2", accent: true },
        { id: "ship", label: "Starship 6x Raptor 3 Engines", subtitle: "3 Sea-Level + 3 Vacuum Gimbaled", tag: "PROPULSION" },
        { id: "hotstage", label: "Vented Hot-Staging Ring", subtitle: "Stainless 304L Thermal Shield", tag: "INTERSTAGE" },
        { id: "booster", label: "Super Heavy 33x Raptor 3", subtitle: "7,500 tf Thrust · Grid Fins & Mechazilla Pins", tag: "STAGE 1", accent: true },
      ],
      links: [
        { from: "booster", to: "hotstage", label: "MECO & Hot-Stage" },
        { from: "hotstage", to: "ship", label: "Stage Separation" },
        { from: "ship", to: "payload", label: "Orbital Insertion" },
      ],
    },
    "Show how a black hole bends light": {
      title: "Kerr Black Hole Gravitational Lensing",
      subtitle: "Event Horizon · Photon Sphere (1.5 Rs) · Relativistic Accretion Disk",
      type: "flowchart",
      nodes: [
        { id: "accretion", label: "Relativistic Accretion Disk", subtitle: "Doppler Beaming & X-Ray Plasma", tag: "INFLOW" },
        { id: "photon", label: "Photon Sphere (r = 1.5 Rs)", subtitle: "Unstable Null Geodesic Orbits", tag: "LENSING", accent: true },
        { id: "shadow", label: "Event Horizon (r = Rs)", subtitle: "Escape Velocity > c · Causal Boundary", tag: "HORIZON", accent: true },
        { id: "observer", label: "Einstein Ring at Observer", subtitle: "Warped Background Starfield Image", tag: "OPTICS" },
      ],
      links: [
        { from: "accretion", to: "photon", label: "Spacetime Curvature" },
        { from: "photon", to: "shadow", label: "Inward Capture" },
        { from: "photon", to: "observer", label: "Deflected Geodesics" },
      ],
    },
    "Map our 6-Department AI Company architecture": {
      title: "AI Company Map — 6 Departments & 1 Shared Brain",
      subtitle: "Layer 4 Conductor (Ania/Cooper) · 23 5-Part SOPs · Markdown Brain Vault",
      type: "architecture",
      nodes: [
        { id: "conductor", label: "Layer 4: The Conductor (Ania / Cooper)", subtitle: "Routes & Delegates Across All 6 Departments", tag: "CONDUCTOR", accent: true },
        { id: "brain", label: "Layer 1: Shared Brain Vault", subtitle: "SOUL.md · MEMORY.md · COMPANY.md", tag: "SINGLE TRUTH", accent: true },
        { id: "depts", label: "Layer 2: 6 Autonomous Departments", subtitle: "Agentic OS · Content · Sales · Comms · Finance · Personal", tag: "ORG CHART" },
        { id: "sops", label: "Layer 3: 23 Standardized 5-Part SOPs", subtitle: "Skill File + Archetype + Autonomy Tag (10-Run Ladder)", tag: "EXECUTION" },
      ],
      links: [
        { from: "conductor", to: "depts", label: "Delegates Job" },
        { from: "depts", to: "sops", label: "Executes 5-Part SOP" },
        { from: "sops", to: "brain", label: "Reads & Writes Vault" },
      ],
    },
    "Diagram the 3-Tier Cognitive Memory router": {
      title: "3-Tier Cognitive Memory Router Architecture",
      subtitle: "AgentMemory Knowledge Graph (:3111) · OpenViking (:1933) · SQLite Embeddings",
      type: "architecture",
      nodes: [
        { id: "router", label: "Unified Memory Router", subtitle: "Reciprocal Rank Fusion (RRF) & Dedup", tag: "ROUTER", accent: true },
        { id: "tier1", label: "Tier 1: AgentMemory (:3111)", subtitle: "Neo4j/SQLite Concept Graph & Entities", tag: "TIER 1" },
        { id: "tier2", label: "Tier 2: OpenViking (:1933)", subtitle: "viking:// Progressive L0 / L1 / L2 Context", tag: "TIER 2" },
        { id: "tier3", label: "Tier 3: Local SQLite + Brain Vault", subtitle: "Cosine Embeddings + Markdown Vault Files", tag: "TIER 3", accent: true },
      ],
      links: [
        { from: "router", to: "tier1", label: "Concept Graph" },
        { from: "router", to: "tier2", label: "Repo Context" },
        { from: "router", to: "tier3", label: "Always-On Store" },
      ],
    },
  };

  const payload = presets[promptTitle] || {
    title: promptTitle,
    subtitle: "Generated Live by Stonic Visual Hub Blueprint Engine",
    type,
    projectOnStage: true,
  };

  try {
    const res = await fetch("/api/diagrams/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, theme: "cooper-stark", projectOnStage: true }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Diagram generation failed");
    if (statusBadge) statusBadge.textContent = "Rendered ✓";
    if (outBox) {
      outBox.classList.remove("hidden");
      outBox.innerHTML = `
        <div class="stonic-blueprint-card">
          <div class="stonic-blueprint-head">
            <span>◈ ${data.title}</span>
            <div style="display:flex;gap:8px;">
              <a href="${data.publicUrl}" target="_blank" class="stonic-mini-btn">Open Interactive ↗</a>
              <button type="button" class="stonic-mini-btn" id="stonicCloseBlueprintBtn">×</button>
            </div>
          </div>
          <div class="stonic-blueprint-frame">
            <img src="${data.svgUrl}" alt="${data.title}" style="width:100%;max-height:220px;object-fit:contain;display:block;" />
          </div>
        </div>
      `;
      document.getElementById("stonicCloseBlueprintBtn")?.addEventListener("click", () => {
        outBox.classList.add("hidden");
      });
    }
    playHudCue("engage");
  } catch (err) {
    if (statusBadge) statusBadge.textContent = "Ready";
    showToast(err.message, "error");
  }
}

// ── 7. AGENT HUB Modal (6-Department AI Company Map + 23 SOPs + Sales CRM) ───
function renderAgentHubModal() {
  const data = state.overview;
  if (!data) return;

  const deptTabs = document.getElementById("stonicDeptTabs");
  const sopList = document.getElementById("stonicDeptSopList");
  const runsList = document.getElementById("stonicSopRunsList");
  const crmSection = document.getElementById("stonicSalesCrmSection");
  const statsSummary = document.getElementById("stonicCompanyStatsSummary");

  if (statsSummary && data.stats) {
    statsSummary.innerHTML = `
      <span class="stonic-stat-chip"><b>6</b> Departments</span>
      <span class="stonic-stat-chip"><b>${data.stats.totalSops}</b> Written SOPs</span>
      <span class="stonic-stat-chip emerald"><b>${data.stats.autonomousCount}</b> Autonomous</span>
      <span class="stonic-stat-chip cyan"><b>${data.stats.humanAssistedCount}</b> Human-Assisted</span>
      <span class="stonic-stat-chip amber"><b>${data.stats.humanLedCount}</b> Human-Led</span>
    `;
  }

  if (deptTabs) {
    deptTabs.innerHTML = (data.departments || [])
      .map((d) => {
        const count = (data.sops || []).filter((s) => s.department === d.id).length;
        const active = d.id === state.activeDept ? "active" : "";
        return `
          <button type="button" class="stonic-dept-tab ${active}" data-dept-id="${d.id}" style="--dept-color:${d.color}">
            <span class="dept-icon">${d.icon}</span>
            <span class="dept-name">${d.name}</span>
            <span class="dept-count">${count}</span>
          </button>
        `;
      })
      .join("");

    deptTabs.querySelectorAll("[data-dept-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeDept = btn.getAttribute("data-dept-id");
        playHudCue("select");
        renderAgentHubModal();
      });
    });
  }

  if (sopList) {
    const filtered = (data.sops || []).filter((s) => s.department === state.activeDept);
    sopList.innerHTML = filtered
      .map((sop) => {
        const autoBadgeClass =
          sop.autonomy_tag === "autonomous"
            ? "emerald"
            : sop.autonomy_tag === "human_assisted"
              ? "cyan"
              : "amber";
        const autoLabel =
          sop.autonomy_tag === "autonomous"
            ? "Fully Autonomous"
            : sop.autonomy_tag === "human_assisted"
              ? `Human-Assisted (${sop.trust_streak || 0}/10 Trust Ladder)`
              : "Human-Led";
        return `
          <div class="stonic-sop-card" data-sop-slug="${sop.slug}">
            <div class="stonic-sop-top">
              <div>
                <div class="stonic-sop-title-row">
                  <span class="stonic-archetype-tag">${sop.archetype.toUpperCase()}</span>
                  <h4>${sop.title}</h4>
                </div>
                <p class="stonic-sop-purpose">${sop.purpose}</p>
              </div>
              <div class="stonic-sop-actions">
                <select class="stonic-autonomy-select ${autoBadgeClass}" data-autonomy-slug="${sop.slug}" title="Change Autonomy Tag">
                  <option value="human_led" ${sop.autonomy_tag === "human_led" ? "selected" : ""}>Human-Led</option>
                  <option value="human_assisted" ${sop.autonomy_tag === "human_assisted" ? "selected" : ""}>Human-Assisted</option>
                  <option value="autonomous" ${sop.autonomy_tag === "autonomous" ? "selected" : ""}>Fully Autonomous</option>
                </select>
                <button type="button" class="stonic-run-sop-btn" data-run-sop="${sop.slug}">▶ Run SOP</button>
                <button type="button" class="stonic-mini-btn" data-inspect-sop="${sop.slug}" title="Inspect 5-Part Skill File">Skill.md</button>
              </div>
            </div>
            <div class="stonic-sop-meta">
              <span>Trigger: <code>${sop.trigger_spec}</code></span>
              <span>Status: <b>${autoLabel}</b></span>
              <span>Runs: <b>${sop.total_runs || 0}</b></span>
              <span>File: <code>${sop.skill_file_path}</code></span>
            </div>
          </div>
        `;
      })
      .join("");

    sopList.querySelectorAll("[data-run-sop]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const slug = btn.getAttribute("data-run-sop");
        const inputEl = document.getElementById("stonicConductorInput");
        const customInput = inputEl?.value?.trim() || "";
        btn.disabled = true;
        btn.textContent = "Running...";
        playHudCue("scan");
        try {
          const res = await fetch(`/api/company/sops/${encodeURIComponent(slug)}/run`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ input: customInput }),
          });
          const out = await res.json();
          if (!res.ok) throw new Error(out.error || "SOP execution failed");
          showToast(
            out.status === "awaiting_approval"
              ? `SOP staged for review (${out.sop.title}) — click Approve below`
              : `SOP completed & logged to Shared Brain Vault (${out.sop.title})`
          );
          await fetchCompanyOverview();
        } catch (err) {
          showToast(err.message, "error");
        } finally {
          btn.disabled = false;
          btn.textContent = "▶ Run SOP";
        }
      });
    });

    sopList.querySelectorAll("[data-autonomy-slug]").forEach((sel) => {
      sel.addEventListener("change", async () => {
        const slug = sel.getAttribute("data-autonomy-slug");
        try {
          await fetch(`/api/company/sops/${encodeURIComponent(slug)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ autonomy_tag: sel.value }),
          });
          showToast(`Updated ${slug} autonomy to ${sel.value}`);
          await fetchCompanyOverview();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    sopList.querySelectorAll("[data-inspect-sop]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedSopSlug = btn.getAttribute("data-inspect-sop");
        closeStonicModal("stonicAgentHubModal");
        openStonicModal("stonicSkillsModal");
        renderSkillsModal();
      });
    });
  }

  // Show Sales Pipeline CRM table when in Sales department (or always accessible)
  if (crmSection) {
    crmSection.classList.toggle("hidden", state.activeDept !== "sales");
    const leadsBody = document.getElementById("stonicSalesLeadsBody");
    if (leadsBody) {
      leadsBody.innerHTML = (data.leads || [])
        .map(
          (l) => `
          <tr>
            <td><b>${l.name}</b><div class="hint">${l.company || ""}</div></td>
            <td><span class="stonic-stage-pill">${l.stage}</span></td>
            <td>$${Number(l.deal_value || 0).toLocaleString()}</td>
            <td>${l.next_action || "—"}</td>
            <td><code>${l.due_date || "—"}</code></td>
            <td>
              <button type="button" class="stonic-mini-btn" data-prep-lead="${l.name} (${l.company})">Prep Call</button>
            </td>
          </tr>
        `
        )
        .join("");

      leadsBody.querySelectorAll("[data-prep-lead]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const leadName = btn.getAttribute("data-prep-lead");
          btn.textContent = "Prepping...";
          await fetch("/api/company/sops/sales-prospect-prep/run", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ input: `Prepare pre-call dossier for ${leadName}` }),
          });
          showToast(`Pre-call brief staged for ${leadName}`);
          await fetchCompanyOverview();
        });
      });
    }
  }

  // Recent SOP Runs & Human-Assisted Approval Queue
  if (runsList) {
    const runs = (data.recentRuns || []).slice(0, 8);
    if (!runs.length) {
      runsList.innerHTML = `<div class="hint">No SOP runs recorded yet. Click "▶ Run SOP" on any workflow above.</div>`;
    } else {
      runsList.innerHTML = runs
        .map((r) => {
          const isStaged = r.status === "awaiting_approval";
          return `
            <div class="stonic-run-item ${isStaged ? "is-staged" : ""}">
              <div class="stonic-run-head">
                <span><b>${r.sop_slug}</b> · <span class="stonic-archetype-tag">${r.department}</span></span>
                <div style="display:flex;align-items:center;gap:8px;">
                  <span class="stonic-run-status ${r.status}">${r.status.toUpperCase()}</span>
                  ${
                    isStaged
                      ? `<button type="button" class="stonic-approve-run-btn" data-approve-run="${r.id}">✓ Approve &amp; Commit to Brain (+1 Trust)</button>`
                      : ""
                  }
                </div>
              </div>
              <pre class="stonic-run-output">${(r.output_summary || "").slice(0, 420)}</pre>
            </div>
          `;
        })
        .join("");

      runsList.querySelectorAll("[data-approve-run]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const runId = btn.getAttribute("data-approve-run");
          btn.disabled = true;
          btn.textContent = "Approving...";
          try {
            const res = await fetch(`/api/company/runs/${encodeURIComponent(runId)}/approve`, {
              method: "POST",
            });
            const out = await res.json();
            if (!res.ok) throw new Error(out.error || "Approval failed");
            playHudCue("engage");
            showToast(
              out.promotedToAutonomous
                ? `🎉 10/10 Clean Runs! ${out.sop.title} promoted to Fully Autonomous!`
                : `Approved & written to Brain Vault (Trust streak: ${out.trustStreak}/10)`
            );
            await fetchCompanyOverview();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });
    }
  }
}

// ── 8. SKILLS Modal (5-Part SOP Skill File Inspector & Editor) ───────────────
function renderSkillsModal() {
  const data = state.overview;
  if (!data?.sops?.length) return;
  const picker = document.getElementById("stonicSkillPicker");
  const sop = data.sops.find((s) => s.slug === state.selectedSopSlug) || data.sops[0];
  state.selectedSopSlug = sop.slug;

  if (picker) {
    picker.innerHTML = data.sops
      .map(
        (s) =>
          `<option value="${s.slug}" ${s.slug === sop.slug ? "selected" : ""}>[${s.department.toUpperCase()}] ${s.title} (${s.archetype})</option>`
      )
      .join("");
  }

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val || "";
  };
  setVal("skillPartPurpose", sop.purpose);
  setVal("skillPartInputs", JSON.stringify(sop.inputs || [], null, 2));
  setVal("skillPartSteps", (sop.steps || []).join("\n"));
  setVal("skillPartOutput", sop.output_format);
  setVal("skillPartQuality", sop.quality_check);
  const pathEl = document.getElementById("skillFilePathLabel");
  if (pathEl) pathEl.textContent = `brain/${sop.skill_file_path}`;
}

// ── 9. CHARACTERS Modal ("Choose who your AI becomes" + Custom Builder) ──────
function renderCharactersModal() {
  const data = state.overview;
  if (!data?.characters) return;

  const grid = document.getElementById("stonicCharactersGrid");
  const allChars = data.characters;
  const femaleCount = allChars.filter((c) => c.gender === "female").length;
  const maleCount = allChars.filter((c) => c.gender === "male").length;

  const fBtn = document.getElementById("charTabFemale");
  const mBtn = document.getElementById("charTabMale");
  if (fBtn) {
    fBtn.textContent = `Female ${femaleCount}`;
    fBtn.classList.toggle("active", state.activeCharacterGender === "female");
  }
  if (mBtn) {
    mBtn.textContent = `Male ${maleCount}`;
    mBtn.classList.toggle("active", state.activeCharacterGender === "male");
  }

  const filtered = allChars.filter((c) => c.gender === state.activeCharacterGender);
  const selected =
    allChars.find((c) => c.id === state.selectedCharacterId) ||
    data.activeCharacter ||
    filtered[0];

  if (grid) {
    grid.innerHTML =
      filtered
        .map((c) => {
          const isSel = c.id === selected?.id ? "active" : "";
          const isEquipped = Number(c.is_active) === 1 ? `<span class="char-equipped-dot">ACTIVE</span>` : "";
          return `
            <div class="stonic-char-card ${isSel}" data-char-id="${c.id}" style="--char-accent:${c.accent_color || "#00f3ff"}">
              <div class="stonic-char-silhouette">
                <div class="holo-bust-icon" data-look="${c.look_preset}"></div>
                ${isEquipped}
              </div>
              <div class="stonic-char-info">
                <div class="stonic-char-name">${c.name}</div>
                <div class="stonic-char-role">${c.role} · ${c.tagline}</div>
              </div>
            </div>
          `;
        })
        .join("") +
      `
        <div class="stonic-char-card create-card" id="stonicOpenCreateCharBtn">
          <div class="stonic-char-silhouette create-plus">+</div>
          <div class="stonic-char-info">
            <div class="stonic-char-name">Create character</div>
            <div class="stonic-char-role">Custom voice, look &amp; SOUL.md</div>
          </div>
        </div>
      `;

    grid.querySelectorAll("[data-char-id]").forEach((card) => {
      card.addEventListener("click", () => {
        state.selectedCharacterId = card.getAttribute("data-char-id");
        playHudCue("select");
        renderCharactersModal();
      });
    });

    document.getElementById("stonicOpenCreateCharBtn")?.addEventListener("click", () => {
      document.getElementById("stonicCreateCharForm")?.classList.toggle("hidden");
    });
  }

  // Right preview pane inside Characters Modal
  if (selected) {
    const pTitle = document.getElementById("charPreviewTitle");
    const pSub = document.getElementById("charPreviewTagline");
    const pDesc = document.getElementById("charPreviewDesc");
    const pVoice = document.getElementById("charPreviewVoice");
    const pLook = document.getElementById("charPreviewLook");
    if (pTitle) pTitle.textContent = `${selected.role} (${selected.name})`;
    if (pSub) pSub.textContent = selected.tagline;
    if (pDesc) pDesc.textContent = selected.description;
    if (pVoice) pVoice.textContent = `${(selected.voice_name || "AOEDE").toUpperCase()} VOICE`;
    if (pLook) pLook.textContent = `LOOK: ${(selected.look_preset || "waves").toUpperCase()}`;
  }
}

// ── 10. "Choose her look" 3D Pedestal Carousel Modal (ania-ui-4.jpg) ─────────
function renderLookCarouselModal() {
  const track = document.getElementById("stonicLookPedestalTrack");
  if (!track || !state.overview?.hologramLooks) return;
  const looks = state.overview.hologramLooks;

  track.innerHTML = looks
    .map((l) => {
      const isActive = l.id === state.activeLook ? "is-selected" : "";
      return `
        <div class="stonic-pedestal-item ${isActive}" data-look-id="${l.id}">
          <div class="pedestal-holo-figure" data-look-style="${l.id}">
            <div class="pedestal-holo-head"></div>
            <div class="pedestal-holo-hair ${l.id}"></div>
            <div class="pedestal-holo-shoulders"></div>
            <div class="pedestal-scan-beam"></div>
          </div>
          <div class="pedestal-ring-base">
            <div class="pedestal-ring-inner"></div>
          </div>
          <div class="pedestal-label-box">
            <span class="pedestal-code">${l.code}</span>
            <span class="pedestal-name">${l.name}</span>
            <span class="pedestal-sub">${l.subtitle}</span>
          </div>
        </div>
      `;
    })
    .join("");

  track.querySelectorAll("[data-look-id]").forEach((item) => {
    item.addEventListener("click", async () => {
      const lookId = item.getAttribute("data-look-id");
      state.activeLook = lookId;
      if (lookId === "classic") {
        setStageMode("classic");
      } else {
        setStageMode("new");
      }
      playHudCue("engage");
      renderLookCarouselModal();
      await fetch("/api/characters/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ look: lookId }),
      });
      renderHeaderCharacterBadge();
      showToast(`Holographic Look switched to ${lookId.toUpperCase()}`);
    });
  });
}

// ── 11. Stage Mode Switcher ("new | classic") ────────────────────────────────
function setStageMode(mode) {
  state.stageMode = mode === "classic" ? "classic" : "new";
  const holoWrap = document.getElementById("stonicHoloStageWrap");
  const classicWrap = document.getElementById("globeClick");
  const btnNew = document.getElementById("stonicModeNewBtn");
  const btnClassic = document.getElementById("stonicModeClassicBtn");

  if (holoWrap && classicWrap) {
    holoWrap.classList.toggle("hidden", state.stageMode !== "new");
    classicWrap.classList.toggle("hidden", state.stageMode !== "classic");
  }
  if (btnNew) btnNew.classList.toggle("active", state.stageMode === "new");
  if (btnClassic) btnClassic.classList.toggle("active", state.stageMode === "classic");
  renderHeaderCharacterBadge();
}

// ── 12. SEC-01 IDENTITY CHECKPOINT Biometric Gate (478-Point Cyan Mesh + Numpad)
function initSec01BiometricGate() {
  const meshCanvas = document.getElementById("sec01FaceMeshCanvas");
  const waveCanvas = document.getElementById("sec01WaveformCanvas");
  if (!meshCanvas) return;

  const mCtx = meshCanvas.getContext("2d");
  const wCtx = waveCanvas ? waveCanvas.getContext("2d") : null;

  // Build canonical triangulated facial landmark topology (forehead, eyes, nose bridge, cheeks, jaw, lips)
  const landmarks = [];
  const rings = [
    { rx: 0.34, ry: 0.44, count: 24 }, // Outer face contour
    { rx: 0.27, ry: 0.35, count: 20 }, // Cheek & temple ring
    { rx: 0.19, ry: 0.25, count: 16 }, // Mid-face ring
    { rx: 0.10, ry: 0.14, count: 12 }, // Central nose/mouth ring
  ];
  rings.forEach((r, rIdx) => {
    for (let i = 0; i < r.count; i++) {
      const a = (i / r.count) * Math.PI * 2;
      landmarks.push({
        x: Math.cos(a) * r.rx,
        y: Math.sin(a) * r.ry,
        ring: rIdx,
        isEye: rIdx === 2 && (Math.abs(a - 3.8) < 0.5 || Math.abs(a - 5.6) < 0.5),
      });
    }
  });
  // Add nose bridge & eye centers
  landmarks.push({ x: 0, y: -0.08, ring: 4 }, { x: 0, y: 0.03, ring: 4 }, { x: -0.13, y: -0.1, ring: 4, isEye: true }, { x: 0.13, y: -0.1, ring: 4, isEye: true });

  // Precompute Delaunay-like nearby edges for dense cyan triangulation
  const edges = [];
  for (let i = 0; i < landmarks.length; i++) {
    for (let j = i + 1; j < landmarks.length; j++) {
      const dx = landmarks[i].x - landmarks[j].x;
      const dy = landmarks[i].y - landmarks[j].y;
      const d = Math.hypot(dx, dy);
      if (d < 0.165) edges.push([i, j]);
    }
  }

  let tick = 0;
  function animateSec01() {
    const lockScreen = document.getElementById("biometricLockScreen");
    if (lockScreen && !lockScreen.classList.contains("hidden")) {
      tick += 0.035;
      const w = (meshCanvas.width = meshCanvas.clientWidth || 320);
      const h = (meshCanvas.height = meshCanvas.clientHeight || 320);
      mCtx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const R = Math.min(w, h) * 0.45;

      // Degree-marked radar reticle ticks (0°, 90°, 180°, 270°)
      mCtx.strokeStyle = "rgba(0, 243, 255, 0.35)";
      mCtx.lineWidth = 1;
      for (let deg = 0; deg < 360; deg += 10) {
        const rad = (deg * Math.PI) / 180;
        const inner = deg % 90 === 0 ? R - 12 : deg % 30 === 0 ? R - 8 : R - 4;
        mCtx.beginPath();
        mCtx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner);
        mCtx.lineTo(cx + Math.cos(rad) * R, cy + Math.sin(rad) * R);
        mCtx.stroke();
      }

      if (state.sec01Mode === "face") {
        // Subtle head micro-pose and periodic natural blink
        const yawShift = Math.sin(tick * 0.7) * 0.025;
        const pitchShift = Math.cos(tick * 0.5) * 0.018;
        const blinkPulse = Math.sin(tick * 1.9) > 0.92 ? 0.12 : 0.31;

        state.sec01Ear = blinkPulse;
        state.sec01Yaw = Math.round(yawShift * 120);
        state.sec01Pitch = Math.round(pitchShift * 100);

        const projected = landmarks.map((pt) => ({
          sx: cx + (pt.x + yawShift) * R * 1.45,
          sy: cy + (pt.y + pitchShift + (pt.isEye && blinkPulse < 0.2 ? 0.025 : 0)) * R * 1.45,
          isEye: pt.isEye,
        }));

        // Draw cyan triangulated mesh edges
        mCtx.strokeStyle = "rgba(0, 243, 255, 0.32)";
        mCtx.lineWidth = 0.85;
        mCtx.beginPath();
        for (const [a, b] of edges) {
          mCtx.moveTo(projected[a].sx, projected[a].sy);
          mCtx.lineTo(projected[b].sx, projected[b].sy);
        }
        mCtx.stroke();

        // Draw 478-style landmark vertices
        for (const p of projected) {
          mCtx.fillStyle = p.isEye ? "#22c55e" : "#00f3ff";
          mCtx.beginPath();
          mCtx.arc(p.sx, p.sy, p.isEye ? 2.1 : 1.35, 0, Math.PI * 2);
          mCtx.fill();
        }
      }

      // Draw F-03 FACE PRINT 128-D cosine waveform
      if (wCtx && waveCanvas) {
        const ww = (waveCanvas.width = waveCanvas.clientWidth || 180);
        const wh = (waveCanvas.height = waveCanvas.clientHeight || 44);
        wCtx.clearRect(0, 0, ww, wh);
        wCtx.strokeStyle = "#00f3ff";
        wCtx.lineWidth = 1.4;
        wCtx.beginPath();
        for (let x = 0; x < ww; x += 3) {
          const y =
            wh / 2 +
            Math.sin(x * 0.12 + tick * 2.2) * (wh * 0.26) +
            Math.cos(x * 0.27 - tick * 1.4) * (wh * 0.14);
          if (x === 0) wCtx.moveTo(x, y);
          else wCtx.lineTo(x, y);
        }
        wCtx.stroke();
      }

      // Update live telemetry labels
      const setTxt = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.textContent = v;
      };
      setTxt("sec01EarVal", state.sec01Ear.toFixed(2));
      setTxt("sec01EarBarVal", state.sec01Ear.toFixed(2));
      setTxt("sec01YawVal", `${state.sec01Yaw >= 0 ? "+" : ""}${state.sec01Yaw}°`);
      setTxt("sec01PitchVal", `${state.sec01Pitch >= 0 ? "+" : ""}${state.sec01Pitch}°`);
      setTxt("sec01RollVal", `${state.sec01Roll >= 0 ? "+" : ""}${state.sec01Roll}°`);
    }
    requestAnimationFrame(animateSec01);
  }
  requestAnimationFrame(animateSec01);

  // Wire SEC-01 Passcode / Face mode toggles & 6-digit numpad
  const toggleMode = (mode) => {
    state.sec01Mode = mode;
    const numpadOverlay = document.getElementById("sec01NumpadOverlay");
    const usePassBtn = document.getElementById("lockPinBypassBtn");
    const useFaceBtn = document.getElementById("sec01UseFaceBtn");
    const heading = document.getElementById("sec01MainHeading");
    if (numpadOverlay) numpadOverlay.classList.toggle("hidden", mode !== "passcode");
    if (usePassBtn) usePassBtn.classList.toggle("hidden", mode === "passcode");
    if (useFaceBtn) useFaceBtn.classList.toggle("hidden", mode !== "passcode");
    if (heading) heading.textContent = mode === "passcode" ? "PASSCODE OVERRIDE" : "BLINK TO CONFIRM";
    playHudCue("select");
  };

  document.getElementById("lockPinBypassBtn")?.addEventListener("click", () => toggleMode("passcode"));
  document.getElementById("sec01UseFaceBtn")?.addEventListener("click", () => toggleMode("face"));

  // Simulated Blink / Liveness Confirmation button for testing without webcam hardware
  document.getElementById("sec01SimulateBlinkBtn")?.addEventListener("click", async () => {
    state.sec01Blinks = 1;
    const bEl = document.getElementById("sec01BlinksVal");
    if (bEl) bEl.textContent = "1/1";
    playHudCue("engage");
    try {
      const res = await fetch("/api/auth/face-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Ihsan Ullah" }),
      });
      if (res.ok) {
        document.getElementById("biometricLockScreen")?.classList.add("hidden");
        showToast("SEC-01 Liveness Confirmed · Identity Verified");
      }
    } catch (_) {}
  });

  // 6-Digit Numpad handler
  const updatePinDots = () => {
    const dots = document.querySelectorAll("#sec01PinDots span");
    dots.forEach((d, idx) => {
      d.classList.toggle("filled", idx < state.sec01PinBuffer.length);
    });
    const hiddenInput = document.getElementById("lockPinInput");
    if (hiddenInput) hiddenInput.value = state.sec01PinBuffer;
  };

  document.querySelectorAll("[data-sec01-digit]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const key = btn.getAttribute("data-sec01-digit");
      playHudCue("select");
      if (key === "CLR") {
        state.sec01PinBuffer = "";
      } else if (key === "DEL") {
        state.sec01PinBuffer = state.sec01PinBuffer.slice(0, -1);
      } else if (state.sec01PinBuffer.length < 6) {
        state.sec01PinBuffer += key;
      }
      updatePinDots();

      if (state.sec01PinBuffer.length >= 4) {
        // Check against /api/auth/pin-login
        try {
          const res = await fetch("/api/auth/pin-login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pin: state.sec01PinBuffer }),
          });
          if (res.ok) {
            state.sec01PinBuffer = "";
            updatePinDots();
            document.getElementById("biometricLockScreen")?.classList.add("hidden");
            playHudCue("engage");
            showToast("SEC-01 Passcode Override Accepted");
          }
        } catch (_) {}
      }
    });
  });
}

// ── 13. Modal Open/Close & Interactive Wiring ────────────────────────────────
function openStonicModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove("hidden");
  playHudCue("select");
}

function closeStonicModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add("hidden");
}

function wireCockpitEvents() {
  // 5 Glowing Neural Circuit Nodes
  document.getElementById("stonicNodeMemory")?.addEventListener("click", () => {
    // Switch right column to NOTES (Brain Vault) and focus editor
    document.querySelector('[data-stonic-rtab="notes"]')?.click();
    playHudCue("select");
  });
  document.getElementById("stonicNodeSkills")?.addEventListener("click", () => {
    renderSkillsModal();
    openStonicModal("stonicSkillsModal");
  });
  document.getElementById("stonicNodeCharacter")?.addEventListener("click", () => {
    renderCharactersModal();
    openStonicModal("stonicCharactersModal");
  });
  document.getElementById("stonicNodeSetting")?.addEventListener("click", () => {
    document.getElementById("homeSettings")?.click();
  });
  document.getElementById("stonicNodeAgentHub")?.addEventListener("click", () => {
    renderAgentHubModal();
    openStonicModal("stonicAgentHubModal");
  });

  // Top bar quick buttons
  document.getElementById("stonicTopExploreBtn")?.addEventListener("click", () => {
    renderAgentHubModal();
    openStonicModal("stonicAgentHubModal");
  });
  document.getElementById("stonicTopSelfCoreBtn")?.addEventListener("click", () => {
    renderCooperSelfCoreModal();
    openStonicModal("cooperSelfCoreModal");
  });
  document.getElementById("cooperRefreshSelfCoreBtn")?.addEventListener("click", () => {
    renderCooperSelfCoreModal();
  });
  document.getElementById("cooperSelfUpgradeSubmitBtn")?.addEventListener("click", async () => {
    const filePath = document.getElementById("selfUpgradeFilePath")?.value?.trim();
    const description = document.getElementById("selfUpgradeDesc")?.value?.trim();
    const targetText = document.getElementById("selfUpgradeTargetText")?.value || "";
    const replacementText = document.getElementById("selfUpgradeReplacementText")?.value || "";
    const resEl = document.getElementById("cooperSelfUpgradeResult");
    if (!filePath || !targetText) {
      return showToast("Target file path and target code snippet are required", "error");
    }
    try {
      const res = await fetch("/api/self/upgrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filePath, description, targetText, replacementText }),
      });
      const out = await res.json();
      if (!res.ok || !out.ok) throw new Error(out.error || "Self-upgrade failed");
      if (resEl) resEl.textContent = `✓ ${out.message} (Backup: ${out.backupFile})`;
      showToast(out.message);
      await renderCooperSelfCoreModal();
      await fetchCompanyOverview();
    } catch (err) {
      if (resEl) resEl.textContent = `✕ ${err.message}`;
      showToast(err.message, "error");
    }
  });
  document.getElementById("stonicTopLookBtn")?.addEventListener("click", () => {
    renderLookCarouselModal();
    openStonicModal("stonicLookModal");
  });
  document.getElementById("stonicAwarenessToggle")?.addEventListener("click", (e) => {
    state.awarenessEnabled = !state.awarenessEnabled;
    e.currentTarget.classList.toggle("active", state.awarenessEnabled);
    showToast(`Proactive Awareness ${state.awarenessEnabled ? "ENABLED" : "PAUSED"}`);
  });

  // Center Stage "new | classic" switcher & "Start AI" button
  document.getElementById("stonicModeNewBtn")?.addEventListener("click", () => setStageMode("new"));
  document.getElementById("stonicModeClassicBtn")?.addEventListener("click", () => setStageMode("classic"));
  document.getElementById("stonicStartAiBtn")?.addEventListener("click", () => {
    playHudCue("engage");
    document.getElementById("globeClick")?.click();
  });
  document.getElementById("stonicHologramCanvas")?.addEventListener("click", () => {
    document.getElementById("globeClick")?.click();
  });

  // Visual Hub | Gesture tabs & numbered prompt items
  document.querySelectorAll("[data-vhub-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-vhub-tab");
      document.querySelectorAll("[data-vhub-tab]").forEach((b) => b.classList.toggle("active", b === btn));
      document.getElementById("stonicVhubDrawPane")?.classList.toggle("hidden", tab !== "visual");
      document.getElementById("stonicVhubGesturePane")?.classList.toggle("hidden", tab !== "gesture");
    });
  });

  document.querySelectorAll("[data-vhub-prompt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const prompt = btn.getAttribute("data-vhub-prompt");
      runVisualHubBlueprint(prompt);
    });
  });

  // Right Column "VOICE | NOTES" tabs & Brain Vault controls
  document.querySelectorAll("[data-stonic-rtab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-stonic-rtab");
      document.querySelectorAll("[data-stonic-rtab]").forEach((b) => b.classList.toggle("active", b === btn));
      document.getElementById("stonicRightVoicePane")?.classList.toggle("hidden", tab !== "voice");
      document.getElementById("stonicRightNotesPane")?.classList.toggle("hidden", tab !== "notes");
    });
  });

  document.querySelectorAll("[data-brain-doc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeBrainDoc = btn.getAttribute("data-brain-doc");
      renderBrainVaultEditor();
    });
  });

  document.getElementById("stonicSaveBrainBtn")?.addEventListener("click", saveBrainDocument);

  // Layer 4 Conductor Delegation bar inside Agent Hub & Notes
  const handleDelegate = async (inputId) => {
    const input = document.getElementById(inputId);
    const task = input?.value?.trim();
    if (!task) return;
    playHudCue("scan");
    showToast("Layer 4 Conductor routing task to department SOP...");
    try {
      const res = await fetch("/api/company/delegate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || "Delegation failed");
      if (input) input.value = "";
      showToast(`Delegated to [${out.routedDepartment.toUpperCase()}] → ${out.sop.title}`);
      await fetchCompanyOverview();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  document.getElementById("stonicConductorDelegateBtn")?.addEventListener("click", () =>
    handleDelegate("stonicConductorInput")
  );
  document.getElementById("stonicBrainDelegateBtn")?.addEventListener("click", () =>
    handleDelegate("stonicBrainDelegateInput")
  );

  // Add Lead form in Sales CRM
  document.getElementById("stonicAddLeadBtn")?.addEventListener("click", async () => {
    const name = document.getElementById("crmLeadName")?.value?.trim();
    const company = document.getElementById("crmLeadCompany")?.value?.trim();
    const deal_value = Number(document.getElementById("crmLeadValue")?.value || 0);
    const next_action = document.getElementById("crmLeadAction")?.value?.trim() || "Follow up";
    if (!name) return showToast("Enter prospect name", "error");
    const res = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, company, stage: "discovery", deal_value, next_action }),
    });
    if (res.ok) {
      document.getElementById("crmLeadName").value = "";
      document.getElementById("crmLeadCompany").value = "";
      document.getElementById("crmLeadValue").value = "";
      showToast(`Logged prospect ${name} into Sales CRM`);
      await fetchCompanyOverview();
    }
  });

  // Skills Modal picker & Save 5-Part Skill File
  document.getElementById("stonicSkillPicker")?.addEventListener("change", (e) => {
    state.selectedSopSlug = e.target.value;
    renderSkillsModal();
  });

  document.getElementById("stonicSaveSkillBtn")?.addEventListener("click", async () => {
    const slug = state.selectedSopSlug;
    let parsedInputs = [];
    try {
      parsedInputs = JSON.parse(document.getElementById("skillPartInputs")?.value || "[]");
    } catch {
      parsedInputs = [document.getElementById("skillPartInputs")?.value || "context"];
    }
    const steps = (document.getElementById("skillPartSteps")?.value || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      purpose: document.getElementById("skillPartPurpose")?.value || "",
      inputs: parsedInputs,
      steps,
      output_format: document.getElementById("skillPartOutput")?.value || "",
      quality_check: document.getElementById("skillPartQuality")?.value || "",
    };

    const res = await fetch(`/api/company/sops/${encodeURIComponent(slug)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      playHudCue("engage");
      showToast(`Synced 5-Part Skill File for ${slug}`);
      await fetchCompanyOverview();
    }
  });

  // Characters Modal tabs, Equip Character, Open Look Carousel, Create Custom Character
  document.getElementById("charTabFemale")?.addEventListener("click", () => {
    state.activeCharacterGender = "female";
    renderCharactersModal();
  });
  document.getElementById("charTabMale")?.addEventListener("click", () => {
    state.activeCharacterGender = "male";
    renderCharactersModal();
  });

  document.getElementById("stonicEquipCharBtn")?.addEventListener("click", async () => {
    const res = await fetch("/api/characters/switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ characterId: state.selectedCharacterId }),
    });
    const out = await res.json();
    if (res.ok) {
      state.activeLook = out.activeLook || state.activeLook;
      playHudCue("engage");
      showToast(`Active AI Persona switched to ${out.activeCharacter?.name || state.selectedCharacterId} (SOUL.md updated)`);
      await fetchCompanyOverview();
    }
  });

  document.getElementById("stonicOpenLookFromCharBtn")?.addEventListener("click", () => {
    closeStonicModal("stonicCharactersModal");
    renderLookCarouselModal();
    openStonicModal("stonicLookModal");
  });

  document.getElementById("stonicCreateCharSubmitBtn")?.addEventListener("click", async () => {
    const name = document.getElementById("newCharName")?.value?.trim();
    const role = document.getElementById("newCharRole")?.value?.trim();
    const gender = document.getElementById("newCharGender")?.value || "female";
    const look_preset = document.getElementById("newCharLook")?.value || "waves";
    const voice_name = document.getElementById("newCharVoice")?.value || "Aoede";
    const description = document.getElementById("newCharSoul")?.value?.trim();
    if (!name) return showToast("Character name is required", "error");

    const res = await fetch("/api/characters/custom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, role, gender, look_preset, voice_name, description }),
    });
    if (res.ok) {
      const created = await res.json();
      state.selectedCharacterId = created.id;
      document.getElementById("stonicCreateCharForm")?.classList.add("hidden");
      showToast(`Created custom character ${created.name}`);
      await fetchCompanyOverview();
    }
  });

  // Close buttons on all Stonic modals
  document.querySelectorAll("[data-close-stonic-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeStonicModal(btn.getAttribute("data-close-stonic-modal"));
    });
  });
}

async function renderCooperSelfCoreModal() {
  const summaryEl = document.getElementById("cooperSelfStatusSummary");
  const subEl = document.getElementById("cooperSelfSubsystemsList");
  const filesEl = document.getElementById("cooperSelfRecentFilesList");
  if (!summaryEl || !subEl || !filesEl) return;

  try {
    const [statusRes, exploreRes] = await Promise.all([
      fetch("/api/self/status"),
      fetch("/api/self/explore?limit=15"),
    ]);
    const status = await statusRes.json();
    const explore = await exploreRes.json();

    summaryEl.innerHTML = `
      <span class="stonic-stat-chip cyan">IDENTITY: <b>${status.identity?.name || "Cooper"} (${status.identity?.version || "v3.1.24"})</b></span>
      <span class="stonic-stat-chip green">CONDITION: <b>${status.condition || "HEALTHY"} (${status.coreFileIntegrity?.integrityPercent || 100}% Core Files)</b></span>
      <span class="stonic-stat-chip">OS: <b>${status.os?.detectedOs || "Win 10/11"} · Win10: ${status.os?.windows10Compatible ? "YES" : "NO"} · Win11: ${status.os?.windows11Compatible ? "YES" : "NO"}</b></span>
      <span class="stonic-stat-chip">DB: <b>${status.database?.companySops || 23} SOPs · ${status.database?.memories || 0} Memories</b></span>
    `;

    subEl.innerHTML = (explore.subsystems || [])
      .map(
        (s) => `
        <div class="stonic-sop-card">
          <div class="sop-card-top">
            <div>
              <span class="sop-arch-badge">${s.status.toUpperCase()}</span>
              <strong class="sop-card-title">${s.name}</strong>
            </div>
            <span class="sop-autonomy-badge autonomous">${s.id}</span>
          </div>
          <p class="sop-card-purpose">${s.capabilities}</p>
          <div class="sop-card-meta"><span>Files: <code>${(s.files || []).join(", ")}</code></span></div>
        </div>`
      )
      .join("");

    filesEl.innerHTML = (explore.recentFiles || [])
      .map(
        (f) => `
        <div class="stonic-sop-card" style="padding:8px 12px;">
          <div class="sop-card-top">
            <strong class="sop-card-title"><code>${f.path}</code></strong>
            <span class="sop-autonomy-badge">${(f.sizeBytes / 1024).toFixed(1)} KB · ${f.modifiedAt?.slice(0, 19).replace("T", " ")}</span>
          </div>
        </div>`
      )
      .join("");
  } catch (err) {
    summaryEl.innerHTML = `<span class="stonic-stat-chip">Self-Core check error: ${err.message}</span>`;
  }
}

// ── Boot Stonic Cockpit ──────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  initWorldGlobeCanvas();
  initHologramStageCanvas();
  initIsoStackCanvas();
  initSec01BiometricGate();
  wireCockpitEvents();
  fetchCompanyOverview();
});
