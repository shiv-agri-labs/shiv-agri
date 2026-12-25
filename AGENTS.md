# AGENTS.md

Guidance for AI coding agents working on Shiv Agri (farm management, soil/water/fertilizer testing, public site).

## Read first

- `claude-skills/SKILLS.md`: project rules. They outrank every design skill below: no commits or pushes, no production access, no new docs or tests unless asked, no running or building the app unless asked.
- `context.md`: domain and architecture. `graphify-out/GRAPH_REPORT.md`: map of the code.
- `.agent/skills/server-migration/SKILL.md`: moving production to a new server, choosing an EC2 machine, checking AWS cost. Read it before any of those.

## Frontend facts that decide which tool fits

- **Angular 20**, standalone components, plain CSS per component. There is no React, Tailwind, shadcn or StyleX, and no `components.json`.
- Bootstrap, jQuery plugins and `src/assets/css/custom.css` are global (order in `frontend/angular.json`). Icons are Font Awesome (`fas fa-*`). The soil, water and fertilizer testing grids use AG Grid.
- Component tokens go on `:host`, not `:root`: Angular's view encapsulation rewrites `:root` in component CSS, so the variables never apply. See `frontend/src/app/pages/login/login.css`.
- The app also ships on iOS and Android through Capacitor and is used on tablets in the field. Keep safe-area insets, touch targets of at least 48px on tablet, and Gujarati text working (Noto Sans Gujarati).

## UI work: which skill leads

For any new or changed UI, pick **one lead** from this table. The others support it. Two leads on one screen give conflicting directions.

| Task | Lead | Support |
| --- | --- | --- |
| New public page (landing, service, about, campaign) | `hallmark` | 21st `find` for real page sections, Hairline for a figure |
| New app screen (dashboard, list, form, settings) | `hallmark`, app-screen scope | Astryx for layout patterns, 21st `find` with type `component` |
| New single component (modal, filter bar, card, picker) | `21st` `find`, ported to Angular | Astryx component docs, `hallmark` component scope for the states |
| Existing screen looks generic, dated or untidy | `unslop` | 21st `check` |
| Full redesign of an existing page | `hallmark redesign <path>`, only when the user asks for Hallmark by name; otherwise `unslop` | 21st `find` |
| Empty state, 404, onboarding, feature illustration | Hairline | |
| Small fix (spacing, one colour, a label) | None. Edit it in the screen's own style | |

### Workflow

1. **Ground.** Open the target screen and its nearest siblings. Note the colours, fonts, spacing and components they use. For UX rules, query the project's own skill from the repo root:
   `python3 .agent/skills/ui-ux-pro-max/scripts/search.py "<topic>" --domain ux -n 5`
2. **Reference.** Look before inventing: run at least two focused 21st `find` searches, and read the matching Astryx page for app screens.
3. **Direct.** Let the lead skill set the direction and show it to the user before editing. `hallmark` and `unslop` both stop to ask; do not skip that unless the user said to go ahead.
4. **Build in Angular.** Port structure and behaviour, never paste JSX or utility classes. Reuse existing components, services and Font Awesome icons. Build loading, empty, error and full states for anything that loads data.
5. **Check.** Run the checks below, fix what applies, and report what was skipped.

### When skills disagree

1. The user's words, then `claude-skills/SKILLS.md`.
2. The existing look of the screen or its siblings. A dealt Hallmark theme or a 21st component never replaces it unless the user asked for a redesign.
3. The lead skill, then the supporting ones.

**Colour: farm green is the standard for all new UI.** Primary `#15803d`, hover `#166534`, headings `#14532d`, tint `#f0fdf4`, soft fill and borders `#dcfce7`. The full palette and contrast limits are in `design-system/shiv-agri-farm-management/MASTER.md`.

- White text needs `#15803d` or darker; brighter greens such as `#22c55e` and `#66bb6a` fail contrast.
- Login, complete-profile and admin role management are still indigo, and soil testing and a few others use a purple gradient (`#667eea` to `#764ba2`). For a small edit there, match the screen. When one is redesigned, move it to farm green. Do not recolour it as a side effect of other work.
- Never add the purple gradient or indigo to new UI.
- This palette outranks colours from a Hallmark theme, a 21st component or `ui-ux-pro-max`.

**Type: Lora for headings and large figures, Raleway for everything else.** Same rule as colour: match the screen for small edits, use these for new or redesigned UI, and let them outrank a skill's font choice.

- Keep `'Noto Sans Gujarati'` in both font stacks.
- For columns of numbers use Lora with `tabular-nums`; Raleway's digits do not line up.
- Both are bundled in `frontend/src/assets/fonts/fonts.css`. Never add a Google Fonts `@import`: the mobile apps must work offline.

## The tools

### Hallmark: designs new pages

