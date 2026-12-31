// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export type MarketingOsPlanTopic = 'objective' | 'audience' | 'measures' | 'campaigns' | 'channels' | 'budget' | 'team' | 'calendar';
export type MarketingOsPlanField = MarketingOsPlanTopic | 'summary';
export interface MarketingOsPlanSection {
  key: MarketingOsPlanField;
  label: string;
}

export interface MarketingOsPlanHeader {
  id: string;
  name: string;
  revision: number;
  period: { kind: string; start: string | null; end: string | null };
  status: 'Draft' | 'Active' | 'Archived';
}

export interface MarketingOsPlanCatalog {
  canCreate: boolean;
  outside?: true;
  plans: (MarketingOsPlanHeader & { owner: boolean; reviewed: number; sharedRevision: number | null })[];
}

export interface MarketingOsPlanDetails {
  summary: string;
  costs: { name: string; amount: number; basis: string }[];
  milestones: { date: string; action: string; owner: string; dependency: string }[];
  decisions: { name: string; question: string; owner: string; due: string; resolution: string }[];
}

export interface MarketingOsPlanDocument {
  owner: boolean;
  canEdit: boolean;
  sharedRevision: number | null;
  plan: MarketingOsPlanHeader &
    MarketingOsPlanDetails & {
      answers: Record<
        MarketingOsPlanTopic,
        {
          state: 'blank' | 'unanswered' | 'written' | 'later' | 'recommended' | 'source';
          text: string;
          citation?: string;
        }
      >;
    };
  sources?: {
    brief: string;
    references: { id: string; name: string | null; revision: number; available: boolean }[];
    materials: { id: string; name: string; characters: number }[];
  };
}

export interface MarketingOsPlanSource {
  name: string;
  passages: { number: number; label: string; text: string }[];
}

export interface MarketingOsPlanSuggestion {
  id: string;
  revision: number;
  state: 'pending' | 'done' | 'failed';
  disposition: 'applied' | 'declined' | null;
  proposals: { topic: MarketingOsPlanField; text: string; citation?: string }[];
}

export type MarketingOsPlanCommand =
  | { type: 'answer'; topic: MarketingOsPlanTopic; answer: { state: 'written' | 'later' | 'unanswered'; text: string } }
  | { type: 'details'; details: MarketingOsPlanDetails }
  | { type: 'apply'; turn: string; sections: { topic: MarketingOsPlanField; text: string }[] };
