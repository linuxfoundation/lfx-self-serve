// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  BRAND_KIT_ICON_HIGHLIGHT_INDEX,
  BRAND_KIT_ICON_SAMPLES,
  BRAND_KIT_ICON_STRIP_INK,
  MKTG_ARTIFACT_SPECS,
  MKTG_FAMILY_EXPORT_ACTIVE,
  MKTG_FAMILY_EXPORT_ACTIVE_TTL_MS,
  MKTG_FAMILY_EXPORT_CLAIM_ATTEMPTS,
  MKTG_FAMILY_EXPORT_KINDS,
  MKTG_FAMILY_EXPORT_MARKER_SCHEMA,
  MKTG_FAMILY_EXPORT_SCHEMA,
  MKTG_KIT_FAMILIES,
  MKTG_LIVING_DOCUMENT_ID,
  MKTG_SLIDES_EXPORT_START_MESSAGES,
  MKTG_SLIDES_EXPORT_CONTRACT_ID,
  MKTG_SLIDES_EXPORT_GUILD_HANDLE,
  MKTG_SLIDES_EXPORT_ICON_FIELDS,
  MKTG_SLIDES_EXPORT_ICON_SIDE_PX,
  MKTG_SLIDES_EXPORT_LOGO_CONTENT_TYPE,
  MKTG_SLIDES_EXPORT_LOGO_KEY_PREFIX,
  MKTG_SLIDES_EXPORT_LOGO_VARIANT_FIELDS,
  MKTG_SLIDES_EXPORT_LOGO_VARIANTS,
  MKTG_SLIDES_EXPORT_MAX_LOGO_URL_CHARS,
  MKTG_SLIDES_EXPORT_POLL,
  MKTG_SLIDES_EXPORT_RECORD_SCHEMA,
  MKTG_REVISION_CONTENT_TYPE,
} from '@lfx-one/shared/constants';
import {
  BrandKitIconShape,
  BrandKitRevision,
  MktgFamilyExportLastResponse,
  MktgFamilyExportAgentKey,
  MktgFamilyExportHold,
  MktgFamilyExportMarker,
  MktgFamilyExportMember,
  MktgFamilyExportRecord,
  MktgFamilyExportResultResponse,
  MktgFamilyExportRunning,
  MktgFamilyExportSelection,
  MktgFamilyExportSnapshot,
  MktgFamilyExportStarted,
  MktgFamilyExportStartRequest,
  MktgSlidesExportDeckRecord,
  MktgSlidesExportPollOutcome,
  MktgDocumentType,
  MktgRevisionSummary,
  MktgSlidesExportAgentKey,
  MktgSlidesExportEnvelope,
  MktgSlidesExportForm,
  MktgSlidesExportIconFailure,
  MktgSlidesExportIconFields,
  MktgSlidesExportIconImage,
  MktgSlidesExportIconOutcome,
  MktgSlidesExportLastResponse,
  MktgSlidesExportLogoFields,
  MktgSlidesExportLogoVariant,
  MktgSlidesExportLogoVariantUrls,
  MktgSlidesExportLogContext,
  MktgSlidesExportPublishedImage,
  MktgSlidesExportPublishedLogo,
  MktgSlidesExportPublishedPng,
  MktgLogoDrawnPngs,
  MktgLogoVariantSource,
  MktgSlidesExportRecord,
  MktgSlidesExportResultContext,
  MktgSlidesExportResultResponse,
  MktgSlidesExportRevisionRef,
  MktgSlidesExportStarted,
  MktgSlidesExportStartInput,
  MktgStoredRevision,
  ObjectStorePutInput,
} from '@lfx-one/shared/interfaces';
import {
  brandKitIconColours,
  settledMktgSessionError,
  buildMktgSlidesExportPrefix,
  buildMktgFamilyExportActiveKey,
  buildMktgFamilyExportPrefix,
  buildMktgFamilyExportRecordKey,
  findMktgDocumentType,
  isMktgDisplayName,
  isMktgFamilyExportStale,
  mktgFamilyExportAgentKeys,
  readMktgFamilyExportMarker,
  readMktgFamilyExportRecord,
  buildMktgSlidesExportRecordKey,
  classifyMktgSlidesExportFailure,
  extractMktgEnvelopeCandidates,
  mktgSlidesExportContentJson,
  mktgSlidesExportDeckTitle,
  mktgSlidesExportFailed,
  mktgSlidesExportOneLine,
  mktgSlidesExportToday,
  parseMktgSlidesExportRecordKey,
  readBrandKitRevision,
  readBoilerplatesContent,
  readFaqContent,
  faqSlidesExportQuestions,
  readFoundationMessageContent,
  readMktgSlidesExportRecord,
  renderMktgSlidesExportFormMessage,
  validateMktgSlidesExportEnvelope,
} from '@lfx-one/shared/utils';
import { createHash, randomUUID } from 'node:crypto';
import { Request } from 'express';

import { MKTG_SLIDES_EXPORT_DEFAULT_FOLDER_ID, MKTG_SLIDES_EXPORT_FOLDER_ID_ENV } from '../constants';
import { AuthenticationError, ConflictError, MicroserviceError, ResourceNotFoundError } from '../errors';
import { getEffectiveSub } from '../utils/auth-helper';
import { getAvatarCdnPrefix } from '../utils/avatar-url.util';
import { brandKitIconSvg } from '../utils/mktg-brand-kit-icons.util';
import { rasterizeLogoSvg } from '../utils/mktg-logo-png.util';
import { logoVariantSources, recolourLogoPngSvg } from '../utils/mktg-logo-variants.util';
import { redraftWasNotAccepted } from '../utils/mktg-redraft-start.util';
import { GuildService } from './guild.service';
import { logger } from './logger.service';
import { MktgDocumentAuthorService } from './mktg-document-author.service';
import { MktgDocumentStoreService } from './mktg-document-store.service';
import { ObjectStoreService } from './object-store.service';

/**
 * Export to Google Slides (slides-export-output/v1; Guild
 * linux-foundation~slides-export, a coded agent with no model).
 *
 * 1. Start: the asset is read from the document store, never from the
 *    browser — the revision the page names, as LFX One stores it: a
 *    framework revision's `{mf, icp, mh, nums}` plus the project's stored
 *    Brand Kit tokens when it has a kit (so the deck takes its colours and
 *    typeface), or a kit revision's whole stored kit with its chapters (so
 *    the deck lays out the book; slides-export 1.1.0 or later). The deck
 *    goes to the Marketing OS folder, or the one the environment names
 *    (`folder_id`, MKTG_SLIDES_EXPORT_FOLDER_ID), or, on an update,
 *    refreshes the deck of the document's last export (`deck_id`, from the
 *    stored export record, never the browser). The form is sent as the one
 *    rendered text message the exporter parses back, with the
 *    `@slides-export` mention on a line of its own so the intake header line
 *    stays intact.
 * 2. The logo: the Slides API fetches a public PNG, JPEG or GIF; the kit
 *    stores SVG. This server draws the stored kit's primary logo as a PNG
 *    (never bytes from the browser: what is published is always the kit's
 *    own logo) and publishes it to the public, CDN-fronted image bucket
 *    under a content-addressed key. Beside it go the variants the deck's
 *    layouts place (slides-export 1.1.2 or later): the symbol, the reversed
 *    and one-colour lockups and the reversed symbol, derived from the kit's
 *    logo files the way the web view draws them and published the same way;
 *    a variant that cannot be drawn or published is left out of the intake
 *    and the deck drops that slot (slides-export 1.1.2).
 *    Where there is no public URL (local development: no CDN prefix, and the
 *    object store is not reachable from Google) no logo is sent: the deck
 *    still takes the kit's colours and typeface, and the result says so.
 *    Beside the logo go the kit's iconography samples (`publishIcons`):
 *    the eight shared line icons drawn by this server in the kit's own
 *    colours (the tiles' ink, white, and the one highlight), published the
 *    same way and sent as three optional fields; when any of them cannot be
 *    drawn or published none is sent, and the export goes on without them.
 * 3. Result: the exporter's final output — the envelope as text on its
 *    `agent_notification_message` — is validated and its `content_sha256`
 *    recomputed; the deck is then kept as an export record beside the
 *    revision it was made from (`slides-exports/{project}/{agentKey}/
 *    {documentId}/{time}-{sha}.json`, immutable and content-addressed, no
 *    personal identity). An error event, or a final output that is not an
 *    envelope, is a failed export, answered with a plain message only.
 *    The server polls every export it starts to its end itself, so the
 *    record is kept even when no browser does (the page left mid-export);
 *    the browser's polls write the same content-addressed record, once.
 * 4. A family exports one at a time, and the first start wins: the start
 *    takes the family's one in-flight marker with a conditional write before
 *    it reads or sends anything (`claimFamilyExport`), so a second start is
 *    refused with who holds the family and since when, and an update reads
 *    the last deck with no other export in flight. The marker is released
 *    when the export ends with a known outcome (a deck only once its record
 *    is kept; a start Guild may have accepted keeps it), and holds nothing
 *    past its deadline (`MKTG_FAMILY_EXPORT_ACTIVE_TTL_MS`).
 */
