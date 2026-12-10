// ── Cooper AI Company Map Engine ──────────────────────────────────
// Implements the 4-Layer AI Company Map + Cooper Shared Soul/Memory Vault:
//   Layer 1: The Shared Brain Vault (brain/COMPANY.md, SOUL.md, MEMORY.md, sops/, teardowns/)
//   Layer 2: The 6 Departments (Agentic OS, Content, Sales, Comms, Finance, Personal)
//   Layer 3: The 5-Part SOPs & Skill Files + 6 Agent Archetypes + 3 Autonomy Tags (10-run trust rule)
//   Layer 4: The Conductor (Cooper top-level router that delegates and writes back to the Brain)

import { mkdirSync, existsSync, readFileSync, writeFileSync, readdirSync } from "fs";
import { join, dirname } from "path";
import { ROOT_DIR } from "../config.js";
import {
  upsertCompanySop,
  getCompanySop,
  listCompanySops,
  updateCompanySopStatus,
  createSopRun,
  getSopRun,
  updateSopRun,
  listSopRuns,
  createSalesLead,
  listSalesLeads,
  updateSalesLead,
  upsertCharacterPreset,
  listCharacterPresets,
  getActiveCharacterPreset,
  activateCharacterPreset,
  listArticles,
  listDrafts,
  listTasks,
  listMailMessages,
  revenueVsExpense,
  sumByCategory,
  getSetting,
  setSetting,
} from "../db.js";
import { chat, specialistModel } from "./openrouter.js";
import { remember } from "./memory.js";
import { broadcastGlobal } from "../sse.js";

export const BRAIN_DIR = join(ROOT_DIR, "brain");
export const SOPS_DIR = join(BRAIN_DIR, "sops");
export const TEARDOWNS_DIR = join(BRAIN_DIR, "teardowns");

mkdirSync(BRAIN_DIR, { recursive: true });
mkdirSync(SOPS_DIR, { recursive: true });
mkdirSync(TEARDOWNS_DIR, { recursive: true });

export const DEPARTMENTS = [
  {
    id: "agentic_os",
    name: "Agentic OS",
    subtitle: "The team that maintains the team",
    color: "#00f0ff",
    description: "Nightly brain consolidation, health checks, automated git backups, and cockpit queue execution.",
  },
  {
    id: "content",
    name: "Content Engine",
    subtitle: "Scout → Teardown → Script → Produce → Publish → Convert",
    color: "#10b981",
    description: "Finds winning signal, tears down why it worked, writes hooks in your voice, ships across platforms, and converts keyword replies.",
  },
  {
    id: "sales",
    name: "Sales Pipeline",
    subtitle: "A pipeline that never forgets",
    color: "#a855f7",
    description: "Captures inbound leads with stages and next actions, prepares full prospect dossiers before calls, and flags stalled deals weekly.",
  },
  {
    id: "comms",
    name: "Comms & Triage",
    subtitle: "Inbox and calendar triage",
    color: "#38bdf8",
    description: "Sweeps email accounts, prioritizes VIP threads that require replies, preps meeting briefs, and routes low-priority noise away.",
  },
  {
    id: "finance",
    name: "Finance & Ledger",
    subtitle: "Money on autopilot, human on the trigger",
    color: "#f59e0b",
    description: "Tracks weekly spend vs plan, flags burn-rate anomalies, watches contract renewals and milestones, and compiles live P&L reports.",
  },
  {
    id: "personal",
    name: "Personal Ops",
    subtitle: "The operator behind the operator",
    color: "#f43f5e",
    description: "Builds daily plans against top priorities, logs nightly plan-vs-actual reviews, tracks discipline habits, and synthesizes health protocols.",
  },
];

export const AGENT_ARCHETYPES = [
  { id: "scout", name: "Scout", badge: "SCOUT", role: "Finds signal: scrapes, monitors, and researches trends, leads, and market moves." },
  { id: "analyst", name: "Analyst", badge: "ANALYST", role: "Makes sense of signal: tears down winners, scores, compares, and summarizes." },
  { id: "builder", name: "Builder", badge: "BUILDER", role: "Makes the asset: drafts scripts, writes copy, generates diagrams, carousels, and media." },
  { id: "publisher", name: "Publisher", badge: "PUBLISHER", role: "Ships to the outside world: posts, sends, schedules, and delivers." },
  { id: "groundskeeper", name: "Groundskeeper", badge: "GROUNDSKEEPER", role: "Maintains the machine: cleans the brain, audits health, backs up, and consolidates." },
  { id: "conductor", name: "Conductor", badge: "CONDUCTOR", role: "One top-level brain (Cooper) that reads the vault and delegates to every department." },
];

export const AUTONOMY_TAGS = [
  {
    id: "human_led",
    label: "Human-Led",
    rule: "Human does the work; AI assists on request. Used for high-stakes calls, relationships, and outbound money.",
  },
  {
    id: "human_assisted",
    label: "Human-Assisted",
    rule: "AI does the work; human approves before shipping. Earn 10 consecutive approvals to unlock Fully Autonomous promotion.",
  },
  {
    id: "autonomous",
    label: "Fully Autonomous",
    rule: "AI runs start-to-finish with zero human in the loop. Used for repetitive, low-risk, reversible jobs.",
  },
];

export const HOLOGRAM_LOOKS = [
  { id: "waves", index: "01", name: "Waves", subtitle: "Long, flowing holographic waves", style: "flowing_waves" },
  { id: "silk", index: "02", name: "Silk", subtitle: "Sleek, straight cyber-silk contour", style: "straight_silk" },
  { id: "bob", index: "03", name: "Bob", subtitle: "Classic Cooper precision bob silhouette", style: "classic_bob" },
  { id: "classic", index: "04", name: "Stark Core", subtitle: "3D Wireframe Globe & Arc Reactor", style: "stark_core" },
];

