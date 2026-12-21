// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Component, computed, inject, PLATFORM_ID, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { LF_FOUNDATION_ROOT_SLUG, MARKETING_OS_PILOT_LABEL } from '@lfx-one/shared/constants';
import { MarketingOsPilotAccess } from '@lfx-one/shared/interfaces';
import { MarketingOsPilotService } from '@services/marketing-os-pilot.service';
import { ProjectContextService } from '@services/project-context.service';
import { SkeletonModule } from 'primeng/skeleton';
import { concat, distinctUntilChanged, exhaustMap, filter, fromEvent, Observable, of, switchMap } from 'rxjs';

/**
 * Host page for the Marketing OS Site Health pilot. Marketing OS renders inside a same-origin frame; this page owns the
 * navigation around it and decides whether it may be shown. Leaving the page, changing foundation or losing access all
 * remove the frame, which ends its requests and drops what it had loaded.
 */
@Component({
  selector: 'lfx-site-health',
  imports: [EmptyStateComponent, PageHeaderComponent, SkeletonModule],
  templateUrl: './site-health.component.html',
})
export class SiteHealthComponent {
  private readonly document = inject(DOCUMENT);
  private readonly pilot = inject(MarketingOsPilotService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly projectContext = inject(ProjectContextService);

  protected readonly label = MARKETING_OS_PILOT_LABEL;
  private readonly attempt = signal(0);
  protected readonly access: Signal<MarketingOsPilotAccess> = this.initAccess();

  protected retry(): void {
    this.attempt.update((n) => n + 1);
  }

  /** A full load of this page sends a signed-out visitor through login and back. */
  protected signIn(): void {
    this.document.location.reload();
  }

  private initAccess(): Signal<MarketingOsPilotAccess> {
    const target = computed(() => ({ slug: this.projectContext.selectedFoundation()?.slug, attempt: this.attempt() }), {
      equal: (a, b) => a.slug === b.slug && a.attempt === b.attempt,
    });
    return toSignal(
      toObservable(target).pipe(
        switchMap(({ slug }) => (slug === LF_FOUNDATION_ROOT_SLUG ? this.watchAccess() : of<MarketingOsPilotAccess>('other-project'))),
        distinctUntilChanged()
      ),
      { initialValue: 'checking' }
    );
  }

  /** Checks on opening, then again whenever the tab is shown, so access removed meanwhile takes the frame away. */
  private watchAccess(): Observable<MarketingOsPilotAccess> {
    const checking = of<MarketingOsPilotAccess>('checking');
    if (!isPlatformBrowser(this.platformId)) {
      return checking;
    }
    const rechecks = fromEvent(this.document, 'visibilitychange').pipe(
      filter(() => this.document.visibilityState === 'visible'),
      exhaustMap(() => this.pilot.checkAccess()),
      // A recheck that got no answer says nothing about access, so it must not discard work in an open frame.
      filter((access) => access !== 'unavailable')
    );
    return concat(checking, this.pilot.checkAccess(), rechecks);
  }
}
