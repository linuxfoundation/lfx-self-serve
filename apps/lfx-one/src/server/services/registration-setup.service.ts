// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CVENT_DEFAULT_REGISTRATION_TYPE_ID,
  CVENT_FILE_UPLOAD_QUESTION_TYPE,
  EVENT_CHECKOUT_CONFIG_FLAG,
  EVENT_REGISTRATION_FLAG,
  REGISTRATION_SETUP_OPERATION,
  REGISTRATION_TEMPLATE_FILE,
  SHARE_KIT_SLUG_PATTERN,
} from '@lfx-one/shared/constants';
import {
  CventAdmissionItem,
  CventFeeItem,
  CventFeeItems,
  CventQuestion,
  CventReader,
  CventRegistrationType,
  EventCheckoutConfigEntry,
  EventCheckoutConfigFlag,
  HandoffScope,
  RegistrationFlagReader,
  RegistrationQuestion,
  RegistrationSetupDeps,
  RegistrationSetupResult,
  RegistrationTemplate,
  RegistrationTicket,
} from '@lfx-one/shared/interfaces';
import {
  classifyRegistrationType,
  findTemplateQuestion,
  isHandoffRegistrationType,
  matchRegistrationQuestion,
  parseEventCheckoutConfigEntry,
  validateRegistrationTemplate,
} from '@lfx-one/shared/server';
import { Request } from 'express';

import { CventService } from './cvent.service';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';

/**
 * Resolves `apps/lfx-one/content/registration`. Both runtime layouts put this file three levels below `apps/lfx-one/` (dev:
 * `src/server/services/`, bundle: `dist/lfx-one/server/`), the same climb the share kit loader uses; the Docker runtime stage
 * copies `apps/lfx-one/content`.
 */
export function resolveRegistrationContentDir(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'content', 'registration');
}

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

/**
 * Registration setup for one event (#6526): the two LaunchDarkly flags, Cvent reads by Cvent event id, and the LF-wide question
 * template, merged. There is no per-event file. Native = `event-registration` on AND the slug present and enabled in
 * `event-registration-config`, the Stripe checkout config (`EventCheckoutConfigEntry`). Since #7136 its only caller is Stripe checkout, which prices
 * tickets from it by design (price, ticket types and questions are per event; moving it to the event service is tracked in #7131). The Register button, the
 * deep link and the wallet pass do not read it.
 *
 * `getSetup` never throws. It returns `ready` with the setup, `disabled` when a switch is off or the slug is not configured,
 * or `unavailable` with a reason. Read-only: nothing here writes to Cvent, and no price is ever guessed (a price that cannot
 * be read stays null and the ticket is not free).
 */
export class RegistrationSetupService {
  private readonly cvent: CventReader;
  private readonly flags: RegistrationFlagReader;
  private readonly template: RegistrationTemplate | null;

  public constructor(deps: RegistrationSetupDeps = {}) {
    this.cvent = deps.cvent ?? new CventService();
    this.flags = deps.flags ?? LaunchDarklyServerService.getInstance();
    this.template = deps.template === undefined ? loadRegistrationTemplate() : deps.template;
  }

