# Vault & System Health Check

- **Slug**: `os-health-check`
- **Department**: `agentic_os`
- **Agent Archetype**: `GROUNDSKEEPER`
- **Autonomy Tag**: `autonomous` (Trust Streak: 10/10)

## 1. Name & Trigger Phrases
system health check, audit vault drift, check broken links

## 2. When to Use It
Before launching batch campaigns or when verifying that all 6 departments, AI providers, and markdown skill files are synchronized.

## 3. Inputs
Department SOP catalog, active AI provider keys, and brain/ directory tree.

## 4. Ordered Workflow Steps
1. Verify all 5-part SOP markdown files exist in `brain/sops/`.
2. Check database connectivity, active LLM provider routing, and sidecar ports.
3. Flag any stale drafts, overdue tasks, or stalled sales leads.
4. Write health audit summary to `brain/MEMORY.md`.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `os-cockpit-runner`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
