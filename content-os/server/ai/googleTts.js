import { execFile } from "child_process";
import { promisify } from "util";
import { config } from "../config.js";

const execFileAsync = promisify(execFile);

const GOOGLE_TTS_ENDPOINT = "https://texttospeech.googleapis.com/v1/text:synthesize";
const AI_STUDIO_TTS_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const AI_STUDIO_VOICES = new Set(["Charon", "Fenrir", "Orus", "Puck", "Kore", "Aoede", "Zephyr", "Leda"]);
const GROQ_ORPHEUS_VOICES = new Set(["troy", "daniel", "austin", "autumn", "diana", "hannah"]);

let cloudTtsApiKeyBlocked = false;
let aiStudioBlockedUntil = 0;
let aiStudioBlockReason = "";
let groqOrpheusBlocked = false;

export function isFemaleVoiceHint(voice = "") {
  return /^(Kore|Aoede|Leda|autumn|diana|hannah|.*Zira.*|.*Standard-A|.*Journey-F|.*Female.*)$/i.test(String(voice || "").trim());
}

/**
 * Wrap raw 16-bit mono/multi-channel linear PCM bytes into a playable RIFF/WAV buffer.
 */
export function pcm16ToWav(pcmBuffer, { sampleRate = 24000, channels = 1, bitsPerSample = 16 } = {}) {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

/**
 * Synthesize distinct Male/Female speech offline via Windows native SAPI
 * (`Microsoft David Desktop` / `Microsoft Zira Desktop`), zero API quota or latency stall.
 */
export async function synthesizeWindowsSpeech(text, { voice = "" } = {}) {
  if (process.platform !== "win32") {
    throw new Error("Windows local SAPI speech is only available on Windows");
  }
  const clean = String(text || "").replace(/[*_#`~[\]()<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 2400);
  if (!clean) throw new Error("No speakable text provided");
  if (detectLanguage(clean) !== "en" || !/[A-Za-z0-9]/.test(clean)) {
    throw new Error("Windows SAPI en-US voices require speakable English/Latin text");
  }

  const targetVoice = /Microsoft /i.test(voice)
    ? voice
    : (isFemaleVoiceHint(voice) ? "Microsoft Zira Desktop" : "Microsoft David Desktop");

  const psScript = [
    "Add-Type -AssemblyName System.Speech",
    "$text = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:COOPER_TTS_B64))",
    "$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer",
    "try { $synth.SelectVoice($env:COOPER_TTS_VOICE) } catch {}",
    "$ms = New-Object System.IO.MemoryStream",
    "$synth.SetOutputToWaveStream($ms)",
    "$synth.Speak($text)",
    "$synth.Dispose()",
    "[Console]::Out.Write([Convert]::ToBase64String($ms.ToArray()))",
  ].join("; ");

  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", psScript],
    {
      windowsHide: true,
      timeout: 8000,
      maxBuffer: 12 * 1024 * 1024,
      env: {
        ...process.env,
        COOPER_TTS_B64: Buffer.from(clean, "utf8").toString("base64"),
        COOPER_TTS_VOICE: targetVoice,
      },
    }
  );
  const b64 = String(stdout || "").trim();
  if (!b64 || Buffer.from(b64, "base64").length < 256) throw new Error("Windows SAPI returned empty WAV output");
  return { b64, mime: "audio/wav", source: "windows_sapi", voice: targetVoice };
}

/**
 * Synthesize expressive neural TTS via Groq's `canopylabs/orpheus-v1-english`
 * (requires one-time terms acceptance in Groq Console; 100 free req/day).
 */
export async function synthesizeGroqOrpheusSpeech(text, { voice = "troy" } = {}) {
  if (!config.groqApiKey) throw new Error("Groq TTS requires GROQ_API_KEY in .env");
  if (groqOrpheusBlocked) throw new Error("Groq Orpheus terms not accepted in console.groq.com");

  const clean = String(text || "").replace(/[*_#`~[\]()<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 190);
  if (!clean) throw new Error("No speakable text provided");
  const chosenVoice = GROQ_ORPHEUS_VOICES.has(voice) ? voice : (isFemaleVoiceHint(voice) ? "diana" : "troy");

  const res = await fetch("https://api.groq.com/openai/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.groqApiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "canopylabs/orpheus-v1-english",
      input: clean,
      voice: chosenVoice,
      response_format: "wav",
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    if (errText.includes("terms acceptance")) groqOrpheusBlocked = true;
    throw new Error(`Groq Orpheus HTTP ${res.status}: ${errText.slice(0, 140)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return { b64: buf.toString("base64"), mime: "audio/wav", source: "groq_orpheus", voice: chosenVoice };
}

/**
 * Synthesize high-fidelity natural speech using Google AI Studio's free Gemini TTS
 * models (`gemini-3.1-flash-tts-preview` / `gemini-2.5-flash-preview-tts`) with GEMINI_API_KEY.
 * Free tier is tightly capped (~3 RPM / ~10 RPD), so 429 cooldown is cached to avoid slow retries.
 */
export async function synthesizeGeminiStudioSpeech(text, { voice = "Charon", model = "gemini-3.1-flash-tts-preview" } = {}) {
  const apiKey = config.geminiApiKey;
  if (!apiKey) throw new Error("Google AI Studio TTS requires GEMINI_API_KEY in .env");
  if (Date.now() < aiStudioBlockedUntil) {
    throw new Error(aiStudioBlockReason || "AI Studio free TTS quota cooldown active");
  }

  const clean = String(text || "").replace(/[*_#`~[\]()<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 2400);
  if (!clean) throw new Error("No speakable text provided");

  const voiceName = AI_STUDIO_VOICES.has(voice) ? voice : "Charon";
  const preferred = model && model.includes("tts") ? model : "gemini-3.1-flash-tts-preview";
  const candidateModels = [...new Set([
    preferred,
    preferred === "gemini-3.1-flash-tts-preview" ? "gemini-2.5-flash-preview-tts" : "gemini-3.1-flash-tts-preview",
  ])];

  let lastErr = null;
  for (const mod of candidateModels) {
    try {
      const prompt = mod.includes("2.5") ? `Say: ${clean}` : clean;
      const res = await fetch(`${AI_STUDIO_TTS_BASE}/${mod}:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName } },
            },
          },
        }),
        signal: AbortSignal.timeout(10000),
      });
      const json = await res.json().catch(() => ({}));
      const inline = json?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      if (res.ok && inline?.data) {
        const raw = Buffer.from(inline.data, "base64");
        const mimeType = String(inline.mimeType || "audio/L16;codec=pcm;rate=24000");
        const lowerMime = mimeType.toLowerCase();
        if (lowerMime.includes("pcm") || lowerMime.includes("l16")) {
          const rateMatch = lowerMime.match(/rate=(\d+)/);
          const chanMatch = lowerMime.match(/channels=(\d+)/);
          const wav = pcm16ToWav(raw, {
            sampleRate: rateMatch ? Number(rateMatch[1]) : 24000,
            channels: chanMatch ? Number(chanMatch[1]) : 1,
          });
          return { b64: wav.toString("base64"), mime: "audio/wav", source: "gemini_ai_studio", model: mod, voice: voiceName };
        }
        return { b64: inline.data, mime: mimeType, source: "gemini_ai_studio", model: mod, voice: voiceName };
      }
      const errMsg = json?.error?.message || `HTTP ${res.status}`;
      if (res.status === 429) {
        const isDaily = /per day|daily/i.test(errMsg);
        aiStudioBlockedUntil = Date.now() + (isDaily ? 15 * 60 * 1000 : 35 * 1000);
        aiStudioBlockReason = isDaily ? "AI Studio daily TTS quota (10/day) reached" : "AI Studio RPM TTS limit hit";
        lastErr = new Error(aiStudioBlockReason);
        break;
      }
      lastErr = new Error(errMsg);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("Google AI Studio TTS unavailable");
}

export function getGoogleTtsApiKey() {
  return config.googleTtsApiKey || config.geminiApiKey;
}

export function googleTtsConfigured() {
  return true; // Always ready with Google Neural/Translate TTS & Cloud TTS
}

export function defaultGoogleVoice() {
  return config.googleTtsVoice || "en-US-Journey-F";
}

/**
 * Detect language from text characters or language setting.
 */
export function detectLanguage(text = "") {
  const str = String(text || "").trim();
  if (!str) return "en";

  // Urdu & Arabic Unicode ranges
  // Specifically detect Urdu characters (ٹ، ڈ، ڑ، ں، ے، ہ، ھ، چ، پ، گ، ژ)
  if (/[\u0679\u0688\u0691\u06BA\u06D2\u06BE\u0686\u067E\u06AF\u0698]/.test(str)) {
    return "ur";
  }
  // General Arabic script (Urdu / Arabic / Persian)
  if (/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(str)) {
    return "ur"; // In Cooper context, Arabic script is predominantly Urdu
  }
  // Devanagari (Hindi)
  if (/[\u0900-\u097F]/.test(str)) return "hi";
  // Japanese (Hiragana / Katakana / CJK)
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(str)) return "ja";
  // Chinese (CJK Unified Ideographs without Kana)
  if (/[\u4E00-\u9FFF]/.test(str)) return "zh-CN";
  // Cyrillic (Russian)
  if (/[\u0400-\u04FF]/.test(str)) return "ru";

  return "en";
}

/**
 * Split long text into speakable sentence-sized chunks (< 180 chars)
 * to respect Google TTS chunk boundaries.
 */
function chunkText(text, maxLen = 180) {
  const clean = String(text || "")
    .replace(/[*_#`~[\]()<>]/g, "") // strip markdown
    .replace(/\s+/g, " ")
    .trim();

  if (clean.length <= maxLen) return [clean];

  // Split on sentence terminators: . ? ! Urdu Danda (۔) or question marks (؟) or newlines
  const sentences = clean.split(/(?<=[.?!۔؟\n])\s+/);
  const chunks = [];
  let cur = "";

  for (const s of sentences) {
    if (!s) continue;
    if ((cur + " " + s).trim().length <= maxLen) {
      cur = (cur ? cur + " " + s : s).trim();
    } else {
      if (cur) chunks.push(cur);
      // If a single sentence is longer than maxLen, split by comma or space
      if (s.length > maxLen) {
        const words = s.split(/\s+/);
        let sub = "";
        for (const w of words) {
          if ((sub + " " + w).trim().length <= maxLen) {
            sub = (sub ? sub + " " + w : w).trim();
          } else {
            if (sub) chunks.push(sub);
            sub = w;
          }
        }
        if (sub) chunks.push(sub);
        cur = "";
      } else {
        cur = s;
      }
    }
  }
  if (cur) chunks.push(cur);
  return chunks.filter(Boolean);
}

/**
 * Zero-key, ultra-reliable Google Neural/Translate TTS engine.
 * Supports Urdu (ur), Hindi (hi), Arabic (ar), English (en), and 40+ languages.
 */
export async function synthesizeNeuralTranslateSpeech(text, { lang } = {}) {
  const targetLang = lang || detectLanguage(text);
  const chunks = chunkText(text, 180);
  if (!chunks.length) throw new Error("No speakable text provided");

  const bufs = [];
  for (const c of chunks) {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(targetLang)}&q=${encodeURIComponent(c)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) {
      throw new Error(`Google Translate TTS failed HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf && buf.length > 0) bufs.push(buf);
  }

  const combined = Buffer.concat(bufs);
  if (!combined.length) throw new Error("Empty audio received from Google Neural TTS");

  return {
    b64: combined.toString("base64"),
    mime: "audio/mp3",
    source: "google_neural",
    lang: targetLang,
  };
}

/**
 * Synthesize speech using Google Cloud Text-to-Speech API,
 * with automatic language-script adaptation and fallback to Google Neural TTS.
 */
export async function synthesizeGoogleSpeech(text, { voice, speakingRate = 1.0, pitch = 0.0 } = {}) {
  const detectedLang = detectLanguage(text);
  const apiKey = getGoogleTtsApiKey();

  // If text is Urdu and voice is an English voice, adapt to an Urdu voice
  let voiceName = voice || defaultGoogleVoice();
  if (detectedLang === "ur" && !voiceName.startsWith("ur-")) {
    voiceName = "ur-PK-Standard-A";
  } else if (detectedLang === "hi" && !voiceName.startsWith("hi-")) {
    voiceName = "hi-IN-Standard-A";
  } else if (detectedLang === "ar" && !voiceName.startsWith("ar-")) {
    voiceName = "ar-XA-Standard-A";
  }

  // Attempt Google Cloud TTS API unless an AI-Studio-only key already got 401/403
  if (apiKey && !cloudTtsApiKeyBlocked) {
    try {
      const langMatch = voiceName.match(/^([a-z]{2,3}-[A-Z]{2})/);
      const languageCode = langMatch ? langMatch[1] : (detectedLang === "ur" ? "ur-PK" : "en-US");

      const payload = {
        input: { text: String(text).slice(0, 4800) },
        voice: {
          languageCode,
          name: voiceName,
        },
        audioConfig: {
          audioEncoding: "MP3",
          speakingRate,
          pitch,
        },
      };

      const res = await fetch(`${GOOGLE_TTS_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(6000),
      });

      if (res.status === 401 || res.status === 403) {
        cloudTtsApiKeyBlocked = true;
      }
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.audioContent) {
        return {
          b64: json.audioContent,
          mime: "audio/mp3",
          source: "google_cloud",
          lang: languageCode,
        };
      }
    } catch {
      // Fall through to Neural Translate TTS
    }
  }

  // Fallback to high-reliability Google Neural Translate TTS (supports Urdu flawlessly)
  return await synthesizeNeuralTranslateSpeech(text, { lang: detectedLang });
}
