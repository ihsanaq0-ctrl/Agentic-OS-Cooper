# Cross-Platform Schedule Publisher

- **Slug**: `content-omnipublisher`
- **Department**: `content`
- **Agent Archetype**: `PUBLISHER`
- **Autonomy Tag**: `human_assisted` (Trust Streak: 6/10)

## 1. Name & Trigger Phrases
publish content draft, schedule cross-post, ship to linkedin and x

## 2. When to Use It
When a completed draft + visual asset is ready to ship to LinkedIn, X/Twitter, Instagram, Telegram, or Discord.

## 3. Inputs
Approved Studio Draft ID and target platforms.

## 4. Ordered Workflow Steps
1. Verify human approval gate (or 10/10 trust autonomy).
2. Format platform-specific overrides (LinkedIn long-form, X <280 char punchy hook, Telegram/Discord broadcast).
3. Dispatch or schedule post and log published URLs to `MEMORY.md`.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `content-community-convert`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
