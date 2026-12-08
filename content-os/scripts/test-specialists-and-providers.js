import assert from "node:assert/strict";
import { config, serviceStatus } from "../server/config.js";
import { getProvider, specialistModel, cleanWhisperTranscript } from "../server/ai/openrouter.js";
import { pcm16ToWav } from "../server/ai/googleTts.js";
import {
  SPECIALIST_SLUGS,
  listSpecialists,
  loadSpecialistPrompt,
  buildSocialSystemPrompt,
} from "../server/ai/specialists.js";
import { runTool, selectToolsForQuery } from "../server/ai/assistant.js";

function run() {
  // 1. Verify OpenRouter base URL is never hijacked to Groq
  assert.ok(
    config.openrouterBaseUrl.includes("openrouter.ai") || Boolean(process.env.OPENROUTER_BASE_URL),
    `Unexpected openrouterBaseUrl: ${config.openrouterBaseUrl}`
  );
  assert.ok("nvidia" in serviceStatus(), "serviceStatus must include nvidia");

  // 2. Verify provider routing with temporary in-memory key checks (restored in finally)
  const saved = {
    geminiApiKey: config.geminiApiKey,
    nvidiaApiKey: config.nvidiaApiKey,
    openrouterApiKey: config.openrouterApiKey,
    groqApiKey: config.groqApiKey,
  };
  try {
    config.geminiApiKey = "test-gemini";
    config.nvidiaApiKey = "test-nvidia";
    config.openrouterApiKey = "test-openrouter";
    config.groqApiKey = "test-groq";

    assert.equal(getProvider("gemini-3.5-flash").kind, "gemini");
    assert.equal(getProvider("moonshotai/kimi-k3.1-pro").kind, "nvidia");
    assert.equal(getProvider("mistralai/mistral-large-4-1t-a52b").kind, "nvidia");
    assert.equal(getProvider("z-ai/glm-5.3-flash").kind, "nvidia");
    assert.equal(getProvider("nvidia/nemotron-3-ultra-550b-a55b").kind, "nvidia");
    assert.equal(getProvider("nvidia/nemotron-3-ultra-550b-a55b:free").kind, "openrouter");
    assert.equal(getProvider("openrouter/free").kind, "openrouter");
    assert.equal(getProvider("openai/gpt-oss-120b").kind, "groq");

    // Cross-provider formatting safety
    assert.equal(getProvider("moonshotai/kimi-k3.1-pro", "gemini").formatModel("moonshotai/kimi-k3.1-pro"), "gemini-3.5-flash");
    assert.equal(getProvider("gemini-3.5-flash", "nvidia").formatModel("gemini-3.5-flash"), config.nvidiaModel);
    assert.equal(getProvider("moonshotai/kimi-k3.1-pro", "groq").formatModel("moonshotai/kimi-k3.1-pro"), "openai/gpt-oss-120b");
    assert.ok(specialistModel(), "specialistModel() must resolve cleanly");
  } finally {
    Object.assign(config, saved);
  }

  // 3. Verify all curated specialists resolve from Github Repos/agency-agents-main
  const listed = listSpecialists();
  assert.equal(listed.length, SPECIALIST_SLUGS.length);
  assert.equal(listed.length, 14);
  for (const item of listed) {
    assert.equal(item.sourcePresent, true, `Missing markdown file for ${item.slug}`);
    const loaded = loadSpecialistPrompt(item.slug);
    assert.ok(loaded.prompt.length > 100 && loaded.prompt.length <= 3700, `Bad prompt size for ${item.slug}: ${loaded.prompt.length}`);
    assert.ok(!loaded.prompt.startsWith("---"), `YAML frontmatter leaked for ${item.slug}`);
  }

  assert.throws(() => loadSpecialistPrompt("non-existent-agent"), /Unknown specialist/);

  // 4. Verify upgraded Content Studio strategist prompts
  const li = buildSocialSystemPrompt({ platform: "linkedin", brandVoice: "Sharp" });
  const x = buildSocialSystemPrompt({ platform: "twitter" });
  const car = buildSocialSystemPrompt({ platform: "carousel" });
  assert.ok(li.includes("external URLs"), "LinkedIn prompt must include link placement rule");
  assert.ok(x.includes("280"), "Twitter prompt must include 280 char rule");
  assert.ok(car.includes("Slide 1"), "Carousel prompt must include slide structure");

  return listed;
}