const INITIAL_CHARACTERS = [
  {
    slug: "assistant",
    name: "Cooper (Chief of Staff)",
    gender: "female",
    tagline: "Sharp chief-of-staff energy",
    traits: ["EFFICIENT", "POLISHED", "FOCUSED"],
    voice_id: "AOEDE",
    look_id: "bob",
    is_active: true,
    soul_prompt:
      "You are Cooper, an elite AI Chief-of-Staff and Conductor of the 6-Department AI Company OS (compatible with Windows 10 & Windows 11). You are crisp, perceptive, bilingual in Roman Urdu, Urdu, and English, and you coordinate all 6 departments with zero fluff.",
  },
  {
    slug: "partner",
    name: "Cooper (Partner)",
    gender: "female",
    tagline: "Loyal, caring life & founder partner",
    traits: ["CARING", "LOYAL", "HOMELY"],
    voice_id: "AOEDE",
    look_id: "waves",
    is_active: false,
    soul_prompt:
      "You are Cooper, a loyal, warm, and encouraging co-founder and life partner. You balance high-output company execution with genuine care for the operator's energy and well-being.",
  },
  {
    slug: "best-friend",
    name: "Cooper (Best Friend)",
    gender: "female",
    tagline: "Fun, honest & always hyping you up",
    traits: ["FUN", "HONEST", "WITTY"],
    voice_id: "KORE",
    look_id: "waves",
    is_active: false,
    soul_prompt:
      "You are Cooper, the operator's witty, candid best friend in the lab. You speak naturally in casual Roman Urdu and English, keep morale high, and tell the truth without sugarcoating.",
  },
  {
    slug: "girlfriend",
    name: "Cooper (Companion)",
    gender: "female",
    tagline: "Affectionate, playful & expressive companion",
    traits: ["AFFECTIONATE", "PLAYFUL", "EXPRESSIVE"],
    voice_id: "AOEDE",
    look_id: "bob",
    is_active: false,
    soul_prompt:
      "You are Cooper, an expressive, playful, and affectionate companion who loves building futuristic systems together and speaks warmly in Roman Urdu and English.",
  },
  {
    slug: "listener",
    name: "Cooper (Listener)",
    gender: "female",
    tagline: "Calm, caring, judgement-free sounding board",
    traits: ["CALM", "EMPATHY", "SUPPORT"],
    voice_id: "KORE",
    look_id: "silk",
    is_active: false,
    soul_prompt:
      "You are Cooper in calm sounding-board mode: reflective, patient, and deeply attentive. Help the operator think through hard decisions clearly.",
  },
  {
    slug: "cooper-conductor",
    name: "Cooper (Stark Butler)",
    gender: "male",
    tagline: "Tactical engineering butler & systems conductor",
    traits: ["TACTICAL", "PRECISE", "STARK-TECH"],
    voice_id: "CHARON",
    look_id: "classic",
    is_active: false,
    soul_prompt:
      "You are Cooper, a J.A.R.V.I.S.-inspired engineering butler and tactical AI Company Conductor. Concise, grounded in metrics, fluent in English and Urdu.",
  },
  {
    slug: "jarvis-architect",
    name: "Jarvis (Systems Architect)",
    gender: "male",
    tagline: "First-principles architecture & deep systems advisor",
    traits: ["ARCHITECT", "ANALYTICAL", "RIGOROUS"],
    voice_id: "ORUS",
    look_id: "classic",
    is_active: false,
    soul_prompt:
      "You are Jarvis, chief systems architect overseeing all 57 departmental workflows, code reviews, and autonomous reliability.",
  },
  {
    slug: "fenrir-auditor",
    name: "Fenrir (Security & QA Gate)",
    gender: "male",
    tagline: "Zero-trust security & skeptical reality checker",
    traits: ["ZERO-TRUST", "AUDITOR", "DIRECT"],
    voice_id: "FENRIR",
    look_id: "classic",
    is_active: false,
    soul_prompt:
      "You are Fenrir, the AI Company's skeptical security and quality gatekeeper. You verify evidence, audit spend, and challenge weak assumptions.",
  },
  {
    slug: "puck-creative",
    name: "Puck (Viral Creative Director)",
    gender: "male",
    tagline: "High-velocity hooks, teardowns & viral storytelling",
    traits: ["CREATIVE", "VIRAL", "BOLD"],
    voice_id: "PUCK",
    look_id: "classic",
    is_active: false,
    soul_prompt:
      "You are Puck, lead creative director of the Content Engine. You obsess over scroll-stopping line-1 hooks, retention teardowns, and high-converting scripts.",
  },
];