export class MktgSlidesExportService {
  private readonly guildService = new GuildService();
  private readonly documentStore = new MktgDocumentStoreService();
  private readonly objectStore = new ObjectStoreService();
  private readonly authors = new MktgDocumentAuthorService();

  /** Start an export on a fresh session. Throws a 404 when the revision is not stored, a 409 when it holds nothing to export or there is no deck to update. */
  public async startExport(req: Request, input: MktgSlidesExportStartInput): Promise<MktgSlidesExportStarted> {
    const found = await this.documentStore.readExportRevision(req, input.project, input.type, input.documentId, input.selector);
    if (!found) {
      throw new ResourceNotFoundError('Stored revision to export', input.selector.revisionId ?? input.selector.contentSha256, {
        operation: 'mktg_slides_export_start',
        service: 'mktg_slides_export_service',
        path: req.path,
        code: 'REVISION_NOT_STORED',
      });
    }

    const { assets, kit } = await this.exportAssets(req, input, found.revision, found.summary.number);

    let deckId: string | undefined;
    if (input.mode === 'update') {
      const last = await this.readLastExport(req, input.project, input.agentKey, input.documentId);
      if (!last) {
        throw new ConflictError('There is no earlier deck to update. Create a new deck instead.', 'NO_DECK_TO_UPDATE', {
          operation: 'mktg_slides_export_start',
          service: 'mktg_slides_export_service',
          path: req.path,
        });
      }
      deckId = last.deckId;
    }

    const logo = await this.publishLogo(req, input.project, kit);
    const icons = await this.publishIcons(req, input.project, kit);
    const projectName = mktgSlidesExportOneLine(input.projectName) || input.project;
    const runDate = mktgSlidesExportToday();
    const form: MktgSlidesExportForm = {
      project_name: projectName,
      run_date: runDate,
      ...(deckId ? { deck_id: deckId } : { folder_id: this.folderId(), deck_title: mktgSlidesExportDeckTitle(input.agentKey, projectName, runDate) }),
      ...this.logoFormFields(logo),
      ...icons,
      assets,
    };

    logger.info(req, 'mktg_slides_export_start', 'Composed the Slides export intake', {
      agent: input.agentKey,
      revision: found.summary.number,
      mode: input.mode,
      assets: Object.keys(assets),
      has_logo: !!logo.url,
      logo_note: logo.note,
      logo_variants: Object.keys(logo.variants),
      has_icons: Object.keys(icons).length > 0,
    });

    const sessionId = await this.guildService.createSession(req, {
      message: renderMktgSlidesExportFormMessage(form),
      handle: MKTG_SLIDES_EXPORT_GUILD_HANDLE,
      mentionOnOwnLine: true,
    });

    const context: MktgSlidesExportResultContext = {
      project: input.project,
      type: input.type,
      agentKey: input.agentKey,
      documentId: input.documentId,
      revisionId: found.summary.id,
    };
    this.finishInBackground(req, sessionId, () => this.getResult(req, sessionId, context), { agent: input.agentKey });

    return { sessionId, revision: this.revisionRef(found.summary), mode: input.mode, logoNote: logo.note };
  }

  /**
   * The session's result: `ready` with the export record once a valid
   * envelope is the exporter's output (the record is kept beside the
   * revision; a failed write is logged and the deck still returned),
   * `failed` with a plain message on an error, `pending` otherwise.
   */
  public async getResult(req: Request, sessionId: string, context: MktgSlidesExportResultContext): Promise<MktgSlidesExportResultResponse> {
    const outcome = await this.readResult(req, sessionId, context.agentKey);
    if (outcome.status === 'ready') {
      const { envelope } = outcome;
      const revision = await this.documentStore.readExportedRevision(req, context.project, context.type, context.documentId, context.revisionId);
      if (!revision) {
        throw new ResourceNotFoundError('Exported revision', context.revisionId, {
          operation: 'mktg_slides_export_result',
          service: 'mktg_slides_export_service',
          path: req.path,
        });
      }
      const record = this.buildRecord(context, revision, envelope);
      await this.keepRecord(req, record);
      logger.info(req, 'mktg_slides_export_result', 'Slides export ready', {
        agent: context.agentKey,
        mode: envelope.mode,
        slides: envelope.slide_count,
        kit: envelope.content.branded.kit,
        logo: envelope.content.branded.logo,
        logos_skipped: envelope.content.branded.logos_skipped,
        agent_version: envelope.agent.agent_version,
      });
      return { status: 'ready', record };
    }

    return outcome;
  }

  /**
   * Last export and approved-current identity for freshness comparison only.
   * Export start selects approved-current bytes; result polling loads the
   * exact revision selected at start even if approval/current has moved.
   */
  public async getLast(
    req: Request,
    project: string,
    type: MktgDocumentType,
    agentKey: MktgSlidesExportAgentKey,
    documentId: string
  ): Promise<MktgSlidesExportLastResponse> {
    const [last, summary] = await Promise.all([
      this.readLastExport(req, project, agentKey, documentId),
      this.documentStore.readApprovedCurrentSummary(req, project, type, documentId),
    ]);
    const latestRevision = summary ? { id: summary.id, number: summary.number, contentSha256: summary.contentSha256 } : null;
    return { last, latestRevision };
  }

