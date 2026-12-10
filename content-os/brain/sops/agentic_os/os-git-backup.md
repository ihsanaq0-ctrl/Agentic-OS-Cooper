# Automated Vault Snapshot & Backup

- **Slug**: `os-git-backup`
- **Department**: `agentic_os`
- **Agent Archetype**: `GROUNDSKEEPER`
- **Autonomy Tag**: `autonomous` (Trust Streak: 10/10)

## 1. Name & Trigger Phrases
backup brain vault, snapshot sops, save company state

## 2. When to Use It
On schedule or after editing SOP skill files and character personas.

## 3. Inputs
All markdown files in `brain/` and active SQLite settings.

## 4. Ordered Workflow Steps
1. Flush all in-memory SOP and persona changes to `brain/SOUL.md`, `brain/COMPANY.md`, and `brain/sops/`.
2. Record a timestamped snapshot manifest in `brain/MEMORY.md`.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `none`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
