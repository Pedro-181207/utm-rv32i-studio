---
name: UTM · RV32I Studio
description: Precision benchtop EDA workstation and 5-stage RISC-V VHDL pipeline simulator.
colors:
  signal-amber: "#FB923C"
  signal-amber-cta: "#F97316"
  signal-amber-light: "#AE360A"
  chassis-void: "#0C0D0F"
  chassis-panel: "#15171B"
  chassis-rail: "#1D2026"
  chassis-well: "#0A0B0D"
  chassis-hover: "#262A32"
  ink-primary: "#F3F4F6"
  ink-secondary: "#B4BCC8"
  ink-muted: "#8E98A8"
  lab-app: "#E4E7EC"
  lab-panel: "#F8FAFC"
  lab-rail: "#EDF0F5"
  lab-ink: "#0F172A"
  christmas-app: "#08110D"
  christmas-accent: "#34D399"
  crt-app: "#040805"
  crt-accent: "#4ADE80"
  stage-if: "#60A5FA"
  stage-id: "#C084FC"
  stage-ex: "#FBBF24"
  stage-mem: "#34D399"
  stage-wb: "#22D3EE"
  signal-flush: "#FB7185"
typography:
  headline:
    fontFamily: "IBM Plex Sans, system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  title:
    fontFamily: "IBM Plex Sans, system-ui, -apple-system, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  body:
    fontFamily: "IBM Plex Sans, system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "IBM Plex Mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "0.05em"
  code:
    fontFamily: "IBM Plex Mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.78125rem"
    fontWeight: 400
    lineHeight: 1.58
    letterSpacing: "0em"
    fontFeature: "tnum"
rounded:
  inner: "4px"
  instrument: "6px"
  modal: "8px"
  pill: "9999px"
spacing:
  tight: "6px"
  row: "8px"
  panel: "10px"
  drawer: "12px"
  section: "20px"
components:
  button-cta:
    backgroundColor: "{colors.signal-amber-cta}"
    textColor: "{colors.chassis-void}"
    typography: "{typography.body}"
    rounded: "{rounded.instrument}"
    padding: "0 10px"
    height: "28px"
  button-keycap:
    backgroundColor: "{colors.chassis-rail}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.instrument}"
    padding: "0 8px"
    height: "28px"
  select-control:
    backgroundColor: "{colors.chassis-rail}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.instrument}"
    padding: "0 8px"
    height: "28px"
  segmented-control:
    backgroundColor: "{colors.chassis-well}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.instrument}"
    padding: "2px"
    height: "26px"
  stage-pill:
    backgroundColor: "{colors.chassis-panel}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.inner}"
    padding: "2px 6px"
  panel-surface:
    backgroundColor: "{colors.chassis-panel}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.instrument}"
    padding: "0px"
  rocker-toggle:
    backgroundColor: "{colors.chassis-rail}"
    textColor: "{colors.ink-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.instrument}"
    padding: "0 8px"
    height: "28px"
---

# Design System: UTM · RV32I Studio

## Overview

**Creative North Star: "The Precision Benchtop Logic Analyzer"**

UTM · RV32I Studio is an engineering workstation inspired by Saleae Logic 2, Teenage Engineering hardware consoles, and Zed Editor. Every surface behaves like a calibrated laboratory instrument: dark anodized graphite enclosures (`chassis-void` through `chassis-rail`), recessed signal troughs for code editors and schematic canvases, machined top-specular rail bars, and physical keycap transport buttons. The interface exists in **Operate** mode for UTM Computer Architecture students and faculty compiling C/ASM to `Instruction_Memory.vhd` and inspecting every clock cycle of the 5-stage RV32I pipeline.

Color, motion, and typography stay strictly functional. Saturated hues never appear as decorative gradients or ambient glows; instead, chromatic energy is rationed to the primary calibration amber (`signal-amber`) and the five immutable VHDL pipeline stage signals (`IF`, `ID`, `EX`, `MEM`, `WB`) plus hardware hazard alerts (`STALL`, `FLUSH`). All four themes (`UTM Ingeniería (Oscuro)`, `Laboratorio Claro`, `Navidad`, and `Retro CRT`) preserve identical spatial geometry, `>= 12px` readable controls, `tabular-nums` telemetry alignment, and accessible contrast.

