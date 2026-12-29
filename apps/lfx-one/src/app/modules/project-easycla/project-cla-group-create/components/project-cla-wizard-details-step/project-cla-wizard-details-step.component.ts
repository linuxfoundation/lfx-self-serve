// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormGroup } from '@angular/forms';
import {
  PROJECT_CLA_NAME_CHECK_DEBOUNCE_MS,
  PROJECT_CLA_NAME_LOOKUP_IDLE as IDLE,
  PROJECT_CLA_WIZARD_COPY,
  PROJECT_CLA_WIZARD_ERRORS,
} from '@lfx-one/shared/constants';
import type { ProjectClaNameLookup, ProjectClaTypeWarning, ProjectClaWizardDetailsSnapshot, ProjectClaWizardFormValue } from '@lfx-one/shared/interfaces';
import { claGroupDescriptionError, claGroupNameError, claTypeWarning } from '@lfx-one/shared/utils';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, map, of, startWith, switchMap, timer } from 'rxjs';

import { ButtonComponent } from '@components/button/button.component';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';

@Component({
  selector: 'lfx-project-cla-wizard-details-step',
  imports: [ButtonComponent, CheckboxComponent, InputTextComponent, TooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-wizard-details-step.component.html',
})
export class ProjectClaWizardDetailsStepComponent {
  private readonly projectEasycla = inject(ProjectEasyclaService);

  public readonly form = input.required<FormGroup>();
  public readonly projectUid = input.required<string>();
  /** A name EasyCLA refused on Finish as already used. It reads as taken until the user changes it. */
  public readonly refusedName = input('');
  public readonly back = output<void>();
  public readonly next = output<void>();

  private readonly lookupRetry = signal(0);

  protected readonly copy = PROJECT_CLA_WIZARD_COPY;

  private readonly snapshot: Signal<ProjectClaWizardDetailsSnapshot | null> = this.initSnapshot();

  private readonly name = computed((): string => this.snapshot()?.value.name ?? '');

  /** The trimmed name once it passes PCC's rules, or empty: only such a name is checked with EasyCLA. */
  private readonly checkedName = computed((): string => (claGroupNameError(this.name()) === null ? this.name().trim() : ''));

  private readonly nameLookup: Signal<ProjectClaNameLookup> = this.initNameLookup();

  /** An answer for an older name counts as no answer, so Next never opens on a name that was not checked. */
  protected readonly lookup = computed((): ProjectClaNameLookup => {
    const lookup = this.nameLookup();
    return lookup.name === this.checkedName() ? lookup : IDLE;
  });

  protected readonly nameMessage: Signal<string | null> = this.initNameMessage();

  protected readonly descriptionMessage = computed((): string | null => {
    const error = claGroupDescriptionError(this.snapshot()?.value.description ?? '');
    return error ? this.copy.descriptionErrors[error] : null;
  });

  protected readonly typeWarning = computed((): ProjectClaTypeWarning | null => {
    const value = this.snapshot()?.value;
    return claTypeWarning(value?.iclaEnabled === true, value?.cclaEnabled === true);
  });

  protected readonly canContinue = computed(
    (): boolean => this.lookup().status === 'available' && this.nameMessage() === null && this.descriptionMessage() === null && this.typeWarning() !== 'none'
  );

  protected retryNameLookup(): void {
    this.lookupRetry.update((count) => count + 1);
  }

  private initSnapshot(): Signal<ProjectClaWizardDetailsSnapshot | null> {
    return toSignal(
      toObservable(this.form).pipe(
        switchMap((form) =>
          form.valueChanges.pipe(
            startWith(null),
            map((): ProjectClaWizardDetailsSnapshot => ({ value: form.getRawValue() as ProjectClaWizardFormValue, nameDirty: form.controls['name'].dirty }))
          )
        )
      ),
      { initialValue: null }
    );
  }

  private initNameLookup(): Signal<ProjectClaNameLookup> {
    return toSignal(
      toObservable(computed(() => ({ name: this.checkedName(), retry: this.lookupRetry() }))).pipe(
        switchMap(({ name }) => {
          if (!name) return of(IDLE);
          return timer(PROJECT_CLA_NAME_CHECK_DEBOUNCE_MS).pipe(
            switchMap(() => this.projectEasycla.checkClaGroupName(this.projectUid(), name)),
            map((check): ProjectClaNameLookup => ({ status: check.status, name, message: check.message })),
            catchError((error: unknown) => {
              // `400`: EasyCLA's own pattern refuses the name (`C++` has one letter, it wants two letters or numbers).
              if (error instanceof HttpErrorResponse && error.status === 400) return of<ProjectClaNameLookup>({ status: 'refused', name, message: null });
              // The status only: the request address carries the name.
              console.error('Failed to check the CLA Group name:', error instanceof HttpErrorResponse ? error.status : 'unknown');
              return of<ProjectClaNameLookup>({ status: 'unavailable', name, message: null });
            }),
            startWith<ProjectClaNameLookup>({ status: 'checking', name, message: null })
          );
        })
      ),
      { initialValue: IDLE }
    );
  }

  private initNameMessage(): Signal<string | null> {
    return computed((): string | null => {
      const error = claGroupNameError(this.name());
      if (error === 'required') return this.snapshot()?.nameDirty ? this.copy.nameErrors.required : null;
      if (error) return this.copy.nameErrors[error];
      if (this.checkedName() === this.refusedName()) return PROJECT_CLA_WIZARD_ERRORS.nameTaken;
      const lookup = this.lookup();
      if (lookup.status === 'refused') return this.copy.nameRefused;
      return lookup.status === 'taken' ? (lookup.message ?? PROJECT_CLA_WIZARD_ERRORS.nameTaken) : null;
    });
  }
}
