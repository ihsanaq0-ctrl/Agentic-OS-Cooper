// HUD dashboard logic — Expenses, Recent Mail, Tasks, and the Jarvis assistant.
// Loaded as a classic script AFTER app.js, so it shares app.js's top-level
// lexical scope ($, api, toast, escapeHtml, fmt).

const hudState = {
  range: "month",
  history: [],          // rolling window sent to the model for context
  chatLog: [],          // full transcript for the history panel (persisted)
  busy: false,
  ttsProvider: "windows_local",
  ttsVoice: "Microsoft David Desktop",
  assistantLanguage: "English",
  lastTtsWarning: "",
  gmailConnected: false,
  gmailConfigured: false,
  canSendMail: false,
  systemMode: false,
  activeApprovalId: null,
  activePanel: "",
  topZ: 220,
  dynamicSeq: 0,
};

// ── Multi-Window Spatial HUD Manager ─────────────────────────────
function getDefaultWindowPos(key, idx = 0) {
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 800;
  const w = Math.min(430, Math.max(320, Math.round(vw * 0.28)));
  const h = Math.min(520, Math.max(290, Math.round(vh * 0.50)));
  const sideSlots = [
    { left: 22, top: 82 },                                               // top-left
    { left: Math.max(22, vw - w - 22), top: 82 },                        // top-right
    { left: 36, top: Math.max(88, vh - h - 22) },                        // bottom-left
    { left: Math.max(22, vw - w - 36), top: Math.max(88, vh - h - 22) }, // bottom-right
    { left: 72, top: 120 },                                              // staggered left
    { left: Math.max(22, vw - w - 72), top: 120 },                       // staggered right
  ];
  const fixedMap = { mail: 0, expenses: 1, tasks: 2, content: 3 };
  const slotIdx = key in fixedMap ? fixedMap[key] : (4 + (idx % 4)) % sideSlots.length;
  const base = sideSlots[slotIdx] || sideSlots[0];
  const cascade = key in fixedMap ? 0 : Math.floor(idx / 4) * 26;
  return {
    left: Math.max(12, Math.min(vw - 220, base.left + (slotIdx % 2 === 0 ? cascade : -cascade))),
    top: Math.max(66, Math.min(vh - 140, base.top + cascade)),
  };
}

function clampWindowPos(left, top, panelEl) {
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 800;
  const w = panelEl?.offsetWidth || 340;
  const maxX = Math.max(12, vw - Math.min(w, vw * 0.45));
  const maxY = Math.max(66, vh - 96);
  return {
    left: Math.round(Math.max(12, Math.min(maxX, left))),
    top: Math.round(Math.max(66, Math.min(maxY, top))),
  };
}

function syncPanelChips() {
  $$(".panel-switch-btn").forEach((btn) => {
    const k = btn.dataset.openPanel;
    const panel = k ? $(`#hudGrid > .hud-panel[data-panel="${k}"]`) : null;
    btn.classList.toggle("active", Boolean(panel?.classList.contains("is-open")));
  });
}

function bringWindowToFront(panelEl) {
  if (!panelEl) return;
  hudState.topZ += 1;
  panelEl.style.zIndex = String(hudState.topZ);
  $$(".hud-panel.is-focused").forEach((p) => p.classList.remove("is-focused"));
  panelEl.classList.add("is-focused");
  const key = panelEl.dataset.panel || panelEl.dataset.windowKey || "";
  hudState.activePanel = key;
  const grid = $("#hudGrid");
  if (grid) grid.dataset.activePanel = key;
}

function placeHudWindow(panelEl, key, offsetIdx = 0, force = false) {
  if (!panelEl) return;
  if (panelEl.dataset.placed === "1" && !force) return;
  const { left, top } = getDefaultWindowPos(key, offsetIdx);
  panelEl.style.left = `${left}px`;
  panelEl.style.top = `${top}px`;
  panelEl.dataset.placed = "1";
}

function enableWindowInteraction(panelEl) {
  if (!panelEl || panelEl.dataset.winWired === "1") return;
  panelEl.dataset.winWired = "1";

  panelEl.addEventListener("mousedown", () => {
    if (panelEl.classList.contains("is-open")) bringWindowToFront(panelEl);
  });

  const head = $(".hud-panel-head", panelEl);
  if (!head) return;

  head.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || window.innerWidth <= 960) return;
    if (e.target.closest("button, input, select, a, .date-toggle")) return;
    e.preventDefault();
    bringWindowToFront(panelEl);

    const rect = panelEl.getBoundingClientRect();
    const startLeft = parseFloat(panelEl.style.left) || rect.left;
    const startTop = parseFloat(panelEl.style.top) || rect.top;
    const startX = e.clientX;
    const startY = e.clientY;
    panelEl.classList.add("gesture-spatial-dragging");

    const onMove = (mv) => {
      const next = clampWindowPos(startLeft + (mv.clientX - startX), startTop + (mv.clientY - startY), panelEl);
      panelEl.style.left = `${next.left}px`;
      panelEl.style.top = `${next.top}px`;
    };
    const onUp = () => {
      panelEl.classList.remove("gesture-spatial-dragging");
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  });
}

function openHudPanel(panelKey) {
  if (!panelKey) return;
  const panel = $(`#hudGrid > .hud-panel[data-panel="${panelKey}"]`);
  if (!panel) return;
  enableWindowInteraction(panel);
  placeHudWindow(panel, panelKey);
  panel.classList.add("is-open");
  bringWindowToFront(panel);
  syncPanelChips();

  if (panelKey === "expenses") loadExpenses();
  if (panelKey === "tasks") loadTasks();
  if (panelKey === "content" && window.loadContentLatest) window.loadContentLatest();
  if (panelKey === "mail" && hudState.gmailConnected) {
    api("/api/mail?fresh=1").then((fresh) => {
      if (Array.isArray(fresh) && fresh.length) renderMail(fresh);
    }).catch(() => {});
  }
  requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
}

function closeHudPanel(panelOrKey) {
  const panel = typeof panelOrKey === "string"
    ? $(`#hudGrid > .hud-panel[data-panel="${panelOrKey}"]`)
    : panelOrKey;
  if (!panel) return;
  panel.classList.remove("is-open", "is-focused", "gesture-spatial-panel", "gesture-spatial-dragging");
  panel.style.transform = "";
  if (panel.classList.contains("hud-task-window")) {
    panel.remove();
  }
  const remaining = $$(".hud-panel.is-open").sort((a, b) => (Number(b.style.zIndex) || 0) - (Number(a.style.zIndex) || 0));
  if (remaining.length) bringWindowToFront(remaining[0]);
  else {
    hudState.activePanel = "";
    const grid = $("#hudGrid");
    if (grid) grid.dataset.activePanel = "";
  }
  syncPanelChips();
  requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
}

function closeTopHudWindow() {
  const open = $$(".hud-panel.is-open").sort((a, b) => (Number(b.style.zIndex) || 0) - (Number(a.style.zIndex) || 0));
  if (!open.length) return false;
  closeHudPanel(open[0]);
  return true;
}

function resetPanelPosition(panel) {
  if (!panel) return;
  const key = panel.dataset.panel || panel.dataset.windowKey || "task";
  const idx = Number(panel.dataset.winIdx || 0);
  panel.style.transform = "";
  panel.classList.remove("gesture-spatial-panel", "gesture-spatial-dragging");
  panel.querySelector(".gesture-panel-dock")?.remove();
  placeHudWindow(panel, key, idx, true);
}

function setActiveHudPanel(panel = "") {
  if (!panel) {
    closeTopHudWindow();
    return;
  }
  openHudPanel(panel);
}

$$("#hudGrid > .hud-panel[data-panel]").forEach((p) => enableWindowInteraction(p));

$$("[data-close-panel]").forEach((btn) => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const panel = btn.closest(".hud-panel");
    closeHudPanel(panel);
  });
});

