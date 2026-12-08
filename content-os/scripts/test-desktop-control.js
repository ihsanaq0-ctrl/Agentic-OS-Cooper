import assert from "assert";
import { selectToolsForQuery, askAssistant } from "../server/ai/assistant.js";
import { windowControl, launchSoftware, typeText } from "../server/system/controller.js";
import { chatWithTools, assistantFastModel } from "../server/ai/openrouter.js";
import { getSetting, setSetting } from "../server/db.js";

async function main() {
  console.log("=== 1. Tool Selection Routing Checks ===");
  const t1 = selectToolsForQuery("browser ko minimize karo").map((t) => t.function.name);
  assert(t1.includes("window_control"), "window_control missing from core tools");
  assert(t1.includes("browser_control"), "browser_control missing from core tools");
  assert(t1.includes("type_text"), "type_text missing from core tools");
  assert(!t1.includes("run_browser_task"), "minimize browser should NOT load heavy run_browser_task");

  const t2 = selectToolsForQuery("new tab open karo chrome me").map((t) => t.function.name);
  assert(!t2.includes("run_browser_task"), "simple new tab should NOT load heavy run_browser_task");

  const t3 = selectToolsForQuery("click submit button and fill form on localhost:5173").map((t) => t.function.name);
  assert(t3.includes("run_browser_task"), "complex UI automation SHOULD load run_browser_task");
  console.log("  OK: selectToolsForQuery verified");

  console.log("=== 2. Fail-Closed Nonexistent Window & App Checks ===");
  let winRejected = false;
  try {
    await windowControl("minimize", "nonexistent_app_xyz_999");
  } catch (e) {
    winRejected = /no (visible|matching) window/i.test(e.message);
  }
  assert(winRejected, "windowControl must throw when target window does not exist");

  let launchRejected = false;
  try {
    await launchSoftware("nonexistent_app_xyz_999");
  } catch (e) {
    launchRejected = /failed to launch/i.test(e.message);
  }
  assert(launchRejected, "launchSoftware must reject for nonexistent executables");
  console.log("  OK: Fail-closed checks verified");

  console.log("=== 3. Live Win32 Notepad Launch + Clipboard UTF-8 Type + Minimize/Close ===");
  const typeRes = await typeText({
    text: "Cooper Verification — ہیلو ورلڈ!",
    app: "notepad",
    launchIfClosed: true,
    pressEnter: false,
  });
  assert(typeRes.success === true, "typeText must return success=true");
  const minRes = await windowControl("minimize", "notepad");
  assert(minRes.success === true, "windowControl minimize notepad must succeed");
  await new Promise((r) => setTimeout(r, 250));
  const closeRes = await windowControl("close", "notepad");
  assert(closeRes.success === true, "windowControl close notepad must succeed");
  console.log("  OK: Live Notepad launch + UTF-8/Urdu type + minimize + close verified");

  console.log("=== 4. Live LLM Tool Routing Verification (EN / Roman Urdu / Urdu) ===");
  const model = assistantFastModel();
  const sys = "You are Cooper, Windows 11 AI assistant. Invoke the exact requested tool immediately without hallucinating completion.";
  const cases = [
    { q: "youtube pr pasoori song play karo", expected: ["play_youtube", "browser_control"] },
    { q: "open a new tab in chrome", expected: ["browser_control", "open_browser"] },
    { q: "browser me google pe today cricket news search karo", expected: ["browser_control", "open_browser"] },
    { q: "browser ko minimize karo", expected: ["window_control"] },
    { q: "notepad open karo or hello world type karo", expected: ["type_text", "launch_software"] },
    { q: "براؤزر منیمائز کر دو", expected: ["window_control"] },
  ];

  for (const c of cases) {
    const tools = selectToolsForQuery(c.q, []);
    const msg = await chatWithTools(
      [{ role: "system", content: sys }, { role: "user", content: c.q }],
      tools,
      { model, temperature: 0.2 }
    );
    const called = (msg.tool_calls || []).map((x) => x.function?.name);
    const matched = called.some((n) => c.expected.includes(n));
    console.log(`  "${c.q}" -> ${JSON.stringify(called)}`);
    assert(matched, `Expected one of ${JSON.stringify(c.expected)} for "${c.q}", got ${JSON.stringify(called)} (text=${JSON.stringify(msg.content)})`);
  }

  console.log("=== 5. End-to-End Urdu Open Notepad + Type Verification ===");
  const prevLang = getSetting("assistant_language");
  try {
    const res = await askAssistant("نوٹ پیڈ کھولو اور ہیلو ورلڈ لکھو", []);
    console.log("  actions:", JSON.stringify(res.actions), "| reply:", JSON.stringify(res.reply));
    assert(res.actions.includes("type_text"), `Expected type_text to execute end-to-end, got ${JSON.stringify(res.actions)}`);
    assert(res.toolResults?.some((t) => t.tool === "type_text" && t.result?.success), "type_text tool must succeed");
  } finally {
    if (prevLang !== undefined && prevLang !== null) setSetting("assistant_language", prevLang);
    await windowControl("close", "notepad").catch(() => {});
  }

  console.log("ALL_DESKTOP_CONTROL_CHECKS_PASSED");
  process.exit(0);
}

main().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
