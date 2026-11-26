# GoHighLevel Workflow Building Rules

## When to Use

**Read this BEFORE answering any question that touches a GoHighLevel workflow or automation.**
That includes questions you think you can answer from general knowledge:

- building, editing or debugging a workflow
- *planning, designing, sketching or "just tell me how you'd structure it"*
- branching, if/else, conditions, routing
- scheduling something to run automatically
- "can GoHighLevel do X?"

Do not skip this skill because the question sounds conceptual. **The most expensive mistakes
here look completely reasonable in a plan and fail silently at runtime.** The rules below were
learned by shipping broken workflows and cannot be derived from how the UI appears to work.
They override optimism and they override what the platform documentation implies.

## The First Rule

**The public GoHighLevel API cannot create or edit workflows.** It can list and read them,
nothing more. Anyone who tells the user otherwise is wrong.

Three paths actually work:

1. **The AI Workflow Builder in the UI** — describe the workflow in natural language and let
   GHL build it. Most reliable path for a human. Start here.
2. **The builder UI by hand** — slowest, always works.
3. **The internal API** (capture-and-replay from a logged-in session) — what the `rlu-ghl`
   tooling uses. Powerful, unversioned, breaks without warning.

## Traps That Cost Real Hours

**Multi-branch `if_else` is the number-one trap. Never recommend a 3-way branch.**
A hand-wired or API-injected multi-branch `if_else` **does not evaluate at runtime**.
GoHighLevel linearises branches using hidden marker steps that only its own builder emits, so a
branch structure that reads perfectly in the plan and in the JSON silently never fires. Nesting
if/else inside if/else has the same problem and is worse to debug.

*The correct pattern — always give this instead:* move the decision to the data.
Tag the contact at the source, then give **each tag its own single-path workflow**.

```
hot  → tag lead-hot   → workflow "Hot Lead Email"    (trigger: tag lead-hot)
warm → tag lead-warm  → workflow "Warm Lead Email"   (trigger: tag lead-warm)
cold → tag lead-cold  → workflow "Cold Lead Email"   (trigger: tag lead-cold)
```

The tagging itself happens wherever the signal already lives — the agent, the form, the lead
score automation — not inside a branch. This is exactly how the live lead machine routes
`audit-website` vs `no-website`, and it is why that machine works. Deterministic, debuggable,
one entry point per workflow, and each path can be paused independently.

**A branch can point at a step that does not exist.**
The workflow saves and publishes happily; that half of the funnel is simply dead. If leads
"disappear" mid-workflow, check that every branch target actually resolves.

**Injected `ai_agent` steps lose their `stepIndex`.**
Symptom: the builder shows "#undefined" and `{{ai_agent.1.response}}` renders empty in the email.
*Fix:* open the step in the builder once and save. That re-materialises the index.

**A `contact_tag` trigger's specific tag cannot be set through the API** — the server drops the
filter. Set the tag in the UI, or use a Super Agent `tag` trigger, which *is* fully programmable.

**Adding a `schedule` trigger to a Super Agent drops its `chat` trigger.** Expected behaviour,
still surprising. If the agent must do both, say so explicitly.

**A published workflow with zero triggers is dead weight.** It looks live, runs never, and
confuses everyone reading the folder later. Unpublish it.

## Merge Fields

- `{{trigger_link}}` on its own resolves to **nothing**. Never use it as an unsubscribe href.
  Use a real `mailto:` unsubscribe.
- Test every merge field with a real contact before publishing. An empty merge field in a cold
  email reads as a scam.

## Scheduling — Two Different Systems

| System | What it runs | Programmable |
|---|---|---|
| Super Agent `schedule` trigger | a full agent, on cron / interval / once | **Yes** — this is the one to use |
| Ask AI Scheduled Tasks | a recurring natural-language prompt | Yes, via the Ask AI scheduled-tasks API |
| Workflow `wait` steps | a delay inside one contact's journey | n/a — not a scheduler |

If the user wants "GHL to run something every morning", the Super Agent schedule trigger is the
answer, not a workflow.

**A prompt written for chat will stall on a schedule.** Conversational prompts ask a clarifying
question and wait forever when nobody is there. Give any scheduled agent an explicit
scheduled-run mode with defaults for every input it would otherwise ask about.

## Before You Publish

- Every branch target exists
- Every trigger is enabled and has its filter set
- Every merge field renders on a real test contact
- Emails have a working unsubscribe
- The AI step is allowed only the tools it actually needs, not the whole connector
- One entry point per workflow, and you can name it