$$(".panel-switch-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.openPanel || "";
    const panel = target ? $(`#hudGrid > .hud-panel[data-panel="${target}"]`) : null;
    if (panel?.classList.contains("is-open")) {
      closeHudPanel(panel);
    } else {
      openHudPanel(target);
    }
  });
});

const CHAT_LOG_KEY = "agentic-os.chatLog";
function loadChatLog() {
  try { hudState.chatLog = JSON.parse(localStorage.getItem(CHAT_LOG_KEY) || "[]"); }
  catch { hudState.chatLog = []; }
  hudState.history = hudState.chatLog.slice(-8).map((m) => ({ role: m.role, content: m.content }));
}
function persistChatLog() {
  try { localStorage.setItem(CHAT_LOG_KEY, JSON.stringify(hudState.chatLog.slice(-200))); } catch {}
}
function logChat(role, content, extra = {}) {
  if (!content && !extra.imagePath) return;
  hudState.chatLog.push({ role, content: content || "", at: Date.now(), ...extra });
  persistChatLog();
  renderChatHistory();
}

function money(n, currency = "PKR") {
  const v = Number(n || 0);
  try {
    return new Intl.NumberFormat("en-PK", { style: "currency", currency, maximumFractionDigits: 0 }).format(v);
  } catch {
    return `${currency} ${v.toLocaleString("en-PK")}`;
  }
}

// Empty-state markup that nudges the user to connect Gmail when it isn't yet
// linked, so expenses / mail can be retrieved. Falls back to a plain message
// once connected, or a config note when keys are missing.
function gmailCta(label, connectedMsg) {
  if (hudState.gmailConnected) return `<div class="hud-empty">${connectedMsg}</div>`;
  if (!hudState.gmailConfigured) {
    return `<div class="hud-empty">Gmail isn't configured. Add <code>GOOGLE_CLIENT_ID</code> / <code>GOOGLE_CLIENT_SECRET</code> in <code>.env</code>, then connect from Settings.</div>`;
  }
  return `
    <div class="hud-connect">
      <div class="hud-connect-msg">Connect Gmail to retrieve your ${escapeHtml(label)} automatically.</div>
      <button class="connect-btn hud-connect-gmail">Connect Gmail</button>
    </div>`;
}

// Kick off the Gmail OAuth flow from anywhere on the HUD.
async function connectGmail() {
  try {
    const { url } = await api("/api/gmail/connect");
    if (url) window.location.href = url;
    else toast("Gmail isn't configured", "error");
  } catch (e) { toast(e.message, "error"); }
}
document.addEventListener("click", (e) => {
  if (e.target.closest(".hud-connect-gmail")) connectGmail();
});

// Run a sync/fetch action with explicit "Fetching…" → "Failed"/done button
// states so the user always sees progress and failure.
async function withSyncState(btn, fn) {
  if (!btn || btn.dataset.busy === "1") return;
  const original = btn.dataset.label || btn.textContent;
  btn.dataset.label = original;
  btn.dataset.busy = "1";
  btn.disabled = true;
  btn.classList.remove("sync-failed");
  btn.classList.add("sync-busy");
  btn.textContent = "Fetching…";
  try {
    await fn();
    btn.textContent = original;
  } catch (e) {
    toast(e.message || "Failed", "error");
    btn.classList.add("sync-failed");
    btn.textContent = "Failed";
    setTimeout(() => { btn.textContent = original; btn.classList.remove("sync-failed"); }, 2800);
  } finally {
    btn.classList.remove("sync-busy");
    btn.disabled = false;
    btn.dataset.busy = "0";
  }
}

// Sync buttons only make sense once Gmail is linked; the empty-state CTA covers
// the disconnected case.
function updateSyncButtons() {
  const connected = hudState.gmailConnected;
  $("#mailSync")?.classList.toggle("hidden", !connected);
  $("#expSync")?.classList.toggle("hidden", !connected);
}

// ── Expenses ─────────────────────────────────────────────────────
function renderExpenses(data) {
  $("#expRevenue").textContent = money(data.revenue);
  $("#expExpense").textContent = money(data.expense);
  const net = data.net ?? data.revenue - data.expense;
  $("#expNet").textContent = `${net >= 0 ? "+" : "−"}${money(Math.abs(net))}`;

  // Spending Velocity / Burn Rate calculation
  const now = new Date();
  const dayOfMonth = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthProgress = dayOfMonth / daysInMonth;
  const burnPill = $("#burnRatePill");
  if (burnPill) {
    if (data.revenue > 0) {
      const spendRatio = data.expense / data.revenue;
      if (spendRatio > monthProgress * 1.3) {
        burnPill.className = "burn-pill high";
        burnPill.textContent = `⚡ Velocity: High (${Math.round(spendRatio * 100)}% burned in ${dayOfMonth}d)`;
      } else if (spendRatio < monthProgress * 0.8) {
        burnPill.className = "burn-pill low";
        burnPill.textContent = `⚡ Velocity: Healthy (${Math.round(spendRatio * 100)}% budget)`;
      } else {
        burnPill.className = "burn-pill";
        burnPill.textContent = `⚡ Velocity: Normal (${Math.round(spendRatio * 100)}%)`;
      }
    } else if (data.expense > 0) {
      burnPill.className = "burn-pill";
      burnPill.textContent = `⚡ Burn: ${money(Math.round(data.expense / dayOfMonth))}/day`;
    } else {
      burnPill.className = "burn-pill low";
      burnPill.textContent = `⚡ Velocity: Healthy`;
    }
  }

  const cats = (data.byCategory?.expense || []).slice(0, 6);
  const box = $("#expCats");
  if (!cats.length) {
    box.innerHTML = gmailCta("income & expenses", "No transactions in this range. Hit Sync or drop a statement.");
    return;
  }
  const max = Math.max(...cats.map((c) => c.total), 1);
  box.innerHTML = cats.map((c) => `
    <div class="cat-row">
      <span class="cat-name">${escapeHtml(c.category)}</span>
      <span class="cat-bar"><span style="width:${Math.round((c.total / max) * 100)}%"></span></span>
      <span class="cat-amt">${money(c.total)}</span>
    </div>`).join("");
}

async function loadExpenses() {
  try { renderExpenses(await api(`/api/expenses?range=${hudState.range}`)); }
  catch (e) { toast(e.message, "error"); }
}

$$("#expRange button").forEach((b) => b.addEventListener("click", () => {
  hudState.range = b.dataset.range;
  $$("#expRange button").forEach((x) => x.classList.toggle("active", x === b));
  loadExpenses();
}));

// ── Bank Statement PDF Dropzone ──────────────────────────────────
const dropzone = $("#statementDropzone");
const uploadBtn = $("#uploadStatementBtn");
const fileInput = $("#statementFileInput");
const dropBox = $("#dropzoneClick");
const dropMsg = $("#dropzoneMsg");

uploadBtn?.addEventListener("click", () => {
  dropzone?.classList.toggle("hidden");
});

dropBox?.addEventListener("click", () => fileInput?.click());

dropBox?.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropBox.classList.add("drag-over");
});
dropBox?.addEventListener("dragleave", () => dropBox.classList.remove("drag-over"));
dropBox?.addEventListener("drop", (e) => {
  e.preventDefault();
  dropBox.classList.remove("drag-over");
  if (e.dataTransfer?.files?.length) handleStatementFile(e.dataTransfer.files[0]);
});

fileInput?.addEventListener("change", (e) => {
  if (e.target.files?.length) handleStatementFile(e.target.files[0]);
});

