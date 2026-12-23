// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  LINKEDIN_EVENT_OBJECTIVE_CAPABILITY_PENDING_MESSAGE,
  LINKEDIN_EVENT_OBJECTIVE_PENDING_MESSAGE,
  LINKEDIN_LEAD_GEN_OBJECTIVE,
} from '../constants/campaign.constants';
import type {
  CampaignCapabilityReadState,
  CampaignImplementationDraft,
  LinkedInConversionsState,
  LinkedInObjectiveDraft,
} from '../interfaces/campaign.interface';
import {
  linkedInEventClicksNote,
  linkedInEventObjectiveCreateRefusal,
  linkedInEventDefaultObjective,
  linkedInEventObjectiveSeed,
  linkedInEventObjectiveSeedBase,
  linkedInEventObjectiveSeedPendingFromDraft,
  linkedInLeadGenGoalSeed,
  linkedInLeadGenGoalSeedPendingFromDraft,
  linkedInObjectiveEditIsAnswer,
} from './campaign-linkedin-event-objective.utils';
import { emptyLinkedInObjectiveDraft } from './campaign-linkedin-objective-form.utils';

const rule = (id: string, type = 'OTHER') => ({ id, name: `Rule ${id}`, type });
const loaded = (count: number): LinkedInConversionsState => ({
  status: 'loaded',
  conversions: Array.from({ length: count }, (_, i) => rule(`10401${i}`)),
  failure: null,
});
const LOADING: LinkedInConversionsState = { status: 'loading', conversions: [], failure: null };
const RESTRICTED: LinkedInConversionsState = { status: 'restricted', conversions: [], failure: 'no access' };
const FAILED: LinkedInConversionsState = { status: 'unavailable', conversions: [], failure: 'try again' };
const OWNER = 'cncf|default';
const WITH_REGISTRATION: LinkedInConversionsState = { ...loaded(2), conversions: [...loaded(2).conversions, rule('104099', 'REGISTRATION')] };

describe('linkedInEventDefaultObjective', () => {
  it.each([
    // [programType, capability, rules, expected]
    ['events', true, loaded(1), 'conversions'],
    ['events', true, loaded(0), 'traffic'],
    ['events', false, loaded(1), 'traffic'],
    ['events', false, loaded(0), 'traffic'],
    ['education', true, loaded(1), null],
    ['education', true, loaded(0), null],
    ['education', false, loaded(1), null],
    ['education', false, loaded(0), null],
    ['events', true, RESTRICTED, 'traffic'],
    ['events', true, LOADING, null],
    ['events', true, null, null],
    ['events', null, loaded(1), null],
    [undefined, true, loaded(1), null],
  ] as const)('%s, capability %s, rules %o → %s', (programType, conversionsEnabled, rules, expected) => {
    expect(linkedInEventDefaultObjective({ programType, conversionsEnabled, rules })).toBe(expected);
  });
});

describe('linkedInEventObjectiveSeed', () => {
  const chosen = (objective: LinkedInObjectiveDraft['objective']): LinkedInObjectiveDraft => ({ ...emptyLinkedInObjectiveDraft(), objective });

  it.each([
    // [label, programType, capability, rules, draft, settled, objective, conversions]
    ['event with one rule picks conversions and the rule', 'events', true, loaded(1), chosen(null), true, 'conversions', ['104010']],
    ['event with several rules picks conversions, no rule', 'events', true, loaded(3), chosen(null), true, 'conversions', []],
    ['event with one registration rule among several picks it', 'events', true, WITH_REGISTRATION, chosen(null), true, 'conversions', ['104099']],
    ['event without a rule keeps the default', 'events', true, loaded(0), chosen(null), true, null, []],
    ['event with capability off keeps the default', 'events', false, loaded(1), chosen(null), true, null, []],
    ['course keeps the default', 'education', true, loaded(1), chosen(null), true, null, []],
    ['course with capability off keeps the default', 'education', false, loaded(0), chosen(null), true, null, []],
    ['an operator choice stands', 'events', true, loaded(1), chosen('traffic'), true, 'traffic', []],
    ['waits while the rules load', 'events', true, LOADING, chosen(null), false, null, []],
    ['waits after a failed read, so a later one can seed', 'events', true, FAILED, chosen(null), false, null, []],
    ['settles on a 403 (the role, not a fault)', 'events', true, RESTRICTED, chosen(null), true, null, []],
    ['waits while the capability is unread', 'events', null, null, chosen(null), false, null, []],
  ] as const)('%s', (_label, programType, conversionsEnabled, rules, draft, settled, objective, conversions) => {
    const seed = linkedInEventObjectiveSeed(draft, { programType, conversionsEnabled, rules }, OWNER);
    expect(seed.settled).toBe(settled);
    expect(seed.draft.objective).toBe(objective);
    expect(seed.draft.conversions).toEqual(conversions);
  });

  it('records who the seeded rule was picked for', () => {
    const seed = linkedInEventObjectiveSeed(emptyLinkedInObjectiveDraft(), { programType: 'events', conversionsEnabled: true, rules: loaded(1) }, OWNER);
    expect(seed.draft.conversionsOwner).toBe(OWNER);
  });
});