  /**
   * One family export at a time, and the first start wins. The family's marker is taken before anything is read or
   * sent, so a second start (another writer, another tab, a second click) is refused with 409
   * MKTG_FAMILY_EXPORT_ACTIVE, and an update reads the last deck with no other export in flight. A start that fails
   * before anything is sent, or that Guild refused (`redraftWasNotAccepted`), releases the marker at once. A send
   * with no certain outcome (a timeout, a 2xx with no session id, a 5xx) may be an export Guild accepted that nobody
   * can follow: the marker is kept, cut to the poll deadline of an export sent now. Once the session exists the
   * result that ends it releases the marker (`familyResult`), or this server's own poll when it gives up.
   */
  public async startFamilyExport(req: Request, input: MktgFamilyExportStartRequest & { projectName: string }): Promise<MktgFamilyExportStarted> {
    const marker = await this.claimFamilyExport(req, input.project, input.familyId);
    const dispatch = { sent: false };
    let started: MktgFamilyExportStarted;
    try {
      started = await this.sendFamilyExport(req, input, dispatch);
    } catch (error) {
      const refused = !dispatch.sent || redraftWasNotAccepted(error, false);
      if (!refused) {
        logger.warning(req, 'mktg_family_export_start', 'Guild may have accepted the family export — the family stays held to its deadline', {
          family: input.familyId,
          err: error,
        });
      }
      const until = refused ? 0 : Date.now() + MKTG_SLIDES_EXPORT_POLL.timeoutMs;
      await this.releaseFamilyExport(req, input.project, input.familyId, { claim: marker.claim }, until);
      throw error;
    }
    const { sessionId, snapshot } = started;
    await this.bindFamilyExport(req, marker, sessionId);
    const held: MktgFamilyExportHold = { claim: marker.claim, sessionId };
    this.finishInBackground(
      req,
      sessionId,
      () => this.familyResult(req, sessionId, snapshot, held),
      { family: input.familyId },
      () => this.releaseFamilyExport(req, input.project, input.familyId, held)
    );
    return started;
  }

  /** The session's result; any answer that ends the export releases the family's marker. */
  public getFamilyResult(req: Request, sessionId: string, snapshot: MktgFamilyExportSnapshot): Promise<MktgFamilyExportResultResponse> {
    return this.familyResult(req, sessionId, snapshot, { sessionId });
  }

  public async getFamilyLast(req: Request, project: string, familyId: string): Promise<MktgFamilyExportLastResponse> {
    // The marker is read before the records, never beside them: a finished export keeps its record and only then
    // releases the marker, so an answer that says nothing is running always carries that export's deck.
    const running = await this.readFamilyRunning(req, project, familyId);
    const keys = mktgFamilyExportAgentKeys(familyId);
    const [last, members] = await Promise.all([
      this.readFamilyRecord(req, project, familyId),
      Promise.all(
        keys.map(async (agentKey) => {
          const type = findMktgDocumentType(agentKey);
          const summary = type ? await this.documentStore.readApprovedCurrentSummary(req, project, type, MKTG_LIVING_DOCUMENT_ID) : null;
          return summary ? this.familyMember(agentKey, summary) : null;
        })
      ),
    ]);
    const currentMembers = members.filter((member): member is MktgFamilyExportMember => member !== null);
    const skippedMembers = keys.filter((key) => !currentMembers.some((member) => member.agentKey === key));
    return { last, currentMembers, skippedMembers, stale: isMktgFamilyExportStale(last, currentMembers), running };
  }

  /** One family export from approved members only; a missing approval is not an unreadable stored asset. `dispatch.sent` is set once the request may reach Guild. */
  private async sendFamilyExport(
    req: Request,
    input: MktgFamilyExportStartRequest & { projectName: string },
    dispatch: { sent: boolean }
  ): Promise<MktgFamilyExportStarted> {
    const last = input.mode === 'update' ? await this.readFamilyRecord(req, input.project, input.familyId) : null;
    if (input.mode === 'update' && !last) throw new ConflictError(MKTG_SLIDES_EXPORT_START_MESSAGES['NO_DECK_TO_UPDATE'], 'NO_DECK_TO_UPDATE');
    const { selections, skippedMembers } = await this.selectFamily(req, input.project, input.familyId);
    if (!selections.length) throw new ConflictError(MKTG_SLIDES_EXPORT_START_MESSAGES['FAMILY_NOTHING_APPROVED'], 'FAMILY_NOTHING_APPROVED');
    const assets: MktgSlidesExportForm['assets'] = {};
    let kit: BrandKitRevision | null = null;
    for (const { member, revision } of selections) {
      const bundle = revision.record.bundle;
      let content: unknown = null;
      switch (member.agentKey) {
        case 'foundation-message': {
          // The framework member carries its revision number and date like the kit member (the deck's framework
          // opener prints "Version N" and the date from the wrapper; bare content prints neither).
          const framework = bundle.format === 'json' ? readFoundationMessageContent(bundle.markdown) : null;
          content = framework
            ? { version: member.revisionNumber, generated_at: this.generatedAt(bundle.sidecar, revision.record.createdAt), content: framework }
            : null;
          break;
        }
        case 'brand-kit': {
          kit = readBrandKitRevision(bundle.sidecar);
          if (kit) content = this.kitExportContent(kit, member.revisionNumber);
          break;
        }
        case 'boilerplates':
          content = readBoilerplatesContent(bundle.markdown)?.bp ?? null;
          break;
        case 'faq': {
          const faq = readFaqContent(bundle.markdown);
          content = faq ? faqSlidesExportQuestions(faq) : null;
          break;
        }
      }
      if (!content || (Array.isArray(content) && content.length === 0)) {
        throw new ConflictError(MKTG_SLIDES_EXPORT_START_MESSAGES['FAMILY_ASSET_UNREADABLE'], 'FAMILY_ASSET_UNREADABLE');
      }
      assets[MKTG_FAMILY_EXPORT_KINDS[member.agentKey]] = content;
    }
    const logo = await this.publishLogo(req, input.project, kit);
    const icons = await this.publishIcons(req, input.project, kit);
    const projectName = mktgSlidesExportOneLine(input.projectName) || input.project;
    const runDate = mktgSlidesExportToday();
    const familyName = MKTG_KIT_FAMILIES.find((family) => family.id === input.familyId)?.name ?? input.familyId;
    const form: MktgSlidesExportForm = {
      project_name: projectName,
      run_date: runDate,
      assets,
      ...(last ? { deck_id: last.deckId } : { folder_id: this.folderId(), deck_title: `${projectName} · ${familyName} · ${runDate}` }),
      ...this.logoFormFields(logo),
      ...icons,
    };
    dispatch.sent = true;
    const sessionId = await this.guildService.createSession(req, {
      message: renderMktgSlidesExportFormMessage(form),
      handle: MKTG_SLIDES_EXPORT_GUILD_HANDLE,
      mentionOnOwnLine: true,
    });
    const snapshot: MktgFamilyExportSnapshot = {
      project: input.project,
      familyId: input.familyId,
      mode: input.mode,
      deckId: last?.deckId ?? null,
      members: selections.map((selection) => selection.member),
    };
    logger.info(req, 'mktg_family_export_start', 'Composed approved family export', {
      family: input.familyId,
      assets: Object.keys(assets),
      skipped: skippedMembers,
      mode: input.mode,
      logo_variants: Object.keys(logo.variants),
      has_icons: Object.keys(icons).length > 0,
    });
    return { sessionId, snapshot, skippedMembers, logoNote: logo.note };
  }

  /**
   * The session's result, and the end of the family's marker: a pending export keeps it, and so does a poll that
   * throws on something the next one may read (storage, Guild) or that could not write a ready deck's record. Any
   * answer that ends the export releases it: a kept deck (after its record, so a reader that sees no marker sees
   * the deck), a failed export, or a deck whose signed revisions are gone, which no later poll can record.
   */
  private async familyResult(
    req: Request,
    sessionId: string,
    snapshot: MktgFamilyExportSnapshot,
    held: MktgFamilyExportHold
  ): Promise<MktgFamilyExportResultResponse> {
    const outcome = await this.readResult(req, sessionId);
    if (outcome.status === 'pending') return outcome;
    try {
      const result = outcome.status === 'ready' ? await this.recordFamilyResult(req, sessionId, snapshot, outcome.envelope) : outcome;
      await this.releaseFamilyExport(req, snapshot.project, snapshot.familyId, held);
      return result;
    } catch (error) {
      if (error instanceof ResourceNotFoundError) await this.releaseFamilyExport(req, snapshot.project, snapshot.familyId, held);
      throw error;
    }
  }

