// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LowerCasePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { TagComponent } from '@components/tag/tag.component';
import {
  COMMITTEE_LABEL,
  MAILING_LIST_AUDIENCE_ACCESS_LABELS,
  MAILING_LIST_LABEL,
  MAILING_LIST_MEMBER_LABEL,
  MAILING_LIST_TYPE_LABELS,
  MAILING_LIST_VISIBILITY_LABELS,
} from '@lfx-one/shared/constants';
import { MailingListAudienceAccess } from '@lfx-one/shared/enums';
import { CommitteeReference, GroupLinkState, GroupsIOMailingList, MailingListGroupLink } from '@lfx-one/shared/interfaces';
import {
  getMailingListGroupLinks,
  getMailingListCommands,
  getMailingListEmail,
  getMailingListGroupsIoUrl,
  getMailingListLinkQueryParams,
} from '@lfx-one/shared/utils';
import { MailingListVisibilitySeverityPipe } from '@pipes/mailing-list-visibility-severity.pipe';
import { StripHtmlPipe } from '@pipes/strip-html.pipe';
import { LensService } from '@services/lens.service';
import { MailingListService } from '@services/mailing-list.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { TooltipModule } from 'primeng/tooltip';
import { BehaviorSubject, catchError, combineLatest, of, switchMap, tap } from 'rxjs';

import { syncEntityProjectContext } from '@shared/utils/entity-project-context.util';
import { bindLfxDocumentTitle } from '@shared/utils/document-title.util';
import { restoreMeLensOnBrowserBack } from '@shared/utils/restore-me-lens.util';

import { MailingListDocumentsComponent } from '../components/mailing-list-documents/mailing-list-documents.component';
import { MailingListMembersComponent } from '../components/mailing-list-members/mailing-list-members.component';
import { MailingListSyncSettingsComponent } from '../components/mailing-list-sync-settings/mailing-list-sync-settings.component';

