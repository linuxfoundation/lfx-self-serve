<!-- Copyright The Linux Foundation and each contributor to LFX. -->
<!-- SPDX-License-Identifier: MIT -->

# Drawer Component Pattern

## Overview

Drawer components provide detail panels that slide in from the right side of the screen. They are used extensively in the dashboards module for drill-down views that display charts, lists, and summary data.

All drawer components follow a consistent pattern built on PrimeNG's `p-drawer` with Angular signals for state management.

> **New drawers:** use the uikit `UiDrawerService` with an `lfx-ui-drawer` layout (`apps/lfx-one/src/app/shared/uikit/drawer/`) instead of PrimeNG's `p-drawer`. It is built on the uikit modal, so focus trap, focus return, scroll lock, Escape and `canClose` are handled for you. The PrimeNG pattern below describes the existing drawers.

## Visibility Management

Drawers use `model<boolean>(false)` for two-way binding with the parent component:

```typescript
// In the drawer component
public readonly visible = model<boolean>(false);

// In the parent template
<lfx-my-drawer [(visible)]="drawerVisible"></lfx-my-drawer>
```

The `model()` approach is preferred over split `[visible]` + `(visibleChange)` bindings. It provides cleaner syntax and aligns with Angular 20's recommended patterns.

### Close Handler

```typescript
protected onClose(): void {
  this.visible.set(false);
}
```

## Lazy Data Loading

Drawers load data only when opened, not on component initialization. This is achieved by converting the `visible` model signal to an observable and reacting to changes:

```typescript
private readonly drawerLoading = signal(false);

private initDrawerData(): Signal<DrawerData> {
  const defaultValue = { monthly: DEFAULT_MONTHLY, distribution: DEFAULT_DISTRIBUTION };

  return toSignal(
    toObservable(this.visible).pipe(
      skip(1), // Skip the initial false value
      switchMap((isVisible) => {
        if (!isVisible) {
          this.drawerLoading.set(false);
          return of(defaultValue);
        }

        this.drawerLoading.set(true);
        const accountId = this.accountContextService.selectedAccount().accountId;

        if (!accountId) {
          this.drawerLoading.set(false);
          return of(defaultValue);
        }

        return this.analyticsService.getData(accountId).pipe(
          tap(() => this.drawerLoading.set(false)),
          catchError(() => {
            this.drawerLoading.set(false);
            return of(defaultValue);
          })
        );
      })
    ),
    { initialValue: defaultValue }
  );
}
```

**Key details:**

- `skip(1)` prevents an API call on component initialization (skips the initial `false`)
- `switchMap` cancels in-flight requests if the drawer opens/closes rapidly
- Error handling returns sensible defaults rather than throwing
- A `WritableSignal<boolean>` tracks loading state

## Parallel API Calls with forkJoin

When a drawer needs data from multiple endpoints, use `forkJoin` inside the `switchMap`:

```typescript
return forkJoin({
  monthly: this.analyticsService.getMonthlyData(accountId, slug),
  distribution: this.analyticsService.getDistribution(accountId, slug),
  keyMembers: this.analyticsService.getKeyMembers(accountId, slug),
}).pipe(
  tap(() => this.drawerLoading.set(false)),
  catchError(() => {
    this.drawerLoading.set(false);
    return of(defaultValue);
  })
);
```

All requests execute in parallel. A single `catchError` handles failure from any request.

## Chart Integration

Chart data is derived from the loaded data using computed signals:

```typescript
// Extract specific data from the combined response
protected readonly monthlyData = computed(() => this.drawerData().monthly);
protected readonly hasData = computed(() => this.monthlyData().data.length > 0);

// Transform into Chart.js format
protected readonly chartData: Signal<ChartData<'line'>> = this.initChartData();

private initChartData(): Signal<ChartData<'line'>> {
  return computed(() => {
    const { monthlyData, monthlyLabels } = this.monthlyData();
    return {
      labels: monthlyLabels,
      datasets: [
        {
          data: monthlyData,
          borderColor: lfxColors.blue[500],
          backgroundColor: hexToRgba(lfxColors.blue[400], 0.2),
          fill: true,
        },
      ],
    };
  });
}
```

