// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Injectable, Signal, signal } from '@angular/core';
import { UserMetadata } from '@lfx-one/shared/interfaces';

/**
 * Every profile field saved this session, newest value each, kept for the whole app so a page that loads the profile after a
 * save (the Profile page after Personal information, #6082) can lay the saves over a profile GET that may still return the
 * values from before them. Each editor reachable with the redesign on records its saves (Account & Settings through
 * `AccountProfileService`, the Mentorship profile card directly) and `UserService` records uploaded photos, so a later save wins.
 */
@Injectable({ providedIn: 'root' })
export class ProfileSavedFieldsService {
  private readonly saved = signal<Partial<UserMetadata>>({});

  public readonly fields: Signal<Partial<UserMetadata>> = this.saved.asReadonly();
  /** A photo upload or removal in flight, from any page: the Profile page and Personal information each hold their own profile
   * service, so the photo writes are tracked here, where both see them and neither can start one over the other. */
  public readonly avatarUploading = signal(false);
  public readonly avatarRemoving = signal(false);

  /** Records a save. Keys left undefined were not sent, so the stored value stands; a cleared field is '' and is kept. */
  public record(metadata: Partial<UserMetadata>): void {
    const defined = Object.fromEntries(Object.entries(metadata).filter(([, value]) => value !== undefined)) as Partial<UserMetadata>;
    this.saved.update((saved) => ({ ...saved, ...defined }));
  }
}
