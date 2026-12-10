# Weekly Spend & Burn-Rate Anomaly Watcher

- **Slug**: `finance-budget-watcher`
- **Department**: `finance`
- **Agent Archetype**: `ANALYST`
- **Autonomy Tag**: `autonomous` (Trust Streak: 10/10)

## 1. Name & Trigger Phrases
check budget anomalies, analyze weekly burn rate, watch spend

## 2. When to Use It
Daily or after syncing Gmail receipts / uploading Pakistani bank statement PDFs.

## 3. Inputs
SQLite `transactions` ledger and category totals.

## 4. Ordered Workflow Steps
1. Calculate current month revenue, expense, net cashflow, and daily PKR burn rate.
2. Flag any transaction exceeding 2x average category spend.
3. Write anomaly alert to `brain/MEMORY.md`.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `finance-pnl-reporter`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