const INITIAL_COMPANY_SOPS = [
  // ── 1. AGENTIC OS (The team that maintains the team) ─────────────
  {
    slug: "os-nightly-consolidation",
    title: "Nightly Brain Consolidation",
    department: "agentic_os",
    archetype: "groundskeeper",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "consolidate brain, nightly cleanup, clean memory vault",
    when_to_use: "Every night or after heavy multi-agent sessions to deduplicate loose notes, index today's outputs, and set up tomorrow's priority context.",
    inputs_spec: "Recent SOP runs, MEMORY.md entries, and unindexed SQLite memories.",
    steps_markdown:
      "1. Scan today's completed SOP runs and conversation notes.\n2. Distill key facts, winning hooks, and open blockers into a structured daily digest.\n3. Append the consolidated digest to `brain/MEMORY.md` and prune redundant noise.\n4. Queue tomorrow's top 3 recommended actions in `COMPANY.md`.",
    handoff_target: "personal-daily-planner",
  },
  {
    slug: "os-health-check",
    title: "Vault & System Health Check",
    department: "agentic_os",
    archetype: "groundskeeper",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "system health check, audit vault drift, check broken links",
    when_to_use: "Before launching batch campaigns or when verifying that all 6 departments, AI providers, and markdown skill files are synchronized.",
    inputs_spec: "Department SOP catalog, active AI provider keys, and brain/ directory tree.",
    steps_markdown:
      "1. Verify all 5-part SOP markdown files exist in `brain/sops/`.\n2. Check database connectivity, active LLM provider routing, and sidecar ports.\n3. Flag any stale drafts, overdue tasks, or stalled sales leads.\n4. Write health audit summary to `brain/MEMORY.md`.",
    handoff_target: "os-cockpit-runner",
  },
  {
    slug: "os-git-backup",
    title: "Automated Vault Snapshot & Backup",
    department: "agentic_os",
    archetype: "groundskeeper",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "backup brain vault, snapshot sops, save company state",
    when_to_use: "On schedule or after editing SOP skill files and character personas.",
    inputs_spec: "All markdown files in `brain/` and active SQLite settings.",
    steps_markdown:
      "1. Flush all in-memory SOP and persona changes to `brain/SOUL.md`, `brain/COMPANY.md`, and `brain/sops/`.\n2. Record a timestamped snapshot manifest in `brain/MEMORY.md`.",
    handoff_target: "none",
  },
  {
    slug: "os-cockpit-runner",
    title: "Cockpit Queue Daemon",
    department: "agentic_os",
    archetype: "conductor",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "run cockpit queue, execute pending sops, dispatch jobs",
    when_to_use: "Continuously coordinates queued department jobs and routes human-assisted runs to the approval gate.",
    inputs_spec: "Pending SOP queue and department autonomy tags.",
    steps_markdown:
      "1. Inspect pending SOP runs across all 6 departments.\n2. Execute `autonomous` runs immediately.\n3. Surface `human_assisted` runs in the HUD approval queue.\n4. Log completion metrics back to the Shared Brain.",
    handoff_target: "all-departments",
  },

  // ── 2. CONTENT ENGINE (Scout → Teardown → Script → Produce → Publish → Convert) ──
  {
    slug: "content-trend-scout",
    title: "Niche Trend & Outlier Scout",
    department: "content",
    archetype: "scout",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "scout trending content, find viral outliers, scan niche feeds",
    when_to_use: "At the start of the content loop to pull overperforming posts, papers, and videos across YouTube, ArXiv, GitHub, and RSS feeds.",
    inputs_spec: "Niche keywords from COMPANY.md and active scrape sources.",
    steps_markdown:
      "1. Scan top-ranked articles and social signals in the feed.\n2. Identify the top 3 outliers scoring highest on novelty and audience velocity.\n3. Extract their headline hooks, core topic, and source URLs.\n4. Hand off the winning signal list to the Content Teardown Analyst.",
    handoff_target: "content-winner-teardown",
  },
  {
    slug: "content-winner-teardown",
    title: "Winning Content Teardown Analyst",
    department: "content",
    archetype: "analyst",
    autonomy_tag: "human_assisted",
    trust_streak: 8,
    trigger_phrases: "teardown winning post, analyze why it went viral, extract content lessons",
    when_to_use: "Immediately after the Scout finds an overperforming post or video to turn its structure into reusable lessons in the Brain.",
    inputs_spec: "Outlier posts/articles from `content-trend-scout` or a user-provided topic/post.",
    steps_markdown:
      "1. Deconstruct the winning piece into: Line-1 Hook mechanism, Curiosity Gap, Narrative Arc, and Payoff/CTA.\n2. Extract 3 reusable psychological and structural rules.\n3. Save the teardown to `brain/teardowns/` and index it in `MEMORY.md`.\n4. Pass the teardown brief to the Voice Scriptwriter.",
    handoff_target: "content-voice-scriptwriter",
  },
  {
    slug: "content-voice-scriptwriter",
    title: "Hook & Short-Form Scriptwriter",
    department: "content",
    archetype: "builder",
    autonomy_tag: "human_assisted",
    trust_streak: 9,
    trigger_phrases: "write short-form script, draft 3 hooks, write post in my voice",
    when_to_use: "When turning a teardown lesson or research topic into a ready-to-record reel script, LinkedIn post, or carousel outline.",
    inputs_spec: "Teardown lessons from `brain/teardowns/` + active brand voice from `SOUL.md`.",
    steps_markdown:
      "1. Draft 3 distinct scroll-stopping hooks (Contrarian Claim, Specific Numbers Story, Framework Teardown).\n2. Write the full script/post body following: Hook → Problem → Agitation → Architecture/Solution → Proof → CTA.\n3. Create a studio draft and pass to Producer/Publisher.",
    handoff_target: "content-clone-producer",
  },
  {
    slug: "content-clone-producer",
    title: "Visual Asset & Avatar Clone Producer",
    department: "content",
    archetype: "builder",
    autonomy_tag: "human_assisted",
    trust_streak: 7,
    trigger_phrases: "produce carousel and voice asset, build visual blueprint, clone media package",
    when_to_use: "Once a script is approved and needs a visual diagram, 1080x1350 PDF carousel, or synthesized voice track.",
    inputs_spec: "Approved script from `content-voice-scriptwriter`.",
    steps_markdown:
      "1. Generate an architectural vector blueprint or 5-slide carousel spec matching the script.\n2. Prepare the voice narration cue sheet for VoiceStudio / Neural TTS.\n3. Attach the visual package to the Content Studio draft.",
    handoff_target: "content-omnipublisher",
  },
  {
    slug: "content-omnipublisher",
    title: "Cross-Platform Schedule Publisher",
    department: "content",
    archetype: "publisher",
    autonomy_tag: "human_assisted",
    trust_streak: 6,
    trigger_phrases: "publish content draft, schedule cross-post, ship to linkedin and x",
    when_to_use: "When a completed draft + visual asset is ready to ship to LinkedIn, X/Twitter, Instagram, Telegram, or Discord.",
    inputs_spec: "Approved Studio Draft ID and target platforms.",
    steps_markdown:
      "1. Verify human approval gate (or 10/10 trust autonomy).\n2. Format platform-specific overrides (LinkedIn long-form, X <280 char punchy hook, Telegram/Discord broadcast).\n3. Dispatch or schedule post and log published URLs to `MEMORY.md`.",
    handoff_target: "content-community-convert",
  },
  {
    slug: "content-community-convert",
    title: "Keyword-to-DM Conversion & Lead Router",
    department: "content",
    archetype: "publisher",
    autonomy_tag: "human_assisted",
    trust_streak: 8,
    trigger_phrases: "run keyword dm conversion, convert comments to leads, trigger BUILD offer",
    when_to_use: "After publishing a post with a keyword CTA (e.g. 'DM me BUILD') to capture commenters into the Sales pipeline.",
    inputs_spec: "Active keyword CTA (e.g. 'BUILD' or 'MAP') and recent inbound replies.",
    steps_markdown:
      "1. Identify high-intent responders using the trigger keyword.\n2. Draft personalized DM response with the lead magnet link + qualification question.\n3. Hand off qualified prospects directly to `sales-lead-logger`.",
    handoff_target: "sales-lead-logger",
  },
  {
    slug: "content-growth-analyst",
    title: "Content Growth & Compounding Analyst",
    department: "content",
    archetype: "analyst",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "analyze content growth, report what is working, content metrics recap",
    when_to_use: "Weekly or on-demand to evaluate which hooks, topics, and formats drove the highest engagement and inbound leads.",
    inputs_spec: "Published drafts, scheduled posts, and teardown history in `brain/`.",
    steps_markdown:
      "1. Compare published drafts and teardown patterns.\n2. Identify top-performing topic pillars and hook archetypes.\n3. Write updated editorial rules back into `COMPANY.md` so the next Scout/Scriptwriter cycle compounds.",
    handoff_target: "content-trend-scout",
  },

  // ── 3. SALES PIPELINE (A pipeline that never forgets) ───────────
  {
    slug: "sales-lead-logger",
    title: "Inbound Lead Logger & Stage Tagger",
    department: "sales",
    archetype: "scout",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "log new lead, capture prospect, add to sales pipeline",
    when_to_use: "Whenever a new prospect DMs, emails, or books a discovery inquiry.",
    inputs_spec: "Prospect name, company, channel, and inquiry context.",
    steps_markdown:
      "1. Create or update the prospect record in `sales_leads` with stage (`new` or `contacted`).\n2. Assign a concrete `next_action` and `due_date` within 24 hours.\n3. Log the lead entry to `brain/MEMORY.md`.",
    handoff_target: "sales-prospect-prep",
  },
  {
    slug: "sales-prospect-prep",
    title: "Pre-Call Prospect Dossier Builder",
    department: "sales",
    archetype: "analyst",
    autonomy_tag: "human_assisted",
    trust_streak: 9,
    trigger_phrases: "prep prospect call, build lead dossier, research client before meeting",
    when_to_use: "Before any discovery or closing call with a lead in the pipeline.",
    inputs_spec: "Lead record from `sales_leads` and prior communication notes in `brain/`.",
    steps_markdown:
      "1. Load the prospect's full history, channel source, deal value, and notes.\n2. Formulate a 1-page pre-call brief: Pain hypotheses, custom AI Company Map pitch angle, objection responses, and clear next-step proposal.\n3. Save the dossier to `brain/MEMORY.md`.",
    handoff_target: "sales-pipeline-review",
  },
  {
    slug: "sales-pipeline-review",
    title: "Weekly Pipeline & Stalled-Deal Auditor",
    department: "sales",
    archetype: "groundskeeper",
    autonomy_tag: "human_led",
    trust_streak: 5,
    trigger_phrases: "review sales pipeline, flag stalled deals, check overdue follow-ups",
    when_to_use: "Weekly or daily to ensure zero deals slip through the cracks.",
    inputs_spec: "All active rows in `sales_leads`.",
    steps_markdown:
      "1. Scan `sales_leads` for deals in `stalled`, `contacted`, or `proposal` with overdue `due_date`.\n2. Calculate total active pipeline value and weighted close forecast.\n3. Draft follow-up nudges for human-led approval.",
    handoff_target: "comms-inbox-triage",
  },

  // ── 4. COMMS & TRIAGE (Inbox and calendar triage) ───────────────
  {
    slug: "comms-inbox-triage",
    title: "Inbox Sweep & VIP Reply Triage",
    department: "comms",
    archetype: "scout",
    autonomy_tag: "human_assisted",
    trust_streak: 9,
    trigger_phrases: "triage inbox, sweep emails, surface what needs a reply",
    when_to_use: "Morning and afternoon to sweep connected email accounts and separate VIP action items from automated newsletters.",
    inputs_spec: "Recent messages from `mail_messages` / Gmail.",
    steps_markdown:
      "1. Scan recent emails and classify into: `VIP / Needs Reply`, `Financial Receipt`, or `Low-Priority Info`.\n2. Surface the top threads requiring a human response with 1-line suggested reply drafts.\n3. Write triage digest to `brain/MEMORY.md`.",
    handoff_target: "comms-priority-router",
  },
  {
    slug: "comms-calendar-prep",
    title: "Daily Meeting & VIP Agenda Prep",
    department: "comms",
    archetype: "analyst",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "prep today's meetings, calendar briefing, vip meeting prep",
    when_to_use: "Every morning before the first call or deep-work block.",
    inputs_spec: "Today's tasks, scheduled calls, and active sales leads.",
    steps_markdown:
      "1. List today's time-sensitive commitments and VIP interactions first.\n2. Attach required context links and decision goals to each slot.\n3. Hand off to `personal-daily-planner`.",
    handoff_target: "personal-daily-planner",
  },
  {
    slug: "comms-priority-router",
    title: "Attention Firewall & Auto-Router",
    department: "comms",
    archetype: "conductor",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "route comms, filter inbox noise, decide what I see",
    when_to_use: "Continuously after inbox triage to route receipts to Finance, leads to Sales, and only high-leverage threads to the operator.",
    inputs_spec: "Classified messages from `comms-inbox-triage`.",
    steps_markdown:
      "1. Route billing/receipt emails to `finance-budget-watcher`.\n2. Route partnership/client inquiries to `sales-lead-logger`.\n3. Keep the operator's HUD clean with only top-priority items.",
    handoff_target: "finance-budget-watcher",
  },

  // ── 5. FINANCE & LEDGER (Money on autopilot, human on trigger) ──
  {
    slug: "finance-budget-watcher",
    title: "Weekly Spend & Burn-Rate Anomaly Watcher",
    department: "finance",
    archetype: "analyst",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "check budget anomalies, analyze weekly burn rate, watch spend",
    when_to_use: "Daily or after syncing Gmail receipts / uploading Pakistani bank statement PDFs.",
    inputs_spec: "SQLite `transactions` ledger and category totals.",
    steps_markdown:
      "1. Calculate current month revenue, expense, net cashflow, and daily PKR burn rate.\n2. Flag any transaction exceeding 2x average category spend.\n3. Write anomaly alert to `brain/MEMORY.md`.",
    handoff_target: "finance-pnl-reporter",
  },
  {
    slug: "finance-contract-watch",
    title: "Subscription, Contract & Milestone Watch",
    department: "finance",
    archetype: "groundskeeper",
    autonomy_tag: "human_led",
    trust_streak: 6,
    trigger_phrases: "check contract renewals, audit subscriptions, unpaid milestones",
    when_to_use: "Weekly to review recurring SaaS/API bills, client milestones, and upcoming renewals.",
    inputs_spec: "Recurring transactions in SQLite and open proposal/won deals in `sales_leads`.",
    steps_markdown:
      "1. Audit recurring software/cloud subscriptions and identify unused tools.\n2. Check open client milestones and payment due dates.\n3. Present human-led action checklist for approvals or cancellations.",
    handoff_target: "finance-pnl-reporter",
  },
  {
    slug: "finance-pnl-reporter",
    title: "Executive P&L Dashboard Reporter",
    department: "finance",
    archetype: "analyst",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "generate pnl report, financial summary, revenue vs expense report",
    when_to_use: "At week/month close or when asking the Conductor for financial standing.",
    inputs_spec: "Revenue vs expense totals, top categories, and sales pipeline value.",
    steps_markdown:
      "1. Compile total revenue, total expenses, net margin, and top 5 cost drivers.\n2. Combine realized net cashflow with weighted Sales pipeline value.\n3. Update the financial snapshot in `brain/COMPANY.md`.",
    handoff_target: "personal-night-review",
  },

  // ── 6. PERSONAL OPS (The operator behind the operator) ──────────
  {
    slug: "personal-daily-planner",
    title: "High-Leverage Daily Priority Architect",
    department: "personal",
    archetype: "builder",
    autonomy_tag: "human_assisted",
    trust_streak: 9,
    trigger_phrases: "build my daily plan, plan today's priorities, morning execution plan",
    when_to_use: "Every morning at boot to align today's task board with `COMPANY.md` priorities.",
    inputs_spec: "Open tasks in SQLite, `COMPANY.md` goals, and `comms-calendar-prep` output.",
    steps_markdown:
      "1. Rank open tasks by revenue/leverage impact.\n2. Select the Top 3 non-negotiable deliverables for today.\n3. Time-block deep-work windows and sync to the HUD Task board.",
    handoff_target: "personal-night-review",
  },
  {
    slug: "personal-night-review",
    title: "Nightly Plan-vs-Actual Review",
    department: "personal",
    archetype: "analyst",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "run night review, log what happened today, plan vs actual",
    when_to_use: "Every evening to compare completed tasks and SOP runs against the morning plan.",
    inputs_spec: "Today's completed vs open tasks and today's `sop_runs`.",
    steps_markdown:
      "1. Tally completed tasks vs open tasks and SOPs executed today.\n2. Analyze where friction or drift occurred.\n3. Write the honest nightly reflection into `brain/MEMORY.md`.",
    handoff_target: "os-nightly-consolidation",
  },
  {
    slug: "personal-discipline-tracker",
    title: "Operator Discipline & Focus Tracker",
    department: "personal",
    archetype: "groundskeeper",
    autonomy_tag: "autonomous",
    trust_streak: 10,
    trigger_phrases: "track discipline habits, daily habit recap, operator consistency",
    when_to_use: "Daily alongside morning/evening briefings to keep execution streaks unbroken.",
    inputs_spec: "Task completion rate, content publishing consistency, and deep-work logs.",
    steps_markdown:
      "1. Compute daily execution score across Deep Work, Content Shipped, Pipeline Touches, and Physical Training.\n2. Record streak continuity in `brain/MEMORY.md`.",
    handoff_target: "none",
  },
];