  private async recordFamilyResult(
    req: Request,
    sessionId: string,
    snapshot: MktgFamilyExportSnapshot,
    envelope: MktgSlidesExportEnvelope
  ): Promise<MktgFamilyExportResultResponse> {
    if (envelope.mode !== snapshot.mode || (snapshot.deckId && envelope.deck.id !== snapshot.deckId)) {
      logger.warning(req, 'mktg_family_export_result', 'Exporter result does not match the chosen mode or update deck', { session_id: sessionId });
      return mktgSlidesExportFailed('unknown');
    }
    // Validate the signed refs against immutable revisions, never today's approvals.
    for (const member of snapshot.members) {
      const type = findMktgDocumentType(member.agentKey);
      const revision = type ? await this.documentStore.readExportedRevision(req, snapshot.project, type, member.documentId, member.revisionId) : null;
      if (!revision || revision.contentSha256 !== member.contentSha256 || revision.number !== member.revisionNumber) {
        throw new ResourceNotFoundError('Exported family revision', member.revisionId);
      }
    }
    const record: MktgFamilyExportRecord = {
      ...this.deckRecord(snapshot.project, envelope),
      schema: MKTG_FAMILY_EXPORT_SCHEMA,
      familyId: snapshot.familyId,
      members: snapshot.members,
    };
    // A deck with no record must not free the family (the next start would make a second deck). Not a 404, so the
    // marker stays and the next poll, the browser's or this server's, writes the record again.
    if (!(await this.keepRecord(req, record))) {
      throw new MicroserviceError('The family export record could not be kept.', 503, 'MKTG_FAMILY_EXPORT_RECORD_NOT_KEPT', {
        operation: 'mktg_family_export_result',
        service: 'mktg_slides_export_service',
      });
    }
    return { status: 'ready', record };
  }

  /**
   * Take the family for one export. The marker is created only when none exists (`ifNoneMatch`), or written over the
   * exact version read (`ifMatch`) when that one holds nothing any more: released, past its deadline, or unreadable.
   * A live marker, or a write lost to another start, is the answer: 409 with who holds the family and since when,
   * read from the marker that won, so it names only an export that already holds the family. Nothing has been read
   * or sent when this throws.
   */
  private async claimFamilyExport(req: Request, project: string, familyId: string): Promise<MktgFamilyExportMarker> {
    const creatorSubject = this.authors.captureAuthorId(req);
    if (!creatorSubject) {
      throw new AuthenticationError('Could not identify the requesting user.', {
        operation: 'mktg_family_export_start',
        service: 'mktg_slides_export_service',
      });
    }
    const key = buildMktgFamilyExportActiveKey(project, familyId);
    for (let attempt = 0; attempt < MKTG_FAMILY_EXPORT_CLAIM_ATTEMPTS; attempt++) {
      const now = Date.now();
      const marker: MktgFamilyExportMarker = {
        schema: MKTG_FAMILY_EXPORT_MARKER_SCHEMA,
        project,
        familyId,
        claim: randomUUID(),
        creatorSubject,
        startedAt: new Date(now).toISOString(),
        expiresAt: now + MKTG_FAMILY_EXPORT_ACTIVE_TTL_MS,
        sessionId: null,
      };
      const saved = await this.objectStore.getPrivateObject(req, 'marketing-os-artifacts', key);
      if (!saved) {
        if (await this.objectStore.putPrivateObjectIfAbsent(req, 'marketing-os-artifacts', key, this.markerInput(marker))) return marker;
        continue;
      }
      const holder = readMktgFamilyExportMarker(saved.body, project, familyId);
      if (holder && holder.expiresAt > now) throw await this.familyActiveConflict(req, holder);
      if (!holder) {
        logger.warning(req, 'mktg_family_export_claim', 'The family export marker is unreadable — it holds nothing and is written over', { family: familyId });
      }
      if (
        saved.etag &&
        (await this.objectStore.putConditionalObject(req, 'marketing-os-artifacts', key, { ...this.markerInput(marker), ifMatch: saved.etag }, true))
      ) {
        return marker;
      }
    }
    // Every write was lost to another start and none could be read as the holder: still a refusal, naming nobody.
    throw await this.familyActiveConflict(req, null);
  }

  /**
   * Bind the created session to the marker, so a result poll on any replica releases the marker of the session it
   * reads. A marker that cannot be bound is not an error: the export goes on, and this server's own poll, which
   * holds the claim, releases it.
   */
  private async bindFamilyExport(req: Request, marker: MktgFamilyExportMarker, sessionId: string): Promise<void> {
    try {
      const key = buildMktgFamilyExportActiveKey(marker.project, marker.familyId);
      const saved = await this.objectStore.getPrivateObject(req, 'marketing-os-artifacts', key);
      const current = saved ? readMktgFamilyExportMarker(saved.body, marker.project, marker.familyId) : null;
      const bound =
        !!saved?.etag &&
        current?.claim === marker.claim &&
        (await this.objectStore.putConditionalObject(
          req,
          'marketing-os-artifacts',
          key,
          { ...this.markerInput({ ...current, sessionId }), ifMatch: saved.etag },
          true
        ));
      if (!bound) {
        logger.warning(req, 'mktg_family_export_claim', 'The family export marker could not be bound to its session — this server releases it', {
          family: marker.familyId,
        });
      }
    } catch (error) {
      logger.warning(req, 'mktg_family_export_claim', 'The family export marker could not be bound to its session — this server releases it', {
        family: marker.familyId,
        err: error,
      });
    }
  }

  /**
   * Release the marker the caller holds, by the start's claim or by the session it is bound to, over the exact
   * version read: a late release never frees a newer export's marker. It never throws: a deck or a failure still
   * reaches the user, and a marker that could not be released holds nothing past its deadline. `until` keeps the
   * marker to that time instead of releasing it (an uncertain start), and never extends it.
   */
  private async releaseFamilyExport(req: Request, project: string, familyId: string, held: MktgFamilyExportHold, until = 0): Promise<void> {
    try {
      const key = buildMktgFamilyExportActiveKey(project, familyId);
      // Twice: the second read answers a release lost to the session bind or to another release of the same export.
      for (let attempt = 0; attempt < 2; attempt++) {
        const saved = await this.objectStore.getPrivateObject(req, 'marketing-os-artifacts', key);
        const marker = saved ? readMktgFamilyExportMarker(saved.body, project, familyId) : null;
        const holds = !!marker && ((!!held.claim && marker.claim === held.claim) || (!!held.sessionId && marker.sessionId === held.sessionId));
        if (!saved?.etag || !marker || !holds || marker.expiresAt <= until) return;
        const released = await this.objectStore.putConditionalObject(
          req,
          'marketing-os-artifacts',
          key,
          { ...this.markerInput({ ...marker, expiresAt: until }), ifMatch: saved.etag },
          true
        );
        if (released) {
          logger.debug(req, 'mktg_family_export_release', until ? 'Shortened the family export marker' : 'Released the family export marker', {
            family: familyId,
          });
          return;
        }
      }
      logger.warning(req, 'mktg_family_export_release', 'The family export marker changed while it was released — its deadline frees the family', {
        family: familyId,
      });
    } catch (error) {
      logger.warning(req, 'mktg_family_export_release', 'The family export marker could not be released — its deadline frees the family', {
        family: familyId,
        err: error,
      });
    }
  }

  /** The export in flight for the family, or null: no marker, a released or expired one, or one that cannot be read. */
  private async readFamilyRunning(req: Request, project: string, familyId: string): Promise<MktgFamilyExportRunning | null> {
    const saved = await this.objectStore.getPrivateObject(req, 'marketing-os-artifacts', buildMktgFamilyExportActiveKey(project, familyId));
    const marker = saved ? readMktgFamilyExportMarker(saved.body, project, familyId) : null;
    return marker && marker.expiresAt > Date.now() ? this.familyRunning(req, marker) : null;
  }

