// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MktgAgent, MktgAgentIntake } from '@lfx-one/shared/interfaces';

/**
 * A fixture agent for the shell's OWN logic — the LFX prefill sources, a
 * format rule, the section checklist, the chat follow-up path — registered
 * in the catalog for this spec only. No shipping intake carries every one of
 * those shapes any more (the Brand Kit became a logo-upload form with a JSON
 * kit for a result), and the shell's behaviour is what these cases lock, not
 * any one agent's form.
 */
export const SHELL_AGENT: MktgAgent = {
  id: 'shell-fixture',
  number: 99,
  name: 'Shell Fixture Agent',
  tags: ['Fixture'],
  status: 'active',
  description: 'A fixture.',
  icon: 'fa-light fa-flask',
  accent: 'gray',
  guildAgentHandle: 'shell-fixture',
};

export const SHELL_INTAKE: MktgAgentIntake = {
  agentId: SHELL_AGENT.id,
  formTitleAction: 'Develop',
  documentName: 'Fixture Document',
  intro: 'A fixture intake.',
  batchPreamble: ['BATCH INTAKE SUBMISSION (fixture).'],
  fields: [
    { key: 'project_name', question: "What's the name of the LF project?", kind: 'text', prefill: 'project-name' },
    { key: 'github_url', question: "What's the URL of the project's GitHub repo or README?", kind: 'text', prefill: 'repository-url', format: 'github-url' },
    {
      key: 'one_line_description',
      question: 'One-line description — what does it do, beyond the name?',
      kind: 'text',
      prefill: 'project-description',
      missingPrefillHint: 'Not set on your LFX project — describe it in your own words.',
    },
    { key: 'voice_adjectives', question: 'Three adjectives for the voice you want?', kind: 'textarea', rows: 2 },
  ],
  sections: ['Review Sheet', 'How to Use This Document', '1. Project Definition', '2. Positioning', 'Appendix A: Document Architecture'],
  endpoints: {
    generate: '/api/mktg-agents/shell-fixture/generate',
    result: '/api/mktg-agents/shell-fixture/result',
    answers: '/api/mktg-agents/shell-fixture/answers',
  },
};
