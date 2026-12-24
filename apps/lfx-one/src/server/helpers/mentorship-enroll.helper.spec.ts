// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { MENTORSHIP_MAX_OPEN_TERMS, MENTORSHIP_SKILL_MAX_LENGTH, MENTORSHIP_SKILLS_MAX_ITEMS } from '@lfx-one/shared/constants';
import type { MentorshipUpstreamEnrollTemplate } from '@lfx-one/shared/interfaces';
import { describe, expect, it } from 'vitest';

import { ServiceValidationError } from '../errors';
import {
  parseMentorshipEnrollCreateRequest,
  parseMentorshipEnrollUpdateRequest,
  toMentorshipEnrollImport,
  toMentorshipEnrollProgramRef,
  toMentorshipProgramLogoUploadResult,
  toMentorshipUpstreamProgramUpdate,
} from './mentorship-enroll.helper';

const OPERATION = 'create_mentorship_admin_program';
const PROJECT_ID = '3f2c1a9e-7b4d-4c1e-9a55-0d6e8f1a2b3c';

const term = (overrides: Record<string, unknown> = {}) => ({
  name: 'Term 1',
  startDate: '2030-03-01',
  endDate: '2030-05-31',
  applicationStartDate: '2030-01-01',
  applicationEndDate: '2030-02-28',
  ...overrides,
});

const validBody = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  projectId: PROJECT_ID,
  projectSlug: 'example-project',
  projectName: 'Example Project',
  name: 'Example Program',
  description: '<p>Build things.</p>',
  repositoryUrl: 'https://github.com/example/repo',
  skills: ['Go', 'Testing'],
  terms: [term()],
  prerequisites: [{ name: 'Resume', description: 'Upload it.', required: true, requireFile: true, dueDate: null }],
  termsAccepted: true,
  isPaid: true,
  ...overrides,
});

