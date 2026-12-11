// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, output, signal, Signal, WritableSignal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormControl } from '@angular/forms';
import { COMMITTEE_WRITE_ARTIFACT_TYPES, CREATABLE_ARTIFACTS, CREATE_PICKER_MIN_SEARCH_LENGTH, EMPTY_CREATE_PICKER_RESULT } from '@lfx-one/shared/constants';
import { CreatableArtifactType, CreatePickerAccessStep, CreatePickerNode, CreatePickerResultSet, CreatePickerSearchRow } from '@lfx-one/shared/interfaces';
import { createPickerNodeIcon, sortCreatePickerResult } from '@lfx-one/shared/utils';
import { OpenIntercomDirective } from '@shared/directives/open-intercom.directive';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { CreateTargetPickerService } from '@services/create-target-picker.service';
import { WriterGrantsService } from '@services/writer-grants.service';
import { catchError, combineLatest, distinctUntilChanged, filter, map, Observable, of, pairwise, startWith, switchMap, tap, timer } from 'rxjs';

import { CreateTargetTreeNodeComponent } from './create-target-tree-node.component';

const SEARCH_DEBOUNCE_MS = 300;

/**
 * Create-flow target picker (LFXV2-2838): a lazy direct-grant tree by default, switching to
 * type-ahead search (≥2 chars) whose results are batch-access-checked per page. This component
 * never pulls the full project list, and it renders committee rows too where the artifact type
 * allows a committee-scoped writer to create against them.
 *
 * @description The tree lists foundations, then projects, then groups, each A–Z; the arrow keys move through it as in the WAI-ARIA
 * tree pattern. When the user can create the type nowhere, the picker shows an empty state that says how to get access instead of
 * the field.
 */
