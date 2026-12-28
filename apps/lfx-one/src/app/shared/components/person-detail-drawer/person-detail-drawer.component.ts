// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe, DecimalPipe, isPlatformBrowser } from '@angular/common';
import { Component, computed, inject, OnDestroy, PLATFORM_ID, signal, type Signal } from '@angular/core';
import {
  ORG_EVENTS_COMPANY_EMAIL_CAPTION_PHRASE,
  PERSON_DETAIL_TRAINING_EMPTY_NOTE,
  PERSON_DETAIL_TRAINING_WINDOW_NOTE,
  PERSON_DRAWER_COPIED_RESET_MS,
} from '@lfx-one/shared/constants';
import type {
  OrgAllEmployeeCommitteeMembership,
  OrgPersonCodeCount,
  PersonDrawerContext,
  PersonDrawerCopiedAddress,
  PersonDrawerEmail,
  PersonDrawerKeyContactRow,
  PersonDrawerTab,
} from '@lfx-one/shared/interfaces';
import { isMailtoSafeEmail, orgKeyContactRolePillClass, orgPersonCodeCount } from '@lfx-one/shared/utils';
import { PersonDetailDrawerService } from '@services/person-detail-drawer.service';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';
import { TooltipModule } from 'primeng/tooltip';

const compareLabels = (a: string, b: string): number => a.localeCompare(b, undefined, { sensitivity: 'base' });

