// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, DestroyRef, ElementRef, inject, input, output, PLATFORM_ID, signal, Signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { GROUP_ALL_ACTIVITY_PAGE_SIZE } from '@lfx-one/shared/constants';
import { ActivityFeedItem, Committee, GroupActivityRow, PastMeeting } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { EMPTY, Observable, of, switchMap } from 'rxjs';

import { toGroupActivityRows, toVisibleActivityItems } from '../../utils/group-activity.util';
import { GroupActivityTimelineComponent } from '../group-activity-timeline/group-activity-timeline.component';

/** Body of the All activity drawer: loads the feed 20 rows at a time as the end of the list scrolls into view. */
@Component({
  selector: 'lfx-group-all-activity',
  imports: [GroupActivityTimelineComponent, UiButtonComponent, UiSpinnerComponent],
  templateUrl: './group-all-activity.component.html',
})
export class GroupAllActivityComponent {
  private readonly committeeService = inject(CommitteeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  public readonly committee = input.required<Committee>();
  public readonly visitor = input<boolean>(false);
  public readonly pastMeetingsById = input<ReadonlyMap<string, PastMeeting>>(new Map());
  public readonly itemSelected = output<ActivityFeedItem>();

  protected readonly items = signal<ActivityFeedItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly done = signal(false);
  protected readonly rows: Signal<GroupActivityRow[]> = computed(() => toGroupActivityRows(this.items(), this.pastMeetingsById()));

  /** Rendered only while idle, so each load re-creates it and a still-visible end of list loads again. */
  private readonly sentinel = viewChild<ElementRef<HTMLElement>>('sentinel');
  private nextToken: string | undefined;

  public constructor() {
    if (!this.isBrowser) return;
    toObservable(this.sentinel)
      .pipe(
        switchMap((sentinel) =>
          sentinel
            ? new Observable<void>((subscriber) => {
                const observer = new IntersectionObserver((entries) => {
                  if (entries.some((entry) => entry.isIntersecting)) subscriber.next();
                });
                observer.observe(sentinel.nativeElement);
                return () => observer.disconnect();
              })
            : EMPTY
        ),
        takeUntilDestroyed()
      )
      .subscribe(() => this.loadMore());
  }

  protected retry(): void {
    this.failed.set(false);
  }

  private loadMore(): void {
    if (this.loading() || this.done() || this.failed()) return;
    this.loading.set(true);
    this.fetchVisible(this.nextToken)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ items, token }) => {
          this.items.update((current) => [...current, ...items]);
          this.nextToken = token;
          this.done.set(!token);
          this.loading.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }

  /** Skips pages a visitor can see nothing on, so the list never stalls on an empty page. */
  private fetchVisible(token: string | undefined): Observable<{ items: ActivityFeedItem[]; token: string | undefined }> {
    const committee = this.committee();
    return this.committeeService.getCommitteeActivityPage(committee.uid, GROUP_ALL_ACTIVITY_PAGE_SIZE, token).pipe(
      switchMap((page) => {
        const items = toVisibleActivityItems(page.data, committee, this.visitor());
        return !items.length && page.page_token ? this.fetchVisible(page.page_token) : of({ items, token: page.page_token });
      })
    );
  }
}
