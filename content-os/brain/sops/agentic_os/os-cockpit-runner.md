# Cockpit Queue Daemon

- **Slug**: `os-cockpit-runner`
- **Department**: `agentic_os`
- **Agent Archetype**: `CONDUCTOR`
- **Autonomy Tag**: `autonomous` (Trust Streak: 10/10)

## 1. Name & Trigger Phrases
run cockpit queue, execute pending sops, dispatch jobs

## 2. When to Use It
Continuously coordinates queued department jobs and routes human-assisted runs to the approval gate.

## 3. Inputs
Pending SOP queue and department autonomy tags.

## 4. Ordered Workflow Steps
1. Inspect pending SOP runs across all 6 departments.
2. Execute `autonomous` runs immediately.
3. Surface `human_assisted` runs in the HUD approval queue.
4. Log completion metrics back to the Shared Brain.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `all-departments`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
