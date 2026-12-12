// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * The email preview must never bind a SCRAPED url into an `<img [src]>`.
 *
 * Doing so makes the OPERATOR'S browser issue the request, before campaign-service's dial-time
 * guard is involved -- that guard runs when the draft is staged, not when the preview renders.
 * `canonicalHttpUrl` cannot prevent it: a scraped hostname can resolve to an RFC1918 or loopback
 * address, and `referrerpolicy` suppresses the referrer without stopping the fetch.
 *
 * Asserted against the TEMPLATE SOURCE, deliberately. The first version of this test queried the
 * rendered DOM from the component spec and was VACUOUS -- the preview block does not render in
 * that harness (`querySelectorAll('img')` returned 0), so it survived re-introducing an
 * `<img [src]="heroUrl">`. The template text is what decides whether a request is issued, and it
 * is the only thing that can be checked without a browser.
 */
describe('campaigns email preview template', () => {
  const template = readFileSync(join(process.cwd(), 'src/app/modules/dashboards/campaigns/campaigns.component.html'), 'utf8');

  it('was read, so the assertions below are not vacuous', () => {
    expect(template.length).toBeGreaterThan(1000);
    expect(template).toContain('campaigns-email-preview');
  });

  /**
   * Asserted as "no `<img>` has a BOUND src" rather than as a denylist of two expressions.
   *
   * The first version rejected `[src]="heroUrl"` and `[src]="sponsor.logoUrl"` literally, and
   * rotted the moment the `as heroUrl` alias was removed -- `[src]="emailHeroImageUrl()"` is the
   * same vector and sailed past it. Any bound src on an `<img>` in this preview is a
   * browser-issued request for a value the component computed, which is the thing that must not
   * happen; a static `src` (a bundled asset) is fine and is not matched.
   */
  it('binds an img src only to the allowlisted preview URLs', () => {
    // FOUR sources, each vouched before it is bound, and no fifth:
    //
    // - `heroSrc`, which the template takes from `emailHeroPreviewUrl()`. That value is '' unless
    //   the URL is https, on an exact host in EMAIL_HERO_PREVIEW_HOSTS, with an image path and no
    //   query -- so the browser never fetches a scraped value off that list.
    // - `headerSrc`, the newsletter header the preview opens with, taken from
    //   `newsletterHeaderChoice().previewUrl`. The header control fills that only with a URL it
    //   vouches by the same discipline (`NewsletterHeaderImageComponent`): the previous issue's
    //   header on a HubSpot content host, a `blob:` of the file the operator picked (the browser's
    //   own copy; no request), or a pasted link on a HubSpot or EMAIL_HERO_PREVIEW_HOSTS host. A
    //   link anywhere else leaves it '' and the header is named, not loaded.
    // - `image.src`, each newsletter image slot's picture beside the preview, taken from
    //   `newsletterBodyImagePreviews()`, whose `src` is the slot control's `previewUrl` -- vouched by
    //   the same discipline as the header's (asserted against the slot control below).
    // - `surveyHeroPreviewUrl()`, bound twice (beside the survey picker, and in the preview) under the aliases
    //   `heroSrc` and `uploadedSrc`: a `blob:` of the file the operator picked, the browser's own copy, so no
    //   request leaves the page. Asserted below to be set from `URL.createObjectURL` alone.
    //
    // Every other bound src is still the vector this guards.
    const bound = template.match(/<img\b[^>]*\[src\]="[^"]*"/g) ?? [];
    expect(bound.map((tag) => tag.match(/\[src\]="([^"]*)"/)?.[1])).toEqual(['heroSrc', 'headerSrc', 'image.src', 'uploadedSrc', 'heroSrc']);
    expect(template).toMatch(/@if \(emailHeroPreviewUrl\(\); as heroSrc\)/);
    expect(template).toMatch(/@if \(surveyHeroPreviewUrl\(\); as heroSrc\)/);
    expect(template).toMatch(/@if \(surveyHeroPreviewUrl\(\); as uploadedSrc\)/);
    expect(template).toMatch(/@if \(newsletterHeaderChoice\(\)\.previewUrl; as headerSrc\)/);
    expect(template).toMatch(/@for \(image of newsletterBodyImagePreviews\(\); track image\.slot\)/);
    expect(template).toMatch(/@if \(image\.src\)/);
  });

  it("sets the survey hero preview only from the operator's own picked file", () => {
    const page = readFileSync(join(process.cwd(), 'src/app/modules/dashboards/campaigns/campaigns.component.ts'), 'utf8');
    const sets = [...page.matchAll(/surveyHeroPreviewUrl\.set\((.+?)\);/g)].map((match) => match[1].trim());
    expect(sets.length).toBeGreaterThan(0);
    for (const value of sets) {
      expect(['URL.createObjectURL(file)', "''"]).toContain(value);
    }
  });

  it("takes each image slot's preview src only from the slot control's vouched previewUrl", () => {
    // The page maps the slot's `previewUrl` straight through, and nothing else, into `src`.
    const page = readFileSync(join(process.cwd(), 'src/app/modules/dashboards/campaigns/campaigns.component.ts'), 'utf8');
    expect(page).toMatch(/src: choice\.previewUrl,/);
    // The slot control sets `previewUrl` only to a trusted-host URL, its own local `blob:` copy of
    // the picked file, or the previous image when HubSpot hosts it -- never to a raw link or notes URL.
    const slot = readFileSync(
      join(process.cwd(), 'src/app/modules/dashboards/campaigns/components/newsletter-body-images/newsletter-body-image-slot.component.ts'),
      'utf8'
    );
    const sources = [...slot.matchAll(/previewUrl: (.+?)(?:,\s*previewName|,\s*$)/gm)].map((match) => match[1].trim());
    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) {
      expect(['this.objectUrl()', 'trustedImagePreviewUrl(imageUrl, true)', 'this.previousThumbnail()']).toContain(source);
    }
    expect(slot).toMatch(/previousThumbnail: Signal<string> = computed\(\(\) => trustedImagePreviewUrl\(/);
  });

  it('has no img element anywhere in the template but the allowlisted previews', () => {
    // WHOLE template, not a region. The region-scoped version covered the first preview block
    // and missed the two A/B variant blocks, which render the same placeholder -- so a
    // reintroduced `<img>` in either was invisible to it. There is no `<img>` anywhere in this
    // template by design, which makes the broader assertion both simpler and stronger.
    //
    // Comment BODIES are excluded by splitting on comment boundaries: the preview documents why
    // an `<img [src]>` is not used, and matching that text would fail on the documentation of
    // the property asserted here. A strip-regex did this and was the incomplete-sanitization
    // shape CodeQL flags.
    const outsideComments = template
      .split('<!--')
      .map((part, index) => (index === 0 ? part : part.slice(part.indexOf('-->') + 3)))
      .join('');

    // The survey upload's picker preview, the newsletter header, the newsletter image slots' pictures, the survey
    // upload in the preview and the hero preview are the only `<img>`s, in template order, each bound to its vouched value.
    const images = outsideComments.match(/<img\b[^>]*>/g) ?? [];
    expect(images).toHaveLength(5);
    expect(images[0]).toContain('[src]="heroSrc"');
    expect(images[1]).toContain('[src]="headerSrc"');
    expect(images[2]).toContain('[src]="image.src"');
    expect(images[3]).toContain('[src]="uploadedSrc"');
    expect(images[4]).toContain('[src]="heroSrc"');
  });

  it('names the hero host instead, so the operator still knows a banner is coming', () => {
    expect(template).toContain('emailHeroImageHost()');
  });
});
