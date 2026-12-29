// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { MktgOsEmbedAccessService } from '@services/mktg-os-embed-access.service';
import { ProjectContextService } from '@services/project-context.service';
import { map } from 'rxjs';

/**
 * CanMatch guard for the embedded Marketing OS route.
 *
 * Matches only when LFX One's server says an embedded instance serves the project being opened —
 * explicitly listed in `MKTG_OS_EMBED_INSTANCES` with no parent or foundation lookup
 * (`MktgOsEmbedAccessService.access`). Without one, or when
 * the server could not say (a failed or timed-out request), the route does not match and the router
 * falls through to the built-in Marketing kit; the sidebar shows that kit's link for the same
 * project, and the next navigation asks again. The project is read from the address being opened,
 * then from the selected project, the order the page itself resolves it in.
 *
 * The server render asks nothing, and nothing it renders carries an answer over to the browser.
 * It decides only what needs no request (no project, or a deployment that lists no instance: the
 * built-in kit, which the browser decides the same way) and otherwise matches as a placeholder,
 * deferring to the browser's run of this guard, which asks and makes the real decision, as
 * `mktgOsAgentsEnabledGuard` does for its flag. The embed page draws nothing on the server, so the
 * placeholder shows nothing the browser's decision could contradict.
 */
export const mktgOsEmbedEnabledGuard: CanMatchFn = () => {
  const requested: unknown = inject(Router).getCurrentNavigation()?.extractedUrl.queryParams['project'];
  const slug = typeof requested === 'string' && requested ? requested : inject(ProjectContextService).activeContext()?.slug;
  const access = inject(MktgOsEmbedAccessService);

  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    const known = access.answerFor(slug);
    return known === null || known.origin !== null;
  }

  return access.access(slug).pipe(map((answer) => !!answer?.origin));
};
