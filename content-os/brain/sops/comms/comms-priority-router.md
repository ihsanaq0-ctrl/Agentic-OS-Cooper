# Attention Firewall & Auto-Router

- **Slug**: `comms-priority-router`
- **Department**: `comms`
- **Agent Archetype**: `CONDUCTOR`
- **Autonomy Tag**: `autonomous` (Trust Streak: 10/10)

## 1. Name & Trigger Phrases
route comms, filter inbox noise, decide what I see

## 2. When to Use It
Continuously after inbox triage to route receipts to Finance, leads to Sales, and only high-leverage threads to the operator.

## 3. Inputs
Classified messages from `comms-inbox-triage`.

## 4. Ordered Workflow Steps
1. Route billing/receipt emails to `finance-budget-watcher`.
2. Route partnership/client inquiries to `sales-lead-logger`.
3. Keep the operator's HUD clean with only top-priority items.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `finance-budget-watcher`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