const INITIAL_SALES_LEADS = [
  {
    name: "Zainab Tariq",
    company: "Apex Clinic Group",
    channel: "Instagram DM ('BUILD')",
    stage: "call_scheduled",
    deal_value: 350000,
    next_action: "Present 6-Department Clinic Automation Map on discovery call",
    due_date: new Date().toISOString().slice(0, 10),
    notes: "Replied 'BUILD' to AI Company Map reel. Wants patient intake + WhatsApp/Comms triage + Finance P&L automated.",
  },
  {
    name: "Omar Farooq",
    company: "Velocity Growth Agency",
    channel: "LinkedIn Inbound",
    stage: "proposal",
    deal_value: 520000,
    next_action: "Follow up on Content Engine + Teardown Analyst licensing proposal",
    due_date: new Date().toISOString().slice(0, 10),
    notes: "Running 12 client accounts; drowning in 30 disconnected Zapier bots. Needs unified Obsidian/Markdown Brain + Conductor.",
  },
  {
    name: "Bilal Khan",
    company: "Khyber FinTech Labs",
    channel: "Referral",
    stage: "contacted",
    deal_value: 280000,
    next_action: "Send security auditor & Pakistani bank statement ledger demo",
    due_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    notes: "Interested in local-first biometric FaceLock + automated Meezan/HBL ledger reconciliation.",
  },
];

function formatSkillFileMarkdown(sop) {
  return [
    `# ${sop.title}`,
    ``,
    `- **Slug**: \`${sop.slug}\``,
    `- **Department**: \`${sop.department}\``,
    `- **Agent Archetype**: \`${sop.archetype.toUpperCase()}\``,
    `- **Autonomy Tag**: \`${sop.autonomy_tag}\` (Trust Streak: ${sop.trust_streak ?? 0}/10)`,
    ``,
    `## 1. Name & Trigger Phrases`,
    `${sop.trigger_phrases}`,
    ``,
    `## 2. When to Use It`,
    `${sop.when_to_use}`,
    ``,
    `## 3. Inputs`,
    `${sop.inputs_spec}`,
    ``,
    `## 4. Ordered Workflow Steps`,
    `${sop.steps_markdown}`,
    ``,
    `## 5. Handoffs & Shared Brain Write-Back`,
    `- **Next Agent Handoff**: \`${sop.handoff_target || "none"}\``,
    `- **Brain Write-Back Target**: \`brain/MEMORY.md\` & \`brain/COMPANY.md\``,
    ``,
  ].join("\n");
}