**Key Characteristics:**
- Machined 4-tier chassis depth (`void` -> `panel` -> `rail` -> `well`) using subtle top specular bevels and inset troughs instead of drop-shadow SaaS cards.
- Tactile physical controls (`eda-btn`, `eda-btn-cta`, `eda-keycap`, and sliding `SegmentedControl`) with instant `ease-out` press feedback and zero `scale(0)` or `transition: all` artifacts.
- Unifying `IBM Plex Sans` + `IBM Plex Mono` pairing with universal `tabular-nums` alignment across addresses, hex words, cycle counters, and register banks.
- Four calibrated instrument themes including cool-neutral `Laboratorio Claro` (zero cream cast), festive `Navidad` (8-bit chiptune audio OFF by default), and phosphor `Retro CRT`.

## Colors

The palette uses an achromatic anodized graphite neutral spine anchored by signal amber for primary actions, plus a dedicated semantic channel per pipeline stage and hardware hazard.

### Primary
- **Signal Amber** (`signal-amber`, `signal-amber-cta`, `signal-amber-light`): Primary hardware calibration accent used exclusively on primary execute/compile CTAs (`Compilar`, `Ejecutar hasta Halt`, `Comparar Ambos Modos`, `Cargar ejemplo en C`), active control borders, focus rings, the selected waveform cycle cursor, and assembly jump labels in `ProgramList`. In `Laboratorio Claro`, text accents darken to burnt rust (`signal-amber-light`) to exceed WCAG AA 4.5:1 against slate rails.

### Semantic Pipeline & Signal Tokens
- **Fetch Blue** (`stage-if`): Identifies IF stage instructions, PC buses, and `funct3` bit fields.
- **Decode Violet** (`stage-id`): Identifies ID stage instructions, control unit signals, and `funct7` fields. Paired with dot indicators + primary foreground text on pills to prevent neon-on-dark clutter.
- **Execute Amber** (`stage-ex`): Identifies EX stage operations, ALU results, Load-Use Stalls (`signal-stall`), and `rd`/`imm` fields. Darkened to `#92400E` in light mode for `>= 5.3:1` contrast.
- **Memory Emerald** (`stage-mem`): Identifies MEM stage operations, RAM write latches, `OK` status indicators, and `rs1` fields (`christmas-accent` adapts to evergreen emerald).
- **Write-Back Cyan** (`stage-wb`): Identifies WB stage operations, forwarding paths, `WB` register latch highlights, and `rs2` fields.
- **Branch Flush Rose** (`signal-flush`): Identifies 2-cycle branch flushes, compiler error alerts, and `opcode` bit fields.

### Neutral
- **Dark Anodized Graphite Spine** (`chassis-void`, `chassis-panel`, `chassis-rail`, `chassis-well`, `chassis-hover`, `ink-primary`, `ink-secondary`, `ink-muted`): Four distinct luminance layers separate the chassis frame, panel faces, header rails, and deep signal wells, paired with crisp silver-slate inks (`>= 4.5:1`).
- **Cool Laboratory Aluminum Spine** (`lab-app`, `lab-panel`, `lab-rail`, `lab-ink`): Cool slate-neutral daylight surfaces (`#E4E7EC` / `#F8FAFC` / `#EDF0F5`) with deep ink (`#0F172A`)—explicitly engineered without warm cream or beige tints.
- **Theme Variants** (`christmas-app`, `christmas-accent`, `crt-app`, `crt-accent`): Deep pine slate with mint-emerald accents for `Navidad`, and dark P31 phosphor green with subtle scanlines/vignette for `Retro CRT`.

### Named Rules
**The Rationed Signal Rule.** Saturated colors exist only to name an active hardware action, pipeline stage, or hazard state; structural chrome stays strictly neutral so active forwarding and flush paths pop instantaneously.
**The Dot-Plus-Ink Rule.** Compact pipeline badges, hazard counters, and segment cells pair a tinted translucent fill and semantic border with a `6px` colored status dot and `var(--text-primary)` ink rather than raw neon text on dark panels, guaranteeing readability across all four themes.

## Typography

**Display Font:** IBM Plex Sans (with `system-ui, -apple-system, sans-serif` fallback)
**Body Font:** IBM Plex Sans (with `system-ui, -apple-system, sans-serif` fallback)
**Label/Mono Font:** IBM Plex Mono (with `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` fallback)

**Character:** Engineered industrial clarity. `IBM Plex Sans` brings crisp open counters and geometric discipline to Spanish technical UI controls, while `IBM Plex Mono` with mandatory `tabular-nums` locks 32-bit hex words, PC offsets, cycle columns, and code lines into rigid vertical grids.