describe('parseMentorshipEnrollCreateRequest', () => {
  it('rebuilds a valid body from its known fields', () => {
    expect(parseMentorshipEnrollCreateRequest(validBody(), OPERATION)).toEqual({
      projectId: PROJECT_ID,
      projectSlug: 'example-project',
      projectName: 'Example Project',
      name: 'Example Program',
      description: '<p>Build things.</p>',
      repositoryUrl: 'https://github.com/example/repo',
      skills: ['Go', 'Testing'],
      terms: [term()],
      prerequisites: [{ name: 'Resume', description: 'Upload it.', required: true, requireFile: true, dueDate: null, custom: false }],
      termsAccepted: true,
      isPaid: true,
    });
  });

  it('keeps an isPaid of true or false, leaves it out when absent, and refuses anything else', () => {
    expect(parseMentorshipEnrollCreateRequest(validBody({ isPaid: false }), OPERATION).isPaid).toBe(false);
    expect(parseMentorshipEnrollCreateRequest(validBody({ isPaid: undefined }), OPERATION)).not.toHaveProperty('isPaid');
    for (const isPaid of [null, 'yes']) {
      expect(() => parseMentorshipEnrollCreateRequest(validBody({ isPaid }), OPERATION)).toThrow(ServiceValidationError);
    }
  });

  it('keeps the optional fields that hold text and leaves out blank ones', () => {
    const parsed = parseMentorshipEnrollCreateRequest(
      validBody({ projectLogoUrl: 'https://cdn.example/logo.png', websiteUrl: 'https://example.org', codeOfConductUrl: '  ', ciiProjectId: '' }),
      OPERATION
    );

    expect(parsed.projectLogoUrl).toBe('https://cdn.example/logo.png');
    expect(parsed.websiteUrl).toBe('https://example.org');
    expect(parsed).not.toHaveProperty('codeOfConductUrl');
    expect(parsed).not.toHaveProperty('ciiProjectId');
  });

  it('keeps industry trimmed and leaves it out when blank or not text', () => {
    expect(parseMentorshipEnrollCreateRequest(validBody({ industry: ' GO, Kubernetes ' }), OPERATION).industry).toBe('GO, Kubernetes');
    expect(parseMentorshipEnrollCreateRequest(validBody({ industry: '' }), OPERATION)).not.toHaveProperty('industry');
    expect(parseMentorshipEnrollCreateRequest(validBody({ industry: 5 }), OPERATION)).not.toHaveProperty('industry');
  });

  it('holds the skills and the industry technologies to the shared skill limits', () => {
    const tooMany = Array.from({ length: MENTORSHIP_SKILLS_MAX_ITEMS + 1 }, (_, index) => `Skill ${index}`);
    const tooLong = 'a'.repeat(MENTORSHIP_SKILL_MAX_LENGTH + 1);

    expect(() => parseMentorshipEnrollCreateRequest(validBody({ skills: tooMany }), OPERATION)).toThrow(ServiceValidationError);
    expect(() => parseMentorshipEnrollCreateRequest(validBody({ skills: [tooLong] }), OPERATION)).toThrow(ServiceValidationError);
    expect(() => parseMentorshipEnrollCreateRequest(validBody({ industry: tooMany.join(', ') }), OPERATION)).toThrow(ServiceValidationError);
    expect(() => parseMentorshipEnrollCreateRequest(validBody({ industry: `Go, ${tooLong}` }), OPERATION)).toThrow(ServiceValidationError);
    expect(parseMentorshipEnrollCreateRequest(validBody({ industry: 'Go, My Custom Tech' }), OPERATION).industry).toBe('Go, My Custom Tech');
  });

  it('measures and sends the industry technologies trimmed, with blanks dropped', () => {
    const paddedTooLong = `${' '.repeat(MENTORSHIP_SKILL_MAX_LENGTH)}${'a'.repeat(MENTORSHIP_SKILL_MAX_LENGTH)}`;

    expect(parseMentorshipEnrollCreateRequest(validBody({ industry: ' Go ,, Rust ,  ' }), OPERATION).industry).toBe('Go, Rust');
    expect(parseMentorshipEnrollCreateRequest(validBody({ industry: `Go, ${paddedTooLong}` }), OPERATION).industry).toBe(
      `Go, ${'a'.repeat(MENTORSHIP_SKILL_MAX_LENGTH)}`
    );
    expect(parseMentorshipEnrollCreateRequest(validBody({ industry: ' , ' }), OPERATION)).not.toHaveProperty('industry');
  });

  it('drops fields the create body must never carry', () => {
    const parsed = parseMentorshipEnrollCreateRequest(
      validBody({
        logo_url: 'https://x.example/a.png',
        logoUrl: 'https://x.example/a.png',
        status: 'published',
        logoFileName: 'a.png',
        terms: [term({ id: 'term-1-2030' })],
      }),
      OPERATION
    ) as unknown as Record<string, unknown>;

    expect(parsed).not.toHaveProperty('logo_url');
    expect(parsed).not.toHaveProperty('logoUrl');
    expect(parsed).not.toHaveProperty('status');
    expect(parsed).not.toHaveProperty('logoFileName');
    expect(parsed['terms']).toEqual([term()]);
  });

  it('trims the text fields but leaves a prerequisite description as sent', () => {
    const parsed = parseMentorshipEnrollCreateRequest(
      validBody({
        projectId: ` ${PROJECT_ID} `,
        name: '  Example Program ',
        skills: [' Go', 'Testing '],
        websiteUrl: ' https://example.org ',
        terms: [term({ name: ' Term 1 ', startDate: ' 2030-03-01 ' })],
        prerequisites: [{ name: ' Resume ', description: ' Upload it. ', dueDate: ' 2030-02-01 ' }],
      }),
      OPERATION
    );

    expect(parsed.projectId).toBe(PROJECT_ID);
    expect(parsed.name).toBe('Example Program');
    expect(parsed.skills).toEqual(['Go', 'Testing']);
    expect(parsed.websiteUrl).toBe('https://example.org');
    expect(parsed.terms[0].name).toBe('Term 1');
    expect(parsed.terms[0].startDate).toBe('2030-03-01');
    expect(parsed.prerequisites[0]).toEqual({
      name: 'Resume',
      description: ' Upload it. ',
      required: false,
      requireFile: false,
      dueDate: '2030-02-01',
      custom: false,
    });
  });

  it('keeps a prerequisite due date and defaults the flags to false', () => {
    const parsed = parseMentorshipEnrollCreateRequest(validBody({ prerequisites: [{ name: 'Task', dueDate: '2030-02-01' }] }), OPERATION);

    expect(parsed.prerequisites).toEqual([{ name: 'Task', description: '', required: false, requireFile: false, dueDate: '2030-02-01', custom: false }]);
  });

  it('keeps the custom flag of each prerequisite', () => {
    const parsed = parseMentorshipEnrollCreateRequest(
      validBody({
        prerequisites: [
          { name: 'Resume', required: true, custom: false },
          { name: 'Essay', required: true, custom: true },
        ],
      }),
      OPERATION
    );

    expect(parsed.prerequisites.map((item) => item.custom)).toEqual([false, true]);
  });

  it('accepts no prerequisites and the largest number of terms', () => {
    const terms = Array.from({ length: MENTORSHIP_MAX_OPEN_TERMS }, () => term());

    expect(parseMentorshipEnrollCreateRequest(validBody({ prerequisites: [], terms }), OPERATION).terms).toHaveLength(MENTORSHIP_MAX_OPEN_TERMS);
  });

  it.each([
    ['no body', undefined, 'projectId'],
    ['a body that is not an object', 'program', 'projectId'],
    ['an array body', [], 'projectId'],
    ['a project id that is not a UUID', validBody({ projectId: 'proj-1' }), 'projectId'],
    ['no project slug', validBody({ projectSlug: ' ' }), 'projectSlug'],
    ['no project name', validBody({ projectName: undefined }), 'projectName'],
    ['no name', validBody({ name: '' }), 'name'],
    ['a name that is not a string', validBody({ name: 5 }), 'name'],
    ['no description', validBody({ description: undefined }), 'description'],
    ['no repository URL', validBody({ repositoryUrl: '' }), 'repositoryUrl'],
    ['skills that are not a list', validBody({ skills: 'Go' }), 'skills'],
    ['an empty skill list', validBody({ skills: [] }), 'skills'],
    ['a blank skill', validBody({ skills: ['Go', ' '] }), 'skills'],
    ['a skill that is not a string', validBody({ skills: [1] }), 'skills'],
    ['no terms', validBody({ terms: [] }), 'terms'],
    ['more terms than the program may hold', validBody({ terms: Array.from({ length: MENTORSHIP_MAX_OPEN_TERMS + 1 }, () => term()) }), 'terms'],
    ['a term that is not an object', validBody({ terms: ['Term 1'] }), 'terms[0].name'],
    ['a term with a blank name', validBody({ terms: [term({ name: '  ' })] }), 'terms[0].name'],
    ['a term with no start date', validBody({ terms: [term({ startDate: undefined })] }), 'terms[0].startDate'],
    ['a second term with no application end date', validBody({ terms: [term(), term({ applicationEndDate: '' })] }), 'terms[1].applicationEndDate'],
    ['prerequisites that are not a list', validBody({ prerequisites: undefined }), 'prerequisites'],
    ['a prerequisite with no name', validBody({ prerequisites: [{ description: 'x' }] }), 'prerequisites[0].name'],
    ['a prerequisite required as text', validBody({ prerequisites: [{ name: 'Resume', required: 'true' }] }), 'prerequisites[0].required'],
    ['a prerequisite with a null file flag', validBody({ prerequisites: [{ name: 'Resume', requireFile: null }] }), 'prerequisites[0].requireFile'],
    ['a prerequisite description that is not text', validBody({ prerequisites: [{ name: 'Resume', description: 5 }] }), 'prerequisites[0].description'],
    ['a prerequisite due date that is not text', validBody({ prerequisites: [{ name: 'Task', dueDate: 20300201 }] }), 'prerequisites[0].dueDate'],
    ['a prerequisite custom flag sent as text', validBody({ prerequisites: [{ name: 'Task', custom: 'true' }] }), 'prerequisites[0].custom'],
    ['terms that are not accepted', validBody({ termsAccepted: false }), 'termsAccepted'],
    ['terms accepted as text', validBody({ termsAccepted: 'true' }), 'termsAccepted'],
  ])('rejects %s with a 400 on the field', (_label, body, field) => {
    try {
      parseMentorshipEnrollCreateRequest(body, OPERATION);
      expect.unreachable('expected a ServiceValidationError');
    } catch (error) {
      expect(error).toBeInstanceOf(ServiceValidationError);
      expect((error as ServiceValidationError).statusCode).toBe(400);
      expect((error as ServiceValidationError).validationErrors[0].field).toBe(field);
    }
  });
});

