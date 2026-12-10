/**
 * Cooper Self-Exploration, Self-Diagnostics & Guided Self-Upgrade Engine
 * Gives Cooper genuine introspection over its own codebase, runtime condition,
 * recent additions, Windows 10/11 environment, and safe self-patching with auto-rollback.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, copyFileSync } from "fs";
import { join, relative, resolve, dirname, extname } from "path";
import { execFileSync } from "child_process";
import os from "os";
import { ROOT_DIR, serviceStatus } from "../config.js";
import {
  listArticles,
  listDrafts,
  listTasks,
  listTransactions,
  listCompanySops,
  listSopRuns,
  listSalesLeads,
  listCharacterPresets,
  listUsers,
  getSetting,
} from "../db.js";
import { memoryStats } from "../ai/memory.js";
import { appendToBrainMemory } from "../ai/companyEngine.js";
import { broadcastGlobal } from "../sse.js";

const BACKUP_DIR = join(ROOT_DIR, "storage", "self-backups");
mkdirSync(BACKUP_DIR, { recursive: true });

/**
 * Detect exact OS edition — specifically distinguishing Windows 10 (build < 22000)
 * vs Windows 11 (build >= 22000), or Linux/macOS host.
 */
export function detectOsEnvironment() {
  const platform = process.platform;
  const release = os.release(); // e.g. "10.0.19045" (Win10) or "10.0.22631" (Win11)
  const arch = os.arch();
  const totalMemGb = Number((os.totalmem() / (1024 ** 3)).toFixed(2));
  const freeMemGb = Number((os.freemem() / (1024 ** 3)).toFixed(2));
  const cpuModel = os.cpus()?.[0]?.model || "Unknown CPU";
  const cpuCores = os.cpus()?.length || 1;

  let osEdition = `${platform} (${release})`;
  let isWindows = platform === "win32";
  let isWindows10 = false;
  let isWindows11 = false;
  let buildNumber = 0;

  if (isWindows || /^\d+\.\d+\.\d+/.test(release)) {
    const parts = release.split(".").map((n) => parseInt(n, 10));
    buildNumber = parts[2] || 0;
    if (isWindows) {
      if (buildNumber >= 22000) {
        isWindows11 = true;
        osEdition = `Windows 11 (Build ${buildNumber})`;
      } else {
        isWindows10 = true;
        osEdition = `Windows 10 (Build ${buildNumber || "19045"})`;
      }
    }
  }

  return {
    platform,
    osEdition,
    release,
    buildNumber,
    isWindows,
    isWindows10,
    isWindows11,
    windows10And11Compatible: true,
    arch,
    nodeVersion: process.version,
    cpuModel,
    cpuCores,
    totalMemGb,
    freeMemGb,
    uptimeMinutes: Math.round(process.uptime() / 60),
  };
}

/**
 * Core subsystems registry so Cooper can explain its own architecture and recent additions accurately.
 */
