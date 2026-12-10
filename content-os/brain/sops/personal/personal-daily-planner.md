# High-Leverage Daily Priority Architect

- **Slug**: `personal-daily-planner`
- **Department**: `personal`
- **Agent Archetype**: `BUILDER`
- **Autonomy Tag**: `human_assisted` (Trust Streak: 9/10)

## 1. Name & Trigger Phrases
build my daily plan, plan today's priorities, morning execution plan

## 2. When to Use It
Every morning at boot to align today's task board with `COMPANY.md` priorities.

## 3. Inputs
Open tasks in SQLite, `COMPANY.md` goals, and `comms-calendar-prep` output.

## 4. Ordered Workflow Steps
1. Rank open tasks by revenue/leverage impact.
2. Select the Top 3 non-negotiable deliverables for today.
3. Time-block deep-work windows and sync to the HUD Task board.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `personal-night-review`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
