# taste-skill — vendored third-party skill collection

This directory vendors **taste-skill** by **leonxlnx**, a collection of frontend-design "taste"
skills (Awwwards-level layout, GSAP motion, anti-slop, brand/minimalist/brutalist/soft design
languages, image-to-code, redesign). It is used by rlu-ghl's **AI Studio (Vibe) website building**
and the **`rlu-ghl rebuild`** pipeline to produce genuinely high-quality websites.

- **Upstream:** https://github.com/Leonxlnx/taste-skill
- **License:** MIT (see `LICENSE` in this directory — preserved unmodified).
- **Author:** leonxlnx.

Unmodified vendor copy. The skill index is in `llms.txt`; each skill is `skills/<name>/SKILL.md`.
We do not claim authorship of these skills; they are included under their MIT license with
attribution. If you fork rlu-ghl, keep this NOTICE and the LICENSE.

## How rlu-ghl uses these
When building or rebuilding a website on GHL's AI Studio (Vibe), the agent loads a taste skill to
drive the design language (default: `design-taste-frontend` / `gpt-taste`). See
`skills/ai-web-designer/SKILL.md` and `skills/rlu-ghl/SKILL.md` (Vibe section).
