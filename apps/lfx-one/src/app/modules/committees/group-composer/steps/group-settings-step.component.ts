// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, inject, Injector, input, output, Signal, viewChild } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import {
  COMMITTEE_SETTINGS_FEATURES,
  GROUP_CHAT_CHANNEL_MAX_LENGTH,
  GROUP_FEATURE_TONES,
  GROUP_JOIN_MODE_CHOICES,
  GROUP_MEMBER_VISIBILITY_CHOICES,
  PHONE_MEDIA_QUERY,
} from '@lfx-one/shared/constants';
import type { GroupFeatureRow, GroupLinkHint, GroupsIOMailingList, UiTone } from '@lfx-one/shared/interfaces';
import { getChatPlatformIcon, getChatPlatformLabel, getMailingListEmail, getRepoPlatformIcon, getRepoPlatformLabel } from '@lfx-one/shared/utils';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiChoiceboxGroupComponent } from '@shared/uikit/choicebox/choicebox-group.component';
import { UiChoiceboxComponent } from '@shared/uikit/choicebox/choicebox.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiToggleComponent } from '@shared/uikit/toggle/toggle.component';
import { controlValueSignal, touchedInvalidSignal } from '@shared/utils/form-control-signals.util';
import { injectIsMobileViewport } from '@shared/utils/mobile-viewport.util';
import { switchMap } from 'rxjs';

/** Step 3 of the Create Group composer: join mode, member visibility, connected channels and group features. */
@Component({
  selector: 'lfx-group-settings-step',
  imports: [
    ReactiveFormsModule,
    UiBadgeComponent,
    UiButtonComponent,
    UiChoiceboxGroupComponent,
    UiChoiceboxComponent,
    UiInputComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiToggleComponent,
  ],
  templateUrl: './group-settings-step.component.html',
})
export class GroupSettingsStepComponent {
  private readonly injector = inject(Injector);

  public readonly form = input.required<FormGroup>();
  /** Chosen group type; Board-only features are hidden for other types. */
  public readonly category = input<string | null>(null);
  /** Project mailing lists the user can link. */
  public readonly mailingLists = input<GroupsIOMailingList[]>([]);
  /** True when the project's mailing lists could not be loaded. */
  public readonly mailingListsLoadFailed = input(false);
  /** True while the project's mailing lists are loading. */
  public readonly mailingListsLoading = input(false);

  public readonly retryMailingLists = output<void>();

  private readonly addListButton = viewChild('addListButton', { read: UiButtonComponent });
  private readonly removeListButton = viewChild('removeListButton', { read: UiButtonComponent });

  protected readonly joinModes = GROUP_JOIN_MODE_CHOICES;
  protected readonly chatMaxLength = GROUP_CHAT_CHANNEL_MAX_LENGTH;
  protected readonly visibilities = GROUP_MEMBER_VISIBILITY_CHOICES;
  protected readonly phone: Signal<boolean> = injectIsMobileViewport(PHONE_MEDIA_QUERY);

  private readonly chatValue = controlValueSignal<string>(this.form, 'chat_channel');
  private readonly repositoryValue = controlValueSignal<string>(this.form, 'repository');
  private readonly chatInvalid = touchedInvalidSignal(this.form, 'chat_channel');
  private readonly repositoryInvalid = touchedInvalidSignal(this.form, 'repository');
  private readonly mailingListUid = controlValueSignal<string>(this.form, 'mailing_list_uid');
  // Feature toggles read several controls, so they follow the form's event stream.
  private readonly formEvent = toSignal(toObservable(this.form).pipe(switchMap((form) => form.events)));

  protected readonly chat: Signal<GroupLinkHint> = this.linkPlatform(this.chatValue, getChatPlatformLabel, getChatPlatformIcon, 'Chat channel');
  protected readonly repository: Signal<GroupLinkHint> = this.linkPlatform(this.repositoryValue, getRepoPlatformLabel, getRepoPlatformIcon, 'Website');
  protected readonly chatError: Signal<string> = computed(() => (this.chatInvalid() ? 'Please enter a valid URL' : ''));
  protected readonly repositoryError: Signal<string> = computed(() => (this.repositoryInvalid() ? 'Please enter a valid URL' : ''));
  protected readonly selectedList: Signal<GroupsIOMailingList | null> = this.initSelectedList();
  protected readonly selectedListEmail: Signal<string> = computed(() => getMailingListEmail(this.selectedList()));
  protected readonly mailingListEmpty: Signal<string> = computed(() =>
    this.mailingLists().length ? 'No mailing list associated. Use “Add list” to link one.' : 'This project has no mailing list you can link.'
  );
  protected readonly features: Signal<GroupFeatureRow[]> = this.initFeatures();

  protected setMailingList(uid: string | null): void {
    const control = this.form().controls['mailing_list_uid'];
    control.setValue(uid);
    control.markAsDirty();
    // The button that had focus is replaced, so focus moves to its counterpart once it renders.
    afterNextRender(() => (uid ? this.removeListButton() : this.addListButton())?.focus(), { injector: this.injector });
  }

  /** Stores a link without the spaces a paste can bring along. */
  protected trimLink(name: 'chat_channel' | 'repository'): void {
    const control = this.form().controls[name];
    const value = control.value ?? '';
    if (value !== value.trim()) {
      control.setValue(value.trim());
    }
  }

  /** Icon and hint for a link field; a URL on no known platform keeps the generic ones. */
  private linkPlatform(
    link: Signal<string | null>,
    label: (url: string) => string,
    icon: (url: string) => string,
    unknownLabel: string
  ): Signal<GroupLinkHint> {
    return computed(() => {
      const value = link() ?? '';
      const platform = label(value);
      if (platform === unknownLabel) return { icon: 'fa-light fa-link', hint: 'The platform is auto-detected from the URL.' };
      return { icon: icon(value), hint: `${platform} detected` };
    });
  }

  private initSelectedList(): Signal<GroupsIOMailingList | null> {
    return computed(() => {
      const uid = this.mailingListUid();
      return this.mailingLists().find((list) => list.uid === uid) ?? null;
    });
  }

  private initFeatures(): Signal<GroupFeatureRow[]> {
    // Off tiles are neutral; on tiles fill with the feature's tone.
    const fills: Record<UiTone, string> = {
      accent: 'bg-blue-500',
      success: 'bg-emerald-600',
      feature: 'bg-violet-500',
      warning: 'bg-amber-500',
      danger: 'bg-red-600',
      neutral: 'bg-gray-600',
    };

    return computed(() => {
      this.formEvent();
      const category = this.category();
      return COMMITTEE_SETTINGS_FEATURES.filter((feature) => !feature.categories || (!!category && feature.categories.includes(category))).map((feature) => {
        const on = this.form().controls[feature.key].value === true;
        return {
          feature,
          on,
          icon: on ? feature.icon.replace('fa-light', 'fa-solid') : feature.icon,
          tileClass: on ? `${fills[GROUP_FEATURE_TONES[feature.key] ?? 'accent']} text-white` : 'bg-gray-50 text-gray-600 opacity-60 grayscale',
        };
      });
    });
  }
}
