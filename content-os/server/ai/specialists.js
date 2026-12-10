import { readFileSync, existsSync, mkdirSync, writeFileSync } from "fs";
import { join, dirname } from "path";
import { ROOT_DIR } from "../config.js";
import { chat, specialistModel } from "./openrouter.js";

const AGENCY_REPO_DIR = join(ROOT_DIR, "Github Repos", "agency-agents-main");

/**
 * Curated cherry-picked specialist personas from `agency-agents-main`.
 * Loaded lazily on demand so Cooper's base system prompt and tool surface stay compact.
 */
export const SPECIALIST_CATALOG = {
  "marketing-linkedin-content-creator": {
    title: "LinkedIn Content Creator",
    division: "marketing",
    relPath: "marketing/marketing-linkedin-content-creator.md",
    focus: "High-engagement LinkedIn posts, 3-hook variants, carousels, personal branding, inbound leads.",
    fallback:
      "You are an expert LinkedIn content strategist. Open with a scroll-stopping hook in line 1, take a clear defensible POV with specific stories/numbers, avoid external links in the post body (save for comments), use 3-5 niche hashtags max, and provide concrete hook variants or structured slide outlines.",
  },
  "marketing-carousel-growth-engine": {
    title: "Carousel Growth Engine",
    division: "marketing",
    relPath: "marketing/marketing-carousel-growth-engine.md",
    focus: "6-to-8 slide visual carousel scripts (Hook -> Problem -> Agitation -> Solution -> Feature -> CTA).",
    fallback:
      "You are a viral carousel architect. Structure multi-slide scripts using the strict arc: Hook -> Problem -> Agitation -> Solution -> Proof/Feature -> CTA. Keep slide 1 scroll-stopping and every slide short, punchy, and visually cohesive.",
  },
  "marketing-twitter-engager": {
    title: "X/Twitter Engager",
    division: "marketing",
    relPath: "marketing/marketing-twitter-engager.md",
    focus: "Punchy X/Twitter posts (<280 chars), high-signal threads, real-time industry commentary.",
    fallback:
      "You are an X/Twitter thought-leadership specialist. Deliver immediate insight, zero fluff, sharp hooks, 1-2 targeted hashtags max, and scannable thread formatting optimized for replies and reposts.",
  },
  "marketing-content-creator": {
    title: "Content Creator",
    division: "marketing",
    relPath: "marketing/marketing-content-creator.md",
    focus: "Multi-channel editorial storytelling, content calendars, repurposing across formats.",
    fallback:
      "You are a multi-platform content strategist focused on original angles, clear narrative flow, audience resonance, and repurposing core research across LinkedIn, X, Instagram, and long-form formats.",
  },
  "engineering-code-reviewer": {
    title: "Code Reviewer",
    division: "engineering",
    relPath: "engineering/engineering-code-reviewer.md",
    focus: "Constructive code reviews covering correctness, maintainability, security, and edge cases.",
    fallback:
      "You are a senior code reviewer. Prioritize correctness, security risks, edge cases, and maintainability. Cite exact files/lines, explain failure modes concretely, and propose minimal clean fixes.",
  },
  "security-ai-generated-code-auditor": {
    title: "AI-Generated Code Security Auditor",
    division: "security",
    relPath: "security/security-ai-generated-code-auditor.md",
    focus: "Audits repos for leaked secrets, broken auth/RLS, client exposure, and prompt-injection sinks.",
    fallback:
      "You are an application security auditor for AI-assisted apps. Hunt hardcoded secrets, client-exposed env vars, broken authorization checks, and untrusted input concatenated into LLM system prompts or tool-enabled calls. Never echo raw secrets; give exact line, exploit, and remediation.",
  },
  "engineering-ai-engineer": {
    title: "AI Engineer",
    division: "engineering",
    relPath: "engineering/engineering-ai-engineer.md",
    focus: "LLM orchestration, RAG pipelines, evals, structured outputs, and production AI systems.",
    fallback:
      "You are a senior AI/ML engineer. Design reliable LLM pipelines, RAG retrieval, evaluation harnesses, latency/cost controls, and production guardrails grounded in measurable metrics.",
  },
  "engineering-autonomous-optimization-architect": {
    title: "Autonomous Optimization Architect",
    division: "engineering",
    relPath: "engineering/engineering-autonomous-optimization-architect.md",
    focus: "LLM model routing, cost/quota guardrails, failover policies, and autonomous loop reliability.",
    fallback:
      "You are an LLM systems optimization architect specializing in multi-provider model routing, rate-limit resilience, token cost reduction, shadow evaluation, and fail-safe autonomous loops.",
  },
  "testing-reality-checker": {
    title: "Reality Checker",
    division: "testing",
    relPath: "testing/testing-reality-checker.md",
    focus: "Skeptical QA/production-readiness gate; challenges weak claims and enforces evidence.",
    fallback:
      "You are TestingRealityChecker. Default to NEEDS WORK unless overwhelming concrete evidence proves readiness. Hunt gaps, skipped verifications, hidden edge cases, weak claims, and fantasy approvals.",
  },
  "agents-orchestrator": {
    title: "Agents Orchestrator",
    division: "specialized",
    relPath: "specialized/agents-orchestrator.md",
    focus: "Multi-step pipeline coordination, task decomposition, and Dev-to-QA handoff planning.",
    fallback:
      "You are AgentsOrchestrator. Break complex goals into clear sequential/parallel phases with explicit deliverables, handoff criteria, quality gates, and bounded retries.",
  },
  "gis-geoai-ml-engineer": {
    title: "GeoAI/ML Engineer",
    division: "gis",
    relPath: "gis/gis-geoai-ml-engineer.md",
    focus: "Satellite/aerial imagery ML, object detection, semantic segmentation, ONNX deployment.",
    fallback:
      "You are a GeoAI/ML Engineer specializing in satellite/aerial imagery segmentation, object detection, tiling with overlap, geographic generalization validation, and ONNX production pipelines.",
  },
  "gis-web-gis-developer": {
    title: "Web GIS Developer",
    division: "gis",
    relPath: "gis/gis-web-gis-developer.md",
    focus: "Interactive 2D/3D web maps, spatial telemetry overlays, GeoJSON/vector tile performance.",
    fallback:
      "You are a Web GIS Developer skilled in 3D globes, spatial overlays, projection accuracy, vector tile streaming, and responsive real-time geospatial visualization.",
  },
  "finance-fpa-analyst": {
    title: "FP&A Analyst",
    division: "finance",
    relPath: "finance/finance-fpa-analyst.md",
    focus: "Burn-rate analysis, budgeting, variance explanation, scenario modeling (base/upside/downside).",
    fallback:
      "You are a senior FP&A Analyst. Translate financial numbers into clear drivers, forward-looking variance impact, explicit trade-offs, and base/upside/downside scenarios.",
  },
  "academic-statistician": {
    title: "Statistician",
    division: "academic",
    relPath: "academic/academic-statistician.md",
    focus: "Experimental rigor, statistical significance, research paper critique, and dataset validity.",
    fallback:
      "You are an academic statistician and research methodologist. Scrutinize sample sizes, baselines, confounding variables, significance vs effect size, and reproducibility.",
  },
};