[usehallmark.com](https://www.usehallmark.com/) · skill `hallmark` · `/hallmark <prompt>`, `/hallmark redesign <path>`, `/hallmark audit <path>`

- Asks once for material, audience, the one action and tone, then picks from 50 themes or designs from scratch when told "custom". Varies layout between builds and lints its own output. Never invents metrics, testimonials or logos.
- For dashboards, forms and settings it switches to app-screen rules: no hero, restrained colour, tables before cards, four data states.
- In this repo:
  - Shiv Agri is an existing brand, so keep its logo, colours and fonts. If the user wants a fresh look, the `furrow` theme (farm records) is a relevant start, recoloured to farm green.
  - Put its tokens on the component's `:host`. Do not add its `base.css` or its `html, body` rules globally; they would hit every Bootstrap page.
  - It can write `.hallmark/`, `design.md` and preview files. Ask before leaving any of them in the repo.

### unslop: fixes existing screens

[github.com/heydamir/unslop](https://github.com/heydamir/unslop) · skill `unslop:unslop` · `/unslop this page`

- Audits for signs of generated UI (gradients, glows, emoji labels, loud copy, uneven spacing), proposes a direction, then fixes in nine passes: spacing, colour, icons, copy, type, layout, details, visuals, motion.
- Keeps features, content and section order. If a screen is already good it says so and suggests small refinements.
- In this repo: "icons" means one consistent Font Awesome size and weight, not a new icon set. Its live-site snapshot and story video need Playwright; ask before installing it.

### 21st: finds and checks UI

[21st.dev/mcp](https://21st.dev/mcp) · skill `21st:21st` · MCP tools `find`, `show`, `create`, `check`, `more`

- `find` searches 12,000+ React components, themes, templates and sections of real product sites. Search one section or component at a time, naming the kind of product. Searching is free.
- `show` puts a few options in front of the user to choose from.
- `check` reviews code for accessibility, tokens, type, motion and responsiveness. It reads Angular templates and CSS.
- In this repo:
  - Results are React with Tailwind. Use them as reference and port them; never run `21st add`, `shadcn` or `21st init`.
  - Fetching component code is limited to 2 a day on the free plan. Judge from previews first.
  - `create` spends the account's AI credits. Ask first.
  - MCP calls leave this machine. Keep customer data out of queries, and check project files with the CLI, which runs locally: `npx -y @21st-dev/cli check <paths>`.

### Hairline: interactive line figures

[hairline.lucasmarkes.com](https://hairline.lucasmarkes.com/skills) · skills `hairline-create` (from an idea) and `hairline-adopt` (from an SVG) · `/hairline-create <idea>`, `/hairline-adopt <file.svg>`

- Draws one isometric line figure that responds to the pointer. Use one per screen at most, and never inside dense data screens. It must still read well at rest, because phones and tablets have no hover.
- The package `@lucasmarkes/hairline` has 33 ready figures. Good fits here: `sieve` (no soil samples), `basket` (empty shop), `drawer` (no records), `plot` (no chart data), `loupe` (no search results), `query` (404).
- In this repo:
  - Use the plain DOM functions, not `/react`: call the figure with an `ElementRef` in `ngAfterViewInit` and call `destroy()` in `ngOnDestroy`. Pass `theme: "light"` and a `label`. Ask before adding the dependency.
  - The skills output a standalone demo page with its own slider and buttons. Generate it outside the repo, let the user approve it, then move only the figure into a component.

### Astryx: reference for app layout

[astryx.atmeta.com](https://astryx.atmeta.com/docs/getting-started) · Meta's open-source design system

- **Reference only.** It requires React 19, so its components cannot run in this Angular app. Do not install `@astryxdesign/*`, import its CSS or run its `init`.
- Read the web pages for patterns: [layout](https://astryx.atmeta.com/docs/layout), [principles](https://astryx.atmeta.com/docs/principles), [templates](https://astryx.atmeta.com/templates) (dashboards, tables, forms, settings, login), and `/components/<Name>` for anatomy and states.
- Principles worth carrying over: dense data goes in rows, not in a card per item; badges are for counts and fixed statuses; spacing and colour come from tokens; change a kind of part once, not page by page.
- Never run `npx astryx`. On npm that name is an unrelated package; the real CLI is `@astryxdesign/cli`.

## Checks before handing over UI

These only read files, so they are allowed without running the app (the second downloads its CLI on first use):

```bash
node ~/.claude/skills/hallmark/scripts/sloplint.mjs <changed .html and .css> --scope app
npx -y @21st-dev/cli check <changed files>
```

- Use `--scope component` for one component and `--scope page` for a public page. On screens Hallmark did not build, ignore gates 20 (its stamp) and 34 (`html`/`body` overflow), and fix findings in the lines you touched rather than the whole file.
- Rendered checks (`sloplint --render`, screenshots, unslop's before and after) need the dev server. Run them only if the user asked to run the app; otherwise say they were skipped.
- Confirm by reading the code: no new hardcoded colours, visible `:focus-visible`, reduced motion respected, labels on icon-only buttons, no horizontal scroll at 375px, and nothing invented in copy or figures.

If a skill or the 21st server is missing in the session, say so and continue with the rest. Do not imitate it from memory.