async function handleStatementFile(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    return toast("Please select a PDF bank statement.", "error");
  }
  if (!dropMsg) return;
  dropMsg.className = "dropzone-msg";
  dropMsg.textContent = `Analyzing ${file.name} with AI...`;
  dropMsg.classList.remove("hidden");
  try {
    const b64 = await blobToBase64(file);
    const r = await api("/api/expenses/upload-statement", {
      method: "POST",
      body: { filename: file.name, data: b64 },
    });
    dropMsg.className = "dropzone-msg success";
    dropMsg.textContent = `✓ Extracted & saved ${r.count} transactions from ${file.name}`;
    toast(`Extracted ${r.count} transactions!`, "success");
    loadExpenses();
  } catch (err) {
    dropMsg.className = "dropzone-msg error";
    dropMsg.textContent = `Error: ${err.message}`;
    toast(err.message, "error");
  }
}

// ── Recent mail & Compose ────────────────────────────────────────
function openCompose(preset = {}) {
  const modal = $("#composeMailModal");
  if (!modal) return;
  $("#composeReplyMsgId").value = preset.replyToMessageId || "";
  $("#composeTo").value = preset.to || "";
  $("#composeSubject").value = preset.subject || "";
  $("#composeBody").value = preset.body || "";
  if ($("#composeProvider")) $("#composeProvider").value = preset.provider || "auto";
  const errEl = $("#composeError");
  if (errEl) { errEl.textContent = ""; errEl.classList.add("hidden"); }
  modal.classList.remove("hidden");
  ($("#composeTo").value ? $("#composeBody") : $("#composeTo"))?.focus();
}

$("#mailComposeBtn")?.addEventListener("click", () => openCompose({}));
$("#composeModalClose")?.addEventListener("click", () => $("#composeMailModal")?.classList.add("hidden"));

$("#composeSubmitBtn")?.addEventListener("click", async () => {
  const btn = $("#composeSubmitBtn");
  const errEl = $("#composeError");
  const to = $("#composeTo")?.value.trim();
  const subject = $("#composeSubject")?.value.trim();
  const body = $("#composeBody")?.value.trim();
  const provider = $("#composeProvider")?.value || "auto";
  const replyToMessageId = $("#composeReplyMsgId")?.value.trim() || undefined;

  if (errEl) { errEl.textContent = ""; errEl.classList.add("hidden"); }
  if (!to || !subject || !body) {
    if (errEl) { errEl.textContent = "To, subject, and message are required."; errEl.classList.remove("hidden"); }
    return;
  }

  btn.disabled = true;
  const prevLabel = btn.textContent;
  btn.textContent = "Sending…";
  try {
    const res = await api("/api/mail/send", {
      method: "POST",
      body: { to, subject, body, provider, replyToMessageId },
    });
    $("#composeMailModal")?.classList.add("hidden");
    toast(res.message || "Email sent!", "success");
  } catch (e) {
    if (errEl) { errEl.textContent = e.message; errEl.classList.remove("hidden"); }
    toast(e.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = prevLabel;
  }
});

function renderMail(messages) {
  const box = $("#mailList");
  if (!messages?.length) {
    box.innerHTML = gmailCta("recent mail", "No mail yet. Hit Sync to pull your latest messages.");
    return;
  }
  box.innerHTML = messages.map((m) => `
    <div class="mail-item" data-id="${escapeHtml(m.id || "")}" data-from="${escapeHtml(m.from_addr || "")}" data-subject="${escapeHtml(m.subject || "")}">
      <div class="mail-from">
        <span>${escapeHtml(m.from_name || m.from_addr || "Unknown")}</span>
        <span class="time">${fmt(m.internal_date ? new Date(m.internal_date).toISOString() : null)}</span>
      </div>
      <div class="mail-subject">${escapeHtml(m.subject || "(no subject)")}</div>
      <div class="mail-foot">
        <div class="mail-snippet">${escapeHtml(m.snippet || "")}</div>
        ${m.from_addr ? `<button class="mail-reply-btn" type="button" title="Reply">Reply</button>` : ""}
      </div>
    </div>`).join("");
}

$("#mailList")?.addEventListener("click", (e) => {
  const replyBtn = e.target.closest(".mail-reply-btn");
  if (!replyBtn) return;
  const item = replyBtn.closest(".mail-item");
  if (!item) return;
  const origSubject = item.dataset.subject || "";
  openCompose({
    to: item.dataset.from || "",
    subject: /^re:/i.test(origSubject) ? origSubject : (origSubject ? `Re: ${origSubject}` : ""),
    replyToMessageId: item.dataset.id || "",
  });
});

$("#mailSync")?.addEventListener("click", () => withSyncState($("#mailSync"), async () => {
  const r = await api("/api/mail/sync", { method: "POST", body: { days: 7 } });
  renderMail(r.messages);
  toast(`Synced ${r.added} new email${r.added === 1 ? "" : "s"} (last 7 days)`, "success");
}));

// Expenses "Process": pull transaction mail for the CURRENTLY SELECTED range
// (day/week/month/year) so the panel reflects the complete period, then refresh.
$("#expSync")?.addEventListener("click", () => withSyncState($("#expSync"), async () => {
  const r = await api("/api/expenses/sync", { method: "POST", body: { range: hudState.range } });
  await loadExpenses();
  const label = { today: "today", week: "this week", month: "this month", year: "this year" }[hudState.range] || hudState.range;
  toast(`Processed ${r.scanned} mail${r.scanned === 1 ? "" : "s"} · ${r.inserted} new transaction${r.inserted === 1 ? "" : "s"} (${label})`, "success");
}));

// ── Tasks ────────────────────────────────────────────────────────
function renderTasks(tasks) {
  const box = $("#taskList");
  if (!tasks?.length) {
    box.innerHTML = `<div class="hud-empty">No tasks for today. Add one above.</div>`;
    return;
  }
  box.innerHTML = tasks.map((t) => `
    <div class="task-item ${t.status === "done" ? "done" : ""}" data-id="${t.id}">
      <span class="task-check" data-act="toggle">✓</span>
      <span class="task-title">${escapeHtml(t.title)}</span>
      <button class="task-del" data-act="del">×</button>
    </div>`).join("");
  $$(".task-item", box).forEach((el) => {
    const id = el.dataset.id;
    $("[data-act='toggle']", el).addEventListener("click", async () => {
      const done = el.classList.contains("done");
      await api(`/api/tasks/${id}`, { method: "PUT", body: { status: done ? "open" : "done" } });
      loadTasks();
    });
    $("[data-act='del']", el).addEventListener("click", async () => {
      await api(`/api/tasks/${id}`, { method: "DELETE" });
      loadTasks();
    });
  });
}

async function loadTasks() {
  try { renderTasks(await api("/api/tasks?due=today")); }
  catch (e) { toast(e.message, "error"); }
}

async function addTask() {
  const input = $("#taskInput");
  const title = input.value.trim();
  if (!title) return;
  try {
    await api("/api/tasks", { method: "POST", body: { title } });
    input.value = "";
    loadTasks();
  } catch (e) { toast(e.message, "error"); }
}
$("#taskAdd")?.addEventListener("click", addTask);
$("#taskInput")?.addEventListener("keydown", (e) => { if (e.key === "Enter") addTask(); });

// ── Jarvis live voice assistant ──────────────────────────────────
// Continuous conversation: tap globe → record → transcribe → answer → speak,
// with adaptive noise gate + live echo-cancelled barge-in interruption.
const voice = {
  conversing: false,   // continuous loop active
  recording: false,
  stream: null, audioCtx: null, analyser: null, recorder: null, levelRAF: 0,
  abortCtrl: null,
  activeAudio: null,
  stopSpeakFn: null,
  bargeStopFn: null,
  interrupted: false,
  emptyTurns: 0,
  lastSpokeEndedAt: 0,
};
const VAD = {
  minSpeakThresh: 0.032,   // baseline floor guard (raised dynamically if room noise is higher)
  minSpeechFrames: 7,      // ~110ms sustained voice required (ignores clicks/fan blips)
  silenceMs: 1150,
  idleRecycleMs: 10000,    // recycle idle recorder buffer silently every 10s so RAM stays tiny while always on
  maxTurnMs: 30000,
  bargeMinThresh: 0.068,   // higher threshold during playback so speaker AEC doesn't self-trip
  bargeMinFrames: 10,      // ~170ms sustained user interruption required
};

const STOP_COMMAND_RE = /^\s*(stop(\s+(it|talking|speaking|please))?|shut\s*up|be\s*quiet|quiet|silence|cancel|pause|wait|enough|hold\s*on|that'?s\s*(all|enough)|never\s*mind|nevermind|thank\s+you(\s+(cooper|jarvis))?|bas(\s+karo)?|ruko|chup(\s+ho\s*jao)?|band\s*karo|rehne\s*do|رکو|بس|چپ|بند\s*کرو|رہنے\s*دو)[\s!.,؟۔]*$/i;
const MIC_OFF_RE = /^\s*(microphone\s*off|mic\s*off|turn\s*off\s*(the\s*)?(mic|microphone|voice)|stop\s*listening|go\s*to\s*sleep|sleep\s*mode)[\s!.,؟۔]*$/i;
const ALWAYS_ON_KEY = "cooper_always_on_voice";

function setAssistantState(state, label) {
  const el = $("#assistantStatus");
  el.className = `assistant-status ${state === "listening" ? "listening" : state === "thinking" ? "thinking" : ""}`;
  el.textContent = label ?? state;
  const canInterrupt = Boolean(hudState.busy || voice.activeAudio || window.speechSynthesis?.speaking);
  $("#hudStopBtn")?.classList.toggle("hidden", !canInterrupt && state !== "thinking" && state !== "speaking");
  window.dispatchEvent(new CustomEvent("assistant:state", { detail: { state } }));
}
function setLevel(level) { window.dispatchEvent(new CustomEvent("assistant:level", { detail: { level } })); }

function showReply(html) {
  const box = $("#assistantReply");
  box.innerHTML = html;
  box.classList.add("show");
}

function showPermissionCard(id, summary) {
  hudState.activeApprovalId = id;
  const card = $("#permissionCard");
  const summaryEl = $("#permSummary");
  if (card && summaryEl) {
    summaryEl.textContent = summary || "Permission requested to execute system action.";
    card.classList.remove("hidden");
  }
}

function hidePermissionCard() {
  hudState.activeApprovalId = null;
  $("#permissionCard")?.classList.add("hidden");
}

async function approvePendingAction() {
  const id = hudState.activeApprovalId;
  if (!id) return;
  hidePermissionCard();
  try {
    toast("Executing system action…", "info");
    const r = await api("/api/assistant/approve", { method: "POST", body: { id } });
    toast("Action completed successfully", "success");
    const reply = r.result?.message || "System action executed.";
    showReply(`<div class="reply-text">${escapeHtml(reply)}</div>`);
    logChat("assistant", reply);
    if (r.tool === "send_email") setActiveHudPanel("mail");
    else if (r.result?.output) {
      renderTaskPanelCards("System Output", [{ title: r.tool || "Executed", body: r.result.output }]);
      setActiveHudPanel("task");
    }
  } catch (e) {
    toast(e.message, "error");
  }
}

async function denyPendingAction() {
  const id = hudState.activeApprovalId;
  if (!id) return;
  hidePermissionCard();
  try {
    await api("/api/assistant/deny", { method: "POST", body: { id } });
    toast("Action cancelled", "info");
    showReply(`<div class="reply-text">Action cancelled.</div>`);
  } catch (e) {
    toast(e.message, "error");
  }
}

$("#permApproveBtn")?.addEventListener("click", approvePendingAction);
$("#permDenyBtn")?.addEventListener("click", denyPendingAction);

function updateSysModeUI(enabled) {
  hudState.systemMode = Boolean(enabled);
  const btn = $("#sysModeBtn");
  if (btn) {
    btn.textContent = `⚡ System: ${enabled ? "ON" : "OFF"}`;
    btn.classList.toggle("active", Boolean(enabled));
  }
}

async function toggleSysMode() {
  try {
    const r = await api("/api/system/toggle", { method: "POST" });
    updateSysModeUI(r.enabled);
    toast(`System Automation Mode: ${r.enabled ? "ENABLED" : "DISABLED"}`, r.enabled ? "success" : "info");
  } catch (e) {
    toast(e.message, "error");
  }
}
$("#sysModeBtn")?.addEventListener("click", toggleSysMode);

function blobToBase64(blob) {
  return new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(",")[1] || "");
    fr.readAsDataURL(blob);
  });
}

