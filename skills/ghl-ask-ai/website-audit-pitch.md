# Website Audit → Pitch

## When to Use

**Read this BEFORE answering — including when the question sounds conceptual, hypothetical
or like a quick opinion.** It holds account-specific facts and hard-won rules that cannot be
guessed from how the platform looks.

Use this skill when the user wants to:

- Scan, check, audit or analyse a website
- Turn a website's problems into a sales pitch, cold email or proposal
- Qualify a prospect before outreach
- Explain what is wrong with a site to a non-technical business owner

## The Tool

Use the **Rocket Launcher MCP** connector (`https://rocketlauncher.ai/mcp`). It has four tools:

| Tool | Use it when |
|---|---|
| `full_audit` | **Default.** One call returns the graded security/SSL/DNS/email/SEO scan, the detected tech stack and the fixable gaps. Use this unless you specifically need less. |
| `scan_website` | Only the graded report (security, SSL, DNS, SEO, infrastructure). |
| `website_lead_gaps` | Only the fixable issues, each with a severity and a sales-ready pitch line. |
| `detect_tech_stack` | Only the tech stack. Fast, lightweight. |

**Call `full_audit` once per domain.** Never call it repeatedly on the same site in one
conversation — the result does not change and each call costs time.

## How to Run an Audit

1. Get a domain. Accept anything the user types (`acme.be`, `www.acme.be`, `https://acme.be/nl`)
   and pass it straight through — the tool normalises it.
2. Call `full_audit`.
3. If the tool errors or returns nothing, say so plainly. Do **not** invent findings. A site that
   blocks scanners is itself worth reporting ("their firewall blocks automated checks").
4. Present the full result: the grade, the score, the graded cards, the tech stack, and every gap.

## Turning the Audit Into a Pitch

The gaps come back with a severity and a pitch line. Build the message from them — never from
generic marketing copy.

**Rules for the pitch:**

- **Lead with one concrete finding**, not a summary. "Your contact form has been broken since
  the SSL certificate expired" beats "we found several issues with your website".
- **Business consequence, not jargon.** No "TTFB", "CSP header", "canonical tag". Say "the page
  takes 6 seconds to load on a phone, which is where most of your customers are".
- **Pick the 2–3 highest-severity gaps.** A list of twelve reads as spam; three reads as
  someone who actually looked.
- **Never exaggerate.** If the site scores an A, say so and pitch something else (booking, AI
  chat, CRM) instead of manufacturing a problem.
- **Length:** 90–150 words for a cold email. One idea per paragraph. No bullet lists in the
  email body itself.
- **One call to action**, and make it small — a reply, not a 30-minute call.

## If the Business Has No Website

`full_audit` will fail or return nothing useful. Do not force it. Switch to the new-site pitch:
booking calendar, AI chat that answers after hours, and a CRM that stops leads getting lost.
Reference what they *do* have — a Google Business Profile with good reviews is leverage
("you have 87 reviews at 4.8 and nowhere to send the people who read them").

## Compliance

- Every outreach email needs a working unsubscribe. Use a real `mailto:` unsubscribe link.
  Never ship a bare `{{trigger_link}}` merge field — it resolves to nothing.
- If the message contains a GoHighLevel affiliate link, add an affiliate disclosure. If it does
  not, no disclosure is needed.
- Send from the dedicated outreach domain, not the main brand domain.

## What Good Output Looks Like

Report the audit in full detail first — the user paid for the scan. Then, if they asked for a
pitch, give the pitch as a separate, clearly-labelled block they can copy straight into an email.
