// ── Unified Tony Stark Spatial Gesture Control Engine ──────────────────
// Full Iron-Man HUD manipulation over MediaPipe Hands (no blue-screen lockouts):
// 1. Mirrored Precision Air Cursor + Live Target Reticle & Tag (#airCursorTag)
// 2. Smart Pinch: Quick tap clicks ANY button/chip/task; Pinch & Drag moves HUD
//    panels (Mail, Expenses, Tasks, Content, Briefing) anywhere on screen OR
//    rotates the 3D Globe / Arc Reactor directly via IronHandsController.
// 3. Closed Fist: Move 3D hologram (pan), quick tap dismisses modals / resets
//    panels, hold > 1.3s toggles mute / interrupts Cooper.
// 4. Two-Finger Scroll: Scrolls the panel directly beneath the cursor.
// 5. Open Palm Flick (Left/Right): Cycles Cooper HUD panels smoothly.
// 6. Two-Hand Spread/Pinch: Scales & explodes 3D Arc Reactor / zooms Globe / scales panels.
// 7. Peace (✌️): Toggles Cooper Always-On Voice (globe:click).
// 8. Thumbs Up (👍) / Thumbs Down (👎): Approves / Denies HITL permission cards.

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const PANEL_CYCLE = ["mail", "expenses", "tasks", "content"];
const PROTECTED_MODAL_IDS = new Set([
  "manualLockBtn",
  "launchBarehandsBtn",
  "launchJarvisFlowBtn",
  "launchGodsEyeBtn",
]);

class GestureEngine {
  constructor() {
    this.videoEl = null;
    this.pipCanvas = null;
    this.pipCtx = null;
    this.hands = null;
    this.camera = null;
    this.isActive = false;
    this.isEnabled = true;
    this.isAirMouseEnabled = true;
    this.showPipPreview = false;

    // Air Mouse & Hover Reticle State
    this.cursorEl = null;
    this.cursorTagEl = null;
    this.hoveredEl = null;
    this.hoveredTarget = null;
    this.hoverEnteredAt = 0;
    this.pointerPos = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    this.targetPos = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

    // Pinch Click vs Spatial Panel Drag State
    this.isPinching = false;
    this.pinchFrames = 0;
    this.pinchStartedAt = 0;
    this.pinchStartPos = null;
    this.lastPinchClickTime = 0;
    this.draggingPanel = null;
    this.dragStartPanelPos = { x: 0, y: 0 };

    // Stability & Hand-Entry Grace State
    this.handPresentSince = 0;
    this.gestureHistory = [];
    this.activeGesture = "IDLE";
    this.lastActionTime = 0;
    this.cooldownMs = 1050;
    this.prevPalmCenter = null;
    this.fistStartTime = 0;
    this.palmHoldStartTime = 0;
    this.prevTwoHandDist = null;
    this.prevFingerY = null;

    this.audioCtx = null;
    this.badgeTimeout = null;
    this.pillTimeout = null;
  }

  async init() {
    if (!this.videoEl) {
      this.videoEl = document.createElement("video");
      this.videoEl.setAttribute("playsinline", "");
      this.videoEl.style.display = "none";
      document.body.appendChild(this.videoEl);
    }

    this.createAirMouseCursor();
    this.createFeedbackPill();
    this.createPipPreview();

    if (typeof window.Hands === "undefined" || typeof window.Camera === "undefined") {
      this.loadMediaPipeScripts(() => this.setupHands());
    } else {
      this.setupHands();
    }

    this.startCursorLoop();
  }

  createAirMouseCursor() {
    let cur = document.getElementById("airMouseCursor");
    if (!cur) {
      cur = document.createElement("div");
      cur.id = "airMouseCursor";
      cur.className = "air-mouse-cursor hidden";
      cur.innerHTML = `<span id="airCursorTag" class="air-cursor-tag hidden"></span>`;
      document.body.appendChild(cur);
    }
    this.cursorEl = cur;
    this.cursorTagEl = document.getElementById("airCursorTag");
  }

  createFeedbackPill() {
    if (document.getElementById("gestureHudPill")) return;
    const pill = document.createElement("div");
    pill.id = "gestureHudPill";
    pill.className = "gesture-hud-pill hidden";
    pill.innerHTML = `
      <span class="gesture-icon" id="gestureHudIcon">⚡</span>
      <span class="gesture-label" id="gestureHudLabel">GESTURE</span>
    `;
    document.body.appendChild(pill);
  }

  createPipPreview() {
    if (!document.getElementById("gesturePipWrap")) {
      const wrap = document.createElement("div");
      wrap.id = "gesturePipWrap";
      wrap.className = "gesture-pip-wrap hidden";
      wrap.innerHTML = `
        <div class="gesture-pip-header">
          <span>🖐️ GESTURE VISION HUD</span>
          <button id="closePipBtn" style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:11px;">✕</button>
        </div>
        <div class="gesture-pip-body">
          <canvas id="gesturePipCanvas" class="gesture-pip-canvas" width="220" height="137"></canvas>
          <span class="gesture-pip-tag" id="gesturePipTag">SPATIAL HUD // ON</span>
        </div>
      `;
      document.body.appendChild(wrap);
      document.getElementById("closePipBtn")?.addEventListener("click", () => this.togglePip(false));
    }
    this.pipCanvas = document.getElementById("gesturePipCanvas");
    if (this.pipCanvas) this.pipCtx = this.pipCanvas.getContext("2d");
  }

