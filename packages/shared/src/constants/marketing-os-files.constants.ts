// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Matches the private file service. The server checks names, contents and permissions independently. */
export const MARKETING_OS_FILE_MIMES: Readonly<Record<string, string>> = {
  md: 'text/markdown',
  txt: 'text/plain',
  html: 'text/html',
  json: 'application/json',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};
export const MARKETING_OS_FILE_LIMIT = 20_000_000;

export const MARKETING_OS_BRAND_STARTERS = [
  { title: 'Review wording', text: 'Check this draft against our approved Brand Book and explain any changes: ' },
  { title: 'Adapt the tone', text: 'Rewrite this for our audience using the approved voice and writing guidelines: ' },
  { title: 'Check a claim', text: 'Does our approved messaging support this claim? Cite the relevant section: ' },
];
