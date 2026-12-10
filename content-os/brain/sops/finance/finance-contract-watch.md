# Subscription, Contract & Milestone Watch

- **Slug**: `finance-contract-watch`
- **Department**: `finance`
- **Agent Archetype**: `GROUNDSKEEPER`
- **Autonomy Tag**: `human_led` (Trust Streak: 6/10)

## 1. Name & Trigger Phrases
check contract renewals, audit subscriptions, unpaid milestones

## 2. When to Use It
Weekly to review recurring SaaS/API bills, client milestones, and upcoming renewals.

## 3. Inputs
Recurring transactions in SQLite and open proposal/won deals in `sales_leads`.

## 4. Ordered Workflow Steps
1. Audit recurring software/cloud subscriptions and identify unused tools.
2. Check open client milestones and payment due dates.
3. Present human-led action checklist for approvals or cancellations.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `finance-pnl-reporter`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
