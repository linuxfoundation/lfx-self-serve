// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MarketingOsSpace, MarketingOsSpaceArtifact } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsSpaceLibraryComponent } from './marketing-os-space-library.component';

function makeArtifact(overrides: Partial<MarketingOsSpaceArtifact> = {}): MarketingOsSpaceArtifact {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    phase: 'pre_event',
    artifactKey: 'brief',
    kind: 'deliverable',
    title: 'Event Brief',
    summary: 'Core summary',
    status: 'draft',
    bodyMd: '# Brief v1',
    bodyTruncated: false,
    version: 1,
    approvedBy: null,
    approvedAt: null,
    sourceMessageId: null,
    createdBy: 'alex',
    createdAt: '2027-01-02T00:00:00Z',
    updatedAt: '2027-01-02T00:00:00Z',
    ...overrides,
  };
}

function makeSpace(artifacts: MarketingOsSpaceArtifact[]): MarketingOsSpace {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Developer Summit',
    purpose: 'Launch the summit',
    playbookSlug: 'event-launch-campaign',
    playbookTitle: 'Event Launch Campaign',
    activePhase: 'pre_event',
    inputs: {},
    sourceExtract: null,
    agentName: 'Space Agent',
    agentInstructions: '',
    agentPaused: false,
    createdBy: 'alex',
    archivedAt: null,
    createdAt: '2027-01-02T00:00:00Z',
    updatedAt: '2027-01-02T00:00:00Z',
    playbook: null,
    members: [{ personId: 'alex', displayName: 'Alex Lead', role: 'owner', addedBy: 'alex', addedAt: '2027-01-02T00:00:00Z' }],
    messages: [],
    tasks: [],
    milestones: [],
    artifacts,
    decisions: [],
    routines: [],
    routineRuns: [],
    slack: null,
  };
}