describe('parseMentorshipEnrollUpdateRequest', () => {
  const UPDATE = 'update_mentorship_admin_program';

  it('keeps the program fields and the terms, and drops terms acceptance', () => {
    expect(parseMentorshipEnrollUpdateRequest(validBody({ industry: ' Go, Rust ' }), UPDATE)).toEqual({
      projectId: PROJECT_ID,
      projectSlug: 'example-project',
      projectName: 'Example Project',
      name: 'Example Program',
      description: '<p>Build things.</p>',
      repositoryUrl: 'https://github.com/example/repo',
      skills: ['Go', 'Testing'],
      prerequisites: [{ name: 'Resume', description: 'Upload it.', required: true, requireFile: true, dueDate: null, custom: false }],
      industry: 'Go, Rust',
      terms: [term()],
      isPaid: true,
    });
  });

  it('keeps acceptMentorRequests when it is true or false, and leaves it out when absent', () => {
    expect(parseMentorshipEnrollUpdateRequest(validBody({ acceptMentorRequests: true }), UPDATE).acceptMentorRequests).toBe(true);
    expect(parseMentorshipEnrollUpdateRequest(validBody({ acceptMentorRequests: false }), UPDATE).acceptMentorRequests).toBe(false);
    expect(parseMentorshipEnrollUpdateRequest(validBody(), UPDATE)).not.toHaveProperty('acceptMentorRequests');
  });

  it('keeps isPaid when it is true or false, and leaves it out when absent', () => {
    expect(parseMentorshipEnrollUpdateRequest(validBody({ isPaid: true }), UPDATE).isPaid).toBe(true);
    expect(parseMentorshipEnrollUpdateRequest(validBody({ isPaid: false }), UPDATE).isPaid).toBe(false);
    expect(parseMentorshipEnrollUpdateRequest(validBody({ isPaid: undefined }), UPDATE)).not.toHaveProperty('isPaid');
    expect(() => parseMentorshipEnrollUpdateRequest(validBody({ isPaid: 'no' }), UPDATE)).toThrow(ServiceValidationError);
  });

  it('refuses an acceptMentorRequests that is not true or false', () => {
    expect(() => parseMentorshipEnrollUpdateRequest(validBody({ acceptMentorRequests: 'yes' }), UPDATE)).toThrow(ServiceValidationError);
    expect(() => parseMentorshipEnrollCreateRequest(validBody({ acceptMentorRequests: null }), OPERATION)).toThrow(ServiceValidationError);
  });

  it('needs no terms and no terms acceptance', () => {
    expect(parseMentorshipEnrollUpdateRequest(validBody({ terms: undefined, termsAccepted: undefined }), UPDATE)).not.toHaveProperty('terms');
  });

  it('keeps the open terms, with the UUID id of a saved one', () => {
    const SAVED_TERM = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
    const request = parseMentorshipEnrollUpdateRequest(validBody({ terms: [{ ...term(), id: SAVED_TERM }, term({ name: ' Term 2 ' })] }), UPDATE);

    expect(request.terms).toEqual([{ id: SAVED_TERM, ...term() }, term({ name: 'Term 2' })]);
  });

  it.each([
    ['an empty list', []],
    ['five terms', Array.from({ length: 5 }, () => term())],
    ['a term id that is not a UUID', [{ ...term(), id: 'term-1' }]],
    ['a term without a name', [term({ name: ' ' })]],
  ])('refuses terms with %s', (_label, terms) => {
    expect(() => parseMentorshipEnrollUpdateRequest(validBody({ terms }), UPDATE)).toThrow(ServiceValidationError);
  });

  it('refuses a body without a project or skills, as create does', () => {
    expect(() => parseMentorshipEnrollUpdateRequest(validBody({ projectId: 'not-a-uuid' }), UPDATE)).toThrow(ServiceValidationError);
    expect(() => parseMentorshipEnrollUpdateRequest(validBody({ skills: [] }), UPDATE)).toThrow(ServiceValidationError);
  });
});

