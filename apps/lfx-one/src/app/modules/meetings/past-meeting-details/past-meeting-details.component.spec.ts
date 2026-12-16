// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { PastMeeting } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { MeetingService } from '@services/meeting.service';
import { PastMeetingArtifactDeleteService } from '@services/past-meeting-artifact-delete.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { MessageService, ConfirmationService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { BehaviorSubject, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PastMeetingDetailsComponent } from './past-meeting-details.component';

const MEETING = { id: 'synthetic-meeting', title: 'Synthetic sync', organizer: true } as unknown as PastMeeting;

describe('PastMeetingDetailsComponent', () => {
  let getPastMeetingRecording: ReturnType<typeof vi.fn>;
  let isRestoredRecordingLinkPending: ReturnType<typeof vi.fn>;

  const create = async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: new BehaviorSubject(convertToParamMap({ id: 'synthetic-meeting' })) } },
        { provide: Router, useValue: { navigate: vi.fn(), events: of() } },
        {
          provide: MeetingService,
          useValue: {
            getPastMeetingById: vi.fn(() => of(MEETING)),
            getPastMeetingRecording,
            getPastMeetingTranscript: vi.fn(() => of(null)),
            getPastMeetingSummary: vi.fn(() => of(null)),
            getPastMeetingAttachments: vi.fn(() => of([])),
            getPastMeetingParticipants: vi.fn(() => of([])),
            isRestoredRecordingLinkPending,
          },
        },
        { provide: ProjectContextService, useValue: { activeContext: signal(null), setProject: vi.fn(), setFoundation: vi.fn() } },
        { provide: ProjectService, useValue: {} },
        { provide: CommitteeService, useValue: {} },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: ConfirmationService, useValue: { confirm: vi.fn() } },
      ],
    });
    // The signals under test do not depend on the template.
    TestBed.overrideComponent(PastMeetingDetailsComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(PastMeetingDetailsComponent);
    await fixture.whenStable();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    getPastMeetingRecording = vi.fn(() => of({ sessions: [] }));
    isRestoredRecordingLinkPending = vi.fn(() => false);
  });

  it('shows no pending recording for a meeting that was not restored', async () => {
    isRestoredRecordingLinkPending.mockReturnValue(true);
    const component = await create();

    expect(component.recordingPending()).toBe(false);
  });

  it('keeps a pending recording tile while a restored recording has no link and the service still waits for it', async () => {
    isRestoredRecordingLinkPending.mockReturnValue(true);
    const component = await create();
    TestBed.inject(PastMeetingArtifactDeleteService).markRestored(
      'recording',
      (component as unknown as { pastMeetingResourceId: () => string }).pastMeetingResourceId()
    );
    await TestBed.inject(ApplicationRef).whenStable();

    expect(component.recordingPending()).toBe(true);
  });

  it('shows no pending recording tile once the link already came back, such as on a reopened page', async () => {
    isRestoredRecordingLinkPending.mockReturnValue(false);
    const component = await create();
    TestBed.inject(PastMeetingArtifactDeleteService).markRestored(
      'recording',
      (component as unknown as { pastMeetingResourceId: () => string }).pastMeetingResourceId()
    );
    await TestBed.inject(ApplicationRef).whenStable();

    expect(component.recordingPending()).toBe(false);
  });
});