function interruptOutput({ markInterrupted = true } = {}) {
  if (markInterrupted) voice.interrupted = true;
  if (voice.abortCtrl) {
    try { voice.abortCtrl.abort(); } catch {}
    voice.abortCtrl = null;
  }
  if (voice.activeAudio) {
    try {
      voice.activeAudio.pause();
      voice.activeAudio.currentTime = 0;
      voice.activeAudio.src = "";
    } catch {}
    voice.activeAudio = null;
  }
  try { window.speechSynthesis?.cancel(); } catch {}
  if (voice.stopSpeakFn) {
    const resolveSpeak = voice.stopSpeakFn;
    voice.stopSpeakFn = null;
    resolveSpeak();
  }
  if (voice.bargeStopFn) {
    const stopBarge = voice.bargeStopFn;
    voice.bargeStopFn = null;
    stopBarge();
  }
  voice.lastSpokeEndedAt = Date.now();
}

async function ensureMicStream() {
  const live = voice.stream?.getAudioTracks().some((t) => t.readyState === "live");
  if (live && voice.audioCtx && voice.analyser && voice.audioCtx.state !== "closed") {
    if (voice.audioCtx.state === "suspended") await voice.audioCtx.resume().catch(() => {});
    return true;
  }
  releaseMicStream();
  voice.stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  voice.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const src = voice.audioCtx.createMediaStreamSource(voice.stream);
  voice.analyser = voice.audioCtx.createAnalyser();
  voice.analyser.fftSize = 1024;
  src.connect(voice.analyser);
  return true;
}

function releaseMicStream() {
  cancelAnimationFrame(voice.levelRAF);
  try { voice.stream?.getTracks().forEach((t) => t.stop()); } catch {}
  try { if (voice.audioCtx && voice.audioCtx.state !== "closed") voice.audioCtx.close(); } catch {}
  voice.stream = null;
  voice.audioCtx = null;
  voice.analyser = null;
}

async function startBargeInMonitor(onBargeIn) {
  if (voice.bargeStopFn || !voice.analyser) return;
  let stopped = false;
  let raf = 0;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
  };
  voice.bargeStopFn = stop;

  try {
    if (voice.audioCtx?.state === "suspended") await voice.audioCtx.resume().catch(() => {});
    const buf = new Uint8Array(voice.analyser.fftSize);
    const armedAt = Date.now() + 450; // let AEC settle cleanly at start of response/audio
    let floor = 0;
    let floorSamples = 0;
    let streak = 0;

    const tick = () => {
      if (stopped || voice.interrupted || !voice.analyser) { stop(); return; }
      voice.analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
      const rms = Math.sqrt(sum / buf.length);
      const now = Date.now();
      if (now < armedAt) {
        floor = ((floor * floorSamples) + rms) / (++floorSamples);
        raf = requestAnimationFrame(tick);
        return;
      }
      const bargeThresh = Math.max(VAD.bargeMinThresh, floor * 2.5);
      if (rms > bargeThresh) {
        streak++;
        if (streak >= VAD.bargeMinFrames) {
          stop();
          onBargeIn?.();
          return;
        }
      } else {
        streak = Math.max(0, streak - 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  } catch {
    stop();
  }
}

function fetchTtsAudio(text, signal = null) {
  if (!text || hudState.ttsProvider === "browser") return Promise.resolve(null);
  return fetch("/api/assistant/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
    ...(signal ? { signal } : {}),
  })
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null);
}

