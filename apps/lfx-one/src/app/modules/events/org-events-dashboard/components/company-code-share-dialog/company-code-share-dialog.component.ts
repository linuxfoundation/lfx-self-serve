// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, Signal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import {
  EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE,
  ORG_COMPANY_CODE_SHARE_ERROR_MESSAGES,
  ORG_COMPANY_CODE_SHARE_MAX_MESSAGE_LENGTH,
  ORG_COMPANY_CODE_SHARE_MAX_RECIPIENTS,
  ORG_COMPANY_CODE_SHARE_REFUSAL_MESSAGES,
  ORG_EVENT_SHARE_ERROR_MESSAGES,
} from '@lfx-one/shared/constants';
import type { CompanyCodeShareChip, CompanyCodeShareDialogData, OrgCompanyCodeShare, OrgCompanyCodeShareResult } from '@lfx-one/shared/interfaces';
import { formatAnnouncementDateLabel, parseShareEmails, toShareChip } from '@lfx-one/shared/utils';
import { EventsService } from '@services/events.service';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';

/**
 * Share a company code by email (#7814), or an event without a code (#7832), and its history. A Viewer gets the history only. It never says whether an
 * address has an LFX account: an address is refused for its form or its domain, and history shows Sent or Registered.
 */
@Component({
  selector: 'lfx-company-code-share-dialog',
  imports: [ButtonComponent, TextareaComponent],
  templateUrl: './company-code-share-dialog.component.html',
})
export class CompanyCodeShareDialogComponent {
  private readonly eventsService = inject(EventsService);
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly data = inject<DynamicDialogConfig<CompanyCodeShareDialogData>>(DynamicDialogConfig).data as CompanyCodeShareDialogData;

  /** Domains beyond the first (the primary), which the hint only counts until asked: a company can have a hundred. */
  protected readonly moreDomains = Math.max(0, this.data.domains.length - 1);
  protected readonly showAllDomains = signal(false);
  protected readonly maxMessageLength = ORG_COMPANY_CODE_SHARE_MAX_MESSAGE_LENGTH;
  protected readonly hasCode = !!this.data.codeUid;
  protected readonly expires = this.data.expiresOn ? formatAnnouncementDateLabel(this.data.expiresOn) : '';
  protected readonly form = new FormGroup({ message: new FormControl<string>('', { nonNullable: true }) });

  protected readonly chips = signal<CompanyCodeShareChip[]>([]);
  protected readonly shares = signal<OrgCompanyCodeShare[] | null>(this.data.shares ?? null);
  protected readonly loadingHistory = signal(false);
  /** The history route answered 404: sharing is not released, so nothing can be sent. */
  protected readonly unavailable = signal(false);
  protected readonly canSend = computed(() => this.data.canShare && !this.unavailable());
  /** Text not yet made into a chip: the field's blur makes it one as Send is pressed. */
  protected readonly typed = signal('');
  protected readonly sending = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly result = signal<{ sent: number; refused: string[] } | null>(null);

  protected readonly sendable = computed(() => this.chips().filter((chip) => !chip.problem));
  protected readonly refusedChips: Signal<string[]> = computed(() =>
    this.chips()
      .filter((chip) => chip.problem)
      .map((chip) => `${chip.email} ${ORG_COMPANY_CODE_SHARE_REFUSAL_MESSAGES[chip.problem!]} and won't be sent.`)
  );
  /** An address shared before doesn't use the code's room twice. */
  protected readonly newRecipients = computed(() => {
    const already = new Set((this.shares() ?? []).map((share) => share.email.toLowerCase()));
    return this.sendable().filter((chip) => !already.has(chip.email)).length;
  });
  /** People sent the code who haven't registered: the event service holds a use for each. */
  protected readonly held = computed(() => {
    const registered = new Set((this.shares() ?? []).filter((share) => share.status === 'registered').map((share) => share.email.toLowerCase()));
    const sent = (this.shares() ?? []).map((share) => share.email.toLowerCase()).filter((email) => !registered.has(email));
    return new Set(sent).size;
  });
  /** Uses neither taken nor held, the same figure the events table shows. */
  protected readonly left = computed(() => Math.max(0, (this.data.usesLeft ?? 0) - this.held()));
  protected readonly sendingTo = computed(() => {
    if (this.hasCode) return `Sending to ${this.newRecipients()} of ${this.left()} uses left`;
    const count = this.sendable().length;
    return count === 1 ? 'Sending to 1 person' : `Sending to ${count} people`;
  });
  protected readonly tooMany = computed(() => this.sendable().length > ORG_COMPANY_CODE_SHARE_MAX_RECIPIENTS);
  protected readonly overCap = computed(() => this.tooMany() || (this.hasCode && this.newRecipients() > 0 && this.newRecipients() > this.left()));
  protected readonly maxRecipients = ORG_COMPANY_CODE_SHARE_MAX_RECIPIENTS;
  protected readonly history = computed(() =>
    (this.shares() ?? []).map((share) => ({
      key: `${share.email}|${share.sentAt}`,
      email: share.email,
      status: `${share.status === 'registered' ? 'Registered' : 'Sent'} · ${formatAnnouncementDateLabel(share.sentAt)}`,
    }))
  );
  protected readonly sendLabel = computed(() => {
    const count = this.sendable().length;
    if (count === 0) return 'Send';
    return count === 1 ? 'Send to 1 person' : `Send to ${count} people`;
  });

