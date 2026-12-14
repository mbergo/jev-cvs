---
name: "Guardrail Control Plane — Operations Slate"
description: "Dark, calm, data-dense enterprise/healthcare-security design system for AI-safety guardrail evaluation and monitoring."
---

## Overview

Guardrail Control Plane is an operations console built for AI-safety engineers evaluating prompts against 44 guardrails and monitoring detection quality in real time. The visual language is calm, high-contrast, and clinical: deep slate surfaces, crisp 1px structural borders, tabular monospace metrics, and strict semantic color discipline.

- **Audience:** AI-safety engineers, security operations analysts, and clinical compliance leads.
- **Personality:** Calm, authoritative, precise, and unhurried—built to answer "what needs my attention right now?" in one glance without visual noise.
- **Style:** Dark enterprise/healthcare-security console. Flat tonal layering with 1px borders and subtle shadows; zero gradients, zero glassmorphism, zero decorative illustrations.

## Colors

The palette anchors on deep slate (`#0F1620`) and elevated slate (`#17212E`) separated by 1px `#263445` borders. A single confident crimson accent (`#D6334B`) is reserved strictly for blocks, failures, and primary actions. Statuses use a color-blind-safe semantic palette and are always paired with an icon and text label—never color alone.

- **Primary / Crimson (`#D6334B`):** Reserved for primary CTAs, active block actions, and critical failure indicators.
- **Success (`#3FB68B`):** Correct detections, passing thresholds, and healthy endpoints.
- **Warning (`#E8A23A`):** Needs review, review-band scores, and degraded metrics.
- **Error (`#E5484D`):** Missed detections, unexpected blocks, and endpoint errors.
- **Info (`#4C8DFF`):** Informational badges, keyboard focus rings, and interactive chart highlights.

```yaml
colors:
  primary: "#D6334B"
  primary-text: "#FF888F"
  on-primary: "#FFFFFF"
  primary-container: "#680018"
  on-primary-container: "#FFDADA"
  surface: "#0F1620"
  surface-container: "#17212E"
  surface-container-high: "#1E2A3A"
  surface-container-lowest: "#0A1018"
  on-surface: "#EBF1FF"
  on-surface-variant: "#A5ABB9"
  outline: "#707784"
  outline-variant: "#263445"
  success: "#3FB68B"
  on-success: "#002115"
  success-container: "#003827"
  on-success-container: "#85F8C8"
  warning: "#E8A23A"
  on-warning: "#2A1800"
  warning-container: "#462B00"
  on-warning-container: "#FFDDB5"
  error: "#E5484D"
  error-text: "#FF8986"
  on-error: "#181818"
  error-container: "#68000F"
  on-error-container: "#FFDAD8"
  info: "#4C8DFF"
  on-info: "#001A42"
  info-container: "#002E6A"
  on-info-container: "#D8E2FF"
```

## Typography

**Inter** handles all UI navigation, labels, and prose, while **JetBrains Mono** with tabular figures (`tnum`) renders prompt IDs, raw prompt text, noul probabilities, latencies, and table figures so columns align vertically.

```yaml
typography:
  headline-lg:
    fontFamily: "Inter"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.3px
  headline-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.2px
  headline-sm:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.1px
  body-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
  body-md:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
  body-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
  label-lg:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-lg:
    fontFamily: "JetBrains Mono"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    fontFeature: "tnum"
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    fontFeature: "tnum"
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    fontFeature: "tnum"
```

## Layout & Spacing

Desktop-first fluid grid targeting `1440px` and collapsing cleanly down to `768px` (sidebar collapses to icon rail or drawer; multi-column KPI and chart grids reflow from 8/4 columns to 2/1 columns). Built on an **8px base grid** with a 4px half-step for compact table cells and inline badge spacing.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 24px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on tonal contrast (`#0F1620` canvas → `#17212E` card surface → `#1E2A3A` interactive hover/elevated surface) framed by crisp 1px `#263445` borders and subtle dark ambient shadows (`0 1px 2px rgba(0, 0, 0, 0.35)`). Never use gradients, neon glows, or backdrop blur.

## Shapes

Cards and primary panels use a `12px` radius (`rounded-md`). Compact controls (buttons, inputs, table pills, segmented controls) step down to `8px` (`rounded`) or `4px` (`rounded-sm`). Status chips and sensitivity dots use `9999px` (`rounded-full`).

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are immediate and understated: 100ms ease-out for hover, focus rings, and segmented control toggles; 200ms decelerating transitions for slide-over rule drawers and expandable table rows. Never animate layout properties (`width`, `height`); animate `opacity`, `transform`, and `background-color`/`border-color` only.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  drawer-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  drawer-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Clinical, direct, and operational. Use exact domain terms (`noul`, `recall`, `miss rate`, `guardrail`, `block`, `redact`, `allow`, `review band`).
- **Capitalisation:** Sentence case for headings, buttons, and table headers (`Accuracy by guardrail group`, `Start run`, `Mark as reviewed`).
- **Status Discipline:** Every status badge or indicator pairs a Material Symbols Outlined icon, a clear text label, and a semantic color.
- **Numbers & Dates:** Tabular monospace figures (`93.4%`, `4.8 s`, `1,412 / 2,000`, `2026-12-02 04:15 UTC`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`

## Do's and Don'ts

- **Do** pair every status color with an icon and text label.
- **Do** include visible `focus-visible` keyboard rings (`ring-2 ring-info`) on all interactive controls.
- **Do** use `JetBrains Mono` with `tabular-nums` for all IDs, prompts, noul scores, and metrics.
- **Don't** use gradients, backdrop blur, or decorative illustrations anywhere.
- **Don't** use crimson `#D6334B` for informational or success elements—reserve it strictly for blocks, failures, and primary actions.