describe('toMentorshipUpstreamProgramUpdate', () => {
  it('maps to snake_case, sends blank optional fields as empty text, and keeps only the picked prerequisites as task templates', () => {
    const request = parseMentorshipEnrollUpdateRequest(
      validBody({
        terms: undefined,
        prerequisites: [
          { name: 'Resume', description: 'Upload it.', required: true, requireFile: true, dueDate: null, custom: false },
          { name: 'Essay', description: 'Why you.', required: true, requireFile: false, dueDate: '2030-01-15', custom: true },
          { name: 'Cover Letter', description: 'Unpicked.', required: false, requireFile: true, dueDate: null, custom: false },
        ],
      }),
      'update_mentorship_admin_program'
    );

    expect(toMentorshipUpstreamProgramUpdate(request)).toEqual({
      name: 'Example Program',
      description: '<p>Build things.</p>',
      repo_link: 'https://github.com/example/repo',
      website_url: '',
      code_of_conduct: '',
      cii_project_id: '',
      industry: '',
      skills: ['Go', 'Testing'],
      task_templates: [
        { name: 'Resume', description: 'Upload it.', submitFile: 'required', dueDate: null, custom: false },
        { name: 'Essay', description: 'Why you.', submitFile: null, dueDate: '2030-01-15', custom: true },
      ],
      project_uid: PROJECT_ID,
      project_slug: 'example-project',
      project_name: 'Example Project',
      project_logo_url: '',
      is_paid: true,
    });
  });

  it('sends accept_mentor_requests only when the request sets it', () => {
    const update = (acceptMentorRequests?: boolean) =>
      toMentorshipUpstreamProgramUpdate(
        parseMentorshipEnrollUpdateRequest(validBody({ terms: undefined, ...(acceptMentorRequests === undefined ? {} : { acceptMentorRequests }) }), 'update')
      );

    expect(update(true).accept_mentor_requests).toBe(true);
    expect(update(false).accept_mentor_requests).toBe(false);
    expect(update()).not.toHaveProperty('accept_mentor_requests');
  });

  it('sends is_paid only when the request sets it', () => {
    const update = (isPaid?: boolean) =>
      toMentorshipUpstreamProgramUpdate(parseMentorshipEnrollUpdateRequest(validBody({ terms: undefined, isPaid }), 'update'));

    expect(update(true).is_paid).toBe(true);
    expect(update(false).is_paid).toBe(false);
    expect(update()).not.toHaveProperty('is_paid');
  });

  it('sends a term end date as given, so a stored mid-month end is not moved', () => {
    const request = parseMentorshipEnrollUpdateRequest(validBody({ terms: [term({ endDate: '2030-05-20' })] }), 'update');

    expect(toMentorshipUpstreamProgramUpdate(request).terms?.[0].end_date_time).toBe('2030-05-20T23:59:59.999Z');
  });

  it('sends the open terms as UTC instants, a saved one with its id', () => {
    const SAVED_TERM = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
    const request = parseMentorshipEnrollUpdateRequest(validBody({ terms: [{ ...term(), id: SAVED_TERM }, term({ name: 'Term 2' })] }), 'update');

    expect(toMentorshipUpstreamProgramUpdate(request).terms).toEqual([
      {
        id: SAVED_TERM,
        name: 'Term 1',
        start_date_time: '2030-03-01T00:00:00Z',
        end_date_time: '2030-05-31T23:59:59.999Z',
        application_start_date: '2030-01-01T00:00:00Z',
        application_end_date: '2030-02-28T23:59:59.999Z',
      },
      {
        name: 'Term 2',
        start_date_time: '2030-03-01T00:00:00Z',
        end_date_time: '2030-05-31T23:59:59.999Z',
        application_start_date: '2030-01-01T00:00:00Z',
        application_end_date: '2030-02-28T23:59:59.999Z',
      },
    ]);
  });
});

