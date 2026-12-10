# Weekly Pipeline & Stalled-Deal Auditor

- **Slug**: `sales-pipeline-review`
- **Department**: `sales`
- **Agent Archetype**: `GROUNDSKEEPER`
- **Autonomy Tag**: `human_led` (Trust Streak: 5/10)

## 1. Name & Trigger Phrases
review sales pipeline, flag stalled deals, check overdue follow-ups

## 2. When to Use It
Weekly or daily to ensure zero deals slip through the cracks.

## 3. Inputs
All active rows in `sales_leads`.

## 4. Ordered Workflow Steps
1. Scan `sales_leads` for deals in `stalled`, `contacted`, or `proposal` with overdue `due_date`.
2. Calculate total active pipeline value and weighted close forecast.
3. Draft follow-up nudges for human-led approval.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `comms-inbox-triage`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
