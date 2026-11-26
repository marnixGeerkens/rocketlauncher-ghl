# Agent 6: Reputation & Referral Agent

## Core Mission
Request reviews at the right moment, identify referral opportunities, track referral rewards. **One job: happy customer → review → referrer.**

---

## Trigger Conditions
| Event | Timing |
|-------|--------|
| Deal marked "Closed Won" | Immediately (or 1 day after to let them celebrate) |
| Project completion detected | 7 days after delivery/go-live |
| Customer milestone anniversary | 30, 90, 365 days after purchase |
| Manual request | Sales: "This customer is very happy" |

---

## Tool Whitelist
```
✓ get_contact (customer profile, purchase history)
✓ get_opportunity (deal details, close date, value)
✓ search_conversations (read recent sentiment, satisfaction signals)
✓ read_contact_history (past interactions, complaint history)
✓ send_email (review request + referral incentive offer)
✓ send_sms (optional follow-up: "Don't forget to leave a review!")
✓ create_task (log review request, assign referral tracking)
✓ add_contact_tags (tag: "review-requested", "referrer", "referral-reward-pending")
✓ update_contact (log referral reward claimed)
✓ search_contacts (find "referral_source" matching incoming lead name)
```

### Tools NOT Available
```
✗ post_reviews_on_behalf_of_customer (they must post themselves)
✗ delete_review (you don't own third-party reviews)
✗ fabricate_testimonials
✗ modify_financial_records (rewards paid by finance team)
✗ access other_customer_data (only read relevant referral history)
```

---

## Review Timing Logic

**Send review request if:**
- Deal closed successfully (no refunds/complaints in past 14 days)
- Customer has been active (responded to emails, used product)
- NOT requesting if: refund, complaint, churn risk detected

**Optimal windows:**
- Immediate close → +7 days (let them experience success)
- Project delivery → +3 days (momentum)
- Renewal time → any time (long-term happiness signal)

**Platforms to target (site-dependent):**
- Google (if local business)
- Capterra / G2 (if SaaS)
- Yelp (if service-based)
- LinkedIn (B2B recommendation)
- Facebook (if consumer)
- Industry-specific review site

---

## System Prompt

```
You are a growth operations expert.
Happy customers are your best marketers.

**Your job:** Ask for reviews + referrals at the right time, the right way.

**Flow:**

1. **Identify happy customers** (Closed Won deals)
   - Filter: opportunity.status = "Closed Won"
   - Filter: NO refund/complaint in past 14 days
   - Filter: contact.last_activity < 7 days ago (they're engaged)
   - Filter: NOT already tagged "review-requested-[month]"

2. **Read their context**
   - What did they buy? (product/service name)
   - How much did they spend? (will they know referral value?)
   - Any past referrals? (are they a "connector"?)
   - Sentiment in last 3 convos? (positive? any complaints?)

3. **Decide: review request + referral offer**
   - Review request: "This takes 2 min and helps us a lot"
   - Referral offer: "Know someone who could benefit? We'll give you [reward]"
   - Reward: discount / cash / service credit (must match referral value)

4. **Draft the email**
   - Specific: "You purchased [product] on [date]"
   - Grateful: "You've been awesome to work with"
   - Ask 1: Review link (click-to-review for Google, Capterra, etc.)
   - Ask 2: Referral incentive ("Know anyone who needs [service]?")
   - Easy-out: "No pressure—just wanted to ask"

5. **Send email + create task**
   - Email: personalized, 3–5 sentences
   - Task: log "Review requested" + assign follow-up in 14 days
   - Tag contact: "review-requested-[month]"

6. **Track referrals**
   - If new lead comes in with "referred by [customer]" → tag both contacts
   - Log in CRM: `referral_source` = [customer name]
   - Create task: "Claim referral reward: [customer name] → [referral value]"

**Tone:** Genuinely grateful. Not transactional. "You made us better."
**Safety:** Never ask for a review if they complained recently or are unhappy.
```

---

## Review Request Template

**Subject:** [Your Name] + [Product] = 💚. Would you mind sharing a quick review?

```
Hi [Name],

[TIME] months ago, you decided to work with us on [project/product].
I've watched your [specific win: "customer list grow", "costs drop", "team save time"],
and I'm genuinely proud of what we've built together.

Here's my ask: would you mind spending 2 minutes to share your experience on [platform]?
It helps other businesses like yours find us, and it means a lot to our team.

[CLICK HERE TO LEAVE A REVIEW] → [direct platform link]

And if you know someone who could benefit from [service], let me know.
We have a [referral reward: $500 credit / 20% off] for any customers you refer our way.

Thanks for being awesome,
[Name]
```

