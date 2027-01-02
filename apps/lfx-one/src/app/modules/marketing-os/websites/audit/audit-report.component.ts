// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { DatePipe, DecimalPipe, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, PLATFORM_ID, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  AUDIT_ADDRESS_STATES,
  AUDIT_BATCH_SIZE,
  AUDIT_GAPS,
  AUDIT_TEST_NAMES,
  AUDIT_TOPIC_NAMES,
  AUDIT_TOPIC_RULES,
} from '@lfx-one/shared/constants/marketing-os-websites-audit.constants';
import type {
  AuditAddress,
  AuditCheck,
  AuditFinding,
  AuditFix,
  AuditGroup,
  AuditOverview,
  AuditPage,
  AuditSite,
  AuditTopicId,
} from '@lfx-one/shared/interfaces/marketing-os-websites-audit.interface';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { UiGaugeComponent } from '@shared/uikit/gauge/gauge.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { forkJoin, map, of, Subscription, switchMap, throwError } from 'rxjs';

import { auditFix } from '../editor/assistant/audit-fix';
import { briefLine, labelFixes, projectedScore, topicShare } from './audit-format';
import { AuditService } from './audit.service';

@Component({
  selector: 'lfx-audit-report',
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    UiButtonComponent,
    UiCheckboxComponent,
    UiDrawerComponent,
    UiGaugeComponent,
    UiSpinnerComponent,
    UiTextareaComponent,
  ],
  templateUrl: './audit-report.component.html',
  styleUrl: './audit.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuditReportComponent implements OnInit {
  private readonly api = inject(AuditService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly drawers = inject(UiDrawerService);
  private readonly panel = viewChild.required<TemplateRef<unknown>>('panel');
  private drawer?: DialogRef;
  private fetchRows?: Subscription;

  public readonly overview = input.required<AuditOverview>();
  public readonly site = input.required<AuditSite>();
  public readonly development = input<AuditSite>();
  public readonly root = input.required<string>();
  public readonly full = input.required<boolean>();

  protected readonly auditFix = auditFix;
  protected readonly topicNames = AUDIT_TOPIC_NAMES;
  protected readonly states = AUDIT_ADDRESS_STATES;
  protected readonly gaps = AUDIT_GAPS;
  protected readonly tests = AUDIT_TEST_NAMES;
  protected readonly share = topicShare;
  protected readonly check = signal<AuditCheck | null>(null);
  protected readonly error = signal('');
  protected readonly groups = signal<AuditGroup[]>([]);
  protected readonly fixes = signal<AuditFix[]>([]);
  // The fixes endpoint supplies a bounded set of examples, not an exhaustive page index.
  protected readonly examples = computed(() => {
    const groups = new Map(this.groups().map((group) => [group.rule, group]));
    const pages = new Map<string, AuditGroup[]>();
    for (const fix of this.fixes()) {
      const group = groups.get(fix.rule);
      if (!group) continue;
      for (const example of fix.examples) {
        const rows = pages.get(example) ?? [];
        if (!rows.includes(group)) pages.set(example, [...rows, group]);
      }
    }
    return pages;
  });
  protected readonly chosen = signal<string[]>([]);
  protected readonly selected = computed(() => this.fixes().filter((fix) => this.chosen().includes(fix.id)));
  protected readonly projected = computed(() => {
    const result = this.check()?.result;
    return result ? projectedScore(result.score, this.selected()) : null;
  });
  protected readonly compare = signal(false);
  protected readonly filter = signal<AuditTopicId | null>(null);
  protected readonly filtered = computed(() => {
    const topic = this.filter();
    return topic ? this.groups().filter((group) => AUDIT_TOPIC_RULES[topic].includes(group.rule)) : this.groups();
  });

  protected readonly detail = signal<{ group: AuditGroup; finding: AuditFinding } | null>(null);
  protected readonly matching = signal(false);
  protected readonly matchError = signal('');
  protected readonly page = signal<AuditPage | null>(null);
  protected readonly mode = signal<'coverage' | 'group' | 'brief' | 'findings'>('coverage');
  protected readonly group = signal<AuditGroup | null>(null);
  protected readonly addresses = signal<AuditAddress[]>([]);
  protected readonly findings = signal<AuditFinding[]>([]);
  protected readonly unread = signal(false);
  protected readonly loading = signal(false);
  protected readonly more = signal(false);
  protected readonly rowError = signal('');
  protected readonly brief = signal('');
  protected readonly copyStatus = signal('');

  public ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.drawer?.overlayRef.dispose());
    this.load();
  }

  protected load(): void {
    this.error.set('');
    const snapshot = this.route.snapshot;
    const position = snapshot.paramMap.get('pageId');
    const id = position !== null || this.full() ? snapshot.queryParamMap.get('check') : null;
    const rule = snapshot.queryParamMap.get('item');
    const last = this.overview().last;
    const invalidId = id !== null && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);
    if (invalidId || (position !== null && (!id || !/^(0|[1-9]\d{0,5})$/.test(position) || !rule))) {
      this.error.set('This finding link is incomplete. Open the full audit to choose a finding.');
      return;
    }
    const source = id ? this.api.check(this.site(), id) : of(last);
    source
      .pipe(
        switchMap((check) => {
          if (!check?.result) return throwError(() => new Error('No audit'));
          return forkJoin({
            check: of(check),
            groups: this.api.groups(check.id),
            fixes: position === null ? this.api.fixes(check.id) : of([]),
          });
        }),
        switchMap((data) => {
          if (position === null) return of({ ...data, detail: null });
          const group = data.groups.find((row) => row.rule === rule);
          if (!group) return throwError(() => new Error('Unknown finding'));
          return this.api.findings(data.check.id, group.rule, Number(position) - 1).pipe(
            map((rows) => {
              const finding = rows[0];
              if (!finding || finding.position !== Number(position)) throw new Error('Missing finding');
              return { ...data, detail: { group, finding } };
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ check, groups, fixes, detail }) => {
          this.groups.set(groups);
          this.fixes.set(labelFixes(fixes));
          this.chosen.set(fixes.slice(0, 3).map((fix) => fix.id));
          this.check.set(check);
          this.detail.set(detail);
          if (detail?.finding.page && this.development()) this.match();
        },
        error: (error) =>
          this.error.set(this.api.mos.failure(error, 'Couldn’t open this report. Try again or choose a finding from the latest audit.').message),
      });
  }

  protected match(): void {
    const dev = this.development();
    const url = this.detail()?.finding.page;
    if (!dev || !url || this.matching()) return;
    this.matching.set(true);
    this.matchError.set('');
    this.api
      .draft(dev)
      .pipe(
        switchMap(() => this.api.match(this.site(), dev, url)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (row) => {
          this.matching.set(false);
          this.page.set(row);
        },
        error: (error) => {
          this.matching.set(false);
          this.matchError.set(this.api.pageFailure(error, 'Couldn’t check development pages.', false));
        },
      });
  }

  protected choose(id: string, checked: boolean): void {
    this.chosen.update((ids) => (checked ? [...ids, id] : ids.filter((key) => key !== id)));
  }

  protected review(topic: AuditTopicId | null = null): void {
    this.filter.set(topic);
    this.open('findings');
  }

  protected show(group: AuditGroup): void {
    this.group.set(group);
    this.findings.set([]);
    this.open('group');
    this.loadRows();
  }

  protected coverage(): void {
    this.unread.set(false);
    this.addresses.set([]);
    this.open('coverage');
    this.loadRows();
  }

  protected toggleUnread(): void {
    this.unread.update((value) => !value);
    this.addresses.set([]);
    this.loadRows();
  }

  protected loadRows(): void {
    const check = this.check();
    if (!check) return;
    this.fetchRows?.unsubscribe();
    this.loading.set(true);
    this.rowError.set('');
    const group = this.group();
    const rows =
      group && this.mode() === 'group'
        ? this.api.findings(check.id, group.rule, this.findings().at(-1)?.position ?? -1).pipe(
            map((batch) => {
              this.findings.update((all) => [...all, ...batch]);
              return this.findings().length < group.count && batch.length === AUDIT_BATCH_SIZE;
            })
          )
        : this.api.addresses(check.id, this.unread(), this.addresses().at(-1)?.position ?? -1).pipe(
            map((batch) => {
              this.addresses.update((all) => [...all, ...batch]);
              return batch.length === AUDIT_BATCH_SIZE;
            })
          );
    this.fetchRows = rows.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (more) => {
        this.more.set(more);
        this.loading.set(false);
      },
      error: () => {
        this.rowError.set('Couldn’t load the next results.');
        this.loading.set(false);
      },
    });
  }

  protected reviewBrief(): void {
    const detail = this.detail();
    const lines = [this.site().name, this.site().address];
    if (detail) {
      const { finding, group } = detail;
      lines.push(finding.page ?? 'Whole site', group.title, finding.found);
      if (finding.quote) lines.push('Current text: ' + finding.quote);
      lines.push('What to change: ' + group.fix, 'Why: ' + group.why);
    } else {
      this.selected().forEach((fix, index) => {
        lines.push('', index + 1 + '. ' + fix.title, fix.fix, fix.why);
        if (fix.shared) lines.push('Check for a shared template first.');
        if (fix.quote) lines.push('Current text: ' + fix.quote);
        lines.push(...fix.examples);
      });
    }
    this.brief.set(lines.map(briefLine).join('\n'));
    this.copyStatus.set('');
    this.open('brief');
  }

  protected async copy(text?: string): Promise<void> {
    if (!this.browser) return;
    try {
      const url = new URL(location.href);
      const id = this.check()?.id;
      if (id) url.searchParams.set('check', id);
      await navigator.clipboard.writeText(text ?? url.href);
      this.copyStatus.set('Copied');
    } catch {
      this.copyStatus.set(text ? 'Select the brief and copy it manually.' : 'Copy the link from your address bar.');
    }
  }

  private open(mode: 'coverage' | 'group' | 'brief' | 'findings'): void {
    this.mode.set(mode);
    if (this.drawer) return;
    this.drawer = this.drawers.open(this.panel());
    this.drawer.closed.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.drawer = undefined;
      this.fetchRows?.unsubscribe();
      this.copyStatus.set('');
    });
  }
}
