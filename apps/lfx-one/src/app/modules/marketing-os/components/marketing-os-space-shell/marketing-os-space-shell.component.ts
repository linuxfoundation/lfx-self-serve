// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MARKETING_OS_SPACE_CHAT_DOCK_QUERY, MARKETING_OS_SPACE_TABS } from '@lfx-one/shared/constants';
import { MarketingOsPlaybook, MarketingOsSpace, MarketingOsSpaceTab } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';
import { catchError, EMPTY, filter, interval, map, switchMap } from 'rxjs';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';
import { MarketingOsSpaceCalendarComponent } from '../marketing-os-space-calendar/marketing-os-space-calendar.component';
import { MarketingOsSpaceChatComponent } from '../marketing-os-space-chat/marketing-os-space-chat.component';
import { MarketingOsSpaceLibraryComponent } from '../marketing-os-space-library/marketing-os-space-library.component';
import { MarketingOsSpaceOverviewComponent } from '../marketing-os-space-overview/marketing-os-space-overview.component';
import { MarketingOsSpacePeopleComponent } from '../marketing-os-space-people/marketing-os-space-people.component';
import { MarketingOsSpaceTasksComponent } from '../marketing-os-space-tasks/marketing-os-space-tasks.component';

const LIVE_POLL_MS = 15_000;

@Component({
  selector: 'lfx-marketing-os-space-shell',
  imports: [
    RouterLink,
    UiBadgeComponent,
    UiButtonComponent,
    UiSpinnerComponent,
    MarketingOsSpaceChatComponent,
    MarketingOsSpaceOverviewComponent,
    MarketingOsSpaceTasksComponent,
    MarketingOsSpaceCalendarComponent,
    MarketingOsSpaceLibraryComponent,
    MarketingOsSpacePeopleComponent,
  ],
  templateUrl: './marketing-os-space-shell.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsSpaceShellComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(MarketingOsSpacesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private activeSpaceId = '';
  private snapshotRevision = 0;

  protected readonly tabs = MARKETING_OS_SPACE_TABS;
  protected readonly space = signal<MarketingOsSpace | null>(null);
  protected readonly playbooks = signal<readonly MarketingOsPlaybook[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);

  protected readonly activeTab = signal<MarketingOsSpaceTab>('chat');
  protected readonly chatDraft = signal('');
  protected readonly chatRailOpen = signal(true);
  protected readonly wideViewport = signal(false);
  protected readonly highlightedMessageId = signal<string | null>(null);
  protected readonly focusArtifactId = signal<string | null>(null);

  protected readonly showDockedChat = computed(() => this.activeTab() !== 'chat' && this.wideViewport() && this.chatRailOpen());
  protected readonly openTaskCount = computed(() => this.space()?.tasks.filter((t) => t.status !== 'done').length ?? 0);

  public constructor() {
    this.setupViewportWatcher();

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const requestedTab = params.get('tab') as MarketingOsSpaceTab | null;
      if (requestedTab && this.tabs.some((t) => t.id === requestedTab)) {
        this.activeTab.set(requestedTab);
      }
    });

    this.service
      .playbooks()
      .pipe(
        catchError(() => EMPTY),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ playbooks }) => this.playbooks.set(playbooks));

    this.route.paramMap
      .pipe(
        map((params) => params.get('spaceId') ?? ''),
        switchMap((spaceId) => {
          if (spaceId !== this.activeSpaceId) {
            this.activeSpaceId = spaceId;
            this.snapshotRevision += 1;
            this.chatDraft.set('');
            this.highlightedMessageId.set(null);
            this.focusArtifactId.set(null);
            this.space.set(null);
          }
          this.loading.set(true);
          this.failed.set(false);
          if (!spaceId) {
            this.loading.set(false);
            this.failed.set(true);
            return EMPTY;
          }
          const loadRevision = this.snapshotRevision;
          return this.service.get(spaceId).pipe(
            map((space) => ({ space, loadRevision })),
            catchError(() => {
              if (this.activeSpaceId === spaceId) {
                this.loading.set(false);
                this.failed.set(true);
              }
              return EMPTY;
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ space, loadRevision }) => {
        if (space.id !== this.activeSpaceId || loadRevision < this.snapshotRevision) return;
        this.space.set(space);
        this.loading.set(false);
        this.failed.set(false);
      });

    if (this.isBrowser) {
      interval(LIVE_POLL_MS)
        .pipe(
          filter(() => !document.hidden && !!this.activeSpaceId && !this.loading() && !this.failed() && this.service.hasPendingMutations() === 0),
          switchMap(() => {
            const spaceId = this.activeSpaceId;
            const rev = this.snapshotRevision;
            return this.service.get(spaceId).pipe(
              map((space) => ({ space, rev })),
              catchError(() => EMPTY)
            );
          }),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe(({ space, rev }) => {
          if (space.id !== this.activeSpaceId || rev !== this.snapshotRevision || this.service.hasPendingMutations() > 0) return;
          this.space.set(space);
        });
    }
  }

  protected reload(): void {
    const spaceId = this.route.snapshot.paramMap.get('spaceId') ?? '';
    if (!spaceId) return;
    this.activeSpaceId = spaceId;
    const rev = ++this.snapshotRevision;
    this.loading.set(true);
    this.failed.set(false);
    this.service
      .get(spaceId)
      .pipe(
        catchError(() => {
          if (this.activeSpaceId === spaceId) {
            this.loading.set(false);
            this.failed.set(true);
          }
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((space) => {
        if (space.id !== this.activeSpaceId || rev < this.snapshotRevision) return;
        this.space.set(space);
        this.loading.set(false);
        this.failed.set(false);
      });
  }

  protected selectTab(tab: MarketingOsSpaceTab, targetId?: string): void {
    this.activeTab.set(tab);
    if (tab === 'library' && targetId) {
      this.focusArtifactId.set(targetId);
    }
  }

  protected onFocusConsumed(): void {
    this.focusArtifactId.set(null);
  }

  protected onSpaceUpdated(updated: MarketingOsSpace): void {
    if (updated.id !== this.activeSpaceId) return;
    this.snapshotRevision += 1;
    this.space.set(updated);
  }

  protected onJumpToMessage(messageId: string): void {
    this.highlightedMessageId.set(messageId);
    if (!this.showDockedChat()) {
      this.activeTab.set('chat');
    }
    if (this.isBrowser) {
      setTimeout(() => {
        document.getElementById(`space-msg-${messageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
  }

  private setupViewportWatcher(): void {
    if (!this.isBrowser || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(MARKETING_OS_SPACE_CHAT_DOCK_QUERY);
    this.wideViewport.set(media.matches);
    const handler = (event: MediaQueryListEvent) => this.wideViewport.set(event.matches);
    media.addEventListener('change', handler);
    this.destroyRef.onDestroy(() => media.removeEventListener('change', handler));
  }
}