  /** One key per distinct request, kept for retries so a lost answer doesn't email everyone twice. */
  private attempt: { signature: string; key: string } | null = null;

  public constructor() {
    if (!this.data.shares) this.loadHistory();
  }

  protected toggleDomains(): void {
    this.showAllDomains.update((shown) => !shown);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const input = event.target as HTMLInputElement;
    if (event.key === 'Enter' || event.key === ',' || event.key === ';') {
      event.preventDefault();
      this.commit(input);
    } else if (event.key === 'Backspace' && !input.value && !this.sending()) {
      this.chips.update((chips) => chips.slice(0, -1));
    }
  }

  protected onPaste(event: ClipboardEvent): void {
    const pasted = event.clipboardData?.getData('text');
    if (!pasted) return;
    event.preventDefault();
    const input = event.target as HTMLInputElement;
    if (this.sending()) return;
    this.add(`${input.value} ${pasted}`);
    this.clear(input);
  }

  protected commit(input: HTMLInputElement): void {
    if (this.sending()) return;
    this.add(input.value);
    this.clear(input);
  }

  protected remove(email: string): void {
    this.chips.update((chips) => chips.filter((chip) => chip.email !== email));
  }

  protected send(): void {
    const emails = this.sendable().map((chip) => chip.email);
    if (this.sending() || emails.length === 0 || this.overCap()) return;
    const message = this.form.controls.message.value.trim().slice(0, this.maxMessageLength);
    const body = { emails, ...(message ? { message } : {}) };
    const signature = JSON.stringify(body);
    if (this.attempt?.signature !== signature) {
      this.attempt = { signature, key: crypto.randomUUID() };
    }
    this.sending.set(true);
    // The request is already captured: nothing is edited until it settles.
    this.form.controls.message.disable();
    this.errorMessage.set('');
    this.result.set(null);
    const send$ = this.data.codeUid
      ? this.eventsService.shareOrgCompanyCode(this.data.orgUid, this.data.codeUid, body, this.attempt.key)
      : this.eventsService.shareOrgEvent(this.data.orgUid, this.data.eventId!, body, this.attempt.key);
    send$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => this.sent(result),
      error: (error: HttpErrorResponse) => {
        const messages = this.hasCode ? ORG_COMPANY_CODE_SHARE_ERROR_MESSAGES : ORG_EVENT_SHARE_ERROR_MESSAGES;
        this.errorMessage.set(messages[error.status] ?? EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE);
        this.settled();
      },
    });
  }

  protected close(): void {
    this.dialogRef.close();
  }

  private clear(input: HTMLInputElement): void {
    input.value = '';
    this.typed.set('');
  }

  private settled(): void {
    this.sending.set(false);
    this.form.controls.message.enable();
  }

  private add(text: string): void {
    const have = new Set(this.chips().map((chip) => chip.email));
    const added = parseShareEmails(text)
      .filter((email) => !have.has(email))
      .map((email) => toShareChip(email, this.data.domains));
    if (added.length === 0) return;
    this.result.set(null);
    this.chips.update((chips) => [...chips, ...added]);
  }

  private sent(result: OrgCompanyCodeShareResult): void {
    // Answered: sending the same people again is a new request.
    this.attempt = null;
    this.result.set({
      sent: result.sent.length,
      refused: result.refused.map((refusal) => `${refusal.email} ${ORG_COMPANY_CODE_SHARE_REFUSAL_MESSAGES[refusal.reason] ?? 'was refused'} and wasn't sent.`),
    });
    this.chips.set([]);
    this.form.reset();
    this.settled();
    this.loadHistory();
  }

  /** The history is the service's; if it can't be read, the one shown stays. */
  private loadHistory(): void {
    this.loadingHistory.set(true);
    const history$ = this.data.codeUid
      ? this.eventsService.getOrgCompanyCodeShares(this.data.orgUid, this.data.codeUid)
      : this.eventsService.getOrgEventShares(this.data.orgUid, this.data.eventId!);
    history$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (list) => {
        this.shares.set(list.shares);
        this.loadingHistory.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.unavailable.set(error.status === 404 || error.status === 501);
        this.loadingHistory.set(false);
      },
    });
  }
}