// Speak a reply, then resolve when playback ends or cleanly on interruption.
async function speak(text, preloadedTtsPromise = null, signal = null) {
  if (!text || voice.interrupted) return;
  setAssistantState("speaking", "Speaking…");
  
  const isUrdu = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
  const isHindi = /[\u0900-\u097F]/.test(text);

  if (hudState.ttsProvider !== "browser") {
    try {
      const r = await (preloadedTtsPromise || fetchTtsAudio(text, signal));
      if (voice.interrupted) { setAssistantState("idle", "Idle"); return; }
      if (r?.warning && r.warning !== hudState.lastTtsWarning) {
        hudState.lastTtsWarning = r.warning;
        toast(r.warning, "info");
      }
      const audioData = r?.audio || r?.b64;
      if (audioData) {
        await new Promise((resolve) => {
          const done = () => {
            if (voice.stopSpeakFn === done) voice.stopSpeakFn = null;
            voice.activeAudio = null;
            resolve();
          };
          voice.stopSpeakFn = done;
          const audio = new Audio(`data:${r.mime || "audio/mp3"};base64,${audioData}`);
          voice.activeAudio = audio;
          audio.onended = audio.onerror = done;
          audio.play().catch(done);
        });
        voice.lastSpokeEndedAt = Date.now();
        setAssistantState("idle", "Idle");
        return;
      }
    } catch { /* fall back to browser voice */ }
  }

  if (voice.interrupted) { setAssistantState("idle", "Idle"); return; }

  if ("speechSynthesis" in window) {
    await new Promise((resolve) => {
      const done = () => {
        if (voice.stopSpeakFn === done) voice.stopSpeakFn = null;
        resolve();
      };
      voice.stopSpeakFn = done;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const hint = String(hudState.ttsVoice || "");
      const wantsFemale = /Kore|Puck|Aoede|Zira|Uzma|Aria|Female|Standard-A|Journey-F/i.test(hint);
      u.rate = 1.0;
      u.pitch = wantsFemale ? 1.12 : 0.92;

      if (isUrdu) u.lang = "ur-PK";
      else if (isHindi) u.lang = "hi-IN";
      else u.lang = "en-US";

      const voices = window.speechSynthesis.getVoices() || [];
      if (isUrdu) {
        const v = voices.find((x) => /ur/i.test(x.lang) && (wantsFemale ? /uzma|female/i.test(x.name) : /asad|male/i.test(x.name)))
          || voices.find((x) => x.lang.startsWith("ur") || x.lang.startsWith("ar"));
        if (v) u.voice = v;
      } else if (isHindi) {
        const v = voices.find((x) => x.lang.startsWith("hi"));
        if (v) u.voice = v;
      } else {
        const v = voices.find((x) => /^en/i.test(x.lang) && (wantsFemale ? /zira|aria|jenny|female|libby/i.test(x.name) : /david|guy|andrew|ryan|mark|george|male/i.test(x.name)))
          || voices.find((x) => x.lang.startsWith("en-GB") || x.lang.startsWith("en"));
        if (v) u.voice = v;
      }

      u.onend = u.onerror = done;
      window.speechSynthesis.speak(u);
    });
  }
  voice.lastSpokeEndedAt = Date.now();
  setAssistantState("idle", "Idle");
}

// Reveal text briskly (~300ms max) while TTS audio downloads in parallel.
function typeOut(el, text) {
  return new Promise((resolve) => {
    el.textContent = "";
    const chars = [...(text || "")];
    if (!chars.length) return resolve();
    let i = 0;
    const step = Math.max(2, Math.ceil(chars.length / 24)); // snappy ~24 ticks total
    const tick = () => {
      i += step;
      el.textContent = chars.slice(0, i).join("");
      const box = $("#assistantReply");
      box.scrollTop = box.scrollHeight;
      if (i < chars.length) setTimeout(tick, 12);
      else resolve();
    };
    tick();
  });
}

const TOOL_PANEL_ROUTES = {
  get_expenses: "expenses",
  analyze_spending: "expenses",
  get_recent_mail: "mail",
  search_emails: "mail",
  send_email: "mail",
  get_sent_mail: "mail",
  get_mail_status: "mail",
  get_tasks: "tasks",
  add_task: "tasks",
  complete_task: "tasks",
  draft_content: "content",
  create_content_draft: "content",
};

const TASK_TITLES = {
  lookup_scientific_papers: "Scientific Research",
  get_weather: "Live Weather",
  get_live_news: "Live News",
  get_briefing: "Executive Briefing",
  list_projects: "Workspace Projects",
  git_status: "Git Status",
  open_project: "Project Launcher",
  run_project: "Project Runner",
  recall_memory: "Cognitive Memory Recall",
  search_context_database: "Context Search",
  get_memory_status: "Memory Graph Status",
  create_diagram: "Diagram Render",
  generate_image: "Generated Image",
  capture_screen: "Screen Vision",
  take_screenshot: "Screenshot Capture",
  research_web: "Web Research",
  run_system_command: "System Command",
  github_list_repos: "GitHub Repositories",
  github_get_notifications: "GitHub Notifications",
  run_browser_task: "Browser Automation",
};

function buildTaskCardsHtml(cards = []) {
  if (!cards.length) return `<div class="hud-empty">Task completed.</div>`;
  return cards.map((c) => `
    <div class="task-card">
      ${c.title ? `<div class="task-card-title">${escapeHtml(c.title)}</div>` : ""}
      ${c.meta ? `<div class="task-card-meta">${escapeHtml(c.meta)}</div>` : ""}
      ${c.body ? `<div class="task-card-body">${escapeHtml(c.body)}</div>` : ""}
      ${c.url ? `<div style="margin-top:6px;"><a class="task-link" href="${escapeHtml(c.url)}" target="_blank" rel="noopener">Open Link ↗</a></div>` : ""}
      ${c.image ? `<img class="task-img" src="${escapeHtml(c.image)}" alt="" />` : ""}
    </div>`).join("");
}

function spawnTaskWindow({ key = "task", title = "Task Output", cards = [] } = {}) {
  const grid = $("#hudGrid");
  if (!grid) return null;

  const idx = hudState.dynamicSeq++;
  const win = document.createElement("div");
  win.className = "hud-panel hud-task hud-task-window is-open";
  win.dataset.panel = `task-${key}-${idx}`;
  win.dataset.windowKey = win.dataset.panel;
  win.dataset.winIdx = String(idx);
  win.innerHTML = `
    <div class="hud-panel-head">
      <span class="hud-panel-title">${escapeHtml(title || "Task Output")}</span>
      <button class="hud-panel-close" type="button" data-close-panel title="Close window">×</button>
    </div>
    <div class="task-output-body">${buildTaskCardsHtml(cards)}</div>
  `;

  win.querySelector("[data-close-panel]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeHudPanel(win);
  });

  grid.appendChild(win);
  enableWindowInteraction(win);
  placeHudWindow(win, win.dataset.panel, idx);
  bringWindowToFront(win);
  requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  return win;
}

