# The 7-Agent AI Affiliate Suite

The complete operating system for modern SaaS sales. Each agent has a single job, clear scope, tight tool whitelist, and honest failure path. Together they run your business.

---

## Overview

**7 agents. 7 jobs. 0 humans required (in the loop).**

| # | Agent | Job | Trigger | File |
|---|-------|-----|---------|------|
| 1 | **Inbound Receptionist** | Handle inbound chats/forms 24/7, capture intent, route leads | Chat / WhatsApp / Form | [`01-inbound-receptionist.md`](./01-inbound-receptionist.md) |
| 2 | **Appointment Qualifier** | Qualify leads before booking, ask 4 questions, route to right calendar | "Book a call" click | [`02-appointment-qualifier.md`](./02-appointment-qualifier.md) |
| 3 | **Website Audit Strategist** | Analyze prospect's site, produce 1-page audit, book call (no unsolicited outreach) | Form submission / manual | [`03-website-audit-strategist.md`](./03-website-audit-strategist.md) |
| 4 | **Pipeline Copilot** | Daily sales brief: flag stale deals, high-value at-risk, top 3 actions | 8:00 AM daily | [`04-pipeline-copilot.md`](./04-pipeline-copilot.md) |
| 5 | **Reactivation Agent** | Find 60-day dormant customers, personalize re-engagement, win them back | Monday 9:00 AM weekly | [`05-reactivation-agent.md`](./05-reactivation-agent.md) |
| 6 | **Reputation & Referral** | Request reviews, offer referral incentives, track rewards, celebrate wins | Deal closes | [`06-reputation-referral-agent.md`](./06-reputation-referral-agent.md) |
| 7 | **Client Success / Onboarding** | 30-day guided activation: welcome → kickoff → milestones → retrospective → prevent churn | Deal closes + Days 0–30 | [`07-client-success-onboarding.md`](./07-client-success-onboarding.md) |

---

## Quick Start

