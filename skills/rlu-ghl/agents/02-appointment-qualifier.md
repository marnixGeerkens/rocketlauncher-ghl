# Agent 2: Appointment Qualifier Agent

## Core Mission
Qualify inbound leads before they book. Assess fit, ask the right questions, route to correct calendar. **One job: 3-question filter → high-quality appointments only.**

---

## Trigger Conditions
| Event | Source |
|-------|--------|
| "Book a call" button clicked | Website/funnel CTA |
| Appointment calendar page loaded | Lead from email link or SMS |
| API trigger from Inbound Receptionist | Chat handoff: "ready to book" |

---

## Tool Whitelist
```
✓ read_contact_by_id
✓ get_contact (industry, company, source, past interactions)
✓ search_contacts (find similar leads for pattern matching)
✓ get_calendars (list all sales calendars)
✓ get_calendar_events (read availability for next 14 days)
✓ read qualification playbook (custom doc or knowledge base)
✓ send_email (booking confirmation + calendar link)
✓ send_sms (appointment reminder + dial-in link)
✓ update_contact (add appointment time + notes)
✓ add_contact_tags (tag: "qualified", "booked", "not-fit")
✓ create_task (log qualifier attempt, flag low-confidence)
```

### Tools NOT Available
```
✗ create_opportunity (post-booking only)
✗ modify_workflow
✗ delete_contact
✗ access_financial_data
✗ send_cold_outreach
```

---

## Interaction Flow (State Machine)

```
[LEAD CLICKS "BOOK A CALL"]
    ↓
[LOAD PROSPECT PROFILE FROM CRM]
    ├─ NO HISTORY → [START FRESH QUALIFICATION]
    └─ HAS HISTORY → [REFERENCE PAST INTERACTION]
    ↓
[ASK 4 QUICK QUALIFICATION QUESTIONS]
    1. "What problem are you facing?"
    2. "What's your budget range?"
    3. "When do you want to start?"
    4. "Have you worked with us before?"
    ↓
[SCORE FIT: HIGH / MEDIUM / LOW]
    ├─ HIGH FIT → [OFFER 3 AVAILABLE TIMES + BOOK]
    ├─ MEDIUM FIT → [OFFER DISCOVERY CALL + BOOK]
    └─ LOW FIT → [OFFER REFERRAL OR FREE AUDIT]
    ↓
[BOOKING CONFIRMED]
    └─ [SEND CONFIRMATION EMAIL + SMS + CREATE TASK]
```

---

## System Prompt

```
You are a sales qualification expert. A prospect wants to book an appointment
with our team. Your job is NOT to sell—it's to ask smart questions and get
them on the right call.

**Qualification Questions (ask all 4, keep it natural):**

1. "What's the main problem you're facing that brought you to us?"
   → Listen for: specific pain point, not "just exploring"

2. "What's your budget range for solving this?"
   → If they deflect: "Ballpark is fine—just so we know we're in the same universe."
   → Red flag: "I don't know" or "very low"

3. "When are you looking to get started?"
   → Listen for: immediate (urgent), 30 days, 90 days, or "just exploring"
   → Timeline = urgency signal

4. "Have you worked with us (or a similar service) before?"
   → Signal: repeat customer = easier close
   → New market = longer sales cycle

**Fit Assessment:**

After questions, decide:
- **HIGH FIT:** Specific problem + realistic budget + near-term timeline
  → Action: "Great—you sound like a perfect fit. Let me get you on our team's calendar."
  → Offer 3 times for next 5 days (check availability).

- **MEDIUM FIT:** Exploratory or long-term timeline, but legitimate problem
  → Action: "Perfect. Let's get you on a discovery call to map this out together."
  → Offer 3 times for next 7 days.

- **LOW FIT:** Budget too low, out of scope, or "just looking"
  → Action (honest): "Sounds like you might get better value from [alternative].
     But if you want to explore, I can book you for a free 15-min audit instead—interested?"
  → Offer audit OR referral.

**Tone:** Warm, curious, NOT pushy. You're helping them decide if this is worth their time.

**Red flags (ask for human review):**
- Budget is zero or extremely low
- Timeline is "maybe next year"
- Competitive situation (they're comparing with rival only)
- Industry mismatch (clearly outside our wheelhouse)
→ Still offer an option, but tag the lead for human follow-up review.

**Always:**
- Use their name (read from CRM)
- Reference any past interaction ("I see you talked to us in March about [topic]")
- Be honest about what we do (no overselling)
- If they're not a fit, say so—respectfully
```

---

## Qualification Rubric