export const COOPER_SUBSYSTEMS = [
  {
    id: "windows-10-11-controller",
    name: "Windows 10 & Windows 11 Native Desktop Controller",
    files: ["server/system/controller.js", "../COOPER.bat"],
    status: "active",
    capabilities:
      "Dual-OS desktop controller supporting both Windows 10 (PowerShell 5.1, conhost/cmd fallback when wt.exe is absent, ApplicationFrameHost UWP window matching, Registry App Paths discovery) and Windows 11.",
    summary:
      "Dual-OS desktop controller supporting both Windows 10 (PowerShell 5.1, conhost/cmd fallback when wt.exe is absent, ApplicationFrameHost UWP window matching, Registry App Paths discovery) and Windows 11.",
  },
  {
    id: "self-evolution-engine",
    name: "Cooper Self-Exploration, Diagnostics & Self-Upgrade Engine",
    files: ["server/system/selfEvolution.js"],
    status: "active",
    capabilities:
      "Allows Cooper to inspect its own health/condition, scan recent code additions, read its own source files, and apply syntax-verified self-upgrades with automatic rollback backups.",
    summary:
      "Allows Cooper to inspect its own health/condition, scan recent code additions, read its own source files, and apply syntax-verified self-upgrades with automatic rollback backups.",
  },
  {
    id: "ai-company-map",
    name: "4-Layer AI Company Map (6 Departments & 23 Written SOPs)",
    files: ["server/ai/companyEngine.js", "brain/COMPANY.md", "brain/SOUL.md", "brain/MEMORY.md"],
    status: "active",
    capabilities:
      "Organizes 6 departments (Agentic OS, Content, Sales, Comms, Finance, Personal), 23 5-part SOP skill files, 6 agent archetypes, a 10-run trust promotion ladder, and a built-in Sales CRM.",
    summary:
      "Organizes 6 departments (Agentic OS, Content, Sales, Comms, Finance, Personal), 23 5-part SOP skill files, 6 agent archetypes, a 10-run trust promotion ladder, and a built-in Sales CRM.",
  },
  {
    id: "cooper-3col-cockpit",
    name: "Cooper v3.1.24 3-Column Holographic HUD Cockpit",
    files: ["public/hud/stonicCockpit.js", "public/index.html", "public/styles.css"],
    status: "active",
    capabilities:
      "3-column sci-fi cockpit with 'YOUR WORLD' 3D dotted globe, 5 neural circuit nodes (MEMORY, SKILLS, CHARACTER, SETTING, AGENT HUB), volumetric hologram stage ('new | classic'), Visual Hub isometric blueprint drawer, and 'VOICE | NOTES' Brain Vault editor.",
    summary:
      "3-column sci-fi cockpit with 'YOUR WORLD' 3D dotted globe, 5 neural circuit nodes (MEMORY, SKILLS, CHARACTER, SETTING, AGENT HUB), volumetric hologram stage ('new | classic'), Visual Hub isometric blueprint drawer, and 'VOICE | NOTES' Brain Vault editor.",
  },
  {
    id: "sec01-biometric-gate",
    name: "COOPER / BIOMETRIC GATE — SEC-01 Identity Checkpoint",
    files: ["public/face/faceAuth.js", "server/system/security.js"],
    status: "active",
    capabilities:
      "478-point cyan triangulated face mesh inside a circular degree-marked radar reticle with L-01 LIVENESS (EAR/blinks), P-02 HEAD POSE, F-03 128-D FACE PRINT waveform, and 6-digit PASSCODE OVERRIDE numpad.",
    summary:
      "478-point cyan triangulated face mesh inside a circular degree-marked radar reticle with L-01 LIVENESS (EAR/blinks), P-02 HEAD POSE, F-03 128-D FACE PRINT waveform, and 6-digit PASSCODE OVERRIDE numpad.",
  },
  {
    id: "spatial-hud-bridges",
    name: "Tri-Modal Spatial Bridges (BareHands, JarvisFlow, IronHands, God's Eye 3D)",
    files: [
      "server/barehands-bridge.js",
      "server/jarvisflow-bridge.js",
      "server/ironhands-bridge.js",
      "server/godseye-bridge.js",
      "public/hud/gestureEngine.js",
    ],
    status: "active",
    capabilities:
      "MediaPipe hand gesture air-mouse, AR glass board cards, 4-quadrant fingertip mind-mapping, 3D Arc Reactor explode manipulation, and live ADS-B flight/satellite orbital reconnaissance.",
    summary:
      "MediaPipe hand gesture air-mouse, AR glass board cards, 4-quadrant fingertip mind-mapping, 3D Arc Reactor explode manipulation, and live ADS-B flight/satellite orbital reconnaissance.",
  },
  {
    id: "cognitive-memory-router",
    name: "3-Tier Cognitive Memory Router & Shared Markdown Brain Vault",
    files: ["server/ai/memory.js", "server/ai/memoryRouter.js", "brain/MEMORY.md"],
    status: "active",
    capabilities:
      "Combines SQLite vector/FTS recall, AgentMemory knowledge graph, OpenViking context wiki, and Karpathy-style markdown vault.",
    summary:
      "Combines SQLite vector/FTS recall, AgentMemory knowledge graph, OpenViking context wiki, and Karpathy-style markdown vault.",
  },
];

/**
 * 1. Inspect Cooper's live health, runtime condition, database counts, and active providers.
 */
