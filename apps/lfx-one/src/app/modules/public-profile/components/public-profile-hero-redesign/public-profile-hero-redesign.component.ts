// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, signal } from '@angular/core';
import { MarkdownRendererComponent } from '@components/markdown-renderer/markdown-renderer.component';
import { PUBLIC_PROFILE_HERO_COPY } from '@lfx-one/shared/constants';
import { PublicProfileBasic } from '@lfx-one/shared/interfaces';
import { isValidUrl, resolveAffiliationCompany } from '@lfx-one/shared/utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';

/**
 * The public profile hero (#6089): no card chrome, a cover the avatar overlaps, the name with
 * GitHub and LinkedIn icon links, "{Title} at {Company}" and the owner's current Bio, or the legacy About when there is no Bio.
 */
@Component({
  selector: 'lfx-public-profile-hero-redesign',
  imports: [MarkdownRendererComponent, UiButtonComponent],
  templateUrl: './public-profile-hero-redesign.component.html',
  styleUrl: './public-profile-hero-redesign.component.scss',
})
export class PublicProfileHeroRedesignComponent {
  public readonly basic = input<PublicProfileBasic | null>(null);
  /** The legacy About text from the old profile, shown only when `basic.Bio` is empty. */
  public readonly about = input<string>('');

  protected readonly copy = PUBLIC_PROFILE_HERO_COPY;

  protected readonly name = computed(() => this.basic()?.Name?.trim() || 'LFX Contributor');
  protected readonly title = computed(() => this.basic()?.Title?.trim() || '');
  protected readonly bio = computed(() => this.basic()?.Bio?.trim() || '');
  protected readonly accountLogo = computed(() => this.basic()?.AccountLogoURL?.trim() || '');
  // "Individual" is an upstream placeholder for "no employer", so it is hidden.
  protected readonly company = computed(() => resolveAffiliationCompany(this.basic()));

  // Prefers the uploaded avatar (guessed from the username, so it may not exist) over the LogoURL, falling back once the
  // uploaded one errors, tracked by the exact URL that failed (LFXV2-2628).
  private readonly erroredAvatarUrl = signal<string | null>(null);
  protected readonly avatarImage = computed(() => {
    const basic = this.basic();
    const uploaded = basic?.avatarUrl?.trim();
    if (uploaded && this.erroredAvatarUrl() !== uploaded) {
      return uploaded;
    }
    return basic?.LogoURL?.trim() || '';
  });

  /** A picture that failed to load with nothing left to fall back to, so the person icon shows. */
  private readonly failedImage = signal<string | null>(null);

  protected readonly photo = computed(() => {
    const image = this.avatarImage();
    return image && image !== this.failedImage() ? image : '';
  });
  protected readonly github = computed(() => {
    const basic = this.basic();
    const handle = basic ? this.githubUsername(basic) : null;
    return handle ? { handle, url: `https://github.com/${encodeURIComponent(handle)}` } : null;
  });
  protected readonly linkedIn = computed(() => {
    const url = this.linkedInUrl(this.basic()?.LinkedInID);
    return url ? { handle: this.linkedInHandle(url), url } : null;
  });

  /**
   * The uploaded photo falls back to the profile's logo; once that fails too, the person icon shows. Keyed on the URL that
   * failed, so a late or replayed error from the uploaded photo can't hide a logo that loaded.
   */
  protected onPhotoError(url: string): void {
    if (url === this.basic()?.avatarUrl?.trim()) {
      this.erroredAvatarUrl.set(url);
      // A logo at the same URL would fail the same way, so the person icon shows at once.
      if (this.avatarImage() !== url) return;
    }
    this.failedImage.set(url);
  }

  private githubUsername(basic: PublicProfileBasic): string | null {
    const fromIdentity = basic.Identities?.find((identity) => identity.Username?.trim())?.Username?.trim();
    return fromIdentity || basic.GithubID?.trim() || null;
  }

  private linkedInUrl(value: string | undefined): string | null {
    const vanity = value?.trim();
    if (!vanity) {
      return null;
    }
    return isValidUrl(vanity) ? vanity : `https://www.linkedin.com/in/${encodeURIComponent(vanity)}`;
  }

  // The vanity name from a LinkedIn profile URL, for the link's label; the URL itself when it has no /in/ path.
  private linkedInHandle(url: string): string {
    const match = /linkedin\.com\/in\/([^/?#]+)/i.exec(url);
    if (!match) return url;
    // A malformed escape in a URL the owner typed shows as written rather than breaking the hero.
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
}
