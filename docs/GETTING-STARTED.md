# Getting started: your first 10 commands

You finished [INSTALL.md](INSTALL.md) and `rlu-ghl auth status` shows Tier 1 ready. Here are 10 commands, in order. Every
one of them is **read-only or a preview**: nothing in your account changes.

Tip: add `--json` to any command to get raw JSON (handy for scripts and AI agents), and `--help` to see every option.

> **First step if you have no HighLevel account:** [start the free 30-day trial](https://www.gohighlevel.com/highlevel-bootcamp?fp_ref=rocketlauncher) (partner link), then finish [INSTALL.md](INSTALL.md).

## 1. See what exists

```bash
rlu-ghl --help
```

![rlu-ghl --help](media/help.png)

The list is grouped: `auth` (credentials), `tools`/`call` (the Tier-1 tool registry), and one group per area
(`workflow`, `super-agent`, `voice-ai`, `funnels`, `leads`, `kit`, ...). The full list with examples is in
[COMMANDS.md](COMMANDS.md).

## 2. Check your connection

```bash
rlu-ghl auth status
```

Shows your redacted token, your Location ID and which tiers are ready. Tier 1 needs only the token. Tier 2 and 3 need
`rlu-ghl auth login` (step 10).

## 3. Find a tool

```bash
rlu-ghl tools list -s contact
```

A **tool** is one thing the official API can do, like `search_contacts`. There are about 1,250. Each line shows its area and
whether it only reads (`read`) or changes data (`write`, `delete`). Useful filters: `-s <text>` search,
`-a read` only safe tools, `-c <category>`, `-l <n>` how many rows.

## 4. List only the safe ones

```bash
rlu-ghl tools list -a read -l 15
```

## 5. Run a read tool

```bash
rlu-ghl call search_contacts '{"limit":3}'
rlu-ghl call get_pipelines
```

`call <tool> '<json arguments>'` runs any tool. The output ends with which tier served the call, for example
`served by Tier 1 (public-v2-api)`. On Windows PowerShell the JSON quoting is awkward: use Git Bash, or write the
inner quotes as `\"`.

## 6. Preview a write (dry run)

```bash
rlu-ghl call create_contact '{"firstName":"Ada","email":"ada@example.com"}' --dry-run
```

![dry run output](media/dry-run.png)

Without `--dry-run` or `--yes` a write is refused (`BLOCKED: "create_contact" mutates data`). Only `--yes` executes it.
Deleting needs `--yes --force`. This is the safety net, see [HOW-IT-WORKS.md](HOW-IT-WORKS.md#safety-model).

## 7. Look at your AI agents

```bash
rlu-ghl super-agent list
rlu-ghl voice-ai list
```

These use the internal API (Tier 2), so they need the login from step 10. They list your Agent Studio Super Agents and
Voice AI agents with their IDs and status.

## 8. Look at funnels and websites

```bash
rlu-ghl funnels list
```

Tier 1: works with just your token (scope `funnels/funnel.readonly`).

## 9. Preview the Master Kit

```bash
rlu-ghl kit import --loc <locationId> --from kits/rocketlauncher-master
```

![kit import dry run](media/kit-dry-run.png)

Reads the free Master Kit (176 workflows, 17 funnels, 25 Super Agents, 19 Voice AI agents and more) and prints a plan
of what it would create in your account. **Dry run is the default; nothing is written.** Read
[MASTER-KIT.md](MASTER-KIT.md) before you apply it.

## 10. Log in for Tier 2 and 3 (optional but powerful)

```bash
rlu-ghl auth login
rlu-ghl auth status
```

A browser opens, you sign in to GoHighLevel, the session is saved on your computer. Now workflows, funnels, agents,
courses, AI Studio and the Master Kit import work.

## Where next

- Ask Claude Code instead of typing commands: [INSTALL.md, Claude Code](INSTALL.md#claude-code)
- Build a workflow from a sentence: `rlu-ghl workflow build-ai "<what it should do>" --dry-run`
- Generate leads: [LEADMINER.md](LEADMINER.md)
- Rebuild a website on GoHighLevel: `rlu-ghl rebuild extract https://example.com`
- Questions: [FAQ.md](FAQ.md), or the [Skool community](https://www.skool.com/rocketlauncher-university)
