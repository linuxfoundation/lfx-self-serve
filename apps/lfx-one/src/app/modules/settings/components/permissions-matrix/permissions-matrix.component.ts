// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { CardComponent } from '@components/card/card.component';
import { TagComponent } from '@components/tag/tag.component';
import { PermissionMatrixItem } from '@lfx-one/shared/interfaces';

@Component({
  selector: 'lfx-permissions-matrix',
  imports: [CardComponent, TagComponent],
  templateUrl: './permissions-matrix.component.html',
})
export class PermissionsMatrixComponent {
  protected readonly permissionMatrix: PermissionMatrixItem[] = [
    {
      scope: 'Project',
      level: 'View',
      description: 'View all project resources',
      capabilities: ['View project, committees, meetings, mailing lists'],
      badge: {
        color: 'text-blue-800',
        bgColor: 'bg-blue-100',
        severity: 'info',
      },
    },
    {
      scope: 'Project',
      level: 'Manage',
      description: 'Manage all project resources',
      capabilities: ['Manage project, committees, meetings, mailing lists'],
      badge: {
        color: 'text-emerald-800',
        bgColor: 'bg-emerald-100',
        severity: 'success',
      },
    },
    {
      scope: 'Project',
      level: 'Meeting Coordinator',
      description: 'Manage meetings and groups for the project',
      capabilities: [
        'Create, update and delete meetings and past meetings, including registrants, attachments and recordings',
        "Manage all of the project's groups, so any of them can be attached to a meeting",
      ],
      badge: {
        // Important modifiers: the accent tag's own violet classes would otherwise win over these.
        color: '!text-purple-700',
        bgColor: '!bg-purple-100',
        severity: 'accent',
      },
    },
  ];
}
