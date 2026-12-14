// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { RedirectCommand, Router } from '@angular/router';
import { PROJECT_ACCESS_LOOKUP } from '@lfx-one/shared/constants';
import { Project } from '@lfx-one/shared/interfaces';
import { Observable } from 'rxjs';

import { retryTransientHttpError } from '../utils/http-error.utils';
import { ProjectService } from './project.service';

/** Shared lookup policy and recovery target for guards that resolve selected projects. */
@Injectable({ providedIn: 'root' })
export class ProjectRecoveryService {
  private readonly projectService = inject(ProjectService);
  private readonly router = inject(Router);

  private retryDestination: string | undefined;

  public get retryUrl(): string | undefined {
    return this.retryDestination;
  }

  public clearRetryUrl(): void {
    this.retryDestination = undefined;
  }

  /**
   * Requests the shared page-load access lookup (#6980), so the guard's lookup is the same cached
   * entry that `ProjectContextService` and `writerGuard` read afterwards — one request per page load.
   */
  public resolve(slug: string): Observable<Project> {
    return this.projectService.getProjectStrict(slug, PROJECT_ACCESS_LOOKUP).pipe(retryTransientHttpError());
  }

  public unavailable(url: string): RedirectCommand {
    // Write before redirecting: same-URL redirects can be skipped without recreating the view.
    this.retryDestination = url;
    return new RedirectCommand(this.router.parseUrl('/unavailable'), { skipLocationChange: true });
  }
}