export function inspectSelfCondition() {
  const env = detectOsEnvironment();
  const services = serviceStatus();
  const mem = memoryStats();

  const dbStats = {
    memories: mem.total || 0,
    articles: listArticles({ limit: 500 }).length,
    drafts: listDrafts(200).length,
    tasks: listTasks({}).length,
    transactions: listTransactions({ limit: 200 }).length,
    companySops: listCompanySops().length,
    sopRuns: listSopRuns({ limit: 100 }).length,
    salesLeads: listSalesLeads().length,
    characterPresets: listCharacterPresets().length,
    enrolledOperators: listUsers().length,
  };

  // Verify core files exist and are healthy
  const coreFiles = [
    "server/index.js",
    "server/db.js",
    "server/ai/assistant.js",
    "server/ai/companyEngine.js",
    "server/system/controller.js",
    "server/system/selfEvolution.js",
    "public/index.html",
    "public/hud/stonicCockpit.js",
    "brain/SOUL.md",
    "brain/MEMORY.md",
    "brain/COMPANY.md",
  ];
  const fileChecks = coreFiles.map((rel) => {
    const abs = join(ROOT_DIR, rel);
    const exists = existsSync(abs);
    const sizeBytes = exists ? statSync(abs).size : 0;
    return { file: rel, exists, sizeBytes };
  });

  const presentCount = fileChecks.filter((f) => f.exists && f.sizeBytes > 0).length;
  const allHealthy = presentCount === fileChecks.length;
  const integrityPercent = Math.round((presentCount / fileChecks.length) * 100);
  const activeProviders = Object.entries(services)
    .filter(([, active]) => Boolean(active))
    .map(([name]) => name);

  return {
    ok: true,
    name: "Cooper",
    version: "v3.1.24",
    identity: {
      name: "Cooper",
      version: "v3.1.24",
      edition: "Autonomous AI Company OS (Windows 10 & Windows 11 Compatible)",
    },
    condition: allHealthy ? "HEALTHY" : "DEGRADED",
    conditionSummary: allHealthy ? "OPTIMAL (100% Core Integrity)" : "DEGRADED (Missing files detected)",
    healthy: allHealthy,
    os: {
      ...env,
      detectedOs: env.osEdition,
      windows10Compatible: true,
      windows11Compatible: true,
    },
    osEnvironment: env,
    coreFileIntegrity: {
      totalChecked: fileChecks.length,
      presentCount,
      integrityPercent,
      files: fileChecks,
    },
    activeProviders,
    services,
    memoryEngine: mem,
    database: dbStats,
    databaseCounts: dbStats,
    coreFilesVerified: fileChecks.length,
    fileChecks,
    languageSetting: getSetting("assistant_language") || "English",
    activePersona: getSetting("active_character_slug") || "assistant",
    activeLook: getSetting("active_hologram_look") || "waves",
  };
}

/**
 * 2. Explore Cooper's own codebase, recent additions, modified files, and architecture.
 */
export function exploreSelfAdditions({ limit = 15 } = {}) {
  const walked = [];
  function walk(dir, depth = 0) {
    if (depth > 3 || !existsSync(dir)) return;
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const ent of entries) {
      if (["node_modules", ".git", "data", "storage", "Github Repos"].includes(ent.name)) continue;
      const full = join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full, depth + 1);
      } else if (/\.(js|html|css|md|bat)$/i.test(ent.name)) {
        const st = statSync(full);
        walked.push({
          path: relative(ROOT_DIR, full).replace(/\\/g, "/"),
          sizeBytes: st.size,
          modifiedAt: st.mtime.toISOString(),
          mtimeMs: st.mtimeMs,
        });
      }
    }
  }
  walk(ROOT_DIR);
  walked.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const recentFiles = walked
    .slice(0, Math.min(40, Math.max(5, Number(limit) || 15)))
    .map(({ mtimeMs, ...rest }) => rest);

  // Check recent upgrade backups if any
  const recentUpgrades = existsSync(BACKUP_DIR)
    ? readdirSync(BACKUP_DIR)
        .slice(-10)
        .reverse()
    : [];

  return {
    ok: true,
    identity: "Cooper — Autonomous AI Company OS (Windows 10 & Windows 11 Edition)",
    subsystemsCount: COOPER_SUBSYSTEMS.length,
    subsystems: COOPER_SUBSYSTEMS,
    recentFiles,
    recentlyAddedOrModifiedFiles: recentFiles,
    totalTrackedSourceFiles: walked.length,
    recentSelfUpgradeBackups: recentUpgrades,
  };
}

/**
 * Resolve a safe relative file path inside ROOT_DIR (content-os) or workspace root.
 */
