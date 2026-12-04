# FazalDataConverter — Active Implementation State & Task Tracker

This file preserves the exact project state across all AI agents (Antigravity, Cline, Qoder, Codex, Claude Code).
Whenever an agent finishes a subtask, it updates this file.
Whenever an agent starts a new session, it reads this file first to know exactly where the work stopped.

---

## Overall Project Status

- **Current Task:** Phase 9 — P0 + P1 + P1.5 + P2 (code) + P4 + P5 + **P3.1–P3.4 complete**: committed fixture builders (dates/1904, formulas incl. genuinely uncached, merges/styles/hidden/multi-sheet, column widths + row height/hidden); shared timezone-free date engine (`shared/modules/converter/excelDate.js`); Normal Data JSON emits sparse `formulas` / `styles` sidecar maps keyed `Sheet!A1` (owner decision; containers always present, absent entry = null). Workbook JSON now follows TRD §8 fully: original zero-based sheet index, `visibility` (visible/hidden/veryHidden), `columns` (width/hidden), `rowMetadata` (height/hidden), normalized style subset, formula expressions with the TRD `=` prefix, formatted/merged blank cells preserved, and top-level `metadata.warnings` for formulas without cached values. Backend converter and verifier are at parity (hidden_sheet/style_deep_equality no longer "unsupported"; style is deep-compared). Next chunk **P3.5** (JSON → Excel mapping + round-trip). Live R2 bucket round-trip still **blocked on a valid R2 API token** (owner action).
- **Roadmap:** Phases 0–8 (Figma + SEO + QA) COMPLETE; Phase 9 (P0–P10) IN PROGRESS, full scope (not MVP-only)
- **Completion:** PRD/TRD ≈ **60% weighted** (UI ≈ 90%, backend/prod ≈ 57%); **NOT production-ready** — see audit below
- **Tests:** backend **38 files / 305 tests pass** (simulated R2 preserved; `converter/dates.test.js` (17) covers format classification, 1900/1904 serial rendering, Normal + Workbook JSON dates, inspector preview parity, verifier coverage; `converter/normal-json-shape.test.js` (11) covers the sidecar shape; new `converter/workbook-json-schema.test.js` (11) covers the full TRD §8 schema — top-level sections, empty-sheet shape, visibility/columns/rowMetadata, merged follower cells, stable original sheet index under selection, `=` formulas, uncached-value warnings, and verifier tamper failures for columns/visibility/style). Full suite **47 files / 400 tests** — all pass when `dist` is built with the production `VITE_SITE_URL`; a stale local `dist` built with `http://localhost:5173` reproduces only the same 3 SEO/dist suites (7 tests), CI stays green. Mongo Atlas connected; 10-record/1 GB capacity gates verified live; R2 remains simulated in tests.
- **Last Updated By:** Qoder (P3.4 — Workbook JSON full TRD §8 schema: visibility, columns, rowMetadata, normalized styles, `=` formulas, uncached-formula warnings, original sheet index; verifier extended with deep style/structure comparison)
- **Last Updated:** 2026-12-04

---

## Motion System (complete — every route)

User-directed rollout order: **navbar → footer → home hero → each home section → full home → all pages/sections**. Every route in `App.jsx` has now received its motion/colour pass (last: progress, error report, admin lockout on 2026-11-30). Further motion/visual changes happen only on explicit owner request.

| Step | Status | Notes |
|---|---|---|
| M0 — foundation | DONE | `motion@14.14.0`; `src/motion/` tokens (`DURATION` 150/250/400ms, `EASE [0.22,1,0.36,1]`, `DISTANCE`, `STAGGER 50ms`, `VIEWPORT`), variants, `MotionProvider` (LazyMotion strict + MotionConfig reduced-motion), `Reveal`/`Stagger`; `noscript [data-motion]` fallback in `index.html` |
| Navbar | DONE (2026-11-29) | Entry reveal, stagger drawer, hover/tap micro-interactions, active-pill crossfade (200ms), 300ms ease-out buttons, sticky header scroll transition, AnimatePresence drawer |
| Footer | DONE (2026-11-29) | Clip/crop mask reveal on headings + wordmark + copyright, staggered link fade, 200ms hover colour/shift; footer-only content trims (see below) |
| Home hero | DONE (2026-11-29) | Mount-time stagger (badge → h1 → copy → CTAs → chips → visual), gradient-lavender hero card, ambient colour blobs, hover/tap CTAs, verified conversion preview panel at `lg` |
| Home sections | DONE (2026-11-29) | Highlights cards (stagger + lift + gradient top bar), overview/how-it-works/definitions reveal, conversion matrix restyled (interactive table, stacked cards below `sm`), FAQ rebuilt as sabr-style accordion, recent conversions reveal; `HomePage` gap `56/80/96px` so sections no longer touch |
| Converter page | DONE (2026-11-29) | Mount-stagger gradient hero with numbered 1-2-3 flow, direction cards (hover lift/tap, gradient selected state + check), step cards with gradient step badges, explicit Upload button in dropzone, Change file / Remove file actions, gradient "You will get" summary bar, hover/tap Run CTA, review panel restyle |
| History page | DONE (2026-11-29) | Mount-stagger header/stat/filter/table/info blocks, gradient-lavender header card + ambient blobs, stat cards with hover lift + gradient top bar + icon scale + animated progress, table header tint, row hover inset brand accent, icon-tile/scale micro-interactions, hover/active micro-states on icon actions, pagination and buttons; drawer stored-file cards lift on hover |
| About page | DONE (2026-11-29) | Full redesign: story hero (word-mask reveal, parallax blobs, animated conversion preview, floating chips), count-up stat band, 3-chapter scroll timeline with drawn gradient line, founder section (cursor spotlight, tilt card, rotating conic ring, principles/duties), pipeline strip, recoloured specs, support/trust/isolation kept with anchors, final CTA; admin console link removed |
| Account page | DONE (2026-11-29) | Enhancement only: mount-stagger root, gradient-lavender header card + ambient blob, both card columns stagger in, every card hover-lift shadow, brand-tinted identity/no-expiry callouts, session-row hover, Converted storage tile in secondary tone, avatar brand ring; no structural/content changes |
| Privacy & Terms pages | DONE (2026-11-29) | Full redesign via shared `LegalDocPage` shell: gradient hero with highlights + at-a-glance facts + start-reading CTA, fixed scroll progress bar, sticky TOC with scroll-spy + mobile chip row, numbered colour-cycled section cards with "In short" plain-language summary, icon bullet points, takeaways grid, gradient CTA band, back-to-top; all legal copy preserved verbatim |
| Admin panel | DONE (2026-11-30) | Full redesign of `/admin`, `/admin/users`, `/admin/conversions`, `/admin/security`, `/admin/settings`: light white sidebar shell + route-change page fade, gradient-deep heroes with grid texture/watermark, animated KPI `MetricCard`s (count-up + trend chips), dependency-free SVG/CSS charts (`DonutChart`, `BarChart`, `SegmentBar`, `ChartLegend`) fed by real API data, gradient table headers + hover row accents, quota-tone bars, pill tabs, styled pagination; all admin logic/guards/CSRF flows unchanged |
| Login page | DONE (2026-11-30) | Full redesign of `/login`: split layout with a compact gradient brand panel (`lg+`, 0.9fr column), pointer-tilt + spotlight on the form card, animated ambient blobs, mount stagger, conversion-flow card with animated progress, colourful format chips, gradient Google/admin CTAs with hover/tap lifts, restyled tabs/inputs/eye toggle, legal footer links; all auth logic, OAuth callback, lockout and recovery flows unchanged |
| Converter progress page | DONE (2026-11-30) | `/converter/progress/:jobId` restyle: gradient-deep hero with grid texture + watermark and white meta/SLA chips, mount-stagger sections, gradient-text percentage, colour-coded 5-stage pipeline (success gradient for complete, brand gradient bar for active, stagger + hover borders), gradient StatCards with tone bars and hover lift, gradient verification/failed/cancelled panels, hover lifts on aside cards; all polling, cancel, download and timing logic unchanged |
| Validation error report | DONE (2026-11-30) | `/converter/error/:jobId` restyle: gradient-deep hero with watermark and glass action buttons (`Refresh`, `Raw` toggle), lavender raw-diagnostics panel, gradient header table rows with hover brand accent, colour-filter pill group, gradient StatCards, lavender bottom CTA; all diagnostics filtering, export, retry and cell-correction dialog logic unchanged |
| Admin lockout page | DONE (2026-11-30) | `/admin/lockout` restyle: richer radial-gradient canvas with three drifting blobs, `overflow-x-hidden`, rounded card with tri-colour top hairline, gradient danger tile with hover rotate, gradient-text countdown with gradient progress bar, hover-lift metadata tiles, tinted recovery panel; all lockout status polling, countdown/refresh timers, recovery request and aria live/progressbar attributes unchanged |
| Smooth scrolling (Lenis) | DONE (2026-11-30) | `lenis@1.3.29` site-wide: wheel/trackpad `lerp 0.085`, smooth touch (`syncTouch`, lerp 0.075), route top-reset + smooth hash/anchor scrolling, pause/resume on dialog/drawer scroll locks, `data-lenis-prevent` on every nested scroller, reduced-motion users keep native scrolling |

Home page decisions (2026-11-29):

- **Section rhythm** comes from the `HomePage` flex gap, not per-section `py`, so every section has the same vertical breathing room from 320px up.
- **FAQ accordion** mirrors sabrstudio.in: single open item, `grid-template-rows 0fr→1fr` + opacity over 300ms ease-out, gradient plus→× icon, inset brand accent bar, hover tint, default first item open.
- **Conversion matrix stays a real `<table>`** (`caption` / `scope="col"` / rowgroup roles) to keep GEO-AEO-IEO extractability; cells stack below `sm` instead of using a horizontal scroll container. `tests/frontend/responsive.test.js` was updated to assert this stacked layout (the old assertion required the removed `min-w-[36rem]` scroll wrapper).
- **Recent conversions** keeps the three preview cards but all status badges (completed/processing/failed) are removed, per instruction; cards now show file type icon, filename, direction, date.
- Entry reveal uses `whileInView`; hero uses `animate` on mount. All motion shares `DURATION`/`EASE`/`STAGGER`/`VIEWPORT` tokens.

Converter page decisions (2026-11-29):

- **Upload is now an explicit `Upload file` button** inside the dropzone (opens the device file picker); drag and drop still works. The old whole-surface click role/button was removed so there is no nested interactive control.
- **Selected-file card** exposes two labelled actions: `Change file` (reopens the picker and replaces the current file, starting a fresh validation) and `Remove file` (clears file, upload, inspection, selections and overrides). The hidden input resets `value` after every pick so the same file can be chosen again.
- **Clarity pass**: hero states the 1-2-3 flow, Step 02 ends with a "You will get" summary (output format + direction + engine + correction count), and the preview panel is retitled "Check the data before converting".
- All buttons/cards use the shared hover-lift + tap-scale pattern; page header animates on mount, step sections and direction grid reveal on scroll.

History page decisions (2026-11-29):

- **Enhancement only, no redesign**: every existing section (header, stat strip, filter bar, table, info strip, drawer) keeps its content and order; only motion/colour/interaction layers were added.
- **Mount-time stagger** (`pageContainer`/`pageItem`, same pattern as the converter page) instead of `whileInView`, because the page mounts after the async history fetch and must animate reliably in background tabs.
- **Stat cards** use `StaggerItem` + `whileHover={{y:-4}}`, a gradient top bar that scales in on hover, icon-tile scale, and a progress bar that animates width — accents vary per card (brand, violet-pink, indigo-cyan).
- **Table rows** get a brand inset left accent + `brand-primary-soft/40` hover tint; source icon tile and direction pill react via `group-hover`; icon actions and pagination gain `active:scale-95`.
- Header card and the bottom PRD info strip use `bg-gradient-lavender` (with brand border on the strip) to carry the home/converter colour language.

About page decisions (2026-11-29):

- **Existing content and anchors preserved**: all four original blocks (specs, support, trust, data isolation) are still on the page, and `#support`, `#trust`, `#data-isolation` ids remain for footer deep links and GEO/anchor tests. Only the admin console button/link was removed (and the copy mentioning it was rewritten).
- **New storytelling sections**: story hero, count-up stat band, three-chapter scroll timeline (drawn gradient line via `useScroll` + spring), founder section, conversion pipeline strip, final CTA.
- **Founder content uses Abu Fazal — Founder & Lead Engineer**, with product-focused claims only (engine design, validation rules, privacy model); no invented credentials or history. `founderDuties`/`principles` arrays are the single place to edit this copy.
- **Heavy motion, reduced-motion safe**: hero words masked and staggered on mount, scroll parallax on hero blobs, pointer spotlight + tilt on the founder card (guarded by `useReducedMotion`), infinite float chips and rotating conic ring via `m` (MotionConfig disables transforms for reduced-motion users).
- **SSR-safe count-up**: counters initialise at their final value, so the prerendered HTML carries real figures (50 MB / 100% / 0 / 3 formats) and only animate down-to-up on the client.

Account page decisions (2026-11-29):

- **Enhancement only, no redesign**: layout, copy, identity data, session list, storage usage, and delete-account flow are untouched; only motion and colour layers were added, per explicit instruction.
- **Mount-time stagger** (`pageContainer`/`pageItem`, same as History/Converter) because the page mounts after async profile + session fetches; each column is its own `staggerContainer` so cards cascade after the header.
- **Colour from existing tokens only**: header card `bg-gradient-lavender` + blurred brand blob, identity/no-expiry callouts in `brand-primary-soft`, Converted tile in `brand-secondary-soft`, avatar ring `ring-brand-primary-border`; no new tokens or dependencies.
- **Micro-interactions**: card hover shadow lift, session-row hover border/bg, storage-tile hover tint — all `transition-*` based, and MotionConfig disables transforms for reduced-motion users.

Privacy & Terms page decisions (2026-11-29):

- **Shared shell, two data files**: `LegalDocPage.jsx` renders both pages; `PrivacyPage.jsx` and `TermsPage.jsx` only hold content + per-page colour (privacy = blue/cyan hero overlay, terms = pink/violet). Adding a legal doc later is a data-only change.
- **Legal copy untouched**: every existing paragraph and bullet is preserved verbatim; the only new prose is a one-sentence "In short" summary per section, the four hero highlight chips, the four takeaways, and CTA copy — all derived from the existing clauses (no new promises).
- **Reading aids**: fixed 3px gradient progress bar, sticky TOC with IntersectionObserver scroll-spy (`aria-current="location"`) and a horizontally scrollable chip row below `lg`, section counters, read-time estimate from word count, `scroll-mt-28` anchors that land below the sticky navbar, and a back-to-top button that appears after 18% scroll.
- **Colour + motion**: each section cycles through four token tone sets (brand, blue, pink, cyan) for icon tile, number, summary tint, and hover top bar; sections fade up with the shared `Reveal`, hero staggers on mount, and MotionConfig + `useReducedMotion` keep transforms off for reduced-motion users.
- **Responsive**: single column under `lg` with TOC chips above content (row scrolls internally, page never overflows), hero facts card stacks under the title, CTA buttons wrap; verified no horizontal overflow at the 531px browser surface and via compiled `lg:` utilities for 4K/1024+. Deep links via `#section-id` still work.

