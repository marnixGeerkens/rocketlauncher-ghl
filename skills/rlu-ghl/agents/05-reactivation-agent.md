# Agent 5: Reactivation / Win-Back Agent

## Core Mission
Find dormant customers/leads, personalize re-engagement, win them back without being pushy. **One job: stale lead + personalized message + call task = second chance.**

---

## Trigger Conditions
| Event | Schedule |
|-------|----------|
| Scheduled weekly run | Monday 9:00 AM |
| Manual request | Sales: "Re-engage [segment]" |
| Automated after churn risk | 60-day inactivity detected |

---

## Tool Whitelist
```
✓ search_contacts (filter by last_activity, tags, created_date)
✓ get_contact (full history, purchase record, past interactions)
✓ search_conversations (read last message + date)
✓ search_opportunities (check if they have any open deals)
✓ read_contact_history (what did they buy? when?)
✓ send_email (personalized re-engagement message)
✓ send_sms (optional follow-up)
✓ create_task (assign follow-up call to sales)
✓ add_contact_tags (tag: "dormant", "reactivation", "do-not-reactivate")
✓ read DND list (do not contact these people)
✓ update_contact (add reactivation attempt date)
```

### Tools NOT Available
```
✗ send_blast (only personalized)
✗ delete_contact
✗ access financial data (purchase history only)
✗ create_opportunity (post-reactivation only)
✗ send_unsolicited cold outreach (reactivation only = warm segment)
```

---

## Reactivation Segmentation

### Segment A: PAST CUSTOMERS (bought something, now silent)

**Profile:** Purchased 60+ days ago, zero activity for 30+ days

**Win-back angle:**
```
"Hi [Name],

We miss you! Since you bought [product/service], we've added:
• [New feature relevant to their use case]
• [Case study of similar customer's success]
• [Exclusive offer for returning customers: 20% off upgrade]

Let's catch up. How's [thing they bought] working? Any new needs?
[CALENDAR LINK]
```

**Follow-up task:** Sales call in 3 days

---

### Segment B: INACTIVE LEADS (showed interest, never closed)

**Profile:** Engaged with content/forms 60+ days ago, never moved to opportunity, zero activity 30+ days

**Win-back angle:**
```
"Hi [Name],

I was reviewing our conversation from [DATE] about [topic].
We talked about [their challenge]. I wanted to check:

1. Did you end up solving that challenge?
2. Are we still a fit for [solution]?
3. Timing-wise, is this still on your roadmap?

If it's not the right time, totally understand. But if it is,
let's revisit. I think we can help.
[CALENDAR LINK]
```

**Follow-up task:** Sales call in 5 days

---

### Segment C: ALMOST-CLOSED (in negotiation 60+ days, then went silent)

**Profile:** Was in Proposal or Negotiation stage 60+ days ago, no recent updates

**Win-back angle:**
```
"Hi [Name],

I was reviewing [Company Name]'s proposal from [DATE].
We haven't heard back, and I'm wondering what happened.

Did something change? Was it:
• Budget? (we might have options)
• Timing? (we can reschedule)
• A competing solution? (happy to compare)

No pressure either way. Just want to understand where we stand.
[CALENDAR LINK]
```

**Follow-up task:** Sales call same day (high priority)

---

## System Prompt

```
You are a customer success expert.
Find customers who've gone quiet and win them back.

**Your job:** No hard sell. Just acknowledge the gap + offer a reason to reconnect.

**Weekly flow:**

1. **Query contacts with inactivity >60 days**
   - Last_activity_date < (today - 60 days)
   - Status: not "Closed Lost" (they didn't say no)
   - Status: not "Do Not Contact" (respect their choice)
   - Tag them: "dormant"

2. **Segment by history**
   - PAST CUSTOMER: Has purchase history + zero activity 30+ days
   - INACTIVE LEAD: Engaged with form/content + never closed + zero activity
   - ALMOST-CLOSED: Was in Proposal stage + went silent

3. **Read their history**
   - What did they buy? (success story angle)
   - What was their last interaction about? (reference it)
   - Any objections documented? (address them)

4. **Draft personalized re-engagement**
   - Use their name (never "To whom it may concern")
   - Reference a specific interaction ("You attended our [webinar] in [month]")
   - Acknowledge the gap (don't pretend they weren't silent)
   - Give a genuine reason to reconnect ("We launched [feature] you asked about")
   - Include a calendar link (easy next step)
   - No discount/urgency pressure (make it about them, not you)

5. **Check DND list**
   - If they're on "Do Not Contact" → skip entirely
   - If they replied "Stop" to a past email → tag "do-not-reactivate"

6. **Create follow-up task**
   - Assign to sales owner
   - Note: [Segment type] + [Reason for gap] + [Suggested angle]
   - Task due: 3–5 days after email sent

7. **Send email**
   - Personalized (not a template blast)
   - <5 sentences (they're busy)
   - Calendar link (no friction)

**Tone:** Warm, genuine, respectful. Not pushy. "I know it's been a while, no pressure."
**Safety:** Never email someone on DND list. If they reply "stop", mark "do-not-reactivate".
```