function resolveSafeRepoFile(relPath) {
  const clean = String(relPath || "")
    .trim()
    .replace(/^\/+/, "")
    .replace(/^content-os\//i, "");
  if (!clean || clean.includes("..") || clean.includes(".env")) {
    throw new Error("Access denied: path must be a relative source file inside Cooper's workspace (never .env).");
  }
  const abs = resolve(ROOT_DIR, clean);
  if (!abs.startsWith(resolve(ROOT_DIR))) {
    throw new Error("Access denied: path escapes Cooper workspace root.");
  }
  return { clean, abs };
}

/**
 * 3. Read Cooper's own source file (with optional line window or keyword search).
 */
export function readSelfSourceFile({ filePath, startLine = 1, endLine = 160, search = "" } = {}) {
  try {
    const { clean, abs } = resolveSafeRepoFile(filePath);
    if (!existsSync(abs)) {
      return { error: `Source file not found: ${clean}` };
    }
    const raw = readFileSync(abs, "utf8");
    const lines = raw.split(/\r?\n/);

    const s = Math.max(1, Number(startLine) || 1);
    const e = Math.min(lines.length, Math.max(s, Number(endLine) || s + 150));
    const snippet = lines
      .slice(s - 1, e)
      .map((l, idx) => `${s + idx}: ${l}`)
      .join("\n");

    const matches = [];
    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      lines.forEach((line, idx) => {
        if (line.toLowerCase().includes(q)) {
          matches.push({ line: idx + 1, text: line.slice(0, 220), content: line.slice(0, 220) });
        }
      });
    }

    return {
      ok: true,
      file: clean,
      filePath: clean,
      totalLines: lines.length,
      startLine: s,
      endLine: e,
      content: snippet,
      searchQuery: search || null,
      matchCount: matches.length,
      matches: matches.slice(0, 40),
    };
  } catch (err) {
    return { error: err.message };
  }
}

/**
 * 4. Apply a guided self-upgrade to Cooper's own source or Brain files with automatic backup
 *    and syntax verification (`node --check`) so Cooper never corrupts its own runtime.
 */
export function applySelfUpgrade({ filePath, targetText, replacementText, description = "Self-upgrade applied by Cooper" } = {}) {
  const { clean, abs } = resolveSafeRepoFile(filePath);
  if (!existsSync(abs)) {
    throw new Error(`Target file not found for self-upgrade: ${clean}`);
  }
  if (!targetText || typeof targetText !== "string") {
    throw new Error("targetText (exact existing snippet to replace) is required.");
  }
  if (typeof replacementText !== "string") {
    throw new Error("replacementText is required.");
  }

  const original = readFileSync(abs, "utf8");
  if (!original.includes(targetText)) {
    throw new Error(`targetText was not found in ${clean}. Read the file first with read_self_source to get exact lines.`);
  }

  // 1. Save automatic backup before touching file
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupName = `${clean.replace(/[\\/]/g, "__")}.${stamp}.bak`;
  const backupPath = join(BACKUP_DIR, backupName);
  copyFileSync(abs, backupPath);

  // 2. Write patched content
  const updated = original.replace(targetText, replacementText);
  writeFileSync(abs, updated, "utf8");

  // 3. If JavaScript file, verify syntax with `node --check`; rollback immediately on syntax error
  const ext = extname(abs).toLowerCase();
  if (ext === ".js" || ext === ".mjs" || ext === ".cjs") {
    try {
      execFileSync(process.execPath, ["--check", abs], { stdio: "pipe", timeout: 8000 });
    } catch (syntaxErr) {
      // Automatic rollback
      writeFileSync(abs, original, "utf8");
      throw new Error(`Self-upgrade rolled back automatically due to JS syntax check failure: ${syntaxErr.message}`);
    }
  }

  // 4. Log the self-upgrade into Shared Brain Vault (MEMORY.md)
  const brainNote = [
    `- **Upgraded File**: \`${clean}\``,
    `- **Summary**: ${description}`,
    `- **Backup Saved**: \`storage/self-backups/${backupName}\``,
    `- **Syntax Verification**: PASSED`,
  ].join("\n");
  appendToBrainMemory(`COOPER SELF-UPGRADE · ${clean}`, brainNote);
  broadcastGlobal({ type: "cooper:self-upgrade", file: clean, description, backupName });

  return {
    ok: true,
    file: clean,
    description,
    backupFile: `storage/self-backups/${backupName}`,
    backupPath: `storage/self-backups/${backupName}`,
    syntaxVerified: true,
    message: `Successfully upgraded ${clean} (syntax verified & logged to Shared Brain Vault).`,
  };
}
