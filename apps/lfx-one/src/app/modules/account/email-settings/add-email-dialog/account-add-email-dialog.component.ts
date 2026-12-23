// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { afterNextRender, Component, ElementRef, inject, Injector, viewChild } from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { UiVerificationCodeInputComponent } from '@shared/uikit/verification-code-input/verification-code-input.component';
import { ACCOUNT_EMAIL_SETTINGS_COPY } from '@lfx-one/shared/constants';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { OpenIntercomDirective } from '@shared/directives/open-intercom.directive';
import { skip } from 'rxjs';

import { AccountSettingsComponent } from '../../../settings/account-settings/account-settings.component';

/**
 * Adds an email address on Account & Settings › Email settings (#6497): the address, then the 6-digit code sent to it. It drives
 * the page's own add flow (forms, cooldown, support states, Flow C), which the page provides as `AccountSettingsComponent`. Only
 * Cancel closes it, clearing the form; the page closes it once the address is linked.
 */
@Component({
  selector: 'lfx-account-add-email-dialog',
  imports: [
    ReactiveFormsModule,
    OpenIntercomDirective,
    UiButtonComponent,
    UiInputComponent,
    UiModalComponent,
    UiNoteComponent,
    UiVerificationCodeInputComponent,
  ],
  templateUrl: './account-add-email-dialog.component.html',
})
export class AccountAddEmailDialogComponent {
  protected readonly dialogRef = inject<DialogRef<void>>(DialogRef);
  protected readonly page = inject(AccountSettingsComponent);
  protected readonly copy = ACCOUNT_EMAIL_SETTINGS_COPY;
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly codeInput = viewChild(UiVerificationCodeInputComponent);

  public constructor() {
    // Each step opens with focus in its field: the first code box, so the code can be typed or pasted straight away, or the email
    // field after Use a different email, whose button goes with the code step.
    toObservable(this.page.otpStep)
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe((codeStep) => {
        afterNextRender(
          () => (codeStep ? this.codeInput()?.focus() : this.host.nativeElement.querySelector<HTMLInputElement>('[data-autofocus] input')?.focus()),
          { injector: this.injector }
        );
      });
  }

  /** Held while a code is being sent or checked, so a late answer can't reach a dialog opened again after it. */
  protected cancel(): void {
    if (this.page.sendingCode() || this.page.verifyingOtp()) return;
    this.page.cancelOtpStep();
    this.dialogRef.close();
  }
}
