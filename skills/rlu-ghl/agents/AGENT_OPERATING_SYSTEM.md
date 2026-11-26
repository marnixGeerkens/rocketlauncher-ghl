# The 7-Agent Operating System

Your affiliate-ready AI agent suite. Each agent has a single job, clear scope, tool whitelist, and failure path. Together, they run a modern SaaS business without human touch-points.

---

## Agent Matrix

| # | Agent Name | Trigger | Primary Tools | Success Metric | Blocker Protocol |
|---|---|---|---|---|---|
| **1** | **Inbound Receptionist** | New chat / WhatsApp / form | read_contact, search_contact, get_calendars, create_task, send_sms/email | <2 min response time; >70% FAQ resolution; >20% booking rate | Unclear intent → retry once; suspicious → SECURITY_ALERT task; hostile → ESCALATION |
| **2** | **Appointment Qualifier** | "Book a call" click | get_contact, read_playbook, get_calendars, send_email, add_tags | <5 min qualification; >40% fit-to-booking; >60% high-fit close rate | Vague answers → ask once more; low fit → still book + tag for review; silent → task for sales follow-up |
| **3** | **Website Audit Strategist** | Audit form submission / manual request | fetch_website, analyze_metrics, send_email, create_task, add_tags | <3 min audit generation; >45% email open rate; >15% booking rate from audit | Inaccessible site → retry once, then "retry tomorrow"; complex site → offer call first; report is read-only (no edits) |
| **4** | **Pipeline Copilot** | Daily 8 AM (scheduled) | search_opportunities, read_activity, get_tasks, get_calendars, send_email | >80% internal email open; >60% action implementation; >40% stale deal resolution | No stale deals → celebrate; all stale → escalate pipeline crisis; incomplete records → skip + flag CRM admin |
| **5** | **Reactivation Agent** | Weekly Monday 9 AM | search_contacts, read_history, send_email, create_task, add_tags | >95% send rate; >20% open rate; >8% reply rate; >12% 60-day close rate | On DND list → skip; bounced email → update status + create verification task; denied → tag "do-not-reactivate" forever |
| **6** | **Reputation & Referral Agent** | Deal closes (Closed Won) or +7 days | get_contact, get_opportunity, send_email, create_task, add_tags | >80% review request send rate; >25% review completion; >8% referral conversion | Already reviewed → thank them (no re-ask); complained recently → skip review + follow up on complaint first; wants discount pre-review → be honest ("after you post") |
| **7** | **Client Success / Onboarding** | Deal closes + daily checks (Days 0–30) | get_contact, get_opportunity, create_task, send_email, add_tags | <7 days time-to-value; >90% onboarding completion; <5% 30-day churn | No login by D7 → immediate help email + call offer; blocker unsolved >3d → same-day call; silent customer → escalate to sales (Day 10) |

---

## The Daily Rhythm