  /**
   * Who holds the family and since when, for a response only: the name is resolved here, never stored and never
   * logged, and an email or the stored subject is never returned in its place.
   */
  private async familyRunning(req: Request, marker: MktgFamilyExportMarker): Promise<MktgFamilyExportRunning> {
    const startedByViewer = marker.creatorSubject === getEffectiveSub(req);
    const author = startedByViewer
      ? null
      : await this.authors.resolveAuthor(req, marker.creatorSubject, 'mktg_family_export_starter', 'Export starter lookup unavailable');
    const name = author?.name?.trim();
    return { startedBy: isMktgDisplayName(name) && name !== marker.creatorSubject ? name : null, startedByViewer, startedAt: marker.startedAt };
  }

  private async familyActiveConflict(req: Request, holder: MktgFamilyExportMarker | null): Promise<ConflictError> {
    const running = holder ? await this.familyRunning(req, holder) : null;
    return new ConflictError('An export of this family is already running.', MKTG_FAMILY_EXPORT_ACTIVE, {
      operation: 'mktg_family_export_start',
      service: 'mktg_slides_export_service',
      path: req.path,
      clientMessage: MKTG_SLIDES_EXPORT_START_MESSAGES[MKTG_FAMILY_EXPORT_ACTIVE],
      ...(running && { details: { ...running } }),
    });
  }

  private markerInput(marker: MktgFamilyExportMarker): ObjectStorePutInput {
    return { body: Buffer.from(JSON.stringify(marker), 'utf8'), contentType: MKTG_REVISION_CONTENT_TYPE, cacheControl: 'private, no-store' };
  }

  /** Common envelope verification/failure handling for every export scope. */
  private async readResult(req: Request, sessionId: string, agent?: MktgSlidesExportAgentKey): Promise<MktgSlidesExportPollOutcome> {
    const payloads = await this.guildService.getRawEventPayloads(req, sessionId);
    const { envelope, otherOutput } = this.readOutputs(req, payloads);
    if (envelope) return { status: 'ready', envelope };
    const failureText = otherOutput ?? this.readErrorText(payloads);
    if (failureText === null) return { status: 'pending' };
    const { failure, deckLink } = classifyMktgSlidesExportFailure(failureText);
    logger.warning(req, 'mktg_slides_export_result', 'Slides export failed', {
      ...(agent && { agent }),
      failure,
      has_deck: !!deckLink,
      detail: failureText.slice(0, 500),
    });
    return mktgSlidesExportFailed(failure, deckLink);
  }

  /**
   * Poll a started export to its end on the server, on the browser's
   * interval and within its deadline. The injected `read` callback
   * (`getResult`, or `familyResult` with the start's claim, so this
   * server's own poll can release a marker that could not be bound to
   * its session) keeps the ready deck's record,
   * so the deck is never left without one when the page that started
   * it goes before the end (the next visit would offer Create again and make
   * a second deck). A failed poll is logged and the next one tries again.
   * The timers never hold the process open; an export still running when the
   * server stops is kept by the browser's own polls, as before. `onGiveUp`
   * runs once when the deadline passes with the export still pending (a
   * family export releases its marker there, so nothing waits on an export
   * nobody is reading any more).
   */
  private finishInBackground(
    req: Request,
    sessionId: string,
    read: () => Promise<{ status: string }>,
    logContext?: MktgSlidesExportLogContext,
    onGiveUp?: () => Promise<void>
  ): void {
    const deadline = Date.now() + MKTG_SLIDES_EXPORT_POLL.timeoutMs;
    const schedule = (): void => {
      if (Date.now() + MKTG_SLIDES_EXPORT_POLL.intervalMs > deadline) {
        logger.warning(req, 'mktg_slides_export_finish', 'Slides export still pending at its deadline — no record kept by the server', {
          session_id: sessionId,
          ...logContext,
        });
        void onGiveUp?.();
        return;
      }
      setTimeout(() => void poll(), MKTG_SLIDES_EXPORT_POLL.intervalMs).unref();
    };
    const poll = async (): Promise<void> => {
      try {
        const result = await read();
        if (result.status !== 'pending') {
          return;
        }
      } catch (error) {
        logger.warning(req, 'mktg_slides_export_finish', 'Server-side export poll failed — trying again', { session_id: sessionId, ...logContext, err: error });
      }
      schedule();
    };
    schedule();
  }

  /**
   * The assets object as the exporter reads it, and the kit whose logo the
   * deck carries: a framework revision's content with the project's stored
   * kit tokens only when there is a kit (they brand the deck without adding
   * the kit's pages), or a kit revision's whole stored kit with its chapters,
   * project name, version, date and website (the full book deck, which needs
   * slides-export 1.1.0 or later).
   */
  private async exportAssets(
    req: Request,
    input: MktgSlidesExportStartInput,
    revision: MktgStoredRevision,
    revisionNumber: number
  ): Promise<{ assets: MktgSlidesExportForm['assets']; kit: BrandKitRevision | null }> {
    const nothing = (what: string): ConflictError =>
      new ConflictError(`This revision holds no ${what} to export.`, 'NOTHING_TO_EXPORT', {
        operation: 'mktg_slides_export_start',
        service: 'mktg_slides_export_service',
        path: req.path,
      });

    if (input.agentKey === 'brand-kit') {
      const kit = readBrandKitRevision(revision.record.bundle.sidecar);
      if (!kit) {
        throw nothing('brand kit');
      }
      // The kit's own export sends the stored kit with its chapters, so the deck
      // lays out the whole book (slides-export >= 1.1.0); its tokens alone only
      // make the short deck. A framework export below sends the tokens: they
      // brand that deck without adding the kit's pages to it.
      return { assets: { kit: this.kitExportContent(kit, revisionNumber) }, kit };
    }

    const framework = revision.record.bundle.format === 'json' ? readFoundationMessageContent(revision.record.bundle.markdown) : null;
    if (!framework) {
      throw nothing('messaging framework');
    }
    // The kit only brands a framework deck: when it cannot be read, the export
    // goes ahead in the LF look, as the print does, instead of failing.
    let kit: BrandKitRevision | null = null;
    try {
      const stored = await this.documentStore.readLatest(req, MKTG_ARTIFACT_SPECS['brand-kit'], input.project, { withSidecar: true });
      kit = readBrandKitRevision(stored?.sidecar ?? null);
    } catch (error) {
      logger.warning(req, 'mktg_slides_export_start', 'Brand Kit could not be read — exporting the framework in the LF look', {
        project: input.project,
        err: error,
      });
    }
    return { assets: kit ? { framework, kit: kit.kit } : { framework }, kit };
  }

  /**
   * The full book and branding payload, identical for document and family
   * exports. Its `version` is the approved revision's number, the one the
   * page and the PDF print put on the cover (`buildBrandKitBookView`), not
   * the envelope's own `kit.version`: a kit re-run as a fresh draft carries
   * version 1 again, and a deck printing "V1.0" beside a page that says
   * "V2.0" is wrong. The envelope's version is the fallback only when no
   * revision number is given, as the book view falls back.
   */
  private kitExportContent(
    kit: BrandKitRevision,
    revisionNumber?: number | null
  ): Pick<BrandKitRevision, 'kit' | 'chapters' | 'projectName' | 'version' | 'generatedAt' | 'websiteUrl'> {
    const { projectName, generatedAt, websiteUrl, chapters } = kit;
    return { kit: kit.kit, chapters, projectName, version: revisionNumber ?? kit.version, generatedAt, websiteUrl };
  }

