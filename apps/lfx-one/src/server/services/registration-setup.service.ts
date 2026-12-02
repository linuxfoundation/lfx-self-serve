// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CVENT_DEFAULT_REGISTRATION_TYPE_ID, EVENT_REGISTRATION_CONFIG_FLAG, EVENT_REGISTRATION_FLAG, SHARE_KIT_SLUG_PATTERN } from '@lfx-one/shared/constants';
import {
  CventAdmissionItem,
  CventFeeItem,
  CventFeeItems,
  CventQuestion,
  CventRegistrationType,
  EventRegistrationConfigEntry,
  EventRegistrationConfigFlag,
  RegistrationQuestion,
  RegistrationSetupResult,
  RegistrationTemplate,
  RegistrationTemplateQuestion,
  RegistrationTicket,
} from '@lfx-one/shared/interfaces';
import { parseEventRegistrationConfigEntry, validateRegistrationTemplate } from '@lfx-one/shared/server';
import { Request } from 'express';

import { CventService } from './cvent.service';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';

const REGISTRATION_TEMPLATE_FILE = 'registration-template.json';

/**
 * Resolves `apps/lfx-one/content/registration`. Both runtime layouts put this file three levels below `apps/lfx-one/` (dev:
 * `src/server/services/`, bundle: `dist/lfx-one/server/`), the same climb the share kit loader uses; the Docker runtime stage
 * copies `apps/lfx-one/content`.
 */
export function resolveRegistrationContentDir(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'content', 'registration');
}
const OPERATION = 'get_registration_setup';

/**
 * Reads and validates the LF-wide registration template once. Returns null (after logging the problems) when the file is
 * missing, is not JSON or fails validation, so an invalid template makes setup `unavailable` instead of crashing the server.
 */
