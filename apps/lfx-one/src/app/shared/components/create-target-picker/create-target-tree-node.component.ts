// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  Signal,
  viewChild,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CreatableArtifactType, CreatePickerNode } from '@lfx-one/shared/interfaces';
import { createPickerNodeIcon, sortCreatePickerResult } from '@lfx-one/shared/utils';
import { CreateTargetPickerService } from '@services/create-target-picker.service';
import { Subscription } from 'rxjs';

/**
 * One row of the create picker's lazy direct-grant tree — recursively renders its own children
 * once expanded. Both `project` and `committee` nodes can have children (subprojects +
 * committees under a project; child committees under a committee), so this is a single
 * self-referencing component rather than separate project/committee renderers.
 *
 * A row loads its children ahead of any expand, once it scrolls into view, so its chevron shows only when it has some and opening it is
 * instant. Only rows in view load, which bounds the requests under a foundation with many projects.
 */
@Component({
  selector: 'lfx-create-target-tree-node',
  imports: [CreateTargetTreeNodeComponent],
  templateUrl: './create-target-tree-node.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The row's wrapper is the tree item, so the host itself stays out of the accessibility tree.
  host: { role: 'none' },
})
export class CreateTargetTreeNodeComponent {
  private readonly pickerService = inject(CreateTargetPickerService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  /** Watches for the row scrolling into view, until its children load. */
  private visibility?: IntersectionObserver;

  public readonly node = input.required<CreatePickerNode>();
  public readonly artifactType = input.required<CreatableArtifactType>();
  public readonly depth = input(0);
  public readonly selectedKey = input<string | null>(null);

  public readonly nodeSelected = output<CreatePickerNode>();

  private readonly toggleButton = viewChild<ElementRef<HTMLButtonElement>>('toggleButton');
  private readonly rowButton = viewChild.required<ElementRef<HTMLButtonElement>>('rowButton');

  protected readonly expanded: WritableSignal<boolean> = signal(false);
  protected readonly loadingChildren: WritableSignal<boolean> = signal(false);
  protected readonly childrenLoaded: WritableSignal<boolean> = signal(false);
  // Distinct from `children().length === 0`: a confirmed-empty leaf (successful load, zero
  // children) must not retry on every re-expand the way a genuinely failed request should.
  protected readonly loadFailed: WritableSignal<boolean> = signal(false);
  protected readonly children: WritableSignal<CreatePickerNode[]> = signal<CreatePickerNode[]>([]);

  // Tracks the in-flight getChildren() request so a retry (collapse + re-expand before the first
  // one resolves) cancels it instead of racing it — otherwise a slow first response landing after
  // a successful retry can overwrite `children` with its own (possibly empty) result.
  private childrenSubscription?: Subscription;

  protected readonly key: Signal<string> = computed(() => `${this.node().kind}:${this.node().uid}`);
  protected readonly isSelected: Signal<boolean> = computed(() => this.selectedKey() === this.key());
  protected readonly label: Signal<string> = computed(() => this.node().name);
  protected readonly icon: Signal<string> = computed(() => createPickerNodeIcon(this.node()));
  /**
   * The chevron shows once the row's children have loaded and there are some. A failed load shows it too, as opening the row retries the
   * load. It stays through that retry, open or closed, as the failure is cleared only once the retry answers; while the first load runs,
   * the space stays empty.
   */
  protected readonly hasToggle: Signal<boolean> = computed(() => this.loadFailed() || (this.childrenLoaded() && this.children().length > 0));
  // Exact px: 8px plus 20px a level.
  protected readonly indent: Signal<number> = computed(() => 8 + this.depth() * 20);

  public constructor() {
    afterNextRender(() => this.loadChildrenWhenVisible());
    this.destroyRef.onDestroy(() => this.visibility?.disconnect());
  }

  protected toggleExpand(event: Event): void {
    event.stopPropagation();
    if (this.expanded()) {
      this.expanded.set(false);
      return;
    }
    this.expanded.set(true);
    // Retry on a failed load, not on a confirmed-empty one — a real leaf (successfully loaded,
    // zero children) must not refetch on every re-expand the way a transient failure should.
    if (!this.childrenLoaded() || this.loadFailed()) {
      this.loadChildren();
    }
  }

  protected select(): void {
    this.nodeSelected.emit(this.node());
  }

  protected onChildSelected(node: CreatePickerNode): void {
    this.nodeSelected.emit(node);
  }

  /** Loads the row's children once it comes within the tree's scroll area, or straight away where the browser can't tell. */
  private loadChildrenWhenVisible(): void {
    const row = this.rowButton().nativeElement;
    if (typeof IntersectionObserver === 'undefined') {
      this.loadChildren();
      return;
    }
    this.visibility = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        this.visibility?.disconnect();
        this.visibility = undefined;
        this.loadChildren();
      },
      // A little past the visible edge, so rows scrolled to next already know.
      { root: row.closest('[role="tree"]'), rootMargin: '120px 0px' }
    );
    this.visibility.observe(row);
  }

  private loadChildren(): void {
    this.loadingChildren.set(true);
    this.childrenSubscription?.unsubscribe();
    const target = this.node();
    this.childrenSubscription = this.pickerService
      .getChildren(target.kind, target.uid, this.artifactType())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          const sorted = sortCreatePickerResult(result);
          const children = [...sorted.projects, ...sorted.committees];
          // A row with no children loses its chevron. Focus on it would drop to the page, so it moves to the row's own button first.
          const toggle = this.toggleButton()?.nativeElement;
          const toggleFocused = children.length === 0 && !!toggle && toggle.ownerDocument.activeElement === toggle;
          this.children.set(children);
          this.loadingChildren.set(false);
          this.loadFailed.set(false);
          this.childrenLoaded.set(true);
          if (children.length === 0) this.expanded.set(false);
          if (toggleFocused) {
            afterNextRender(() => this.rowButton().nativeElement.focus(), { injector: this.injector });
          }
        },
        error: (error) => {
          console.error('Failed to load create-picker children:', error);
          this.loadingChildren.set(false);
          this.loadFailed.set(true);
        },
      });
  }
}