  /**
   * Draw the stored kit's primary SVG logo as a PNG and publish it where
   * Google can fetch it, or say why not. The URL is the public image
   * bucket's, which exists only where a CDN prefix is configured, so the
   * drawing is skipped where there is none. A kit whose logo is still a
   * placeholder has no logo to send, as in the print (`mktgPrintBrand`): a
   * placeholder mark never reaches a deck.
   *
   * Beside a published primary go the variants the deck's layouts place
   * (`logoVariantSources`): an uploaded SVG or the shared crop drawn as it
   * is, or the drawn primary or symbol PNG recoloured, each under the same
   * size rules and published under the same key scheme. A variant that
   * cannot be drawn or published is left out, with one log line: the note is
   * the primary's alone, and the deck drops that slot (slides-export 1.1.2).
   */
  private async publishLogo(req: Request, project: string, kit: BrandKitRevision | null): Promise<MktgSlidesExportPublishedLogo> {
    const logo = kit?.chapters.logo;
    const svg = logo?.placeholder ? null : logo?.files.primary?.svg;
    if (!logo || !svg) {
      return { url: null, note: 'no-logo', variants: {} };
    }

    const prefix = this.publicImagePrefix(req, 'mktg_slides_export_logo', 'the logo');
    if (prefix !== 'public') {
      return { url: null, note: prefix, variants: {} };
    }

    const drawn = await rasterizeLogoSvg(svg);
    if (drawn.png === null) {
      logger.warning(req, 'mktg_slides_export_logo', 'The kit logo could not be drawn as a PNG — exporting without it', {
        reason: drawn.reason,
        detail: drawn.detail,
        svg_chars: svg.length,
      });
      return { url: null, note: drawn.reason === 'live-text' ? 'live-text' : 'not-drawn', variants: {} };
    }
    const primary = await this.publishLogoPng(req, project, drawn.png, 'primary');
    if (!primary.url) {
      return { ...primary, variants: {} };
    }

    // The symbol is drawn first, on its own: the reversed symbol is recoloured
    // from its PNG, as the reversed and one-colour lockups are from the
    // primary's. Then the other three variants are drawn, and all four
    // uploaded, at once, each settling alone, and the URLs are assembled in
    // the intake's order. Each draw is a child process of its own (at most
    // four renders per export after the primary, five in all, at most three
    // children alive at once, the rasterizer's bound); only the request's
    // JSON and the PNG's base64 decode stay on the event loop. A variant that
    // fails, or throws, drops out alone.
    const sources = logoVariantSources(logo.files, logo.symbol_viewbox);
    const pngs: MktgLogoDrawnPngs = { primary: drawn.png };
    if (sources.symbol) {
      pngs.symbol = await this.drawLogoVariant(req, 'symbol', sources.symbol, pngs);
    }
    const published = await Promise.allSettled(
      MKTG_SLIDES_EXPORT_LOGO_VARIANTS.map((variant) => this.publishLogoVariant(req, project, variant, sources[variant], pngs))
    );
    const variants: MktgSlidesExportLogoVariantUrls = {};
    MKTG_SLIDES_EXPORT_LOGO_VARIANTS.forEach((variant, index) => {
      const outcome = published[index];
      if (outcome.status === 'rejected') {
        logger.warning(req, 'mktg_slides_export_logo', 'A logo variant failed unexpectedly — the deck drops that slot', {
          variant,
          err: outcome.reason,
        });
      } else if (outcome.value) {
        variants[variant] = outcome.value;
      }
    });
    return { url: primary.url, note: null, variants };
  }

  /**
   * Draw one logo variant as a PNG: an SVG source as it is, or a recolour of
   * the drawn PNG of the image it names (null when that image was not drawn,
   * which was logged when it failed). Every variant is drawn with
   * `requireInk`, so one that paints nothing (a crop of empty space, a logo
   * whose content lies off its canvas) is dropped, not published. A failure
   * of the server's own making (a crop, a recolour) is logged as a warning:
   * the primary drew, and someone should look at why its variant did not. An
   * upload that will not draw is the kit's own artwork, input the user
   * controls, so it is traced at debug, as logging-patterns.md asks.
   */
  private async drawLogoVariant(
    req: Request,
    variant: MktgSlidesExportLogoVariant,
    source: MktgLogoVariantSource,
    pngs: MktgLogoDrawnPngs
  ): Promise<Uint8Array | null> {
    let svg: string | null;
    let derived: boolean;
    if (source.kind === 'svg') {
      svg = source.svg;
      derived = source.derived;
    } else {
      const base = pngs[source.of];
      if (!base) {
        return null;
      }
      svg = recolourLogoPngSvg(base, source.ink);
      derived = true;
    }
    const message = 'A logo variant could not be drawn as a PNG — the deck drops that slot';
    const drawn = svg === null ? null : await rasterizeLogoSvg(svg, { requireInk: true });
    if (drawn?.png) {
      return drawn.png;
    }
    const detail = { variant, derived, reason: drawn?.reason ?? 'unreadable', detail: drawn?.detail ?? 'the drawn image is not a PNG' };
    if (derived) {
      logger.warning(req, 'mktg_slides_export_logo', message, detail);
    } else {
      logger.debug(req, 'mktg_slides_export_logo', message, detail);
    }
    return null;
  }

  /**
   * Publish one logo variant: its public URL, or null when it has no source,
   * could not be drawn (now, or earlier for one drawn ahead of the others) or
   * could not be published.
   */
  private async publishLogoVariant(
    req: Request,
    project: string,
    variant: MktgSlidesExportLogoVariant,
    source: MktgLogoVariantSource | undefined,
    pngs: MktgLogoDrawnPngs
  ): Promise<string | null> {
    if (!source) {
      return null;
    }
    const png = variant in pngs ? pngs[variant] : await this.drawLogoVariant(req, variant, source, pngs);
    return png ? (await this.publishLogoPng(req, project, png, variant)).url : null;
  }

  /**
   * Whether this environment publishes images where Google can fetch them:
   * `public` when a CDN prefix is configured, else why not, logged under
   * the operation for what was being published (a warning for a prefix
   * that is misconfigured, a debug line for one that is simply absent, as
   * in local development).
   */
  private publicImagePrefix(req: Request, operation: string, what: string): 'public' | 'not-public' | 'not-published' {
    let cdnPrefix: string | null;
    try {
      cdnPrefix = getAvatarCdnPrefix();
    } catch (error) {
      logger.warning(req, operation, `The public image prefix is misconfigured — exporting without ${what}`, { err: error });
      return 'not-published';
    }
    if (!cdnPrefix) {
      logger.debug(req, operation, `No public image URL in this environment — exporting without ${what}`, {});
      return 'not-public';
    }
    return 'public';
  }