describe('MarketingOsSpaceLibraryComponent', () => {
  let fixture: ComponentFixture<MarketingOsSpaceLibraryComponent>;
  const getArtifact = vi.fn();
  const updateArtifact = vi.fn();
  const approveArtifact = vi.fn();
  const listArtifactVersions = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [MarketingOsSpaceLibraryComponent],
      providers: [
        {
          provide: MarketingOsSpacesService,
          useValue: {
            getArtifact,
            updateArtifact,
            approveArtifact,
            listArtifactVersions,
            createArtifact: vi.fn(),
            draftArtifact: vi.fn(),
            createDecision: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  });

  it('loads full body for >2 MiB aggregate truncated artifacts before allowing edits or approval, and handles failed loads with retry', () => {
    // Mirrors the backend 2 MiB aggregate hydration budget: two large hydrated artifacts (~2.1 MiB) + one truncated overflow artifact.
    const largeA = makeArtifact({
      id: 'aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      artifactKey: 'large_a',
      title: 'Large Brief A',
      bodyMd: 'A'.repeat(1_100_000),
      bodyTruncated: false,
    });
    const largeB = makeArtifact({
      id: 'aaaa2222-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      artifactKey: 'large_b',
      title: 'Large Plan B',
      bodyMd: 'B'.repeat(1_100_000),
      bodyTruncated: false,
    });
    const truncated = makeArtifact({
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      artifactKey: 'large_recap',
      title: 'Large Recap',
      bodyMd: '',
      bodyTruncated: true,
    });
    getArtifact.mockReturnValueOnce(throwError(() => new Error('network down')));

    fixture = TestBed.createComponent(MarketingOsSpaceLibraryComponent);
    fixture.componentRef.setInput('space', makeSpace([largeA, largeB, truncated]));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    // Select the overflow truncated artifact (>2 MiB aggregate)
    el.querySelector<HTMLButtonElement>('[data-testid="library-item-large_recap"]')?.click();
    fixture.detectChanges();

    expect(getArtifact).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111', truncated.id);
    expect(el.querySelector('[data-testid="library-body-error"]')).not.toBeNull();
    const approveBtn = el.querySelector<HTMLButtonElement>('[data-testid="approve-artifact-btn"] button');
    expect(approveBtn?.disabled).toBe(true);

    // Retry succeeds and loads full >128KiB content
    const fullText = '# Full Event Recap\n' + 'X'.repeat(130_000);
    getArtifact.mockReturnValueOnce(of({ ...truncated, bodyMd: fullText, bodyTruncated: false }));
    el.querySelector<HTMLButtonElement>('[data-testid="library-body-retry"] button')?.click();
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="library-body-error"]')).toBeNull();
    const textarea = el.querySelector<HTMLTextAreaElement>('[data-testid="library-editor-textarea"] textarea');
    expect(textarea?.value.length).toBe(fullText.length);
    expect(el.querySelector<HTMLButtonElement>('[data-testid="approve-artifact-btn"] button')?.disabled).toBe(false);
  });

  it('ignores stale truncated artifact responses when the user switches to another document while loading', () => {
    const slowDoc = makeArtifact({
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      artifactKey: 'slow_doc',
      title: 'Slow Doc',
      bodyMd: '',
      bodyTruncated: true,
    });
    const fastDoc = makeArtifact({
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      artifactKey: 'fast_doc',
      title: 'Fast Doc',
      bodyMd: '# Fast body',
      bodyTruncated: false,
    });
    const slowResponse = new Subject<MarketingOsSpaceArtifact>();
    getArtifact.mockReturnValueOnce(slowResponse);

    fixture = TestBed.createComponent(MarketingOsSpaceLibraryComponent);
    fixture.componentRef.setInput('space', makeSpace([slowDoc, fastDoc]));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="library-body-loading"]')).not.toBeNull();

    // Switch to Fast Doc before Slow Doc resolves
    el.querySelector<HTMLButtonElement>(`[data-testid="library-item-${fastDoc.artifactKey}"]`)?.click();
    fixture.detectChanges();

    // Late response for Slow Doc arrives — must NOT overwrite Fast Doc's body
    slowResponse.next({ ...slowDoc, bodyMd: '# Late slow body', bodyTruncated: false });
    slowResponse.complete();
    fixture.detectChanges();

    const textarea = el.querySelector<HTMLTextAreaElement>('[data-testid="library-editor-textarea"] textarea');
    expect(textarea?.value).toBe('# Fast body');
  });

  it('preserves unsaved edits across unrelated Space updates and disables Approve while dirty', () => {
    const doc = makeArtifact({ bodyMd: '# Original v1' });
    fixture = TestBed.createComponent(MarketingOsSpaceLibraryComponent);
    fixture.componentRef.setInput('space', makeSpace([doc]));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const textarea = el.querySelector<HTMLTextAreaElement>('[data-testid="library-editor-textarea"] textarea')!;
    textarea.value = '# Unsaved local edit';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    // Approve must be disabled while unsaved edits exist
    expect(el.querySelector<HTMLButtonElement>('[data-testid="approve-artifact-btn"] button')?.disabled).toBe(true);

    // Unrelated Space update (e.g., new Chat message) arrives with a fresh Space object
    fixture.componentRef.setInput('space', { ...makeSpace([makeArtifact({ bodyMd: '# Original v1' })]), updatedAt: '2027-01-02T00:05:00Z' });
    fixture.detectChanges();

    // Unsaved edits must remain intact!
    expect(el.querySelector<HTMLTextAreaElement>('[data-testid="library-editor-textarea"] textarea')?.value).toBe('# Unsaved local edit');
  });

  it('consumes focusArtifactId once and shows retryable error when version history fails', () => {
    const docA = makeArtifact({ id: '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa', artifactKey: 'doc_a', title: 'Doc A', bodyMd: '# A' });
    const docB = makeArtifact({ id: '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb', artifactKey: 'doc_b', title: 'Doc B', bodyMd: '# B' });
    const focusConsumed = vi.fn();
    listArtifactVersions.mockReturnValueOnce(throwError(() => new Error('boom')));

    fixture = TestBed.createComponent(MarketingOsSpaceLibraryComponent);
    fixture.componentRef.setInput('space', makeSpace([docA, docB]));
    fixture.componentRef.setInput('focusArtifactId', docB.id);
    fixture.componentInstance.focusConsumed.subscribe(focusConsumed);
    fixture.detectChanges();

    expect(focusConsumed).toHaveBeenCalledOnce();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector<HTMLTextAreaElement>('[data-testid="library-editor-textarea"] textarea')?.value).toBe('# B');

    // Manually select Doc A and verify Space update doesn't jump back to Doc B
    fixture.componentRef.setInput('focusArtifactId', null);
    el.querySelector<HTMLButtonElement>('[data-testid="library-item-doc_a"]')?.click();
    fixture.detectChanges();
    fixture.componentRef.setInput('space', { ...makeSpace([docA, docB]), updatedAt: '2027-01-02T00:06:00Z' });
    fixture.detectChanges();
    expect(el.querySelector<HTMLTextAreaElement>('[data-testid="library-editor-textarea"] textarea')?.value).toBe('# A');

    // Toggle versions -> failed fetch shows retryable error instead of empty state
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('button'));
    buttons.find((b) => b.textContent?.includes('Versions'))?.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="versions-error"]')).not.toBeNull();
  });
});