describe('linkedInEventClicksNote', () => {
  it.each([
    // [programType, capability, rules, objective, manualBid, expected fragment or null]
    ['events', false, null, null, false, 'conversion tracking is not turned on'],
    ['events', true, loaded(0), null, false, 'no enabled conversion rule'],
    ['events', true, RESTRICTED, null, false, 'could not be read'],
    ['events', true, FAILED, null, false, 'could not be read'],
    ['events', true, loaded(1), null, false, null],
    ['events', true, LOADING, null, false, null],
    ['events', null, null, null, false, null],
    ['events', false, null, null, true, null],
    ['events', true, loaded(0), 'traffic', false, null],
    ['education', false, null, null, false, null],
    ['education', true, loaded(0), null, false, null],
  ] as const)('%s, capability %s, rules %o, objective %s, manual %s → %s', (programType, conversionsEnabled, rules, objective, manualBid, expected) => {
    const note = linkedInEventClicksNote({ programType, conversionsEnabled, rules, objective, manualBid, documentChosen: false });
    if (expected === null) expect(note).toBeNull();
    else expect(note).toContain(expected);
  });

  it('says nothing on a document ad, an engagement ad by default', () => {
    expect(
      linkedInEventClicksNote({ programType: 'events', conversionsEnabled: false, rules: null, objective: null, manualBid: false, documentChosen: true })
    ).toBeNull();
  });

  it('never says organization', () => {
    for (const rules of [null, loaded(0), RESTRICTED]) {
      const note = linkedInEventClicksNote({
        programType: 'events',
        conversionsEnabled: rules !== null,
        rules,
        objective: null,
        manualBid: false,
        documentChosen: false,
      });
      expect(note?.toLowerCase()).not.toContain('organization');
    }
  });
});

describe('linkedInEventObjectiveCreateRefusal', () => {
  const HELD = LINKEDIN_EVENT_OBJECTIVE_PENDING_MESSAGE;
  const CAPABILITY = LINKEDIN_EVENT_OBJECTIVE_CAPABILITY_PENDING_MESSAGE;
  it.each([
    // [label, programType, capability, rules, seedPending, objective, documentChosen, expected, capabilityRead = 'pending']
    ['holds an untouched event while the rules load', 'events', true, LOADING, true, null, false, HELD],
    ['holds an untouched event before the read reports', 'events', true, null, true, null, false, HELD],
    ['an operator choice goes through', 'events', true, LOADING, true, 'traffic', false, null],
    ['a seed no longer pending goes through', 'events', true, LOADING, false, null, false, null],
    ['a read with a rule goes through (the seed decides)', 'events', true, loaded(1), true, null, false, null],
    ['a read with no rule goes through', 'events', true, loaded(0), true, null, false, null],
    ['a failed read goes through', 'events', true, FAILED, true, null, false, null],
    ['a 403 goes through', 'events', true, RESTRICTED, true, null, false, null],
    ['conversions off goes through', 'events', false, null, true, null, false, null],
    ['holds while the capability read is pending', 'events', null, null, true, null, false, CAPABILITY],
    ['holds before the capability read starts', 'events', null, null, true, null, false, CAPABILITY, 'unknown'],
    ['a failed capability read goes through', 'events', null, null, true, null, false, null, 'failed'],
    ['a document ad goes through', 'events', true, LOADING, true, null, true, null],
    ['a course goes through', 'education', true, LOADING, true, null, false, null],
  ] as const)(
    '%s',
    (
      _label,
      programType,
      conversionsEnabled,
      rules,
      seedPending,
      objective,
      documentChosen,
      expected,
      capabilityRead: CampaignCapabilityReadState = 'pending'
    ) => {
      expect(linkedInEventObjectiveCreateRefusal({ programType, conversionsEnabled, rules, seedPending, objective, documentChosen, capabilityRead })).toBe(
        expected
      );
    }
  );
});

