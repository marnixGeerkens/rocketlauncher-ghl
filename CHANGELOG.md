# Changelog

All notable changes. Format based on [Keep a Changelog](https://keepachangelog.com/), versions follow [SemVer](https://semver.org/).

## [1.0.0] - 2026-11-26

First public release.

### Added
- `rlu-ghl` CLI, MCP server and Claude Code skill/plugin on one codebase, with the 3-tier engine
  (Tier 1 official API v2/v3, Tier 2 internal app API with your own session, Tier 3 Playwright browser).
- The free RocketLauncher **Master Kit** (`kits/rocketlauncher-master`: 176 workflows, 17 funnels, 25 Super Agents,
  19 Voice AI agents, 66 AI Studio projects, courses, rentals, pipelines, fields) and `rlu-ghl kit export|import`.
- Lead Miner (`rlu-ghl leads`) and site rebuilder (`rlu-ghl rebuild`).
- Safety model: write gate (`--dry-run`, `--yes`, `--force`, `--confirm`), sandbox location, audit log, secret redaction.
- `install.sh` (macOS, Linux, Git Bash) and `install.ps1` (Windows PowerShell); Claude Code plugin marketplace
  (`/plugin marketplace add marnixGeerkens/rocketlauncher-ghl`).
- Beginner docs: INSTALL, GETTING-STARTED, MASTER-KIT, COMMANDS (generated from the CLI), HOW-IT-WORKS, FAQ.
- SECURITY policy and issue templates.

### Changed
- The launcher finds the install through `~/.rlu-ghl/install-dir`, so the Claude plugin works from its own cache.
- Upstream error stack traces are hidden unless `--verbose`.
- Maintainer and owner-specific notes moved to `docs/internal/`.
