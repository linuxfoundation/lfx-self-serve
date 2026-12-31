// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Display order follows v2's Brand Book sections. The full editor also exposes the gateway's overview fields. */
export const MARKETING_OS_EDITOR_SECTIONS = [
  { key: 'identity', label: 'Identity', items: ['kit.name', 'kit.shortName', 'kit.website', 'chapter.summary', 'framework.tagline', 'kit.boilerplate'] },
  { key: 'messaging', label: 'Messaging framework', items: ['framework.vision', 'framework.mission', 'framework.positioning', 'pillars'] },
  { key: 'voice', label: 'Voice and writing', items: ['chapter.voice', 'traits', 'examples', 'kit.writingStyle', 'kit.formatting'] },
  { key: 'rules', label: 'Rules and vocabulary', items: ['rules', 'lookupRules', 'vocabulary'] },
  { key: 'visual', label: 'Look', items: ['colors', 'fonts', 'logos', 'kit.design', 'kit.photographyStyle', 'kit.illustrationStyle'] },
  { key: 'products', label: 'Products and proof', items: ['kit.products', 'features', 'differentiators'] },
  { key: 'audiences', label: 'Audiences and links', items: ['audiences', 'links'] },
  { key: 'assets', label: 'Assets', items: ['assets'] },
  { key: 'copy', label: 'Audience copy', items: ['copy'] },
  { key: 'claims', label: 'Proof points', items: ['claims'] },
  { key: 'overview', label: 'Additional guidance', items: ['chapter.audience', 'chapter.keyMessages', 'chapter.terminology', 'kit.introduction'] },
] as const;

export const MARKETING_OS_EDITOR_LABELS: Readonly<Record<string, string | undefined>> = {
  'kit.website': 'Website address',
  'chapter.summary': 'One-liner',
  'kit.boilerplate': 'Elevator pitch',
  'framework.positioning': 'Positioning statement',
  'chapter.voice': 'Voice and tone',
  'kit.products': 'What it offers',
  traits: 'Voice attributes',
  examples: 'Before and after examples',
  vocabulary: 'Vocabulary',
};

export const MARKETING_OS_EDITOR_HINTS: Readonly<Record<string, string | undefined>> = {
  'kit.shortName': 'What people call it day to day, if that differs.',
  'chapter.summary': 'One sentence saying what it is and who it is for.',
  'framework.vision': 'The world the company or project works toward. Internal, with a long shelf-life.',
  'framework.mission': 'What it does to get there. Internal, with a long shelf-life.',
  'framework.positioning':
    'Who it is for, the category it is in, and why it is different. For the industry, with a medium shelf-life. The tagline, for the audience, is under Identity.',
  'kit.formatting': 'Headings, lists, capitals, dates and numbers.',
  pillars: 'Three or four is best. Name each in your own words. Proof points are facts somebody can check.',
  rules: 'One rule per line. Agents read the first few with every message.',
  lookupRules: 'One rule per line. Agents look these up when needed.',
  differentiators: 'One per line.',
  vocabulary: 'A word to avoid, and what to say in its place.',
  examples: 'A sentence off-brand, then the same sentence on-brand.',
};
