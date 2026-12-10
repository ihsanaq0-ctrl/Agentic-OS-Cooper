# Executive P&L Dashboard Reporter

- **Slug**: `finance-pnl-reporter`
- **Department**: `finance`
- **Agent Archetype**: `ANALYST`
- **Autonomy Tag**: `autonomous` (Trust Streak: 10/10)

## 1. Name & Trigger Phrases
generate pnl report, financial summary, revenue vs expense report

## 2. When to Use It
At week/month close or when asking the Conductor for financial standing.

## 3. Inputs
Revenue vs expense totals, top categories, and sales pipeline value.

## 4. Ordered Workflow Steps
1. Compile total revenue, total expenses, net margin, and top 5 cost drivers.
2. Combine realized net cashflow with weighted Sales pipeline value.
3. Update the financial snapshot in `brain/COMPANY.md`.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `personal-night-review`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