describe('linkedInObjectiveEditIsAnswer', () => {
  const seeded: LinkedInObjectiveDraft = { objective: 'conversions', conversions: ['104010'], conversionsOwner: OWNER };
  it.each([
    ['a target cost alone', { ...seeded, targetCost: '17.88' }, false],
    ['the same draft', { ...seeded }, false],
    ['another objective', { ...seeded, objective: 'traffic' }, true],
    ['back to the default', { ...seeded, objective: null }, true],
    ['a rule added', { ...seeded, conversions: ['104010', '104011'] }, true],
    ['a rule removed', { ...seeded, conversions: [] }, true],
    ['another rule', { ...seeded, conversions: ['104011'] }, true],
  ] as const)('%s → %s', (_label, next, expected) => {
    expect(linkedInObjectiveEditIsAnswer(seeded, next as LinkedInObjectiveDraft)).toBe(expected);
  });

  it('starts a pending seed from the default, keeping the target cost', () => {
    expect(linkedInEventObjectiveSeedBase({ ...seeded, targetCost: '17.88' })).toEqual({ ...emptyLinkedInObjectiveDraft(), targetCost: '17.88' });
  });
});

describe('linkedInEventObjectiveSeedPendingFromDraft', () => {
  it.each([
    [{ linkedInEventObjectiveSeedPending: true }, true],
    // A seeded choice saved while still pending is the seed's own, so it stays pending (an account switch reseeds it).
    [{ linkedInEventObjectiveSeedPending: true, linkedInObjectiveDraft: { objective: 'conversions', conversions: ['104010'], conversionsOwner: OWNER } }, true],
    [{ linkedInEventObjectiveSeedPending: false, linkedInObjectiveDraft: emptyLinkedInObjectiveDraft() }, false],
    [{ linkedInObjectiveDraft: emptyLinkedInObjectiveDraft() }, false],
    [{}, null],
  ] satisfies [Pick<CampaignImplementationDraft, 'linkedInEventObjectiveSeedPending' | 'linkedInObjectiveDraft'>, boolean | null][])(
    '%o → %s',
    (draft, expected) => {
      expect(linkedInEventObjectiveSeedPendingFromDraft(draft)).toBe(expected);
    }
  );
});

describe('linkedInLeadGenGoalSeedPendingFromDraft', () => {
  const chosen = (objective: LinkedInObjectiveDraft['objective']): LinkedInObjectiveDraft => ({ ...emptyLinkedInObjectiveDraft(), objective });
  it.each([
    [{ linkedInLeadGenGoalSeedPending: true, linkedInObjectiveDraft: chosen('conversions') }, true],
    // The operator set the objective back to the default: a null objective, but their answer all the same.
    [{ linkedInLeadGenGoalSeedPending: false, linkedInObjectiveDraft: chosen(null) }, false],
    // Older drafts: an objective the operator chose stands the seed down; one the events seed wrote while pending does not.
    [{ linkedInObjectiveDraft: chosen('conversions') }, false],
    [{ linkedInEventObjectiveSeedPending: true, linkedInObjectiveDraft: chosen('conversions') }, null],
    [{ linkedInObjectiveDraft: chosen(null) }, null],
    [{}, null],
  ] satisfies [
    Pick<CampaignImplementationDraft, 'linkedInLeadGenGoalSeedPending' | 'linkedInEventObjectiveSeedPending' | 'linkedInObjectiveDraft'>,
    boolean | null,
  ][])('%o → %s', (draft, expected) => {
    expect(linkedInLeadGenGoalSeedPendingFromDraft(draft)).toBe(expected);
  });
});

describe('linkedInLeadGenGoalSeed', () => {
  const draft: LinkedInObjectiveDraft = {
    ...emptyLinkedInObjectiveDraft(),
    objective: 'conversions',
    conversions: ['r1'],
    conversionsOwner: 'o',
    targetCost: '25',
  };

  it('seeds lead generation for a lead generation brief once lead gen is offered, keeping the target cost', () => {
    expect(linkedInLeadGenGoalSeed(draft, 'lead-generation', true)).toEqual({
      objective: LINKEDIN_LEAD_GEN_OBJECTIVE,
      conversions: [],
      conversionsOwner: null,
      targetCost: '25',
    });
  });

  it.each<[string, unknown, boolean | null]>([
    ['another goal', 'conversions', true],
    ['no goal', null, true],
    ['lead gen not offered', 'lead-generation', false],
    ['lead gen not read yet', 'lead-generation', null],
  ])('leaves the draft alone for %s', (_name, goal, enabled) => {
    expect(linkedInLeadGenGoalSeed(draft, goal, enabled)).toBeNull();
  });
});