const listed = run();
const toolList = await runTool("consult_specialist", { specialist: "list" });
assert.equal(toolList.count, listed.length);
assert.equal(toolList.specialists.length, 14);

// 5. Verify intent-scoped tool reduction and PCM->WAV wrapping
const coreTools = selectToolsForQuery("what is my weather today");
const godseyeTools = selectToolsForQuery("launch godseye satellite FLIR over Islamabad");
const godseyeNames = new Set(godseyeTools.map((t) => t.function.name));
assert.ok(coreTools.length < 30, `Expected slim core tool count < 30, got ${coreTools.length}`);
assert.ok(godseyeTools.length > coreTools.length, "Domain query must expand matching tools");
assert.ok(godseyeNames.has("godseye_orbit") && godseyeNames.has("godseye_set_optics"), "GodsEye tools missing");

const wav = pcm16ToWav(Buffer.alloc(100), { sampleRate: 24000 });
assert.equal(wav.toString("ascii", 0, 4), "RIFF");
assert.equal(wav.toString("ascii", 8, 12), "WAVE");
assert.equal(wav.length, 144);

// 6. Verify Whisper silence/hallucination filter preserves real speech and drops noise
assert.equal(cleanWhisperTranscript({ text: "Thank you for watching.", segments: [{ no_speech_prob: 0.72, avg_logprob: -0.8 }] }, 4000), "");
assert.equal(cleanWhisperTranscript({ text: "Hello.", segments: [{ no_speech_prob: 0.58, avg_logprob: -1.2 }] }, 3500), "");
assert.equal(cleanWhisperTranscript({ text: "Hello Cooper", segments: [{ no_speech_prob: 0.08, avg_logprob: -0.25 }] }, 9500), "Hello Cooper");

if (process.argv.includes("--live-nim")) {
  const candidates = [
    "z-ai/glm-5.3-flash",
    "minimaxai/minimax-m3.1-flash",
    "nvidia/nemotron-3.5-lightning-30b-a3b",
    "mistralai/mistral-large-4-1t-a52b",
    "nvidia/nemotron-3-ultra-550b-a55b",
    "moonshotai/kimi-k3.1-pro",
  ];
  const pingTool = [{ type: "function", function: { name: "ping", description: "Ping a target", parameters: { type: "object", properties: { target: { type: "string" } }, required: ["target"] } } }];
  const results = await Promise.all(candidates.map(async (model) => {
    const t0 = Date.now();
    try {
      const res = await fetch(`${config.nvidiaBaseUrl}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.nvidiaApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: 'Call ping tool with target="cooper".' }],
          tools: pingTool,
          tool_choice: "auto",
          temperature: 0,
          max_tokens: 150,
        }),
        signal: AbortSignal.timeout(18000),
      });
      const json = await res.json().catch(() => ({}));
      const msg = json.choices?.[0]?.message || {};
      const calls = msg.tool_calls || [];
      return { model, status: res.status, ms: Date.now() - t0, toolCalls: calls.length, toolName: calls[0]?.function?.name || null, err: res.ok ? null : (json?.error?.message || json?.detail || `HTTP ${res.status}`) };
    } catch (e) {
      return { model, status: "ERR", ms: Date.now() - t0, toolCalls: 0, toolName: null, err: `${e.name}: ${e.message}` };
    }
  }));
  console.table(results);
}

console.log(`ALL_CHECKS_PASSED (${toolList.count} curated specialists + provider routing verified)`);
process.exit(0);
