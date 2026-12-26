// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { Injectable, inject } from '@angular/core';
import { MessageService } from 'primeng/api';

/**
 * Clipboard sharing utility — copies a link or an email address to the clipboard and shows toast feedback.
 * Centralizes the copy+toast pattern used across multiple components.
 */
@Injectable({ providedIn: 'root' })
export class ClipboardShareService {
  private readonly clipboard = inject(Clipboard);
  private readonly messageService = inject(MessageService);

  /**
   * Copy a URL to the clipboard and display success/error toast feedback.
   * @param url The URL to copy
   * @param detail Optional custom detail text for the success toast (default: "Link copied to clipboard.")
   * @returns Whether the link was copied
   */
  public copyLink(url: string, detail: string = 'Link copied to clipboard.'): boolean {
    if (!url) {
      this.messageService.add({
        severity: 'warn',
        summary: 'No Link',
        detail: 'No link available to copy.',
      });
      return false;
    }

    const success = this.clipboard.copy(url);
    if (success) {
      this.messageService.add({
        severity: 'success',
        summary: 'Link Copied',
        detail,
      });
    } else {
      this.messageService.add({
        severity: 'error',
        summary: 'Copy Failed',
        detail: 'Failed to copy link. Please try again.',
      });
    }
    return success;
  }

  /** Copy a person's email address and show success/error toast feedback (#7743). */
  public copyEmail(email: string): boolean {
    const success = this.clipboard.copy(email);
    this.messageService.add(
      success
        ? { severity: 'success', summary: 'Email Copied', detail: 'Email copied to clipboard.' }
        : { severity: 'error', summary: 'Copy Failed', detail: 'Failed to copy email. Please try again.' }
    );
    return success;
  }
}
