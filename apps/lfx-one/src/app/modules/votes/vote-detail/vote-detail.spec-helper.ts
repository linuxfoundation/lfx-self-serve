// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { NO_ERRORS_SCHEMA, PLATFORM_ID, REQUEST_CONTEXT, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, ParamMap, Router } from '@angular/router';
import { IndexedVoteResponseStatus, PollStatus } from '@lfx-one/shared/enums';
import { CommentResponseView, MyVoteResponse, PollQuestionResult, Project, ServerRequestContext, Vote, VoteResultsResponse } from '@lfx-one/shared/interfaces';
import { DueDateLabelPipe } from '@pipes/due-date-label.pipe';
import { LinkifyHtmlPipe } from '@pipes/linkify-html.pipe';
import { VoteDescriptionPipe } from '../pipes/vote-description.pipe';
import { CommitteeService } from '@services/committee.service';
import { LensService } from '@services/lens.service';
import { ProjectService } from '@services/project.service';
import { VoteService } from '@services/vote.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { beforeEach, vi } from 'vitest';
import { VoteDetailComponent } from './vote-detail.component';

export function makeVote(overrides: Partial<Vote> = {}): Vote {
  return {
    uid: 'vote-1',
    name: 'Synthetic board election',
    status: PollStatus.ACTIVE,
    end_time: '2026-10-30T16:00:00Z',
    project_uid: 'proj-1',
    project_slug: 'synthetic-project',
    committee_uid: 'committee-1',
    poll_comment_prompts: [{ prompt_id: 'prompt-1', prompt: 'Any concerns?' }],
    ...overrides,
  } as Vote;
}

export function makeResponse(status: IndexedVoteResponseStatus, overrides: Partial<MyVoteResponse> = {}): MyVoteResponse {
  return { uid: 'resp-1', vote_uid: 'vote-1', vote_status: status, ...overrides };
}

export function makeResults(): VoteResultsResponse {
  return { poll_results: [], comment_results: [], num_recipients: 4, num_votes_cast: 3, num_abstained: 0, poll_end_time: '2026-10-30T16:00:00Z' };
}

/** One question carrying both plurality and ranked tallies, so the voting method alone picks the layout. */
export function makeMethodResults(): VoteResultsResponse {
  const question = {
    question_id: 'question-1',
    prompt: 'Approve the roadmap?',
    choices: [
      { choice_id: 'choice-yes', choice_text: 'Yes' },
      { choice_id: 'choice-no', choice_text: 'No' },
    ],
  } as PollQuestionResult['question'];
  return {
    ...makeResults(),
    poll_results: [
      {
        question,
        generic_choice_votes: [
          { choice_id: 'choice-yes', vote_count: 2 },
          { choice_id: 'choice-no', vote_count: 1 },
        ],
        ranked_choice_votes: [{ choice_id: 'choice-yes', rank_counts: [{ rank: 1, count: 2 }] }],
      } as PollQuestionResult,
    ],
  };
}

export function httpError(status: number): Observable<never> {
  return throwError(() => new HttpErrorResponse({ status }));
}
export let voteService: {
  fetchVote: ReturnType<typeof vi.fn>;
  getVote: ReturnType<typeof vi.fn>;
  updateMyResponse: ReturnType<typeof vi.fn>;
  getMyVoteResponse: ReturnType<typeof vi.fn>;
  getMyVoteBallot: ReturnType<typeof vi.fn>;
  getVoteResults: ReturnType<typeof vi.fn>;
  getReminderRecipients: ReturnType<typeof vi.fn>;
  getVoteVoters: ReturnType<typeof vi.fn>;
};
export let projectService: { getProjectStrict: ReturnType<typeof vi.fn> };
export let committeeService: { fetchCommittee: ReturnType<typeof vi.fn> };
export let dialogService: { open: ReturnType<typeof vi.fn> };
export let messageService: { add: ReturnType<typeof vi.fn> };
export let router: { navigate: ReturnType<typeof vi.fn> };
export let paramMap: BehaviorSubject<ParamMap>;
export let queryParamMap: BehaviorSubject<ParamMap>;
export let reqContext: ServerRequestContext;
export const impersonating = signal(false);

