# Agent Skills Audit — SBAE

This document records the eight audited skills in `Skills/`, their source locations, Antigravity discovery mechanism, and verification evidence. The `Skills/` directory is preserved unmodified.

## Discovery Mechanism & Verification

- **Configuration File:** `.agents/skills.json`
  ```json
  {
    "entries": [
      {
        "path": "Skills"
      }
    ]
  }
  ```
- **Why `.agents/skills.json`:** Antigravity automatically discovers `.agents/skills/*/SKILL.md` or explicit `entries` in `.agents/skills.json`, but does not auto-discover a root `Skills/` folder without registration. Using `.agents/skills.json` preserves `Skills/` unchanged.
- **Verification Evidence:** After `.agents/skills.json` was created in Stage 1, all eight skills appeared in Antigravity's active `<skills>` list with their exact workspace `Skills/<name>/SKILL.md` paths.

## Eight-Skill Inventory

| Skill | Source Path | License / Attribution | Internal Reference Check | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `nextjs` | `Skills/nextjs/SKILL.md` | Not separately packaged | 44 rules in `references/` present (0 missing) | Targets Next.js 16.5 App Router. |
| `typescript` | `Skills/typescript/SKILL.md` | Not separately packaged | 44 rules in `references/` present (0 missing) | Installed `typescript@^6.0.3` for `eslint-config-next@16.5.0` peer compatibility. |
| `zod` | `Skills/zod/SKILL.md` | Not separately packaged | 46 rules in `references/` present (0 missing) | Targets Zod 4 (`zod@^4.6.7`). |
| `tdd` | `Skills/tdd/SKILL.md` | Not separately packaged | 42 rules in `references/` present (0 missing) | Red-green-refactor workflow. |
| `vitest` | `Skills/vitest/SKILL.md` | Not separately packaged | 47 rules in `references/` present (0 missing) | Targets Vitest 5 (`vitest@^5.1.2`). |
| `playwright` | `Skills/playwright/SKILL.md` | Not separately packaged | 45 rules in `references/` present (0 missing) | Browser binaries not yet downloaded. |
| `security-best-practices` | `Skills/security-best-practices/SKILL.md` | `Skills/security-best-practices/LICENSE.txt` (Apache 2.0) | 10 `references/*.md` present (0 missing) | Includes Next.js/React/TS security specs. |
| `web-accessibility` | `Skills/web-accessibility/SKILL.md` | `license: MIT` in `SKILL.md`; `Skills/web-accessibility/README.md` | 10 `references/*.md` & 4 `assets/*.md` present; 7 external sibling links (`../hugo-theme/...`, `../product-...`, `../react/...`, `../vite/...`) not in bundle | Bundle preserved untouched as required. |
