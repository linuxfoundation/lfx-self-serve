// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MarketingOsBrandBookDraft } from '@lfx-one/shared/interfaces';
import { marketingOsApprovedMaterials as approvedMaterials, marketingOsSafeUrl } from '@lfx-one/shared/utils';

export { approvedMaterials };

/** Only externally shareable material belongs in the archive. */
export function mediaKit(book: MarketingOsBrandBookDraft, today: string) {
  const { kit, framework } = book;
  const { claims, sharedLogos, assets } = approvedMaterials(book, today);
  const rows: [string, string | undefined][] = [
    ['Name', kit?.name],
    ['Website', marketingOsSafeUrl(kit?.website) ?? undefined],
    ['Tagline', framework?.tagline],
    ['Short introduction', kit?.introduction],
    ['About', kit?.boilerplate],
    ['Mission', framework?.mission],
    ['Products', kit?.products],
  ];
  for (const item of claims) rows.push(['Fact', item.text + '\nSource: ' + item.source + '. Use through ' + item.expiresOn + '.']);
  for (const c of kit?.colors ?? []) rows.push(['Color · ' + c.name, c.value]);
  for (const f of kit?.fonts ?? []) rows.push(['Font · ' + f.name, f.family]);
  for (const item of assets) {
    if (item.usage !== 'unrestricted' && item.usage !== 'media-kit') continue;
    rows.push([
      item.label,
      [
        item.text,
        marketingOsSafeUrl(item.url),
        item.purpose,
        item.usage === 'media-kit' ? 'Media kit only' : 'Unrestricted',
        item.partner && 'Partner: ' + item.partner,
        item.attribution && 'Credit: ' + item.attribution,
        item.clearSpace && 'Clear space: ' + item.clearSpace + ' px',
        item.expiresOn && 'Use through ' + item.expiresOn,
      ]
        .filter(Boolean)
        .join('\n'),
    ]);
  }
  for (const logo of sharedLogos) rows.push(['Logo · ' + logo.label, logo.url]);
  return {
    text: rows
      .filter(([, value]) => !!value?.trim())
      .map(([label, value]) => label + '\n' + value)
      .join('\n\n'),
    logos: sharedLogos,
  };
}
