# Keyword-to-DM Conversion & Lead Router

- **Slug**: `content-community-convert`
- **Department**: `content`
- **Agent Archetype**: `PUBLISHER`
- **Autonomy Tag**: `human_assisted` (Trust Streak: 8/10)

## 1. Name & Trigger Phrases
run keyword dm conversion, convert comments to leads, trigger BUILD offer

## 2. When to Use It
After publishing a post with a keyword CTA (e.g. 'DM me BUILD') to capture commenters into the Sales pipeline.

## 3. Inputs
Active keyword CTA (e.g. 'BUILD' or 'MAP') and recent inbound replies.

## 4. Ordered Workflow Steps
1. Identify high-intent responders using the trigger keyword.
2. Draft personalized DM response with the lead magnet link + qualification question.
3. Hand off qualified prospects directly to `sales-lead-logger`.

## 5. Handoffs & Shared Brain Write-Back
- **Next Agent Handoff**: `sales-lead-logger`
- **Brain Write-Back Target**: `brain/MEMORY.md` & `brain/COMPANY.md`