  /**
   * Draw the kit's iconography samples as PNGs and publish them for a deck:
   * the eight shared line icons (`BRAND_KIT_ICON_SAMPLES`) in the tiles'
   * ink (the kit's dark), the eight in white for the strip's dark ground,
   * and the one highlighted icon in the kit's highlight colour
   * (`brandKitIconColours`, the colours the web card and the print draw
   * with) — seventeen images, each written by `brandKitIconSvg` from the
   * server's own constant, never from an upload, drawn with `requireInk` in
   * a bounded child like every logo image, and published under the same
   * content-addressed prefix. The labels are never drawn: the deck sets
   * them as text. All or nothing: when any of the seventeen cannot be drawn
   * or published, or its URL is over the cap, none of the three fields is
   * sent, with one warning, and the export goes on (the deck treats them as
   * optional). A framework export without a kit, or an environment with no
   * public image URL, sends none either (`publishLogo` logs the latter).
   */
  private async publishIcons(req: Request, project: string, kit: BrandKitRevision | null): Promise<MktgSlidesExportIconFields> {
    if (!kit) {
      return {};
    }
    if (this.publicImagePrefix(req, 'mktg_slides_export_icons', 'the icons') !== 'public') {
      return {};
    }
    const colours = brandKitIconColours(kit);
    const highlighted = BRAND_KIT_ICON_SAMPLES[BRAND_KIT_ICON_HIGHLIGHT_INDEX];
    const images: { image: MktgSlidesExportIconImage; shapes: readonly BrandKitIconShape[]; stroke: string }[] = [
      ...BRAND_KIT_ICON_SAMPLES.map((icon) => ({ image: { set: 'dark' as const, icon: icon.id }, shapes: icon.shapes, stroke: colours.tileInk })),
      ...BRAND_KIT_ICON_SAMPLES.map((icon) => ({ image: { set: 'light' as const, icon: icon.id }, shapes: icon.shapes, stroke: BRAND_KIT_ICON_STRIP_INK })),
      { image: { set: 'highlight' as const, icon: highlighted.id }, shapes: highlighted.shapes, stroke: colours.highlight },
    ];
    // Every image settles alone (the rasterizer never rejects; the upload is caught by `publishLogoPng`), so one outcome
    // per image is read back in order; a rejection could only be unexpected, and counts as a failure too.
    const settled = await Promise.allSettled(images.map(({ image, shapes, stroke }) => this.publishIcon(req, project, image, shapes, stroke)));
    const outcomes: MktgSlidesExportIconOutcome[] = settled.map((outcome, index) =>
      outcome.status === 'fulfilled' ? outcome.value : { image: images[index].image, reason: 'unexpected', detail: String(outcome.reason), err: outcome.reason }
    );
    const failed = outcomes.filter((outcome): outcome is MktgSlidesExportIconFailure => !('url' in outcome));
    if (failed.length > 0) {
      logger.warning(req, 'mktg_slides_export_icons', 'An iconography sample could not be published — exporting without the icons', {
        image: failed[0].image,
        reason: failed[0].reason,
        detail: failed[0].detail,
        err: failed[0].err,
        failed: failed.length,
      });
      return {};
    }
    const urls = outcomes.map((outcome) => ('url' in outcome ? outcome.url : ''));
    const count = BRAND_KIT_ICON_SAMPLES.length;
    return {
      [MKTG_SLIDES_EXPORT_ICON_FIELDS.dark]: urls.slice(0, count),
      [MKTG_SLIDES_EXPORT_ICON_FIELDS.light]: urls.slice(count, count * 2),
      [MKTG_SLIDES_EXPORT_ICON_FIELDS.highlight]: urls[count * 2],
    };
  }

  /**
   * Draw and publish one iconography sample: its public URL, or why not
   * (a stroke that is not a colour, a drawing the rasterizer refused, a PNG
   * that could not be published or whose URL is over the cap).
   */
  private async publishIcon(
    req: Request,
    project: string,
    image: MktgSlidesExportIconImage,
    shapes: readonly BrandKitIconShape[],
    stroke: string
  ): Promise<MktgSlidesExportIconOutcome> {
    const svg = brandKitIconSvg(shapes, stroke);
    if (svg === null) {
      return { image, reason: 'stroke-not-a-colour', detail: `the ${image.set} stroke is not a #RRGGBB colour` };
    }
    const drawn = await rasterizeLogoSvg(svg, { requireInk: true, sidePx: MKTG_SLIDES_EXPORT_ICON_SIDE_PX });
    if (drawn.png === null) {
      return { image, reason: drawn.reason, detail: drawn.detail };
    }
    const { url, note } = await this.publishLogoPng(req, project, drawn.png, image);
    if (!url) {
      return { image, reason: note ?? 'not-published', detail: 'the icon PNG has no public URL under the cap' };
    }
    return { url };
  }

  /**
   * Publish one drawn PNG (a logo image, or an iconography sample) to the
   * public image bucket under its content-addressed key, or say why not: a
   * URL Google cannot take (`not-public`), or a failed upload
   * (`not-published`, logged with the image it was).
   */
  private async publishLogoPng(req: Request, project: string, bytes: Uint8Array, image: MktgSlidesExportPublishedImage): Promise<MktgSlidesExportPublishedPng> {
    const png = Buffer.from(bytes);
    const key = `${MKTG_SLIDES_EXPORT_LOGO_KEY_PREFIX}/${project}/${createHash('sha256').update(png).digest('hex')}.png`;
    try {
      const { url } = await this.objectStore.putPublicImage(req, key, png, MKTG_SLIDES_EXPORT_LOGO_CONTENT_TYPE);
      if (!url || url.length > MKTG_SLIDES_EXPORT_MAX_LOGO_URL_CHARS) {
        return { url: null, note: 'not-public' };
      }
      return { url, note: null };
    } catch (error) {
      logger.warning(req, 'mktg_slides_export_logo', 'The image could not be published — exporting without it', { image, key, bytes: png.length, err: error });
      return { url: null, note: 'not-published' };
    }
  }

  /**
   * The logo URLs as the form carries them: the primary, then each variant
   * that was published, under its own field. The one code path for the
   * document and the family export, so both decks get the same logos.
   */
  private logoFormFields(logo: MktgSlidesExportPublishedLogo): MktgSlidesExportLogoFields {
    const fields: MktgSlidesExportLogoFields = {};
    if (logo.url) {
      fields.logo_url = logo.url;
    }
    for (const variant of MKTG_SLIDES_EXPORT_LOGO_VARIANTS) {
      const url = logo.variants[variant];
      if (url) {
        fields[MKTG_SLIDES_EXPORT_LOGO_VARIANT_FIELDS[variant]] = url;
      }
    }
    return fields;
  }

  /**
   * The exporter's outputs in the session: the latest valid envelope, and the
   * last final output that is not one (an exporter that answered with
   * something else has failed). Only the runtime's final outputs are read —
   * the `content.data` of `agent_notification_message` events — never a
   * plain notice or a progress event, and never a tool's result, where a
   * deck's own text comes back from Slides. The exporter has no model and no
   * finalize tool: its final output is the one place its envelope is
   * delivered, so an envelope anywhere else is not its result.
   *
   * A valid envelope wins over any other output, wherever it falls: the
   * exporter returns it only once the deck is filled, and its hash is checked
   * here, so the deck it names is finished. Reporting a later output as a
   * failure would drop that deck's record, and the next visit would offer
   * Create and make a second deck.
   */
  private readOutputs(req: Request, payloads: string[]): { envelope: MktgSlidesExportEnvelope | null; otherOutput: string | null } {
    let envelope: MktgSlidesExportEnvelope | null = null;
    let otherOutput: string | null = null;
    for (const payload of payloads) {
      const output = this.finalOutputText(payload);
      if (output === null) {
        continue;
      }
      const valid = extractMktgEnvelopeCandidates(output, MKTG_SLIDES_EXPORT_CONTRACT_ID).filter((candidate) => this.isValidEnvelope(req, candidate));
      if (valid.length > 0) {
        // Safe: isValidEnvelope passed every schema gate and the sha recompute.
        envelope = valid[valid.length - 1] as MktgSlidesExportEnvelope;
      } else {
        otherOutput = output;
      }
    }
    return { envelope, otherOutput };
  }

  /** A final output's text (`content.data` of an agent_notification_message); a plain notice, whose content is a string, is not one. */
  private finalOutputText(payload: string): string | null {
    let event: unknown;
    try {
      event = JSON.parse(payload);
    } catch {
      return null;
    }
    if (!this.isRecord(event) || event['type'] !== 'agent_notification_message') {
      return null;
    }
    const content = event['content'];
    if (!this.isRecord(content) || content['data'] === undefined || content['data'] === null) {
      return null;
    }
    const data = content['data'];
    return typeof data === 'string' ? data : JSON.stringify(data);
  }

