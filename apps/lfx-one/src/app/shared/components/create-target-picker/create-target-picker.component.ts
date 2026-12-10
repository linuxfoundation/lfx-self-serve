// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, output, signal, Signal, WritableSignal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormControl } from '@angular/forms';
import { COMMITTEE_WRITE_ARTIFACT_TYPES, CREATABLE_ARTIFACTS, CREATE_PICKER_MIN_SEARCH_LENGTH, EMPTY_CREATE_PICKER_RESULT } from '@lfx-one/shared/constants';
import { CreatableArtifactType, CreatePickerAccessStep, CreatePickerNode, CreatePickerResultSet } from '@lfx-one/shared/interfaces';
import { createPickerNodeIcon, sortCreatePickerResult } from '@lfx-one/shared/utils';
import { OpenIntercomDirective } from '@shared/directives/open-intercom.directive';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { CreateTargetPickerService } from '@services/create-target-picker.service';
import { WriterGrantsService } from '@services/writer-grants.service';
import { combineLatest, distinctUntilChanged, filter, map, of, pairwise, startWith, switchMap, tap, timer } from 'rxjs';

import { CreateTargetTreeNodeComponent } from './create-target-tree-node.component';

const SEARCH_DEBOUNCE_MS = 300;

/**
 * Create-flow target picker (LFXV2-2838): a lazy direct-grant tree by default, switching to
 * type-ahead search (≥2 chars) whose results are batch-access-checked per page. This component
 * never pulls the full project list, and it renders committee rows too where the artifact type
 * allows a committee-scoped writer to create against them.
 *
 * @description The tree lists foundations, then projects, then groups, each A–Z; Up and Down move between its rows. When the user can
 * create the type nowhere, the picker shows an empty state that says how to get access instead of the field.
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

  protected readonly nodeIcon = createPickerNodeIcon;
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
  protected readonly loaded: Signal<boolean> = computed(() => (this.isSearching() ? this.searchLoaded() : this.treeLoaded()));
  protected readonly isEmpty: Signal<boolean> = computed(() => {
    const result = this.activeResult();
    return this.loaded() && result.projects.length === 0 && result.committees.length === 0;
  });

  /**
   * True when the user can create this type nowhere: the direct-grant tree is empty and the writer summary, which also counts inherited and
   * global grants, settled with none. A user with an inherited grant only still gets the field, as their targets are found by searching.
   */
  protected readonly noAccess: Signal<boolean> = computed(() => {
    const tree = this.treeResult();
    return (
      this.treeLoaded() &&
      tree.projects.length === 0 &&
      tree.committees.length === 0 &&
      this.writerGrants.summaryResolved() &&
      !this.writerGrants.lookupFailed() &&
      !this.writerGrants.hasWriterFoundation() &&
      !this.writerGrants.hasWriterProject()
    );
  });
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

  /** Up and Down move focus between the rows' pick buttons, Home and End to the first and last; Tab still reaches every control. */
  protected onTreeKeydown(event: KeyboardEvent): void {
    const rows = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-tree-row]'));
    const current = rows.indexOf(event.target as HTMLElement);
    if (current === -1) return;
    const next = this.nextRowIndex(event.key, current, rows.length);
    if (next === null) return;
    event.preventDefault();
    rows[next].focus();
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
        tap(() => this.treeLoadedSignal.set(false)),
        switchMap((artifactType) => this.pickerService.getTree(artifactType)),
        map(sortCreatePickerResult),
        tap(() => this.treeLoadedSignal.set(true))
      ),
      { initialValue: EMPTY_CREATE_PICKER_RESULT }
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