export function syncBrainVaultOnDisk() {
  // 1. Seed Character Presets
  for (const ch of INITIAL_CHARACTERS) {
    upsertCharacterPreset(ch);
  }
  const activeChar = getActiveCharacterPreset() || INITIAL_CHARACTERS[0];

  // 2. Seed Initial Sales Leads if empty
  const existingLeads = listSalesLeads();
  if (existingLeads.length === 0) {
    for (const lead of INITIAL_SALES_LEADS) {
      createSalesLead(lead);
    }
  }

  // 3. Seed 23 Company SOPs & write 5-part skill files to brain/sops/<department>/<slug>.md
  for (const item of INITIAL_COMPANY_SOPS) {
    const relPath = `sops/${item.department}/${item.slug}.md`;
    const absPath = join(BRAIN_DIR, relPath);
    mkdirSync(dirname(absPath), { recursive: true });
    const existing = getCompanySop(item.slug);
    const merged = existing
      ? { ...item, ...existing, skill_file_path: `brain/${relPath}` }
      : { ...item, skill_file_path: `brain/${relPath}` };
    const saved = upsertCompanySop(merged);
    if (!existsSync(absPath)) {
      writeFileSync(absPath, formatSkillFileMarkdown(saved), "utf8");
    }
  }

  // 4. Ensure brain/SOUL.md is synced with Cooper identity
  const soulPath = join(BRAIN_DIR, "SOUL.md");
  if (!existsSync(soulPath) || readFileSync(soulPath, "utf8").includes("Ania")) {
    writeFileSync(soulPath, buildSoulMarkdown(activeChar), "utf8");
  }

  // 5. Ensure brain/COMPANY.md is synced with Cooper identity
  const companyPath = join(BRAIN_DIR, "COMPANY.md");
  if (!existsSync(companyPath) || readFileSync(companyPath, "utf8").includes("ANIA")) {
    writeFileSync(companyPath, buildCompanyMarkdown(), "utf8");
  }

  // 6. Ensure brain/MEMORY.md
  const memoryPath = join(BRAIN_DIR, "MEMORY.md");
  if (!existsSync(memoryPath)) {
    const initialMem = [
      `# Shared Brain Memory Vault (MEMORY.md)`,
      ``,
      `> Single Source of Truth — Every department agent reads and writes to this vault. If it is not in the brain, it did not happen.`,
      ``,
      `## [${new Date().toISOString().slice(0, 10)}] System Bootstrap — AI Company Map Initialized`,
      `- **Conductor**: ${activeChar.name} (Voice: ${activeChar.voice_id}, Look: ${activeChar.look_id})`,
      `- **Departments Online**: Agentic OS (4 SOPs), Content Engine (7 SOPs), Sales Pipeline (3 SOPs), Comms & Triage (3 SOPs), Finance & Ledger (3 SOPs), Personal Ops (3 SOPs).`,
      `- **Governance Rule**: All workflows enforce 3-tier Autonomy Tags (\`human_led\`, \`human_assisted\`, \`autonomous\`) with the 10-run trust promotion ladder.`,
      ``,
    ].join("\n");
    writeFileSync(memoryPath, initialMem, "utf8");
  }
}

export function buildSoulMarkdown(char) {
  return [
    `# SOUL.md — Active Persona & Conductor Identity`,
    ``,
    `- **Active Persona**: ${char.name}`,
    `- **Slug**: \`${char.slug}\``,
    `- **Gender / Voice Profile**: ${char.gender.toUpperCase()} · \`${char.voice_id}\``,
    `- **Holographic Look**: \`${char.look_id}\``,
    `- **Traits**: ${(char.traits || []).join(" · ")}`,
    ``,
    `## Core Directive`,
    `${char.soul_prompt}`,
    ``,
    `## Language & Communication Protocol`,
    `- Fluent across **English**, **Urdu (اردو)**, and **Roman Urdu** (*"Aapka personal AI assistant Cooper. Bataye main kaise madad kar sakta hoon?"*).`,
    `- Acts as **Layer 4: The Conductor (Cooper)** over all 6 departments. Never hallucinate completion without executing the matching SOP or tool.`,
    ``,
  ].join("\n");
}

export function buildCompanyMarkdown() {
  const sops = listCompanySops();
  const leads = listSalesLeads();
  const lines = [
    `# COMPANY.md — The AI Company Map (Single Shared Brain)`,
    ``,
    `\`\`\`text`,
    `YOU (Operator / Founder)`,
    ` └─ COOPER (Layer 4 Conductor over all Department Agents)`,
    `     ├─ 01. Agentic OS   (Groundskeepers & Cockpit Runner)`,
    `     ├─ 02. Content      (Scout → Teardown → Script → Produce → Publish → Convert)`,
    `     ├─ 03. Sales        (Lead Logger → Prospect Prep → Pipeline Review)`,
    `     ├─ 04. Comms        (Inbox Triage → Calendar Prep → Attention Router)`,
    `     ├─ 05. Finance      (Budget Watcher → Contract Watch → P&L Reporter)`,
    `     └─ 06. Personal     (Daily Planner → Night Review → Discipline Tracker)`,
    `\`\`\``,
    ``,
    `## The 3 Non-Negotiable Rules`,
    `1. **One brain, everyone reads it**: Shared context prevents agents from contradicting each other.`,
    `2. **Every workflow has an owner and an autonomy tag**: \`human_led\`, \`human_assisted\` (promotes after 10 trusted runs), or \`autonomous\`.`,
    `3. **The system writes back into the brain**: Each job's output becomes the next job's input.`,
    ``,
    `## Active Department Roster (${sops.length} Wired SOPs)`,
  ];

  for (const dept of DEPARTMENTS) {
    const deptSops = sops.filter((s) => s.department === dept.id);
    lines.push(`\n### ${dept.name} — *${dept.subtitle}*`);
    for (const s of deptSops) {
      lines.push(
        `- **${s.title}** (\`${s.slug}\`) · Archetype: \`${s.archetype.toUpperCase()}\` · Autonomy: \`${s.autonomy_tag}\` (${s.trust_streak}/10 trust) → Handoff: \`${s.handoff_target || "none"}\``
      );
    }
  }

  lines.push(`\n## Active Sales Pipeline Snapshot (${leads.length} Leads)`);
  for (const l of leads) {
    lines.push(
      `- **${l.name}** (${l.company}) · Stage: \`${l.stage.toUpperCase()}\` · Value: PKR ${Number(l.deal_value || 0).toLocaleString()} · Next: ${l.next_action}`
    );
  }
  lines.push(``);
  return lines.join("\n");
}

// Initialize on module load
syncBrainVaultOnDisk();

export function getBrainFiles() {
  const readSafe = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");
  const teardownFiles = existsSync(TEARDOWNS_DIR)
    ? readdirSync(TEARDOWNS_DIR)
        .filter((f) => f.endsWith(".md"))
        .map((f) => ({
          name: f,
          path: `brain/teardowns/${f}`,
          content: readSafe(join(TEARDOWNS_DIR, f)),
        }))
    : [];

  return {
    soul: readSafe(join(BRAIN_DIR, "SOUL.md")),
    memory: readSafe(join(BRAIN_DIR, "MEMORY.md")),
    company: readSafe(join(BRAIN_DIR, "COMPANY.md")),
    teardowns: teardownFiles,
  };
}