  togglePip(show = null) {
    const wrap = document.getElementById("gesturePipWrap");
    if (!wrap) return;
    this.showPipPreview = show !== null ? show : wrap.classList.contains("hidden");
    wrap.classList.toggle("hidden", !this.showPipPreview);
  }

  loadMediaPipeScripts(callback) {
    let loaded = 0;
    let failed = false;
    const checkDone = () => {
      loaded++;
      if (loaded === 2 && !failed && callback) callback();
    };
    const onError = () => {
      failed = true;
      console.warn("[GestureEngine] Failed to load MediaPipe scripts from CDN.");
    };

    if (!document.querySelector('script[src*="@mediapipe/camera_utils"]')) {
      const s1 = document.createElement("script");
      s1.src = "https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js";
      s1.crossOrigin = "anonymous";
      s1.onload = checkDone;
      s1.onerror = onError;
      document.head.appendChild(s1);
    } else {
      checkDone();
    }

    if (!document.querySelector('script[src*="@mediapipe/hands"]')) {
      const s2 = document.createElement("script");
      s2.src = "https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js";
      s2.crossOrigin = "anonymous";
      s2.onload = checkDone;
      s2.onerror = onError;
      document.head.appendChild(s2);
    } else {
      checkDone();
    }
  }

  setupHands() {
    if (this.hands || typeof window.Hands === "undefined") return;
    try {
      this.hands = new window.Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
      });
      this.hands.setOptions({
        maxNumHands: 2,
        modelComplexity: 1,
        minDetectionConfidence: 0.68,
        minTrackingConfidence: 0.68,
      });
      this.hands.onResults((results) => this.processFrame(results));
      console.log("[GestureEngine] MediaPipe Hands online.");
    } catch (err) {
      console.error("[GestureEngine] MediaPipe setup failed:", err);
    }
  }

  async startCamera() {
    if (!this.hands) this.setupHands();
    if (!this.videoEl || !window.Camera || !this.hands) return false;

    try {
      this.camera = new window.Camera(this.videoEl, {
        onFrame: async () => {
          if (this.isActive && this.isEnabled && this.hands) {
            await this.hands.send({ image: this.videoEl });
          }
        },
        width: 640,
        height: 480,
      });

      await this.camera.start();
      this.isActive = true;
      this.updateLiveBadges("TRACKING");
      this.playSciFiTone(440, 880);
      this.showFeedbackPill("SPATIAL GESTURES ONLINE — POINT / PINCH TO MOVE", "🖐️");
      return true;
    } catch (err) {
      console.warn("[GestureEngine] Camera start error:", err);
      return false;
    }
  }

  stopCamera() {
    if (this.camera) {
      try { this.camera.stop(); } catch {}
    }
    this.isActive = false;
    this.finishPinchDrag();
    this.clearHoverTarget();
    document.body.classList.remove("gesture-dragging");
    if (this.cursorEl) this.cursorEl.classList.add("hidden");
    this.updateLiveBadges("OFFLINE");
  }

  startCursorLoop() {
    const render = () => {
      if (this.isActive && this.isAirMouseEnabled && this.cursorEl) {
        this.pointerPos.x += (this.targetPos.x - this.pointerPos.x) * 0.42;
        this.pointerPos.y += (this.targetPos.y - this.pointerPos.y) * 0.42;

        this.cursorEl.style.left = `${this.pointerPos.x}px`;
        this.cursorEl.style.top = `${this.pointerPos.y}px`;

        if (this.draggingPanel) {
          this.updatePanelDrag(this.pointerPos.x, this.pointerPos.y);
        } else if (!this.cursorEl.classList.contains("hidden")) {
          this.updateHoverTarget(this.pointerPos.x, this.pointerPos.y);
        }
      }
      requestAnimationFrame(render);
    };
    requestAnimationFrame(render);
  }

  isCursorOverCore() {
    const core = document.getElementById("globeClick");
    if (!core) return false;
    const r = core.getBoundingClientRect();
    return (
      this.pointerPos.x >= r.left &&
      this.pointerPos.x <= r.right &&
      this.pointerPos.y >= r.top &&
      this.pointerPos.y <= r.bottom
    );
  }

  findSpatialPanelAt(el) {
    if (!el) return null;
    return el.closest(".hud-panel, #briefingBanner, #permissionCard, #chatHistoryPanel");
  }

  findInteractiveAt(el) {
    if (!el) return null;
    return el.closest(
      "button, a, select, input, textarea, .task-check, .task-del, .chip-btn, .mail-reply-btn, .cc-item, [data-open-panel], [data-close-panel], #globeClick"
    );
  }

  clearHoverTarget() {
    if (this.hoveredEl) {
      this.hoveredEl.classList.remove("gesture-hover-target");
      this.hoveredEl = null;
    }
    this.hoveredTarget = null;
    if (this.cursorTagEl) {
      this.cursorTagEl.textContent = "";
      this.cursorTagEl.classList.add("hidden");
    }
  }

  describeElement(interactive, panel) {
    if (interactive) {
      if (interactive.id === "globeClick") return "3D CORE · PINCH TAP VOICE / DRAG ROTATE";
      const txt = (interactive.getAttribute("title") || interactive.textContent || interactive.id || "").replace(/\s+/g, " ").trim();
      if (txt) return `${txt.slice(0, 26).toUpperCase()} · PINCH`;
    }
    if (panel) {
      const name = (panel.dataset.panel || panel.id || "PANEL").toUpperCase();
      return `${name} · DRAG TO MOVE / ✌️ SCROLL`;
    }
    return "";
  }

  updateHoverTarget(x, y) {
    const rawEl = document.elementFromPoint(x, y);
    if (!rawEl) return this.clearHoverTarget();

    const interactive = this.findInteractiveAt(rawEl);
    const panel = this.findSpatialPanelAt(rawEl);
    const highlightTarget = interactive && interactive.id !== "globeClick" ? interactive : panel || interactive;

    if (highlightTarget !== this.hoveredEl) {
      if (this.hoveredEl) this.hoveredEl.classList.remove("gesture-hover-target");
      this.hoveredEl = highlightTarget;
      this.hoveredTarget = interactive;
      this.hoverEnteredAt = Date.now();
      if (highlightTarget && highlightTarget.id !== "globeClick") {
        highlightTarget.classList.add("gesture-hover-target");
      }
    }

    if (this.cursorTagEl) {
      const label = this.describeElement(interactive, panel);
      this.cursorTagEl.textContent = label;
      this.cursorTagEl.classList.toggle("hidden", !label);
    }
  }

  applySpatialTransform(panel) {
    const s = panel._spatial || { x: 0, y: 0, scale: 1 };
    if (panel.classList?.contains("hud-panel")) {
      panel.style.transform = s.scale !== 1 ? `scale(${s.scale.toFixed(3)})` : "";
    } else {
      panel.style.transform = `translate3d(${Math.round(s.x)}px, ${Math.round(s.y)}px, 0) scale(${s.scale.toFixed(3)})`;
    }
  }

  ensureDockButton(panel) {
    if (panel.querySelector(".gesture-panel-dock")) return;
    const dockBtn = document.createElement("button");
    dockBtn.type = "button";
    dockBtn.className = "gesture-panel-dock";
    dockBtn.textContent = "↺ Dock";
    dockBtn.title = "Reset panel position";
    dockBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.dockPanel(panel);
    });
    panel.appendChild(dockBtn);
  }

  dockPanel(panel) {
    if (!panel) return;
    panel._spatial = { x: 0, y: 0, scale: 1 };
    if (panel.classList?.contains("hud-panel") && window.HUD?.resetPanelPosition) {
      window.HUD.resetPanelPosition(panel);
    } else {
      panel.style.transform = "";
      panel.classList.remove("gesture-spatial-panel", "gesture-spatial-dragging");
      panel.querySelector(".gesture-panel-dock")?.remove();
    }
  }

  resetAllSpatialPanels() {
    document.querySelectorAll(".gesture-spatial-panel").forEach((p) => this.dockPanel(p));
    this.showFeedbackPill("HUD LAYOUT RESET", "↺");
  }

  beginPanelDrag(panel, startX, startY) {
    if (!panel) return;
    if (!panel._spatial) panel._spatial = { x: 0, y: 0, scale: 1 };
    this.draggingPanel = panel;
    document.body.classList.add("gesture-dragging");
    if (panel.classList?.contains("hud-panel")) {
      window.HUD?.bringToFront?.(panel);
      const rect = panel.getBoundingClientRect();
      this.dragStartPanelPos = {
        x: parseFloat(panel.style.left) || rect.left,
        y: parseFloat(panel.style.top) || rect.top,
      };
    } else {
      this.dragStartPanelPos = { x: panel._spatial.x, y: panel._spatial.y };
    }
    this.dragAnchor = { x: startX, y: startY };
    panel.classList.add("gesture-spatial-panel", "gesture-spatial-dragging");
    this.ensureDockButton(panel);
    if (this.cursorEl) this.cursorEl.classList.add("grabbing");
  }

  updatePanelDrag(curX, curY) {
    if (!this.draggingPanel || !this.dragAnchor) return;
    const dx = curX - this.dragAnchor.x;
    const dy = curY - this.dragAnchor.y;
    if (this.draggingPanel.classList?.contains("hud-panel") && window.innerWidth > 960) {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const w = this.draggingPanel.offsetWidth || 340;
      const nextLeft = Math.round(Math.max(12, Math.min(vw - Math.min(w, vw * 0.45), this.dragStartPanelPos.x + dx)));
      const nextTop = Math.round(Math.max(66, Math.min(vh - 96, this.dragStartPanelPos.y + dy)));
      this.draggingPanel.style.left = `${nextLeft}px`;
      this.draggingPanel.style.top = `${nextTop}px`;
      this.applySpatialTransform(this.draggingPanel);
      return;
    }
    const s = this.draggingPanel._spatial || { x: 0, y: 0, scale: 1 };
    s.x = this.dragStartPanelPos.x + dx;
    s.y = this.dragStartPanelPos.y + dy;
    this.draggingPanel._spatial = s;
    this.applySpatialTransform(this.draggingPanel);
  }

  finishPinchDrag() {
    if (this.draggingPanel) {
      this.draggingPanel.classList.remove("gesture-spatial-dragging");
      this.draggingPanel = null;
    }
    document.body.classList.remove("gesture-dragging");
    this.dragAnchor = null;
    if (this.cursorEl) this.cursorEl.classList.remove("grabbing");
  }

  /**
   * Main computer vision processing loop
   */
  processFrame(results) {
    if (!this.isEnabled) return;

    if (this.showPipPreview && this.pipCtx && this.pipCanvas) {
      this.drawPipPreview(results);
    }

    const multiHandLandmarks = results.multiHandLandmarks;
    const now = Date.now();

    if (!multiHandLandmarks || multiHandLandmarks.length === 0) {
      this.handPresentSince = 0;
      this.prevPalmCenter = null;
      this.prevTwoHandDist = null;
      this.prevFingerY = null;
      this.palmHoldStartTime = 0;
      this.fistStartTime = 0;
      this.pinchFrames = 0;
      this.gestureHistory = [];
      if (this.isPinching) {
        this.isPinching = false;
        this.finishPinchDrag();
        this.cursorEl?.classList.remove("pinched");
      }
      this.clearHoverTarget();
      if (this.cursorEl) this.cursorEl.classList.add("hidden");
      window.ironHandsController?.processHandTracking?.(results);
      return;
    }

    if (!this.handPresentSince) this.handPresentSince = now;
    const inGraceWindow = now - this.handPresentSince < 700;

    // Broadcast landmarks to JarvisFlow + IronHands 3D Controller
    window.dispatchEvent(new CustomEvent("gesture:frame", {
      detail: { landmarks: multiHandLandmarks[0], multiHandLandmarks },
    }));
    window.ironHandsController?.processHandTracking?.(results);

    // ── 1. TWO-HAND SPATIAL GESTURE (SCALE PANELS / EXPLODE / ZOOM) ──
    if (multiHandLandmarks.length === 2) {
      this.finishPinchDrag();
      this.isPinching = false;
      this.cursorEl?.classList.add("hidden");
      const h1 = multiHandLandmarks[0];
      const h2 = multiHandLandmarks[1];
      const currentDist = Math.hypot(h1[9].x - h2[9].x, h1[9].y - h2[9].y);

      if (this.prevTwoHandDist !== null && !inGraceWindow) {
        const delta = currentDist - this.prevTwoHandDist;
        if (Math.abs(delta) > 0.015) {
          const panelName = document.getElementById("hudGrid")?.dataset.activePanel;
          const visibleSidePanel =
            document.querySelector(".hud-panel.is-open.gesture-hover-target, .hud-panel.is-open.is-focused, .gesture-spatial-panel") ||
            (panelName ? document.querySelector(`.hud-panel[data-panel="${panelName}"].is-open`) : null);

          if (window.arcReactor?.mode !== "arc_reactor" && visibleSidePanel && !this.isCursorOverCore()) {
            if (!visibleSidePanel._spatial) visibleSidePanel._spatial = { x: 0, y: 0, scale: 1 };
            visibleSidePanel._spatial.scale = Math.max(0.78, Math.min(1.32, visibleSidePanel._spatial.scale + delta * 1.6));
            visibleSidePanel.classList.add("gesture-spatial-panel");
            this.ensureDockButton(visibleSidePanel);
            this.applySpatialTransform(visibleSidePanel);
          } else {
            window.cooperGlobe?.zoom?.(delta * 1.8);
          }
        }
      }
      this.prevTwoHandDist = currentDist;
      return;
    } else {
      this.prevTwoHandDist = null;
    }

    // ── 2. SINGLE-HAND CLASSIFICATION ────────────────────────────────
    const landmarks = multiHandLandmarks[0];
    const wrist = landmarks[0];
    const middleMcp = landmarks[9];
    const palmScale = Math.hypot(wrist.x - middleMcp.x, wrist.y - middleMcp.y);
    if (palmScale < 0.055) return; // Ignore distant/noisy detections

    const rawGesture = this.classifyRaw(landmarks, palmScale);
    this.gestureHistory.push(rawGesture);
    if (this.gestureHistory.length > 4) this.gestureHistory.shift();

    const isStable = this.gestureHistory.length >= 3 && this.gestureHistory.slice(-3).every((g) => g === rawGesture);
    const stableGesture = isStable ? rawGesture : this.activeGesture;
    this.activeGesture = stableGesture;

    const indexTip = landmarks[8];
    const thumbTip = landmarks[4];
    const palmCenter = { x: 1 - middleMcp.x, y: middleMcp.y };

    // Map middle 80% of camera frame to 100% of screen comfortably (mirrored X)
    const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
    const normX = clamp((0.90 - indexTip.x) / 0.80, 0, 1);
    const normY = clamp((indexTip.y - 0.12) / 0.76, 0, 1);
    const screenX = normX * window.innerWidth;
    const screenY = normY * window.innerHeight;

    // ── 3. AIR MOUSE & SMART PINCH (CLICK vs GRAB-AND-MOVE) ──────────
    const cursorActive = this.isAirMouseEnabled && (stableGesture === "POINT" || stableGesture === "PINCH" || stableGesture === "PALM_OPEN");
    if (cursorActive) {
      this.cursorEl?.classList.remove("hidden");
      this.targetPos.x = screenX;
      this.targetPos.y = screenY;

      const pinchRatio = Math.hypot(thumbTip.x - indexTip.x, thumbTip.y - indexTip.y) / palmScale;
      const pinchDown = !inGraceWindow && (this.isPinching ? pinchRatio < 0.44 : pinchRatio < 0.34);

      if (pinchDown && rawGesture !== "FIST" && rawGesture !== "THUMBS_UP" && rawGesture !== "THUMBS_DOWN") {
        this.pinchFrames++;
        if (!this.isPinching && this.pinchFrames >= 2) {
          this.isPinching = true;
          document.body.classList.add("gesture-dragging");
          this.pinchStartedAt = now;
          this.pinchStartPos = { x: this.pointerPos.x, y: this.pointerPos.y };
          this.cursorEl?.classList.add("pinched");

          const el = document.elementFromPoint(this.pointerPos.x, this.pointerPos.y);
          this.pinchTargetInteractive = this.findInteractiveAt(el);
          this.pinchTargetPanel = this.findSpatialPanelAt(el);
          this.pinchStartedOnCore = this.isCursorOverCore();
        } else if (this.isPinching && !this.draggingPanel && this.pinchTargetPanel && !this.pinchStartedOnCore) {
          const moved = Math.hypot(this.pointerPos.x - this.pinchStartPos.x, this.pointerPos.y - this.pinchStartPos.y);
          const canGrabSurface = !this.pinchTargetInteractive || moved > 16 || (now - this.pinchStartedAt > 240 && this.pinchTargetPanel.contains(this.pinchTargetInteractive));
          if ((moved > 14 || (!this.pinchTargetInteractive && now - this.pinchStartedAt > 180)) && canGrabSurface) {
            this.beginPanelDrag(this.pinchTargetPanel, this.pointerPos.x, this.pointerPos.y);
            this.showFeedbackPill("MOVING HUD PANEL", "🧲");
          }
        }
      } else {
        this.pinchFrames = 0;
        if (this.isPinching) {
          const wasDraggingPanel = Boolean(this.draggingPanel);
          const moved = this.pinchStartPos
            ? Math.hypot(this.pointerPos.x - this.pinchStartPos.x, this.pointerPos.y - this.pinchStartPos.y)
            : 0;
          const heldMs = now - this.pinchStartedAt;
          this.isPinching = false;
          this.cursorEl?.classList.remove("pinched");
          this.finishPinchDrag();

          // Quick pinch tap (not drag) clicks the aimed interactive element cleanly
          if (!wasDraggingPanel && moved <= 16 && heldMs < 550 && now - this.lastPinchClickTime > 380) {
            if (this.pinchStartedOnCore && this.pinchTargetInteractive?.id === "globeClick") {
              this.playSciFiTone(760, 1140);
              this.showFeedbackPill("VOICE CORE ACTIVATED", "🎙️");
              window.dispatchEvent(new CustomEvent("globe:click"));
              this.lastPinchClickTime = now;
            } else {
              this.executeVirtualClick(this.pointerPos.x, this.pointerPos.y);
              this.lastPinchClickTime = now;
            }
          } else if (this.pinchStartedOnCore && moved > 16) {
            window.__cooperSuppressGlobeClick = true;
            setTimeout(() => { window.__cooperSuppressGlobeClick = false; }, 120);
          }
        }
      }
    } else {
      this.pinchFrames = 0;
      if (this.isPinching) {
        this.isPinching = false;
        this.finishPinchDrag();
        this.cursorEl?.classList.remove("pinched");
      }
      this.cursorEl?.classList.add("hidden");
    }

    if (inGraceWindow || this.isPinching || this.draggingPanel) {
      this.prevPalmCenter = palmCenter;
      return;
    }

    // ── 4. TWO-FINGER TARGETED PANEL SCROLL ──────────────────────────
    if (stableGesture === "TWO_FINGER_SCROLL") {
      if (this.prevFingerY !== null) {
        const deltaY = indexTip.y - this.prevFingerY;
        if (Math.abs(deltaY) > 0.006) {
          this.executeAirScroll(deltaY * 1400, this.pointerPos.x, this.pointerPos.y);
        }
      }
      this.prevFingerY = indexTip.y;
      return;
    } else {
      this.prevFingerY = null;
    }

    // ── 5. THUMBS UP / DOWN (HITL APPROVALS) ─────────────────────────
    if (stableGesture === "THUMBS_UP" && now - this.lastActionTime > this.cooldownMs) {
      this.triggerGestureAction("THUMBS_UP", "THUMBS UP 👍 APPROVED", "👍");
      this.lastActionTime = now;
      return;
    }
    if (stableGesture === "THUMBS_DOWN" && now - this.lastActionTime > this.cooldownMs) {
      this.triggerGestureAction("THUMBS_DOWN", "THUMBS DOWN 👎 DENIED", "👎");
      this.lastActionTime = now;
      return;
    }

    // ── 6. PEACE SIGN (✌️ VOICE WAKE) ────────────────────────────────
    if (stableGesture === "VICTORY" && now - this.lastActionTime > this.cooldownMs) {
      this.triggerGestureAction("VICTORY", "PEACE ✌️ VOICE TOGGLED", "✌️");
      this.wakeVoiceListener();
      this.lastActionTime = now;
      return;
    }

    // ── 7. CLOSED FIST (MUTE / DISMISS MODALS / RESET LAYOUT) ────────
    if (stableGesture === "FIST") {
      if (!this.fistStartTime) this.fistStartTime = now;
      const fistMovingOnCore = window.ironHandsController?.gripState === "FIST_LOCKED";
      if (!fistMovingOnCore && now - this.fistStartTime > 1350 && now - this.lastActionTime > this.cooldownMs) {
        const stopBtn = document.getElementById("hudStopBtn");
        if (stopBtn && !stopBtn.classList.contains("hidden")) {
          stopBtn.click();
          this.showFeedbackPill("CLOSED FIST ✊ STOPPED SPEECH", "🛑");
        } else {
          this.triggerGestureAction("VOLUME_MUTE", "CLOSED FIST ✊ AUDIO MUTED", "🔇");
        }
        this.lastActionTime = now;
        this.fistStartTime = 0;
      }
    } else {
      if (this.fistStartTime && now - this.fistStartTime >= 220 && now - this.fistStartTime <= 680) {
        if (now - this.lastActionTime > this.cooldownMs) {
          this.executeBackAction();
          this.lastActionTime = now;
        }
      }
      this.fistStartTime = 0;
    }

    // ── 8. OPEN PALM FLICK (CYCLE DASHBOARD PANELS) ──────────────────
    if (stableGesture === "PALM_OPEN") {
      if (this.prevPalmCenter && now - this.lastActionTime > this.cooldownMs) {
        const deltaX = palmCenter.x - this.prevPalmCenter.x;
        const speedNorm = Math.abs(deltaX) / palmScale;
        if (Math.abs(deltaX) > 0.14 && speedNorm > 0.65) {
          if (deltaX > 0) {
            this.executeAction("SWIPE_RIGHT", "SWIPE RIGHT → NEXT HUD PANEL", "👉");
            this.cycleHudPanel(1);
          } else {
            this.executeAction("SWIPE_LEFT", "SWIPE LEFT ← PREV HUD PANEL", "👈");
            this.cycleHudPanel(-1);
          }
          this.lastActionTime = now;
          this.prevPalmCenter = null;
          return;
        }
      }

      if (!this.palmHoldStartTime) {
        this.palmHoldStartTime = now;
      } else if (now - this.palmHoldStartTime > 2600 && now - this.lastActionTime > this.cooldownMs) {
        this.triggerGestureAction("BRIEFING", "PALM HOLD ✋ DAILY BRIEFING", "📋");
        this.triggerBriefing();
        this.lastActionTime = now;
        this.palmHoldStartTime = 0;
      }
    } else {
      this.palmHoldStartTime = 0;
    }

    this.prevPalmCenter = palmCenter;
  }

  /**
   * Scale-normalized 21-landmark gesture classification
   */
  classifyRaw(landmarks, palmScale) {
    const wrist = landmarks[0];
    const isExt = (tip, pip) =>
      Math.hypot(landmarks[tip].x - wrist.x, landmarks[tip].y - wrist.y) >
      Math.hypot(landmarks[pip].x - wrist.x, landmarks[pip].y - wrist.y) * 1.07;

    const indexExt = isExt(8, 6);
    const middleExt = isExt(12, 10);
    const ringExt = isExt(16, 14);
    const pinkyExt = isExt(20, 18);

    const thumbTip = landmarks[4];
    const thumbIp = landmarks[3];
    const thumbMcp = landmarks[2];
    const indexMcp = landmarks[5];
    const pinchRatio = Math.hypot(thumbTip.x - landmarks[8].x, thumbTip.y - landmarks[8].y) / palmScale;
    const thumbVerticalUp = (thumbMcp.y - thumbTip.y) > Math.abs(thumbTip.x - thumbMcp.x) * 1.1;
    const thumbVerticalDown = (thumbTip.y - thumbMcp.y) > Math.abs(thumbTip.x - thumbMcp.x) * 1.1;

    // 1. Fist / Thumbs Up / Thumbs Down (all 4 fingers curled)
    if (!indexExt && !middleExt && !ringExt && !pinkyExt) {
      if (thumbVerticalUp && thumbTip.y < thumbIp.y && thumbIp.y < thumbMcp.y && thumbTip.y < indexMcp.y - palmScale * 0.22) {
        return "THUMBS_UP";
      }
      if (thumbVerticalDown && thumbTip.y > thumbIp.y && thumbIp.y > thumbMcp.y && thumbTip.y > wrist.y + palmScale * 0.25) {
        return "THUMBS_DOWN";
      }
      if ((this.activeGesture === "POINT" || this.activeGesture === "PINCH") && pinchRatio < 0.34) {
        return "PINCH";
      }
      return "FIST";
    }

    // 2. Pinch (scale-normalized, requires non-fist or active pointer continuity)
    if (pinchRatio < 0.34 && (middleExt || ringExt || pinkyExt || this.isPinching)) {
      return "PINCH";
    }

    // 3. Two-finger scroll vs Peace sign
    if (indexExt && middleExt && !ringExt && !pinkyExt) {
      const spreadRatio = Math.hypot(landmarks[8].x - landmarks[12].x, landmarks[8].y - landmarks[12].y) / palmScale;
      return spreadRatio < 0.42 ? "TWO_FINGER_SCROLL" : "VICTORY";
    }

    // 4. Point
    if (indexExt && !middleExt && !ringExt && !pinkyExt) {
      return "POINT";
    }

    // 5. Open Palm
    if (indexExt && middleExt && ringExt && pinkyExt) {
      return "PALM_OPEN";
    }

    return "IDLE";
  }

  executeVirtualClick(x, y) {
    const raw = document.elementFromPoint(x, y);
    if (!raw) return;

    const target = this.findInteractiveAt(raw);
    if (!target) return;

    // Guard sensitive fullscreen modal / lock buttons against stray taps
    if (PROTECTED_MODAL_IDS.has(target.id)) {
      const hoveredLongEnough = this.hoveredEl === target && Date.now() - this.hoverEnteredAt >= 260;
      if (!hoveredLongEnough) return;
    }

    this.playSciFiTone(820, 1220);
    const label = (target.textContent || target.id || "ACTION").replace(/\s+/g, " ").trim().slice(0, 22);
    this.showFeedbackPill(`CLICK: ${label.toUpperCase()}`, "🎯");

    if (target.tagName === "SELECT") {
      target.focus();
      target.selectedIndex = (target.selectedIndex + 1) % target.options.length;
      target.dispatchEvent(new Event("change", { bubbles: true }));
      return;
    }

    if (typeof target.click === "function") {
      target.click();
    } else {
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    }

    if (typeof target.focus === "function" && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
      target.focus();
    }
  }

  executeAirScroll(deltaY, x, y) {
    const el = document.elementFromPoint(x, y);
    let node = el;
    while (node && node !== document.body && node !== document.documentElement) {
      const style = window.getComputedStyle(node);
      const canScroll = /(auto|scroll)/i.test(style.overflowY) && node.scrollHeight > node.clientHeight + 4;
      if (canScroll) {
        node.scrollBy({ top: deltaY, behavior: "smooth" });
        return;
      }
      node = node.parentElement;
    }
    window.scrollBy({ top: deltaY, behavior: "smooth" });
  }

  wakeVoiceListener() {
    this.playSciFiTone(520, 1040);
    window.dispatchEvent(new CustomEvent("globe:click"));
  }

  async triggerGestureAction(actionKey, label, icon = "⚡") {
    this.playSciFiTone(actionKey.includes("DOWN") ? 320 : 680, actionKey.includes("DOWN") ? 200 : 960);
    this.showFeedbackPill(label, icon);
    this.updateLiveBadges(actionKey);

    if (actionKey === "THUMBS_UP") {
      document.getElementById("permApproveBtn")?.click();
    } else if (actionKey === "THUMBS_DOWN") {
      document.getElementById("permDenyBtn")?.click();
    }

    try {
      await fetch("/api/gesture/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: actionKey }),
      });
    } catch {}
  }

  executeAction(actionKey, label, icon = "⚡") {
    this.playSciFiTone(640, 880);
    this.showFeedbackPill(label, icon);
    this.updateLiveBadges(actionKey);
  }

  executeBackAction() {
    this.playSciFiTone(350, 180);

    // 1. Dismiss any open fullscreen modal first
    const openModal = document.querySelector(".godseye-modal:not(.hidden), .flow-modal:not(.hidden), .modal:not(.hidden)");
    if (openModal) {
      if (openModal.id === "jarvisFlowModal" && window.jarvisFlowOverlay) window.jarvisFlowOverlay.close();
      else if (openModal.id === "godsEyeModal" && window.godsEyeOverlay) window.godsEyeOverlay.close();
      else openModal.classList.add("hidden");
      this.showFeedbackPill("CLOSED MODAL", "✊");
      return;
    }

    // 2. Otherwise close only the top-most focused HUD window
    if (window.HUD?.closeTopWindow?.()) {
      this.showFeedbackPill("CLOSED TOP WINDOW", "✊");
      return;
    }

    // 3. Or return to HUD home view
    if (document.querySelector(".gesture-spatial-panel")) {
      this.resetAllSpatialPanels();
    } else if (window.showView) {
      window.showView("home");
    }
  }

  cycleHudPanel(dir) {
    if (window.showView && document.getElementById("view-home") && !document.getElementById("view-home").classList.contains("active")) {
      window.showView("home");
    }
    const grid = document.getElementById("hudGrid");
    const cur = grid?.dataset.activePanel || "";
    const idx = PANEL_CYCLE.indexOf(cur);
    let next;
    if (idx === -1) {
      const unopened = PANEL_CYCLE.find((k) => !document.querySelector(`#hudGrid > .hud-panel[data-panel="${k}"].is-open`));
      next = unopened || (dir >= 0 ? PANEL_CYCLE[0] : PANEL_CYCLE[PANEL_CYCLE.length - 1]);
    } else {
      next = PANEL_CYCLE[(idx + dir + PANEL_CYCLE.length) % PANEL_CYCLE.length];
    }
    if (window.HUD?.openPanel) {
      window.HUD.openPanel(next);
    } else if (window.HUD?.setActivePanel) {
      window.HUD.setActivePanel(next);
    }
  }

  triggerBriefing() {
    const banner = document.getElementById("briefingBanner");
    if (banner?.classList.contains("hidden")) {
      window.HUD?.loadBriefing?.();
      return;
    }
    const playBtn = document.getElementById("briefingPlayBtn") || document.getElementById("briefingRefreshBtn");
    playBtn?.click();
  }

  drawPipPreview(results) {
    if (!this.pipCtx || !this.pipCanvas || !this.videoEl) return;
    const ctx = this.pipCtx;
    const w = this.pipCanvas.width;
    const h = this.pipCanvas.height;

    ctx.drawImage(this.videoEl, 0, 0, w, h);

    if (results.multiHandLandmarks) {
      for (const landmarks of results.multiHandLandmarks) {
        ctx.strokeStyle = this.isPinching ? "rgba(245, 158, 11, 0.85)" : "rgba(0, 243, 255, 0.72)";
        ctx.lineWidth = 1.6;
        for (const [a, b] of HAND_CONNECTIONS) {
          const p1 = landmarks[a];
          const p2 = landmarks[b];
          ctx.beginPath();
          ctx.moveTo(p1.x * w, p1.y * h);
          ctx.lineTo(p2.x * w, p2.y * h);
          ctx.stroke();
        }

        for (let i = 0; i < landmarks.length; i++) {
          const pt = landmarks[i];
          const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
          ctx.fillStyle = isTip ? (this.isPinching && (i === 4 || i === 8) ? "#f59e0b" : "#00ffc2") : "#00f3ff";
          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, isTip ? 3.2 : 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const pipTag = document.getElementById("gesturePipTag");
    if (pipTag) {
      pipTag.textContent = `${this.activeGesture || "IDLE"}${this.draggingPanel ? " · MOVING" : ""}`;
    }
  }

  playSciFiTone(freqStart, freqEnd) {
    try {
      if (!this.audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.audioCtx = new AudioCtx();
      }
      if (!this.audioCtx) return;

      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      const now = this.audioCtx.currentTime;
      gain.gain.setValueAtTime(0.032, now);
      osc.type = "sine";
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(freqEnd, now + 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.start(now);
      osc.stop(now + 0.13);
    } catch {}
  }

  showFeedbackPill(label, icon = "⚡") {
    const pill = document.getElementById("gestureHudPill");
    const labelEl = document.getElementById("gestureHudLabel");
    const iconEl = document.getElementById("gestureHudIcon");
    if (!pill || !labelEl) return;

    labelEl.textContent = label;
    if (iconEl) iconEl.textContent = icon;
    pill.classList.remove("hidden");
    pill.classList.add("pill-active");

    clearTimeout(this.pillTimeout);
    this.pillTimeout = setTimeout(() => {
      pill.classList.remove("pill-active");
      setTimeout(() => pill.classList.add("hidden"), 250);
    }, 1300);
  }

  updateLiveBadges(text) {
    const badge = document.getElementById("gestureLiveBadge");
    if (!badge) return;
    badge.textContent = text.replace(/_/g, " ");
    badge.style.background = "rgba(0, 243, 255, 0.4)";
    badge.style.color = "#fff";
    clearTimeout(this.badgeTimeout);
    this.badgeTimeout = setTimeout(() => {
      if (!badge) return;
      badge.textContent = this.isActive ? "TRACKING" : "IDLE";
      badge.style.background = "rgba(0, 243, 255, 0.15)";
      badge.style.color = "#00f3ff";
    }, 1500);
  }
}

export const gestureEngine = new GestureEngine();
window.gestureEngine = gestureEngine;

document.addEventListener("DOMContentLoaded", () => {
  gestureEngine.init();

  const camStartBtn = document.getElementById("gestureCamStartBtn");
  if (camStartBtn) {
    camStartBtn.addEventListener("click", async () => {
      if (gestureEngine.isActive) {
        gestureEngine.stopCamera();
        camStartBtn.textContent = "🖐️ Gestures: OFF";
        camStartBtn.style.color = "#94a3b8";
        camStartBtn.style.borderColor = "rgba(100, 116, 139, 0.4)";
      } else {
        camStartBtn.textContent = "Connecting Vision...";
        const ok = await gestureEngine.startCamera();
        if (ok) {
          camStartBtn.textContent = "🖐️ Gestures: ON";
          camStartBtn.style.color = "#00f3ff";
          camStartBtn.style.borderColor = "#00f3ff";
        } else {
          camStartBtn.textContent = "⚠️ Camera Denied";
        }
      }
    });
  }

  const pipToggleBtn = document.getElementById("toggleGesturePipBtn");
  if (pipToggleBtn) {
    pipToggleBtn.addEventListener("click", () => {
      gestureEngine.togglePip();
    });
  }
});
