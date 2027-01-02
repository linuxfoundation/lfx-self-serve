// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { lfxColors } from '@lfx-one/shared/constants';
import type { MarketingOsBrandBook, MarketingOsBrandBookEntry, MarketingOsBrandBookSection } from '@lfx-one/shared/interfaces';
import { escapeHtml, marketingOsApprovedMaterials, marketingOsBookSections, marketingOsDraftFromBook } from '@lfx-one/shared/utils';

import { marketingOsLogoSvg } from './marketing-os-brand-pdf.helper';

/** A standalone, script-free edition. Only bundled artwork can become an image. */
export function marketingOsBrandHtml(book: MarketingOsBrandBook, foundationName: string, foundationId: string): string {
  const draft = marketingOsDraftFromBook(book);
  const name = escapeHtml(draft.kit?.name || foundationName);
  const sections = marketingOsBookSections(draft);
  const logos = new Map<string, string>();
  if (foundationId === 'tlf') {
    for (const { url, label } of marketingOsApprovedMaterials(draft, new Date().toISOString().slice(0, 10)).logos) {
      const svg = marketingOsLogoSvg(url);
      if (svg)
        logos.set(
          url,
          `<img class="${url.endsWith('-white.svg') ? 'reverse' : 'color'}" alt="${escapeHtml(label)}" src="data:image/svg+xml;base64,${svg.toString('base64')}">`
        );
    }
  }
  const cover = [...logos].find(([url]) => url.endsWith('horizontal-white.svg'))?.[1] ?? logos.values().next().value ?? '';
  const number = (i: number) => String(i + 1).padStart(2, '0');
  const date = new Date(book.approvedAt).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${name} — Brand Book</title><style>${styles()}</style></head>
<body><header><div class="wrap">${cover}
<p class="kicker">Brand Book${book.version ? ' &nbsp; / &nbsp; Version ' + escapeHtml(String(book.version)) : ''}</p>
<h1>${name}</h1>
${draft.framework?.tagline ? `<p class="lead">${escapeHtml(draft.framework.tagline)}</p>` : ''}
<p class="edition">Approved &nbsp; · &nbsp; ${date}</p></div></header>
<div class="wrap layout"><nav aria-label="Contents" id="contents"><h2>Contents</h2>
${sections.map((section, i) => `<a href="#s${i}"><b>${number(i)}</b> ${escapeHtml(section.label)}</a>`).join('')}
</nav><main>${sections
    .map(
      (section, i) => `<section id="s${i}"><h2><span>${number(i)}</span>${escapeHtml(section.label)}</h2>
${renderSection(section, logos)}<a class="back" href="#contents">Back to contents ↑</a></section>`
    )
    .join('')}
</main></div></body></html>`;
}

function renderSection(section: MarketingOsBrandBookSection, logos: Map<string, string>): string {
  const entry = ({ label, value, href }: MarketingOsBrandBookEntry) => {
    const text = escapeHtml(value);
    return `<div><dt>${escapeHtml(label)}</dt><dd>${href ? `<a href="${escapeHtml(href)}" rel="noreferrer">${text}</a>` : text}</dd></div>`;
  };
  switch (section.kind) {
    case 'text':
      return `<dl>${section.entries.map(entry).join('')}</dl>`;
    case 'records':
      return section.records
        .map((row) => {
          const logo = section.key === 'logos' ? row.find((item) => item.href)?.href : null;
          return `<article>${logo ? (logos.get(logo) ?? '') : ''}<dl>${row.map(entry).join('')}</dl></article>`;
        })
        .join('');
    case 'colors':
      // marketingOsBookSections validates all swatches as six-digit hex before assigning this kind.
      return `<ul>${section.swatches.map((c) => `<li><i style="background:${c.value}"></i>${escapeHtml(c.name)}<code>${c.value}</code></li>`).join('')}</ul>`;
    case 'list':
      return `<ol>${section.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol>`;
  }
}

function styles(): string {
  const { blue, gray, white } = lfxColors;
  return `
*{box-sizing:border-box}body{margin:0;color:${gray[800]};font:17px/1.65 system-ui,sans-serif;overflow-wrap:anywhere}
.wrap{max-width:1150px;margin:auto;padding:0 clamp(22px,5vw,72px)}
header{background:${blue[900]};color:white;padding:clamp(40px,7vw,80px) 0;border-bottom:6px solid ${blue[500]}}
img{display:block;max-width:100%;width:230px;height:108px;padding:16px;object-fit:contain;border-radius:6px}
.reverse{background:${blue[900]}}.color{background:${white}}header img{height:78px;margin-bottom:40px}header img.reverse{object-position:left;padding:0;width:200px}
.kicker,nav h2,dt{font:bold 13px/1.45 system-ui,sans-serif;letter-spacing:.09em;text-transform:uppercase}
.kicker{color:${blue[300]}}h1,h2,p,dl,dd{margin:0}h1{font-size:clamp(36px,6vw,68px);letter-spacing:-.045em;line-height:1.1;margin:14px 0 20px}
.lead{font:italic clamp(23px,3vw,32px)/1.4 Georgia,serif;max-width:36em}.edition{margin-top:32px;color:${blue[200]};font-size:14px}
.layout{display:grid;grid-template-columns:240px minmax(0,1fr);gap:clamp(36px,6vw,85px);padding-top:48px}
nav{position:sticky;top:20px;align-self:start;max-height:calc(100vh - 40px);overflow:auto;padding:4px 12px 8px 3px}
nav h2{margin-bottom:14px}nav a{display:flex;gap:14px;align-items:baseline;font-size:14px;padding:6px 0;color:${gray[700]};text-decoration:none}
a,dt,b,h2 span,li::marker{color:${blue[700]}}a{text-underline-offset:3px}a:hover,a:focus{text-decoration:underline;color:${blue[900]}}
b,h2 span,code{font:14px/1.5 ui-monospace,monospace}
section{scroll-margin-top:24px;padding-bottom:40px;margin-bottom:36px;border-bottom:1px solid ${gray[200]}}
section h2{display:flex;gap:16px;align-items:baseline;font-size:clamp(27px,4vw,36px);letter-spacing:-.035em;color:${blue[900]};line-height:1.15;margin-bottom:28px}
dl{display:grid;gap:24px}dt{margin-bottom:6px}dd,ol li{white-space:pre-line}
article{background:${gray[50]};border-left:3px solid ${blue[300]};margin:14px 0;padding:22px}article dl{gap:14px}article img{margin-bottom:20px}
ol{padding-left:24px}ol li{padding:0 0 18px 10px}li::marker{font-weight:700}
ul{list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(144px,100%),1fr));gap:18px;padding:0}
i,code{display:block}i{height:90px;border-radius:6px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.1);margin-bottom:10px}
.back{display:none}@media(max-width:800px){.layout{display:block;padding-top:28px}nav{position:static;max-height:none;columns:2 165px;margin-bottom:32px}nav h2{column-span:all}nav a{break-inside:avoid}.back{display:block;margin-top:20px;font-size:14px}}
@media print{body{font-size:11pt;print-color-adjust:exact}nav,.back{display:none}.layout{display:block}.wrap{padding:0 20pt}h2,dt{break-after:avoid}article,li,dl>div{break-inside:avoid}section{margin:24pt 0;padding:0 0 18pt}}`;
}