### Hierarchy
- **Headline** (`600`, `0.875rem` / `14px`, `1.25` line-height, `-0.015em` tracking): Modal headings (`GuideModal`) and primary section titles.
- **Title** (`600`, `0.8125rem` / `13px`, `1.25` line-height, `-0.015em` tracking): Fixed brand wordmark (`UTM · RV32I Studio`) in the top chassis rail.
- **Body** (`400`–`600`, `0.75rem` / `12px`, `1.5` line-height): Minimum readable floor for every HTML control, button, select, status readout, and narrative line.
- **Label** (`700`, `0.75rem` / `12px`, `1.2` line-height, `0.05em` tracking, uppercase): Panel rail headings (`ENTRADA`, `SALIDA`, `PROGRAMA`, `INSPECTOR DE BITS`, `ANALIZADOR DE RIESGOS`) and schematic SVG labels (`12px` minimum).
- **Code** (`400`, `0.78125rem` / `12.5px`, `1.58` line-height, `tabular-nums`): CodeMirror 6 editor buffers (`12px` gutter numbers) and generated VHDL/ASM/HEX output.

### Named Rules
**The 12px Instrument Floor Rule.** No HTML UI label, badge, button, table cell, or SVG schematic `<text>` node may drop below `12px`; micro-labels like `8.5px` or `10px` are permanently banned.
**The Banned Fonts Rule.** `Space Grotesk`, `Inter`, and `JetBrains Mono` are prohibited everywhere in HTML, CSS, CodeMirror, and SVG styles.
**The Tabular Lock Rule.** Every numeric register, memory address, cycle index, instruction count, CPI metric, and bitfield string uses `font-variant-numeric: tabular-nums` so stepping the clock never shifts column alignment horizontally.

## Layout

UTM · RV32I Studio renders as a locked, zero-page-scroll full-viewport workbench (`100vw × 100vh`, `overflow: hidden`) anchored by a single-row `48px` top control rail (`Header`). Inner panes manage their own bounded scrollbars (`min-h-0 min-w-0 overflow-auto`).

- **Translator View:** Two equal editor panels separated by a dedicated `44px` central swap bridge (`md:grid-cols-[minmax(0,1fr)_44px_minmax(0,1fr)]`) so the bidirectional `⇄` bezel never overlaps CodeMirror line gutters. Below the status/error bar, a `@container` grid (`@[840px]:grid-cols-2`, height `208px` at `@[840px]` and `228px` at `@[1440px]`) pairs `BitFieldInspector` and `HazardPanel`, automatically stacking vertically inside Split View so bit segments never clip.
- **Simulator View:** Simultaneous 3-column workbench (`236px` `ProgramList` | `minmax(0, 1fr)` Transport + Narrator + `DatapathSvg` | `282px` `StateInspector`; `206px` / `244px` in `compact` split mode) above a `clamp(204px, 27vh, 244px)` tabbed temporal drawer (`Gantt`, `Waveforms`, `Comparador`). All three columns fit cleanly at both `1920x1080` and `1366x768` with zero horizontal overflow.
- **Split View:** `xl:grid-cols-[minmax(380px,40%)_minmax(0,60%)]` divides live editing/compiling on the left from cycle-synchronized datapath simulation on the right.
- **Spacing Rhythm:** Outer shells use `10px` (`p-2.5` / `gap-2.5`), headers and rails use `6px`–`12px` (`px-3 py-1.5`), and dense register/program rows use `8px` gaps (`gap-2`) with `6px` vertical rhythm (`space-y-1.5`) so `4px` spacing never dominates the layout.

### Named Rules
**The Dedicated Bridge Rule.** Interactive floating controls between adjacent editors must occupy an explicit grid track (`44px`), never absolute-position over another pane's gutters or text.
**The Pinned Header / Independent Scroller Rule.** Panes with sticky titles and action CTAs (such as `ModeComparator`) split into a non-scrolling header strip above an independent `min-h-0 flex-1 overflow-auto` body so scrolling data never clips the heading or primary button.

## Elevation & Depth

Depth is communicated purely through machined hardware lamination—surface step luminance, `1px` specular highlights, and recessed inset wells—rather than blurry SaaS drop shadows.