@Component({
  selector: 'lfx-mailing-list-view',
  imports: [
    CardComponent,
    ButtonComponent,
    TagComponent,
    LowerCasePipe,
    RouterLink,
    MailingListVisibilitySeverityPipe,
    StripHtmlPipe,
    MailingListDocumentsComponent,
    MailingListMembersComponent,
    MailingListSyncSettingsComponent,
    TooltipModule,
  ],
  templateUrl: './mailing-list-view.component.html',
  styleUrl: './mailing-list-view.component.scss',
})
export class MailingListViewComponent {
  // Private injections
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly mailingListService = inject(MailingListService);
  private readonly messageService = inject(MessageService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly lensService = inject(LensService);
  private readonly destroyRef = inject(DestroyRef);

  /** Member, document and sync apply writes are refused while impersonating, so the page says why they are disabled (#7900). */
  protected readonly impersonating = inject(UserService).impersonating;

  // Back-navigation label injected from router state at navigation time
  private readonly navBackLabel: string | null = this.router.getCurrentNavigation()?.extras?.state?.['backLabel'] ?? null;

  // True when the user arrived from the Me lens My Mailing Lists page — drives the context-transition notice
  protected readonly fromMeLens: boolean = this.router.getCurrentNavigation()?.extras?.state?.['fromMeLens'] === true;

  // Protected constants
  protected readonly mailingListLabel = MAILING_LIST_LABEL;
  protected readonly memberLabel = MAILING_LIST_MEMBER_LABEL;
  protected readonly committeeLabel = COMMITTEE_LABEL;
  protected readonly typeLabels = MAILING_LIST_TYPE_LABELS;
  protected readonly audienceAccessLabels = MAILING_LIST_AUDIENCE_ACCESS_LABELS;
  protected readonly visibilityLabels = MAILING_LIST_VISIBILITY_LABELS;

  // Simple WritableSignals
  public loading = signal<boolean>(true);
  public error = signal<boolean>(false);
  public refresh = new BehaviorSubject<void>(undefined);

  // Holds a sync-settings save result between the moment the child component emits it and the next
  // real navigation — lets the view reflect a just-saved `sync_mode` immediately instead of racing
  // the query index's eventual-consistency window via a `getMailingList()` refetch (#4880 review).
  private readonly mailingListOverride = signal<GroupsIOMailingList | null>(null);

  // Complex computed/toSignal signals
  private readonly fetchedMailingList: Signal<GroupsIOMailingList | null> = this.initMailingList();
  public readonly mailingList: Signal<GroupsIOMailingList | null> = computed(() => this.mailingListOverride() ?? this.fetchedMailingList());
  public readonly backLabel: Signal<string> = computed(() => this.navBackLabel ?? this.mailingListLabel.plural);
  public readonly emailAddress: Signal<string> = this.initEmailAddress();
  public readonly memberCount: Signal<number> = this.initMemberCount();
  public readonly linkedCommittees: Signal<CommitteeReference[]> = this.initLinkedCommittees();
  public readonly groupLinks: Signal<MailingListGroupLink[]> = this.initGroupLinks();
  // The group page returns to the mailing lists and restores the Me lens when the user opened this page from there.
  protected readonly groupLinkState: GroupLinkState = { backLabel: this.mailingListLabel.plural, backPath: '/mailing-lists', fromMeLens: this.fromMeLens };
  public readonly postingTypeLabel: Signal<string> = this.initPostingTypeLabel();
  public readonly audienceAccessLabel: Signal<string> = this.initAudienceAccessLabel();
  public readonly visibilityLabel: Signal<string> = this.initVisibilityLabel();
  public readonly groupsIoUrl: Signal<string | null> = this.initGroupsIoUrl();
  public readonly editRoute: Signal<string[]> = this.initEditRoute();
  public readonly editQueryParams: Signal<Record<string, string>> = this.initEditQueryParams();
  public readonly manageGroupsQueryParams: Signal<Record<string, string>> = this.initManageGroupsQueryParams();

  public constructor() {
    // Sync context from the loaded list — a view deep link can land under the wrong tier (flat
    // link redirected by a stale lens); canonicalizeRoute rewrites the URL to the owning tier (GH-1567).
    syncEntityProjectContext(this.mailingList, this.projectContextService, this.router, this.destroyRef, {
      preferEntityKind: true,
      canonicalizeRoute: true,
    });
    restoreMeLensOnBrowserBack(this.router, this.lensService, this.destroyRef, this.fromMeLens, '/mailing-lists');
    bindLfxDocumentTitle(computed(() => this.mailingList()?.title || this.mailingList()?.group_name));
  }

  public refreshData(): void {
    this.refresh.next();
  }

  // Applies a sync-settings save result directly instead of refetching through the query index
  // (#4880 review) — the child already holds the authoritative, just-written resource.
  public applySyncSettingsUpdate(updated: GroupsIOMailingList): void {
    const current = this.mailingList();
    // The `:id` route reuses this component across list-to-list navigation, so a save started on
    // list A can resolve after the route has already moved to list B. Dropping a result whose uid
    // no longer matches the currently displayed list prevents it from overriding B's page (#4880
    // review).
    if (!current || current.uid !== updated.uid) {
      return;
    }
    this.mailingListOverride.set(updated);
  }

  public goBack(): void {
    if (this.fromMeLens) {
      this.lensService.setLens('me');
    }
    this.router.navigate(['/', 'mailing-lists']);
  }

  // Private initializer functions
  private initMailingList(): Signal<GroupsIOMailingList | null> {
    return toSignal(
      combineLatest([this.route.paramMap, this.refresh]).pipe(
        switchMap(([params]) => {
          this.mailingListOverride.set(null);
          const mailingListId = params?.get('id');
          if (!mailingListId) {
            this.loading.set(false);
            this.error.set(true);
            return of(null);
          }

          return this.mailingListService.getMailingList(mailingListId).pipe(
            // Clearing the override only when navigation *starts* (above) leaves a gap: a
            // previous list's late-resolving save can still set the override during this list's
            // own fetch, landing right after the start-of-navigation reset but before this fetch
            // completes — which would otherwise keep masking the newly-loaded list once it lands.
            // Re-clearing here, when the authoritative fetched data actually arrives, closes that
            // window regardless of arrival order (Cursor Bugbot).
            tap(() => this.mailingListOverride.set(null)),
            catchError(() => {
              this.messageService.add({
                severity: 'error',
                summary: 'Error',
                detail: 'Failed to load mailing list',
              });
              this.router.navigate(['/', 'mailing-lists']);
              return of(null);
            }),
            switchMap((mailingList) => {
              this.loading.set(false);
              return of(mailingList);
            })
          );
        })
      ),
      { initialValue: null }
    );
  }

  private initEmailAddress(): Signal<string> {
    return computed(() => getMailingListEmail(this.mailingList()));
  }

  private initMemberCount(): Signal<number> {
    return computed(() => this.mailingList()?.subscriber_count ?? 0);
  }

  private initLinkedCommittees(): Signal<CommitteeReference[]> {
    return computed(() => this.mailingList()?.committees || []);
  }

  /** Each linked group with its group-details link from the list's own tier; a group with no uid shows as plain text. */
  private initGroupLinks(): Signal<MailingListGroupLink[]> {
    return computed(() => getMailingListGroupLinks({ committees: this.linkedCommittees(), is_foundation: this.mailingList()?.is_foundation }));
  }

  private initPostingTypeLabel(): Signal<string> {
    return computed(() => {
      const type = this.mailingList()?.type;
      if (!type) return '-';
      return this.typeLabels[type] || type;
    });
  }

  private initAudienceAccessLabel(): Signal<string> {
    return computed(() => {
      const access = this.mailingList()?.audience_access;
      if (!access) return '-';
      return this.audienceAccessLabels[access as MailingListAudienceAccess] || access;
    });
  }

  private initVisibilityLabel(): Signal<string> {
    return computed(() => {
      const isPublic = this.mailingList()?.public;
      if (isPublic === undefined || isPublic === null) return '-';
      return this.visibilityLabels[String(isPublic) as 'true' | 'false'];
    });
  }

  private initGroupsIoUrl(): Signal<string | null> {
    return computed(() => getMailingListGroupsIoUrl(this.mailingList()));
  }

  // Canonical edit URL derives from the list's own tier (is_foundation), not the active lens;
  // flat fallback when the tier is unenriched (GH-1567).
  private initEditRoute(): Signal<string[]> {
    return computed(() => {
      const list = this.mailingList();
      const uid = list?.uid;
      if (!uid) return ['/mailing-lists'];
      return getMailingListCommands({ uid, is_foundation: list?.is_foundation }, 'edit');
    });
  }

  // `?project=` rides along when the payload carries a slug — the manage page's context sync
  // keys off it, and it keeps writerGuard's authorization project correct on deep links.
  private initEditQueryParams(): Signal<Record<string, string>> {
    return computed(() => getMailingListLinkQueryParams(this.mailingList()) ?? {});
  }

  private initManageGroupsQueryParams(): Signal<Record<string, string>> {
    return computed(() => ({ ...this.editQueryParams(), step: '3' }));
  }
}