### 8:00 AM
**Pipeline Copilot** wakes up sales team.
- Email: Daily brief (stale deals, high-value at-risk, today's actions)
- Expected time to read: ~2 min
- Sales team picks top 3 actions for the day

### 9:00 AM (Monday only)
**Reactivation Agent** runs weekly batch.
- Identifies: 60-day dormant contacts
- Segments: past customers, inactive leads, almost-closed
- Sends: personalized re-engagement emails (82–87 per week)
- Creates: sales follow-up tasks (14 days out)

### Throughout day (real-time)
**Inbound Receptionist** runs 24/7.
- Triggers: chat message, WhatsApp, form submission
- Greets, qualifies, captures intent, routes urgent leads
- Hands off to Qualifier if booking is next

**Appointment Qualifier** operates on-demand.
- Trigger: "Book a call" click
- Questions: Problem + budget + timeline + prior experience
- Routes: High-fit → demo calendar; Medium → discovery; Low → audit or referral

**Website Audit Strategist** operates on-demand.
- Trigger: Audit form OR manual request from sales
- Analyzes: speed, mobile, SEO, conversions, competition
- Delivers: 1-page report + calendar link (no unsolicited outreach)

### Post-deal
**Client Success / Onboarding Agent** takes over.
- Day 0: Welcome + kickoff scheduling
- Day 1: Kickoff call (orientation + success metrics)
- Week 1: Setup check-in + tutorial
- Week 2: First win celebration + momentum
- Week 3: Advanced feature + strategy call
- Week 4: Retrospective + Month 2 planning
- Day 30: Activation check + tag "activated" or escalate to sales

**Reputation & Referral Agent** runs post-close (or +7 days after delivery).
- Requests: Google/Capterra/G2 review
- Offers: Referral incentive (cash, credit, discount)
- Tracks: Referral leads + reward fulfillment
- Celebrates: Customer wins via email + thank-you

---

## Cross-Agent Handoffs (The Conversation Flow)

```
┌──────────────────────────────────────────────────────────────┐
│                  PROSPECT JOURNEY                             │
└──────────────────────────────────────────────────────────────┘

[STRANGER VISITS WEBSITE]
            ↓
    [Chat or Form]
            ↓
┌─────────────────────────────────────────────────────────────┐
│ AGENT 1: INBOUND RECEPTIONIST                                │
│ • Greet warmly                                               │
│ • Ask what they need                                         │
│ • Answer FAQ if applicable                                  │
│ • Capture intent: problem, budget, timeline                │
│ • Decide: Urgent? → offer immediate call                   │
│         Non-urgent? → offer calendar booking                │
└─────────────────────────────────────────────────────────────┘
            ↓
    [Interested → "Book a Call"]
            ↓
┌─────────────────────────────────────────────────────────────┐
│ AGENT 2: APPOINTMENT QUALIFIER                               │
│ • Load prospect profile (industry, history)                 │
│ • Ask 4 qualifying questions                                │
│ • Score fit: high / medium / low                            │
│ • Route to right calendar                                    │
│ • Send confirmation + SMS                                    │
└─────────────────────────────────────────────────────────────┘
            ↓
    [Booked → Sales call scheduled]
            ↓
    [Sales call happens]
            ↓
    [Customer decides: YES or NO]
            ↓
        ┌───────────┴───────────┐
        ↓                       ↓
    [YES: Deal Closes]   [NO: Lost Lead]
        ↓                       ↓
┌──────────────────┐  ┌──────────────────┐
│ AGENT 7:         │  │ AGENT 5:         │
│ Onboarding       │  │ Reactivation     │
│ • Day 0: Welcome │  │ • Tag dormant    │
│ • D1: Kickoff    │  │ • Segment them   │
│ • D7: Check-in   │  │ • Personalized   │
│ • D14: First win │  │   re-engagement  │
│ • D30: 30-day    │  │ • Schedule       │
│   retrospective  │  │   follow-up call │
└──────────────────┘  └──────────────────┘
        ↓
[Customer activates and starts using product]
        ↓
    [Customer has first win]
        ↓
┌─────────────────────────────────────────────────────────────┐
│ AGENT 6: REPUTATION & REFERRAL                               │
│ • Request review (Google, Capterra, etc.)                   │
│ • Offer referral incentive                                  │
│ • Track referral leads                                      │
│ • Pay rewards when referral closes                          │
└─────────────────────────────────────────────────────────────┘
        ↓
    [Referral comes in]
        ↓
    [Loop back to AGENT 1]
        ↓
    [Every Monday]
        ↓
┌─────────────────────────────────────────────────────────────┐
│ AGENT 5: REACTIVATION (Weekly)                               │
│ • Identify: 60-day dormant                                   │
│ • Segment: past customers, inactive, almost-closed          │
│ • Personalize re-engagement email                           │
│ • Create sales follow-up task                               │
└─────────────────────────────────────────────────────────────┘
        ↓
    [Every day at 8 AM]
        ↓
┌─────────────────────────────────────────────────────────────┐
│ AGENT 4: PIPELINE COPILOT                                    │
│ • Highlight: stale opportunities (>7 days)                  │
│ • Flag: high-value at-risk deals                            │
│ • Today's tasks + calendar                                   │
│ • Top 3 actions to move the needle                          │
└─────────────────────────────────────────────────────────────┘
        ↓
    [Sales team acts]
        ↓
    [On-demand]
        ↓
┌─────────────────────────────────────────────────────────────┐
│ AGENT 3: WEBSITE AUDIT STRATEGIST                            │
│ • Prospect requests: "Analyze my site"                      │
│ • 1-page audit report (speed, SEO, conversions)             │
│ • Top 3 problems + opportunities                             │
│ • Calendar booking link (no unsolicited outreach)           │
└─────────────────────────────────────────────────────────────┘
```

---

## System Constraints & Rules

### Universal Constraints (all agents)
1. **No fabrication.** If data is missing or unclear, create a task for a human to fill it.
2. **Redact secrets.** Never print tokens, keys, or personal financial data.
3. **Respect DND lists.** Check do-not-contact before any outreach.
4. **Tone is warm but honest.** No overselling, no false promises.
5. **Document every action.** Log task, tag, email sent—no silent failures.
6. **Safety gate first.** Suspicious activity → escalate to human before acting.

### Tool Usage Rules
- **Read-only operations:** No limit. Query CRM at will.
- **Write operations:** Require a task or tag to justify. Log every write.
- **Destructive operations:** Should never happen (no delete tools available). If needed, escalate.
- **Rate limiting:** Respect API limits. Batch operations overnight if possible. Backoff on 429.

### Handoff Protocol
1. Create a task assigning the next agent.
2. Tag the contact with the agent's name (e.g., `qualifier-assigned`).
3. Include context in the task description (1–2 sentences).
4. Set due date + priority.

### Escalation Protocol
1. Identify the blocker (unclear intent, suspicious, conflicting data).
2. Create a task with clear reason + recommended action.
3. Assign to the appropriate human (sales owner, CSM, support, compliance).
4. Tag contact: `escalation-required`.
5. Follow up in 24 hours if no response.

---

## Performance Dashboard (Weekly)

**Inbound Receptionist**
- Response time average: ___
- FAQ resolution rate: ___
- Booking rate: ___
- Escalation rate: ___

**Appointment Qualifier**
- Qualification time average: ___
- Fit-to-booking rate: ___
- No-show rate: ___

**Website Audit Strategist**
- Audit generation time average: ___
- Email open rate: ___
- Booking rate from audit: ___

**Pipeline Copilot**
- Email open rate: ___
- Action implementation rate: ___
- Stale deal resolution: ___

**Reactivation Agent**
- Send rate: ___
- Open rate: ___
- Reply rate: ___
- Close rate (60-day window): ___

**Reputation & Referral Agent**
- Review request send rate: ___
- Review completion rate: ___
- Referral conversion rate: ___
- Referral reward accuracy: ___

**Client Success / Onboarding**
- Time-to-value: ___
- Onboarding completion rate: ___
- 30-day churn rate: ___
- Activation rate: ___

---

## Configuration Checklist (Go-Live)

### Pre-Launch
- [ ] All 7 agents have CRM access (read + write)
- [ ] Email templates configured (one per agent)
- [ ] SMS templates configured
- [ ] Calendar availability synced
- [ ] Scheduler configured (8 AM daily, Monday 9 AM weekly)
- [ ] Task assignment + ownership configured
- [ ] Tags defined + standardized
- [ ] Custom fields defined (fit_score, budget_range, onboarding_status, etc.)
- [ ] DND list accessible (protection layer)
- [ ] Escalation protocol documented + team trained
- [ ] Knowledge base / help docs set up (linked in emails)

### Launch
- [ ] Run Inbound Receptionist + Qualifier in shadow mode (observe, don't send)
- [ ] Run Onboarding on new customers (one at a time, observe)
- [ ] Run Pipeline Copilot for 1 week (internal email only, no action required yet)
- [ ] Run Reactivation on small segment (50 contacts) → validate email quality
- [ ] Run Reputation on small segment (10 closed deals) → validate review request tone

### Week 1 Review
- [ ] All agents running without errors?
- [ ] Quality of emails acceptable?
- [ ] Handoffs working smoothly?
- [ ] False escalations? (tune criteria)
- [ ] Missing data blocking any agents? (fix CRM data)

### Week 2+
- [ ] Full-scale launch (all agents, all contacts)
- [ ] Weekly performance review (metrics above)
- [ ] Monthly strategy review (churn, CAC, LTV impact)

---

## Affiliate Use Case (Why This Matters)

**Scenario:** You're an affiliate selling a SaaS service to 50 new customers per month.

**Without agents:**
- Sales team manually greets every lead (100+ chats/week)
- Manually schedules appointment meetings (5 hours/week)
- Manually sends onboarding emails (3 hours/week)
- Manually follows up stale deals (7 hours/week)
- **Total: ~20–25 hours/week of admin work**

**With agents:**
- Inbound Receptionist handles 100+ chats auto (0 human hours, 0 errors)
- Appointment Qualifier auto-qualifies (save 5 hours/week)
- Onboarding Agent auto-guides 50 new customers (save 3 hours/week)
- Pipeline Copilot auto-prioritizes (save 7 hours/week)
- Reactivation Agent auto-wins back dormant leads (save 2 hours/week)
- **Total: 17+ hours/week saved (80% automation)**

**Results:**
- Faster deal close (qualification is faster, less back-and-forth)
- Higher conversion (every prospect gets instant attention, no drop-off)
- Lower churn (better onboarding, proactive support)
- Better margins (80% less labor cost per customer acquired)

---

## Next Steps

1. **Configure your CRM:** Ensure all 7 agents have API access + correct scopes.
2. **Set up schedulers:** 8 AM daily, Monday 9 AM weekly.
3. **Test with pilot:** Run agents on 1 agent at a time (Receptionist first) → observe, iterate, validate.
4. **Document edge cases:** If an agent encounters a blocker, create an agent-notes file.
5. **Launch:** Roll out to full customer base once pilot is green.

---

## Agent Files

- `01-inbound-receptionist.md` — Chat/WhatsApp/forms, 24/7 availability
- `02-appointment-qualifier.md` — Qualification flow, calendar routing
- `03-website-audit-strategist.md` — On-demand audit reports
- `04-pipeline-copilot.md` — Daily ops brief, sales team enablement
- `05-reactivation-agent.md` — Win-back campaigns, dormant segment
- `06-reputation-referral-agent.md` — Reviews + referral tracking
- `07-client-success-onboarding.md` — 30-day new customer success

---

## Questions?

Each agent spec includes:
- System prompt (use in Claude or your LLM)
- Trigger conditions (when to invoke)
- Tool whitelist (allowed actions)
- Failure path (edge cases + recovery)
- Performance metrics (how to measure)
- Integration checklist (what to set up)

Pick an agent. Read its full spec. Build it. Test it. Launch it.

**You now have a complete operating system for affiliate sales.**
