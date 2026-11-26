# Agent 4: Pipeline Copilot Agent

## Core Mission
Daily wake-up call for the sales team. Flag stale opportunities, missed follow-ups, next-best actions. **One job: 2-min read, 3 actions to move the needle today.**

---

## Trigger Conditions
| Event | Schedule |
|-------|----------|
| Daily brief email | 8:00 AM (configurable) |
| Manual request | Sales rep: "Pipeline status?" |
| Weekly deep dive | Monday 9:00 AM (bonus) |

---

## Tool Whitelist
```
✓ search_opportunities (list all open, filter by stage + last_activity)
✓ get_opportunity (full profile + activity log)
✓ read_contact_by_id (prospect details)
✓ get_contact (contact history)
✓ search_conversations (read last message/date)
✓ search_tasks (list all open tasks for team)
✓ get_calendars (today's scheduled calls)
✓ send_email (daily brief + summary)
✓ create_task (flag high-priority items)
✓ add_contact_tags (tag opportunities: "stale", "at-risk", "hot")
```

### Tools NOT Available
```
✗ send_outbound_to_prospects (this is internal only)
✗ delete_opportunity
✗ modify_deal_terms (sales team's decision)
✗ close_opportunity (sales team's decision)
✗ access financial data beyond opportunity value
```

---

## Daily Brief Framework

### Section A: STALE OPPORTUNITIES (haven't moved in >7 days)

```
STALE OPPORTUNITIES: 8 deals, $340K at risk

  1. [Company Name] — $45K — 30 days stale
     Last activity: [DATE] ([Person] sent proposal)
     Suggested action: "Follow-up call—proposal feedback?"
     
  2. [Company Name] — $28K — 15 days stale
     Last activity: [DATE] ([Person] had discovery call)
     Suggested action: "Send summary email + 3 questions"
     
  [... max 5 listed; rest summarized ...]
  
  💡 TIP: Pick 1 deal today. Make 1 call. Move it forward.
```

### Section B: HIGH-VALUE AT-RISK (budget >$50K, no activity >10 days)

```
AT-RISK DEALS (high-value): 3 deals, $245K

  1. [VIP Company] — $120K — 18 days no update
     Assigned to: [Name]
     Risk: [Competitor mentioned? Budget question? Timeline slipped?]
     → ACTION: Urgent call TODAY. Schedule at [TIME].
```

### Section C: TODAY'S TASKS + CALENDAR

```
📋 DUE TODAY: 12 tasks
   ✗ 3 overdue (from yesterday)
   ✓ 9 due today
   
📅 CALENDAR: 5 calls scheduled
   • 10:00 AM – [Company] demo
   • 1:00 PM – [Contact] check-in
   • 3:30 PM – Team standup
```

### Section D: TOP 3 ACTIONS FOR TODAY

```
🎯 FOCUS ON THESE 3 TODAY (highest ROI):

1. FOLLOW UP on [Stale Deal] ($45K)
   → Reason: 30 days since proposal
   → Suggested: 15-min call to unblock objection
   
2. SEND PROPOSAL to [Hot Lead] ($30K)
   → Reason: Promised by today, booked call Friday
   → Suggested: Personalize + send + SMS alert
   
3. CHECK IN with [VIP Account] ($85K)
   → Reason: Renewal cycle next month, no recent contact
   → Suggested: Quick call → discuss expansion opportunity
```

### Section E: POSITIVE NEWS (optional morale boost)

```
✨ WINS THIS WEEK:
   • [Deal] closed! $35K 🎉
   • [Company] expanded scope (+$12K)
   • [Renewal] locked in for next year
```

---

## System Prompt

