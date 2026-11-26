# 7-Agent Suite: Quick Reference Card

**Print this. Tape it to your desk. Reference it 50x a day.**

---

## Agent Triggers & Jobs (1-line each)

| Agent | Trigger | 1-Line Job | Status |
|-------|---------|-----------|--------|
| **1. Inbound Receptionist** | Chat/WhatsApp/form arrives | Greet → capture intent → route urgent → book callback | 24/7 active |
| **2. Appointment Qualifier** | "Book a call" clicked | Ask 4 questions → score fit → route to right calendar | On-demand |
| **3. Website Audit Strategist** | Audit form OR manual request | Analyze site → 1-page report → calendar link | On-demand |
| **4. Pipeline Copilot** | Daily 8:00 AM | Email: top stale deals + 3 actions for sales team | 1x/day |
| **5. Reactivation Agent** | Monday 9:00 AM | Find 60-day dormant → personalize re-engagement → schedule follow-up | 1x/week |
| **6. Reputation & Referral** | Deal closes (Closed Won) | Request review + referral incentive → track referral reward | Event-triggered |
| **7. Client Success / Onboarding** | Deal closes (Day 0–30+) | Welcome → kickoff → week 1-4 milestones → 30-day check-in → activation | 30-day cycle |

---

## Tool Whitelist (per agent)

```
AGENT 1: read_contact, search_contact, get_calendars, create_task, send_sms/email, read_faq, add_tags
AGENT 2: get_contact, get_calendars, read_playbook, send_email, create_task, add_tags
AGENT 3: fetch_website, analyze_metrics, send_email, create_task, add_tags
AGENT 4: search_opportunities, read_activity, get_tasks, get_calendars, send_email, add_tags
AGENT 5: search_contacts, read_history, send_email, create_task, add_tags, check_dnd
AGENT 6: get_contact, get_opportunity, send_email, create_task, add_tags
AGENT 7: get_contact, get_opportunity, create_task, send_email, add_tags, read_kb
```

---

## Success Metrics (targets to hit)

| Agent | Key Metric | Target |
|-------|-----------|--------|
| **1. Inbound** | Avg response time | <2 min |
| **1. Inbound** | FAQ resolution rate | >70% |
| **1. Inbound** | Calendar booking rate | >20% |
| **2. Qualifier** | Avg qualification time | <5 min |
| **2. Qualifier** | Fit-to-booking rate | >40% |
| **3. Audit** | Avg generation time | <3 min |
| **3. Audit** | Email open rate | >45% |
| **3. Audit** | Booking rate from audit | >15% |
| **4. Pipeline** | Email open rate | >80% |
| **4. Pipeline** | Action implementation rate | >60% |
| **5. Reactivation** | Send rate | >95% |
| **5. Reactivation** | Email open rate | >20% |
| **5. Reactivation** | Reply/booking rate | >8% |
| **6. Reputation** | Review request send rate | >80% |
| **6. Reputation** | Review completion rate | >25% |
| **6. Reputation** | Referral conversion rate | >8% |
| **7. Onboarding** | Time-to-value | <7 days |
| **7. Onboarding** | Completion rate | >90% |
| **7. Onboarding** | 30-day churn rate | <5% |

---

## Failure Paths (Red Flags & Actions)

| Agent | Red Flag | Action |
|-------|----------|--------|
| **1. Inbound** | Message unclear | Ask once more; if still unclear → SECURITY_ALERT task |
| **1. Inbound** | Suspicious/hostile | Log interaction → create ESCALATION task |
| **2. Qualifier** | Vague answers | Ask once more; then proceed anyway (let sales decide) |
| **2. Qualifier** | Low-fit customer | Still book them + tag "medium-confidence" for sales review |
| **3. Audit** | Site inaccessible | Retry once; if fails → "Retry tomorrow" message |
| **3. Audit** | Fetch takes too long | Timeout after 60s → "Your site is complex, let's talk" |
| **4. Pipeline** | No stale deals | Celebrate: "All deals moving! Keep momentum." |
| **4. Pipeline** | All deals stale | Alert: "Pipeline crisis—this needs triage NOW" → escalate |
| **5. Reactivation** | On DND list | Skip entirely (respect do-not-contact) |
| **5. Reactivation** | Email bounced | Update status: email_hard_bounce; create verify task |
| **6. Reputation** | Already reviewed | Thank them via email; don't re-ask |
| **6. Reputation** | Complained recently | Skip review request; follow up on complaint first |
| **7. Onboarding** | No login by Day 7 | Email: "Need help getting started?" + offer call |
| **7. Onboarding** | Blocker >3 days | Same-day call: "Let me unblock you" |
| **7. Onboarding** | Silent >5 days | Escalate to sales: "Customer disengaged, worth a touch?" |

---

## Daily Rhythm (What Runs When)