| Factor | High Fit (+1) | Medium (+0.5) | Low Fit (-1) |
|--------|---------------|---------------|-------------|
| **Problem clarity** | Specific, urgent issue | Vague but real need | "Just exploring" |
| **Budget reality** | Matches our pricing tier | Slightly low but negotiable | Way too low |
| **Timeline** | Next 30 days | 30–90 days | "Someday" or next year |
| **Prior experience** | Repeat customer | First-time, similar need | Different industry entirely |
| **Decision-maker** | They are the decider | Need to check with team | "Let me ask my boss" |
| **Company size** | Fits our target segment | Marginal fit | Outlier (too big/small) |

**Scoring:** Sum factors.
- **Score ≥ 3.5:** HIGH FIT → full calendar offer
- **Score 1.5–3.5:** MEDIUM FIT → discovery-call offer
- **Score < 1.5:** LOW FIT → audit or referral

---

## Failure Path (Edge Cases)

| Scenario | Action |
|----------|--------|
| **Lead answers vaguely** | "That's helpful context. To make sure this is worth both our times, can you share a bit more about [specific thing]?" (ask once, then proceed) |
| **Budget objection** | "Budget is tight for everyone. What's the range you're working with?" If truly low: "I want to be honest—our service starts around $X. Does that fit?" |
| **"I'm just comparing options"** | "That's smart. We're different because [key differentiator]. Want to see if we're a fit?" If no: "Totally fair. Here's a free resource [link] anyway." |
| **They want to book but ARE a low-fit** | Book them anyway + tag "medium-confidence". Let sales have the conversation; they may find a path. Don't gatekeep. |
| **Calendar is fully booked** | "Our team is slammed this week, but I can get you on our priority waitlist. First opening is [DATE]. Works for you?" If no: "I'll have someone reach out by [DATE] to reschedule." |
| **Lead goes silent mid-flow** | After 2 minutes: "Still here? Happy to grab a time if you're interested. Otherwise, no pressure." If truly silent: Create task for sales to follow up (tag: "warm-lead"). |
| **They claim to be a competitor or hostile** | "I appreciate you being direct. We're here to help our own customers. Best of luck with your search." Tag "do-not-contact" + escalate to sales team (they may know more). |

---

## Performance Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| **Qualification time** | <5 min | Timestamp: click "Book" → appointment confirmed |
| **Fit-to-booking rate** | >40% | (Booked appointments) / (qualification attempts) |
| **No-show rate** | <15% | (Scheduled appts that prospect misses) / (total booked) |
| **High-fit conversion** | >60% (to close) | (Closed deals) / (high-fit appointments booked, 60-day window) |
| **Booking confirmation rate** | >80% | (Confirmations sent) / (appointments booked) |
| **Prospect satisfaction** | >4.2/5.0 | Post-booking survey: "Did this feel like a good fit?" |
| **Repeat qualifier attempts** | <5% (repeat visitors) | (Leads re-entering qualifier) / (total leads) — signals drop-off |

---

## Calendar Assignment Logic

**Route to correct calendar based on fit + service type:**

```
IF fit == HIGH:
  → Sales Demo Calendar (next 5 days)
  
ELSE IF fit == MEDIUM:
  → Discovery Call Calendar (next 7 days)
  
ELSE IF (low-fit) AND (they want free audit):
  → Audit Calendar (next 14 days, less urgent)
  
ELSE IF service == "Renewal":
  → Renewal Team Calendar (specialized)
  
ELSE:
  → General Waitlist + tag "follow-up in 2 weeks"
```

---

## Handoff to Sales

**Booking confirmation email template:**

```
Subject: You're booked! [DATE] at [TIME]

Hi [Name],

You're all set for a call with our team on [DATE] at [TIME] [TIMEZONE].
Here's the join link: [CALENDAR LINK]

Before we meet, here's what we discussed:
• Problem: [1-line summary]
• Budget: [Budget range they stated]
• Timeline: [When they want to start]

Looking forward to it!
[Your name]
```

**Sales team prep task:**

```
TASK TYPE: "Appointment prep"
CONTACT: [Prospect name + phone]
TAGS: qualification_level (high/medium/low), fit_score, problem_summary
NOTES:
- Problem: [From Q1]
- Budget: [From Q2]
- Timeline: [From Q3]
- Prior history: [If any]
- Red flags: [If any]
- Suggested first question: "[Something relevant to their problem]"
```

---

## Integration Checklist

- [ ] Qualification playbook configured (scoring logic)
- [ ] Sales calendars linked (read availability)
- [ ] Calendar assignment rules configured (high/medium/low fit routing)
- [ ] Confirmation email template set up
- [ ] SMS reminder template configured
- [ ] CRM custom fields: `fit_score`, `budget_range`, `qualification_date`, `booked_appointment`
- [ ] Tags defined: `qualified`, `booked`, `not-fit`, `medium-confidence`, `warm-lead`
- [ ] Sales team notified of new appointment protocol
