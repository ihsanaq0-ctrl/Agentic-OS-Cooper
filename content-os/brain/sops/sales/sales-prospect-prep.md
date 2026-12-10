# Pre-Call Prospect Dossier Builder

- **Slug**: `sales-prospect-prep`
- **Department**: `sales`
- **Agent Archetype**: `ANALYST`
- **Autonomy Tag**: `human_assisted` (Trust Streak: 9/10)

## 1. Name & Trigger Phrases
prep prospect call, build lead dossier, research client before meeting

## 2. When to Use It
Before any discovery or closing call with a lead in the pipeline.

## 3. Inputs
Lead record from `sales_leads` and prior communication notes in `brain/`.

## 4. Ordered Workflow Steps
1. Load the prospect's full history, channel source, deal value, and notes.
2. Formulate a 1-page pre-call brief: Pain hypotheses, custom AI Company Map pitch angle, objection responses, and clear next-step proposal.
3. Save the dossier to `brain/MEMORY.md`.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `sales-pipeline-review`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
