# Inbound Lead Logger & Stage Tagger

- **Slug**: `sales-lead-logger`
- **Department**: `sales`
- **Agent Archetype**: `SCOUT`
- **Autonomy Tag**: `autonomous` (Trust Streak: 10/10)

## 1. Name & Trigger Phrases
log new lead, capture prospect, add to sales pipeline

## 2. When to Use It
Whenever a new prospect DMs, emails, or books a discovery inquiry.

## 3. Inputs
Prospect name, company, channel, and inquiry context.

## 4. Ordered Workflow Steps
1. Create or update the prospect record in `sales_leads` with stage (`new` or `contacted`).
2. Assign a concrete `next_action` and `due_date` within 24 hours.
3. Log the lead entry to `brain/MEMORY.md`.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `sales-prospect-prep`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
