// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgClass } from '@angular/common';
import { afterRenderEffect, Component, computed, ElementRef, inject, input, type Signal } from '@angular/core';
import type { MeetingComposerRailRow, MeetingComposerSection, MeetingComposerSectionId } from '@lfx-one/shared/interfaces';

import { MeetingComposerFormService } from './meeting-composer-form.service';
import { MeetingComposerService } from './meeting-composer.service';

/**
 * Section navigation for the meeting composer (GH-1459).
 * @description Create mode is a progress stepper: a completed section shows its own icon in blue, the
 * current one is filled, and a visited-but-invalid required section carries an attention dot. Rows the
 * organizer hasn't reached yet are inert — reachable means visited, or the one section past the furthest
 * they've been, and never past a required section that still has holes in it. Edit and duplicate modes are free
 * navigation (#6847) — both hydrate from an existing meeting before the organizer sees the form, so there is no
 * "furthest reached" frontier to enforce. `compact` renders either mode as a horizontal chip row,
 * which is what the composer shows below `lg` where the rail column is hidden (GH-1462).
 */
@Component({
  selector: 'lfx-meeting-composer-rail',
  imports: [NgClass],
  templateUrl: './meeting-composer-rail.component.html',
})
export class MeetingComposerRailComponent {
  protected readonly composer = inject(MeetingComposerService);
  private readonly formService = inject(MeetingComposerFormService);
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);

  /**
   * Renders as a horizontal chip row instead of a vertical stepper.
   * @description What the composer shows below `lg`, where the rail column is hidden: the same rows,
   * laid out to fit above the section content.
   */
  public readonly compact = input(false);

  /** Narrower for a single-occurrence edit, which drops the series-only sections. */
  private readonly sections: Signal<readonly MeetingComposerSection[]> = this.formService.visibleSections;

  /**
   * Single mode source for layout and the active marker.
   * @description Read from the form service because that is what `sectionNeedsAttention` reads — the other
   * mode-dependent input to a row — and because `composer.context()` is written before `initialize()` runs,
   * so a context-derived reader would lead this one by a flush. Taking mode from both would render the flat
   * edit rows while numbering them like create-mode steps.
   * `needsHydration`, not `isEditMode`, because duplicate mode hydrates from a source meeting the same way
   * edit hydrates from the one being edited (#6847), and both want the flat free-nav rows rather than the
   * create-mode stepper.
   */
  protected readonly freeNavigation: Signal<boolean> = this.formService.needsHydration;

  protected readonly rows: Signal<MeetingComposerRailRow[]> = this.initRows();
  // Both layouts can be in the DOM at once, so their test ids have to differ.
  protected readonly testIdPrefix: Signal<string> = computed(() => (this.compact() ? 'meeting-composer-rail-compact' : 'meeting-composer-rail'));
  /**
   * Layout of the rail itself.
   * @description The create-mode stepper bleeds past its column by the rows' own side padding (`px-3.5`, the
   * preview card's inset), so each step's marker lines up with the preview card's border and the row
   * highlight extends beyond it on both sides. Edit rows keep their flush layout.
   */
  protected readonly navClass: Signal<string> = computed(() => {
    if (this.compact()) {
      return 'flex items-center gap-1 overflow-x-auto pb-1';
    }

    return this.freeNavigation() ? 'flex flex-col gap-[2px]' : '-mx-3.5 flex flex-col gap-[2px]';
  });
  // Edit and duplicate have no ordering and no Next/Back, so announcing a step would describe a wizard
  // that isn't there — matching what the desktop free-nav rows already do.
  protected readonly activeChipAriaCurrent: Signal<'step' | 'true'> = computed(() => (this.freeNavigation() ? 'true' : 'step'));

  public constructor() {
    // The chip row is wider than a phone, so a section reached from the footer would otherwise
    // highlight a chip scrolled off-screen. `afterRenderEffect` so the chip carrying the marker is the
    // freshly active one, and because it never runs during SSR.
    afterRenderEffect({
      earlyRead: () => {
        this.composer.activeSection();

        if (!this.compact()) {
          return null;
        }

        const chip = this.elementRef.nativeElement.querySelector<HTMLElement>('[data-active-chip]');

        // `min-[820px]:hidden` is a CSS breakpoint, not an input, so this component has no signal that
        // says whether its own chip row is on screen — at 820px and up the row is still in the DOM and
        // this query still finds the chip. `getClientRects()` is empty for anything `display: none`, which
        // is the one reliable read of "laid out" available here.
        return chip?.getClientRects().length ? chip : null;
      },
      // `scrollIntoView` reads layout before it scrolls, so it is a mixed read/write rather than the pure
      // write the `write` phase promises.
      mixedReadWrite: (chip) => chip()?.scrollIntoView({ block: 'nearest', inline: 'center' }),
    });
  }

  protected onSelect(row: MeetingComposerRailRow): void {
    if (row.active || !row.reachable) {
      return;
    }

    this.composer.setSection(row.section.id);
  }

  private initRows(): Signal<MeetingComposerRailRow[]> {
    return computed(() => {
      // FormGroup validity isn't reactive on its own — the revision signal is what makes it one.
      this.formService.revision();

      const sections = this.sections();
      const activeSection = this.composer.activeSection();
      const visited = this.composer.visitedSections();
      const validById = new Map<MeetingComposerSectionId, boolean>(sections.map((section) => [section.id, this.formService.isSectionValid(section.id)]));
      // A section only reads as done once the organizer has actually been there: Date & Schedule validates
      // straight out of the box from its defaults, and a check mark on a section nobody has opened yet
      // claims work that didn't happen.
      // Validity is checked for optional sections too. "Optional" means the organizer may leave it
      // empty, not that anything they type there is acceptable — an optional section holding an
      // invalid value (a malformed link, an over-long agenda) still blocks the save, and a check mark
      // over it points them away from the thing they have to fix.
      const isComplete = (section: MeetingComposerSection): boolean => visited.has(section.id) && (validById.get(section.id) ?? false);
      // Create mode advances one section at a time, so the frontier is the section right after the
      // furthest one visited. Edit mode has no order to respect.
      const frontier = sections.reduce((furthest, section, index) => (visited.has(section.id) ? index : furthest), 0) + 1;
      // Nothing past the first required section that still has holes in it: the rail can't be a way
      // around the footer's disabled Next. The footer asks the same service for the same number, so
      // neither control can be a way around the other.
      const blockedAt = this.formService.sectionAdvanceLimit();
      const freeNavigation = this.freeNavigation();

      return sections.map((section, index) => {
        const active = section.id === activeSection;

        return {
          section,
          active,
          complete: isComplete(section) && !active,
          // Shared with the compact badge in the host, so the two can't disagree about what needs fixing.
          needsAttention: this.formService.sectionNeedsAttention(section, visited),
          // `active ||`: the section the organizer is standing in is reachable by definition. Without
          // it, an active section past `blockedAt` — reached before its predecessor went invalid —
          // renders as locked, which reads as "you cannot be here" about the pane on screen.
          reachable: active || freeNavigation || (index <= blockedAt && (visited.has(section.id) || index <= frontier)),
          isLast: index === sections.length - 1,
        };
      });
    });
  }
}
