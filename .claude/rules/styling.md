---
description: Styling and brand-color rules — lfxColors scales, Tailwind config, no hard-coded hex
paths:
  - '**/*.html'
  - '**/*.scss'
  - '**/*.component.ts'
---

# Styling

## Brand colors

Brand palette lives in `@linuxfoundation/lfx-ui-core`, exported via `packages/shared/src/constants/colors.constants.ts` as `lfxColors`. Tailwind picks scales up automatically via `apps/lfx-one/tailwind.config.js` (there is no root-level Tailwind config). That config is plain JS loaded by Tailwind through jiti's Node/`exports`-map resolution, so the `@lfx-one/shared/*` tsconfig alias does not apply there — it must import shared constants via the deep `@lfx-one/shared/src/...` source subpath (the public entrypoint would read a stale/missing built `dist/` on dev machines), and it is the sole consumer of the package's `"./src/*"` export (guarded by `src/server/tailwind-config.spec.ts`).

Available scales:

- `blue` — primary
- `gray` — neutral
- `emerald` — success
- `red` — error
- `amber` — warning
- `violet` — accent

**Never hard-code hex values.** Reference scale names so brand updates propagate without code changes.

## Layout primitives

- Use `flex + flex-col + gap-*` for vertical stacking, never `space-y-*`
- Never nest ternary expressions inside templates — extract a computed or pipe instead
- `apps/lfx-one/src/styles.scss` sets `html { font-size: 14px; }`, and `tailwind.config.js` doesn't override this for either `theme.spacing` or `theme.fontSize` (`lfxFontSizes`), so Tailwind's rem-based scale undershoots its px-sounding names in both (`px-3` renders 10.5px not 12px; `text-2xs` renders 8.75px not 10px). Prefer the standard scale, but an arbitrary `[Npx]` value is an accepted deviation when a design calls for an exact pixel size — leave a short comment saying so.
- The Font Awesome kit in `index.html` is `defer`red, so first-paint spinners and other LCP-candidate icons must be pure CSS/Tailwind (not `fa-*`). See `docs/architecture/frontend/styling-system.md` § Icon System.

## Page headers

- Every main lens page (reached from the Me, Foundation, Project or Org sidebar) opens with `<lfx-page-header>` from `shared/components/page-header/`. Never hand-build a page `h1` and description.
- Don't restyle it: no font, size or colour classes for the title, and no top margin above it — `main-layout`'s `py-6` is the page's only top spacing. Leave `mb-6` below it (or a parent `gap-6`).
- Use its slots: `[pageHeaderActions]` for right-side buttons or filters, `[pageHeaderTitleSuffix]` for an inline tag, `[pageHeaderDescription]` (a `<span>`) for description copy with markup.
- Pages opened from a list or an action (detail, create and manage pages) and placeholder pages keep their own headings; a sidebar page that is itself a form still uses the header. Full spec: `docs/architecture/frontend/component-architecture.md` § Page header.
- Exception: Health Metrics (`health-metrics-gate`) builds its own sticky header, because its design sets a different title type (Roboto Slab light at 24px, 12px subtitle) and pins the tab bar inside it.
- Exception: Account & Settings (`account-layout`, behind `PROFILE_REDESIGN_FLAG`) builds its own sticky header with the same type spec, because its grouped left nav pins below the measured header height.
- Exception: the Profile page (`profile-page`, behind `PROFILE_REDESIGN_FLAG`) has no page header: its hero's `h1` is the person's name.
- Exception: the Me lens meetings redesign (`meetings-redesign`, behind `MEETINGS_REDESIGN_FLAG`) and groups redesign (`groups-redesign`, behind `GROUPS_REDESIGN_FLAG`) also build their own sticky headers, for the same type spec and because their fades and tabs bars stick to a measured header height. The votes list redesign (`votes-dashboard` with `redesign` on, behind `VOTES_REDESIGN_FLAG`, on the Me, project and foundation lists) does the same.

## Tailwind, PrimeNG wrappers & uikit

- Tailwind first; reach for custom SCSS only for PrimeNG overrides, complex animations, or pseudo-elements (and the redesigned public profile hero's About markdown, whose `--tw-prose-*` colours it maps to the page theme in a scoped stylesheet, #6091)
- All PrimeNG components are accessed through LFX wrapper components in `shared/components/` — don't reach for raw `<p-*>` components directly in feature module templates if a wrapper exists
- `shared/uikit/` (`lfx-ui-*`) is the PrimeNG-free component library; prefer a uikit component when one covers the need, and never import PrimeNG inside it
- Uikit components style with the LFX UI Library `ui-*` roles (`bg-ui-neutral-50`, `text-ui-accent-700`, `shadow-small`, `rounded-ui-sm`, `h-ui-medium`, `text-label-14`) backed by the `--ui-*` variables in `src/styles/ui-tokens.css` (every variable is `--ui-` prefixed; never define an unprefixed `--spacing-*`/`--font-*` to feed them); feature code outside the uikit keeps using `lfxColors` (`blue`, `gray`, ...), except the public profile (`public-profile`) and the shared `profile-section` components it renders, whose visitor dark theme scopes the `ui-*` roles with `data-theme` (#6091). Never hand-edit `ui-tokens.css`: edit `scripts/ui-tokens/tokens.json` and run `yarn ui:tokens`. Sizes are exact px (the root font is 14px), so don't mix in rem-based `h-*`/`p-*` where the library gives a size. Transitions use `duration-ui-fast|base|slow` and `ease-ui` / `ease-ui-standard`, not arbitrary durations or `cubic-bezier(...)`; keep `prefers-reduced-motion` gating. In component SCSS, declare a keyframe `animation` outside `@media` and set it to `none` under `@media (prefers-reduced-motion: reduce)`: inside `@media`, a production build leaves the keyframe name unscoped and nothing plays. See `shared/uikit/README.md` § Design tokens