export async function setup(platform: 'browser' | 'server' = 'browser', realImports: Type<unknown>[] = []): Promise<ComponentFixture<VoteDetailComponent>> {
  await TestBed.configureTestingModule({
    imports: [VoteDetailComponent],
    providers: [
      provideNoopAnimations(),
      { provide: VoteService, useValue: voteService },
      { provide: UserService, useValue: { impersonating } },
      { provide: ProjectService, useValue: projectService },
      { provide: CommitteeService, useValue: committeeService },
      { provide: Router, useValue: router },
      { provide: MessageService, useValue: messageService },
      { provide: ActivatedRoute, useValue: { paramMap, queryParamMap } },
      // The page never reads the lens — a Me lens must not demote a writer to the voter view.
      { provide: LensService, useValue: { activeLens: signal('me') } },
      { provide: PLATFORM_ID, useValue: platform },
      { provide: REQUEST_CONTEXT, useValue: reqContext },
    ],
  })
    // Keep the real page template; opt into real children for composed visibility and interaction assertions.
    .overrideComponent(VoteDetailComponent, {
      set: {
        imports: [NgTemplateOutlet, LinkifyHtmlPipe, VoteDescriptionPipe, ...realImports],
        schemas: [NO_ERRORS_SCHEMA],
        providers: [{ provide: DialogService, useValue: dialogService }, DueDateLabelPipe],
      },
    })
    .compileComponents();

  const fixture = TestBed.createComponent(VoteDetailComponent);
  TestBed.tick();
  fixture.detectChanges();
  return fixture;
}

export const read = <T>(fixture: ComponentFixture<VoteDetailComponent>, key: string): T =>
  (fixture.componentInstance as unknown as Record<string, () => T>)[key]();
export const call = (fixture: ComponentFixture<VoteDetailComponent>, key: string, ...args: unknown[]): void =>
  (fixture.componentInstance as unknown as Record<string, (...a: unknown[]) => void>)[key](...args);
export const testId = (fixture: ComponentFixture<VoteDetailComponent>, id: string): HTMLElement | null =>
  fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
/** Responses bound to the Overview comment preview's items. */
export const previewComments = (fixture: ComponentFixture<VoteDetailComponent>): CommentResponseView[] =>
  fixture.debugElement
    .queryAll(By.css('[data-testid="vote-detail-overview-comment"] lfx-vote-comment-item'))
    .map((item) => item.properties['response'] as CommentResponseView);

/** Registers the shared setup of the split vote detail specs. Call it first inside each file's describe. */
export function setUpVoteDetail(): void {
  beforeEach(() => {
    impersonating.set(false);
    voteService = {
      fetchVote: vi.fn().mockReturnValue(of(makeVote())),
      getVote: vi.fn().mockReturnValue(of(makeVote())),
      updateMyResponse: vi.fn().mockReturnValue(of(undefined)),
      getMyVoteResponse: vi.fn().mockReturnValue(of(null)),
      getMyVoteBallot: vi.fn().mockReturnValue(of(null)),
      getVoteResults: vi.fn().mockReturnValue(of(makeResults())),
      getReminderRecipients: vi.fn().mockReturnValue(of([])),
      getVoteVoters: vi.fn().mockReturnValue(of([])),
    };
    projectService = { getProjectStrict: vi.fn().mockReturnValue(of({ writer: false } as Project)) };
    committeeService = { fetchCommittee: vi.fn().mockReturnValue(of({ writer: false })) };
    dialogService = { open: vi.fn() };
    messageService = { add: vi.fn() };
    router = { navigate: vi.fn() };
    paramMap = new BehaviorSubject(convertToParamMap({ id: 'vote-1' }));
    queryParamMap = new BehaviorSubject(convertToParamMap({}));
    reqContext = {} as ServerRequestContext;
  });
}
