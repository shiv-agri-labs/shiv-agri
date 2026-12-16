# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Shiv Agri Farm Management
**Generated:** 2026-05-02 13:35:02
**Category:** Agriculture/Farm Tech

---

## Global Rules

### Color Palette

| Role | Hex | CSS Variable |
|------|-----|--------------|
| Primary: buttons, links, selection | `#15803D` | `--color-primary` |
| Primary hover and pressed | `#166534` | `--color-primary-hover` |
| Heading text | `#14532D` | `--color-heading` |
| Body text | `#374151` | `--color-text` |
| Muted text | `#6B7280` | `--color-text-muted` |
| Page or section tint | `#F0FDF4` | `--color-background` |
| Card and input surface | `#FFFFFF` | `--color-surface` |
| Selected and chip fill, card border | `#DCFCE7` | `--color-primary-soft` |
| Stronger green border | `#BBF7D0` | `--color-primary-border` |
| Neutral border | `#E2E8F0` | `--color-border` |
| Error text | `#B91C1C` | `--color-danger` |
| Error fill | `#FEF2F2` | `--color-danger-soft` |

**Color Notes:** Farm green, taken from the farm management and admin pages. Chosen as the standard for new UI on 2026-12-16, replacing indigo.

- White text needs `#15803D` or darker. It fails 4.5:1 on `#16A34A` (3.30), `#22C55E` (2.28) and `#66BB6A` (2.36), so use those only for decoration.
- Text on `#DCFCE7` should be `#166534` or darker.
- Use solid fills, not green gradients, for new buttons.
- Declare these variables on the component's `:host`, not `:root`.

### Typography

- **Headings and large figures:** Lora, weights 500 to 700. `font-family: 'Lora', 'Noto Sans Gujarati', Georgia, serif`
- **Everything else** (body, labels, buttons, inputs, tables): Raleway, weights 400 to 800. `font-family: 'Raleway', 'Noto Sans Gujarati', sans-serif`
- **Gujarati:** neither font covers it, so keep `'Noto Sans Gujarati'` (bundled, 400 and 700) in both stacks.
- **Columns of numbers** (results, money, quantities): use Lora with `font-variant-numeric: tabular-nums`. Raleway has no tabular digits, so its numbers never line up in a column.
- **Numbers inside Raleway text:** add `font-variant-numeric: lining-nums`, so digits share one height.
- Chosen as the standard for new UI on 2026-12-16, replacing Fira Code and Fira Sans, which the app never used.

**Loading:** both fonts are bundled in `frontend/src/assets/fonts/fonts.css` and work offline in every component. Never add a Google Fonts `@import`; the iOS and Android apps must work without a connection.

### Spacing Variables

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` / `0.25rem` | Tight gaps |
| `--space-sm` | `8px` / `0.5rem` | Icon gaps, inline spacing |
| `--space-md` | `16px` / `1rem` | Standard padding |
| `--space-lg` | `24px` / `1.5rem` | Section padding |
| `--space-xl` | `32px` / `2rem` | Large gaps |
| `--space-2xl` | `48px` / `3rem` | Section margins |
| `--space-3xl` | `64px` / `4rem` | Hero padding |

### Shadow Depths

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,0.05)` | Subtle lift |
| `--shadow-md` | `0 4px 6px rgba(0,0,0,0.1)` | Cards, buttons |
| `--shadow-lg` | `0 10px 15px rgba(0,0,0,0.1)` | Modals, dropdowns |
| `--shadow-xl` | `0 20px 25px rgba(0,0,0,0.15)` | Hero images, featured cards |

---

## Component Specs

### Buttons

```css
/* Primary Button */
.btn-primary {
  background: #15803D;
  color: white;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  background: #166534;
  transform: translateY(-1px);
}

/* Secondary Button */
.btn-secondary {
  background: transparent;
  color: #15803D;
  border: 2px solid #15803D;
  padding: 12px 24px;
  border-radius: 8px;
  font-weight: 600;
  transition: all 200ms ease;
  cursor: pointer;
}
```

### Cards

```css
.card {
  background: #FFFFFF;
  border: 1px solid #DCFCE7;
  border-radius: 12px;
  padding: 24px;
  box-shadow: var(--shadow-md);
  transition: all 200ms ease;
  cursor: pointer;
}

.card:hover {
  box-shadow: var(--shadow-lg);
  transform: translateY(-2px);
}
```

### Inputs

```css
.input {
  padding: 12px 16px;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  font-size: 16px;
  transition: border-color 200ms ease;
}

.input:focus {
  border-color: #15803D;
  outline: none;
  box-shadow: 0 0 0 3px #15803D40;
}
```

### Modals

```css
.modal-overlay {
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(4px);
}

.modal {
  background: white;
  border-radius: 16px;
  padding: 32px;
  box-shadow: var(--shadow-xl);
  max-width: 500px;
  width: 90%;
}
```

---

## Style Guidelines

**Style:** Organic Biophilic

**Keywords:** Nature, organic shapes, green, sustainable, rounded, flowing, wellness, earthy, natural textures

**Best For:** Wellness apps, sustainability brands, eco products, health apps, meditation, organic food brands

**Key Effects:** Rounded corners (16-24px), organic curves (border-radius variations), natural shadows, flowing SVG shapes

### Page Pattern

**Pattern Name:** Feature-Rich Showcase

- **CTA Placement:** Above fold
- **Section Order:** Hero > Features > CTA

---

## Anti-Patterns (Do NOT Use)

- ❌ Generic design
- ❌ Ignored accessibility
- ❌ AI purple/pink gradients

### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Heroicons, Lucide, Simple Icons)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Heroicons/Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] Light mode: text contrast 4.5:1 minimum
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