function buildCardsFromToolResult(tool, data, final) {
  if (!data || typeof data !== "object") {
    return [{ title: TASK_TITLES[tool] || tool, body: final?.reply || String(data || "") }];
  }
  if (Array.isArray(data.papers) && data.papers.length) {
    return data.papers.slice(0, 6).map((p) => ({
      title: p.title || "Research Paper",
      meta: [p.year, p.source || p.venue, p.citations != null ? `${p.citations} citations` : ""].filter(Boolean).join(" · "),
      body: p.abstract ? `${String(p.abstract).slice(0, 220)}…` : "",
      url: p.url || p.pdfUrl || (p.doi ? `https://doi.org/${p.doi}` : ""),
    }));
  }
  if (Array.isArray(data.news) && data.news.length) {
    return data.news.slice(0, 6).map((n) => ({
      title: n.title || "Headline",
      meta: [n.source, n.publishedAt].filter(Boolean).join(" · "),
      body: n.description || "",
      url: n.url || "",
    }));
  }
  if (Array.isArray(data.memories) && data.memories.length) {
    return data.memories.map((m) => ({
      title: String(m.type || "Memory").toUpperCase(),
      meta: m.when || "",
      body: m.text || "",
    }));
  }
  if (Array.isArray(data.projects)) {
    return data.projects.map((p) => ({
      title: p.name || p,
      meta: p.branch ? `Branch: ${p.branch}` : "",
      body: p.path || "",
    }));
  }
  if (data.weather) {
    const w = data.weather;
    return [{
      title: w.location || "Weather Report",
      meta: w.condition || "",
      body: w.summary || JSON.stringify(w, null, 2),
    }];
  }
  if (data.diagramPath || data.svgPath || data.imagePath || final?.imagePath) {
    const img = data.diagramPath || data.imagePath || final?.imagePath;
    return [{
      title: TASK_TITLES[tool] || "Visual Output",
      meta: data.style || "",
      body: final?.reply || data.message || "",
      image: img,
      url: img,
    }];
  }
  const summaryBody = data.briefing || data.text || data.answer || data.output || data.analysis || data.summary || data.message || final?.reply || JSON.stringify(data, null, 2);
  return [{
    title: TASK_TITLES[tool] || tool.replace(/_/g, " "),
    body: String(summaryBody).slice(0, 1200),
  }];
}

// One assistant turn over the streaming endpoint. `speakReply` is true for voice
// turns (auto re-listen) and false for typed turns (silent, fast text).
function refreshAfterActions(final) {
  const actions = final?.actions || [];
  const results = final?.toolResults || [];
  const TASK_ACTIONS = ["add_task", "complete_task", "delete_task"];
  if (actions.some((a) => TASK_ACTIONS.includes(a))) loadTasks();
  if (actions.includes("toggle_system_mode")) {
    api("/api/system/status").then((s) => updateSysModeUI(s.enabled)).catch(() => {});
  }
  if (final?.draftId) toast("Draft saved to the Studio.", "ok");

  if (!actions.length) return;

  // Open each relevant panel/task in its own independent HUD window without closing others.
  const openedTools = new Set();
  for (let i = 0; i < actions.length; i++) {
    const tool = actions[i];
    if (TOOL_PANEL_ROUTES[tool]) {
      openHudPanel(TOOL_PANEL_ROUTES[tool]);
      continue;
    }
    if (TASK_TITLES[tool] && !openedTools.has(tool)) {
      openedTools.add(tool);
      const entry = [...results].reverse().find((r) => r.tool === tool);
      const cards = buildCardsFromToolResult(tool, entry?.result, final);
      spawnTaskWindow({ key: tool, title: TASK_TITLES[tool], cards });
    }
  }
}

async function sendToAssistant(text, { speakReply = false } = {}) {
  if (hudState.busy) {
    interruptOutput();
  }
  hudState.busy = true;
  voice.interrupted = false;
  voice.abortCtrl = new AbortController();
  logChat("user", text);
  setAssistantState("thinking", "Thinking…");

  const box = $("#assistantReply");
  if (speakReply) {
    // Pure voice-to-voice turn: keep text input & reply box clear instead of typing out words.
    box?.classList.remove("show");
    if (box) box.innerHTML = "";
    startBargeInMonitor(() => interruptOutput());
  } else {
    showReply(`<div class="hud-empty">“${escapeHtml(text)}”…</div>`);
  }

  try {
    const res = await fetch("/api/assistant/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, history: hudState.history }),
      signal: voice.abortCtrl.signal,
    });
    if (!res.ok || !res.body) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let final = null;

    const handle = (ev) => {
      if (ev.phase === "ack") {
        setAssistantState("thinking", "Working…");
        if (!speakReply) showReply(`<div class="ack-note">${escapeHtml(ev.reply)}</div>`);
      } else if (ev.phase === "permission") {
        showPermissionCard(ev.approvalId, ev.summary);
      } else if (ev.phase === "error") {
        throw new Error(ev.error || "Assistant error");
      } else if (ev.phase === "final") {
        final = ev;
      }
    };

    // eslint-disable-next-line no-constant-condition
    while (true) {
      if (voice.interrupted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (line) handle(JSON.parse(line));
      }
    }
    if (voice.interrupted) return;
    if (buffer.trim()) handle(JSON.parse(buffer.trim()));

    if (!final) throw new Error("No reply");
    const reply = final.reply || (final.type === "image" ? "Here is the image." : "");

    if (final.pendingApproval) {
      showPermissionCard(final.pendingApproval.id, final.pendingApproval.summary);
    }

    if (speakReply) {
      if (final.type === "image" && final.imagePath && box) {
        box.innerHTML = "";
        const img = document.createElement("img");
        img.src = final.imagePath; img.alt = "generated";
        box.appendChild(img);
        box.classList.add("show");
      }
      logChat("assistant", reply, final.type === "image" && final.imagePath ? { imagePath: final.imagePath } : {});
      hudState.history.push({ role: "user", content: text }, { role: "assistant", content: reply });
      hudState.history = hudState.history.slice(-8);
      refreshAfterActions(final);
      await speak(reply, null, voice.abortCtrl?.signal || null);
    } else {
      box.classList.add("show");
      box.innerHTML = `<div class="reply-text"></div>`;
      setAssistantState("idle", "Idle");
      await typeOut($(".reply-text", box), reply);
      if (final.type === "image" && final.imagePath) {
        const img = document.createElement("img");
        img.src = final.imagePath; img.alt = "generated";
        box.appendChild(img);
      }
      logChat("assistant", reply, final.type === "image" && final.imagePath ? { imagePath: final.imagePath } : {});
      hudState.history.push({ role: "user", content: text }, { role: "assistant", content: reply });
      hudState.history = hudState.history.slice(-8);
      refreshAfterActions(final);
    }
  } catch (e) {
    if (e?.name === "AbortError" || voice.interrupted) {
      setAssistantState("idle", "Idle");
      return;
    }
    if (!speakReply) showReply(`<div class="hud-empty">${escapeHtml(e.message)}</div>`);
    setAssistantState("idle", "Idle");
    toast(e.message, "error");
  } finally {
    if (voice.bargeStopFn) {
      const stopBarge = voice.bargeStopFn;
      voice.bargeStopFn = null;
      stopBarge();
    }
    voice.abortCtrl = null;
    hudState.busy = false;
  }
}