describe('toMentorshipEnrollProgramRef', () => {
  it('keeps the id, slug and status', () => {
    expect(toMentorshipEnrollProgramRef({ id: 'p-1', slug: 'example-program', status: 'pending' })).toEqual({
      id: 'p-1',
      slug: 'example-program',
      status: 'pending',
    });
  });

  it('falls back to the id when upstream returns no slug', () => {
    expect(toMentorshipEnrollProgramRef({ id: 'p-1', status: 'pending' }).slug).toBe('p-1');
    expect(toMentorshipEnrollProgramRef({ id: 'p-1', slug: '', status: 'pending' }).slug).toBe('p-1');
  });
});

describe('toMentorshipProgramLogoUploadResult', () => {
  it('returns the public URL as logoUrl', () => {
    expect(
      toMentorshipProgramLogoUploadResult({ public_url: 'https://cdn.example/logo.png', filename: 'logo.png', content_type: 'image/png', size: 10 })
    ).toEqual({ logoUrl: 'https://cdn.example/logo.png' });
  });
});

describe('toMentorshipEnrollImport', () => {
  const PROJECT_UID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
  const template = (program: Record<string, unknown> = {}, rest: Record<string, unknown> = {}): MentorshipUpstreamEnrollTemplate =>
    ({
      program: { id: 'p-1', name: 'Existing Program', ...program },
      skills: ['Go'],
      ...rest,
    }) as MentorshipUpstreamEnrollTemplate;

  it('maps the program fields, the project, the technologies and the skills', () => {
    const result = toMentorshipEnrollImport(
      template({
        description: '<p>About</p>',
        repo_link: 'https://github.com/example/repo',
        website_url: 'https://example.org',
        code_of_conduct: 'https://example.org/coc',
        cii_project_id: '1842',
        industry: 'Go, Kubernetes',
        project_uid: PROJECT_UID,
        project_slug: 'example-project',
        project_name: 'Example Project',
        project_logo_url: 'https://cdn.example/project.png',
      })
    );

    expect(result).toEqual({
      name: 'Existing Program',
      project: { id: PROJECT_UID, name: 'Example Project', slug: 'example-project', logoUrl: 'https://cdn.example/project.png' },
      description: '<p>About</p>',
      repositoryUrl: 'https://github.com/example/repo',
      websiteUrl: 'https://example.org',
      codeOfConductUrl: 'https://example.org/coc',
      ciiProjectId: '1842',
      technologies: ['Go', 'Kubernetes'],
      skills: ['Go'],
      prerequisites: [],
      logoUrl: '',
      acceptMentorRequests: false,
      isPaid: false,
    });
  });

  it("keeps the program's stipend answer for the edit wizard", () => {
    expect(toMentorshipEnrollImport(template({ is_paid: true })).isPaid).toBe(true);
    expect(toMentorshipEnrollImport(template({ is_paid: false })).isPaid).toBe(false);
  });

  it("keeps the program's accept mentor requests setting for the edit wizard", () => {
    expect(toMentorshipEnrollImport(template({ accept_mentor_requests: true })).acceptMentorRequests).toBe(true);
    expect(toMentorshipEnrollImport(template({ accept_mentor_requests: false })).acceptMentorRequests).toBe(false);
  });

  it("keeps the program's logo for the edit wizard", () => {
    expect(toMentorshipEnrollImport(template({ logo_url: ' https://cdn.example/logo.png ' })).logoUrl).toBe('https://cdn.example/logo.png');
    expect(toMentorshipEnrollImport(template({ logo_url: null })).logoUrl).toBe('');
  });

  it('has no project when the template has no project uid', () => {
    expect(toMentorshipEnrollImport(template()).project).toBeNull();
    expect(toMentorshipEnrollImport(template({ project_uid: '  ', project_name: 'Orphan' })).project).toBeNull();
  });

  it('has no project when the template leaves out the project name or slug, so the admin picks one', () => {
    expect(toMentorshipEnrollImport(template({ project_uid: PROJECT_UID, project_slug: 'example-project' })).project).toBeNull();
    expect(toMentorshipEnrollImport(template({ project_uid: PROJECT_UID, project_name: 'Example Project', project_slug: ' ' })).project).toBeNull();
  });

  it('leaves the project logo out when it is empty', () => {
    expect(
      toMentorshipEnrollImport(template({ project_uid: PROJECT_UID, project_name: 'Example Project', project_slug: 'example-project', project_logo_url: '' }))
        .project
    ).toEqual({ id: PROJECT_UID, name: 'Example Project', slug: 'example-project' });
  });

  it('turns missing or null text fields into empty text', () => {
    const result = toMentorshipEnrollImport(template({ description: null, repo_link: null, website_url: undefined, industry: null }));

    expect(result).toMatchObject({ description: '', repositoryUrl: '', websiteUrl: '', codeOfConductUrl: '', ciiProjectId: '', technologies: [] });
  });

  it('trims the technologies, drops blanks and repeats, and keeps the first spelling', () => {
    expect(toMentorshipEnrollImport(template({ industry: ' Go , ,kubernetes,GO, Kubernetes ,Rust' })).technologies).toEqual(['Go', 'kubernetes', 'Rust']);
  });

  it('copies the skills and tolerates a missing list', () => {
    expect(toMentorshipEnrollImport(template({}, { skills: ['Go', 'Rust'] })).skills).toEqual(['Go', 'Rust']);
    expect(toMentorshipEnrollImport(template({}, { skills: undefined })).skills).toEqual([]);
  });

  it('maps each prerequisite to a selected, editable one and asks for a file only when upstream set submitFile', () => {
    const result = toMentorshipEnrollImport(
      template(
        {},
        {
          prerequisites: [
            { name: 'Resume', description: 'Upload it', submitFile: 'required', dueDate: '2030-02-01', custom: false },
            { name: 'Essay', description: null, submitFile: null, dueDate: null },
          ],
        }
      )
    );

    expect(result.prerequisites).toEqual([
      { id: 'imported-0', name: 'Resume', description: 'Upload it', required: true, requireFile: true, custom: true, dueDate: '2030-02-01' },
      { id: 'imported-1', name: 'Essay', description: '', required: true, requireFile: false, custom: true },
    ]);
    expect(result.prerequisites[1]).not.toHaveProperty('dueDate');
  });

  it('asks for no file when submitFile is blank', () => {
    const result = toMentorshipEnrollImport(template({}, { prerequisites: [{ name: 'Essay', submitFile: '' }] }));

    expect(result.prerequisites[0].requireFile).toBe(false);
  });

  it('tolerates a template with no prerequisites', () => {
    expect(toMentorshipEnrollImport(template({}, { prerequisites: undefined })).prerequisites).toEqual([]);
  });
});