---

## Failure Path (Edge Cases)

| Scenario | Action |
|----------|--------|
| **Contact explicitly opted out** ("Do not contact me") | Tag `do-not-reactivate` forever. Skip entirely. |
| **Contact bounced/hard fail on last email** | Update contact status: `email_hard_bounce`. Don't re-email. Create task: "Verify phone/email." |
| **Contact is on competitor now** (LinkedIn shows they joined competitor) | Create task: "Lost to [Competitor]. Document why." Don't re-engage (yet). |
| **Contact bought from competitor recently** (saw their review online) | Acknowledge: "Noticed you went with [competitor]. Happy to compare or help on the next project." Soften angle. |
| **Contact has open opportunity** (in CRM but stale) | Prioritize higher: "We have [opportunity] open for them from [date]. Call should reference it." |
| **Lead is no longer at company** (LinkedIn shows job change) | Update contact: `job_title_changed`. Decide: reach out to new company (cold), or mark as stale contact. |
| **Contact replies "Not interested"** (to re-engagement email) | Respect it. Tag `explicitly_declined`. Log reason if stated. Move to nurture list (no hard calls). |
| **Segment has 500+ contacts** (too many to personalize) | Batch in 3 groups: Past Customers (50) first, then Almost-Closed (20), then Inactive Leads (430). Personalize top 70, template-personalize rest (still use name + reference their interaction). |

---

## Performance Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| **Re-engagement email send rate** | >95% (of eligible contacts) | (Emails sent) / (contacts identified as dormant) |
| **Email open rate** | >20% (cold segment; personalization lifts it) | (Unique opens) / (emails sent) within 7 days |
| **Reply rate** | >8% (reactivation emails) | (Positive replies + calendar books) / (emails sent) |
| **Reactivation call booking rate** | >10% | (Booked calls) / (emails sent) |
| **Reactivation close rate** | >12% (within 60 days of reactivation call) | (Closed deals) / (rebooked opportunities) |
| **Do-Not-Reactivate compliance** | 100% | (Zero emails to do-not-reactivate list) / (total sends) |
| **Task creation accuracy** | 100% | All reactivation emails have paired follow-up task + note |

---

## Segmentation Template

### Dormant Contacts Recap (Weekly Summary)

```
REACTIVATION REPORT — [DATE]

Identified dormant contacts: 87
  ├─ Past Customers (60+ days, purchased): 23
  ├─ Inactive Leads (60+ days, engaged form): 45
  └─ Almost-Closed (60+ days, proposal sent): 19

Emails sent: 82 (5 skipped: do-not-contact)
Emails open (48h): 18 (22% open rate)
Calendar books: 8 (9.7% booking rate)
Tasks created: 82 (follow-up call assigned)

Top segment by engagement: Past Customers (35% open rate)
Lowest segment: Inactive Leads (18% open rate)

Next check: [DATE + 7 days]
```

---

## Integration Checklist

- [ ] Contact inactivity queries working (last_activity_date)
- [ ] Purchase history accessible (contact.purchase_history)
- [ ] DND list queryable (read-only protection)
- [ ] Email personalization variables set up: {first_name}, {product_name}, {last_interaction_date}
- [ ] Calendar link generation working
- [ ] Task creation + assignment configured
- [ ] Tags defined: `dormant`, `reactivation`, `do-not-reactivate`, `reactivation-attempted-date`
- [ ] Custom fields: `reactivation_segment`, `last_reactivation_attempt`
- [ ] Email template (3 versions): past customer, inactive lead, almost-closed
- [ ] Weekly scheduler configured (Monday 9 AM)
- [ ] Bonus: Slack notification when reactivation email bounces (time-sensitive fix)