// Record one always-on cycle over the persistent mic stream; silent intervals recycle
// the recorder cleanly in place without dropping the microphone or turning Cooper off.
async function recordTurn() {
  if (voice.recording || !voice.conversing) return;

  // Allow speaker reverb to settle after natural completion (skip wait on active barge-in).
  if (!voice.interrupted) {
    const sinceSpoke = Date.now() - voice.lastSpokeEndedAt;
    if (sinceSpoke < 260) {
      await new Promise((r) => setTimeout(r, 260 - sinceSpoke));
    }
  }
  voice.interrupted = false;
  if (!voice.conversing) return;

  try {
    await ensureMicStream();
  } catch (err) {
    releaseMicStream();
    if (!voice.silentStart) {
      toast("Microphone access blocked — type your request or allow mic permission", "error");
      $("#assistantInput")?.focus();
    }
    stopConversation({ clearPref: !voice.silentStart });
    return;
  }
  if (!voice.conversing) return;

  voice.recording = true;
  setAssistantState("listening", "Always On · Listening");

  const buf = new Uint8Array(voice.analyser.fftSize);
  const chunks = [];
  const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm";
  voice.recorder = new MediaRecorder(voice.stream, { mimeType: mime });
  voice.recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

  const started = Date.now();
  const calibrateUntil = started + 180;
  let noiseFloor = 0;
  let floorCount = 0;
  let speechFrames = 0;
  let lastVoice = 0;
  let sawVoice = false;
  let stopped = false;

  const finish = () => {
    if (stopped) return; stopped = true;
    cancelAnimationFrame(voice.levelRAF);
    try { voice.recorder.state !== "inactive" && voice.recorder.stop(); } catch {}
  };

  const loop = () => {
    if (stopped || !voice.conversing) return;
    voice.analyser.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
    const rms = Math.sqrt(sum / buf.length);
    setLevel(Math.min(1, rms * 4));
    const now = Date.now();

    if (now < calibrateUntil && !sawVoice) {
      noiseFloor = ((noiseFloor * floorCount) + rms) / (++floorCount);
    } else {
      const thresh = Math.max(VAD.minSpeakThresh, Math.min(noiseFloor * 2.4, 0.08));
      if (rms > thresh) {
        speechFrames++;
        lastVoice = now;
        if (speechFrames >= VAD.minSpeechFrames) sawVoice = true;
      } else if (!sawVoice) {
        speechFrames = Math.max(0, speechFrames - 1);
      }
    }

    const silentFor = now - (lastVoice || started);
    if (sawVoice && silentFor > VAD.silenceMs) return finish();           // end of utterance
    if (!sawVoice && now - started > VAD.idleRecycleMs) return finish();  // recycle silent buffer (stay ON!)
    if (now - started > VAD.maxTurnMs) return finish();                   // hard cap
    voice.levelRAF = requestAnimationFrame(loop);
  };

  voice.recorder.onstop = async () => {
    voice.recording = false;
    setLevel(0);
    if (!voice.conversing) {
      releaseMicStream();
      setAssistantState("idle", "Idle");
      return;
    }

    const blob = new Blob(chunks, { type: "audio/webm" });
    if (!sawVoice || blob.size < 3200) {
      // Quiet period: silently recycle recorder on the open stream and stay listening.
      queueMicrotask(() => { if (voice.conversing) recordTurn(); });
      return;
    }

    setAssistantState("thinking", "Transcribing…");
    try {
      const b64 = await blobToBase64(blob);
      const langCode = /urdu/i.test(hudState.assistantLanguage) ? "ur" : "en";
      const { text } = await api("/api/assistant/transcribe", {
        method: "POST",
        body: { audio: b64, format: "webm", language: langCode },
      });
      const said = (text || "").trim();
      if (!said) {
        if (voice.conversing) recordTurn();
        return;
      }

      if (MIC_OFF_RE.test(said)) {
        stopConversation({ clearPref: true });
        return;
      }
      if (STOP_COMMAND_RE.test(said)) {
        // Stop spoken output if any, stay Always-On listening cleanly.
        interruptOutput({ markInterrupted: false });
        if (voice.conversing) recordTurn();
        return;
      }

      // Spoken approval handling if a permission prompt is pending (English + Urdu)
      if (hudState.activeApprovalId) {
        if (/^\s*(yes|allow|approve|proceed|confirm|send it|do it|go ahead|sure|ok|okay|ہاں|جی|بھیج دو|بھیجو|کرو|کر دو|ٹھیک ہے)\b/i.test(said)) {
          await approvePendingAction();
          if (voice.conversing) recordTurn();
          return;
        }
        if (/^\s*(no|deny|don'?t|cancel|nevermind|stop|نہیں|منسوخ|رکو|مت کرو)\b/i.test(said)) {
          await denyPendingAction();
          if (voice.conversing) recordTurn();
          return;
        }
      }

      // Direct voice-to-voice dispatch (do not overwrite the text input box with spoken words)
      await sendToAssistant(said, { speakReply: true });
      if (voice.conversing) recordTurn();
    } catch (e) {
      toast(e.message, "error");
      await new Promise((r) => setTimeout(r, 1200));
      if (voice.conversing) recordTurn();
    }
  };

  voice.recorder.start();
  voice.levelRAF = requestAnimationFrame(loop);
}

function startConversation({ silentFail = false } = {}) {
  if (voice.conversing) return;
  voice.conversing = true;
  voice.silentStart = silentFail;
  voice.interrupted = false;
  try { localStorage.setItem(ALWAYS_ON_KEY, "true"); } catch {}
  recordTurn();
}

function stopConversation({ clearPref = true } = {}) {
  voice.conversing = false;
  if (clearPref) {
    try { localStorage.setItem(ALWAYS_ON_KEY, "false"); } catch {}
  }
  interruptOutput({ markInterrupted: true });
  if (voice.recording) { try { voice.recorder.stop(); } catch {} }
  releaseMicStream();
  setLevel(0);
  setAssistantState("idle", "Idle");
}

function interruptActiveResponse() {
  if (hudState.busy || voice.activeAudio || window.speechSynthesis?.speaking) {
    interruptOutput({ markInterrupted: true });
    if (voice.conversing && !voice.recording) {
      setAssistantState("listening", "Always On · Listening");
    }
  } else if (voice.conversing || voice.recording) {
    stopConversation();
  }
}

$("#hudStopBtn")?.addEventListener("click", interruptActiveResponse);
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && (hudState.busy || voice.activeAudio || window.speechSynthesis?.speaking)) {
    interruptActiveResponse();
  }
});

// Tap globe toggles Always-On Voice ON ↔ OFF.
window.addEventListener("globe:click", () => {
  if (voice.conversing || voice.recording) stopConversation();
  else startConversation();
});

// Typed input is a one-shot, silent turn (fast text, no speech, no re-listen).
function submitTyped() {
  const input = $("#assistantInput");
  const v = input.value.trim();
  if (!v || hudState.busy) return;
  input.value = "";
  sendToAssistant(v, { speakReply: false });
}
$("#assistantSend")?.addEventListener("click", submitTyped);
$("#assistantInput")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") submitTyped();
});

// ── Chat history (pill + panel) ──────────────────────────────────
function renderChatHistory() {
  const pill = $("#chatHistoryPill");
  const count = hudState.chatLog.length;
  if (pill) {
    pill.classList.toggle("hidden", count === 0);
    pill.textContent = `⌃ Chat history · ${count}`;
  }
  const list = $("#chatHistoryList");
  if (!list) return;
  if (!count) {
    list.innerHTML = `<div class="hud-empty">No messages yet.</div>`;
    return;
  }
  list.innerHTML = hudState.chatLog.map((m) => `
    <div class="chat-msg ${m.role}">
      <div class="chat-msg-role">${m.role === "user" ? "You" : "Jarvis"}</div>
      <div class="chat-msg-text">${escapeHtml(m.content)}</div>
      ${m.imagePath ? `<img class="chat-msg-img" src="${escapeHtml(m.imagePath)}" alt="" />` : ""}
    </div>`).join("");
  list.scrollTop = list.scrollHeight;
}

function toggleChatHistory(show) {
  const panel = $("#chatHistoryPanel");
  if (!panel) return;
  const open = show ?? panel.classList.contains("hidden");
  panel.classList.toggle("hidden", !open);
  if (open) renderChatHistory();
}

$("#chatHistoryPill")?.addEventListener("click", () => toggleChatHistory());
$("#chatHistoryClose")?.addEventListener("click", () => toggleChatHistory(false));
$("#chatHistoryClear")?.addEventListener("click", () => {
  hudState.chatLog = [];
  hudState.history = [];
  persistChatLog();
  renderChatHistory();
});

// ── Proactive Autonomous Briefing ────────────────────────────────
let currentBriefing = null;

async function loadBriefing() {
  try {
    const b = await api("/api/briefings/latest?type=morning");
    if (!b || !b.text) return;
    currentBriefing = b;
    const banner = $("#briefingBanner");
    const titleEl = $("#briefingBadge");
    const snippetEl = $("#briefingSnippet");
    const audioEl = $("#briefingAudioEl");

    if (titleEl) titleEl.textContent = b.type === "evening" ? "Evening Briefing Ready" : "Morning Briefing Ready";
    if (snippetEl) snippetEl.textContent = b.text.slice(0, 180) + "...";
    if (audioEl && b.audio_path) audioEl.src = b.audio_path;

    if (!b.played) {
      banner?.classList.remove("hidden");
    }
  } catch {
    // Briefing endpoint not ready or empty
  }
}

