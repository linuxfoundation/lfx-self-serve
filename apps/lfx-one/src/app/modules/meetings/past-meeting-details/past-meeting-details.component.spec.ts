// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { PastMeeting } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { MeetingService } from '@services/meeting.service';
import { PastMeetingArtifactDeleteService } from '@services/past-meeting-artifact-delete.service';
import { PastMeetingArtifactRestoreService } from '@services/past-meeting-artifact-restore.service';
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

  describe('the recording tile menu', () => {
    const openMenu = (component: PastMeetingDetailsComponent) => {
      const menu = { toggle: vi.fn() };
      const event = { stopPropagation: vi.fn(), target: null } as unknown as MouseEvent;
      component.toggleArtifactMenu(event, 'recording', menu as unknown as Parameters<typeof component.toggleArtifactMenu>[2]);
      expect(menu.toggle).toHaveBeenCalledWith(event);
      return component.artifactMenuItems();
    };

    it('offers only the restore once the recording is deleted, and runs it', async () => {
      getPastMeetingRecording.mockReturnValue(of({ sessions: [], deleted_at: '2026-01-01T00:00:00Z' }));
      const component = await create();
      const restore = vi.spyOn(TestBed.inject(PastMeetingArtifactRestoreService), 'restore').mockImplementation(() => undefined);

      const items = openMenu(component);
      expect(items.map((item) => item.label)).toEqual(['Restore recording']);

      items[0].command?.({});
      expect(restore).toHaveBeenCalledWith(expect.objectContaining({ kind: 'recording' }), expect.any(Function));
    });

    it('offers only the delete while the recording exists', async () => {
      const component = await create();

      expect(openMenu(component).map((item) => item.label)).toEqual(['Delete recording']);
    });
  });
});
