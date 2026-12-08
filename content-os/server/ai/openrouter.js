import { writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { randomUUID } from "crypto";
import { config, ROOT_DIR } from "../config.js";
import { getSetting } from "../db.js";
import {
  synthesizeGoogleSpeech,
  synthesizeGeminiStudioSpeech,
  synthesizeNeuralTranslateSpeech,
  synthesizeWindowsSpeech,
  synthesizeGroqOrpheusSpeech,
  detectLanguage,
  googleTtsConfigured,
} from "./googleTts.js";
import {
  isVoiceStudioAlive,
  synthesizeVoiceStudioSpeech,
  transcribeVoiceStudioAudio,
  getVoiceStudioStatus,
} from "./voiceStudioClient.js";

const DEFAULT_MODELS = {
  gemini: "gemini-3.5-flash",
  nvidia: () => config.nvidiaModel || "nvidia/nemotron-3-ultra-550b-a55b",
  openrouter: "openrouter/free",
  groq: "openai/gpt-oss-120b",
  ollama: () => config.ollamaModel || "llama3.3",
};

const NVIDIA_VENDOR_RE = /^(moonshotai|nvidia|mistralai|z-ai|minimaxai|stepfun-ai|deepseek-ai|qwen|meta|poolside|bigcode|google\/gemma-3)\//i;

function resolveDefaultModel(kind) {
  const entry = DEFAULT_MODELS[kind];
  return typeof entry === "function" ? entry() : entry;
}

function buildProvider(kind) {
  switch (kind) {
    case "gemini":
      if (!config.geminiApiKey) return null;
      return {
        kind: "gemini",
        name: "Gemini",
        base: "https://generativelanguage.googleapis.com/v1beta/openai",
        apiKey: config.geminiApiKey,
        formatModel: (m) => {
          if (m.endsWith(":free") || m.startsWith("openrouter/")) return "gemini-3.5-flash";
          if (m.startsWith("google/")) return m.replace(/^google\//, "");
          if (m.includes("/")) return "gemini-3.5-flash";
          return m;
        },
      };
    case "nvidia":
      if (!config.nvidiaApiKey) return null;
      return {
        kind: "nvidia",
        name: "NVIDIA NIM",
        base: config.nvidiaBaseUrl || "https://integrate.api.nvidia.com/v1",
        apiKey: config.nvidiaApiKey,
        formatModel: (m) => {
          if (m.startsWith("nvidia-nim/")) return m.replace(/^nvidia-nim\//, "");
          if (m.includes(":free") || m.startsWith("gemini") || m.startsWith("openrouter/") || m.startsWith("groq/")) {
            return resolveDefaultModel("nvidia");
          }
          if (NVIDIA_VENDOR_RE.test(m)) return m;
          return resolveDefaultModel("nvidia");
        },
      };
    case "openrouter":
      if (!config.openrouterApiKey) return null;
      return {
        kind: "openrouter",
        name: "OpenRouter",
        base: config.openrouterBaseUrl || "https://openrouter.ai/api/v1",
        apiKey: config.openrouterApiKey,
        formatModel: (m) => (m.startsWith("gemini") ? "google/gemini-2.0-flash-001" : m),
      };
    case "groq":
      if (!config.groqApiKey) return null;
      return {
        kind: "groq",
        name: "Groq",
        base: "https://api.groq.com/openai/v1",
        apiKey: config.groqApiKey,
        formatModel: (m) => {
          if (m.endsWith(":free") || m.startsWith("openrouter/") || m.startsWith("gemini")) return "openai/gpt-oss-120b";
          if (/^(openai\/gpt-oss-|groq\/|llama-|qwen\/qwen3\.8|whisper-)/.test(m)) return m;
          return "openai/gpt-oss-120b";
        },
      };
    case "ollama":
      if (!config.ollamaBaseUrl) return null;
      return {
        kind: "ollama",
        name: "Ollama (Local Offline)",
        base: config.ollamaBaseUrl,
        apiKey: "ollama",
        formatModel: () => resolveDefaultModel("ollama"),
      };
    default:
      return null;
  }
}

function preferredProviderKind(model) {
  if (!model) return null;
  if (model.endsWith(":free") || model.startsWith("openrouter/") || model.startsWith("anthropic/") || model.startsWith("perplexity/")) {
    return "openrouter";
  }
  if (model.startsWith("nvidia-nim/") || model.startsWith("deepseek-ai/")) {
    return config.nvidiaApiKey ? "nvidia" : "openrouter";
  }
  if (/^(groq\/|openai\/gpt-oss-|llama-3\.|qwen\/qwen3\.8)/.test(model)) {
    return config.groqApiKey ? "groq" : "openrouter";
  }
  if (model.startsWith("gemini") || model.startsWith("google/gemini")) {
    return config.geminiApiKey ? "gemini" : "openrouter";
  }
  if (NVIDIA_VENDOR_RE.test(model)) {
    return config.nvidiaApiKey ? "nvidia" : "openrouter";
  }
  return null;
}

const PROVIDER_PRIORITY = ["gemini", "nvidia", "openrouter", "groq", "ollama"];

export function getProvider(overrideModel, forceProvider) {
  if (forceProvider) {
    const forced = buildProvider(forceProvider);
    if (forced) return forced;
  }

  const model = overrideModel || textModel();
  const preferred = preferredProviderKind(model);
  if (preferred) {
    const matched = buildProvider(preferred);
    if (matched) return matched;
  }

  for (const kind of PROVIDER_PRIORITY) {
    const candidate = buildProvider(kind);
    if (candidate) return candidate;
  }

  throw new Error("AI provider not configured — set GEMINI_API_KEY, NVIDIA_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY, or OLLAMA_BASE_URL in .env");
}

function getApiKey() {
  return config.geminiApiKey || config.nvidiaApiKey || config.openrouterApiKey || config.groqApiKey || (config.ollamaBaseUrl ? "ollama" : "");
}

function requireKey() {
  if (!getApiKey()) {
    throw new Error("AI provider not configured — set GEMINI_API_KEY, NVIDIA_API_KEY, OPENROUTER_API_KEY, GROQ_API_KEY, or OLLAMA_BASE_URL in .env");
  }
}

function headers(apiKey, providerKind = "") {
  const key = apiKey || getApiKey();
  const h = {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
  if (!providerKind || providerKind === "openrouter") {
    if (config.openrouterSiteUrl) h["HTTP-Referer"] = config.openrouterSiteUrl;
    if (config.openrouterSiteName) h["X-OpenRouter-Title"] = config.openrouterSiteName;
  }
  return h;
}

export function textModel() {
  return getSetting("text_model") || config.defaults.textModel || (config.geminiApiKey ? "gemini-3.5-flash" : "openrouter/free");
}

export function imageModel() {
  return getSetting("image_model") || config.defaults.imageModel;
}

// Settings-backed model getters for the v2 features (research, voice, content image,
// agentic assistant). Each falls back to a sensible default if unset.
export function researchModel() {
  return getSetting("research_model") || (config.geminiApiKey ? "gemini-3.5-flash" : (config.nvidiaApiKey ? resolveDefaultModel("nvidia") : (config.groqApiKey ? "groq/compound" : "openrouter/free")));
}
export function imageContentModel() {
  return getSetting("image_content_model") || "google/gemini-2.5-flash-image";
}
export function transcribeModel() {
  return getSetting("transcribe_model") || (config.groqApiKey ? "whisper-large-v3" : "openai/whisper-large-v3");
}
export function ttsModel() {
  const m = getSetting("tts_model");
  if (!m || m === "hexgrad/kokoro-82m") return googleTtsConfigured() ? "en-US-Journey-F" : "tts-1";
  return m;
}
export function ttsVoice() {
  const v = getSetting("tts_voice");
  if (!v || v === "bm_george") return googleTtsConfigured() ? "en-US-Journey-F" : "alloy";
  return v;
}
export function assistantModel() {
  return getSetting("assistant_model") || textModel();
}
// Heavy specialist/reasoning brain for Content Studio & curated specialist consultations.
export function specialistModel() {
  return (
    getSetting("assistant_model") ||
    getSetting("text_model") ||
    (config.nvidiaApiKey ? resolveDefaultModel("nvidia") : "") ||
    (config.geminiApiKey ? "gemini-3.5-flash" : "") ||
    (config.openrouterApiKey ? "nvidia/nemotron-3-ultra-550b-a55b:free" : "") ||
    config.defaults.textModel
  );
}
// Low-latency conversational model for instant assistant replies.
export function assistantFastModel() {
  return getSetting("assistant_fast_model") || (config.geminiApiKey ? "gemini-3.5-flash-lite" : (config.nvidiaApiKey ? resolveDefaultModel("nvidia") : (config.openrouterApiKey ? "openrouter/free" : (config.groqApiKey ? "openai/gpt-oss-120b" : "gemini-3.5-flash"))));
}

function nextFailoverKind(tried) {
  return PROVIDER_PRIORITY.find((kind) => !tried.has(kind) && Boolean(buildProvider(kind))) || null;
}

async function failoverChat(payload, failedKind, tried, reason) {
  const nextKind = nextFailoverKind(tried);
  if (!nextKind) return null;
  const fallbackModel = resolveDefaultModel(nextKind);
  console.warn(`[AI Engine] ${failedKind} unavailable (${reason}) — failing over to ${nextKind} (${fallbackModel}).`);
  return await postChat({ ...payload, model: fallbackModel }, 0, nextKind, tried);
}

async function postChat(payload, retryCount = 0, forceProvider = null, tried = new Set()) {
  const provider = getProvider(payload.model, forceProvider);
  tried.add(provider.kind);
  const formattedModel = provider.formatModel(payload.model);
  try {
    const res = await fetch(`${provider.base}/chat/completions`, {
      method: "POST",
      headers: headers(provider.apiKey, provider.kind),
      body: JSON.stringify({ ...payload, model: formattedModel }),
      signal: AbortSignal.timeout(45000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      // 1. Provider-specific intra-tier retries before failing over
      if (res.status === 429 && provider.kind === "gemini" && !formattedModel.includes("flash-lite") && retryCount < 1) {
        console.warn("[AI Engine] Gemini quota reached — trying gemini-3.5-flash-lite...");
        return await postChat({ ...payload, model: "gemini-3.5-flash-lite" }, retryCount + 1, "gemini", tried);
      }
      if (res.status === 429 && provider.kind === "openrouter" && formattedModel !== "openrouter/free" && retryCount < 1) {
        console.warn("[AI Engine] OpenRouter free model rate-limited — trying openrouter/free auto-router...");
        return await postChat({ ...payload, model: "openrouter/free" }, retryCount + 1, "openrouter", tried);
      }
      if (res.status === 429 && provider.kind === "groq" && retryCount < 2) {
        const errMsg = json?.error?.message || "";
        const match = errMsg.match(/try again in ([\d\.]+)s/i);
        const waitMs = match ? Math.min(Math.ceil(parseFloat(match[1]) * 1000) + 800, 10000) : 4000;
        console.warn(`[AI Engine] Groq free TPM limit reached. Auto-waiting ${waitMs}ms before retry...`);
        await new Promise((r) => setTimeout(r, waitMs));
        return await postChat(payload, retryCount + 1, "groq", tried);
      }

      // 2. Transient server overload (502/503/504) on the same provider
      if ([502, 503, 504].includes(res.status) && retryCount < 1) {
        console.warn(`[AI Engine] ${provider.name} returned ${res.status}, retrying in 800ms...`);
        await new Promise((r) => setTimeout(r, 800));
        return await postChat({ ...payload, model: formattedModel }, retryCount + 1, provider.kind, tried);
      }

      // 3. Persistent quota/billing/server failure -> fail over to next configured provider
      if ([402, 429, 500, 502, 503, 504].includes(res.status)) {
        const failRes = await failoverChat(payload, provider.kind, tried, `HTTP ${res.status}`);
        if (failRes) return failRes;
      }

      throw new Error(`${provider.name}: ${json?.error?.message || `HTTP ${res.status}`}`);
    }
    return json;
  } catch (err) {
    if (err.name === "TimeoutError" || err.name === "AbortError" || /fetch failed|ECONNREFUSED|ETIMEDOUT/i.test(err.message)) {
      const failRes = await failoverChat(payload, provider.kind, tried, err.name === "TimeoutError" ? "Timeout" : err.message);
      if (failRes) return failRes;
    }
    throw err;
  }
}

// Plain text completion.
export async function chat(messages, { model, temperature = 0.7, maxTokens } = {}) {
  const json = await postChat({
    model: model || textModel(),
    messages,
    temperature,
    ...(maxTokens ? { max_tokens: maxTokens } : {}),
  });
  return json.choices?.[0]?.message?.content ?? "";
}

// Completion constrained to a JSON object. Retries without `response_format` if a free
// model rejects structured output parameters, then falls back to brace extraction.
export async function chatJSON(messages, { model, temperature = 0.3 } = {}) {
  const basePayload = {
    model: model || textModel(),
    messages,
    temperature,
  };
  let json;
  try {
    json = await postChat({ ...basePayload, response_format: { type: "json_object" } });
  } catch (err) {
    if (!/response_format|structured|400/i.test(err.message)) throw err;
    json = await postChat(basePayload);
  }
  const content = json.choices?.[0]?.message?.content ?? "";
  try {
    return JSON.parse(content);
  } catch {
    const start = content.indexOf("{");
    const end = content.lastIndexOf("}");
    if (start !== -1 && end !== -1) return JSON.parse(content.slice(start, end + 1));
    throw new Error("OpenRouter returned non-JSON content");
  }
}

// Tool-calling turn. Returns the raw assistant message so the caller can run
// its own multi-step loop (read message.tool_calls, run them, append results).
export async function chatWithTools(messages, tools, { model, temperature = 0.4, toolChoice = "auto" } = {}) {
  const json = await postChat({
    model: model || assistantModel(),
    messages,
    tools,
    tool_choice: toolChoice,
    temperature,
  });
  return json.choices?.[0]?.message ?? {};
}

// Web-grounded research via Firecrawl and Perplexity Sonar.
// We query both engines concurrently and combine the results.
export async function researchWeb(query, { model, count = 6 } = {}) {
  const items = [];
  
  // Try Firecrawl Search
  try {
    const { searchWeb } = await import("../collectors/firecrawl.js");
    const fcResults = await searchWeb(query, { limit: Math.ceil(count / 2) });
    if (fcResults && fcResults.length > 0) {
      items.push(...fcResults.map((i) => ({ title: i.title, url: i.url, summary: i.summary })));
    }
  } catch (err) {
    console.warn("[AI Engine] Firecrawl search failed:", err.message);
  }

  // Try Perplexity / OpenRouter Search
  try {
    const research = await chat(
      [
        { role: "system", content:
          "You are a research assistant with live web access. Find the most CURRENT, specific, real " +
          `developments for the user's topic. List up to ${Math.ceil(count / 2)} items. For EACH item include its ` +
          "real source URL on its own line. Be concrete and factual." },
        { role: "user", content: query },
      ],
      { model: model || researchModel(), temperature: 0.3 }
    );

    const parsed = await chatJSON([
      { role: "system", content:
        'Convert the research notes into JSON: {"items":[{"title","url","summary","angle"}]}. ' +
        "Include ONLY items that have a real http(s) source URL from the notes. " +
        "summary = 1-2 sentences; angle = a short content angle to post about it. No invented URLs." },
      { role: "user", content: research },
    ]);
    if (Array.isArray(parsed?.items)) {
      items.push(...parsed.items.filter((i) => /^https?:\/\//.test(i.url || "")));
    }
  } catch (err) {
    console.warn("[AI Engine] Perplexity search failed:", err.message);
  }

  return items.slice(0, count);
}

const WHISPER_SILENCE_PHRASES = /^(thank\s+you(\s+for\s+watching)?|thanks(\s+for\s+watching)?|subtitles\s+by.*|amara\.org.*|bye(\s*bye)?|you|hmm+|uh+|ah+|\[.*\]|\(.*\))[\s.!?]*$/i;

/**
 * Drop Whisper silence hallucinations using segment speech probabilities + known phantom noise phrases.
 */
export function cleanWhisperTranscript(json = {}, audioByteLength = 0) {
  const rawText = String(json?.text || "").trim();
  if (!rawText) return "";

  const segments = Array.isArray(json?.segments) ? json.segments : [];
  if (segments.length > 0) {
    const allSilent = segments.every((s) => Number(s?.no_speech_prob ?? 0) > 0.65);
    if (allSilent) return "";

    const avgNoSpeech = segments.reduce((acc, s) => acc + Number(s?.no_speech_prob ?? 0), 0) / segments.length;
    const avgLogProb = segments.reduce((acc, s) => acc + Number(s?.avg_logprob ?? 0), 0) / segments.length;
    if (avgNoSpeech > 0.5 && avgLogProb < -1.0) return "";
    if (avgNoSpeech > 0.42 && rawText.split(/\s+/).length <= 3) return "";
  }

  if (WHISPER_SILENCE_PHRASES.test(rawText) && (!segments.length || audioByteLength < 8000)) {
    return "";
  }
  return rawText;
}

// Speech-to-text supporting Local VoiceStudio Whisper and Groq/OpenAI cloud fallback.
export async function transcribeAudio(b64, format = "webm", { model, language = "en" } = {}) {
  // 1. Tier 1: Local VoiceStudio Whisper (100% private, on-device STT)
  try {
    const vsAlive = await isVoiceStudioAlive();
    if (vsAlive) {
      const res = await transcribeVoiceStudioAudio(b64, format, { model, language });
      if (res?.text) return cleanWhisperTranscript({ text: res.text });
    }
  } catch (err) {
    console.warn("[Speech Engine] VoiceStudio STT failed, falling back to cloud STT:", err.message);
  }

  // 2. Tier 2: Groq / OpenAI Cloud Whisper
  const sttBase = config.groqApiKey ? "https://api.groq.com/openai/v1" : (config.openrouterBaseUrl || "https://openrouter.ai/api/v1");
  const sttKey = config.groqApiKey || config.openrouterApiKey;
  if (!sttKey) {
    throw new Error("STT requires GROQ_API_KEY or OPENROUTER_API_KEY in .env");
  }
  const audioBuffer = Buffer.from(b64, "base64");
  const blob = new Blob([audioBuffer], { type: `audio/${format}` });
  
  const formData = new FormData();
  formData.append("file", blob, `audio.${format}`);
  formData.append("model", model || transcribeModel());
  formData.append("language", language);
  formData.append("response_format", "verbose_json");

  const res = await fetch(`${sttBase}/audio/transcriptions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${sttKey}`,
    },
    body: formData,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`STT Error: ${json?.error?.message || `HTTP ${res.status}`}`);
  return cleanWhisperTranscript(json, audioBuffer.length);
}

let openrouterTtsUnsupported = false;

async function fallbackDistinctVoice(text, voiceHint, warning) {
  const lang = detectLanguage(text);
  // For English text, try Groq Orpheus first, then offline Windows Male/Female (David/Zira)
  // so male and female presets never collapse onto the single Google Translate voice.
  if (lang === "en") {
    if (config.groqApiKey) {
      try {
        const res = await synthesizeGroqOrpheusSpeech(text, { voice: voiceHint });
        return { ...res, fallbackUsed: true, ...(warning ? { warning } : {}) };
      } catch { /* fall through to local SAPI */ }
    }
    try {
      const res = await synthesizeWindowsSpeech(text, { voice: voiceHint });
      return { ...res, fallbackUsed: true, ...(warning ? { warning } : {}) };
    } catch { /* fall through to Google Translate */ }
  }
  const neural = await synthesizeNeuralTranslateSpeech(text, { lang });
  return { ...neural, fallbackUsed: true, ...(warning ? { warning } : {}) };
}

// Text-to-speech supporting Google AI Studio Voice, Groq Orpheus, Windows Local SAPI
// (distinct David/Zira Male & Female), VoiceStudio, Google Neural, and OpenRouter.
export async function textToSpeech(text, { model, voice, format = "mp3" } = {}) {
  const provider = getSetting("tts_provider") || (config.geminiApiKey ? "gemini_studio" : (googleTtsConfigured() ? "google" : "openrouter"));
  const chosenVoice = voice || ttsVoice();

  // 1. Offline Unlimited Distinct Windows Male/Female (`Microsoft David Desktop` / `Zira`)
  if (provider === "windows_local") {
    try {
      return await synthesizeWindowsSpeech(text, { voice: chosenVoice });
    } catch {
      return await synthesizeNeuralTranslateSpeech(text);
    }
  }

  // 2. Groq Orpheus Expressive Neural TTS (`canopylabs/orpheus-v1-english`)
  if (provider === "groq_tts") {
    try {
      return await synthesizeGroqOrpheusSpeech(text, { voice: chosenVoice });
    } catch (err) {
      return await fallbackDistinctVoice(text, chosenVoice, err.message);
    }
  }

  // 3. Google AI Studio Native Studio Voice (`gemini-3.1-flash-tts-preview` / `Charon`, etc.)
  if (provider === "gemini_studio" && config.geminiApiKey) {
    try {
      return await synthesizeGeminiStudioSpeech(text, {
        model: model || ttsModel(),
        voice: chosenVoice,
      });
    } catch (err) {
      console.warn("[Speech Engine] Gemini AI Studio TTS unavailable:", err.message);
      return await fallbackDistinctVoice(text, chosenVoice, err.message);
    }
  }

  // 4. Local VoiceStudio OmniVoice (when explicitly chosen or in auto mode)
  if (provider === "voicestudio" || provider === "auto") {
    try {
      const vsAlive = await isVoiceStudioAlive();
      if (vsAlive) {
        return await synthesizeVoiceStudioSpeech(text, { model, voice: chosenVoice, format });
      }
    } catch (err) {
      console.warn("[Speech Engine] VoiceStudio local TTS failed, falling back:", err.message);
    }
  }

  // 5. Google Cloud / Neural TTS (maps English Male/Female to distinct local voice if Cloud 401)
  if (provider === "google" || (googleTtsConfigured() && provider !== "openrouter" && provider !== "browser")) {
    const lang = detectLanguage(text);
    if (lang === "en" && !chosenVoice.startsWith("ur-") && /Standard-D|Journey-D|Journey-O|Male/i.test(chosenVoice)) {
      try {
        return await synthesizeGoogleSpeech(text, { voice: chosenVoice });
      } catch {
        return await fallbackDistinctVoice(text, chosenVoice);
      }
    }
    try {
      const res = await synthesizeGoogleSpeech(text, { voice: chosenVoice });
      if (res.source === "google_neural" && lang === "en" && !chosenVoice.startsWith("ur-") && /Standard|Journey/i.test(chosenVoice)) {
        return await fallbackDistinctVoice(text, chosenVoice);
      }
      return res;
    } catch (err) {
      if (!config.openrouterApiKey) throw err;
    }
  }

  // 6. OpenRouter / OpenAI-compatible /audio/speech (skip if endpoint already returned 404/405)
  if (config.openrouterApiKey && !openrouterTtsUnsupported) {
    try {
      const openrouterBase = config.openrouterBaseUrl || "https://openrouter.ai/api/v1";
      const chosenModel = model || ttsModel();
      const safeModel = chosenModel === "hexgrad/kokoro-82m" ? "tts-1" : chosenModel;
      const safeVoice = chosenVoice === "bm_george" ? "alloy" : chosenVoice;

      const res = await fetch(`${openrouterBase}/audio/speech`, {
        method: "POST",
        headers: headers(config.openrouterApiKey, "openrouter"),
        body: JSON.stringify({
          model: safeModel,
          input: text,
          voice: safeVoice,
          response_format: format,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        return { b64: buf.toString("base64"), mime: `audio/${format}`, source: "openrouter" };
      }
      if ([400, 404, 405].includes(res.status)) {
        openrouterTtsUnsupported = true;
      }
    } catch (err) {
      console.warn("[Speech Engine] OpenRouter TTS failed, falling back:", err.message);
    }
  }

  // 7. Distinct gender/language fallback
  return await fallbackDistinctVoice(text, chosenVoice);
}

export const tts = textToSpeech;

// Image generation via the dedicated /images endpoint (gpt-image-2 etc.).
// Returns the public path under /storage/images.
export async function generateImageV2(prompt, { model, aspectRatio = "1:1", quality = "high" } = {}) {
  const apiKey = config.openrouterApiKey;
  if (!apiKey) throw new Error("Image generation V2 requires OPENROUTER_API_KEY in .env");
  const openrouterBase = config.openrouterBaseUrl || "https://openrouter.ai/api/v1";
  const res = await fetch(`${openrouterBase}/images`, {
    method: "POST",
    headers: headers(apiKey),
    body: JSON.stringify({
      model: model || imageContentModel(),
      prompt,
      aspect_ratio: aspectRatio,
      quality,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`OpenRouter image: ${json?.error?.message || `HTTP ${res.status}`}`);

  const b64 = json.data?.[0]?.b64_json;
  if (!b64) throw new Error("Image model returned no image data");
  const dir = join(ROOT_DIR, "storage", "images");
  mkdirSync(dir, { recursive: true });
  const filename = `${randomUUID()}.png`;
  writeFileSync(join(dir, filename), Buffer.from(b64, "base64"));
  return `/storage/images/${filename}`;
}

// Generate an image. Returns the public path under /storage/images.
export async function generateImage(prompt, { model, aspectRatio = "4:3" } = {}) {
  const json = await postChat({
    model: model || imageModel(),
    modalities: ["image", "text"],
    image_config: { aspect_ratio: aspectRatio },
    messages: [{ role: "user", content: prompt }],
  });

  const message = json.choices?.[0]?.message ?? {};
  // Image output can arrive as message.images[] or as a data URL in content.
  let dataUrl =
    message.images?.[0]?.image_url?.url ||
    message.images?.[0]?.url ||
    null;

  if (!dataUrl && typeof message.content === "string") {
    const m = message.content.match(/data:image\/[a-zA-Z]+;base64,[A-Za-z0-9+/=]+/);
    if (m) dataUrl = m[0];
  }
  if (!dataUrl && Array.isArray(message.content)) {
    for (const part of message.content) {
      const url = part?.image_url?.url || part?.url;
      if (url?.startsWith("data:image")) { dataUrl = url; break; }
    }
  }

  if (!dataUrl) throw new Error("Image model returned no image data");

  const match = dataUrl.match(/^data:image\/([a-zA-Z]+);base64,(.+)$/);
  if (!match) throw new Error("Unexpected image data format");
  const [, ext, b64] = match;

  const dir = join(ROOT_DIR, "storage", "images");
  mkdirSync(dir, { recursive: true });
  const filename = `${randomUUID()}.${ext === "jpeg" ? "jpg" : ext}`;
  writeFileSync(join(dir, filename), Buffer.from(b64, "base64"));
  return `/storage/images/${filename}`;
}

// List image-capable models for the Settings picker.
export async function listImageModels() {
  const apiKey = config.openrouterApiKey;
  if (!apiKey) return [];
  const openrouterBase = config.openrouterBaseUrl || "https://openrouter.ai/api/v1";
  const res = await fetch(`${openrouterBase}/models?output_modalities=image`, { headers: headers(apiKey) });
  const json = await res.json().catch(() => ({}));
  return (json.data ?? []).map((m) => ({ id: m.id, name: m.name }));
}