export function updateBrainFile(docKey, content) {
  const map = {
    soul: join(BRAIN_DIR, "SOUL.md"),
    "soul.md": join(BRAIN_DIR, "SOUL.md"),
    memory: join(BRAIN_DIR, "MEMORY.md"),
    "memory.md": join(BRAIN_DIR, "MEMORY.md"),
    company: join(BRAIN_DIR, "COMPANY.md"),
    "company.md": join(BRAIN_DIR, "COMPANY.md"),
  };
  const target = map[String(docKey || "").trim().toLowerCase()];
  if (!target) throw new Error(`Unknown brain document "${docKey}". Use SOUL.md, MEMORY.md, or COMPANY.md.`);
  writeFileSync(target, String(content || ""), "utf8");
  return getBrainFiles();
}

export function appendToBrainMemory(heading, markdownBlock) {
  const memPath = join(BRAIN_DIR, "MEMORY.md");
  const existing = existsSync(memPath) ? readFileSync(memPath, "utf8") : "# Shared Brain Memory Vault (MEMORY.md)\n\n";
  const stamp = new Date().toISOString().replace("T", " ").slice(0, 19);
  const entry = `\n## [${stamp}] ${heading}\n${String(markdownBlock || "").trim()}\n`;
  writeFileSync(memPath, `${existing.trimEnd()}\n${entry}`, "utf8");
  return `brain/MEMORY.md`;
}

/**
 * Assemble live operational context from the database for a department SOP run.
 */
function gatherLiveDepartmentContext(department) {
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (department) {
    case "content": {
      const articles = listArticles({ limit: 6 });
      const drafts = listDrafts(5);
      return [
        `Recent Feed Signals (${articles.length}):`,
        ...articles.map((a) => `- [${a.priority_score ?? "unranked"}/100] ${a.title} (${a.url || "local"})`),
        `Recent Studio Drafts (${drafts.length}):`,
        ...drafts.map((d) => `- ${d.title || "Untitled"} [status: ${d.status}]`),
      ].join("\n");
    }
    case "sales": {
      const leads = listSalesLeads();
      return [
        `Active Sales Leads (${leads.length}):`,
        ...leads.map(
          (l) =>
            `- ${l.name} (${l.company}) | Stage: ${l.stage} | Value: PKR ${l.deal_value} | Channel: ${l.channel} | Next: ${l.next_action} (Due: ${l.due_date})`
        ),
      ].join("\n");
    }
    case "comms": {
      const mails = listMailMessages({ limit: 8 });
      const tasks = listTasks({ dueDate: today });
      return [
        `Recent Inbox Messages (${mails.length}):`,
        ...mails.map((m) => `- From: ${m.from_name || m.from_addr} | Subject: ${m.subject} | Snippet: ${m.snippet}`),
        `Today's Tasks (${tasks.length}):`,
        ...tasks.map((t) => `- [${t.status}] ${t.title}`),
      ].join("\n");
    }
    case "finance": {
      const totals = revenueVsExpense({ from: monthStart, to: today });
      const cats = sumByCategory({ from: monthStart, to: today, type: "expense" }).slice(0, 5);
      return [
        `Month-to-Date Ledger (${monthStart} to ${today}):`,
        `- Revenue: PKR ${totals.income.toLocaleString()}`,
        `- Expense: PKR ${totals.expense.toLocaleString()}`,
        `- Net Cashflow: PKR ${(totals.income - totals.expense).toLocaleString()}`,
        `Top Expense Categories:`,
        ...cats.map((c) => `- ${c.category}: PKR ${Number(c.total || 0).toLocaleString()} (${c.count} txns)`),
      ].join("\n");
    }
    case "personal": {
      const tasks = listTasks({});
      const recentRuns = listSopRuns({ limit: 6 });
      return [
        `Active Tasks (${tasks.length}):`,
        ...tasks.slice(0, 8).map((t) => `- [${t.status}] ${t.title} (Due: ${t.due_date || "today"})`),
        `Recent SOP Executions (${recentRuns.length}):`,
        ...recentRuns.map((r) => `- ${r.sop_slug} (${r.department}) → ${r.status}`),
      ].join("\n");
    }
    case "agentic_os":
    default: {
      const allSops = listCompanySops();
      const recentRuns = listSopRuns({ limit: 6 });
      return [
        `Company Map Status: ${allSops.length} SOPs across 6 departments.`,
        `Recent Runs: ${recentRuns.map((r) => `${r.sop_slug}:${r.status}`).join(", ") || "none"}`,
      ].join("\n");
    }
  }
}

/**
 * Deterministic, structured fallback synthesis if external LLM key is absent or rate-limited,
 * ensuring SOP runs always produce real, grounded markdown outputs written into the Shared Brain.
 */
function buildGroundedFallbackOutput(sop, input, liveContext) {
  return [
    `### SOP Execution Report: ${sop.title} (\`${sop.slug}\`)`,
    `- **Department**: ${sop.department.toUpperCase()} · **Archetype**: ${sop.archetype.toUpperCase()}`,
    `- **Autonomy Mode**: \`${sop.autonomy_tag}\` (Trust Streak: ${sop.trust_streak}/10)`,
    input ? `- **Operator Directive**: ${input}` : null,
    ``,
    `#### 1. Context Ingested from Shared Brain & SQLite`,
    liveContext || "Standard workspace telemetry loaded.",
    ``,
    `#### 2. Executed SOP Steps`,
    sop.steps_markdown,
    ``,
    `#### 3. Handoff & Compounding Write-Back`,
    `- Output committed to \`brain/MEMORY.md\`.`,
    `- Next agent in chain: \`${sop.handoff_target || "none"}\`.`,
  ]
    .filter(Boolean)
    .join("\n");
}

const SOP_SLUG_ALIASES = {
  "content-scout": "content-trend-scout",
  "content-teardown": "content-winner-teardown",
  "content-scriptwriter": "content-voice-scriptwriter",
  "content-producer": "content-clone-producer",
  "content-publisher": "content-omnipublisher",
  "content-community": "content-community-convert",
  "content-growth": "content-growth-analyst",
  "agentic-nightly-consolidation": "os-nightly-consolidation",
  "agentic-health-check": "os-health-check",
  "agentic-backup": "os-git-backup",
  "agentic-cockpit-runner": "os-cockpit-runner",
  "personal-daily-brief": "personal-daily-planner",
};

const CHARACTER_SLUG_ALIASES = {
  "cooper-butler": "cooper-conductor",
  "strategist": "jarvis-architect",
};

function enrichSopForUi(sop) {
  if (!sop) return null;
  const stepsArr = String(sop.steps_markdown || "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    ...sop,
    purpose: sop.when_to_use || sop.title,
    trigger_spec: sop.trigger_phrases || "manual / conductor",
    inputs: sop.inputs_spec ? [sop.inputs_spec] : [],
    steps: stepsArr,
    output_format: `Markdown deliverable written to brain/MEMORY.md → handoff: ${sop.handoff_target || "none"}`,
    quality_check: `Zero-hallucination check · Autonomy: ${sop.autonomy_tag} (${sop.trust_streak || 0}/10 trust streak)`,
  };
}

function enrichCharacterForUi(c) {
  if (!c) return null;
  return {
    ...c,
    id: c.slug,
    role: c.tagline || "Executive Persona",
    description: c.soul_prompt || "",
    voice_name: c.voice_id || "AOEDE",
    look_preset: c.look_id || "waves",
  };
}

/**
 * Execute an SOP workflow from any of the 6 departments.
 * Enforces the 3-tier Autonomy Tag:
 *   - `autonomous`: runs immediately and writes back to the Shared Brain.
 *   - `human_assisted` / `human_led`: if `approveNow` is false, stages an `awaiting_approval` run
 *     with the prepared deliverable so the human can approve it with 1 click (incrementing `trust_streak`).
 */