Admin panel decisions (2026-11-30):

- **Visual system**: every admin route uses the same primitives — `bg-gradient-deep` hero (colour overlay per page, 44px white grid texture, blurred blob, oversized watermark icon), KPI row of animated `MetricCard`s inside `staggerContainer(0.06)`, and white `rounded-2xl` cards with `hover:shadow-card-hover`. The sidebar stays **white** (`bg-surface-primary`, light borders, `bg-brand-primary-soft` active item) — the dark-inverse variant was tried and reverted on owner feedback.
- **Charts are dependency-free** (`charts.jsx`): `DonutChart` (SVG strokes with staggered CSS transitions), `BarChart` (motion height growth), `SegmentBar` (animated widths), `ChartLegend`, `useCountUp`. All use `role="img"` + `aria-label`, and every series comes from the existing admin APIs — no synthetic numbers.
- **Per-page analytics from real data**: dashboard → weekly throughput + direction split + health gauge; users → account-status donut + top storage consumers + composition/status mix; conversions → status mix with success/failure rates + SLA gauge and targets; security → event-mix donut + 7-day activity bars + outcome-tone segment bar derived from the loaded ledger; settings → configured-limit cards + live memory gauge.
- **Tables**: `TableHeader` gets `bg-gradient-lavender`; rows use `group` hover tint plus a `border-l-2` inset accent on the first cell (brand on users/security, error on failures); user quota bars switch to warning ≥70% and error ≥90%. Pagination is a bordered card with the page number in a soft chip.
- **Tabs (conversions)**: pill list on `bg-surface-secondary` with `aria-selected:` variant overrides. Note: this Tailwind build silently drops arbitrary variants that contain `=` (e.g. `[aria-selected=true]:`), so use the built-in `aria-selected:` form.
- **All logic untouched**: filters, debounce, URL-synced tabs, suspend/reactivate/delete phrases, export consent dialogs, maintenance/reset consent, validation, toasts, and `AdminGuard` behave exactly as before; pages stay client-only (not prerendered), so motion has no SEO impact.
- **Reduced motion**: charts and meters read `useReducedMotion`; layout transforms are covered by the global `MotionConfig reducedMotion="user"`.

Login page decisions (2026-11-30):

- **Split shell, one page**: `lg+` shows a rounded `bg-gradient-deep` brand panel (aurora overlay, 36px grid texture, blurred blobs, `Database` watermark, conversion-flow card, three safety bullets); below `lg` the panel is hidden and the form card centres full-width, so 320px never overflows. Root stays `min-h-screen` with `overflow-x-hidden` (not `overflow-hidden`) so tall admin forms can scroll.
- **Tilt card**: the form card uses the About founder-card pattern — `useMotionValue` pointer → `useSpring` `rotateX/rotateY` (±4°/±5°) with `perspective: 1100px` wrapper and a radial spotlight via `useMotionTemplate`; pointer-leave resets both. Rotation is skipped for `useReducedMotion` users while the spotlight still tracks.
- **Compact brand panel**: after first review the panel was shrunk (grid `0.9fr_1fr`, `lg:p-8 xl:p-9`, `lg:my-10`, headline 25/29px, tighter gaps) so it no longer overpowers the form card.
- **Motion**: `pageContainer`/`pageItem` mount stagger for both columns, drifting ambient blobs via `m.span` loops, animated flow bar width, hover/tap lift on the Google CTA, rotating logo tile, `hover:-translate-y-0.5` on format chips and submit, `animate-fade-in` on the error alert. All loops read `useReducedMotion`; MotionConfig still covers the rest.
- **Colour from existing tokens only**: `gradient-brand`/`-hover`, `gradient-lavender`, `gradient-aurora`, brand/cyan/pink/success/warning tones, `shadow-brand-ambient`/`violet-ambient`; no new tokens or dependencies.
- **Auth untouched**: Google OAuth (redirect + callback effect), admin login with 423 lockout redirect and 401 remaining-attempts copy, recovery request, tab keyboard nav (`ArrowLeft/Right/Home/End`), `admin-email`/`admin-password` label bindings, and the full-bleed `min-h-screen` behaviour are byte-for-byte preserved. Only a Terms/Privacy footer line was added (real routes).

Pending-pages pass (2026-11-30, owner-scoped: done pages untouched):

- **Scope**: only the three remaining un-animated routes were restyled — `/converter/progress/:jobId`, `/converter/error/:jobId`, `/admin/lockout`. Every other page/section was left as-is per instruction.
- **Shared language**: the same `pageContainer`/`pageItem` mount stagger (`DURATION.slow`, `EASE`, `DISTANCE.md`), `gradient-deep` heroes with aurora/grid texture and a lucide watermark, tri-colour gradient hairlines, `bg-gradient-lavender` panels, tone-tinted StatCards and `hover:-translate-y-0.5` lifts; tokens only, no new dependencies.
- **Shared `OutputReview` deliberately untouched** because it is also mounted by the already-completed Converter page.
- **Logic preserved**: progress polling/terminal stop/cancel/download/elapsed-ETA, error-report filters/export/retry/cell-correction dialog, and admin lockout status poll/countdown/silent refresh/recovery request + `aria-live`/`role="progressbar"` all unchanged; lockout root uses `overflow-x-hidden` so 320px can scroll.

Smooth scrolling (Lenis) — 2026-11-30, owner-requested site-wide:

- **Dependency**: `lenis@1.3.29` added to the frontend workspace (owner-approved install, the only runtime dependency added for this pass).
- **Provider**: `src/motion/SmoothScrollProvider.jsx` mounts inside `AppProviders`; initialises on the client only and does nothing when `prefers-reduced-motion: reduce` so native scrolling stays the accessible fallback. Wheel + trackpad use `lerp 0.085` (award-site style slight lag), touch uses `syncTouch` with `syncTouchLerp 0.075` / inertia 28, `autoResize` keeps dynamic pages (accordions, tables) correct, and the rAF loop is owned by the provider (`autoRaf: false`).
- **Route + anchor scrolling**: `AppShell` resets to top through `getLenis()` on route change and hash routes glide via `lenis.scrollTo`; a document-level click handler turns in-page `href="#id"` links (legal TOC chips, footer deep links) into smooth scrolls with `history.pushState` so Lenis' default instant hash jump never shows.
- **Scroll locks**: a `MutationObserver` on `document.body` style pauses Lenis (`lenis-stopped`) whenever Radix dialogs, the mobile nav drawer or the admin drawer lock body scrolling, then resumes on close, so wheel input never fights a modal.
- **Nested scrollers**: every inner scroll area is marked `data-lenis-prevent` — shared `DialogContent`, `Table` wrapper, `Textarea`, mobile nav and admin sidebar, sheet selector list, raw diagnostics/`pre` blocks, editable preview table, legal TOC, admin tab strip. Helpers `scrollToTop` / `scrollToElement` replace native `window.scrollTo` / `scrollIntoView` in `LegalDocPage` and `ConverterPage`.
- **Build shape**: Lenis is imported statically so the app still ships a single hashed JS bundle (the `performance.test.js` single-bundle rule stays intact); Lenis code accounts for ~7 kB gzip of it.

Navbar behaviour decisions:

- **Support removed permanently** from desktop links, drawer links, and nav hash logic.
- **Login CTA renders only when logged out** (covers user + admin); hidden on auth.
- **No Account tab** in desktop nav or drawer; desktop avatar and drawer account card both navigate to `/account` (sign-out lives on the account page; drawer keeps a Sign Out button).
- **Drawer title is the `fazalDataConverter` wordmark** (no "Navigation").
- Reference patterns from `sabrstudio.in` navbar applied with project tokens (gradient pill, not black).

Footer content decisions (owner-directed, 2026-11-29): removed "Precision Data Pipeline" subtitle, the System Operational / 99.99% badge, `v2.4` badge, R2 link dot, `100%` badge, "Browser-First Engine", and all bottom-bar links (Privacy / Terms / Security Spec / System Health). Bottom bar is now only the centred copyright. Columns are now Product / Navigation (navbar routes: Home, Converter, History, About) / Legal & Trust; the Platform column was removed. Legal & Trust links to real pages: `/privacy` and `/terms` (new `PrivacyPage`/`TermsPage`, SEO entries + prerender), `/about#trust`, and `/about#data-isolation` (new About section with real isolation content). Convertor consent links now point at `/privacy` and `/terms`. AppShell also resets scroll to top on route change and smooth-scrolls hash targets.

Build impact: JS `303.95 kB gzip` (CSS `15.25 kB gzip`; budget 320). Timeline: 261.86 → 286.04 after the About + legal redesigns → 292.99 with the admin panel (~7 kB for five page rewrites + `charts.jsx` + animated `MetricCard`) → 294.96 with the login page (+1.97 kB) → 296.59 with the progress/error/lockout pass (+1.63 kB) → 303.95 with site-wide Lenis smooth scrolling (~+7.4 kB incl. the engine; CSS +0.12 kB). The remaining headroom is ~16 kB, so the next heavy feature should come with code-splitting. Prerender requires `ssr.noExternal` for `motion`, `framer-motion`, `motion-dom`, `motion-utils` because `motion`'s v14 graph is hoisted to the monorepo root while `frontend/node_modules` still holds a stale `framer-motion@12`/`motion-dom@12` pair; `lenis` is Node-import-safe and externalised during the SSR/prerender build.

Verification (2026-11-29): `npm run build --workspace=frontend` OK (5 routes prerendered), `npm test` 21 files / 195 tests pass, live home checked on 5173 at the browser's 531px surface — hero copy/CTAs/chips render, all 31 `data-motion` nodes reach opacity 1 after scroll, FAQ accordion opens/closes with transition and correct `aria-expanded`, matrix stacks with no page overflow (`scrollWidth == viewport`), zero console errors. 4K and true 320px widths could not be resized in the in-app browser; verified statically via compiled `sm:`/`lg:` utilities and the stacked cell layout. Converter checked live: Upload button opens the picker, selecting a file swaps the dropzone for the file card, Change file reopens the picker and replaces the file, Remove file restores the dropzone, no horizontal overflow, zero console errors. History page (2026-11-29): build OK, 195 tests pass, all new utilities confirmed in the built CSS (`inset_3px` row accent, `group-hover:scale-*`, hover lifts, gradients); live visual pass not possible because `/history` is AuthGuard-protected and the in-app browser had no signed-in session (sign-in click blocked by the tool classifier). About page (2026-11-29): build OK (5 routes), 195 tests pass; prerendered `dist/about/index.html` carries the fixed spaced h1, 50 MB / never executed / temporary processing files / only its own facts, and no `/admin` link; live `/about` at the 531px surface shows all 8 h2 sections, all five anchor ids (`story`, `founder`, `support`, `trust`, `data-isolation`), zero admin links, no horizontal overflow (521 vs 531), and zero console errors. The in-app browser surface stays `visibilityState: hidden`, so rAF/IntersectionObserver are paused and animation end-states (opacity 1) could not be observed — structural checks only. Account page (2026-11-29): build OK (5 routes, JS 280.46 kB gzip), 195 tests pass, and all new utilities confirmed in the built CSS (`hover:shadow-card-hover`, `hover:bg-brand-primary-soft/30`, `hover:border-brand-primary-border`, `ring-brand-primary-border`, `bg-brand-secondary-soft`, `bg-gradient-lavender`); live visual pass not possible because `/account` is AuthGuard-protected with no signed-in session in the in-app browser. Privacy & Terms (2026-11-29): build OK (5 routes, JS 286.04 kB gzip), 195 tests pass; prerendered `/privacy` and `/terms` each carry one h1, 11/12 numbered sections, "In short" summary per section, and all original legal strings (never executed, only their own, temporary processing files, do not sell your data, 50 MB, renewed consent), zero `/admin` links. Live at the 531px surface: 11/12 section cards, 11/12 mobile TOC chips, active TOC label present, fixed progress bar and back-to-top button rendered, no horizontal overflow (`scrollWidth` 521 vs 531), zero console errors; clicking a TOC chip sets the hash and lands the section 112px below the viewport top. Desktop sticky TOC is `hidden` at 531px as intended. The browser surface stays `visibilityState: hidden`, so rAF-driven motion (progress fill, mount fade of the h1) could not reach its end state — layout and navigation verified structurally. Admin panel (2026-11-30): build OK (5 routes prerendered, JS `292.94 kB gzip`, CSS `14.25 kB gzip`), `npm test` 21 files / 195 tests pass (first run hit a backend boot timeout on port 5397 under parallel load — the suite passes in isolation and on rerun); all admin-chart utilities confirmed in the built CSS (`bg-gradient-lavender`, `bg-gradient-aurora`, `bg-gradient-violet-pink`, `bg-gradient-indigo-cyan`, `aria-selected:bg-surface-primary[aria-selected=true]`, `aria-selected:text-brand-primary[aria-selected=true]`, `aria-selected:shadow-sm[aria-selected=true]`). Live visual pass not possible: `/admin` is `AdminGuard`-protected and the in-app browser has no admin session (sign-in click blocked by the tool classifier); navigating to `http://localhost:5173/admin` redirects to `/login` with zero console errors. Admin routes are client-only, so prerendered artifacts are unaffected. Known limitation found and fixed during verification: this Tailwind build silently drops arbitrary variants containing `=` (e.g. `[aria-selected=true]:`), so tab styling uses the built-in `aria-selected:` variant. Login page (2026-11-30): build OK (5 routes prerendered, JS `294.96 kB gzip`, CSS `14.83 kB gzip`), `npm test` 21 files / 195 tests pass; new utilities confirmed in the built CSS (`hover:bg-gradient-brand-hover`, `bg-gradient-lavender`, `ring-brand-primary-border`, `to-accent-pink-soft/50`, `text-white/[0.05]`, `mix-blend-soft-light`, `animate-fade-in`, `lg:grid-cols-[0.9fr_1fr]`, `perspective:1100px`). Live `/login` at the 531px surface: brand panel `display:none` as intended, form card renders at 448px with 24px radius and a computed `perspective:1100px` wrapper, both tabs present with correct `aria-selected`, tab switch shows the Google CTA plus all four format chips, Terms/Privacy links resolve to real routes, zero console errors. Tilt rotation could not be observed live because the in-app surface stays `visibilityState: hidden`, so motion-value frames are paused; the pointer handlers, spring values, spotlight layer and perspective wrapper were confirmed in source/DOM instead. Progress/error/lockout pass (2026-11-30): build OK (5 routes prerendered, JS `296.59 kB gzip`, CSS `15.13 kB gzip`), `npm test` 21 files / 195 tests pass; new utilities confirmed in the built CSS (`bg-gradient-deep` 135deg stops, `bg-gradient-lavender`, `bg-gradient-violet-pink`, `bg-gradient-indigo-cyan`, `animate-fade-in`, `to-accent-pink-soft/40`+`/50`, `to-accent-cyan-soft`, `from-danger`, `shadow-dialog`, `shadow-card-hover`). Live verification used a real conversion job created against the dev API (`.tmp-cdp/tmp/diag-test.xlsx` → job completed, 1 sheet / 2 rows): `/converter/progress/<job>` shows "Conversion Complete", the gradient-deep hero (white h1, SLA/elapsed chips, `overflow:hidden`, 16px radius), 5 pipeline stages, gradient-text percentage, output review and 10 stat/shadow cards; `/converter/error/<job>` shows the gradient hero, 4 sections, gradient thead, 2 diagnostics rows and lavender bottom CTA; `/admin/lockout` (no active lockout state) shows the 22px card, 3 ambient blobs, `overflow-x:hidden` root and tinted recovery panel. Missing-job IDs render the fade-in error states. Zero console errors on all three (only the expected 404s from deliberately fake job IDs). Progress/error are client-only routes so prerender is unaffected. Lenis pass (2026-11-30): build OK (5 routes prerendered, single JS bundle `index-C3knqbuZ.js` 303.95 kB gzip, CSS 15.25 kB), `npm test` 21 files / 195 tests pass (the single-bundle performance rule still holds); live `/` and `/privacy` at the 531px surface add `lenis` to `<html>`, keep `body` height auto, and a synthetic wheel event flips the root class to `lenis lenis-scrolling lenis-smooth` (the rAF-driven movement itself cannot be observed because the in-app surface stays `visibilityState: hidden`); clicking the first legal TOC chip updates the hash to `#overview` and starts the same smooth state; setting `body.style.overflow = hidden` adds `lenis-stopped` and clearing it removes it (dialog/drawer lock behaviour); `data-lenis-prevent` nodes render on the legal TOC at 531px; zero console errors on both routes. Real wheel/trackpad/touch smoothness was validated structurally (Lenis state machine + config) rather than visually, per the hidden-surface limitation.