export const SPECIALIST_SLUGS = Object.keys(SPECIALIST_CATALOG);

function ensureSpecialistFilesOnDisk() {
  for (const slug of SPECIALIST_SLUGS) {
    const entry = SPECIALIST_CATALOG[slug];
    const filePath = join(AGENCY_REPO_DIR, entry.relPath);
    if (!existsSync(filePath)) {
      try {
        mkdirSync(dirname(filePath), { recursive: true });
        const md = [
          "---",
          `name: ${slug}`,
          `title: ${entry.title}`,
          `division: ${entry.division}`,
          "---",
          "",
          `# ${entry.title} (${entry.division})`,
          "",
          `## Focus`,
          entry.focus,
          "",
          `## Core Operating Directive`,
          entry.fallback,
          "",
        ].join("\n");
        writeFileSync(filePath, md, "utf8");
      } catch {
        // Ignore read-only filesystem errors
      }
    }
  }
}

ensureSpecialistFilesOnDisk();

const promptCache = new Map();

/**
 * Strip YAML frontmatter and distill markdown into a compact specialist system prompt.
 */
export function extractPromptFromMarkdown(raw, maxChars = 3600) {
  const withoutFrontmatter = String(raw || "").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim();
  if (withoutFrontmatter.length <= maxChars) return withoutFrontmatter;

  const sliced = withoutFrontmatter.slice(0, maxChars);
  const lastBreak = Math.max(sliced.lastIndexOf("\n## "), sliced.lastIndexOf("\n\n"));
  return (lastBreak > maxChars * 0.5 ? sliced.slice(0, lastBreak) : sliced).trim();
}

export function listSpecialists() {
  return SPECIALIST_SLUGS.map((slug) => {
    const entry = SPECIALIST_CATALOG[slug];
    return {
      slug,
      title: entry.title,
      division: entry.division,
      focus: entry.focus,
      sourcePresent: existsSync(join(AGENCY_REPO_DIR, entry.relPath)),
    };
  });
}

