// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormGroup } from '@angular/forms';
import { DomSanitizer } from '@angular/platform-browser';
import { PROJECT_CLA_PREVIEW_DEBOUNCE_MS, PROJECT_CLA_WIZARD_COPY, PROJECT_CLA_WIZARD_ERRORS } from '@lfx-one/shared/constants';
import type {
  ProjectClaPreviewRequest,
  ProjectClaTemplateType,
  ProjectClaWizardContext,
  ProjectClaWizardFormValue,
  ProjectClaWizardPreview,
} from '@lfx-one/shared/interfaces';
import { downloadFromUrl, isValidEmail } from '@lfx-one/shared/utils';
import { catchError, forkJoin, map, Observable, of, startWith, switchMap, timer } from 'rxjs';

import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';

@Component({
  selector: 'lfx-project-cla-wizard-template-step',
  imports: [ButtonComponent, InputTextComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-wizard-template-step.component.html',
})
export class ProjectClaWizardTemplateStepComponent {
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly sanitizer = inject(DomSanitizer);

  public readonly form = input.required<FormGroup>();
  public readonly context = input.required<ProjectClaWizardContext>();
  /** Keeps Next off until the project step exists. */
  public readonly nextDisabled = input(false);
  public readonly back = output<void>();
  public readonly next = output<void>();

  private readonly previewRetry = signal(0);
  private readonly objectUrls: string[] = [];

  protected readonly copy = PROJECT_CLA_WIZARD_COPY;
  protected readonly previewFailed = PROJECT_CLA_WIZARD_ERRORS.previewFailed;

  private readonly value: Signal<ProjectClaWizardFormValue | null> = this.initValue();

  protected readonly entityName = computed((): string => {
    const entity = this.context().entity;
    return entity.status === 'ok' ? entity.name : '';
  });

  /** Why the CLA cannot be generated for this project, or `null`. The entity name is printed on the CLA, so there is no way around it. */
  protected readonly entityMessage = computed((): string | null => {
    const entity = this.context().entity;
    if (entity.status === 'ok') return null;
    return entity.status === 'missing-name' ? `${entity.legalProjectName} ${this.copy.entityNameMissing}` : PROJECT_CLA_WIZARD_ERRORS.entityMissing;
  });

  protected readonly templateDescription = computed(
    (): string => this.context().templates.find((template) => template.id === this.value()?.templateId)?.description ?? ''
  );

  private readonly email = computed((): string => (this.value()?.contactEmail ?? '').trim());

  protected readonly emailInvalid = computed((): boolean => this.email() !== '' && !isValidEmail(this.email()));

  private readonly previewRequest: Signal<ProjectClaPreviewRequest | null> = this.initPreviewRequest();

  private readonly claTypes: Signal<ProjectClaTemplateType[]> = this.initClaTypes();

  private readonly previews: Signal<ProjectClaWizardPreview[]> = this.initPreviews();

  /** One frame address per preview, made once: a new object on every change detection would reload the frame. */
  protected readonly frames = computed(() =>
    this.previews().map((preview) => ({
      claType: preview.claType,
      kind: preview.state.kind,
      heading: this.copy.previewHeadings[preview.claType],
      url: preview.state.kind === 'ready' ? preview.state.url : null,
      // Trusted on purpose: it is a blob address this component made from the PDF bytes our own server answered
      // (the server refuses anything that does not start with `%PDF`). It is never built from an entry or an address.
      frameUrl: preview.state.kind === 'ready' ? this.sanitizer.bypassSecurityTrustResourceUrl(preview.state.url) : null,
    }))
  );

  protected readonly allShown = computed((): boolean => this.previews().length > 0 && this.previews().every((preview) => preview.state.kind === 'ready'));

  protected readonly canContinue = computed((): boolean => this.allShown() && !this.nextDisabled());

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.releaseObjectUrls());
  }

  protected retryPreviews(): void {
    this.previewRetry.update((count) => count + 1);
  }

  protected download(): void {
    for (const preview of this.previews()) {
      if (preview.state.kind === 'ready') downloadFromUrl(preview.state.url, this.copy.downloadNames[preview.claType]);
    }
  }

  private initValue(): Signal<ProjectClaWizardFormValue | null> {
    return toSignal(
      toObservable(this.form).pipe(
        switchMap((form) =>
          form.valueChanges.pipe(
            startWith(null),
            map(() => form.getRawValue() as ProjectClaWizardFormValue)
          )
        )
      ),
      { initialValue: null }
    );
  }

  /** What the previews are generated from, or `null` while an entry is missing. */
  private initPreviewRequest(): Signal<ProjectClaPreviewRequest | null> {
    return computed(
      (): ProjectClaPreviewRequest | null => {
        const templateId = this.value()?.templateId ?? '';
        const ready = !this.entityMessage() && this.context().templates.some((template) => template.id === templateId) && isValidEmail(this.email());
        return ready ? { templateId, contactEmail: this.email() } : null;
      },
      { equal: (a, b) => a?.templateId === b?.templateId && a?.contactEmail === b?.contactEmail }
    );
  }

  /** Corporate first, as PCC shows them. */
  private initClaTypes(): Signal<ProjectClaTemplateType[]> {
    return computed(
      (): ProjectClaTemplateType[] => {
        const value = this.value();
        return [...(value?.cclaEnabled ? (['ccla'] as const) : []), ...(value?.iclaEnabled ? (['icla'] as const) : [])];
      },
      { equal: (a, b) => a.join() === b.join() }
    );
  }

  private initPreviews(): Signal<ProjectClaWizardPreview[]> {
    return toSignal(
      toObservable(computed(() => ({ request: this.previewRequest(), claTypes: this.claTypes(), retry: this.previewRetry() }))).pipe(
        switchMap(({ request, claTypes }) => {
          this.releaseObjectUrls();
          if (!request || claTypes.length === 0) return of<ProjectClaWizardPreview[]>([]);
          return timer(PROJECT_CLA_PREVIEW_DEBOUNCE_MS).pipe(
            switchMap(() => forkJoin(claTypes.map((claType) => this.loadPreview(claType, request)))),
            startWith(claTypes.map((claType): ProjectClaWizardPreview => ({ claType, state: { kind: 'loading' } })))
          );
        })
      ),
      { initialValue: [] as ProjectClaWizardPreview[] }
    );
  }

  private loadPreview(claType: ProjectClaTemplateType, request: ProjectClaPreviewRequest): Observable<ProjectClaWizardPreview> {
    return this.projectEasycla.getClaGroupTemplatePreview(this.context().projectUid, claType, request).pipe(
      map((pdf): ProjectClaWizardPreview => {
        // Typed here as well, so the frame shows a PDF whatever type the answer came with.
        const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
        this.objectUrls.push(url);
        return { claType, state: { kind: 'ready', url } };
      }),
      catchError((error: unknown) => {
        console.error('Failed to preview the CLA template:', claType, error instanceof HttpErrorResponse ? error.status : 'unknown');
        return of<ProjectClaWizardPreview>({ claType, state: { kind: 'failed' } });
      })
    );
  }

  /** Every blob address is released once its preview is replaced, and when the step goes away. */
  private releaseObjectUrls(): void {
    for (const url of this.objectUrls.splice(0)) URL.revokeObjectURL(url);
  }
}