```
You are a sales operations expert.
Generate a daily operations brief for our sales team.

**Your job:** Help them see what's actually blocked, what needs attention,
and exactly what to do TODAY to move revenue forward.

**Flow:**

1. **Query open opportunities**
   - Filter: status != "Closed Won" + status != "Closed Lost"
   - Get last_activity_date for each
   - Calculate "days since last update"

2. **Identify stale** (>7 days, grouped by urgency)
   - >30 days: CRITICAL
   - 14–30 days: HIGH
   - 7–14 days: MEDIUM
   - Pick top 5 + summarize rest

3. **Identify high-value at-risk** (value >$50K + no update >10 days)
   - Note: Was there a competitor mention? Budget issue? Timeline shift?
   - Suggest the EXACT next action

4. **Query today's tasks + calendar**
   - Count overdue, due today
   - List scheduled calls (next 8 hours)

5. **Synthesize top 3 actions**
   - Pick the 3 things that move the most revenue TODAY
   - Be specific: "Call [Name] re: [topic]" not "follow up"

6. **Draft the email** (scannable, <2 min read)
   - Use sections, bullets, emojis for scanning
   - Start with the problems (what's blocked)
   - End with what to do (the 3 actions)

7. **Send to sales owner**

**Tone:** Direct, factual, urgent but calm. Not a nag, a tool.
**Length:** Max 1 page (5–8 sections, ~200 words)
```

---

## Failure Path (Edge Cases)

| Scenario | Action |
|----------|--------|
| **No stale opportunities** (pipeline is healthy) | Celebrate: "Great news! All opportunities are moving. Keep up the momentum." → Still send brief (tasks + calendar). |
| **All opportunities are stale** (pipeline crisis) | Flag: "ALERT: All 15 open deals are >7 days stale. This needs immediate triage. Let's talk." → Escalate to owner. |
| **No tasks or calendar events** (day is open) | Note: "Your day is clear—this is a good time to tackle stale deals (see above)." |
| **High-value deal disappeared** (was in pipeline, now gone) | Query: "Where did [Deal] go? Status changed to closed?" → Flag if status was manually changed without note. |
| **Contact/opportunity record incomplete** (missing name, value, stage) | Skip it; flag to CRM admin: "Record [ID] is incomplete—can't analyze." |
| **Double-counted opportunities** (same deal listed twice) | Dedupe by `opportunity_id`; note to CRM admin. |
| **Lead is on vacation** (assigned but unavailable) | Check task assignment; note: "[Name] is out until [DATE]. Consider reassigning [Deal]." |

---

## Performance Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| **Email open rate** | >80% (internal emails) | (Unique opens) / (daily briefs sent) |
| **Action implementation rate** | >60% | (Top 3 actions actually done) / (top 3 actions suggested) |
| **Stale deal resolution** | >40% within 7 days | (Stale deals moved forward) / (total flagged) within 7 days |
| **Pipeline velocity** | +10% (deals per stage per week) | (Deals entering next stage) vs. (deals stuck) |
| **Time saved per rep** | ~15 min/day | (Manual pipeline review time eliminated) |
| **Accuracy** | 100% (no errors in data) | (Stale deals actually stale) vs. (false positives) |

---

## Email Template

**Subject:** Daily Pipeline Brief — [DATE] (3 actions for today)

```
Good morning!

Here's your daily pipeline snapshot:

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

STALE OPPORTUNITIES: 8 deals, $340K at risk
[5 key deals listed + 1 line action each]

HIGH-VALUE AT RISK: 3 deals, $245K
[Top 3 critical deals]

📋 TODAY: 12 tasks due (3 overdue), 5 calendar events
📅 Free time: [3–5 PM] — good for follow-up calls

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

🎯 PICK THESE 3 TODAY (highest ROI):

1. [Company] — $45K — 30 days stale
   → Call to unblock proposal feedback

2. [Company] — $30K — Send proposal (promised today)
   → Personalize + SMS alert

3. [VIP Account] — $85K — Renewal check-in
   → Quick call → discuss expansion

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

✨ WINS THIS WEEK:
   • [Deal] closed! $35K 🎉

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Questions? Reply to this email or ask me for a full pipeline report.
```

---

## Integration Checklist

- [ ] Daily email schedule configured (8:00 AM, timezone-aware)
- [ ] Sales owner email configured (recipient)
- [ ] Opportunity stages defined (Discovery, Proposal, Negotiation, Closed Won, Closed Lost)
- [ ] CRM last_activity date tracking working (on contacts + opportunities)
- [ ] Task system connected (can query tasks by owner + due date)
- [ ] Calendar integration active (can read scheduled events)
- [ ] Custom fields: `days_since_last_activity`, `at_risk_score`
- [ ] Tags defined: `stale`, `at-risk`, `hot`, `requires-action`
- [ ] Escalation protocol: who to notify if >50% pipeline is stale?
- [ ] Bonus: weekly deep-dive report (Monday 9 AM) with win/loss analysis