/** Shared Org Lens person-detail drawer — opened via PersonDetailDrawerService (LFXV2-2195). */
@Component({
  selector: 'lfx-person-detail-drawer',
  imports: [DatePipe, DecimalPipe, DrawerModule, DrawerOverlayDirective, TooltipModule],
  templateUrl: './person-detail-drawer.component.html',
})
export class PersonDetailDrawerComponent implements OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  protected readonly drawer = inject(PersonDetailDrawerService);

  protected readonly eventsNote = ORG_EVENTS_COMPANY_EMAIL_CAPTION_PHRASE;
  protected readonly trainingWindowNote = PERSON_DETAIL_TRAINING_WINDOW_NOTE;
  protected readonly trainingEmptyNote = PERSON_DETAIL_TRAINING_EMPTY_NOTE;
  protected readonly tabs: readonly { id: PersonDrawerTab; label: string }[] = [
    { id: 'events', label: 'Events' },
    { id: 'training', label: 'Training' },
    { id: 'code', label: 'Code Contributions' },
    { id: 'governance', label: 'Governance' },
    { id: 'key-contacts', label: 'Key Contacts' },
  ];

  protected readonly governanceSeats: Signal<OrgAllEmployeeCommitteeMembership[]> = computed(() => this.initGovernanceSeats());
  protected readonly codeTotals: Signal<{ commits: number; projects: number }> = computed(() => this.initCodeTotals());
  // Named after the view the detail was counted in (the opener's row, lfx-self-serve#4404), else commits of the trailing 12 months.
  protected readonly codeCount: Signal<OrgPersonCodeCount> = computed(() => orgPersonCodeCount(this.drawer.detail()?.codeView));
  protected readonly keyContactRoles: Signal<PersonDrawerKeyContactRow[]> = computed(() => this.initKeyContactRoles());
  protected readonly companyEmails: Signal<PersonDrawerEmail[]> = computed(() => this.initCompanyEmails());
  private readonly copied = signal<PersonDrawerCopiedAddress | null>(null);
  /**
   * The address just copied, so only its own button shows the confirmation. Cleared on a timer, and
   * scoped to the person and org it was copied under: switching either drops the confirmation at once
   * rather than leaving it to announce the previous person's address under the new one.
   */
  protected readonly copiedEmail: Signal<string | null> = computed(() => this.initCopiedEmail());

  // Failed, unlinked, unconfirmed, nothing-to-look-up and none-on-file are distinct states: "no company address on file" is
  // a claim about a named person and is only made after a lookup that completed with a known identity. Unlinked (a `cdp:`
  // profile with no LF account behind it) says why nothing could be checked; unconfirmed is a lookup that cannot tell.
  protected readonly companyEmailsFailed: Signal<boolean> = computed(() => this.drawer.emailError());
  protected readonly companyEmailsUnlinked: Signal<boolean> = computed(() => this.drawer.companyEmailsUnavailableReason() === 'unlinked_identity');
  protected readonly companyEmailsUnconfirmed: Signal<boolean> = computed(() => this.drawer.companyEmailsUnavailableReason() === 'unconfirmed');
  protected readonly companyEmailsNoIdentity: Signal<boolean> = computed(() => this.drawer.companyEmailsUnavailableReason() === 'no_identity');
  protected readonly companyEmailsNoCompanyAccount: Signal<boolean> = computed(() => this.drawer.companyEmailsUnavailableReason() === 'no_company_account');
  protected readonly companyEmailsNoneOnFile: Signal<boolean> = computed(() => this.drawer.companyEmailsResolved() && this.companyEmails().length === 0);

  public ngOnDestroy(): void {
    this.drawer.close();
  }

  protected onVisibleChange(visible: boolean): void {
    if (!visible) {
      this.drawer.close();
    }
  }

  protected onTabKeydown(event: KeyboardEvent): void {
    const current = this.tabs.findIndex((t) => t.id === this.drawer.activeTab());
    let next = current;
    switch (event.key) {
      case 'ArrowRight':
        next = (current + 1) % this.tabs.length;
        break;
      case 'ArrowLeft':
        next = (current - 1 + this.tabs.length) % this.tabs.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = this.tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.drawer.setTab(this.tabs[next].id);
    if (isPlatformBrowser(this.platformId)) {
      document.getElementById(`person-detail-drawer-tab-${this.tabs[next].id}`)?.focus();
    }
  }

  protected async onCopyEmail(email: string): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    const copied: PersonDrawerCopiedAddress = { context: this.drawer.activeContext() as PersonDrawerContext, orgUid: this.drawer.orgUid(), email };
    try {
      await navigator.clipboard.writeText(email);
    } catch (error) {
      // A denied or unavailable clipboard is not worth an error state — the address is selectable in the link.
      console.error('Failed to copy email:', error);
      return;
    }
    // `copiedEmail` already hides a confirmation whose person or org no longer matches, so this is not
    // what makes the stale case correct — it just avoids storing a superseded context and arming a timer
    // for it when the write settles after the drawer has moved on.
    if (!this.isCurrent(copied)) return;
    this.copied.set(copied);
    window.setTimeout(() => {
      if (this.copied() === copied) {
        this.copied.set(null);
      }
    }, PERSON_DRAWER_COPIED_RESET_MS);
  }

  private initCopiedEmail(): string | null {
    const copied = this.copied();
    return copied && this.isCurrent(copied) ? copied.email : null;
  }

  private isCurrent(copied: PersonDrawerCopiedAddress): boolean {
    return copied.context === this.drawer.activeContext() && copied.orgUid === this.drawer.orgUid();
  }

  private initGovernanceSeats(): OrgAllEmployeeCommitteeMembership[] {
    const supplied = this.drawer.activeContext()?.governanceSeats;
    if (supplied) {
      return supplied;
    }
    const detail = this.drawer.detail();
    if (!detail) {
      return [];
    }
    return [...detail.boardSeats, ...detail.committeeSeats];
  }

  /**
   * One row per role the person holds, foundation-labelled and sorted by foundation then role so a person
   * holding several roles across several foundations reads in a stable order rather than upstream's.
   */
  private initKeyContactRoles(): PersonDrawerKeyContactRow[] {
    return (
      this.drawer
        .keyContacts()
        .map((assignment) => ({
          contactUid: assignment.contactUid,
          role: assignment.role,
          pillClass: orgKeyContactRolePillClass(assignment.role),
          foundationLabel: assignment.foundationName ?? assignment.foundationSlug,
        }))
        // Base sensitivity so a foundation upstream left unnamed — shown by its lowercase slug — still sorts
        // among the display names rather than being pushed to one end by case.
        .sort((a, b) => compareLabels(a.foundationLabel, b.foundationLabel) || compareLabels(a.role, b.role))
    );
  }

  /** The total comes from the server: the per-project counts overlap on mirrored commits, so summing them would double count. */
  private initCodeTotals(): { commits: number; projects: number } {
    const detail = this.drawer.detail();
    if (!detail) {
      return { commits: 0, projects: 0 };
    }
    return { commits: detail.totalCommits, projects: detail.code.length };
  }

  // Addresses arrive on their own request, so they render independently of the activity fetch's loading or error state.
  private initCompanyEmails(): PersonDrawerEmail[] {
    const primary = this.drawer.primaryCompanyEmail();
    const recordOnly = new Set(this.drawer.keyContactRecordEmails());
    return this.drawer.companyEmails().map((email) => ({
      email,
      isPrimary: email === primary,
      fromKeyContactRecord: recordOnly.has(email),
      href: isMailtoSafeEmail(email) ? `mailto:${email}` : null,
    }));
  }
}
