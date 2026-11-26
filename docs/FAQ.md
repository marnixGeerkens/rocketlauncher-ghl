# FAQ

## Is it really free?

Yes. Rocket Launcher MCP is free and open source, and the Master Kit is a free gift from RocketLauncher. It extends an
upstream community GoHighLevel MCP server under its community license (free use and modification, free redistribution
with attribution, no commercial resale). See [LICENSE](../LICENSE) and [NOTICE](../NOTICE).

You still need your own GoHighLevel account.
No account yet? [Start a GoHighLevel trial](https://www.gohighlevel.com/highlevel-bootcamp?fp_ref=rocketlauncher) (partner link).

## Do I need to be a developer?

No. If you can copy a command into a terminal and edit a text file, you can use it. [INSTALL.md](INSTALL.md) is written
for that. With Claude Code you can skip most commands and just ask in plain language.

## Where does my data go?

Nowhere except GoHighLevel. The tool runs on your computer with your own token and your own login. There is no server
of ours in between. Your token lives in `~/.rlu-ghl/.env`; keep it private.

## Is it safe? Can it delete my stuff?

Writes are blocked unless you add `--yes` (or preview with `--dry-run`); deletes also need `--force`; kit import is a
preview unless you add `--yes --confirm`. Everything written is logged in `~/.rlu-ghl/audit.jsonl`. Read
[the safety model](HOW-IT-WORKS.md#safety-model). Still, start in a test sub-account.

## What is a Private Integration Token?

GoHighLevel's official way to give a program access to one sub-account with only the permissions (scopes) you tick.
You create it under Settings, Private Integrations. [Step by step](INSTALL.md#3-get-your-credentials).

## What is the difference between Tier 1, 2 and 3?

Tier 1 = official API with your token (stable, limited). Tier 2 = the internal API of the GoHighLevel web app using your
login (unlocks workflows, funnels, AI agents; can change without notice). Tier 3 = a real browser (fallback).
[How it works](HOW-IT-WORKS.md).

## Is Tier 2/3 allowed by GoHighLevel?

It uses undocumented endpoints with your own logged-in session on your own account. It may not be covered by
GoHighLevel's terms and can break when they update their app. Use it at your own risk. Tier 1 is the documented API.
This project is not affiliated with or endorsed by GoHighLevel.

## Which do I use: the CLI, the MCP server or the Claude skill?

- **CLI** (`rlu-ghl ...`): you type commands, or an AI agent runs them in a shell. Cheapest in tokens.
- **MCP server**: your AI app (Claude Code, Cursor, Codex, Claude Desktop) gets the tools directly.
- **Claude Code plugin/skill**: teaches Claude when to use the CLI. Install it with the plugin commands in
  [INSTALL.md](INSTALL.md#claude-code).

They all run the same code, so pick whatever fits.

## Does it work with a white-label or agency account?

Yes. For agency commands add an agency token as `GHL_AGENCY_API_KEY`. `rlu-ghl auth login --app-url <your white-label
url>` handles white-label logins. Use `--account <name>` to keep several saved logins.

## Why does `auth status` say Tier 2 or 3 is not ready?

You have not logged in yet. Run `rlu-ghl auth login` once. Tier 1 works without it.

## The Master Kit import says "exists" for lots of things. Why?

Import matches by name and never overwrites. "exists" means it is already there. See [MASTER-KIT.md](MASTER-KIT.md).

## Can I use it for several clients?

Yes. `rlu-ghl provision` creates a sub-account and a token per client, `rlu-ghl clients` lists them,
`--account` switches logins, and `RLU_TEST_LOCATION` fences your writes to a sandbox. Commands: [COMMANDS.md](COMMANDS.md).

## How do I update?

Run the installer again. It pulls the latest version and rebuilds.

## How do I report a bug or ask for a feature?

[Open an issue](https://github.com/marnixGeerkens/rocketlauncher-ghl/issues/new/choose). Never paste tokens, session
files or customer data (see [SECURITY.md](../SECURITY.md)). For questions and show-and-tell, join the
[Skool community](https://www.skool.com/rocketlauncher-university). More from RocketLauncher: https://rocketlauncher.ai