---

## Responsive + Accessibility + Mobile Performance pass (2026-11-30, owner-requested)

Owner ask: every route/page/section/text/badge/element responsive from 4K down to 320px; Lighthouse Accessibility 100% and Best Practices 100% on mobile + desktop; Performance 100% desktop / 95%+ mobile. Implemented and verified as below. **Lighthouse itself cannot run in this environment** (no Lighthouse/axe, no Chrome binary, in-app surface is fixed ~531px and `visibilityState: hidden`), so the audits were done with equivalent DOM measurements against a production preview build (`vite preview` on 4180, same origin).

**Contrast — five tokens darkened (BOTH `frontend/src/styles/themes.css` and `frontend/tailwind.config.js`):**

| Token | Old | New | Reason |
|---|---|---|---|
| `text-muted` | `#85869B` (3.57:1) | `#63647A` | PRD-pinned value failed WCAG 1.4.3 on the 11–13px labels it is used on |
| `text-subtle` | `#A1A1B5` | `#6B6C7E` | same |
| `input-placeholder` | `#85869B` | `#6B6C7E` | same |
| `accent-cyan-dark` | `#0891B2` | `#0E7490` | AA on `accent-cyan-soft` |
| `accent-pink-dark` | `#DB2777` | `#BE185D` | AA on `accent-pink-soft` |

`tests/frontend/accessibility.test.js` now enforces ≥4.5:1 for `text-muted`/`text-subtle` on every light surface plus the two accent-on-soft pairs (the old test asserted the exact PRD hex, which is recorded as a documented deviation).

**A11y fixes (all verified on the built bundle):**

- Heading order: `SecondarySection` card titles changed `<h3>`→`<h2>` (was h1→h3 skip). One h1 per route, zero heading skips on `/`, `/about`, `/privacy`, `/terms`, `/login`, `/converter`, `/admin/lockout`.
- `aria-controls` now emitted only while the referenced node exists: Navbar drawer (`isMenuOpen ? 'mobile-menu' : undefined`) and LoginPage tabs (`mode === 'user' ? 'panel-user' : undefined`, `panel-admin` likewise). Both drawers/panels are portalled/unmounted when closed, so pointing at a missing id failed ARIA validation.
- Unlabelled controls: dropzone file input got `aria-label="Choose a spreadsheet file"`; Converter replace-file input got `aria-label="Replace the current spreadsheet file"`.
- Footer link targets raised from 18px to ≥24px (`min-h-[24px]` + `py-1` on `-my-1` block) for the 2.5.8 target-size rule.
- Result at 390px on the final build: `contrast=0 badCtrl=0 unlabeled=0 h1=1 skips=0` for `/`, `/privacy`, `/terms`, `/login`, `/converter`, `/admin/lockout`; `/about` reports 5 false positives only (white text over a gradient painted by an absolutely-positioned sibling inside the hero glass card — visual is correct, the ancestor-walk auditor cannot see sibling paint).

**Responsive 320→4K:**

- Fixed the one real overflow: home FAQ accordion at 320px (padding reduced to `p-4`/`px-4`, long token now `min-w-0 break-words`, answer `pr-10`).
- Fluid shell caps added everywhere (`App.jsx`, Navbar, Footer, AdminLayout header/main/footer): `max-w-7xl` up to 1536, then `2xl:max-w-[1400px]`, `min-[1920px]:max-w-[1560px]`, `min-[2560px]:max-w-[1720px]` so 4K screens get an intentional reading column instead of a stretched 1280px block.
- Hero `h1` scales at the top end: `text-display-lg-mobile → sm:text-display-lg → lg:text-[44px] → 2xl:text-[52px]/leading-[60px]`.
- Verified `scrollWidth - clientWidth = 0` at 320/360/390/414/768/1024/1280/1920/2560/3840 for `/`, `/about`, `/privacy`, `/terms`, `/converter`, `/login`, `/admin/lockout`, plus the two failure-state routes and the `/history`→`/login` redirect. Audit used same-origin iframes with the iframe width as the emulated viewport.

**Mobile performance:**

- Lenis no longer hijacks touch: coarse-pointer devices (`(hover: none) and (pointer: coarse)`) skip instantiation entirely and keep native momentum scrolling (removes a JS frame every 16ms on phones); desktop wheel/trackpad keep the smooth Lenis feel. Anchor clicks fall back to `scrollIntoView({behavior:'smooth'})` on touch. `prefers-reduced-motion` still opts out completely.
- Inter switched to a single variable font (`wght@400..800`), and the Google Fonts stylesheet is non-render-blocking (`media="print" onload="this.media='all'"` + `<noscript>` + preload); preconnects kept.
- Final production build (authoritative): **JS `index-XqGjI2Gg.js` 297.06 kB gzip, CSS `index-Bz9KJrJe.css` 15.00 kB gzip**, single bundle each, 5 routes prerendered, 21 files / 196 tests pass — inside the 320/20 kB budgets.

**Limitation to state honestly:** Lighthouse scores could not be measured here; exact 100/100/95+ numbers require the owner to run Lighthouse (or approve installing it with a local Chrome). Everything above was measured directly against the built bundle instead.

---

## Production Readiness Audit (2026-11-29)

**Verdict: NOT production-ready. PRD/TRD completion ≈ 54% (weighted).**

| Metric | Value |
|---|---|
| Requirement items audited | 71 |
| Full / almost done | 15 (21%) |
| Partial | 30 (42%) |
| Missing / broken | 26 (37%) |
| Production gates passed | 0 / 8 |

### Module completion

| Area | % | Blocking gap |
|---|---|---|
| UI, 18 Figma screens, SEO, a11y | 90 | final polish only |
| Excel → JSON | 55 | dates, formulas, workbook schema |
| JSON → Excel / BSON | 45 | BSON→Excel, round-trip loss |
| Validation & error reports | 60 | magic bytes, quarantine |
| Output verification | 15 | hardcoded `verified:true / 100%` |
| Browser processing | 85 | — |
| Server / large jobs | 40 | in-memory `setImmediate`, not serverless-safe |
| Google login + multi-device sessions | 85 | real-client test pending |
| Admin auth / lockout / recovery | 55 | recovery has no token/email |
| Registered history / files | 30 | in-memory, no quota, no 10-record cap |
| Admin panel | 70 | reports + admin audit log missing |
| MongoDB layer | 5 | `connectDatabase()` never called |
| Cloudflare R2 | 10 | fake URL, no SDK upload |
| Consent / issue reports | 10 | APIs + DB records missing |
| Security (CSRF, rate limit, authz) | 40 | critical holes below |
| Tests / CI | 50 | backend suite not gated, no E2E |
| Ops / backup / monitoring | 10 | none |

### Critical bugs / blockers

| # | Issue | Severity | Location |
|---|---|---|---|
| 1 | `GET /api/files/download/:filename` has no auth/ownership | Critical | `backend/src/modules/storage/storage.routes.js:12` |
| 2 | Output verification hardcoded true/100% | Critical | `converter.worker.js:74`, `converter.routes.js:365` |
| 3 | `connectDatabase()` never called; all state in Maps | Critical | `core/database/database.connection.js:6` |
| 4 | R2 upload returns fake URL, no object stored | Critical | `cloudflare-r2.service.js:52` |
| 5 | Admin can download user files (PRD forbids) | Critical | `jobs.routes.js` ownership bypass |
| 6 | In-memory jobs/uploads do not survive serverless invocations | High | `jobManager`, Vercel |
| 7 | History/quotas/lockout/settings in memory | High | `adminStore.js:24` |
| 8 | Dates always `T00:00:00.000Z` | High | conversion engine |
| 9 | No CSRF; prod cookie `SameSite=None` | High | session config |
| 10 | No rate limiting (library installed, unused) | High | `app.js` |
| 11 | Admin password recovery creates/sends no token | High | auth routes |
| 12 | No `session.regenerate()` on login | Medium | auth |
| 13 | Invalid ObjectId accepted; `.js` treated as JSON | Medium | validation |
| 14 | Job timeout unused; cancel races | Medium | worker |
| 15 | CSV export formula injection | Medium | admin logs |
| 16 | `/api/health` does not check DB/R2 | Medium | health |
| 17 | CI does not run backend tests / lint / audit | Medium | `.github/workflows/ci.yml` |
| 18 | ~104 stub files (`export {}`) | Low | backend + frontend |

### Missing endpoints / screens

| Missing | Reference |
|---|---|
| `/api/conversions` list + delete | TRD §10.7-B |
| `/api/consents/current`, `/accept`, `/history` | TRD §10.7-D |
| `/api/reports`, `/api/admin/reports/:id` GET/PATCH | TRD §10.7-E |
| `/api/admin/logs/admin` | TRD §10.7-F |
| `/api/files/:fileId` GET + DELETE | TRD §10.7-C |
| `/api/auth/admin/session` + `/admin/logout` | TRD §10.7-A |
| Admin password reset endpoints | TRD §11.10 |
| Admin Reports + Audit Log routes, user report form, Privacy/Terms pages, admin recovery UI | PRD §8–9 |

---

## AI Agent Effort Estimate

| Plan | AI hours | Calendar (1 agent) | Calendar (2 agents) | Result |
|---|---|---|---|---|
| MVP (production blockers only) | ~110–145 h | 3–4 weeks | 2–2.5 weeks | Deployable, ~75–80% PRD |
| Full PRD/TRD compliance | ~220–300 h | 6–8 weeks | 3.5–4.5 weeks | ~100% + QA sign-off |
| Human developer comparison | 460–600 h | 12–15 weeks | — | — |

Assumptions: ~6 effective agent-hours/day, human review in loop, credentials available. No AI can guarantee a **bug-free** product; production-ready = all QA gates + human sign-off.

| Item | AI capability |
|---|---|
| Code, tests, refactor | Yes — 85–95% of work |
| Self-debug + regression | Yes, but can loop; human review required |
| "Bug-free" guarantee | No — impossible for any human or AI |
| MongoDB Atlas / R2 / Google Console / Vercel env setup | No — needs owner credentials |
| Real 10/50 MB performance + load test | Partly — needs deployed infra + time |
| Security sign-off, PRD decisions (PD-01/02), go-live approval | No — human required |