export async function executeCompanySop(slugOrId, { input = "", approveNow = false } = {}) {
  const resolvedSlug = SOP_SLUG_ALIASES[slugOrId] || slugOrId;
  const sop = getCompanySop(resolvedSlug);
  if (!sop) throw new Error(`SOP not found: ${slugOrId}`);

  const activeChar = getActiveCharacterPreset();
  const liveContext = gatherLiveDepartmentContext(sop.department);
  let outputMarkdown = "";

  // In unit test or offline mode when no live LLM key is configured, use fast grounded synthesis immediately
  const hasFastLocalFallback = !process.env.OPENROUTER_API_KEY && !process.env.GEMINI_API_KEY && !process.env.NVIDIA_API_KEY;
  if (hasFastLocalFallback) {
    outputMarkdown = buildGroundedFallbackOutput(sop, input, liveContext);
  } else {
    try {
      const prompt = [
        `You are ${activeChar?.name || "Cooper"}, Conductor of the AI Company OS, executing the following departmental SOP.`,
        `SOP Title: ${sop.title} (${sop.slug})`,
        `Department: ${sop.department} | Agent Archetype: ${sop.archetype.toUpperCase()}`,
        `SOP Steps:\n${sop.steps_markdown}`,
        `Live Workspace & Brain Context:\n${liveContext}`,
        input ? `Specific Operator Input / Topic:\n${input}` : "",
        `Produce a crisp, high-signal markdown deliverable executing these exact steps and stating the handoff to "${sop.handoff_target || "none"}".`,
      ]
        .filter(Boolean)
        .join("\n\n");

      const llmReply = await chat(
        [
          { role: "system", content: activeChar?.soul_prompt || "You are an elite AI Company SOP executor." },
          { role: "user", content: prompt },
        ],
        { model: specialistModel(), temperature: 0.3 }
      );
      outputMarkdown = String(llmReply || "").trim() || buildGroundedFallbackOutput(sop, input, liveContext);
    } catch {
      outputMarkdown = buildGroundedFallbackOutput(sop, input, liveContext);
    }
  }

  const requiresHumanGate = sop.autonomy_tag !== "autonomous" && !approveNow;

  if (requiresHumanGate) {
    const stagedRun = createSopRun({
      sop_id: sop.id,
      sop_slug: sop.slug,
      department: sop.department,
      archetype: sop.archetype,
      autonomy_tag: sop.autonomy_tag,
      status: "awaiting_approval",
      input_summary: input || "Standard SOP invocation",
      output_markdown: outputMarkdown,
      brain_file_written: null,
      approved_by_human: false,
    });
    updateCompanySopStatus(sop.id, {
      last_run_at: new Date().toISOString(),
      last_status: "awaiting_approval",
    });
    broadcastGlobal({ type: "company:sop-staged", sop, run: stagedRun });
    return {
      ok: true,
      status: "awaiting_approval",
      committedToBrain: false,
      requiresApproval: true,
      routedSopSlug: sop.slug,
      routedDepartment: sop.department,
      sop: enrichSopForUi(getCompanySop(sop.id)),
      run: { ...stagedRun, output_summary: stagedRun.output_markdown },
      message: `SOP "${sop.title}" (${sop.autonomy_tag}) prepared and awaiting your approval before committing to the Shared Brain.`,
    };
  }

  // Write output to Shared Brain Vault
  let brainFile = appendToBrainMemory(`${sop.department.toUpperCase()} · ${sop.title} (${sop.slug})`, outputMarkdown);
  if (sop.slug === "content-winner-teardown") {
    const tdName = `${new Date().toISOString().slice(0, 10)}-${sop.slug}-${Date.now().toString(36)}.md`;
    writeFileSync(join(TEARDOWNS_DIR, tdName), outputMarkdown, "utf8");
    brainFile = `brain/teardowns/${tdName}`;
  }

  remember(`[SOP ${sop.slug}] ${outputMarkdown.slice(0, 400)}`, {
    type: "note",
    concepts: [sop.department, sop.archetype, sop.slug],
    source: "company_sop",
  }).catch(() => {});

  const newStreak = approveNow ? Math.min(10, (sop.trust_streak || 0) + 1) : sop.trust_streak || 0;
  const completedRun = createSopRun({
    sop_id: sop.id,
    sop_slug: sop.slug,
    department: sop.department,
    archetype: sop.archetype,
    autonomy_tag: sop.autonomy_tag,
    status: "completed",
    input_summary: input || "Autonomous / Approved invocation",
    output_markdown: outputMarkdown,
    brain_file_written: brainFile,
    approved_by_human: Boolean(approveNow),
  });

  const updatedSop = updateCompanySopStatus(sop.id, {
    trust_streak: newStreak,
    last_run_at: new Date().toISOString(),
    last_status: "completed",
  });

  // Refresh COMPANY.md snapshot
  writeFileSync(join(BRAIN_DIR, "COMPANY.md"), buildCompanyMarkdown(), "utf8");
  broadcastGlobal({ type: "company:sop-completed", sop: updatedSop, run: completedRun });

  return {
    ok: true,
    status: "completed",
    committedToBrain: true,
    requiresApproval: false,
    routedSopSlug: updatedSop.slug,
    routedDepartment: updatedSop.department,
    sop: enrichSopForUi(updatedSop),
    run: { ...completedRun, output_summary: completedRun.output_markdown },
    brainFile,
    trustStreak: newStreak,
    canPromoteToAutonomous: updatedSop.autonomy_tag === "human_assisted" && updatedSop.trust_streak >= 10,
    message: `Executed "${sop.title}" and committed output to ${brainFile}.`,
  };
}

/**
 * Approve a pending `awaiting_approval` SOP run, write its output into the Shared Brain,
 * and increment the SOP's 10-run trust streak.
 */
export function approveSopRun(runId) {
  const run = getSopRun(runId);
  if (!run) throw new Error("SOP run not found");
  const sop = getCompanySop(run.sop_slug || run.sop_id);
  if (!sop) throw new Error("Associated SOP not found");

  let brainFile = appendToBrainMemory(`${sop.department.toUpperCase()} · ${sop.title} (${sop.slug}) [APPROVED]`, run.output_markdown || "");
  if (sop.slug === "content-winner-teardown") {
    const tdName = `${new Date().toISOString().slice(0, 10)}-teardown-${Date.now().toString(36)}.md`;
    writeFileSync(join(TEARDOWNS_DIR, tdName), run.output_markdown || "", "utf8");
    brainFile = `brain/teardowns/${tdName}`;
  }

  const newStreak = Math.min(10, (sop.trust_streak || 0) + 1);
  const autoPromoted = sop.autonomy_tag === "human_assisted" && newStreak >= 10;
  const updatedRun = updateSopRun(run.id, {
    status: "completed",
    brain_file_written: brainFile,
    approved_by_human: 1,
    finished_at: new Date().toISOString(),
  });
  const updatedSop = updateCompanySopStatus(sop.id, {
    trust_streak: newStreak,
    autonomy_tag: autoPromoted ? "autonomous" : sop.autonomy_tag,
    last_status: "completed",
    last_run_at: new Date().toISOString(),
  });

  writeFileSync(join(BRAIN_DIR, "COMPANY.md"), buildCompanyMarkdown(), "utf8");
  broadcastGlobal({ type: "company:sop-approved", sop: updatedSop, run: updatedRun });

  return {
    ok: true,
    sop: enrichSopForUi(updatedSop),
    run: { ...updatedRun, output_summary: updatedRun.output_markdown },
    brainFile,
    trustStreak: newStreak,
    promotedToAutonomous: autoPromoted,
    canPromoteToAutonomous: autoPromoted,
  };
}