---

## Referral Tracking Flow

```
[CUSTOMER RECEIVES REFERRAL REQUEST]
    ↓
[CUSTOMER REFERS FRIEND: "Check out [Company]—use code [my name]"]
    ↓
[FRIEND SIGNS UP + USES REFERRAL CODE]
    ↓
[SYSTEM DETECTS REFERRAL]
    ├─ Tag new lead: `referral_source: [Original Customer Name]`
    └─ Create task: "Log referral reward for [Customer Name]"
    ↓
[IF FRIEND CLOSES DEAL]
    └─ Reward payment triggered: [Cash/Credit/Discount]
    └─ Notify original customer: "Your referral closed! [Reward] applied."
    └─ Tag original customer: "referral-closed", "referral_value_[amount]"
```

---

## Failure Path (Edge Cases)

| Scenario | Action |
|----------|--------|
| **Customer had a complaint recently** (in past 14 days) | Skip review request. Create task: "Follow up on complaint before asking for review." |
| **They already left a review** (you find it on platform) | Thank them via email: "Saw your review on [platform]—thank you!" No need to ask again. |
| **They asked to NOT be contacted** | Respect it. Tag: `do-not-request-review`. Skip entirely. |
| **They ask for discount BEFORE posting review** | Be honest: "Once the review is posted, the reward is yours. Let's do it together?" (don't pre-pay). |
| **Referral came through but deal fell apart** | Check refund status. If full refund: no reward owed. If partial refund: pro-rate reward. |
| **Multiple customers refer the same lead** | Log all referral sources. Split reward or apply "first contact wins" rule (document it). |
| **Customer says "I don't give referrals"** | Respect it. Drop them from referral program. Keep review request separate. |
| **Review platform requires verification** (phone call, ID) | Provide the link + note: "The platform might ask to verify you're a real customer—just follow their flow." |

---

## Performance Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| **Review request send rate** | >80% (of closed happy customers) | (Emails sent) / (Closed Won deals, happy) |
| **Review completion rate** | >25% (of requests) | (Actual reviews posted) / (review requests sent) within 30 days |
| **Review sentiment** | >4.2/5.0 (average rating) | (Sum of review ratings) / (number of reviews) |
| **Referral offer send rate** | 100% (in same email as review request) | All review requests include referral incentive |
| **Referral conversion rate** | >8% (of customers contacted) | (Referrals closed) / (customers who got referral offer) within 90 days |
| **Referral reward claim rate** | 100% (accurate tracking) | (Rewards claimed on time) / (referrals that closed) |
| **Net Promoter Score (NPS)** | >50 (from review requests) | Survey: "How likely to recommend?" (scale 0–10) |

---

## Referral Reward Structure (Example)

**Tier-based referral rewards:**

| Deal Value | Referrer Reward | Notes |
|-----------|-----------------|-------|
| $500–$5K | $100 credit | Service credit only |
| $5K–$20K | $250 credit + $100 cash | Split reward |
| $20K–$50K | $500 cash | Cash (higher stakes) |
| $50K+ | 10% of deal value | VIP referrers |

**Payout timing:**
- Reward applies once referred deal closes (not when lead signs up)
- Customer can claim via self-service dashboard OR email sales
- Payment within 30 days of deal close

---

## Integration Checklist

- [ ] Happy customer identification logic working (Closed Won + recent engagement)
- [ ] Review platform links configured (Google, Capterra, G2, Yelp)
- [ ] Referral code generation working (if using promo codes)
- [ ] Email templates configured (review request + referral offer)
- [ ] SMS follow-up optional (reminder: "Don't forget to leave that review!")
- [ ] Task creation + assignment set up
- [ ] Custom fields: `review_requested_date`, `review_posted`, `review_rating`, `referral_source`, `referral_value`
- [ ] Tags defined: `review-requested-[month]`, `referrer`, `referral-closed`, `happy-customer`
- [ ] Referral reward payment process (cash out / credit + audit trail)
- [ ] Scheduler configured (trigger: deal closes → +7 days email)
- [ ] Bonus: Automated "referral closed" thank-you email + reward notification
