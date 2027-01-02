// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, output, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type {
  AuditSite,
  SiteDesignLayout,
  SiteDesignOverview,
  SiteDesignSectionPattern,
  SiteDesignSystemContent,
} from '@lfx-one/shared/interfaces/marketing-os-websites-audit.interface';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { firstValueFrom } from 'rxjs';

import { AuditService } from './audit.service';

interface EditableColorRow {
  name: string;
  role: string;
  value: string;
  lastValid: string;
  error: string;
}

const HEX_RE = /^#[0-9a-f]{6}$/i;

@Component({
  selector: 'lfx-website-design-system',
  imports: [DatePipe, UiBadgeComponent, UiButtonComponent, UiInputComponent, UiModalComponent, UiNoteComponent, UiSpinnerComponent, UiTextareaComponent],
  templateUrl: './website-design-system.component.html',
  styleUrl: './audit.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'beforeLeave($event)' },
})
export class WebsiteDesignSystemComponent implements OnInit {
  private readonly api = inject(AuditService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modal = inject(UiModalService);
  private readonly discardDialogTemplate = viewChild<TemplateRef<unknown>>('discardConfirm');
  private discardDialog: DialogRef<boolean> | null = null;

  public readonly site = input.required<AuditSite>();
  public readonly devSite = input<AuditSite>();
  public readonly canCreate = input<boolean>(false);
  public readonly usePattern = output<{ pattern: SiteDesignSectionPattern; type: 'page' | 'post' }>();

  protected readonly overview = signal<SiteDesignOverview | null>(null);
  protected readonly wpMedia = signal<{ id: number; name: string; alt: string; url: string }[]>([]);
  protected readonly loading = signal(false);
  protected readonly extracting = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly editing = signal(false);
  protected readonly showVersions = signal(false);

  protected readonly editVoice = signal('');
  protected readonly editStyle = signal('');
  protected readonly editSummary = signal('');
  protected readonly editColors = signal<EditableColorRow[]>([]);

  protected readonly hasInvalidSwatches = computed(() => this.editColors().some((c) => !!c.error || !HEX_RE.test(c.value.trim())));
  public readonly pending = computed(() => this.saving() || this.extracting());
  public readonly dirty = computed(() => {
    if (!this.editing()) return false;
    const content = this.overview()?.current?.content;
    if (!content) return true;
    if (this.editSummary().trim().length > 0) return true;
    if (this.editVoice() !== content.voiceAndTone || this.editStyle() !== content.writingStyle) return true;
    const rows = this.editColors();
    if (rows.length !== content.colors.length) return true;
    return rows.some((row, i) => row.value !== content.colors[i]?.value);
  });

  public ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.discardDialog?.close(false));
    this.load();
    const dev = this.devSite();
    if (dev) {
      this.api
        .mediaLibrary(dev, '', 1)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (res) => this.wpMedia.set(res.rows ?? []),
          error: () => this.wpMedia.set([]),
        });
    }
  }

  public canLeave(): boolean | Promise<boolean> {
    if (this.pending()) return false;
    if (!this.dirty()) return true;
    return this.confirmDiscard();
  }

  protected beforeLeave(event: BeforeUnloadEvent): void {
    if (this.pending() || this.dirty()) event.preventDefault();
  }

  protected resolveDiscard(confirm: boolean): void {
    this.discardDialog?.close(confirm);
  }

  protected async cancelEdit(): Promise<void> {
    if (this.pending()) return;
    if (this.dirty() && !(await this.confirmDiscard())) return;
    this.editing.set(false);
  }

  protected load(): void {
    if (this.pending()) return;
    this.loading.set(true);
    this.error.set('');
    this.api
      .design(this.site())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.overview.set(data);
          this.loading.set(false);
        },
        error: (err) => {
          this.loading.set(false);
          this.error.set(this.api.mos.failure(err, 'Couldn’t load the site design system.').message);
        },
      });
  }

  protected async reextract(): Promise<void> {
    if (this.pending()) return;
    if (this.dirty() && !(await this.confirmDiscard())) return;
    this.extracting.set(true);
    this.error.set('');
    this.notice.set('');
    this.api
      .extractDesign(this.site())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.overview.set(data);
          this.extracting.set(false);
          this.editing.set(false);
          this.notice.set(`Extracted live design tokens, logos, visual assets, and layouts from ${data.siteUrl} (version ${data.current?.version ?? 1}).`);
        },
        error: (err) => {
          this.extracting.set(false);
          this.error.set(this.api.mos.failure(err, 'Couldn’t extract design tokens from the live site.').message);
        },
      });
  }

  protected startEdit(): void {
    const content = this.overview()?.current?.content;
    if (!content || this.pending()) return;
    this.editVoice.set(content.voiceAndTone);
    this.editStyle.set(content.writingStyle);
    this.editColors.set(
      content.colors.map((c) => {
        const clean = HEX_RE.test(c.value.trim()) ? c.value.trim().toUpperCase() : '#003778';
        return {
          name: c.name,
          role: c.role,
          value: c.value,
          lastValid: clean,
          error: HEX_RE.test(c.value.trim()) ? '' : 'Use a 6-digit hex value such as #1A2B3C.',
        };
      })
    );
    this.editSummary.set('');
    this.editing.set(true);
    this.notice.set('');
    this.error.set('');
  }

  /** MOS-66 Swatch field validation: inline error on blank/invalid text, retain last valid swatch, never substitute a fallback hex. */
  protected updateColorValue(index: number, rawValue: string): void {
    const trimmed = rawValue.trim();
    const valid = HEX_RE.test(trimmed);
    this.editColors.update((rows) =>
      rows.map((row, i) =>
        i === index
          ? {
              ...row,
              value: rawValue,
              lastValid: valid ? trimmed.toUpperCase() : row.lastValid,
              error: valid ? '' : 'Use a 6-digit hex value such as #1A2B3C.',
            }
          : row
      )
    );
  }

  protected saveEdits(): void {
    const current = this.overview()?.current?.content;
    if (!current || this.pending()) return;
    // Re-validate every color before saving (MOS-66)
    const validated = this.editColors().map((row) => {
      const trimmed = row.value.trim();
      const valid = HEX_RE.test(trimmed);
      return {
        ...row,
        error: valid ? '' : 'Use a 6-digit hex value such as #1A2B3C.',
        lastValid: valid ? trimmed.toUpperCase() : row.lastValid,
      };
    });
    this.editColors.set(validated);
    if (validated.some((r) => !!r.error)) {
      this.error.set('Fix invalid color hex values before saving.');
      return;
    }

    const next: SiteDesignSystemContent = {
      ...current,
      colors: validated.map((c) => ({ name: c.name, role: c.role, value: c.value.trim().toUpperCase() })),
      voiceAndTone: this.editVoice().trim(),
      writingStyle: this.editStyle().trim(),
    };
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.api
      .saveDesign(this.site(), next, this.editSummary().trim() || 'Updated design system tokens and site voice')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.overview.set(data);
          this.saving.set(false);
          this.editing.set(false);
          this.notice.set(`Saved Design System version ${data.current?.version ?? 1}.`);
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(this.api.mos.failure(err, 'Couldn’t save design system changes.').message);
        },
      });
  }

  protected restoreVersion(version: number): void {
    if (this.pending()) return;
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.api
      .restoreDesign(this.site(), version)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.overview.set(data);
          this.saving.set(false);
          this.editing.set(false);
          this.notice.set(`Restored Design System version ${version} as version ${data.current?.version ?? version}.`);
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(this.api.mos.failure(err, 'Couldn’t restore that version.').message);
        },
      });
  }

  protected async useLayoutTemplate(layout: SiteDesignLayout): Promise<void> {
    if (this.pending()) return;
    if (this.dirty() && !(await this.confirmDiscard())) return;
    this.usePattern.emit({
      type: layout.targetType,
      pattern: {
        id: layout.id,
        name: layout.name,
        kind: layout.targetType === 'post' ? 'article' : 'hero',
        description: layout.description,
        htmlTemplate: layout.htmlTemplate,
      },
    });
  }

  protected async usePatternItem(pattern: SiteDesignSectionPattern): Promise<void> {
    if (this.pending()) return;
    if (this.dirty() && !(await this.confirmDiscard())) return;
    this.usePattern.emit({ pattern, type: this.patternTarget(pattern) });
  }

  protected patternTarget(pattern: SiteDesignSectionPattern): 'page' | 'post' {
    return pattern.kind === 'article' ? 'post' : 'page';
  }

  private async confirmDiscard(): Promise<boolean> {
    const tpl = this.discardDialogTemplate();
    if (!tpl || this.discardDialog || this.destroyRef.destroyed) return false;
    this.discardDialog = this.modal.open<boolean>(tpl, { autoFocus: '[data-testid="design-discard-stay"] button' });
    const confirmed = await firstValueFrom(this.discardDialog.closed, { defaultValue: false });
    this.discardDialog = null;
    if (confirmed) this.editing.set(false);
    return !this.destroyRef.destroyed && confirmed === true;
  }
}