export function loadRegistrationTemplate(contentDir: string = resolveRegistrationContentDir()): RegistrationTemplate | null {
  const file = join(contentDir, REGISTRATION_TEMPLATE_FILE);
  if (!existsSync(file)) {
    logger.warning(undefined, 'load_registration_template', 'Registration template not found; native registration is unavailable', { file });
    return null;
  }

  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    logger.warning(undefined, 'load_registration_template', 'Registration template is not valid JSON', {
      file,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return null;
  }

  const result = validateRegistrationTemplate(raw);
  if (!result.ok || !result.template) {
    logger.warning(undefined, 'load_registration_template', 'Registration template failed validation', { file, problems: result.problems });
    return null;
  }
  return result.template;
}

export interface RegistrationSetupDeps {
  cvent?: CventService;
  flags?: LaunchDarklyServerService;
  /** `null` means the template is invalid or missing. Omit to load it from the content folder. */
  template?: RegistrationTemplate | null;
}

/**
 * Registration setup for one event (#6526): the two LaunchDarkly flags, Cvent reads by Cvent event id, and the LF-wide question
 * template, merged. There is no per-event file. Native = `event-registration` on AND the slug present and enabled in
 * `event-registration-config`.
 *
 * `getSetup` never throws. It returns `ready` with the setup, `disabled` when a switch is off or the slug is not configured,
 * or `unavailable` with a reason. Read-only: nothing here writes to Cvent, and no price is ever guessed (a price that cannot
 * be read stays null and the ticket is not free).
 */
export class RegistrationSetupService {
  private readonly cvent: CventService;
  private readonly flags: LaunchDarklyServerService;
  private readonly template: RegistrationTemplate | null;
  private readonly templateQuestions: Map<string, RegistrationTemplateQuestion>;

  public constructor(deps: RegistrationSetupDeps = {}) {
    this.cvent = deps.cvent ?? new CventService();
    this.flags = deps.flags ?? LaunchDarklyServerService.getInstance();
    this.template = deps.template === undefined ? loadRegistrationTemplate() : deps.template;
    this.templateQuestions = new Map(Object.entries(this.template?.questions ?? {}).map(([key, rule]) => [key.toLowerCase(), rule]));
  }

  public async getSetup(req: Request, slug: string): Promise<RegistrationSetupResult> {
    try {
      return await this.resolve(req, slug);
    } catch (error) {
      logger.warning(req, OPERATION, 'Registration setup failed unexpectedly; reporting unavailable', {
        error_type: error instanceof Error ? error.name : 'unknown',
      });
      return { status: 'unavailable', reason: 'network' };
    }
  }

  private async resolve(req: Request, slug: string): Promise<RegistrationSetupResult> {
    if (!SHARE_KIT_SLUG_PATTERN.test(slug)) {
      return { status: 'disabled', reason: 'not_configured' };
    }

    if (!(await this.flags.isFlagEnabled(req, EVENT_REGISTRATION_FLAG, false))) {
      return { status: 'disabled', reason: 'feature_off' };
    }

    const config = await this.flags.getJsonFlag<EventRegistrationConfigFlag>(req, EVENT_REGISTRATION_CONFIG_FLAG, {});
    if (typeof config !== 'object' || config === null || Array.isArray(config) || !Object.hasOwn(config, slug)) {
      return { status: 'disabled', reason: 'not_configured' };
    }
    const entry = parseEventRegistrationConfigEntry(config[slug]);
    if (!entry) {
      logger.warning(req, OPERATION, 'Config entry for the event is malformed; native registration is unavailable', { slug });
      return { status: 'unavailable', reason: 'config_invalid' };
    }
    if (!entry.enabled) {
      return { status: 'disabled', reason: 'event_off' };
    }

    if (!this.template) {
      return { status: 'unavailable', reason: 'template_invalid' };
    }
    if (!entry.cventEventId) {
      // The warehouse carries no Cvent event id, so every native event's config must name it.
      logger.warning(req, OPERATION, 'Config entry has no cventEventId; native registration is unavailable', { slug });
      return { status: 'unavailable', reason: 'event_id_unresolved' };
    }

    const eventId = entry.cventEventId;
    const [event, registrationTypes, admissionItems, feeItems, questions] = await Promise.all([
      this.cvent.getEvent(req, eventId),
      this.cvent.getRegistrationTypes(req, eventId),
      this.cvent.getAdmissionItems(req, eventId),
      this.cvent.getFeeItems(req, eventId),
      this.cvent.getQuestions(req, eventId),
    ]);

    if (event.status === 'unavailable') return { status: 'unavailable', reason: event.reason };
    if (registrationTypes.status === 'unavailable') return { status: 'unavailable', reason: registrationTypes.reason };
    if (admissionItems.status === 'unavailable') return { status: 'unavailable', reason: admissionItems.reason };
    if (feeItems.status === 'unavailable') return { status: 'unavailable', reason: feeItems.reason };
    if (questions.status === 'unavailable') return { status: 'unavailable', reason: questions.reason };

    const tickets = this.buildTickets(req, slug, entry, registrationTypes.data, admissionItems.data, feeItems.data);
    if (tickets.length === 0) {
      return { status: 'unavailable', reason: 'no_tickets' };
    }

    return {
      status: 'ready',
      setup: {
        eventSlug: slug,
        cventEventId: eventId,
        event: event.data,
        tickets,
        questions: this.buildQuestions(req, slug, entry, questions.data, this.template),
      },
    };
  }

  /** One ticket per configured registration type that exists, can register (has a path) and is open; the all-zero default type is never offered. */
  private buildTickets(
    req: Request,
    slug: string,
    entry: EventRegistrationConfigEntry,
    types: CventRegistrationType[],
    admissionItems: CventAdmissionItem[],
    feeItems: CventFeeItems
  ): RegistrationTicket[] {
    // Cvent links no admission item to a registration type, so only a lone item is unambiguous.
    const admissionItem = admissionItems.length === 1 ? admissionItems[0] : null;
    const fee = admissionItem ? pickFee(feeItems, admissionItem.id) : null;
    const offerable = types.filter((type) => !sameId(type.id, CVENT_DEFAULT_REGISTRATION_TYPE_ID));

    const tickets: RegistrationTicket[] = [];
    const seen = new Set<string>();
    for (const wanted of entry.registrationTypes) {
      const needle = wanted.trim().toLowerCase();
      const type = offerable.find((candidate) => candidate.code.toLowerCase() === needle || candidate.name.toLowerCase() === needle);
      if (!type) {
        logger.warning(req, OPERATION, 'Configured registration type not found on the Cvent event', { slug, registration_type: wanted });
        continue;
      }
      if (!type.pathId || !type.openForRegistration) {
        logger.warning(req, OPERATION, 'Configured registration type has no registration path or is closed; not offered', { slug, registration_type: wanted });
        continue;
      }
      const key = type.id.toLowerCase();
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);

      tickets.push({
        registrationTypeId: type.id,
        registrationTypeCode: type.code,
        registrationTypeName: type.name,
        pathId: type.pathId,
        admissionItemId: admissionItem?.id ?? null,
        admissionItemName: admissionItem?.name ?? null,
        price: fee ? fee.amount : null,
        currency: fee ? fee.currency : null,
        isFree: fee !== null && fee.amount === 0,
      });
    }
    return tickets;
  }

  /** A mapped question takes its template rule; every other question takes the `unmapped` default (optional, event-only). */
  private buildQuestions(
    req: Request,
    slug: string,
    entry: EventRegistrationConfigEntry,
    questions: CventQuestion[],
    template: RegistrationTemplate
  ): RegistrationQuestion[] {
    const keyByQuestionId = new Map(Object.entries(entry.questions).map(([id, key]) => [id.toLowerCase(), key]));

    return questions.map((question) => {
      const mappedKey = keyByQuestionId.get(question.id.toLowerCase());
      const rule = mappedKey ? this.templateQuestions.get(mappedKey.toLowerCase()) : undefined;
      if (mappedKey && !rule) {
        logger.warning(req, OPERATION, 'Question map names a template key that does not exist; using the unmapped default', { slug, template_key: mappedKey });
      }

      return {
        id: question.id,
        code: question.code,
        text: question.text,
        type: question.type,
        choices: question.choices,
        key: rule && mappedKey ? mappedKey : null,
        required: rule ? rule.required : template.unmapped.required,
        reuse: rule ? rule.reuse : template.unmapped.reuse,
        profileField: rule ? rule.profileField : null,
        sensitive: rule?.sensitive === true,
      };
    });
  }
}

function sameId(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/**
 * The product's price, or null when it cannot be known. Cvent does not say which registration type or date tier an extra fee
 * applies to, so the price is known only when the product has exactly one active fee and it is the default one. A second active
 * fee (default or not), no active fee, or an unreadable fee row that names the product all leave the price unknown.
 */
function pickFee(feeItems: CventFeeItems, productId: string): CventFeeItem | null {
  if (feeItems.unreadable.some((row) => row.productId !== null && sameId(row.productId, productId))) {
    return null;
  }
  const active = feeItems.items.filter((fee) => sameId(fee.productId, productId) && fee.active);
  return active.length === 1 && active[0].isDefault ? active[0] : null;
}