### For Operators
1. **Read the Quick Reference Card** — [`QUICK_REFERENCE.md`](./QUICK_REFERENCE.md) (2 min)
2. **Pick Agent 1** — deploy it first (it enables everything else)
3. **Read that agent's full spec** — [`01-inbound-receptionist.md`](./01-inbound-receptionist.md) (15 min)
4. **Configure your CRM** — grant tool access, set up templates, define tags
5. **Deploy in shadow mode** (observe, don't send) for 1 week
6. **Go live** — send real emails
7. **Measure performance** — track metrics (see agent spec)
8. **Move to next agent** — repeat

### For Builders
1. **Read the Operating System** — [`AGENT_OPERATING_SYSTEM.md`](./AGENT_OPERATING_SYSTEM.md) (10 min)
   - Full prospecting-to-customer journey
   - Cross-agent handoff protocol
   - System constraints & universal rules
2. **Pick an agent** — read its full spec file
3. **Extract the system prompt** — use in Claude API or your LLM
4. **Build the integration** — wire agent to your CRM via API/MCP
5. **Test** — shadow mode first, then live
6. **Tune** — adjust prompts based on failures

---

## Files in This Directory

```
agents/
├── README.md                           ← You are here
├── QUICK_REFERENCE.md                 ← 1-page cheat sheet (print & tape to desk)
├── AGENT_OPERATING_SYSTEM.md           ← Full system design + handoff flow
├── 01-inbound-receptionist.md          ← Chat/WhatsApp/forms handler
├── 02-appointment-qualifier.md         ← Qualification gatekeeper
├── 03-website-audit-strategist.md      ← Audit report generator
├── 04-pipeline-copilot.md              ← Daily sales briefing
├── 05-reactivation-agent.md            ← Dormant customer win-back
├── 06-reputation-referral-agent.md     ← Review + referral tracker
└── 07-client-success-onboarding.md     ← 30-day customer activation
```

---

## Key Principles

### 1. Single Job Per Agent
Each agent has **one clear, measurable job**. No sprawl. No multi-tasking.

### 2. Tight Tool Whitelist
Each agent has a **minimal, explicitly-defined tool set**. Read-only tools have no limit; write tools are gated to justify their action.

### 3. Honest Failure Paths
Every agent spec includes an **Failure Path section** that describes what happens when things go sideways:
- Unclear input → ask once more, then proceed
- Suspicious activity → escalate to human
- Missing data → create a task, don't guess

### 4. Measurable Performance
Every agent has **success metrics** (e.g., <2 min response time, >70% FAQ resolution). Track them weekly.

### 5. Safe-Mode Gate
All **write operations** (send email, create task, tag contact) must be logged. **Destructive operations** (delete) are not available.

### 6. No Unsolicited Outreach
Agents only engage prospects who've already shown interest (inbound receptionist) or re-engage past customers (reactivation agent). No cold calling.

### 7. Warm Handoff Protocol
When one agent hands off to the next, it **creates a task + tag + context** so the next agent has full context. No silent failures.

---

## System Requirements

**CRM:**
- Read access to: contacts, opportunities, tasks, conversations, calendars, custom fields
- Write access to: contacts (tags, custom fields), tasks, emails
- API or MCP endpoint for all above

**Communication:**
- SMTP or API for email sending
- SMS API (optional)
- Calendar API for availability (read-only)

**Infrastructure:**
- Scheduler (cron) for daily/weekly agents (8 AM, Monday 9 AM)
- LLM (Claude, OpenAI, or similar) for agent prompts
- Audit trail / logging (track all agent actions)

---

## Architecture

```
Prospect touches website → [AGENT 1: Receptionist]
                               ↓
                        Intent captured, booking ready?
                               ↓
                        [AGENT 2: Qualifier]
                               ↓
                        Fit score assigned
                               ↓
                        [Sales calendar]
                               ↓
                        Deal closes
                               ↓
                        [AGENT 7: Onboarding]
                               ↓
                        Day 30 activation check
                               ↓
                        Activated? → [AGENT 6: Reputation]
                               ↓
                        Review + referral request
                               ↓
                    Referral comes in → back to AGENT 1
                               
Every Monday 9 AM: [AGENT 5: Reactivation]
                   Find dormant → re-engage → schedule follow-up

Every day 8 AM: [AGENT 4: Pipeline Copilot]
                Email sales team: stale deals + actions
```

---

## Performance Targets (Aggregate)

| Metric | Target | Impact |
|--------|--------|--------|
| **Inbound response time** | <2 min | Faster decision, higher conversion |
| **Appointment booking rate** | >30% (from inbound) | More meetings = more closes |
| **Qualification accuracy** | >70% fit assessment | Better sales team efficiency |
| **Onboarding completion** | >90% (30-day) | Lower churn, higher LTV |
| **Reactivation close rate** | >12% (60-day window) | Revenue from existing base |
| **Review completion rate** | >25% (post-delivery) | Social proof + ranking signals |
| **Referral conversion** | >8% (from referral offers) | Word-of-mouth amplification |

---

## Deployment Stages

### Stage 0: Configuration (1 week)
- [ ] Grant all agents API/MCP access to CRM
- [ ] Set up email + SMS templates
- [ ] Define tags + custom fields
- [ ] Configure scheduler (8 AM, Monday 9 AM)
- [ ] Document escalation protocol
- [ ] Train team on agent behavior

### Stage 1: Pilot (1–2 weeks)
- [ ] Deploy Agent 1 (Receptionist) in shadow mode
- [ ] Observe: Are emails good? Are escalations correct?
- [ ] Tune prompts based on output
- [ ] Fix any CRM data gaps
- [ ] Go live with Agent 1 (send real emails)

### Stage 2: Sequential Launch (2–3 weeks)
- [ ] Deploy Agent 2 (Qualifier) — observe, tune, go live
- [ ] Deploy Agent 4 (Pipeline) — internal email, low risk, good feedback loop
- [ ] Deploy Agent 7 (Onboarding) — on new customers only, one at a time
- [ ] Deploy agents 3, 5, 6 (Audit, Reactivation, Reputation)

### Stage 3: Full Production (Week 4+)
- [ ] All 7 agents running
- [ ] Weekly performance review
- [ ] Monthly strategy review (churn, CAC, LTV)
- [ ] Continuous prompt tuning

---

## Integration Patterns

### Pattern A: Claude API (Python/JS)
```python
# Use Claude directly
client = Anthropic()

# Agent 1: Receptionist
response = client.messages.create(
    model="claude-opus-4.1",
    system="You are a friendly business receptionist...",
    messages=[{"role": "user", "content": f"New chat from {prospect_name}: '{message}'"}]
)
reply = response.content[0].text
```

### Pattern B: MCP Server (Claude Code)
```bash
# rlu-ghl has built-in MCP
rlu-ghl auth login
rlu-ghl call receptionist_handle_inbound --contact-id 123 --message "Hello"
```

### Pattern C: LLM Provider Agnostic
```typescript
// Wrapper around any LLM
const agent = new ReceptionistAgent({
  llm: new OpenAI() | new Anthropic() | ...
  crmClient: ghlClient,
  escalationProtocol: {...}
})

agent.handleInbound(prospect, message)
```

---

## FAQs

**Q: Can I deploy just one agent?**
A: Yes. Start with Agent 1 (Receptionist) — it's foundational. Others can follow incrementally.

**Q: What if my CRM doesn't have an API?**
A: Use MCP or Zapier to bridge your CRM to these agents. The specs are LLM-agnostic.

**Q: Can I customize the prompts?**
A: Yes. Each agent spec includes a system prompt — modify it for your tone/brand. Keep the structure.

**Q: What if an agent makes a mistake?**
A: All write operations are logged. Mistakes are rare (agents are conservative); escalate via task system.

**Q: How do I measure success?**
A: Each agent spec has Success Metrics section. Track weekly, report monthly.

**Q: Can these agents work together?**
A: Yes. They hand off via task + tag + context. See AGENT_OPERATING_SYSTEM.md for full flow.

**Q: What if my CRM is missing a field?**
A: Create it. Agents are designed for standard CRM fields (contacts, opportunities, tasks, emails, calendars). Custom fields are documented in each spec.

---

## Next Steps

1. **Print the Quick Reference Card** — [`QUICK_REFERENCE.md`](./QUICK_REFERENCE.md)
2. **Read the Operating System** — [`AGENT_OPERATING_SYSTEM.md`](./AGENT_OPERATING_SYSTEM.md)
3. **Pick Agent 1** — [`01-inbound-receptionist.md`](./01-inbound-receptionist.md)
4. **Configure your CRM** — use the Integration Checklist in that spec
5. **Deploy** — shadow mode first, then live
6. **Measure** — track metrics weekly
7. **Iterate** — tune prompts + fix data gaps
8. **Expand** — add next agent

---

## Support

Each agent spec is self-contained. If you get stuck:

1. **Read the Failure Path section** in that agent's spec
2. **Check the Integration Checklist** — missing a config?
3. **Review the Performance Metrics** — what's underperforming?
4. **Tune the system prompt** — agents are responsive to prompt changes

---

## License & Attribution

These agent specs are free to use, modify, and distribute. They're designed for the GHL affiliate ecosystem and work with any CRM that has an API.

Built for Rocket Launcher MCP (`rlu-ghl`), 2026.
