# Nightly Brain Consolidation

- **Slug**: `os-nightly-consolidation`
- **Department**: `agentic_os`
- **Agent Archetype**: `GROUNDSKEEPER`
- **Autonomy Tag**: `autonomous` (Trust Streak: 10/10)

## 1. Name & Trigger Phrases
consolidate brain, nightly cleanup, clean memory vault

## 2. When to Use It
Every night or after heavy multi-agent sessions to deduplicate loose notes, index today's outputs, and set up tomorrow's priority context.

## 3. Inputs
Recent SOP runs, MEMORY.md entries, and unindexed SQLite memories.

## 4. Ordered Workflow Steps
1. Scan today's completed SOP runs and conversation notes.
2. Distill key facts, winning hooks, and open blockers into a structured daily digest.
3. Append the consolidated digest to `brain/MEMORY.md` and prune redundant noise.
4. Queue tomorrow's top 3 recommended actions in `COMPANY.md`.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `personal-daily-planner`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