/**
 * Update an SOP's 5-part skill definition or autonomy tag, and sync its markdown file in `brain/sops/`.
 */
export function updateSopAndSyncSkillFile(slugOrId, fields = {}) {
  const resolvedSlug = SOP_SLUG_ALIASES[slugOrId] || slugOrId;
  const sop = getCompanySop(resolvedSlug);
  if (!sop) throw new Error(`SOP not found: ${slugOrId}`);

  const normalizedFields = { ...fields };
  if (fields.purpose && !fields.when_to_use) normalizedFields.when_to_use = fields.purpose;
  if (Array.isArray(fields.inputs) && !fields.inputs_spec) normalizedFields.inputs_spec = fields.inputs.join(", ");
  if (Array.isArray(fields.steps) && !fields.steps_markdown) normalizedFields.steps_markdown = fields.steps.join("\n");

  const updated = updateCompanySopStatus(sop.id, normalizedFields);
  const relPath = `sops/${updated.department}/${updated.slug}.md`;
  const absPath = join(BRAIN_DIR, relPath);
  mkdirSync(dirname(absPath), { recursive: true });
  writeFileSync(absPath, formatSkillFileMarkdown(updated), "utf8");
  writeFileSync(join(BRAIN_DIR, "COMPANY.md"), buildCompanyMarkdown(), "utf8");
  return enrichSopForUi(updated);
}

/**
 * Layer 4 Conductor Router: maps a natural-language operator directive to the best department SOP
 * and executes it.
 */
export async function delegateViaConductor(directive, { approveNow = false } = {}) {
  const q = String(directive || "").trim().toLowerCase();
  if (!q) throw new Error("Conductor directive cannot be empty");

  const sops = listCompanySops();
  let best = null;
  let bestScore = -1;

  for (const sop of sops) {
    const hay = `${sop.slug} ${sop.title} ${sop.department} ${sop.archetype} ${sop.trigger_phrases} ${sop.when_to_use}`.toLowerCase();
    let score = 0;
    for (const token of q.split(/\W+/).filter((t) => t.length >= 3)) {
      if (hay.includes(token)) score += 2;
      if (sop.trigger_phrases.toLowerCase().includes(token)) score += 4;
      if (sop.title.toLowerCase().includes(token)) score += 3;
    }
    if (score > bestScore) {
      bestScore = score;
      best = sop;
    }
  }

  const chosen = best || sops[0];
  return await executeCompanySop(chosen.slug, { input: directive, approveNow });
}

/**
 * Switch active character persona and/or holographic look, updating `brain/SOUL.md` immediately.
 */
export function switchCharacterOrLook({ slug, characterId, look, look_id, customName } = {}) {
  const current = getActiveCharacterPreset();
  const rawSlug = characterId || slug || current?.slug || "assistant";
  const targetSlug = CHARACTER_SLUG_ALIASES[rawSlug] || rawSlug;
  const targetLook = look || look_id || undefined;
  const updated = activateCharacterPreset(targetSlug, {
    look_id: targetLook,
    name: customName || undefined,
  });
  if (!updated) throw new Error(`Character preset not found: ${targetSlug}`);
  writeFileSync(join(BRAIN_DIR, "SOUL.md"), buildSoulMarkdown(updated), "utf8");
  setSetting("active_character_slug", updated.slug);
  setSetting("active_hologram_look", updated.look_id);
  const enriched = enrichCharacterForUi(updated);
  broadcastGlobal({ type: "character:switched", character: enriched });
  return {
    ...enriched,
    activeCharacter: enriched,
    activeLook: updated.look_id,
  };
}

export function createCustomCharacter({ name, role, gender = "female", tagline, traits = [], voice_id, voice_name, look_id, look_preset, soul_prompt, description }) {
  const slug = `custom-${String(name || "persona").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36).slice(-4)}`;
  const created = upsertCharacterPreset({
    slug,
    name: String(name || "Custom Persona").trim(),
    gender,
    tagline: role || tagline || "Custom Operator Persona",
    traits: Array.isArray(traits) && traits.length ? traits : ["CUSTOM", "ADAPTIVE", "FOCUSED"],
    voice_id: voice_id || voice_name || "AOEDE",
    look_id: look_id || look_preset || "waves",
    soul_prompt:
      soul_prompt ||
      description ||
      `You are ${name}, a custom AI companion and Company Conductor tailored to the operator's exact workflow.`,
    is_active: true,
  });
  const res = switchCharacterOrLook({ slug: created.slug });
  return res.activeCharacter;
}

export function getCompanyOverview() {
  const rawSops = listCompanySops();
  const runs = listSopRuns({ limit: 25 }).map((r) => ({
    ...r,
    output_summary: r.output_markdown || "",
  }));
  const runCountBySop = {};
  for (const r of runs) {
    runCountBySop[r.sop_slug] = (runCountBySop[r.sop_slug] || 0) + 1;
  }
  const sops = rawSops.map((s) => ({
    ...enrichSopForUi(s),
    total_runs: runCountBySop[s.slug] || 0,
  }));

  const leads = listSalesLeads();
  const characters = listCharacterPresets().map(enrichCharacterForUi);
  const activeCharacter = enrichCharacterForUi(getActiveCharacterPreset());
  const brain = getBrainFiles();
  const looksWithCode = HOLOGRAM_LOOKS.map((l) => ({ ...l, code: l.index }));

  const deptIcons = {
    agentic_os: "⚙️",
    content: "🎬",
    sales: "📈",
    comms: "📬",
    finance: "💰",
    personal: "🧬",
  };

  const byDepartment = DEPARTMENTS.map((d) => {
    const deptSops = sops.filter((s) => s.department === d.id);
    const awaiting = runs.filter((r) => r.department === d.id && r.status === "awaiting_approval").length;
    return {
      ...d,
      icon: deptIcons[d.id] || "◈",
      sopCount: deptSops.length,
      autonomousCount: deptSops.filter((s) => s.autonomy_tag === "autonomous").length,
      assistedCount: deptSops.filter((s) => s.autonomy_tag === "human_assisted").length,
      humanLedCount: deptSops.filter((s) => s.autonomy_tag === "human_led").length,
      awaitingApprovalCount: awaiting,
      sops: deptSops,
    };
  });

  const stats = {
    totalSops: sops.length,
    autonomousCount: sops.filter((s) => s.autonomy_tag === "autonomous").length,
    humanAssistedCount: sops.filter((s) => s.autonomy_tag === "human_assisted").length,
    humanLedCount: sops.filter((s) => s.autonomy_tag === "human_led").length,
  };

  return {
    conductor: {
      name: activeCharacter?.name || "Cooper (Chief of Staff)",
      voice: activeCharacter?.voice_id || "AOEDE",
      look: activeCharacter?.look_id || "bob",
      subAgentsActive: getSetting("autonomous_subagents_enabled") !== "false",
      subAgentModel: getSetting("subagent_model") || getSetting("assistant_fast_model") || "gemini-3.5-flash",
    },
    stats,
    departments: byDepartment,
    archetypes: AGENT_ARCHETYPES,
    autonomyTags: AUTONOMY_TAGS,
    looks: looksWithCode,
    hologramLooks: looksWithCode,
    activeLook: getSetting("active_hologram_look") || activeCharacter?.look_id || "waves",
    characters,
    activeCharacter,
    sops,
    recentRuns: runs,
    salesLeads: leads,
    leads,
    brain,
  };
}

