// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, inject, Injector, signal, Signal, WritableSignal } from '@angular/core';
import { Router } from '@angular/router';
import { CreateTargetPickerComponent } from '@components/create-target-picker/create-target-picker.component';
import { CREATABLE_ARTIFACTS, GROUPS_REDESIGN_FLAG } from '@lfx-one/shared/constants';
import { CreatableArtifactConfig, CreatableArtifactType, CreateArtifactDialogData, CreatePickerNode, ProjectContext } from '@lfx-one/shared/interfaces';
import { GroupComposerService } from '@app/modules/committees/group-composer/group-composer.service';
import { MeetingComposerService } from '@app/modules/meetings/meeting-composer/meeting-composer.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { LensService } from '@services/lens.service';
import { ProjectContextService } from '@services/project-context.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiSelectValueDirective } from '@shared/uikit/select/select-value.directive';

/**
 * The Create dialog: choose what to create, then where, then continue into that type's own create flow.
 * @description Step 1 offers the types: Meeting, Vote and Survey as cards, the others in a list below. Picking one moves to step 2, where
 * a type field can still change it and the target picker resolves the project or group. Every row the picker renders already passed an
 * access check, so a pick is always safe to act on. Opened with a type (a page's own Create CTA), the dialog starts on step 2.
 */
@Component({
  selector: 'lfx-create-artifact-dialog',
  imports: [CreateTargetPickerComponent, UiButtonComponent, UiModalComponent, UiOptionComponent, UiSelectComponent, UiSelectValueDirective],
  templateUrl: './create-artifact-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateArtifactDialogComponent {
  private readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
  private readonly data = inject<CreateArtifactDialogData | null>(DIALOG_DATA, { optional: true });
  private readonly router = inject(Router);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly lensService = inject(LensService);
  private readonly composer = inject(MeetingComposerService);
  private readonly groupComposer = inject(GroupComposerService);
  private readonly groupsRedesign = inject(FeatureFlagService).getBooleanFlag(GROUPS_REDESIGN_FLAG, false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly artifacts = CREATABLE_ARTIFACTS;
  protected readonly featuredArtifacts = CREATABLE_ARTIFACTS.filter((artifact) => artifact.featuredIcon);
  protected readonly otherArtifacts = CREATABLE_ARTIFACTS.filter((artifact) => !artifact.featuredIcon);

  /** The chosen type; null while the dialog is on step 1. */
  public readonly artifact: WritableSignal<CreatableArtifactConfig | null> = signal(this.findArtifact(this.data?.type));
  // "Create meeting", "Create mailing list".
  protected readonly createLabel: Signal<string> = computed(() => `Create ${this.artifact()?.label.toLowerCase() ?? ''}`);

  public readonly selectedTarget: WritableSignal<CreatePickerNode | null> = signal<CreatePickerNode | null>(null);
  protected readonly canContinue: Signal<boolean> = computed(() => this.artifact() !== null && this.selectedTarget() !== null);

  /** A step-1 choice: picks the type, then moves focus to the type field, as the card that had it is gone with step 1. */
  public chooseType(type: string): void {
    this.selectType(type);
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('[data-testid="create-artifact-type-field"] [role="combobox"]')?.focus(), {
      injector: this.injector,
    });
  }

  /** Picks the type, from a step-1 choice or the step-2 type field. A pick made for another type is dropped: its row may not offer the new one. */
  public selectType(type: string | null): void {
    const artifact = this.findArtifact(type);
    if (!artifact || artifact.type === this.artifact()?.type) return;
    this.artifact.set(artifact);
    this.selectedTarget.set(null);
  }

  public onTargetSelected(node: CreatePickerNode): void {
    this.selectedTarget.set(node);
  }

  // The picker's active result set just changed out from under the current pick (new search term,
  // or a switch between tree/search view) — clear it so Create can't fire on a row that's no
  // longer visible or selectable.
  public onSelectionCleared(): void {
    this.selectedTarget.set(null);
  }

  public onContinue(): void {
    const artifact = this.artifact();
    const target = this.selectedTarget();
    if (!artifact || !target) {
      return;
    }

    const context: ProjectContext =
      target.kind === 'project'
        ? { uid: target.uid, name: target.name, slug: target.slug }
        : { uid: target.projectUid, name: target.projectName, slug: target.projectSlug };

    // The group composer keeps its target to itself, so cancelling leaves the page's selection as it was.
    if (artifact.type === 'group' && this.groupsRedesign()) {
      this.groupComposer.open(context);
      this.dialogRef.close(true);
      return;
    }

    // Aligns `activeContext`'s lens-gated slot and the route prefix to the picked target's kind,
    // WITHOUT the persona-allowed-lens rejection `setLens()` applies elsewhere — the picker
    // already proved access to this specific target, so gating on the persona's lens set here
    // would only reject legitimate, already-authorized picks. See LensService.setContextLens.
    this.lensService.setContextLens(target.isFoundation ? 'foundation' : 'project');

    // `syncUrl: false` because the default rewrites the *current* page's history entry via
    // replaceState — the dialog is global to the rail, so that would re-point whatever page the
    // user opened it from. The create route carries the slug (and committee_uid) to the
    // destination instead; the meeting path below carries the uids directly, having no
    // destination to carry them to.
    this.setContext(target.isFoundation, context);

    // Meetings open their composer in place; every other type navigates to its `createRoute`.
    if (artifact.type === 'meeting') {
      this.openMeetingComposer(target, context);
    } else if (target.kind === 'project') {
      this.router.navigate([artifact.createRoute], { queryParams: { project: target.slug } });
    } else {
      this.router.navigate([artifact.createRoute], { queryParams: { project: target.projectSlug, committee_uid: target.uid } });
    }

    this.dialogRef.close(true);
  }

  public cancel(): void {
    this.dialogRef.close(false);
  }

  /**
   * Opens the composer over the page the rail was on, instead of routing to `/meetings/create`.
   * @description #1452 makes the composer an overlay every entry point raises in place. Routing
   * here would push a history entry that immediately replaces itself with the meetings list —
   * throwing away the page the organizer was reading to reach a list they did not ask for. That
   * URL stays, but only for what it is there for: a deep link, which has nowhere else to land.
   *
   * The drawer, not the quick dialog: the picker asked which artifact to create, not how much of
   * it to fill in. Quick create is a narrower field set the organizer opts into from the create
   * menu, so every other entry point lands on the surface that renders all five sections.
   */
  private openMeetingComposer(target: CreatePickerNode, context: ProjectContext): void {
    this.composer.open({
      mode: 'create',
      projectUid: context.uid,
      committeeUid: target.kind === 'committee' ? target.uid : undefined,
    });
  }

  private setContext(isFoundation: boolean, context: ProjectContext): void {
    if (isFoundation) {
      this.projectContextService.setFoundation(context, false);
    } else {
      this.projectContextService.setProject(context, false);
    }
  }

  private findArtifact(type: CreatableArtifactType | string | null | undefined): CreatableArtifactConfig | null {
    return CREATABLE_ARTIFACTS.find((candidate) => candidate.type === type) ?? null;
  }
}