  public async getSetup(req: Request, slug: string): Promise<RegistrationSetupResult> {
    try {
      return await this.resolve(req, slug);
    } catch (error) {
      logger.warning(req, REGISTRATION_SETUP_OPERATION, 'Registration setup failed unexpectedly; reporting unavailable', {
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

    const config = await this.flags.getJsonFlag<EventCheckoutConfigFlag>(req, EVENT_CHECKOUT_CONFIG_FLAG, {});
    if (typeof config !== 'object' || config === null || Array.isArray(config)) {
      return { status: 'disabled', reason: 'not_configured' };
    }
    // An entry answers for its flag key, or for the `slug` it names when the key is something else (#6530).
    const rawEntry = Object.hasOwn(config, slug)
      ? config[slug]
      : Object.values(config).find((candidate) => (candidate as { slug?: unknown } | null)?.slug === slug);
    if (rawEntry === undefined) {
      return { status: 'disabled', reason: 'not_configured' };
    }
    const entry = parseEventCheckoutConfigEntry(rawEntry);
    if (!entry) {
      logger.warning(req, REGISTRATION_SETUP_OPERATION, 'Config entry for the event is malformed; native registration is unavailable', { slug });
      return { status: 'unavailable', reason: 'config_invalid' };
    }
    if (!entry.enabled) {
      return { status: 'disabled', reason: 'event_off' };
    }

    const template = this.template;
    if (!template) {
      return { status: 'unavailable', reason: 'template_invalid' };
    }
    if (!entry.cventEventId) {
      // The warehouse carries no Cvent event id, so every native event's config must name it.
      logger.warning(req, REGISTRATION_SETUP_OPERATION, 'Config entry has no cventEventId; native registration is unavailable', { slug });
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

    const builtQuestions = this.buildQuestions(req, slug, entry, questions.data, template);
    // A question the template knows hands off only the Academic types (its proof); any other upload hands off every ticket.
    const handoffQuestions = builtQuestions.filter((question) => question.handoff);
    const handoffScope: HandoffScope = {
      academic: handoffQuestions.length > 0,
      all: handoffQuestions.some((question) => !(question.key && findTemplateQuestion(template, question.key)?.handoff === true)),
    };
    const tickets = this.buildTickets(req, slug, entry, registrationTypes.data, admissionItems.data, feeItems.data, template, handoffScope);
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
        questions: builtQuestions,
      },
    };
  }

  /**
   * One ticket per registration type the template lists as public, plus the event's own exceptions (`entry.registrationTypes`),
   * that exists, can register (has a path) and is open. Internal and unlisted types are offered only as an exception; the
   * all-zero default type is never offered. A public handoff type (Academic) continues on Cvent when the event asks the Academic
   * proof; every ticket does when the event asks any other question LFX cannot render (an unknown upload).
   */
  private buildTickets(
    req: Request,
    slug: string,
    entry: EventCheckoutConfigEntry,
    types: CventRegistrationType[],
    admissionItems: CventAdmissionItem[],
    feeItems: CventFeeItems,
    template: RegistrationTemplate,
    handoffScope: HandoffScope
  ): RegistrationTicket[] {
    // Cvent links no admission item to a registration type, so only a lone item is unambiguous.
    const admissionItem = admissionItems.length === 1 ? admissionItems[0] : null;
    const fee = admissionItem ? pickFee(feeItems, admissionItem.id) : null;
    const offerable = types.filter((type) => !sameId(type.id, CVENT_DEFAULT_REGISTRATION_TYPE_ID));

    const tickets: RegistrationTicket[] = [];
    const seen = new Set<string>();
    const offer = (type: CventRegistrationType, pathId: string): void => {
      const key = type.id.toLowerCase();
      if (seen.has(key)) {
        return;
      }
      seen.add(key);

      tickets.push({
        registrationTypeId: type.id,
        registrationTypeCode: type.code,
        registrationTypeName: type.name,
        pathId,
        admissionItemId: admissionItem?.id ?? null,
        admissionItemName: admissionItem?.name ?? null,
        price: fee ? fee.amount : null,
        currency: fee ? fee.currency : null,
        isFree: fee !== null && fee.amount === 0,
        handoff: handoffScope.all || (handoffScope.academic && isHandoffRegistrationType(type, template)),
      });
    };

    // Validate the event's exceptions first (so a bad one logs a warning), then offer exceptions and public types in Cvent order.
    const exceptions = new Set<string>();
    for (const wanted of entry.registrationTypes) {
      const needle = wanted.trim().toLowerCase();
      const type = offerable.find((candidate) => candidate.code.toLowerCase() === needle || candidate.name.toLowerCase() === needle);
      if (!type) {
        logger.warning(req, REGISTRATION_SETUP_OPERATION, 'Configured registration type not found on the Cvent event', { slug, registration_type: wanted });
        continue;
      }
      if (!type.pathId || !type.openForRegistration) {
        logger.warning(req, REGISTRATION_SETUP_OPERATION, 'Configured registration type has no registration path or is closed; not offered', {
          slug,
          registration_type: wanted,
        });
        continue;
      }
      exceptions.add(type.id.toLowerCase());
    }

    for (const type of offerable) {
      if (!type.pathId || !type.openForRegistration) {
        continue;
      }
      if (exceptions.has(type.id.toLowerCase()) || classifyRegistrationType(type, template) === 'public') {
        offer(type, type.pathId);
      }
    }
    return tickets;
  }

  /**
   * Each question takes the rule of the template key it matches (the event's `questions` map first, then code, then text), is
   * dropped when that rule hides it, and otherwise carries the rule's wording, source, order and flags. A question no key matches
   * takes the `unmapped` default. Shown questions are returned in template order, unmatched ones last in Cvent order.
   */
  private buildQuestions(
    req: Request,
    slug: string,
    entry: EventCheckoutConfigEntry,
    questions: CventQuestion[],
    template: RegistrationTemplate
  ): RegistrationQuestion[] {
    for (const [questionId, key] of Object.entries(entry.questions)) {
      if (!findTemplateQuestion(template, key)) {
        logger.warning(req, REGISTRATION_SETUP_OPERATION, 'Question map names a template key that does not exist; template matching applies', {
          slug,
          question_id: questionId,
          template_key: key,
        });
      }
    }

    const built: RegistrationQuestion[] = [];
    for (const question of questions) {
      const key = matchRegistrationQuestion(question, template, entry.questions);
      const rule = key ? template.questions[key] : undefined;
      if (rule ? rule.visibility === 'hide' : template.unmapped.visibility === 'hide') {
        continue;
      }

      built.push({
        id: question.id,
        code: question.code,
        text: question.text,
        type: question.type,
        choices: question.choices,
        key,
        label: rule ? rule.label : question.text,
        required: rule ? rule.required : template.unmapped.required,
        source: rule ? rule.source : template.unmapped.source,
        group: rule ? rule.group : null,
        order: rule ? rule.order : null,
        sensitive: rule?.sensitive === true,
        legalTextRef: rule?.legalTextRef ?? null,
        handoff: rule?.handoff === true || question.type === CVENT_FILE_UPLOAD_QUESTION_TYPE,
        showForTypes: rule?.showForTypes ?? [],
      });
    }

    return built
      .map((question, index) => ({ question, index }))
      .sort((a, b) => (a.question.order ?? Number.MAX_SAFE_INTEGER) - (b.question.order ?? Number.MAX_SAFE_INTEGER) || a.index - b.index)
      .map(({ question }) => question);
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