Chart options are static objects (not signals) defined as `protected readonly` class properties.

## Input-Based Drawers

Some drawers receive data via inputs rather than fetching it. These skip the lazy loading pattern:

```typescript
export class OrgDependencyDrawerComponent {
  public readonly visible = model<boolean>(false);
  public readonly summaryData = input<BusFactorResponse>(DEFAULT_VALUE);

  protected readonly chartData: Signal<ChartData<'bar'>> = this.initChartData();

  private initChartData(): Signal<ChartData<'bar'>> {
    return computed(() => {
      const { topCompaniesCount, topCompaniesPercentage } = this.summaryData();
      return {
        labels: [`${topCompaniesCount} Orgs (${topCompaniesPercentage}%)`],
        datasets: [{ data: [topCompaniesPercentage], backgroundColor: lfxColors.blue[500] }],
      };
    });
  }
}
```

## Template Structure

### Standard Layout

```html
<p-drawer
  [(visible)]="visible"
  position="right"
  [modal]="true"
  [showCloseIcon]="false"
  styleClass="xl:w-[45%] lg:w-[55%] md:w-[70%] sm:w-[90%] w-full"
  data-testid="my-drawer">
  <!-- Header -->
  <ng-template #header>
    <div class="flex items-start justify-between gap-4 w-full">
      <div class="flex flex-col gap-1 flex-1">
        <h2 class="text-lg font-semibold text-gray-900">Drawer Title</h2>
        <p class="text-sm text-gray-500">Subtitle text</p>
      </div>
      <button
        type="button"
        (click)="onClose()"
        class="p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-md transition-colors flex-shrink-0"
        aria-label="Close panel">
        <i class="fa-light fa-xmark text-xl"></i>
      </button>
    </div>
  </ng-template>

  <!-- Content Sections -->
  <div class="flex flex-col gap-6 pb-2">
    <!-- Section with chart -->
    <div class="flex flex-col gap-3">
      <div class="flex flex-col gap-1">
        <h3 class="text-sm font-medium text-gray-900">Section Title</h3>
        <p class="text-xs text-gray-500">Description</p>
      </div>

      @if (drawerLoading()) {
      <div class="flex items-center justify-center py-12">
        <i class="fa-light fa-spinner-third fa-spin text-2xl text-gray-400"></i>
      </div>
      } @else if (hasData()) {
      <div class="h-[240px]">
        <lfx-chart type="line" [data]="chartData()" [options]="chartOptions" height="100%"> </lfx-chart>
      </div>
      } @else {
      <div class="text-center py-8 border border-slate-200 rounded-lg">
        <i class="fa-light fa-eyes text-3xl text-gray-400 mb-2 block"></i>
        <p class="text-sm text-gray-500">No data available</p>
      </div>
      }
    </div>

    <!-- Insights Handoff Footer -->
    <lfx-insights-handoff-section
      title="Looking for detailed metrics?"
      description="Detailed breakdowns available in the Organization Dashboard."
      link="https://insights.linuxfoundation.org"
      buttonLabel="View Organization Dashboard">
    </lfx-insights-handoff-section>
  </div>
</p-drawer>
```

### Key Template Conventions