- **Machined Panel (`.eda-panel`):** `box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05), 0 1px 2px rgba(0, 0, 0, 0.35)` (dark) or `inset 0 1px 0 rgba(255, 255, 255, 0.8), 0 1px 2px rgba(15, 23, 42, 0.08)` (light) creates a crisp beveled aluminum faceplate.
- **Rail Bevel (`.eda-rail`):** `inset 0 1px 0 var(--bevel-top)` grounds toolbars as distinct top plates separated by `1px` borders.
- **Recessed Signal Well (`.eda-well`):** `inset 0 1px 3px rgba(0, 0, 0, 0.55)` sinks code buffers, `SegmentedControl` tracks, and telemetry readouts below the panel face.
- **Tactile Keycap (`.eda-keycap` / `.eda-btn`):** Dual-edge highlight + bottom lip shadow compresses to `inset 0 1px 2px` with `transform: scale(0.97)` on `:active`.

### Named Rules
**The Flat-Track / No-Nested-Cards Rule.** Flush containers directly inside an `.eda-panel` (such as `BitFieldInspector`'s bit grid, `ModeComparator`'s table, and `StateInspector`'s signal lists) must never carry `rounded border` card wrappers or inset card shadows; separate cells strictly with `1px` hairline dividers (`divide-x` / `divide-y` / `border-y`).
**The Explicit Composited Motion Rule.** `transition: all`, `ease-in`, and `scale(0)` entrances are banned. Animate only explicit properties (`transform`, `opacity`, `background-color`, `border-color`, `box-shadow`) with `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` under `220ms`, gate hover shifts behind `@media (hover: hover) and (pointer: fine)`, and honor `prefers-reduced-motion: reduce`.

## Shapes

- **Instrument Chassis (`6px`):** Applied to `.eda-panel`, `.eda-well`, `.eda-btn`, `.eda-btn-cta`, `.eda-keycap`, `.eda-select`, and `.eda-card-link` for crisp, cohesive hardware geometry.
- **Inner Micro-Geometry (`4px`):** Applied to the sliding `SegmentedControl` thumb, pipeline `StagePill` badges, Gantt cells, and SVG hardware blocks (`DatapathSvg`).
- **Full Pill (`9999px`):** Reserved strictly for the Auto-NOP tactile rocker track/thumb, LED status dots (`6px`–`8px`), and the central `⇄` swap bezel.
- **Full-Perimeter Borders:** Every highlighted container, alert, and active program row uses a uniform `1px` 4-sided border (`borderColor`) or a full-height CodeMirror `box-shadow: inset 3px 0 0 ...` line marker—one-sided `border-left` / `borderLeftWidth` bars on rounded boxes are banned.

## Components

### Buttons
- **Primary CTA (`.eda-btn-cta`):** `6px` radius, `28px` height, `0 10px` horizontal padding, filled with `--cta-bg` (`#F97316` dark / `#C2410C` light) and high-contrast `--cta-text`, shifting to `--cta-bg-hover` on fine-pointer hover and `scale(0.97)` over `120ms var(--ease-out)` on press. Fixed `min-w` slots prevent label swaps (`Copiar`/`Copiado`, `Play`/`Pausa`) from shifting sibling buttons.
- **Tactile Keycap (`.eda-keycap` & `.eda-btn`):** `6px` radius, `28px` height (`20px` mini audio keys), elevated surface (`--bg-elevated`), strong `1px` bezel border, top+bottom physical keycap shadow, and `translateY(1px) scale(0.97)` press travel on `.eda-keycap`.

### Chips & Stage Pills
- **Style:** `4px` radius, `1px` semantic border (`--stage-*-border` or `--signal-*-border`), `12%–16%` tinted background (`--stage-*-bg`), `6px` colored status dot (`aria-hidden="true"`), and `var(--text-primary)` bold monospace label (`12px`, `2px 6px` padding).
- **State:** `StagePill` enters from `opacity: 0; scale(0.94)` to `1` over `150ms var(--ease-out)` without changing row height.

### Cards / Containers
- **Corner Style:** `6px` outer `.eda-panel` (`8px` on centered `GuideModal`).
- **Background & Border:** `--bg-surface` face, `--bg-elevated` `.eda-rail` header (`36px` height) with `1px solid var(--border-subtle)` divider, and `--bg-editor` flush body wells (`0px` radius, `border-0`).

### Inputs / Fields
- **Selects (`.eda-select`):** `28px` height, `6px` radius, `--bg-elevated` background, `1px solid var(--border-subtle)`, top specular inset bevel, `2px solid var(--accent)` focus-visible outline (`1px` offset), and themed `<option>` surfaces.
- **Code Editors (`CodeEditor`):** Recessed CodeMirror 6 surface (`12.5px` `IBM Plex Mono`, `1.58` line-height, `44px` gutter at `12px`), themed `--accent` caret and `--accent-soft` selection, plus `inset 3px 0 0` line indicators for active PCs, syntax errors, and hazard producers/consumers.

### Navigation
- **Top Chassis Header (`Header`):** Single `48px` `.eda-rail` bar housing the chip emblem + `UTM · RV32I Studio` wordmark, ISA selector, `SegmentedControl` view switcher (`shortLabel` below `2xl`), Examples selector, Theme selector, conditional Christmas 8-bit synthesizer deck (muted/paused by default), and `Guía / Emuladores` button.
- **Sliding Segmented Switch (`SegmentedControl`):** Recessed `.eda-well` track (`2px` padding) with an elevated `.eda-seg-thumb` measured via `useLayoutEffect`, `ResizeObserver`, and `document.fonts.ready` (`transform` + `width` over `180ms var(--ease-out)` enabled only after first-frame mount).

### Signature Components
- **Datapath Schematic (`DatapathSvg`):** Interactive pan/zoom SVG (`viewBox="0 0 1560 760"`) on a minor/major CAD grid (`20px`/`100px`) with `12px` crisp block typography, animated dashed signal flow (`wire-animated`, disabled under `prefers-reduced-motion`), stage barrier registers, and `140ms var(--ease-out)` scale(`0.96 -> 1`) hover inspection tooltips.
- **32-Bit Field Strip (`BitFieldInspector`):** Flat hairline-divided grid (`divide-x`) sizing each RISC-V bit segment proportionally (`minmax(64px+, widthBits fr)`) with colored dots and an `.eda-rail` hex/field summary bar.
- **Register / RAM Write Latch (`StateInspector`):** Fixed-width reserved `WB`/`MEM` badge slots (`w-11`/`w-12`) paired with a composited `220ms` `.eda-wb-flash` opacity overlay on the exact cycle a register or word updates.
- **Auto-NOP Rocker (`HazardPanel`):** Tactile `.eda-keycap` button combining a status LED, recessed sliding thumb (`translateX(0 <-> 12px)`), and fixed-width `ON`/`OFF` readout (`26px`).

## Do's and Don'ts

### Do:
- **Do** use `IBM Plex Sans` for UI copy/controls and `IBM Plex Mono` with `font-variant-numeric: tabular-nums` for code, addresses, hex words, cycle counters, and bitfields.
- **Do** enforce a strict `>= 12px` font-size floor on every visible HTML control, label, badge, table cell, and SVG schematic `<text>` node.
- **Do** animate only explicit composited properties (`transform`, `opacity`, `background-color`, `border-color`, `box-shadow`) using `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` under `220ms`, gate hover effects behind `@media (hover: hover) and (pointer: fine)`, and provide `prefers-reduced-motion` fallbacks.
- **Do** keep `4px` spacing subordinate across dense tables/lists by varying hierarchy gaps (`6px`–`12px` across rows, headers, and panels) and using flush `divide-x`/`divide-y` hairlines inside `.eda-panel` containers.
- **Do** preserve all 4 calibrated themes (`UTM Ingeniería`, `Laboratorio Claro`, `Navidad` with 8-bit chiptune audio OFF by default, and `Retro CRT`), maintaining `>= 4.5:1` contrast and neutral Spanish copy without voseo (`Selecciona`, `cambia`, `Usa`).
- **Do** keep `src/core/`, `vite.config.ts` (`base: './'`), and 1:1 fidelity with the 27-instruction UTM VHDL processor untouched by UI edits.

### Don't:
- **Don't** use `Space Grotesk`, `Inter`, or `JetBrains Mono` anywhere in HTML, CSS, CodeMirror, or SVG styles.
- **Don't** use `transition: all`, `ease-in`, or `transform: scale(0)` entrance animations on any control, popover, tooltip, or modal.
- **Don't** draw one-sided `border-left` / `borderLeftWidth` accent bars on rounded cards or rows, which causes horizontal text jitter and `side-tab` anti-patterns; use uniform 4-sided borders or `inset 3px 0 0` shadows.
- **Don't** nest `rounded border` boxes or shadowed `.eda-well` cards inside `.eda-panel` containers when a flush divider grid or `border-y` list fulfills the hierarchy cleanly.
- **Don't** shift `Laboratorio Claro` toward warm cream/beige backgrounds (`#E6E4DF`); keep daylight chassis surfaces cool-neutral slate (`#E4E7EC` / `#F8FAFC` / `#EDF0F5`) with darkened `#92400E` amber text.
- **Don't** overlap adjacent editor gutters with floating action buttons or break `1366x768` / `1920x1080` single-screen workstation bounds (`scrollWidth <= innerWidth`).
