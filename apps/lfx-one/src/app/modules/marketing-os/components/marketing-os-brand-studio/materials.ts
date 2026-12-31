// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MarketingOsBrandBookDraft } from '@lfx-one/shared/interfaces';
import { marketingOsSafeUrl } from '@lfx-one/shared/utils';

/** A positive list, as in v2 approved-materials. Never search private input, source excerpts or discouraged wording. */
export function approvedMaterials(book: MarketingOsBrandBookDraft, today: string) {
  const { kit, framework } = book;
  const copy: { label: string; text: string }[] = [];
  const add = (label: string, text?: string) => {
    if (text?.trim()) copy.push({ label, text });
  };
  const claims = kit?.claims?.filter((c) => c.verifiedOn <= today && today <= c.expiresOn) ?? [];
  add('Tagline', framework?.tagline);
  add('Short introduction', book.summary.text);
  add('Boilerplate', kit?.boilerplate);
  kit?.audiences?.forEach((a) => add('Audience · ' + a.name, a.description));
  kit?.copy?.forEach((a) => add('Audience · ' + a.audience + ' · ' + a.purpose, a.text));
  claims.forEach((c) => add('Proof · ' + c.source + ' · ' + c.verifiedOn + ' – ' + c.expiresOn, c.text));
  add('Vision', framework?.vision);
  add('Mission', framework?.mission);
  add('Positioning', framework?.positioning);
  add('Products', kit?.products);
  kit?.features?.forEach((a) => add('Feature · ' + a.name, a.description));
  framework?.pillars.forEach((p) => {
    add('Key message · ' + p.title, p.message);
    add('Value proposition · ' + p.title, p.value);
    [p.proof, ...(p.proofPoints ?? [])].forEach((text) => add('Proof point · ' + p.title, text));
    [p.soundBites, ...(p.quotes ?? [])].forEach((text) => add('Sound bite · ' + p.title, text));
  });
  kit?.examples?.forEach((a) => add('Writing example', a.after));
  kit?.vocabulary?.forEach((a) => add('Preferred wording', a.use));
  kit?.colors?.forEach((a) => add('Color · ' + a.name, a.value));
  kit?.fonts?.forEach((a) => add('Font · ' + a.name, a.family));
  [...(kit?.rules ?? []), ...(kit?.lookupRules ?? [])].forEach((rule) => add('Rule', rule));

  // A managed address follows its own terms even if it is also listed as an ordinary logo.
  const managed = new Set(kit?.assets?.map((a) => a.url));
  const replaced = new Set(kit?.assets?.map((a) => a.replaces));
  const assets = (kit?.assets ?? []).filter((a) => !replaced.has(a.id) && (!a.expiresOn || a.expiresOn >= today));
  const links = (kit?.links ?? []).filter((a) => !managed.has(a.url) && marketingOsSafeUrl(a.url) && /\btemplates?\b/i.test(a.label));
  const logos = (kit?.logos ?? []).filter((a) => !managed.has(a.url) && marketingOsSafeUrl(a.url));
  const sharedLogos = [...logos];
  for (const asset of assets) {
    const { url, label, usage, kind } = asset;
    if (!url || !marketingOsSafeUrl(url)) continue;
    if ((usage === 'unrestricted' || usage === 'media-kit') && (kind === 'logo' || kind === 'lockup')) sharedLogos.push({ url, label });
    if (usage !== 'unrestricted') continue;
    if (kind === 'template') links.push({ url, label });
    if (kind === 'logo') logos.push({ url, label });
  }
  return { copy, logos, links, assets, claims, sharedLogos };
}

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