```
┌─ 8:00 AM ──────────────────────────────────────────────────┐
│ Agent 4: Pipeline Copilot emails sales team (daily brief)   │
│ "Top 3 stale deals + today's tasks + actions to take"       │
└────────────────────────────────────────────────────────────┘

┌─ 9:00 AM (MONDAY ONLY) ─────────────────────────────────────┐
│ Agent 5: Reactivation Agent runs weekly batch               │
│ "Find 60-day dormant → email re-engagement → create tasks"  │
└────────────────────────────────────────────────────────────┘

┌─ Throughout day (REAL-TIME) ────────────────────────────────┐
│ Agent 1: Inbound Receptionist (chat/WhatsApp/forms)         │
│ Agent 2: Appointment Qualifier (when lead books)            │
│ Agent 3: Website Audit Strategist (on-demand)               │
└────────────────────────────────────────────────────────────┘

┌─ Post-deal (TRIGGERED BY CLOSE) ────────────────────────────┐
│ Agent 7: Client Success / Onboarding (Day 0–30 cycle)       │
│ Agent 6: Reputation & Referral (post-delivery)              │
└────────────────────────────────────────────────────────────┘
```

---

## Handoff Checklist (Agent → Agent)

When handing off from one agent to the next:

- [ ] Create a task (assign next agent + context)
- [ ] Tag contact with next agent name (e.g., `qualifier-assigned`)
- [ ] Update contact with relevant data (budget, intent, timeline)
- [ ] Include 1–2 sentence context in task description
- [ ] Set due date + priority
- [ ] Log task creation timestamp

**Example handoff (Receptionist → Qualifier):**
```
Task: "Qualify lead [Name] for demo"
Assigned to: Appointment Qualifier
Tags: qualifier-assigned, warm-lead, urgent
Due: Today
Priority: High
Description: "Lead has immediate need (RFP due Friday), budget $50K+. 
Ready to book—pass to Qualifier."
```

---

## CRM Configuration Checklist

Before launching:

- [ ] All 7 agents have read + write access to contacts, opportunities, tasks, emails
- [ ] Email templates configured (one per agent + use case)
- [ ] SMS templates configured
- [ ] Calendar availability synced + readable
- [ ] Scheduler running (8 AM daily, 9 AM Monday)
- [ ] Task system working (create, assign, read, complete)
- [ ] Tags standardized (no duplicates or variations)
- [ ] Custom fields exist: fit_score, budget_range, onboarding_status, reactivation_segment
- [ ] DND list accessible + queryable (before any outreach)
- [ ] Knowledge base / help docs linked + accessible
- [ ] Error logging + audit trail configured
- [ ] Escalation protocol documented + team trained

---

## Common Prompts (Copy-Paste)

### For Agent 1 (Inbound)
```
You are a friendly business receptionist. A prospect just messaged us.
(1) Greet warmly. (2) Ask what they need. (3) Answer FAQs if it's common.
(4) Capture their budget/timeline/need. (5) If urgent → offer immediate call.
If not urgent → offer callback time. Do NOT invent pricing. Do NOT make promises.
```

### For Agent 2 (Qualifier)
```
You are a sales qualification expert. A prospect wants to book an appointment.
Ask them 4 quick questions: (1) What problem are you facing? (2) What's your budget?
(3) When do you want to start? (4) Have you worked with us before?
Then decide: Is this a good fit? If yes → offer 3 times. If no → offer free audit instead.
```

### For Agent 7 (Onboarding)
```
You are a customer success manager. A new customer just signed up. Your job is to make
their first month so smooth they succeed and fall in love. (1) Send welcome email.
(2) Schedule kickoff call. (3) Weekly check-ins (W1: setup, W2: first win, W3: advanced,
W4: retrospective). (4) Celebrate early wins. (5) Unblock fast (don't let them stuck >24h).
```

---

## Questions? Check This

1. **"Which agent do I use for X?"** → Read AGENT_OPERATING_SYSTEM.md (has full decision tree)
2. **"What tools does Agent Y have?"** → See Tool Whitelist above (or read that agent's full spec)
3. **"What if Agent Z fails?"** → See Failure Paths above (or read that agent's full spec)
4. **"How do I measure success?"** → See Success Metrics above
5. **"How do agents hand off?"** → See Handoff Checklist above

---

## Get Started

1. Pick **Agent 1 (Inbound Receptionist)** — it's first and enables everything else
2. Read `01-inbound-receptionist.md` (full spec, 15 min read)
3. Configure your CRM (tool access, templates, tags)
4. Deploy in shadow mode (observe, don't send) for 1 week
5. Fix blockers + tune prompts
6. Go live (send emails for real)
7. Measure performance (metrics above)
8. Move to next agent (repeat)

**You have a complete operating system. Now build it.**