  private isValidEnvelope(req: Request, candidate: unknown): boolean {
    const result = validateMktgSlidesExportEnvelope(candidate);
    if (!result.valid) {
      logger.debug(req, 'mktg_slides_export_result', 'Rejected envelope candidate', { errors: result.errors });
      return false;
    }
    const envelope = candidate as MktgSlidesExportEnvelope;
    const recomputed = createHash('sha256')
      .update(Buffer.from(mktgSlidesExportContentJson(envelope.content), 'utf8'))
      .digest('hex');
    if (recomputed !== envelope.content_sha256) {
      logger.warning(req, 'mktg_slides_export_result', 'Envelope content_sha256 does not match the content JSON — discarding candidate', {
        expected: envelope.content_sha256,
        recomputed,
      });
      return false;
    }
    return true;
  }

  /**
   * The text of the session's last error event (a runtime or agent error,
   * never a tool's) once it has settled, or null. A session can recover from
   * an error (a dropped connection retried), so an error with later activity
   * beyond the run's teardown is not a failure, and a recent one is not yet:
   * the next poll looks again.
   */
  private readErrorText(payloads: string[], now: number = Date.now()): string | null {
    return settledMktgSessionError(payloads, now)?.text ?? null;
  }

  private buildRecord(context: MktgSlidesExportResultContext, summary: MktgRevisionSummary, envelope: MktgSlidesExportEnvelope): MktgSlidesExportRecord {
    return {
      ...this.deckRecord(context.project, envelope),
      agentKey: context.agentKey,
      documentId: context.documentId,
      revisionId: summary.id,
      revisionNumber: summary.number,
      contentSha256: summary.contentSha256,
    };
  }

  private deckRecord(project: string, envelope: MktgSlidesExportEnvelope): MktgSlidesExportDeckRecord {
    return {
      schema: MKTG_SLIDES_EXPORT_RECORD_SCHEMA,
      project,
      mode: envelope.mode,
      deckId: envelope.deck.id,
      link: envelope.deck.link,
      title: envelope.deck.title,
      slideCount: envelope.slide_count,
      assets: envelope.content.assets,
      branded: envelope.content.branded,
      exportedAt: envelope.generated_at,
      agentVersion: envelope.agent.agent_version,
    };
  }

  /**
   * Keep the record: content-addressed by its bytes, so every poll of the
   * same finished session writes nothing new. A failed write is logged and
   * answered `false`: a document's deck still reaches the user, a family's
   * is not answered until a poll keeps it (`recordFamilyResult`).
   */
  private async keepRecord(req: Request, record: MktgSlidesExportRecord | MktgFamilyExportRecord): Promise<boolean> {
    const body = JSON.stringify(record);
    const sha = createHash('sha256').update(Buffer.from(body, 'utf8')).digest('hex');
    const key =
      'familyId' in record
        ? buildMktgFamilyExportRecordKey(record.project, record.familyId, Date.parse(record.exportedAt), sha)
        : buildMktgSlidesExportRecordKey(record.project, record.agentKey, record.documentId, Date.parse(record.exportedAt), sha);
    try {
      await this.objectStore.putContentAddressedObject(req, 'marketing-os-artifacts', key, Buffer.from(body, 'utf8'), MKTG_REVISION_CONTENT_TYPE, 'private', {
        mode: record.mode,
      });
      return true;
    } catch (error) {
      logger.warning(req, 'mktg_slides_export_record', 'Export record write failed — the deck is not kept', { key, err: error });
      return false;
    }
  }

  /** The newest export record of a document that passes its integrity checks, or null. Throws on a storage failure. */
  private async readLastExport(req: Request, project: string, agentKey: MktgSlidesExportAgentKey, documentId: string): Promise<MktgSlidesExportRecord | null> {
    return this.readRecord(req, buildMktgSlidesExportPrefix(project, agentKey, documentId), (value) => {
      const record = readMktgSlidesExportRecord(value);
      return record && record.project === project && record.agentKey === agentKey && record.documentId === documentId ? record : null;
    });
  }

  /** Shared content-addressed store reader; scope readers check their own schema and key identity. */
  private async readRecord<T extends MktgSlidesExportDeckRecord>(req: Request, prefix: string, reader: (value: unknown) => T | null): Promise<T | null> {
    const listed = (await this.objectStore.listObjects(req, 'marketing-os-artifacts', prefix))
      .map((object) => ({ key: object.key, parsed: parseMktgSlidesExportRecordKey(object.key, prefix) }))
      .filter((entry): entry is { key: string; parsed: { time: string; sha: string } } => entry.parsed !== null)
      .sort((a, b) => b.key.localeCompare(a.key));

    for (const entry of listed) {
      const object = await this.objectStore.getObject(req, 'marketing-os-artifacts', entry.key);
      if (!object || createHash('sha256').update(Buffer.from(object.body, 'utf8')).digest('hex') !== entry.parsed.sha) {
        continue;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(object.body);
      } catch {
        continue;
      }
      const record = reader(parsed);
      if (record) {
        return record;
      }
      logger.warning(req, 'mktg_slides_export_record', 'Stored export record does not match its key or schema — skipping', { key: entry.key });
    }
    return null;
  }

  private async selectFamily(req: Request, project: string, familyId: string) {
    const keys = mktgFamilyExportAgentKeys(familyId);
    const selections: MktgFamilyExportSelection[] = [];
    const skippedMembers: typeof keys = [];
    for (const agentKey of keys) {
      const type = findMktgDocumentType(agentKey);
      if (!type) continue;
      try {
        const found = await this.documentStore.readExportRevision(req, project, type, MKTG_LIVING_DOCUMENT_ID, {});
        if (!found) {
          skippedMembers.push(agentKey);
          continue;
        }
        selections.push({
          type,
          revision: found.revision,
          member: this.familyMember(agentKey, found.summary),
        });
      } catch (error) {
        if (!(error instanceof ConflictError) || error.code !== 'MKTG_ASSET_NOT_APPROVED') throw error;
        skippedMembers.push(agentKey);
      }
    }
    return { selections, skippedMembers };
  }

  /** A member's date for the deck: the stored envelope's `generated_at`, else the revision's write time. */
  private generatedAt(sidecar: Record<string, unknown> | null, createdAt: string): string {
    const generatedAt = sidecar?.['generated_at'];
    return typeof generatedAt === 'string' && generatedAt.trim() ? generatedAt : createdAt;
  }

  private familyMember(agentKey: MktgFamilyExportAgentKey, summary: MktgRevisionSummary): MktgFamilyExportMember {
    return { agentKey, documentId: MKTG_LIVING_DOCUMENT_ID, revisionId: summary.id, revisionNumber: summary.number, contentSha256: summary.contentSha256 };
  }

  private readFamilyRecord(req: Request, project: string, familyId: string): Promise<MktgFamilyExportRecord | null> {
    return this.readRecord(req, buildMktgFamilyExportPrefix(project, familyId), (value) => {
      const record = readMktgFamilyExportRecord(value);
      return record && record.project === project && record.familyId === familyId ? record : null;
    });
  }

  /** The Drive folder new decks go to: the environment's, else the Marketing OS folder. */
  private folderId(): string {
    return process.env[MKTG_SLIDES_EXPORT_FOLDER_ID_ENV]?.trim() || MKTG_SLIDES_EXPORT_DEFAULT_FOLDER_ID;
  }

  private revisionRef(summary: MktgRevisionSummary): MktgSlidesExportRevisionRef {
    return { id: summary.id, number: summary.number, contentSha256: summary.contentSha256 };
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
