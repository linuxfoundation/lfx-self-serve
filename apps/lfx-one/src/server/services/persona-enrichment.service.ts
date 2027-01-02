// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EnrichedPersonaProject, PersonaApiResponse, PersonaProject, PersonaType, Project } from '@lfx-one/shared/interfaces';
import { computeIsFoundation } from '@lfx-one/shared/utils';
import { Request } from 'express';

import { logger } from './logger.service';
import { PersonaDetectionService } from './persona-detection.service';
import { ProjectService } from './project.service';

/**
 * Enriches persona-detected projects with metadata (name, logo, parent, description, isFoundation)
 * using a single batched query-service call keyed by project UID.
 */
export class PersonaEnrichmentService {
  private readonly projectService: ProjectService;
  private readonly personaDetectionService: PersonaDetectionService;

  public constructor(personaDetectionService: PersonaDetectionService) {
    this.projectService = new ProjectService();
    this.personaDetectionService = personaDetectionService;
  }

  /**
   * Returns a PersonaApiResponse with projects enriched from the project service, without the projects the caller can't read.
   * On error or empty projects, returns the base response unchanged so callers degrade gracefully.
   */
  public async getEnrichedPersonas(req: Request, projectSlug?: string): Promise<PersonaApiResponse> {
    const base = await this.personaDetectionService.getPersonas(req, projectSlug);

    if (base.error || base.projects.length === 0) {
      logger.debug(req, 'get_enriched_personas', 'Skipping enrichment — no projects or upstream error', {
        project_count: base.projects.length,
        has_error: !!base.error,
      });
      return base;
    }

    logger.debug(req, 'get_enriched_personas', 'Enriching persona-detected projects', {
      project_count: base.projects.length,
    });

    const uids = base.projects.map((p) => p.projectUid).filter(Boolean);
    const unanswered = new Set<string>();
    const byUid = await this.projectService.getProjectsByIds(req, uids, undefined, {
      onBatchFailure: (batch) => batch.forEach((uid) => unanswered.add(uid)),
      missingExpected: true,
    });

    // The batch is read with the caller's token, so a project it does not return is one they can't open: no picker, role label or
    // link may name it. A failed batch says nothing about access, so then a row that still has a slug is kept.
    const visible = base.projects.flatMap((project) => {
      const match = byUid.get(project.projectUid);
      if (match) {
        return [this.mergeProject(project, match)];
      }
      return unanswered.has(project.projectUid) && project.projectSlug ? [project] : [];
    });

    const droppedCount = base.projects.length - visible.length;
    if (droppedCount > 0) {
      logger.debug(req, 'get_enriched_personas', 'Dropped persona projects with no readable record', {
        dropped_count: droppedCount,
        lookup_failed: unanswered.size > 0,
      });
    }

    // `personas` and `organizations` come from every detection and are left as they are: hiding a project changes no role.
    return { ...base, projects: visible, personaProjects: this.buildPersonaProjectsMap(visible) };
  }

  private mergeProject(base: EnrichedPersonaProject, project: Project): EnrichedPersonaProject {
    return {
      ...base,
      projectSlug: base.projectSlug || project.slug,
      projectName: project.name ?? base.projectName,
      logoUrl: project.logo_url ? project.logo_url : null,
      parentProjectUid: project.parent_uid ? project.parent_uid : null,
      description: project.description ? project.description : null,
      isFoundation: computeIsFoundation(project),
      tierResolved: true,
    };
  }

  private buildPersonaProjectsMap(projects: EnrichedPersonaProject[]): Partial<Record<PersonaType, PersonaProject[]>> {
    const map: Partial<Record<PersonaType, PersonaProject[]>> = {};

    for (const project of projects) {
      const personaProject: PersonaProject = {
        projectUid: project.projectUid,
        projectSlug: project.projectSlug,
        projectName: project.projectName,
      };

      for (const persona of project.personas) {
        if (!map[persona]) {
          map[persona] = [];
        }
        map[persona]!.push(personaProject);
      }
    }

    return map;
  }
}