$("#briefingPlayBtn")?.addEventListener("click", async () => {
  const audioEl = $("#briefingAudioEl");
  const playBtn = $("#briefingPlayBtn");
  if (audioEl && audioEl.src && !audioEl.paused) {
    audioEl.pause();
    playBtn.textContent = "▶ Resume Briefing";
    return;
  }
  if (audioEl && audioEl.src) {
    try {
      await audioEl.play();
      playBtn.textContent = "⏸ Pause Briefing";
      audioEl.onended = () => {
        playBtn.textContent = "▶ Replay Briefing";
        if (currentBriefing?.id) api(`/api/briefings/${currentBriefing.id}/played`, { method: "POST" }).catch(() => {});
      };
      return;
    } catch { /* Audio playback was blocked, try synthesizing */ }
  }
  if (currentBriefing?.text) {
    try {
      toast("Synthesizing audio briefing...", "info");
      const r = await api("/api/assistant/speak", { method: "POST", body: { text: currentBriefing.text.slice(0, 1500) } });
      const b64 = r?.audio || r?.b64;
      if (b64 && audioEl) {
        audioEl.src = `data:audio/mp3;base64,${b64}`;
        await audioEl.play();
        playBtn.textContent = "⏸ Pause Briefing";
        audioEl.onended = () => {
          playBtn.textContent = "▶ Replay Briefing";
          if (currentBriefing?.id) api(`/api/briefings/${currentBriefing.id}/played`, { method: "POST" }).catch(() => {});
        };
        return;
      }
    } catch (err) {
      if ("speechSynthesis" in window) {
        toast("Playing briefing via browser voice...", "info");
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(currentBriefing.text.slice(0, 1500));
        playBtn.textContent = "⏸ Playing (Browser)";
        u.onend = u.onerror = () => { playBtn.textContent = "▶ Replay Briefing"; };
        window.speechSynthesis.speak(u);
        return;
      }
      toast(err.message, "error");
    }
  }
});

$("#briefingRefreshBtn")?.addEventListener("click", async () => {
  try {
    toast("Generating fresh briefing...", "info");
    $("#briefingSnippet").textContent = "Generating your personalized briefing...";
    const b = await api("/api/briefings/generate", { method: "POST", body: { type: "morning", generateAudio: true } });
    currentBriefing = b;
    $("#briefingSnippet").textContent = b.text.slice(0, 180) + "...";
    if ($("#briefingAudioEl") && b.audio_path) $("#briefingAudioEl").src = b.audio_path;
    $("#briefingBanner")?.classList.remove("hidden");
    toast("Briefing ready!", "success");
  } catch (err) { toast(err.message, "error"); }
});

$("#briefingDismissBtn")?.addEventListener("click", () => {
  $("#briefingBanner")?.classList.add("hidden");
  if (currentBriefing?.id) api(`/api/briefings/${currentBriefing.id}/played`, { method: "POST" }).catch(() => {});
  const audioEl = $("#briefingAudioEl");
  if (audioEl && !audioEl.paused) audioEl.pause();
});

// ── Quick Action Chips ──────────────────────────────────────────
$$(".quick-chips .chip-btn[data-prompt]").forEach((b) => {
  b.addEventListener("click", () => {
    const prompt = b.dataset.prompt;
    if (!prompt) return;
    const input = $("#assistantInput");
    if (input) input.value = prompt;
    sendToAssistant(prompt, { speakReply: false });
  });
});

// ── Dashboard Quick Voice & Language Controls ────────────────────
function syncHudLangBtn(lang = "English") {
  hudState.assistantLanguage = lang || "English";
  const btn = $("#hudLangBtn");
  if (!btn) return;
  const isUr = /urdu/i.test(hudState.assistantLanguage);
  btn.textContent = isUr ? "UR" : "EN";
  btn.classList.toggle("is-urdu", isUr);
}

$("#hudLangBtn")?.addEventListener("click", async () => {
  const next = /urdu/i.test(hudState.assistantLanguage) ? "English" : "Urdu";
  syncHudLangBtn(next);
  try {
    await api("/api/settings", { method: "PUT", body: { assistant_language: next } });
    toast(`Language: ${next}`, "success");
  } catch (err) {
    toast(err.message, "error");
  }
});

function syncHudVoiceSelect(voiceCfg = {}) {
  const sel = $("#hudVoiceSelect");
  if (!sel || typeof matchVoicePresetKey !== "function") return;
  const key = matchVoicePresetKey(voiceCfg);
  if (key && [...sel.options].some((o) => o.value === key)) {
    sel.value = key;
  }
}

$("#hudVoiceSelect")?.addEventListener("change", async (e) => {
  const cfg = typeof VOICE_PRESETS !== "undefined" ? VOICE_PRESETS[e.target.value] : null;
  if (!cfg) return;
  hudState.ttsProvider = cfg.provider;
  hudState.ttsVoice = cfg.voice || "";
  hudState.lastTtsWarning = "";
  const body = { tts_provider: cfg.provider, tts_model: cfg.model, tts_voice: cfg.voice };
  if (cfg.lang) {
    body.assistant_language = cfg.lang;
    syncHudLangBtn(cfg.lang);
  }
  try {
    await api("/api/settings", { method: "PUT", body });
    toast(`Voice: ${cfg.label} (${cfg.lang || hudState.assistantLanguage})`, "success");
  } catch (err) {
    toast(err.message, "error");
  }
});

// ── Aggregate load (called by app.js showView('home')) ───────────
async function loadDashboard() {
  try {
    const d = await api(`/api/dashboard?range=${hudState.range}`);
    if (d.voice?.tts_provider) hudState.ttsProvider = d.voice.tts_provider;
    if (d.voice?.tts_voice !== undefined) hudState.ttsVoice = d.voice.tts_voice;
    syncHudLangBtn(d.voice?.assistant_language || "English");
    syncHudVoiceSelect(d.voice);
    hudState.gmailConnected = Boolean(d.gmail?.connected);
    hudState.gmailConfigured = Boolean(d.gmail?.configured);
    hudState.canSendMail = Boolean(d.mailCapabilities?.canSend || d.gmail?.canSend);
    updateSyncButtons();
    renderExpenses(d.expenses);
    renderMail(d.mail);
    renderTasks(d.tasks);
    loadBriefing();
    if (d.gmail?.connected) {
      api("/api/mail?fresh=1").then((freshMail) => {
        if (Array.isArray(freshMail) && freshMail.length) renderMail(freshMail);
      }).catch(() => {});
    }
    api("/api/system/status").then((s) => updateSysModeUI(s.enabled)).catch(() => {});
  } catch (e) {
    // Fall back to independent loads so one failure doesn't blank the HUD.
    loadExpenses(); loadTasks(); loadBriefing();
    api("/api/system/status").then((s) => updateSysModeUI(s.enabled)).catch(() => {});
  }
}

window.HUD = {
  load: loadDashboard,
  loadBriefing,
  openCompose,
  setActivePanel: setActiveHudPanel,
  openPanel: openHudPanel,
  closePanel: closeHudPanel,
  closeTopWindow: closeTopHudWindow,
  bringToFront: bringWindowToFront,
  resetPanelPosition,
  spawnTaskWindow,
};

// Restore prior conversation so it survives reloads, and show the pill.
loadChatLog();
renderChatHistory();

// app.js runs showView("home") before this script defines window.HUD, so the
// first load is skipped there — trigger it here once the HUD is wired.
if (document.body.classList.contains("hud-mode")) loadDashboard();

// Auto-resume Always-On listening across refreshes when user kept Always-On active.
try {
  if (localStorage.getItem(ALWAYS_ON_KEY) === "true") {
    startConversation({ silentFail: true });
  }
} catch {}
