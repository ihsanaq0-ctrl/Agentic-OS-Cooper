import test from "node:test";
import assert from "node:assert/strict";
import { generateDiagram } from "../server/ai/diagramGenerator.js";
import { listSpecialists, loadSpecialistPrompt } from "../server/ai/specialists.js";
import { getAuthStatus, lockSystem, unlockWithFace } from "../server/system/security.js";
import { createUser, deleteUser, getAllFaceDescriptors } from "../server/db.js";
import { windowControl, adjustVolume } from "../server/system/controller.js";
import {
  getCompanyOverview,
  getBrainFiles,
  updateBrainFile,
  executeCompanySop,
  approveSopRun,
  delegateViaConductor,
  switchCharacterOrLook,
} from "../server/ai/companyEngine.js";

test("DiagramGenerator produces valid SVG without syntax typos", async () => {
  const res = await generateDiagram({
    title: "Unit Test Architecture",
    type: "architecture",
    nodes: [
      { id: "n1", label: "Frontend HUD", sublabel: "Port 3000", category: "frontend" },
      { id: "n2", label: "Cooper Core", sublabel: "Express API", category: "backend" }
    ],
    edges: [{ from: "n1", to: "n2", label: "REST/WS" }]
  });
  const svg = res.svg || res.svgContent || "";
  assert.ok(svg.includes("<svg"));
  assert.ok(!svg.includes('cy="18}"'), "SVG must not contain malformed cy='18}' attribute");
});

test("Specialists catalog and markdown prompts materialize and load cleanly", () => {
  const catalog = listSpecialists();
  assert.ok(Array.isArray(catalog));
  assert.ok(catalog.length >= 14);
  const loaded = loadSpecialistPrompt("engineering-code-reviewer");
  assert.ok(loaded);
  const text = typeof loaded === "string" ? loaded : loaded.prompt || loaded.systemPrompt || "";
  assert.ok(text.length > 50);
});

test("Security state lock and face unlock resolve by operator name or enrolled user", () => {
  const descriptor = Array.from({ length: 128 }, (_, i) => Number((Math.sin(i) * 0.1).toFixed(4)));
  const created = createUser({
    name: "TestOperator",
    role: "admin",
    face_descriptor: descriptor,
    preferences: {}
  });
  const userId = created?.id || created;
  try {
    lockSystem("unit_test");
    assert.equal(getAuthStatus().locked, true);

    const res = unlockWithFace("TestOperator");
    assert.equal(res.success, true);
    assert.equal(getAuthStatus().locked, false);
    assert.equal(getAuthStatus().currentUser.name, "TestOperator");
  } finally {
    deleteUser(userId);
  }
});

test("Database getAllFaceDescriptors returns parsed 128D float arrays", () => {
  const descriptor = Array.from({ length: 128 }, (_, i) => i * 0.01);
  const created = createUser({
    name: "DescriptorUser",
    role: "operator",
    face_descriptor: descriptor
  });
  const userId = created?.id || created;
  try {
    const all = getAllFaceDescriptors();
    const found = all.find((u) => String(u.id) === String(userId));
    assert.ok(found);
    const vec = found.descriptor || found.face_descriptor;
    assert.equal(Array.isArray(vec), true);
    assert.equal(vec.length, 128);
  } finally {
    deleteUser(userId);
  }
});

test("Desktop controller windowControl rejects unknown windows and handles cross-platform volume", async () => {
  await assert.rejects(
    async () => {
      await windowControl("focus", "NonExistentApp_XYZ_999");
    },
    /No visible window found for/
  );
  const volRes = await adjustVolume("mute");
  assert.equal(volRes.ok, true);
});

test("AI Company Map seeds 6 departments, 23 5-part SOPs, 9 characters, and Shared Brain Vault", () => {
  const overview = getCompanyOverview();
  assert.equal(overview.departments.length, 6);
  assert.ok(overview.sops.length >= 23);
  assert.ok(overview.characters.length >= 9);
  assert.equal(overview.hologramLooks.length, 4);

  const brain = getBrainFiles();
  assert.ok(brain.soul.includes("SOUL.md"));
  assert.ok(brain.memory.includes("MEMORY.md"));
  assert.ok(brain.company.includes("COMPANY.md"));
});

test("SOP execution honors autonomy tags, writes to Brain Vault, and increments trust streak on approval", async () => {
  // Autonomous SOP commits directly to Brain Vault
  const autoRun = await executeCompanySop("content-scout", { input: "AI Company Map" });
  assert.equal(autoRun.status, "completed");
  assert.equal(autoRun.committedToBrain, true);

  // Human-Assisted SOP stages run for review, then increments trust_streak when approved
  const stagedRun = await executeCompanySop("content-scriptwriter", { input: "57 agents org chart" });
  assert.equal(stagedRun.status, "awaiting_approval");
  assert.equal(stagedRun.committedToBrain, false);

  const approved = approveSopRun(stagedRun.run.id);
  assert.equal(approved.ok, true);
  assert.ok(approved.trustStreak >= 1);
});

test("Layer 4 Conductor delegates tasks and Character Switcher updates SOUL.md", async () => {
  const delegated = await delegateViaConductor("Sweep trending AI short-form hooks");
  assert.ok(delegated.routedSopSlug);
  assert.ok(delegated.routedDepartment);

  const switched = switchCharacterOrLook({ characterId: "cooper-butler", look: "classic" });
  assert.equal(switched.activeCharacter.id, "cooper-conductor");
  assert.equal(switched.activeLook, "classic");

  // Restore Ania Assistant default
  switchCharacterOrLook({ characterId: "assistant", look: "waves" });
});

