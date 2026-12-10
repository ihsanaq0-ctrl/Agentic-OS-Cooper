# Inbox Sweep & VIP Reply Triage

- **Slug**: `comms-inbox-triage`
- **Department**: `comms`
- **Agent Archetype**: `SCOUT`
- **Autonomy Tag**: `human_assisted` (Trust Streak: 9/10)

## 1. Name & Trigger Phrases
triage inbox, sweep emails, surface what needs a reply

## 2. When to Use It
Morning and afternoon to sweep connected email accounts and separate VIP action items from automated newsletters.

## 3. Inputs
Recent messages from `mail_messages` / Gmail.

## 4. Ordered Workflow Steps
1. Scan recent emails and classify into: `VIP / Needs Reply`, `Financial Receipt`, or `Low-Priority Info`.
2. Surface the top threads requiring a human response with 1-line suggested reply drafts.
3. Write triage digest to `brain/MEMORY.md`.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `comms-priority-router`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
