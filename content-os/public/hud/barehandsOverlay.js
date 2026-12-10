// BareHands Spatial Gesture Stage Overlay — Full HUD Modal & Gesture Bridge
export class BarehandsOverlay {
  constructor() {
    this.isOpen = false;
    this.iframe = null;
    this.statusTimer = null;
    this.gestureForwardHandler = null;
    this.initDOM();
  }

  initDOM() {
    if (document.getElementById("barehandsOverlayModal")) return;

    const modal = document.createElement("div");
    modal.id = "barehandsOverlayModal";
    modal.className = "jf-modal hidden";
    modal.innerHTML = `
      <div class="jf-modal-backdrop" id="bhBackdrop"></div>
      <div class="jf-modal-container" style="max-width: 1120px; height: 82vh;">
        <div class="jf-modal-header">
          <div class="jf-title-row">
            <span class="jf-icon">🖐️</span>
            <div>
              <h3>BARE HANDS — SPATIAL GESTURE STAGE</h3>
              <p class="jf-subtitle">3D Spatial Orb Manipulation &amp; Air-Gesture Canvas (Port 8794)</p>
            </div>
          </div>
          <div class="jf-header-controls">
            <span class="jf-badge" id="bhEngineStatus">CHECKING...</span>
            <button class="jf-btn" id="bhSpawnOrbBtn" type="button">+ Spawn Orb</button>
            <button class="jf-btn" id="bhRefreshBtn" type="button">↻ Reload Stage</button>
            <button class="jf-btn jf-close-btn" id="bhCloseBtn" type="button">✕</button>
          </div>
        </div>
        <div class="jf-modal-body" style="position: relative; flex: 1; background: #070a10; display: flex; flex-direction: column;">
          <iframe
            id="barehandsStageFrame"
            src="about:blank"
            style="width: 100%; flex: 1; border: none; background: #070a10;"
            allow="camera; microphone"
          ></iframe>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById("bhCloseBtn")?.addEventListener("click", () => this.close());
    document.getElementById("bhBackdrop")?.addEventListener("click", () => this.close());
    document.getElementById("bhRefreshBtn")?.addEventListener("click", () => this.reloadStage());
    document.getElementById("bhSpawnOrbBtn")?.addEventListener("click", () => this.spawnOrb());

    const launchBtn = document.getElementById("launchBarehandsBtn");
    if (launchBtn) {
      launchBtn.addEventListener("click", () => this.open());
    }

    this.gestureForwardHandler = (e) => {
      if (!this.isOpen) return;
      const frame = document.getElementById("barehandsStageFrame");
      if (frame && frame.contentWindow) {
        frame.contentWindow.postMessage({ type: "COOPER_GESTURE", detail: e.detail }, "*");
      }
    };
    window.addEventListener("cooper:gesture", this.gestureForwardHandler);
  }

  async checkStatus() {
    const badge = document.getElementById("bhEngineStatus");
    try {
      const res = await fetch("/api/barehands/status");
      const data = await res.json();
      if (badge) {
        badge.textContent = data.online ? "ONLINE · :8794" : "STANDBY";
        badge.className = "jf-badge " + (data.online ? "online" : "offline");
      }
      return data;
    } catch (_) {
      if (badge) badge.textContent = "OFFLINE";
      return { online: false };
    }
  }

  async spawnOrb() {
    try {
      await fetch("/api/barehands/orb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "Spatial Node " + Math.floor(Math.random() * 90 + 10) })
      });
      this.reloadStage();
    } catch (_) {}
  }

  reloadStage() {
    const frame = document.getElementById("barehandsStageFrame");
    if (frame) {
      frame.src = "/api/barehands/stage?t=" + Date.now();
    }
  }

  async open() {
    const modal = document.getElementById("barehandsOverlayModal");
    if (!modal) return;
    modal.classList.remove("hidden");
    this.isOpen = true;
    await this.checkStatus();
    this.reloadStage();
  }

  close() {
    const modal = document.getElementById("barehandsOverlayModal");
    if (modal) modal.classList.add("hidden");
    this.isOpen = false;
  }
}

export const barehandsOverlay = new BarehandsOverlay();
export default barehandsOverlay;
