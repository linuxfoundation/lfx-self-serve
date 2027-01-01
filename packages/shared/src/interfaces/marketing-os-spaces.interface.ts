// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Fields used to order My Day. The gateway scopes these to the current project and grant. */
export interface MarketingOsDayEvent {
  id: string;
  title: string;
  send: string;
  threshold: number | null;
  readings: readonly { actual: number; target: number }[];
  pace: { gap: number; alert: boolean };
  conflicts: readonly string[];
  method: { tagLink: boolean; checkAudience: boolean };
  done: readonly string[];
}

export interface MarketingOsPlaybookField {
  id: string;
  type: 'text' | 'textarea' | 'date' | 'url' | 'number' | 'select';
  label: string;
  placeholder?: string;
  helpText?: string;
  required?: boolean;
  defaultValue?: string;
  options?: readonly { value: string; label: string }[];
}

export interface MarketingOsPlaybook {
  slug: string;
  title: string;
  category: string;
  summary: string;
  inputs: readonly MarketingOsPlaybookField[];
  anchorDateField: string;
  deliverables: readonly MarketingOsPlaybookDeliverable[];
  routines: readonly { id: string; title: string; cron: string }[];
  actions: readonly { id: string; title: string; connector: string }[];
}

export interface MarketingOsPlaybookDeliverable {
  id: string;
  title: string;
  stage: number;
  summary: string;
  blockType: string;
}

export interface MarketingOsCampaignSummary {
  id: string;
  title: string;
  templateSlug: string;
  createdAt: string;
  templateTitle?: string;
  deliverableCounts?: { ready: number; total: number };
  nextMilestone?: { title: string; date: string } | null;
  milestones?: readonly { title: string; date: string }[];
}

export interface MarketingOsPlaybookOverview {
  templates: readonly MarketingOsPlaybook[];
  runs: readonly MarketingOsCampaignSummary[];
  events: readonly MarketingOsDayEvent[];
}

export interface MarketingOsCampaignRun extends MarketingOsCampaignSummary {
  template: MarketingOsPlaybook;
  inputs: Readonly<Record<string, string>>;
  deliverables: readonly (Omit<MarketingOsPlaybookDeliverable, 'blockType'> & { status: string; content: string })[];
}

export interface MarketingOsPlaybookSource {
  url: string;
  finalUrl: string;
  title: string;
  description: string;
  headings: readonly string[];
  detectedDates: readonly string[];
  registrationLinks: readonly string[];
  excerpt: string;
  fetchedAt: string;
}

export interface MarketingOsCampaignSetup {
  template: MarketingOsPlaybook;
  values: Readonly<Partial<Record<string, string>>>;
  sourceExtract: MarketingOsPlaybookSource | null;
}

export type MarketingOsCampaignIntake =
  | { valid: false; field: string; message: string }
  | { valid: true; request: { templateIdOrSlug: string; inputs: Record<string, string>; sourceExtract: MarketingOsPlaybookSource | null } };