- **Responsive width**: `xl:w-[45%] lg:w-[55%] md:w-[70%] sm:w-[90%] w-full`
- **Header**: Uses `ng-template #header` for PrimeNG drawer customization
- **Content spacing**: `flex flex-col gap-6` between sections
- **Loading spinner**: `fa-light fa-spinner-third fa-spin`
- **Empty state**: Icon + descriptive text in a bordered container
- **Test IDs**: `data-testid` on the drawer and key sections
- **Sticky footer**: `ng-template #footer` for actions that must stay visible while the body scrolls, with `[pt]="{ footer: { class: 'border-t border-gray-200' } }"` for the divider. The template must stay statically declared (PrimeNG resolves it through a ContentChild query) — hide it with a `pt` class when it has nothing to show, not with an `@if` around the template.
- **Phone sheet and touch targets**: add `max-sm:h-dvh` to the width chain so the drawer is a full-height sheet below `sm` (the chain already makes it full width), and pin actions in `#footer` with `pb-[env(safe-area-inset-bottom)]`. Controls a voter taps need 44px; write it as `min-h-[44px]`/`min-w-[44px]` because the 14px html root makes `min-h-11` render about 38px. A bracketed class can't use the `[class.x]` binding syntax, so bind `[class]` instead. Surfaces that swap layout structurally (e.g. `votes-table` cards, `vote-ballot-inline`) use `injectIsMobileViewport()` from `@shared/utils/mobile-viewport.util`, which stays `false` through the first render and follows `VOTES_MOBILE_MEDIA_QUERY` only after `afterNextRender`, so the first client render matches the server HTML (reading the viewport up front causes an NG0500 hydration mismatch on phones). Keep keyboard focus order equal to the phone layout by ordering the DOM (Submit before Cancel) and reversing the row at `sm`, not with CSS `order`; the vote cast drawer is CSS-only.
- **Dialog semantics**: `p-drawer` announces as an unnamed `complementary` landmark even with a mask, and never moves focus in. A modal drawer sets `[pt]="{ root: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': '<title id>' } }"`, focuses its title (`tabindex="-1"`) from `(onShow)`, and hands focus back to the trigger on close. PrimeNG only emits `(onHide)` for its own Escape/mask close, never for a programmatic `visible.set(false)`, so the restore hook follows how the drawer closes: `group-seat-holders-drawer` restores from `(onHide)` and deliberately skips programmatic closes (an org switch closes it and its trigger is gone by then); a drawer whose own close button is programmatic subscribes to `toObservable(visible)` filtered to `false` (a subscription, not an `effect()`, per the frontend checklist) so it still hands focus back.
- **Support launcher**: import `DrawerOverlayDirective` (`@shared/directives/drawer-overlay.directive`) alongside `DrawerModule` in every component that renders a `<p-drawer>`. It attaches by element selector, so a component that omits it leaves Intercom's desktop bubble over the drawer's footer (#5676). The directive registers the open drawer with `OverlayStateService`, and `AppComponent` hides the bubble while anything is registered. Uikit drawers and modals register automatically through `UiModalService.open`; any other overlay (an inline `<p-dialog>`, a custom fixed modal) calls `OverlayStateService.register`/`unregister` itself. A spec that stubs `DrawerModule` removes the directive too, because it injects PrimeNG's `Drawer`.

## List Display

For member lists or item lists inside drawers, use `@for` with track:

```html
@for (member of keyMembersData().members; track member.userId; let last = $last) {
<div
  class="flex items-center justify-between gap-3 px-4 py-3"
  [class.border-b]="!last"
  [class.border-slate-200]="!last"
  [attr.data-testid]="'drawer-member-' + member.userId">
  <!-- Content -->
</div>
}
```

Use `let last = $last` to conditionally render borders between items.

## Component Structure Order

Drawer components follow the standard component organization:

1. Private injections (`inject()`)
2. Model signals (`model<boolean>(false)`)
3. Inputs (`input<T>()`)
4. WritableSignals (`signal()`)
5. Chart options (static `protected readonly` objects)
6. Computed signals and data loading signals
7. Protected methods (`onClose()`)
8. Private initializer functions (`initDrawerData()`, `initChartData()`)

## Opening a Drawer From a Query Param

Two shapes exist for landing a user inside a drawer from a URL:

- **URL-synced** — the drawer's open/closed state mirrors a query param for as long as it is open, and closing it clears the param. The My Newsletters reader drawer used this shape with `?issue=` until #4979 replaced it with the reader permalink page; its old links now redirect there. Use it when the drawer is a destination worth bookmarking or sharing.
- **Consumed once** — the param is a one-shot instruction: open this thing on arrival, then forget it. Use it when the drawer is one of many over a shared surface and a stale URL would misrepresent the page. (The formation item drawer that used `?item=` was retired with the checklist in #7028; the rules below stay as the pattern.)

The consumed-once shape has four rules:

1. **Browser only.** Guard with `isPlatformBrowser`; the server render never opens a modal or rewrites the URL (a server-side `router.navigate` risks an NG0500 hydration mismatch).
2. **Read once, at mount.** The value is navigation intent, not reactive state: read it from the route snapshot in the constructor. A fresh navigation to the page creates a fresh component and a fresh read.
3. **Wait for the first terminal state, then strip in place.** Act on the first `ready` / `no-template` / `no-items` state, then `router.navigate([], { queryParams: { <param>: null }, queryParamsHandling: 'merge', replaceUrl: true })`. Once-only becomes structural: a refresh, Back or a post-mutation reload cannot re-trigger it, and the URL never claims something is open when it isn't. The `error` state is deliberately not terminal, so an in-page Retry can still honour the link.
4. **Fail quietly, never echo.** An unknown value (a stale link) opens nothing and is still stripped; the caller-controlled text is never rendered or logged.

## Insights Handoff & Deep-Linking

Several analytics drawers expose an "Open in LFX Insights" CTA that links out to the Insights app with the current foundation or project pre-selected. The URL is **lens-aware** — it resolves to a collection page in Foundation lens and a project page in Project lens. This branching lives in one helper so every drawer handoff stays consistent.

### `buildLensAwareInsightsUrl` (`packages/shared/src/utils/insights.utils.ts`)

```typescript
buildLensAwareInsightsUrl(
  slug: string | null | undefined,
  isFoundationContext: boolean,
  opts?: { projectSubPath?: string; projectParams?: Record<string, string | undefined> }
): string
```

- Foundation context → `/collection/details/{slug}`
- Project context → `/project/{slug}[/{projectSubPath}][?projectParams]`
- Missing slug → falls back to the Insights root so the CTA never renders as broken.

Widget-specific params (`contributors-leaderboard`, `organization-dependency`, etc.) are passed via `projectParams` — the underlying `buildInsightsUrl(path, params?)` helper URL-encodes path segments and filters undefined/empty params.

### Pattern in a drawer component

```typescript
// apps/lfx-one/src/app/modules/dashboards/components/active-contributors-drawer/active-contributors-drawer.component.ts (sketch)
private readonly projectContextService = inject(ProjectContextService);

protected readonly insightsUrl: Signal<string> = computed(() =>
  buildLensAwareInsightsUrl(
    this.projectContextService.activeContext()?.slug,
    this.projectContextService.isFoundationContext(),
    {
      projectSubPath: 'contributors',
      projectParams: { timeRange: 'alltime', widget: 'contributors-leaderboard' },
    }
  )
);
```

The template wires the signal into the handoff component:

```html
<lfx-insights-handoff-section [link]="insightsUrl()" />
```

Because `insightsUrl` is a computed signal, the URL re-evaluates automatically when the user switches lens or selects a different foundation/project. Centralizing the foundation-vs-project branching means drawers don't re-implement URL logic and stay in sync if the Insights URL map ever changes.

## Common Utilities

- `hexToRgba(color, alpha)` — Converts hex colors to RGBA for chart transparency
- `wrapLabel(text, maxLength)` — Wraps long labels for chart axes
- `lfxColors` — Color palette from `@lfx-one/shared/constants`
- `buildInsightsUrl(path, params?)` / `buildLensAwareInsightsUrl(slug, isFoundationContext, opts?)` — Insights handoff URL builders

## RxJS Operators Used

| Operator         | Purpose                                              |
| ---------------- | ---------------------------------------------------- |
| `toObservable()` | Convert signal to observable for reactive pipeline   |
| `toSignal()`     | Convert observable back to signal with initial value |
| `skip(1)`        | Skip initial emission to prevent load on init        |
| `switchMap()`    | Cancel previous request on new trigger               |
| `forkJoin()`     | Execute parallel requests                            |
| `tap()`          | Side effects (update loading state)                  |
| `catchError()`   | Return defaults on error                             |
| `of()`           | Emit default/fallback values                         |
