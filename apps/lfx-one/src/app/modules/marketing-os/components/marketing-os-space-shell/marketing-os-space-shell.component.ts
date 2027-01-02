// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MARKETING_OS_SPACE_CHAT_DOCK_QUERY, MARKETING_OS_SPACE_TABS } from '@lfx-one/shared/constants';
import { MarketingOsPlaybook, MarketingOsSpace, MarketingOsSpaceTab } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';
import { catchError, EMPTY, switchMap } from 'rxjs';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';
import { MarketingOsSpaceCalendarComponent } from '../marketing-os-space-calendar/marketing-os-space-calendar.component';
import { MarketingOsSpaceChatComponent } from '../marketing-os-space-chat/marketing-os-space-chat.component';
import { MarketingOsSpaceLibraryComponent } from '../marketing-os-space-library/marketing-os-space-library.component';
import { MarketingOsSpaceOverviewComponent } from '../marketing-os-space-overview/marketing-os-space-overview.component';
import { MarketingOsSpacePeopleComponent } from '../marketing-os-space-people/marketing-os-space-people.component';
import { MarketingOsSpaceTasksComponent } from '../marketing-os-space-tasks/marketing-os-space-tasks.component';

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
    const initialTab = this.route.snapshot.queryParamMap.get('tab') as MarketingOsSpaceTab | null;
    if (initialTab && this.tabs.some((t) => t.id === initialTab)) {
      this.activeTab.set(initialTab);
    }

    this.service
      .playbooks()
      .pipe(
        catchError(() => EMPTY),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ playbooks }) => this.playbooks.set(playbooks));

    this.route.paramMap
      .pipe(
        switchMap((params) => {
          const spaceId = params.get('spaceId') ?? '';
          this.loading.set(true);
          this.failed.set(false);
          return this.service.get(spaceId);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (space) => {
          this.space.set(space);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.failed.set(true);
        },
      });
  }

  protected reload(): void {
    const spaceId = this.route.snapshot.paramMap.get('spaceId') ?? '';
    if (!spaceId) return;
    this.loading.set(true);
    this.failed.set(false);
    this.service
      .get(spaceId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (space) => {
          this.space.set(space);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.failed.set(true);
        },
      });
  }

  protected selectTab(tab: MarketingOsSpaceTab, targetId?: string): void {
    this.activeTab.set(tab);
    if (tab === 'library' && targetId) {
      this.focusArtifactId.set(targetId);
    }
  }

  protected onSpaceUpdated(updated: MarketingOsSpace): void {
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