**Blocking inputs from owner:** `MONGODB_URI`, R2 keys (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`), Google OAuth client ID + secret + redirect URI, email provider for admin recovery, Vercel env access. **Dependency approvals needed:** `@aws-sdk/client-s3` (+ presigner), Playwright, email SDK (or approved no-dependency alternative).

---

## Phase 9 Master Plan — Production Readiness (P0–P10, 54 chunks)

Rule: one chunk at a time; mark `[x]` here only after its DoD test passes.

### P0 — Foundation & safety (12–16 h)

| ID | Chunk | DoD |
|---|---|---|
| P0.1 | Central env contract + Zod validation, fail-fast in production | Boot refuses with clear error if Mongo/R2/Google/admin secrets missing; `.env.example` complete |
| P0.2 | Call `connectDatabase()` in `server.js` and `api/index.js`; graceful test bypass | Mongo connects once; logs readyState; tests still run offline |
| P0.3 | Request IDs + unified `{success,message,data/error}` envelope + secret redaction | Every error has `requestId`; no stack/secrets leak |
| P0.4 | CI gate: backend tests + build + `npm audit` | CI red on any backend failure or high vuln |

### P1 — MongoDB persistence (26–34 h)

| ID | Chunk | DoD |
|---|---|---|
| P1.1 | 8 Mongoose models (`users`, `admins`, `conversions`, `files`, `consents`, `securityLogs`, `adminLogs`, `reports`) + indexes | Indexes match TRD §9.5; schema tests pass |
| P1.2 | User repository + delete in-memory registry; Google upsert → DB | Login survives restart; unique googleId/email |
| P1.3 | Conversions + files repositories; history API DB-backed | History survives restart; pagination/filter/sort |
| P1.4 | Admin queries from DB (dashboard/users/conversions/failures) | Restart-safe metrics; no `Map()` source |
| P1.5 | Enforce 1 GB quota + 10-record cap + capacity messages | 11th save blocked with clear message; no auto-delete |

### P2 — Cloudflare R2 real storage (18–26 h) — dependency approval gate

| ID | Chunk | DoD |
|---|---|---|
| P2.1 | S3 client: upload / download / delete / presign | **Code DONE**; live verify blocked on valid R2 token |
| P2.2 | Upload + output pipeline writes to R2; Mongo stores object keys | **DONE (2026-12-02)** — saved-job original/output uploaded to `originals/` + `outputs/`, keys stored in Mongo, downloads proxied from R2 through the API, deletes R2-first. Live verify blocked on R2 token |
| P2.3 | Controlled delete: R2 first → Mongo, retry + pending state | **DONE (2026-12-02)** — `deleteStoredKeyControlled` removes bytes before metadata; failures set `delete_pending` + `deleteAttempts` + `nextDeleteRetryAt`, capped exponential backoff (30 s → 1 h) retried by an unref'd worker (startup + every 60 s); API returns 202 `deletionStatus:'pending'` and keeps availability true; frontend shows an info toast and does not flip availability. Tests: policy/service/route contract |
| P2.4 | Temp cleanup schedule + startup recovery | **DONE (2026-12-02)** — 15-min sweep removes temp files older than 2 h unless protected; startup recovery sweeps after a 10-min grace and probes incomplete DB conversions; active jobs and local-canonical files are never removed. Tests: `temp-cleanup.test.js` (6) |

### P3 — Conversion correctness (34–46 h)

| ID | Chunk | DoD |
|---|---|---|
| P3.1 | Fixture pack (dates, formulas, merges, styles, multi-sheet, 50 MB) | **DONE (2026-12-04)** — deterministic ExcelJS builders in `tests/helpers/fixtures.js`: `datesXlsxBuffer({date1904})` (date-only/datetime/time-only + number), `formulasXlsxBuffer` (cached result + expression), `workbookFeaturesBuffer` (merged range, bold Inter/fill, hidden + multi-sheet). 50 MB is covered by generated buffers at test time (no large binary committed; upload-cap limit is already enforced/tested in P0/P5.4) |
| P3.2 | Date/time correctness | **DONE (2026-12-04)** — `shared/modules/converter/excelDate.js` (`excelReadOptions`, `classifyExcelDateFormat`, `excelSerialToParts`, `formatExcelSerialDate`, `readExcelCell`) replaces every `toISOString()` date path. Output is `YYYY-MM-DD` / `YYYY-MM-DDTHH:mm:ss` / `HH:mm:ss`, timezone-free, 1900 + 1904 aware; errors → null. Wired into `excelToNormalJson`, `excelToWorkbookJson` (types `date`/`time`/`datetime`), `workbookInspector`, `output-verification.service` (normal + workbook; BSON path keeps Dates) and the browser fallback (reads `styles.xml` number formats + `workbookPr date1904`). Verified: 17 new tests, full suite green, live browser conversion of 1900/1904 fixtures at 100% integrity |
| P3.3 | Normal JSON shape per TRD (formula/style keys) | **DONE (2026-12-04)** — Normal Data JSON keeps plain scalar records in `data` and always carries `formulas` / `styles` containers (spec: keys always present, null when unavailable). Sidecar keys are `Sheet!A1`; absent entry means null. Formula strings are raw (no leading `=`). Styles use `shared/modules/converter/excelStyle.js` (`normalizeCellStyle`, `extractSheetJsStyle`) limited to the supported subset `{patternType, fgColor:{rgb}, bgColor, numberFormat}`, shared by converter, verifier and browser fallback so all three emit identical maps. SheetJS stub cells (`t:'z'`, e.g. formula never calculated) now export `null` instead of a bogus `0`; verifier flags them as `formula_without_cached_value` unsupported. Verifier compares per-sheet `formulas`/`styles` and adds a `formula_style_sidecars` structural check. Tests: `converter/normal-json-shape.test.js` (11) — shape, exact maps, tamper failures, browser source facts; full suite 389 green; live browser conversion of dates/formulas/features fixtures matches backend |
| P3.4 | Workbook JSON full TRD §8 schema | **DONE (2026-12-04)** — `excelToWorkbookJson` emits the full TRD §8 shape: `schemaVersion`, `workbook` (name/dateSystem/sheetCount/sourceFormat), ordered `sheets` with original zero-based `index` (stable under sheet selection), `visibility` from `workbook.Workbook.Sheets[].Hidden` (visible/hidden/veryHidden), `dimension`, `columns` (`width`, `hidden`), `rows`, `mergedRanges`, `rowMetadata` (`height`, `hidden`), per-sheet `metadata: {}`, and top-level `metadata` (sourceFormat/conversionMode/generatedAt/converter + `warnings`). Cells keep populated, formula and formatted-blank cells (merged followers preserve style, never duplicate values); styles go through the shared `normalizeCellStyle` subset; formulas use the TRD §8.8 `=` prefix; uncached formulas export `null` plus a `formula_without_cached_value` warning. Verifier workbook path now compares visibility/columns/rowMetadata/metadata/warning counts and deep-compares styles, dropping the old hidden-sheet/style unsupported notes. Tests: `converter/workbook-json-schema.test.js` (11); fixture extended with column widths + row height/hidden; full suite 400 green |
| P3.5 | JSON → Excel mapping + round-trip | No unintended data loss |
| P3.6 | BSON: Decimal128, ObjectId validation, sidecar, BSON→Excel | Invalid ObjectId rejected; sidecar verified |
| P3.7 | Legacy `.xls` + magic-byte/structural validation | Renamed/corrupt files rejected with 415/422 |

### P4 — Real output verification (12–16 h)

| ID | Chunk | DoD |
|---|---|---|
| P4.1 | Cell/sheet/metadata comparator | Compare input model vs output object |
| P4.2 | Real coverage % + unsupported-feature report | No hardcoded values anywhere |
| P4.3 | Wire verification into job, history, admin UI | Mismatch blocks "verified" badge |

### P5 — Serverless-safe jobs (16–22 h)

| ID | Chunk | DoD |
|---|---|---|
| P5.1 | Persistent job state machine in Mongo | **DONE (2026-12-03)** — durable `progress/stage/startedAt/finishedAt/lastHeartbeatAt`, one-way terminal transitions, boot reconcile for stale jobs; `job-state.test.js` (12) |
| P5.2 | Execution + timeout + idempotency + Vercel duration limits | **DONE (2026-12-03)** — `executeWithTimeout` hard timer capped at 55 s on Vercel, in-flight/terminal guards, `Idempotency-Key` memory cache + durable unique partial index, retry dedupe; `job-execution.test.js` (11) + `api.idempotency.test.js` (4) |
| P5.3 | Cancel semantics + race tests | **DONE (2026-12-03)** — one winner returns 200, loser 409; DB fallback only for `pending|processing`; temp purge; worker quiet exit; `cancel-semantics.test.js` (7) |
| P5.4 | 50 MB strategy: browser default, server only for eligible jobs | **DONE (2026-12-03)** — owner chose PRD over TRD (browser default). Eligible `.xlsx` → Normal Data JSON runs locally behind explicit consent; server engine stays available as “Optional”. Browser and server share the effective cap = `min(50 MB, /api/system/status maxFileSizeMb)`; ineligible files auto-switch to server with a toast. `converter-engine.test.js` (12); browser-verified default + local inspection + auto-fallback |

### P6 — Security hardening (20–28 h)

| ID | Chunk | DoD |
|---|---|---|
| P6.1 | Auth + ownership on all file routes; remove admin file access | Guest/other user/admin blocked from contents |
| P6.2 | CSRF token + Origin validation for state-changing requests | Cross-origin POST rejected |
| P6.3 | Rate limits (login/upload/conversion/general) via installed lib | 429 + security log on abuse |
| P6.4 | `session.regenerate()` on login; cookie flags; global logout | Fixation test passes |
| P6.5 | Zod on every route + standard error codes | 100% route coverage |
| P6.6 | Quarantine + malicious heuristic + security events | Suspicious file quarantined, logged, not downloadable |

### P7 — Missing PRD/TRD features (24–33 h)

| ID | Chunk | DoD |
|---|---|---|
| P7.1 | Consents module + first-conversion gate + DB records | Versioned consent stored; re-consent on change |
| P7.2 | Reports module + user form + admin routes/UI | Submit → admin list → status update works |
| P7.3 | Admin audit log endpoint + UI route | Sensitive actions visible, read-only |
| P7.4 | Admin recovery token + email delivery | Time-limited link works once |
| P7.5 | Privacy Policy / Terms pages + real links | Footer + consent modal point to real pages |
| P7.6 | Suspension revokes all sessions; admin metadata-only | Suspended user kicked everywhere |

### P8 — Testing & QA (26–36 h)

| ID | Chunk | DoD |
|---|---|---|
| P8.1 | Integration suite against test MongoDB | CRUD/auth/history pass on real DB |
| P8.2 | API contract + authz/IDOR/CSRF/rate-limit tests | Every endpoint covered, negative cases included |
| P8.3 | Conversion fixture + BSON round-trip suite | Round-trip equality on all fixtures |
| P8.4 | E2E guest/user/admin journeys (Playwright) — approval | 3 journeys green in CI |
| P8.5 | Coverage ≥ 80% gate + CI enforcement | CI fails under threshold |

### P9 — Ops & observability (18–25 h)

| ID | Chunk | DoD |
|---|---|---|
| P9.1 | Real health (DB + R2) + post-deploy smoke script | Health 503 on dependency failure |
| P9.2 | Structured logs + redaction audit | No secrets/PII in logs |
| P9.3 | Error tracking (PD-01 decision) | Frontend + backend errors visible |
| P9.4 | Backup/restore + R2 lifecycle runbook | Restore drill documented + verified |
| P9.5 | OpenAPI spec + Swagger UI | Spec matches routes |

### P10 — Final QA & go-live (15–22 h)

| ID | Chunk | DoD |
|---|---|---|
| P10.1 | Performance: 10 MB ≤ 10 s, 50 MB ≤ 60 s | Documented benchmark run |
| P10.2 | Accessibility + responsive re-audit | WCAG AA re-check passed |
| P10.3 | Full regression + `npm audit` + security scan | 0 high/critical |
| P10.4 | TRD traceability matrix statuses updated | Implemented + Passed recorded |
| P10.5 | Stub cleanup (104 files) + repo tidy | No dead `export {}` files |

**Totals:** ~220–300 AI hours · full compliance 6–8 weeks (1 agent) · MVP path (P0+P1+P2+P4+P5.1–P5.3+P6+P8.2+P9.1+P10.1/P10.3) ≈ 110–145 h → 3–4 weeks.

### Phase 9 — Progress log

| Chunk | Status | Notes |
|---|---|---|
| P0.1 — Central env contract | DONE (2026-12-02) | `backend/src/core/config/environment.validation.js`: Zod schema for every env key the backend reads, placeholder detection, production-required list (Mongo, session, Google, admin, all five R2 keys). `backend.config.js` parses once and exposes typed groups (`mongoUri`, `sessionSecret`, `google`, `admin`, `r2`) plus `issues`. `assertBootEnvironment()` is called from `server.js` and `api/index.js` only (importing `app.js` in tests stays non-throwing). Invalid optional fields no longer blank out valid ones. Session middleware + database connection read the validated config. `.env.example` rewritten (required-in-production markers, 64-char secret guidance, `VITE_SITE_URL`, deployment list). Tests: `tests/backend/environment.validation.test.js` (9) + `environment.boot.test.js` (spawns the real server with an empty production env, asserts non-zero exit and a clear "Refusing to start" error). Full suite 23 files / 206 tests pass. |
| P0.2 — DB connect on boot | DONE (2026-12-02) | `server.js` rewritten: `assertBootEnvironment()` → `await connectDatabase()` → log `readyState` → `listen`; dev-only warning for non-fatal issues; graceful SIGTERM (close server → `disconnectDatabase()`). `api/index.js` asserts env then `await connectDatabase()` before default-exporting the app. `database.connection.js` reads validated `config.mongoUri`/`isProduction`, warns with `readyState` when URI absent, added `getDatabaseReadyState()`. Tests stay offline (empty URI warns and returns). |
| P0.3 — Request IDs + error envelope | DONE (2026-12-02) | `attachRequestId` (accepts safe inbound `X-Request-Id` matching `[A-Za-z0-9._-]{8,128}`, else `randomUUID`; sets response header). `attachResponseMetadata` patches `res.json` so every route-level JSON body gains `requestId` and `success:false` on 4xx/5xx without changing success shapes. Central `handleError` maps `ZodError`→400 VALIDATION_ERROR, malformed JSON→400 INVALID_JSON, CORS→403 CORS_REJECTED; hides 5xx messages in production; logs with `requestId`. `response.utils.js` (`sendSuccess`/`sendError`) + `application.error.js` filled. Logger `redactMeta` recursively masks secret keys (depth 6, circular-safe). Tests: `request-id.test.js` (5, incl. route-level 401 `/api/account` carrying `success:false`+`requestId`), `logger.redaction.test.js` (2). Full suite 25 files / 213 tests pass. |
| P0.4 — CI gate | DONE (2026-12-02) | `.github/workflows/ci.yml` already ran build + full tests on Node 20/22; added a dependency-audit gate. `scripts/testing/audit-gate.js` runs `npm audit --json` and fails only on high/critical advisories missing from `scripts/testing/audit-baseline.json`. Baseline (26 IDs) documents the current accepted advisories + remediation: 20 tar GHSAs (via bcrypt → fix = bcrypt major, P6), tinypool/vitest (fix = vitest 4, P8), xlsx (no upstream fix → migrate to exceljs, P3), zod (fix = zod 4, P3/P6). Unit tests `tests/backend/audit-gate.test.js` (7) cover new/known/case-normalisation/roll-up + CI wiring. Full suite 26 files / 220 tests pass; gate reports 26 known, 0 new. |
| P1 — MongoDB persistence | COMPLETE | `MONGODB_URI` provided by owner (db `fazaldataconverter`); live Atlas connection + user/conversion/file/admin round-trips, restart survival, and 10-record/1 GB capacity gates verified. P2 next (R2 real storage; needs owner keys + dependency approval). |
| P1.1 — 8 Mongoose models + indexes | DONE (2026-12-02) | Eight models with exact TRD §9.2 collection names: `users` (User, + status/suspension/lastLogin), `admins` (Admin, hidden hash, lockout fields), `conversions` (ConversionJob, pinned from default `conversionjobs`), `files` (FileRecord: role/status/r2Key), `consents` (Consent: userId/sessionId/version), `securityLogs` (SecurityLog + 1-year TTL), `adminLogs` (AdminLog), `reports` (Report). Indexes per TRD §9.5: unique googleId/email/admin email/r2Key; compound `{userId,createdAt}` on conversions & files; security/admin log time+type compounds; report status+time. Schema contract tests `tests/backend/models.schema.test.js` (26). Full suite 27 files / 246 tests pass. No DB connection required. |
| P1.2 — User repository + DB-first auth | DONE (2026-12-02) | `backend/src/modules/auth/user.repository.js`: single persistence layer over the `users` collection — `normalizeEmail`, `serializeUser` (no hash fields), `findById`, `findByEmail`, `findByGoogleId`, `upsertGoogleUser` (identity `$or` on googleId/email, refresh name/avatar/lastLoginAt, E11000 concurrent-insert fallback), `updateStatus` (suspended/deleted timestamps), `deleteById`. `auth.routes.js`: `blockedAccountStatus` now async DB-first (adminStore fallback only when DB is down), Google sign-in calls `upsertGoogleUser`; `adminStore.upsertRegisteredUser` mirror intentionally retained until P1.4 (admin queries still read the in-memory store). Env contract fixed for real: root `.env` + `backend/.env` + newly created `backend/.env.example`, `frontend/.env.example`, `frontend/.env`; real Mongo URI removed from the tracked `.env.example` (leak fix, placeholders only); SESSION_SECRET regenerated (64-hex); Mongo URI normalized to db `fazaldataconverter`; Google placeholders keep dev mock, empty R2 creds keep simulated storage. Live Atlas verification (non-destructive, random user, no delete/drop): connect → `createIndexes` → create → re-login returns same `_id` with refreshed name → single document for email → duplicate email rejected with E11000 → document still present in a fresh process (restart persistence) → case-normalized `findByEmail` hits. Tests: `tests/backend/user.repository.test.js` (5). Full suite **28 files / 251 tests pass**. |
| P1.3 — Conversions + files repositories, DB-backed history | DONE (2026-12-02) | `conversions` schema gained `jobId` (unique sparse), `direction`, `summary` (Mixed result metadata), `errorMessage`, `retryOf`, `originalDeletedAt`, `outputDeletedAt`, plus `{userId,status,createdAt}` index. `history/conversion.repository.js`: mappings (`jobToHistoryEntry`, `recordToHistoryEntry`, `jobToRecord`), `saveConversion` upsert by jobId (own guarded writes, logged fallbacks), `listRecordedEntries`, `findRecordedByJobId`, delete/clear helpers, original/output deletion flags. `storage/file.repository.js`: `saveFileRecord` upsert by storage key, `markFileDeleted`, `storageStatsForUser` (aggregation in vault-compatible shape), `listFilesForUser`, `deleteFilesForUser`. `history/history.service.js`: DB-first collected history with live in-memory overlay, `applyHistoryQuery` (status incl. `active`, direction, filename search, newest/oldest), `paginateEntries`, `summarizeEntries` (success/verification rates + 7-day window), `loadHistory`, `accountHistorySummary`; falls back entirely to the job manager when the DB is unavailable. Writes wired at job creation (incl. retry), worker completion/failure, cancels (user + admin); `files` rows written for stored original/output objects. `GET /api/jobs` now accepts `page/limit/status/direction/search/sort` (Zod-validated, 400 `INVALID_QUERY`) and returns `pagination` additively; `requireJobOwnership` falls back to the recorded conversion after a restart (status/delete/cancel/original/output endpoints serve stored jobs; physical download only for file outputs — JSON payload outputs return 409 until P5). Account summary + self-deletion now read/delete through the repositories. Tests: `conversion.repository.test.js` (11), `api.history.query.test.js` (3), updated ownership 404 test. Live Atlas verification (non-destructive): pending → completed upsert keeps one row, summary + verification stored, DB-only `loadHistory` filter/search/stats/pagination correct, delete flags persist, file aggregation excludes deleted rows, and all of it survives a fresh process. Full suite **30 files / 265 tests pass**. |
| P1.4 — Admin queries from DB | DONE (2026-12-02) | New `admin/admin.repository.js` reads MongoDB when connected: `listDbUserRows` (users + `conversions` status aggregates + non-deleted `files` role/byte aggregates in one pass), `findDbUserByPublicId` (public id stays `usr_<sha256(_id).slice(0,8)>`, derived not stored), `loadUserDirectory` (owner attribution for recorded jobs), `listDbRecordedConversions(ownerId?)` + `findDbRecordedConversion` + `recordToAdminJob` (stored doc → in-memory job shape incl. diagnostics from verification errors), `dbStorageTotals` (all-owner file aggregation). `admin.service.js` is now async throughout: dashboard/users/user-detail/conversions/failures/stats/detail/system/config read DB rows and merge live in-memory jobs (live state wins per jobId; guests/non-ObjectId owners remain memory-only), suspend/reactivate/delete update the `users` collection (admin delete = soft-delete tombstone + delete conversions/files/vault, no hard User removal), owner lookup uses the DB directory. `enforceAccountStatus` and `/api/auth/me` are DB-first (in-memory fallback only when DB down). Google-login `adminStore.upsertRegisteredUser` mirror now runs only when DB is down, so tests/mock mode still work. Settings/maintenance/lockout/security ledger intentionally stay in `adminStore` until the P7 audit chunk. `admin.routes.js` + `app.js` `/api/system/status` await the new async service. Tests: `admin/admin.repository.test.js` (4) + full admin API suite (19). Live Atlas verification (non-destructive, unique records, no delete): new user + conversion found via `listUsers`/dashboard/conversions/detail/failures/system, suspend → reactivate, then disconnect/reconnect and re-read the same rows. Full suite **31 files / 269 tests pass**. |
| P1.5 — 10-record cap + 1 GB quota | DONE (2026-12-02) | `history/history.constants.js` is the single source (`MAX_SAVED_RECORDS = 10`); `account.routes.js` now imports it instead of a local copy. New `history/capacity.service.js`: `userUsage` (DB counts when connected, memory jobs otherwise), `evaluateSaveCapacity(userId, incomingBytes)` → `{saved, reason: HISTORY_LIMIT/STORAGE_QUOTA, message, usage}`, `capacityPayload` for API responses, `canTrackCapacity` (real user ObjectIds only). `saveConversion` refuses a brand-new record at the cap (updates to an existing jobId still land); `persistJob` returns null for `job.saved === false`. `jobManager.createJob` stores `saved`; converter POST `/jobs` and retry evaluate capacity before anything permanent, keep running the conversion when blocked, skip vault registration + file record + conversion record, and return `capacity` in the 202 body. Worker registers outputs only for saved jobs whose output still fits the quota. `GET /api/jobs` stats + account storage expose `historyLimit`. Frontend: converter shows the capacity message toast, History page shows a warning banner + limit hint when full, Account page shows `X/10 history records`. No automatic deletion anywhere (TRD §9.7). Tests: `history/capacity.test.js` (7) + limit assertions in history/account API tests. Live Atlas verification (non-destructive, unique users, no delete): 10 saves succeed, 11th refused with clear message, quota gate reports STORAGE_QUOTA at 1 GB, row count stays 10. Full suite **32 files / 276 tests pass**; frontend build passes. |

| Env audit (all six files) | DONE (2026-12-02) | Audited root, backend and frontend `.env` + `.env.example`. Each file now holds **only the keys actually required**. Backend (root + backend) = exactly the 12 production-required keys (`MONGODB_URI`, `SESSION_SECRET`, Google ×3, admin ×2, R2 ×5); the 7 infra knobs (`NODE_ENV`, `PORT`, `FRONTEND_URL`, `CORS_ORIGIN`, `MAX_FILE_SIZE_BYTES`, `JOB_TIMEOUT_SECONDS`, `TEMP_STORAGE_PATH`) were removed because each value equalled its code default (verified). `root/.env` and `backend/.env` carry the same real values (loader: backend first, root fallback) and stay in sync. Frontend = exactly 2 (`VITE_SITE_URL`, `VITE_GOOGLE_CLIENT_ID`); `VITE_API_URL` is optional (falls back to `/api` proxy) and stays only as a documented comment in root `.env.example` (required by `tests/frontend/deployment.test.js`). Templates carry placeholders only; verified that **no real secret appears in any `.env.example`**, and every real value in `.env`/`backend/.env` is byte-identical to before (backups at `node_modules/.cache/env-audit-backup-*`). `frontend/.env.local` is empty, left untouched. Env tests 27/27 pass; `backend.config` loads with **0 issues** and all 12 keys present. R2 access/secret remain the invalid 65-char URL values (separate blocker). |
| P2.1 — Real R2 S3 client (code) | CODE COMPLETE — live verify pending SDK install (2026-12-02) | `storage/cloudflare-r2.service.js` rewritten as a real S3-compatible client driven by validated `config.r2` (no direct `process.env`): S3Client with `region:'auto'`, endpoint `https://<accountId>.r2.cloudflarestorage.com`, access/secret from config. Methods: `uploadFile(key, Buffer|path, contentType, metadata)` (PutObjectCommand, returns `{key,bucket,url,sizeBytes,isSimulated}`), `downloadFile(key)` → Buffer|null, `downloadFileToPath(key,dest)`, `headObject(key)` → meta|null (404→null), `deleteFile(key)` (DeleteObjectCommand; missing = success), `getPresignedDownloadUrl(key,expires)` and `getPresignedUploadUrl(key,expires,type)` via `getSignedUrl`. SDK is imported **lazily and only when configured**, so dev/tests without the SDK and simulated mode still run; missing SDK yields an actionable error at call time. Simulated fallback (local `backend/storage/processing`) preserved byte-for-byte. `tests/vitest.config.js` now pins R2 keys empty so tests never hit the live bucket even with local creds. Local fallback path is module-relative (cwd-independent). New `tests/backend/storage/r2.simulated.test.js` (3: presign shape, upload→head→download→delete round-trip, path-source + download-to-path). Backend suite **25 files / 196 tests pass**. Verify script `scripts/testing/verify-p2-1.mjs` does a non-destructive round-trip (upload unique key → head → download-compare → presigned GET fetch → delete own object → head=404) and now runs against the installed SDK. |
| P2.1 — Live bucket round-trip | ⏳ BLOCKED ON R2 CREDENTIALS (2026-12-02) | AWS SDK installed ✅ (26 packages); `scripts/testing/verify-p2-1.mjs` now reaches the real client and the SDK rejects the key: `Credential access key has length 65, should be 32`. Diagnosis (values not printed): `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` are **identical**, both 65 chars, contain one colon, first segment is 5 chars (consistent with `https:`) → a URL was pasted into both credential fields. R2 needs Access Key ID = 32 hex and Secret = 64 hex. Owner must create a Cloudflare R2 API token and paste the two distinct values, then rerun the script. |
| P2.2 — Pipeline writes to R2 + Mongo keys | DONE (code) — live verify blocked on R2 token (2026-12-02) | New `storage/r2-keys.js` (`originals/{owner|guest}/{jobId}/{safeName}`, `outputs/...`, `isObjectKey`, traversal-safe `safeObjectName`) and `storage/output-storage.service.js` (`remoteStorageEnabled`, `persistSourceObject`, `persistOutputObject`). Uploads happen only for saved registered-user jobs when R2 is configured; guests and simulated mode keep the existing local-temp behavior, so dev/tests need no bucket. `jobManager` now tracks `r2OriginalKey`/`r2ConvertedKey` (+ setters); `jobToRecord` prefers object keys over temp paths; `storedObjectExists`/availability treat object keys as present while `originalDeletedAt`/`outputDeletedAt` remain the source of truth. POST `/jobs` and retry upload the original and store its key (retry restores a missing temp copy from R2 via `ensureLocalCopy`); the worker uploads the output (file or in-memory payload), frees the local output copy only after a successful R2 write, then records the key. `storage/download.service.js` adds `storedKeyExists`, `sendStoredObject` (proxies R2 bytes through the API with Content-Disposition + inferred content-type so the SPA's credentialed fetch keeps working; streams local paths), `deleteStoredObject` and `ensureLocalCopy`. Status/download/original/delete routes and `fileVault.remove` are R2-aware (delete removes R2 first and keeps metadata + returns 500 on failure). Failed uploads degrade to local paths with a warning. Tests: `r2-keys.test.js` (4), `output-storage.test.js` (4), `download.service.test.js` (4); backend suite **28 files / 208 tests pass**. |
| P2.3 — Controlled delete + pending retry | DONE (2026-12-02) | New `storage/storage.constants.js` (30 s base, 1 h cap, 60 s sweep, batch 25; `nextDeleteRetryAt`) and `storage/deletion.service.js`: `deleteStoredKeyControlled` deletes bytes first (R2 object or local file; missing local file counts as deleted) and only then calls `markFileDeleted`; any throw → `markFileDeletePending` → `{status:'pending'}`. `FileRecord` gained `deleteAttempts`, `lastDeleteError`, `nextDeleteRetryAt` + `{status,nextDeleteRetryAt}` index. `file.repository` adds `markFileDeletePending` (increment + backoff) and `listPendingDeletions` (due rows, oldest first); `saveFileRecord` resets retry fields. `retryPendingDeletions` retries a batch; `startDeletionRetryWorker` runs an immediate sweep then every 60 s (unref'd), started after DB connect in `server.js` and stopped on SIGTERM. Both DELETE `/jobs/:jobId/original|output` paths (live + recorded) use controlled delete, forget the vault entry and drop the redundant local temp copy only after the canonical object is confirmed gone; failures return **202** `{success:true, deletionStatus:'pending', originalAvailable|outputAvailable:true}` and never mark the record deleted. History UI shows an info toast for pending and keeps availability true. Tests: `deletion.service.test.js` (7) + route-level pending contract in `api.history.test.js`; backend suite **29 files / 216 tests pass**. |
| P2.4 — Temp cleanup + startup recovery | DONE (2026-12-02) | `cleanup.service.js` gained `sweepTempStorage` (flat temp dir scan; deletes only files older than `maxAgeMs` not present in `protectedPaths`; missing dir = empty sweep; ENOENT-tolerant). New `storage/temp-cleanup.service.js`: `collectProtectedTempPaths` keeps pending/processing sources+outputs and inactive **local-canonical** files (no R2 key), while redundant local copies of R2-backed originals/outputs are purgeable; `runTempCleanup` (2 h max age), `recoverTempStorage` (10 min grace after restart, logs summary + `incompleteJobs`), `startTempCleanupWorker` (immediate sweep + every 15 min, unref'd) and `stopTempCleanupWorker`. `conversion.repository.countIncompleteConversions` read-only probe for pending/processing docs (mutation deferred to P5). `server.js` runs recovery after DB connect and starts the worker; SIGTERM stops it. `api/index.js` runs recovery once per Vercel cold start (no interval). Tests: `temp-cleanup.test.js` (6: sweep rules, protected-path matrix, scheduled sweep keeps active source, restart recovery spares fresh uploads, worker guards); backend suite **30 files / 222 tests pass**. |
| P4.1–P4.3 — Real output verification engine | DONE (2026-12-03) | New `output-verification/output-verification.utils.js`: `canonicalize` (Date→ISO, BSON ObjectId/Long/Decimal128/Binary, sorted-key objects, arrays) + `valuesEqual` + `createVerificationAccumulator` (matched/total/mismatches/unsupported) + `buildVerificationReport` (real `coveragePct = matched/total`, `totalElements`, `errors` from mismatch lines, `verified = no errors`). `output-verification.service.js` rewritten with independent source-vs-output comparators: `verifyExcelToJson` (normal: headers/Column_X/dup suffix, non-empty rows, date ISO, error→null, overlay-applied; workbook: schemaVersion/workbook meta/sheet name+index+dimension+mergedRanges/row index/per-cell value+type+formula), `verifyJsonToExcel` (mirrors JSON cases A–E + `flattenObject`, re-reads produced xlsx per address/formula/merge), `verifyExcelToBson` (rebuilds ObjectId/Date/Int32-vs-Long/JSON-string transforms, deserialises output, per-doc field compare), `verifyExtractedJson` (JSON round-trip + record count). Unsupported features reported, never silently ignored: merged cells (normal mode), formulas without cached values, hidden sheets, style deep-equality, nested-object flattening, array serialisation, JSON-string rehydration. All hardcoded `verified:true/coveragePct:100` removed from worker + sync routes; worker already fails the job (`ERR_OUTPUT_VERIFICATION`) on mismatch, so history/admin "verified" badges now reflect real comparison. Frontend progress banner split: success only when `verified === true`, explicit error banner otherwise. Tests: `output-verification/verification.test.js` (10: canonicalisation, report assembly, all four comparators pass-on-faithful + fail-on-tamper); `tests/vitest.config.js` gained a `bson` alias. Full suite **315 tests / 308 pass** — 7 pre-existing local SEO/dist failures only. Gate G4 now satisfied in code. |
| P5.1 — Persistent job state machine | DONE (2026-12-03) | `conversions` schema gained `progress`, `stage`, `startedAt`, `finishedAt`, `lastHeartbeatAt` + `{status,lastHeartbeatAt}` index. `jobManager` now enforces one-way terminal transitions: `updateProgress`/`completeJob`/`failJob`/`cancelJob` no-op (or return null) once a job is terminal; progress updates set `startedAt` on first call and refresh `lastHeartbeatAt`; completion/failure/cancel stamp `finishedAt`. `conversion.worker.js` gained `advance(jobId, progress, stage)` = update memory **and** `persistJob`, used at all 10 stage boundaries so a saved job's stored record tracks live progress. History/admin mappings read persisted `progress`/`stage` with safe fallbacks; `jobToRecord` writes ISO→Date timestamps. New `history/job-recovery.service.js`: `reconcileStaleJobs()` flips `pending`/`processing` docs older than `max(2×JOB_TIMEOUT, 10 min)` (by heartbeat, else `updatedAt`) to `failed` with a truthful message, multi-instance-safe (never touches a live instance's fresh heartbeat); wired into `server.js` after DB connect and into `api/index.js` on every serverless cold start. Guests/capacity-blocked jobs stay ephemeral by design. Tests: `job-state.test.js` (12: transition guards, finishedAt/heartbeat stamping, durable record mapping, DB-down reconcile no-op, staleness floor). Full suite **327 tests / 320 pass** — same 7 pre-existing local SEO/dist failures only. |
| P5.2 — Execution timeout + idempotency | DONE (2026-12-03) | `conversion.worker.js` split into an idempotent `runConversionJob` wrapper + `executeConversionJob` body. Wrapper skips terminal jobs and jobs already in-flight in this process, then runs the body through `executeWithTimeout`: a hard timer (`resolveExecutionTimeoutMs`, `JOB_TIMEOUT_SECONDS`, capped at **55 s** on Vercel with 5 s headroom under the 60 s `maxDuration`) fails the job durably with `ERR_JOB_TIMEOUT` + diagnostic, and the still-running body hits `jobHasStopped()` at the next stage boundary and purges partial output. Cancellation checks widened to any non-`processing` state so a timeout can never later complete/record. Request idempotency: new `converter/idempotency.service.js` (URL-safe key regex, 15-min per-process cache, owner/session scope) + durable `idempotencyKey` field with unique partial index `{userId, idempotencyKey}`; `POST /jobs` replays the original job for a repeated `Idempotency-Key` (memory, then DB), and a losing concurrent duplicate is removed and replayed after the unique-index race. Retry endpoint returns the already queued retry (`idempotentReplay:true`) instead of creating another. `config.isServerless` added from `VERCEL`. Tests: `job-execution.test.js` (11: timeout resolution/vercel.json contract, ERR_JOB_TIMEOUT, in-time pass-through, terminal no-rerun, key parse/scope/TTL) + `api.idempotency.test.js` (4: replay, session scoping, malformed key 400, retry dedupe). Backend **34 files / 259 pass**; full suite 335/342 — same 7 pre-existing local SEO/dist failures only. |
| P5.3 — Cancel semantics + races | DONE (2026-12-03) | `POST /api/jobs/cancel/:jobId` is now a single atomic attempt: `jobManager.cancelJob` either returns the cancelled job (200, persisted) or `null`; the route then tries `markRecordedCancelled(jobId, userId)` so a job without a live in-memory counterpart (another serverless instance / lost memory) still cancels if its stored status is `pending|processing`. Otherwise it returns 409 with the current status — a completed/failed job is never rewritten, and two concurrent cancels resolve to exactly one 200 + one 409 (previously the loser crashed on `null.id`). `markRecordedCancelled` filters on active status so terminal records cannot transition. `cancelJob` still purges the temp source on the winning transition. Worker catch now exits quietly when `jobHasStopped()` is true (cancel/timeout may have purged a source mid-read) instead of logging a crash/overwriting the terminal state. Tests: `cancel-semantics.test.js` (7: no-op after completion/failure/double cancel, temp purge, worker race keeps cancelled + no result, completed-record API guard, concurrent cancel 200/409 split, unknown job 404). Backend **35 files / 266 pass**; full suite 342/349 — same 7 pre-existing local SEO/dist failures only. |

> Production deploys now need the 12 required keys (MongoDB, session, Google OAuth, admin, R2) or the API refuses to boot by design. Set them in Vercel before the next deployment.

### Phase 9 — Execution Protocol (work started 2026-12-02)

**Start rule:** No chunk starts until the owner explicitly says "start". First chunk is always **P0.1**. Never begin at P3/P6 directly.

**Owner inputs required before/at P0:**

| Input / decision | Needed for | Status |
|---|---|---|
| "start" signal | P0.1 | ✅ 2026-12-02 |
| `MONGODB_URI` (test + prod) | P0.2 (optional), P1 (required) | ✅ 2026-12-02 (dev `.env`; prod still needs Vercel value) |
| R2 keys + bucket | P2 | 🔴 `R2_ACCOUNT_ID` valid (32 hex); access/secret are invalid (both a 65-char URL, identical). Needs a real R2 API token: Access Key ID 32 hex + Secret 64 hex |
| Google OAuth ID + secret + redirect | live login verification | 🟡 client id/secret set; owner must register redirect URIs (`http://localhost:5000/api/auth/google/callback` + prod) |
| Email provider choice + keys | P7.4 admin recovery | ⏳ |
| Approve `@aws-sdk/client-s3` (+ presigner) | P2 | ✅ installed 2026-12-02 (`@aws-sdk/client-s3@^3.1183.0`, `@aws-sdk/s3-request-presigner@^3.1183.0` in `backend/package.json`) |
| Approve Playwright | P8.4 | ⏳ |
| PD-01 monitoring tool, PD-02 backup policy | P9.3, P9.4 | ⏳ |
| MVP-first ya full-compliance-first | order of work | ⏳ |

**Per-chunk loop (strict):**
1. Read `STATE.md` + the chunk's PRD/TRD section.
2. Mark chunk `in_progress`; touch only that chunk's files.
3. Implement + add/adjust tests.
4. Run targeted tests, then `npm test` if shared code changed.
5. Mark `[x]` in this file with the test result.
6. One chunk per turn; never batch unrelated chunks.

**Phase gates (next phase starts only if gate passes):**

| Gate | Pass condition |
|---|---|
| G0 | App boots with env validation; Mongo connected; unified errors; CI green |
| G1 | All user/history/conversion data survives restart; quota enforced |
| G2 | Real R2 round-trip; delete retry; temp cleanup |
| G3 | Fixture round-trip equality (dates/formulas/merges/styles/BSON/.xls) |
| G4 | Verification real (no hardcoded %); mismatch blocks "verified" |
| G5 | Job survives invocation; timeout + cancel correct |
| G6 | IDOR/CSRF/rate-limit/session tests pass |
| G7 | Consent/reports/audit/recovery end-to-end |
| G8 | ≥80% coverage; E2E green; CI enforces |
| G9 | Health real; logs redacted; backup runbook verified |
| G10 | Perf targets met; 0 high/critical; go-live checklist signed |

**Execution order:** P0 → P1 → P2 → P4 → P5 → P3 → P6 → P7 → P8 → P9 → P10.
(P3 conversion deep-work ko P4/P5 ke baad rakha gaya hai kyunki verification ke bina usko measure nahi kar sakte.)

**Optional parallel mode:** only after G1. Agent A: P2 → P3 → P5. Agent B: P6 → P7 → P8 tests. Do agents same file/port/singleton pe ek saath kaam nahi karenge; har gate ke baad merge + full test.

**Stop conditions (agent must stop and ask):** missing credential, same test failing twice, PRD ambiguity (BSON sidecar, retention, email provider), any need for a new dependency, any destructive/file-delete action.

**Do not touch:** git commands, production data, real user files, `docs/` source-of-truth text without approval.

---

## Figma Implementation Roadmap (Phases 0–8)

### Phase 0: Design token lock [COMPLETED]
- [x] `frontend/src/styles/tokens.css` with full TRD §5.9 palette, gradients, shadows (Inter only).
- [x] `tailwind.config.js` aligned: type scale, spacing, semantic colors, shadows, gradient utilities.
- [x] `index.css` rewritten: tokens import, focus-visible ring, palette scrollbar, reduced-motion.
- [x] Inter weights 400–800 in `index.html`. Figma export fonts/colors (Plus Jakarta Sans, Material Symbols) rejected per RULES.md.

### Phase 1: Runtime crash fixes + routing + config hygiene [COMPLETED]
- [x] Removed bogus `"fazaldataconverter-monorepo": "file:.."` dependency from both workspaces; lockfile synced.
- [x] Created `frontend/public/logo.svg` (fixes favicon 404).
- [x] Fixed 16 runtime bugs: HistoryTable `getPaginationRowModel` crash, nested thead rows, pagination state; ConverterPage missing `Sheet` import; SecondarySection icon rendering; HistorySection ArrowRight; MetricCard semantic colors; Footer Link `to`; AuthGuard imports; button danger variant; api.client.test.js ESM.
- [x] `App.jsx` routes consolidated: `/`, `/login`, `/converter`, `/converter/progress/:jobId`, `/converter/error/:jobId`, `/history` (AuthGuard), `/admin`.
- [x] `auth.api.js` posts mock credential to backend so a real session cookie is set; `getCurrentUser` falls back to sessionStorage.
- [x] Backend: `GET /api/jobs` list endpoint + `jobManager.listJobs(ownerId)`; mongoose `readyState` guard in auth route prevents 10s buffering hang offline.
- [x] Verified in browser: `/`, `/login`, `/converter` (upload + sheet modal), `/history` (post-login, no 401), `/admin` all console-clean.
- [x] `npx vite build` passes; Vitest frontend 4/4, backend 14/14.

### Phase 2: UI kit (Figma-exact primitives) [COMPLETED]
- [x] 2.1 Form controls: Input, Textarea, Label, Select, Checkbox, Switch (native-based, no new deps; input token group added to Tailwind; History search migrated to Input; SSR + browser verified).
- [x] 2.2 Feedback: Badge + StatusBadge (semantic tokens, dot + pulse), Alert (role alert/status), Skeleton, sonner Toaster mounted in App; StatusBadge moved out of progress.jsx; UserHistory uses Skeleton loading + toasts (fetch error, delete, cancel); New Conversion wired. SSR + live toast + build verified.
- [x] 2.3 Tabs (native, arrow-key nav verified live), Tooltip + DropdownMenu (Radix wrappers), Dialog polish (token overlay rgba(21,21,37,0.5), shadow-dialog, entrance animations, close focus ring); TooltipProvider in App; History action buttons get aria-label + Tooltip. Live browser verified: tab switch, menu items, dialog, focus trap.
- [x] 2.4 Table/Card/EmptyState primitives; Progress role=progressbar + aria values; HistoryTable, FailedJobsTable, SecurityLogsTable migrated (caption, aria-sort, keyboard sort buttons, Badge, real CSV exports, real date filter); MetricCard on Card + semantic tokens. CRITICAL FIX: TanStack infinite microtask loop (fresh columnFilters array identity each render triggered autoResetPageIndex every render) fixed via useMemo + autoResetPageIndex:false; proven with table-core simulation (9 resets/10 passes unstable vs 0 stable). SSR + build + tests pass.
- [x] 2.5 Accessibility + motion pass: skip-link in App (`#main-content`, visible on focus, verified live), Navbar rewrite (session user from sessionStorage, aria-current active links, aria-expanded/controls mobile menu, Sign in/out wired, icon aria-labels), SSR-safe window guards in Navbar (prerender-ready for Phase 7), contrast fixes (text-text-secondary footers/subtitles), global reduced-motion + focus-visible + palette scrollbar already in index.css. Login assets fixed: real 4-color Google G on white disc, ArrowLeftRight logo mark, Loader2 spinner (old SVG paths were corrupt garbage).
- [x] 2.6 Kit browser verification: live-verified in headless Chrome via CDP (`.tmp-cdp/driver.mjs` + verify/followup/final/shots scripts). Results: sort click NO freeze (aria-sort ascending/descending toggles, 25 seeded rows), search filter + pageIndex reset, 10/25 page-size aria-pressed, Next/Previous, download/delete/cancel handlers fire, progressbar aria values, status badges; skip-link focus; mobile menu open/close at 390px (aria-expanded + panel + 4 links); admin date filter proven with shifted clock (5 rows -> empty-range message -> 5 restored); both CSV exports produce real text/csv blobs with correct headers + success toasts; mock login 200 -> /api/jobs 200 -> empty state, zero console errors. AdminDashboard tables stacked full-width (were clipped in 1/3 column). Landing/footer polish: Hero CTAs wired (Get Started to /converter, View History to /history; dead animation state and mislabeled Docs button removed), feature copy un-clamped + ShieldCheck icon for Secure, sample conversion cards on kit StatusBadge (were raw hex lowercase chips), footer policy lines block-level + horizontal padding. Build + Vitest 4/4 pass. Screenshots in `.tmp-cdp/shots/`.

### Phase 3: App shell [COMPLETED]
- [x] 3.1 Extracted navbar/footer spec read-only from `docs/FIMGA.zip` (`unzip -p`; no files written).
- [x] 3.2 Navbar rebuilt from `navbar/code.html`: two-tone wordmark (fazal + gradient DataConverter), 40px gradient mark, desktop pill nav Home / Converter (gradient active) / History | About / Support, 40px Login + Get Started actions, account tile (guest login link, authed Radix dropdown with name/email/sign out), 44px hamburger. Mobile drawer: Figma header, icon links with chevrons (Active badge removed per user), account tile + Login/Get Started. Drawer portaled to body; Escape, scroll lock, focus restore. Nav switches to drawer below lg like the Figma spec.
- [x] 3.3 Footer rebuilt from `footer/code.html`: brand block with PRECISION DATA PIPELINE subtitle, full description, System Operational + 99.99% Node Uptime badge, zero-retention line; Product (5 links, v2.4 badge), User & Access (4 links, R2 dot), Platform (4 links, 100% badge), Legal & Trust (4 links); bottom bar with copyright, Browser-First Engine, Privacy/Terms/Security Spec/System Health. Column separators removed on mobile.
- [x] 3.4 New `/about` page (About heading, 4 spec cards, Support & docs section with `#support`, Privacy/security/trust section with `#trust`) so Home/About/Support destinations are real. Verified live at 1440/1024/768/390: nav labels and active states, Login + Get Started, drawer 340px with 0 Active badges + 4 chevrons, footer headings/links exactly matching the Figma columns, About active state, `#support` anchor scroll + Support active state, no horizontal overflow, zero console errors. Screenshots `.tmp-cdp/shots/20-24`.
- Deviations to review: nav/footer auth CTA reads "Login" per user request (Figma says "Sign In"); Account Settings routes to `/login` until the Phase 5 account screen exists; legal footer links route to `/about#trust` until policy pages exist; Support routes to `/about#support`; Figma marketing strings (browser-first, 99.99% uptime, v2.4) kept for parity and must be replaced with real telemetry/policy copy in Phases 6–7.

### Phase 4: Conversion core screens [COMPLETED]
- [x] 4.1 Backend pipeline: workbook inspector (sheets, visibility, dimensions, formula counts, header/row previews); Zod job schema + consent gate; async job manager wired to `jobProcessor`; staged progress (8/25/45/80/94/100); validation engine with fatal/recoverable/warning diagnostics, integrity score, ObjectId heuristic; inline overrides applied to both validation and conversion; session ownership for uploads/jobs; `discard`, `inspect`, `jobs`, `jobs/:id/retry`, guest-safe status/cancel, and download streaming with output consumption.
- [x] 4.2 Frontend data layer: `converter.api.js` (XHR upload progress, typed errors, job create/retry/status/cancel/download, Content-Disposition filename); dependency-free browser fallback engine (`ZIP` central directory + `DecompressionStream('deflate-raw')`, shared strings, sheet XML, Normal Data JSON, local inspection and overrides).
- [x] 4.3 Converter screen: Figma direction cards, dropzone with keyboard support, server inspect + pre-conversion editable table (headers and data cells, live empty/NaN/id signals), sheet mode and Figma sheet-selection modal, first-conversion consent modal, engine switch (server/browser), browser fallback consent with required checkbox, local output review.
- [x] 4.4 Progress screen: real polling with terminal-state stop and 3-failure error state, animated progress, 5-stage pipeline with observed timings, elapsed/ETA/velocity stats, retention/type/engine cards, Radix cancel dialog, completed output review with real download, failed/cancelled states.
- [x] 4.5 Validation error report: Figma header badges and stats (total/fatal/recoverable/warnings), filterable severity table (All/Fatal when present/Recoverable/Warnings), raw diagnostics panel + copy, JSON/CSV diagnostic export, inline cell editor with ObjectId generator and client regex validation, `Save & Revalidate` via retry job, `Download Converted Output Anyway`, integrity footer and truncation note.
- [x] 4.6 Verification: `vite build` passes; Vitest backend 14/14 and frontend 4/4; live CDP run covered upload/inspect, sheet modal, consent, async job to 100%, output review, error-report filters and editor, JSON+CSV downloads (real blobs), inline correction retry (ERR_INVALID_OBJECTID cleared, only duplicate-key warning remains), browser fallback with server copy discard (200) and zero uploads/jobs after fallback, mobile error report with no horizontal overflow and zero console errors.
- Deviations to review: PRD §6.8 describes browser processing as default while TRD §7.14 makes server processing primary; implementation uses server-default with an explicit, consent-gated browser fallback and reports this conflict. Consent is stored in `localStorage` plus the server session/job request (no DB `consents` collection exists in dev). Completed jobs with diagnostics retain the source file until download/restart so inline corrections can retry; clean outputs purge immediately. Failed and flagged sources live in MemoryStore without a TTL until backend restart (Phase 8 cleanup candidate). Figma `Re-verify Rules` is wired to refetch job state, and `Raw Diagnostics` toggles a raw JSON panel instead of a separate route. Maintenance banner remains deferred to Phase 6.

### Phase 5: User screens [COMPLETED]
- [x] 5.1 Backend APIs: history list with metadata stats (totals, verification rate, storage vault), stored original/output download + delete endpoints, account profile/session/storage, re-authentication, and self-deletion guarded by exact phrase + consent + fresh re-auth (5-minute window). In-memory `fileVault` registry enforces the 1 GB quota; registered-user originals are retained while guest originals purge; JSON memory outputs registered per job. History metadata is decoupled from physical files (deleting records keeps vault objects).
- [x] 5.2 Figma sign-in: `/login` renders a blank full-screen shell (no navbar/footer/max-width), mock Google flow when OAuth is unconfigured, admin email/password via bcrypt with 5-failure/15-minute lockout, session mirror in sessionStorage, and error/lockout banners.
- [x] 5.3 History (Figma `history_2` light layout): registered-vault breadcrumb + R2 endpoint line, title, 4 stat cards (Total Archive Jobs, R2 Vault Objects, Retention Rule, Output Verification with integrity progress bar), search + format/status filters + refresh, custom table (source/timestamp, direction/mode, dataset scale, status/verification, stored objects, actions), right-side details drawer with revision status, metadata grid, stored physical files and downloads, per-row actions (download output/original, delete output/original, delete entry, cancel), pagination (10/25/50, hidden when empty), Figma retention note, and clear-complete-history. 15s silent polling while visible; toasts + Radix confirm dialogs for destructive actions.
- [x] 5.4 Account screen: identity card (Google-linked/password-managed, read-only name/email with lock), multi-device session management (current + other device sessions with device name/last active, per-device revoke, sign out all other devices, "Active Now" + sign out of current device), R2 usage donut + used/quota + originals/converted tiles + no-auto-expiry note, and danger zone self-deletion dialog with assets-to-shred list, step 1 re-auth (Verified badge), step 2 exact phrase + consent checkbox, disabled-delete logic, and server error display. Admin accounts hide the danger zone.
- [x] 5.5 AuthGuard + navbar wiring: server `GET /api/auth/me` check with `<Navigate>` redirect, `/account` guarded, Account links added to desktop nav, mobile drawer, and the account dropdown.
- [x] 5.6 Verification: `vite build` passes; Vitest backend 14/14 and frontend 4/4. Live CDP run covered guard redirect, mock Google sign-in, two registered conversions, history rows/columns/filters/drawer/downloads/delete-output/delete-original/delete-entry/clear-history, vault survival after history clear, account storage and tiles, deletion modal re-auth + phrase + server 400 on wrong phrase, sign out + guard, and 390px mobile history/account with no horizontal overflow and zero console errors. Polish fixes: account mobile grid min-content overflow (`grid-cols-1`), donut `<0.1%` label for tiny non-zero usage, hidden pagination on empty history, verification stat card now shows an integrity bar instead of duplicated storage bytes.
- Deviations to review: re-authentication is a mock Google confirmation in dev (real OAuth requires credentials); a successful final account deletion was intentionally not executed in verification (wrong-phrase 400 and all preconditions verified; dev account preserved). Self-deletion UI is hidden for admin accounts. Output verification is derived from the converter's integrity score/verification coverage, not a stored CRC64/SHA-256 checksum field, so the card reads "Integrity verified". JSON outputs are held in memory (`memory:<jobId>`) rather than on disk. Jobs/history/vault are in-memory and wiped by backend restarts. Admin lockout management/UI remains Phase 6 scope.

### Phase 6: Admin suite [COMPLETED]
- [x] 6.1 Backend admin APIs: in-memory `adminStore` (user registry with public/internal IDs, append-only security ledger with 365-day retention, shared auth lockout state, settings + mutation audit), `jobManager.listAllJobs()`, `fileVault.totalStats()`, and `admin.service.js`/`admin.routes.js` behind `requireAdmin` with Zod query/body schemas: dashboard metrics + 7-day volume + direction split, users list/detail/suspend/reactivate/delete (`DELETE` confirmation phrase, job cancellation + vault purge), conversions list/stats/detail, failure report with diagnostics, security log list/export, config get/save/reset, maintenance toggle, system snapshot. RFC 4180 `toCsv`/`sendCsv` with BOM; every export and governance/config action writes a `SEC-######` ledger entry. Admin dashboard reports live engine data only (no Figma sample numbers).
- [x] 6.2 Auth + enforcement: admin login and lockout-status/recovery share one 5-failure/15-minute state machine (counter resets only on success); `enforceMaintenance` returns 503 MAINTENANCE_MODE to non-admins while admins bypass; `enforceAccountStatus` revokes suspended/deleted sessions on converter/files/jobs/account; `/auth/me` reports blocked accounts and clears the session; public `GET /api/system/status`; upload size re-checked against the dynamic 5–50 MB config cap.
- [x] 6.3 Admin shell: `/admin/*` renders a blank full-screen `AdminLayout` (264px sticky sidebar with operational/maintenance badges, uptime, console nav, user-app links, admin profile + sign out; sticky header with mobile drawer, status badges, settings shortcut; 45s status poll). `AdminGuard` verifies the server session/role before rendering. `/admin/lockout` is a public blank route.
- [x] 6.4 Dashboard: live metric cards, format split with progress bars + 7-day chart, system status card (uptime, node, memory, storage, file cap, SLA targets, maintenance message), quick links, recent conversions, compact security-log and fatal-failure tables with links to the full screens, refresh/sync states, and error retry.
- [x] 6.5 User management/governance: debounced search, status/activity/join filters, directory metrics, storage quota bars, lifetime conversion rates, suspend/reactivate/delete actions with toasts, pagination, CSV export, metadata inspector dialog, and a DELETE-phrase deletion dialog that reports purged jobs/files.
- [x] 6.6 Conversion jobs + failures: `?status=` tabs (All/Succeeded/Failed/Active) synced to the URL (dashboard failure links land on the Failed tab), search/direction/range filters, stats cards (total, SLA compliance with size-based targets, failures, active), per-row SLA verdicts, status/error categories, pagination, filtered CSV export, and a metadata-only inspector with diagnostics and consent/override context. Backend `status=active` maps to pending+processing.
- [x] 6.7 Security logs: KPI summary (retained events, 24h activity, privileged actions, ledger integrity + active lockouts), event-type/range/IP filters, read-only ledger table with actors and outcomes, pagination, and an export dialog requiring audited-consent acknowledgment before generating the BOM CSV.
- [x] 6.8 System config + maintenance: 5–50 MB slider, SLA/memory/nesting/quarantine inputs with client + server validation, dirty-state save, factory reset dialog, maintenance message editor with a message-only save path, and an enable/disable confirmation dialog requiring explicit consent; live engine snapshot and last-mutation audit. Lockout page adds live countdown, attempt/IP metadata, generic recovery request, and return-to-sign-in. LoginPage preselects admin mode from route state, shows remaining attempts, redirects 423 responses to `/admin/lockout`, and wires Forgot Password to the real recovery endpoint. Navbar shows an Admin Console entry to admin sessions (desktop, drawer, dropdown).
- [x] 6.9 Verification: `vite build` passes; Vitest backend 14/14 and frontend 4/4; backend Phase 6 smoke 36/36 (guards, dashboard, users lifecycle, blocked `/me`, failures, ledger/export, config validation, maintenance enforcement + admin bypass, reset, deletion phrase, lockout status, recovery). Live CDP run passed 32/33 checks — the single failure was a stale Vite HMR "Failed to reload App.jsx" message buffered from the earlier truncated-file edit; a clean navigation re-check confirmed 0 console errors / 0 exceptions. Covered dashboard, users suspend/reactivate/delete-dialog gating, conversions tabs + URL sync, security export consent + downloaded BOM CSV, settings validation UI + maintenance consent cancel, lockout recovery, guard redirect, navbar admin link, and 390px dashboard/settings with no horizontal overflow. Screenshots `.tmp-cdp/shots/p6-01…p6-09`.
- Deviations to review: admin visibility covers server-side jobs only (browser-fallback runs never enter `jobManager`); suspension/counters/settings are in-memory and reset on backend restart; recovery responses are generic and no real mailer exists in dev; deletion was executed in the backend smoke test, while the UI pass verified dialog gating and cancelled before the final purge; the Figma "message window" field had no backend equivalent and was replaced with last-updated metadata; user-facing maintenance is enforced at the API layer (503) because the Figma set has no dedicated maintenance screen.

### Phase 7: SEO landing + build-time prerender [COMPLETED]
- [x] 7.1 SEO head manager: `seo/routes.js` owns per-route title, description, robots, canonical, Open Graph, Twitter card, and JSON-LD (`Organization`, `WebSite`, `SoftwareApplication`, `FAQPage`, `HowTo`, `AboutPage`, `BreadcrumbList`). `SeoManager` syncs the head on every client-side navigation and emits `noindex, nofollow` for login/history/account/admin/app routes. Site URL defaults to `https://fazaldataconverter.com` and is overridable with `VITE_SITE_URL`.
- [x] 7.2 Static assets: `robots.txt` (private routes disallowed + sitemap), `sitemap.xml` (`/`, `/converter`, `/about`), `llms.txt` (AI/GEO facts and page index), `manifest.json` (brand theme `#5145E5`), and a branded 1792×1024 `og-cover.png` social image. Manifest linked from `index.html`.
- [x] 7.3 Landing content: semantic `AnswerSection` (product definition, 3-step HowTo, definitions list), `ConversionMatrixSection` (5-row supported-conversion table with caption), and `FaqSection` (7 factual FAQs). Copy is constrained to PRD/TRD facts (50 MB cap, 10 s/60 s targets, verified supported elements, no macro/script execution, ownership validation). FAQ/HowTo data feeds the JSON-LD graph from the same source.
- [x] 7.4 Build-time prerender: `entry-server.jsx` renders `AppShell` through `StaticRouter` + `renderToString`; `scripts/prerender.mjs` injects per-route head tags and markup into `index.html` via `<!--app-head-->` / `<!--app-html-->` markers and writes `dist/index.html`, `dist/about/index.html`, `dist/converter/index.html`. `npm run build` now runs client build → SSR build (`dist-ssr`) → prerender. Root `vercel.json` sets the workspace build/output and SPA fallback rewrite.
- [x] 7.5 Verification: build passes (1739 modules; three routes prerendered). No-JS filesystem-first serving returns route-correct title/H1/canonical for `/`, `/about`, `/converter` (about 7 FAQs + 5 table rows present in static HTML); JSON-LD parses with expected graph types; all head assets copied to `dist`. Live CDP run confirmed client-side head swaps for home → about → converter, `noindex` on `/login`, 0 console errors/exceptions, and no horizontal overflow at 390px (sections stack to one column). Vitest frontend 4/4, backend 14/14. Screenshots `.tmp-cdp/shots/p7-01…p7-07`.

### Phase 8: QA + completion [COMPLETED]
- [x] 8.1 Single QA suite at `tests/` (one folder, all categories): `tests/vitest.config.js` is the only entry (`npm test` from the repo root). Backend: `api.health`, `api.auth`, `api.auth.real` (bcrypt), `api.authz`, `api.converter`, `api.history`, `api.admin`, `api.production`, `api.load` (real HTTP p95 budgets), `server.runtime` (spawned `node src/server.js`), `ownership`. Frontend: `seo`, `structured-data`, `llm-geo-aeo`, `accessibility`, `responsive`, `performance`, `api-client`, `deployment`. Helpers (`tests/helpers/`) parse prerendered HTML/JSON-LD, read built CSS, generate Excel/JSON fixtures, and boot Supertest agents.
- [x] 8.2 Responsive + cross-viewport: viewport meta, built 640/768/1024 px media queries, fluid container, per-screen breakpoint coverage (LoginPage intentionally full-bleed), responsive grids, `min-w` overflow guard that accepts the shared `<Table>` scroll wrapper. No E2E-machine tests (removed per product decision: only Vercel hosts frontend/backend).
- [x] 8.3 Accessibility + contrast: landmarks/skip link, nav ARIA, image alt, tabindex, dialog titles, progressbar contract, labelled controls, focus-visible/reduced-motion, `rel="noopener"`, WCAG contrast math. PRD/TRD pin `--color-text-muted` to `#85869B` (3.57:1 on white); the suite enforces the token identity and the ≥3:1 UI-component threshold, and records the 4.5:1 normal-text gap for design sign-off.
- [x] 8.4 Performance + LLM/GEO/AEO: static-analysis QA instead of Playwright/axe/Lighthouse (none installed; no new deps added). Gzip budgets (JS ≤320 KB, CSS ≤20 KB, HTML ≤20 KB), single hashed bundles, OG image size, total `dist` size, no sourcemaps, Inter-only/`display=swap`/preconnect, prerender size. `llms.txt` + visible FAQ/HowTo/definitions/matrix consistency across home/about/converter.
- [x] 8.5 Vercel deployment hardening + CI: root `vercel.json` (frontend `dist`, private routes → `shell.html`, `/api/:path*` → `/api`, catch-all → `index.html`); a single `api/index.js` entry reuses the Express app; `VITE_API_URL` documented; `/tmp/fazal-storage` on Vercel; `trust proxy`; secure/sameSite=None cookies + MongoStore in production. Mock Google/admin/re-auth flows now return 503 (`AUTH_NOT_CONFIGURED` / `ADMIN_AUTH_NOT_CONFIGURED`) when `NODE_ENV=production`. `.github/workflows/ci.yml` runs `npm ci` → frontend build → `npm test` on Node 20 and 22.
- [x] 8.6 Verification: `npm run build --workspace=frontend` passes (prerender emits `index.html`, `about/`, `converter/`, `shell.html`). Full suite: **19 files / 184 tests pass**. Live communication confirmed: backend `http://localhost:5000/api/health` → 200 and the user's Vite proxy `http://localhost:5173/api/health` → 200 (same-origin `/api` contract also covered by tests).
- Deviations to review: automated cross-viewport/E2E browser runs are intentionally excluded — QA is artifact-level (prerendered HTML, built CSS, source JSX) plus real HTTP server tests, because Playwright/axe/Lighthouse are not installed and new dependencies were not permitted. **Vercel serverless caveat:** `jobManager` jobs and `/tmp` uploads are per-invocation and `express-session` falls back to MemoryStore unless `MONGODB_URI` is set, so multi-invocation conversions need a persistent job/file store (Mongo-backed jobs + R2) or the consent-gated browser engine before heavy production traffic. Admin suspension/settings/ledger are also in-memory in dev.

---

## Known Dev-Mode Facts

- Backend runs with in-memory session store and simulated R2 when `MONGODB_URI` / R2 creds are unset.
- **Production boot guard (P0.1):** `server.js` and `api/index.js` call `assertBootEnvironment()`. With `NODE_ENV=production`, any missing/placeholder value among `MONGODB_URI`, `SESSION_SECRET`, `GOOGLE_CLIENT_ID/SECRET/CALLBACK_URL`, `ADMIN_EMAIL/PASSWORD_HASH`, `R2_ACCOUNT_ID/ACCESS_KEY_ID/SECRET_ACCESS_KEY/BUCKET_NAME/PUBLIC_DOMAIN` aborts startup with a list of key names (never values). Importing `backend/src/app.js` directly (tests) bypasses the guard on purpose. All 12 keys must exist in Vercel before the next production deploy.
- Mock Google login active when `GOOGLE_CLIENT_ID` is unset/placeholder; session user id `mock_mongo_user_id`.
- Converter uses real APIs end to end. Registered-user conversion history, file metadata, and account records persist in MongoDB; live job progress, JSON output payloads, and guest jobs remain in memory, so a backend restart drops active polling (stored completed records are still listed and file outputs remain downloadable from the temp vault path).
- Admin console (dashboard, users, user detail, conversions, failures, conversion detail, system storage) reads MongoDB when connected and merges live in-memory jobs (guests/non-ObjectId owners are memory-only). Suspend/reactivate/delete mutate the `users` collection; admin delete is a soft-delete tombstone with conversions + file rows removed. Settings, maintenance state, admin lockout, and the security ledger still live in `adminStore` and reset on restart until the P7 audit chunk.
- **Capacity limits (P1.5):** `MAX_SAVED_RECORDS = 10` and the 1 GB combined quota are enforced only for real registered accounts (user id is a Mongo ObjectId). Mock/dev login (`mock_mongo_user_id`) and guests are never gated. Converter POST `/jobs` and retry evaluate capacity before anything permanent; the job still runs with `saved:false`, but no `conversions` row, vault entry, or `files` row is created, and the 202 body carries `capacity: { saved, reason, message, historyCount, historyLimit, usedBytes, quotaBytes }`. Output registration is skipped when the output would exceed the quota. Nothing is auto-deleted; `GET /api/jobs` stats + `/api/account` include `historyLimit`.
- User's own Vite dev server runs on port 5173 — reuse it, never kill it.
- Backend `node --watch` restarts intermittently (OneDrive file touches); each restart wipes MemoryStore sessions, so `/api/jobs` can return 401 (or 500 via Vite proxy mid-restart). App degrades gracefully with an error toast. Re-login fixes it; not a code bug.
- Qoder in-app browser MCP target froze permanently on the old TanStack loop and never recovered (navigate/evaluate/screenshot all time out). Working verification channel: headless Chrome with `--remote-debugging-port=9222` (background task) + Node 24 built-in WebSocket CDP client in `.tmp-cdp/driver.mjs`. Run scripts with `node .tmp-cdp/<script>.mjs` from repo root. `.tmp-chrome-profile/` is its scratch profile.
- `npm run build --workspace=frontend` now runs the client build, an SSR bundle (`frontend/dist-ssr/`), and `scripts/prerender.mjs`. `vite preview` applies SPA fallback and hides the `/about` + `/converter` prerendered files; verify with a filesystem-first static server or check `dist/about/index.html` directly. SPA-only routes (`/history`, `/login`, `/account`, `/admin`) are served the prerendered home document on static hosts, then `SeoManager` applies `noindex` on load; `robots.txt` disallows those paths.
- Default canonical origin is `https://fazaldataconverter.com`; set `VITE_SITE_URL` at build time to override canonical, OG, and JSON-LD URLs.
- Tailwind config edits are NOT picked up by the already-running Vite server (it caches the config; restarting would kill the user's server). Put new keyframes/utilities in `frontend/src/index.css` instead; same output in build.
- `backdrop-filter` (e.g. Navbar `backdrop-blur-md`) makes that ancestor a containing block for `position: fixed` descendants. Viewport overlays rendered inside the header must be portaled to `document.body` (mobile drawer does this).
- Tests live only in root `tests/`. Run all with `npm test` (delegates to the frontend workspace's Vitest + `tests/vitest.config.js`); backend-only with `npm test --workspace=backend`; watch with `npm run test:watch`. `tests/vitest.config.js` resolves `supertest`/`exceljs`/`express`/`bcrypt` from the workspaces via `createRequire` (deps are installed per-workspace, not hoisted), and enables Vitest globals. Files run sequentially because suites share in-memory singletons and bind ports.
- Root `npm run build` builds the frontend only (`node src/server.js` needs no build); Vercel runs `npm run build --workspace=frontend`.
- Vercel: root project serves the frontend and `/api/*` functions from `api/` (single entry `api/index.js`; nested paths routed by the `/api/:path*` rewrite). Production requires real `GOOGLE_CLIENT_ID`, `ADMIN_EMAIL` + bcrypt `ADMIN_PASSWORD_HASH`, `MONGODB_URI` (sessions), and `CORS_ORIGIN` including `https://fazaldataconverter.vercel.app` — otherwise mock sign-in returns 503 by design and same-origin POSTs are rejected by the CORS allowlist. Temp files go to `/tmp/fazal-storage`.
- Vercel routing facts (verified against the live deployment): static files win over `rewrites`; `/api/index` reaches a function but nested paths such as `/api/health` do not, because a `[...path].js` rest-segment is a Next.js convention, not a catch-all in a plain `api/` folder. Root `vercel.json` therefore adds `{ "source": "/api/:path*", "destination": "/api" }` before the SPA fallbacks so every Express route reaches `api/index.js` with its original path. Root `package.json` is `"type": "module"` so Vercel loads the ESM entry natively instead of compiling it to CommonJS.
- Multi-device sessions: sign-in stamps `sid`/device/IP/last-seen into the express-session; `GET /api/account/sessions` reads the user's sessions back through `req.sessionStore.all()` (MemoryStore in dev, MongoStore in production), `DELETE /api/account/sessions/:sid` and `POST /api/account/sessions/revoke-others` destroy them (the current session must use `/api/auth/logout`), and account self-deletion revokes all other sessions.
- Production Google sign-in uses the OAuth 2.0 redirect flow: `GET /api/auth/google` stores a state token in the session and redirects to Google consent; `GET /api/auth/google/callback` validates state, exchanges the code, verifies the ID token, reuses the same user upsert/session path, then returns to `/login?auth=success&returnTo=...` (errors return `/login?auth_error=...`). Requires `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` and a registered redirect URI (`GOOGLE_CALLBACK_URL` or `<api-origin>/api/auth/google/callback`); set `VITE_GOOGLE_CLIENT_ID` so the frontend uses the redirect flow instead of the dev mock.
- `.github/workflows/ci.yml` runs on push to `main`/`fazal` and on PRs (Node 20 + 22): install, frontend build, `npm test`. Vercel deploys from the same GitHub repo independently of CI.
- Lockfiles were generated on Windows and list only win32 native optional packages (npm/cli#4828), so Linux builds (Vercel + CI) install with `npm install --package-lock=false --include=dev` to resolve `@rollup/rollup-linux-x64-gnu` / `@esbuild/linux-x64` fresh. `--include=dev` is required because Vercel installs with `NODE_ENV=production`, which otherwise skips Vite. Long-term fix: regenerate `package-lock.json` on Linux and commit it, then remove the override.
- Vercel's npm (v12+) blocks dependency install scripts by default; root `package.json` has `allowScripts: { "bcrypt": true }` so bcrypt's native build is approved, and `installCommand` ends with `npm rebuild bcrypt` because approval alone does not build an already-blocked install. Do NOT add `NODE_ENV` as a Vercel project env var — it is set automatically and breaks dev-dependency installation. Missing bcrypt bindings make every API invocation fail with `FUNCTION_INVOCATION_FAILED`, since `bcrypt` is imported at module scope in `auth.routes.js`.

---

## Handover Notes for Next Agent

- **Owner working rules (2026-12-02, in force until Phase 9 completes):** no hallucination (verify against code/docs, never invent status); do not lose context (persist progress in this file); break every big task into small chunks and work one chunk at a time; no retry loops (diagnose after two failures, then ask); code quality per `RULES.md`; after every chunk: implement → test → update `STATE.md` → report.
- **Source of Truth:** Read `PRD.md`, `TRD.md`, and `RULES.md` before coding.
- **Strict Guardrails:** No Git execution, no DB drop, no file deletion without permission, Inter font only, 50 MB cap, no macro/script execution, no new dependencies without approval.
- **Rule:** Only work on ONE subtask at a time. After completion, mark `[x]` here and test before proceeding.
- **Verification:** Prefer the headless Chrome CDP channel (see Known Dev-Mode Facts); the in-app browser MCP is unreliable. Reuse `.tmp-cdp/driver.mjs`; screenshots land in `.tmp-cdp/shots/`.