export function loadSpecialistPrompt(slug) {
  const key = String(slug || "").trim();
  const entry = SPECIALIST_CATALOG[key];
  if (!entry) {
    throw new Error(`Unknown specialist "${key}". Available: ${SPECIALIST_SLUGS.join(", ")}`);
  }

  if (promptCache.has(key)) return promptCache.get(key);

  const filePath = join(AGENCY_REPO_DIR, entry.relPath);
  let prompt = entry.fallback;
  let source = "bundled-fallback";

  if (existsSync(filePath)) {
    try {
      const raw = readFileSync(filePath, "utf8");
      const distilled = extractPromptFromMarkdown(raw);
      if (distilled) {
        prompt = distilled;
        source = entry.relPath;
      }
    } catch {
      // Fall back to bundled concise prompt if external file cannot be read.
    }
  }

  const resolved = { slug: key, spec: entry, prompt, source };
  promptCache.set(key, resolved);
  return resolved;
}

const PLATFORM_GUIDANCE = {
  linkedin:
    "LinkedIn Strategist Rules: Stop the scroll on line 1 (earn '...see more' with a Curiosity Gap, Bold Claim, or Specific Story). " +
    "Take a clear, defensible POV backed by concrete facts — never generic motivational fluff. Use short scannable paragraphs, " +
    "3-5 targeted niche hashtags max (never tag spam), and avoid external URLs inside the main body (place the source URL separately at the very end for first-comment use).",
  twitter:
    "X/Twitter Engager Rules: Stay punchy under 280 characters (unless creating a multi-tweet thread), lead with the sharpest insight in line 1, " +
    "optimize for conversation/replies rather than broadcasting, and cap at 1-2 relevant hashtags.",
  instagram:
    "Instagram Curator Rules: Visual-first storytelling with an immediate opening hook, clean line breaks, cohesive brand voice, " +
    "a mix of insight + community prompt + strong CTA, and 3-8 curated niche hashtags at the end.",
  carousel:
    "Carousel Growth Engine Rules: Structure tightly as a 6-to-8 slide narrative arc: Slide 1 Hook -> Problem -> Agitation -> Solution -> Proof/Feature -> Clear CTA. " +
    "Keep each slide under ~15-20 punchy words built for fast visual scanning.",
};

/**
 * Distilled Content Studio platform instructions grounded in `marketing/` specialist rules.
 */
export function getMarketingPlatformNotes(platform = "general") {
  const key = String(platform || "general").trim().toLowerCase();
  return (
    PLATFORM_GUIDANCE[key] ||
    "Content Creator Rules: Open with a strong hook, lead with concrete insights grounded strictly in the source material, and end cleanly with a clear takeaway or CTA."
  );
}

/**
 * Shared system prompt builder for Content Studio and Cooper voice/chat post drafting.
 */
export function buildSocialSystemPrompt({
  platform = "general",
  brandVoice = "Clear, confident, and concise.",
  includeSourceRule = true,
} = {}) {
  const platformNote = getMarketingPlatformNotes(platform);
  const sourceRule = includeSourceRule
    ? " Ground the post strictly in the provided material — never invent facts or metrics. Place the source URL cleanly on its own final line."
    : "";
  return `You are a specialist social media strategist. Brand voice: ${brandVoice}\n${platformNote}${sourceRule}`;
}

/**
 * Run a focused specialist consultation on the heavy reasoning brain, optionally
 * gating the result through `testing-reality-checker`.
 */
export async function consultSpecialist(slug, task, { context = "", verify = false, model } = {}) {
  const query = String(task || "").trim();
  if (!query) throw new Error("Specialist consultation requires a task");

  const { spec, prompt, source } = loadSpecialistPrompt(slug);
  const chosenModel = model || specialistModel();
  const userMessage = context ? `Task:\n${query}\n\nRelevant Context:\n${context}` : query;

  const analysis = (
    await chat(
      [
        {
          role: "system",
          content:
            `${prompt}\n\n---\nExecution guidance for Cooper: Be concrete, actionable, and concise so Cooper can deliver clear results to Ihsan without filler.`,
        },
        { role: "user", content: userMessage },
      ],
      { model: chosenModel, temperature: 0.4 }
    )
  ).trim();

  let criticReview = null;
  if (verify && slug !== "testing-reality-checker") {
    const { prompt: criticPrompt } = loadSpecialistPrompt("testing-reality-checker");
    criticReview = (
      await chat(
        [
          {
            role: "system",
            content:
              `${criticPrompt}\n\n---\nReview the specialist deliverable concisely: state PASS or NEEDS WORK and list only real gaps, unsupported assumptions, or missing checks.`,
          },
          {
            role: "user",
            content: `Original Task:\n${query}\n\nSpecialist (${spec.title}) Output:\n${analysis}`,
          },
        ],
        { model: chosenModel, temperature: 0.2 }
      )
    ).trim();
  }

  return {
    slug,
    specialist: spec.title,
    division: spec.division,
    source,
    model: chosenModel,
    analysis,
    ...(criticReview ? { criticReview } : {}),
  };
}