@Component({
  selector: 'lfx-create-target-picker',
  imports: [NgTemplateOutlet, CreateTargetTreeNodeComponent, OpenIntercomDirective, UiButtonComponent, UiEmptyStateComponent, UiSearchInputComponent],
  templateUrl: './create-target-picker.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateTargetPickerComponent {
  private readonly pickerService = inject(CreateTargetPickerService);
  private readonly writerGrants = inject(WriterGrantsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  public readonly artifactType = input.required<CreatableArtifactType>();
  public readonly selectedTarget = input<CreatePickerNode | null>(null);

  public readonly targetSelected = output<CreatePickerNode>();
  // Emitted whenever the active view changes in a way that can invalidate the caller's
  // `selectedTarget` — entering search, changing the search term while already searching, or
  // leaving search back to the tree. NOT emitted for a keystroke that stays under
  // CREATE_PICKER_MIN_SEARCH_LENGTH while already under it — the tree view (and whatever was selected in it)
  // hasn't changed, so clearing there would drop a still-valid, still-visible tree selection.
  // See create-artifact-dialog's canContinue.
  public readonly selectionCleared = output<void>();

  protected readonly searchControl = new FormControl<string>('', { nonNullable: true });

  /** Whether this artifact type allows a committee-scoped writer to create against it — drives the label and the empty-state copy. */
  protected readonly supportsCommitteeTarget: Signal<boolean> = computed(() => COMMITTEE_WRITE_ARTIFACT_TYPES.includes(this.artifactType()));
  protected readonly targetLabel: Signal<string> = computed(() =>
    this.supportsCommitteeTarget() ? 'Select Foundation/Project/Group' : 'Select Foundation/Project'
  );
  /** The type in running text, such as "meeting" or "mailing list". */
  private readonly typeName: Signal<string> = computed(
    () => CREATABLE_ARTIFACTS.find((artifact) => artifact.type === this.artifactType())?.label.toLowerCase() ?? this.artifactType()
  );

  protected readonly searchTerm = this.initSearchTerm();
  protected readonly isSearching: Signal<boolean> = computed(() => this.searchTerm().trim().length >= CREATE_PICKER_MIN_SEARCH_LENGTH);

  private readonly treeLoadedSignal: WritableSignal<boolean> = signal(false);
  /** The tree request failed: its empty result says nothing about where the user can create. */
  private readonly treeFailedSignal: WritableSignal<boolean> = signal(false);
  private readonly searchLoadedSignal: WritableSignal<boolean> = signal(false);

  protected readonly treeResult: Signal<CreatePickerResultSet> = this.initTreeResult();
  protected readonly searchResult: Signal<CreatePickerResultSet> = this.initSearchResult();
  protected readonly treeLoaded: Signal<boolean> = this.treeLoadedSignal.asReadonly();
  protected readonly searchLoaded: Signal<boolean> = this.searchLoadedSignal.asReadonly();

  protected readonly selectedKey: Signal<string | null> = computed(() => {
    const target = this.selectedTarget();
    return target ? `${target.kind}:${target.uid}` : null;
  });

  protected readonly activeResult: Signal<CreatePickerResultSet> = computed(() => (this.isSearching() ? this.searchResult() : this.treeResult()));
  /** The search results as flat rows, projects then groups, with each row's icon worked out once per result set. */
  protected readonly searchRows: Signal<CreatePickerSearchRow[]> = computed(() => {
    const result = this.searchResult();
    return [
      ...result.projects.map((node) => ({ node, icon: createPickerNodeIcon(node), sub: '' })),
      ...result.committees.map((node) => ({ node, icon: createPickerNodeIcon(node), sub: `— ${node.projectName}` })),
    ];
  });
  protected readonly loaded: Signal<boolean> = computed(() => (this.isSearching() ? this.searchLoaded() : this.treeLoaded()));
  protected readonly isEmpty: Signal<boolean> = computed(() => {
    const result = this.activeResult();
    return this.loaded() && result.projects.length === 0 && result.committees.length === 0;
  });

  /**
   * Whether the tree loaded, came back empty, and the writer summary (direct, inherited and global `writer_guard` grants) settled with
   * none. A user with an inherited grant only still gets the field, as their targets are found by searching.
   */
  private readonly noDirectOrWriterTargets: Signal<boolean> = computed(() => {
    const tree = this.treeResult();
    return (
      this.treeLoaded() &&
      !this.treeFailedSignal() &&
      tree.projects.length === 0 &&
      tree.committees.length === 0 &&
      this.writerGrants.summaryResolved() &&
      !this.writerGrants.lookupFailed() &&
      !this.writerGrants.hasWriterFoundation() &&
      !this.writerGrants.hasWriterProject()
    );
  });
  /**
   * A project's meeting coordinators are writers of its groups, so they can create a vote or survey in one even with no grant the checks
   * above count. For those types, an empty tree means no access only once the meeting tree, which lists the projects the user coordinates,
   * comes back empty too: true or false once known, null while unknown or when it failed.
   */
  private readonly coordinatesMeetings: Signal<boolean | null> = this.initCoordinatesMeetings();

  /**
   * True when the user can create this type nowhere: the empty state replaces the field. Fails open: while anything it rests on is
   * loading or has failed, the field stays.
   */
  protected readonly noAccess: Signal<boolean> = computed(
    () => this.noDirectOrWriterTargets() && (!this.needsCoordinatorCheck(this.artifactType()) || this.coordinatesMeetings() === false)
  );
  protected readonly noAccessHeading: Signal<string> = computed(() =>
    this.supportsCommitteeTarget() ? 'No foundations, projects or groups available' : 'No foundations or projects available'
  );
  protected readonly noAccessDescription: Signal<string> = computed(
    () => `You need write access to a foundation or project${this.supportsCommitteeTarget() ? ', or to manage a group,' : ''} to create a ${this.typeName()}.`
  );
  /** How to get access, as two steps under the empty state. */
  protected readonly accessSteps: Signal<CreatePickerAccessStep[]> = computed(() => [
    this.supportsCommitteeTarget()
      ? { icon: 'fa-light fa-user-plus', title: 'Join a project or group', description: 'Ask a maintainer or group manager to add you.' }
      : { icon: 'fa-light fa-user-plus', title: 'Join a project', description: 'Ask a maintainer to add you.' },
    { icon: 'fa-light fa-key', title: 'Request write access', description: 'Ask a project admin for a Writer or Manager role.' },
  ]);
  protected readonly supportMessage: Signal<string> = computed(
    () => `Hi, I need permission to create a ${this.typeName()} in a ${this.supportsCommitteeTarget() ? 'project or group' : 'project'}. Who should I ask?`
  );

  public constructor() {
    this.searchControl.valueChanges
      .pipe(
        startWith(''),
        map((term) => term.trim().length >= CREATE_PICKER_MIN_SEARCH_LENGTH),
        pairwise(),
        filter(([wasSearching, isSearchingNow]) => wasSearching || isSearchingNow),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.selectionCleared.emit());
  }

  protected onNodeSelected(node: CreatePickerNode): void {
    this.targetSelected.emit(node);
  }

  /**
   * The tree's keys, from the WAI-ARIA tree pattern, on the rows' pick buttons: Up and Down move between rows, Home and End to the first and
   * last. Right opens a closed row, or moves into an open one's first child; Left closes an open row, or moves to its parent. Tab still
   * reaches every control.
   */
  protected onTreeKeydown(event: KeyboardEvent): void {
    const rows = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-tree-row]'));
    const current = rows.indexOf(event.target as HTMLElement);
    if (current === -1) return;
    const horizontal = event.key === 'ArrowRight' || event.key === 'ArrowLeft';
    const next = horizontal ? this.branchMove(event.key === 'ArrowRight', rows[current], rows) : this.nextRowIndex(event.key, current, rows.length);
    if (next === null) return;
    event.preventDefault();
    rows[next].focus();
  }

  /**
   * Right or Left on one row: opens or closes it through its chevron, or moves to its first child or its parent. Returns the row to focus,
   * the same one when it only opened or closed, or null when there is nothing to do (a search result, a leaf, a top-level row).
   */
  private branchMove(right: boolean, row: HTMLElement, rows: HTMLElement[]): number | null {
    const item = row.closest<HTMLElement>('[role="treeitem"]');
    const toggle = row.parentElement?.querySelector<HTMLButtonElement>(':scope > [data-testid="create-target-toggle"]') ?? null;
    const expanded = toggle?.getAttribute('aria-expanded') === 'true';
    if (toggle && right !== expanded) {
      toggle.click();
      return rows.indexOf(row);
    }
    const target = right
      ? item?.querySelector<HTMLElement>(':scope > [role="group"] [data-tree-row]')
      : item?.parentElement?.closest<HTMLElement>('[role="treeitem"]')?.querySelector<HTMLElement>('[data-tree-row]');
    const index = target ? rows.indexOf(target) : -1;
    return index === -1 ? null : index;
  }

  private nextRowIndex(key: string, current: number, count: number): number | null {
    switch (key) {
      case 'ArrowDown':
        return Math.min(current + 1, count - 1);
      case 'ArrowUp':
        return Math.max(current - 1, 0);
      case 'Home':
        return 0;
      case 'End':
        return count - 1;
      default:
        return null;
    }
  }

  private initSearchTerm(): Signal<string> {
    return toSignal(this.searchControl.valueChanges.pipe(startWith(''), distinctUntilChanged()), { initialValue: '' });
  }

  private initTreeResult(): Signal<CreatePickerResultSet> {
    return toSignal(
      toObservable(this.artifactType).pipe(
        tap(() => {
          this.treeLoadedSignal.set(false);
          this.treeFailedSignal.set(false);
        }),
        switchMap((artifactType) =>
          this.pickerService.getTree(artifactType).pipe(
            catchError((error) => {
              console.error('Failed to load create-picker tree:', error);
              this.treeFailedSignal.set(true);
              return of(EMPTY_CREATE_PICKER_RESULT);
            })
          )
        ),
        map(sortCreatePickerResult),
        tap(() => this.treeLoadedSignal.set(true))
      ),
      { initialValue: EMPTY_CREATE_PICKER_RESULT }
    );
  }

  /** Group-hosted types other than a meeting, whose own tree already lists the projects the user coordinates. */
  private needsCoordinatorCheck(artifactType: CreatableArtifactType): boolean {
    return artifactType !== 'meeting' && COMMITTEE_WRITE_ARTIFACT_TYPES.includes(artifactType);
  }

  /** Asks for the meeting tree only when its answer decides the empty state: a vote or survey with nothing else to create in. */
  private initCoordinatesMeetings(): Signal<boolean | null> {
    const needed = computed(() => this.needsCoordinatorCheck(this.artifactType()) && this.noDirectOrWriterTargets());
    return toSignal(
      toObservable(needed).pipe(
        distinctUntilChanged(),
        switchMap((isNeeded): Observable<boolean | null> => {
          if (!isNeeded) {
            return of(null);
          }
          return this.pickerService.getTree('meeting').pipe(
            map((meetingTree) => meetingTree.projects.length > 0 || meetingTree.committees.length > 0),
            startWith(null),
            catchError((error) => {
              console.error('Failed to check meeting coordinator access for the create picker:', error);
              return of(null);
            })
          );
        })
      ),
      { initialValue: null }
    );
  }

  private initSearchResult(): Signal<CreatePickerResultSet> {
    return toSignal(
      // The type is part of the query: changing it in the dialog's type field searches again for the new one.
      combineLatest([this.searchControl.valueChanges.pipe(startWith(''), distinctUntilChanged()), toObservable(this.artifactType)]).pipe(
        tap(() => this.searchLoadedSignal.set(false)),
        // The debounce lives INSIDE switchMap's inner observable (not as its own operator before
        // it) so a new keystroke cancels it immediately, whether the prior term is still waiting
        // out its debounce window or already has a request in flight — otherwise a slow request
        // for a stale term could resolve after the user has moved on to a new term but before the
        // new term's own debounce fires, briefly showing/selecting results for a query that's no
        // longer on screen.
        switchMap(([term, artifactType]) =>
          timer(SEARCH_DEBOUNCE_MS).pipe(
            switchMap(() => {
              const trimmed = term.trim();
              if (trimmed.length < CREATE_PICKER_MIN_SEARCH_LENGTH) {
                return of(EMPTY_CREATE_PICKER_RESULT);
              }
              // No catchError here — CreateTargetPickerService.search() already fails closed to EMPTY_CREATE_PICKER_RESULT.
              return this.pickerService.search(trimmed, artifactType);
            })
          )
        ),
        tap(() => this.searchLoadedSignal.set(true))
      ),
      { initialValue: EMPTY_CREATE_PICKER_RESULT }
    );
  }
}
