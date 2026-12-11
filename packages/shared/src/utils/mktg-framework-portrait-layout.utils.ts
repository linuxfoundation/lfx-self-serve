// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The Messaging Framework's portrait book: the lists its pages cut and the
// key numbers' pages, pure over the print view and the portrait fit model,
// so the plan (`frameworkPortraitPlan`) can count the pages the data needs
// and the component can print the same rows. The rules are the design
// reader's (7 Nov 2026): a list that will not fit its room is tightened
// first (its tight type and padding), then cut to whole rows, and a muted
// line under it says how many more there are, never a silent cut; the key
// numbers print as tiles up to FRAMEWORK_PORTRAIT_MAX_TILES by the count's
// layout, and as a table of every figure past that, continued on another
// page when a page is full, never cut.

import {
  FOUNDATION_MESSAGE_PRINT_ICPS_PER_PAGE,
  FRAMEWORK_PORTRAIT_FACT_COLUMNS,
  FRAMEWORK_PORTRAIT_MATRIX_BAND_NOTES,
  FRAMEWORK_PORTRAIT_MATRIX_FACE_WIDTH,
  FRAMEWORK_PORTRAIT_MATRIX_LABELS,
  FRAMEWORK_PORTRAIT_MAX_TILES,
  FRAMEWORK_PORTRAIT_NUMBER_COLUMNS,
  FRAMEWORK_PORTRAIT_NUMBER_TILE,
  FRAMEWORK_PORTRAIT_PAGE_IDS,
  FRAMEWORK_PORTRAIT_ROOM,
  FRAMEWORK_PORTRAIT_SEP,
  FRAMEWORK_PORTRAIT_STATEMENT_SHARES,
  FRAMEWORK_PORTRAIT_TILE_SHARES,
  FRAMEWORK_PORTRAIT_TOPS,
  FRAMEWORK_PORTRAIT_TYPE,
  MKTG_PRINT_CUT_NOTE,
  MKTG_PRINT_OBJECTION_DASH,
} from '../constants/mktg-print.constants';
import { MKTG_PORTRAIT_FAMILY_WIDTH, MKTG_PORTRAIT_FAMILY_WIDTH_DEFAULT, MKTG_PORTRAIT_PAGE } from '../constants/mktg-portrait-print.constants';
import type { FoundationMessageNumberRow } from '../interfaces/foundation-message.interface';
import type {
  FoundationMessageAudienceRow,
  FoundationMessageAvoidRow,
  FoundationMessagePillarView,
  FoundationMessageProofView,
} from '../interfaces/foundation-message.interface';
import type {
  FoundationMessagePrintAnchorRow,
  FoundationMessagePrintCutList,
  FoundationMessagePrintFittedText,
  FoundationMessagePrintFittedTitle,
  FoundationMessagePrintGoal,
  FoundationMessagePrintGoalProof,
  FoundationMessagePrintHousePage,
  FoundationMessagePrintIcp,
  FoundationMessagePrintIcpPageRows,
  FoundationMessagePrintContents,
  FoundationMessagePrintContentsEntry,
  FoundationMessagePrintMatrix,
  FoundationMessagePrintMatrixBand,
  FoundationMessagePrintMatrixCell,
  FoundationMessagePrintMatrixRows,
  FoundationMessagePrintNumber,
  FoundationMessagePrintFactRow,
  FoundationMessagePrintNumbersPage,
  FoundationMessagePrintNumberTile,
  FoundationMessagePrintServedCard,
  FoundationMessagePrintType,
  FoundationMessagePrintView,
} from '../interfaces/mktg-print.interface';
import type { MktgPortraitFitBlock, MktgPortraitPlanPage } from '../interfaces/mktg-portrait-print.interface';
import { MKTG_PORTRAIT_FIT } from '../constants/mktg-portrait-print.constants';
import {
  mktgPortraitCharEm,
  mktgPortraitCharsPerLine,
  mktgPortraitCutText,
  mktgPortraitFirstFamily,
  mktgPortraitFitBlock,
  mktgPortraitPageNumber,
  mktgPortraitParaHeight,
  mktgPortraitTextWidth,
  mktgPortraitScaleBlock,
  mktgPortraitTrimStopWords,
  mktgPortraitTrimTail,
  mktgPortraitWrapLines,
} from './mktg-portrait-print.utils';
import { mktgPrintJoin } from './mktg-print-text.utils';

const ROOM = FRAMEWORK_PORTRAIT_ROOM;
const TYPE = FRAMEWORK_PORTRAIT_TYPE;
const TOPS = FRAMEWORK_PORTRAIT_TOPS;
const PAGE = MKTG_PORTRAIT_PAGE;
const FIT = MKTG_PORTRAIT_FIT;
const LABELS = FRAMEWORK_PORTRAIT_MATRIX_LABELS;

/**
 * The one line under a cut list, wherever the framework cuts one (the matrix's proofs, a goal's proofs, the house's
 * audiences, the sources, the family chapter): `+3 more in LFX One` (the editor's form, 7 Nov 2026, `MKTG_PRINT_CUT_NOTE`),
 * at the caption size (`TYPE.cutNote`); the grammar's `mktgPortraitMoreLine` names a noun this line does not.
 */
export function foundationMessagePrintCutNote(cut: number): string {
  return `${MKTG_PRINT_CUT_NOTE.prefix}${cut}${MKTG_PRINT_CUT_NOTE.suffix}`;
}

/** The height a wrapping source chip takes (`.pp-chip.fwp-chip-wrap`): its capitals at the chip's size on the lines its box holds, with its padding and border above and below. */
export function frameworkPortraitChipHeight(text: string, width: number): number {
  return mktgPortraitParaHeight({ text, size: ROOM.chipSize, line: 1, caps: true }, Math.min(width, ROOM.chip) - ROOM.chipPadding) + ROOM.chipVertical;
}

/** The height a text takes at a type in a column, px. */
export function frameworkPortraitTextHeight(text: string, type: FoundationMessagePrintType, width: number): number {
  return mktgPortraitParaHeight({ text, size: type.size, line: type.line, weight: type.weight }, width);
}

/**
 * The height a text takes at a type in a NARROW column, px, wrapped word by word on the grammar's glyph measure
 * (`mktgPortraitTextWidth`, the weight widening it) rather than the fit model's flat character average: in a goal
 * matrix band's 130 px columns the average counts about one line too many per cell, and the editor read the band's
 * proof row dropped over a page two-fifths empty (7 Nov 2026). A word wider than the column breaks inside it, as the
 * cells' `overflow-wrap` lets it. The measure for the bands only; a strip and every other block keep the flat model.
 */
export function frameworkPortraitGlyphTextHeight(text: string, type: FoundationMessagePrintType, width: number, family?: string): number {
  return glyphLines(text, type, width, family).lines * type.size * type.line;
}

/**
 * The height a proof cell's row takes in a band, px: its fact wrapped on the glyph measure, then its source tag, which the
 * sheet sets small, semibold, in tracked capitals and unbreakable (`.fwp-matrix-source`, `TYPE.matrixSource`), on the fact's
 * last line when the tag and a space fit beside it, else on a line of its own at the row's leading. Read from the served
 * framework book (7d16a677e, the overfull record's page 2): the model that measured the tag as one more word of the fact
 * counted a line short in three cells of eight.
 */
export function frameworkPortraitGlyphProofHeight(fact: string, source: string, type: FoundationMessagePrintType, width: number, family?: string): number {
  const { lines, last } = glyphLines(fact, type, width, family);
  const scale = matrixFaceScale(family);
  const tag =
    mktgPortraitTextWidth(source, TYPE.matrixSource.size, {
      weight: TYPE.matrixSource.weight,
      caps: true,
      tracking: ROOM.matrixSourceTracking,
      family,
    }) * scale;
  const beside = last === '' ? tag : mktgPortraitTextWidth(`${last} `, type.size, { weight: type.weight, family }) * scale + tag;
  return (beside <= width ? lines : lines + 1) * type.size * type.line;
}

/**
 * The height a goal matrix row's label takes in the label column, px (`.pp-lab`, `TYPE.matrixLabel`): its tracked capitals wrapped
 * word by word on the glyph measure, a word wider than the column on a line of its own (the label sets no `overflow-wrap`, so a
 * word overflows rather than breaks). A row is as tall as its label or its tallest cell: "Value proposition" takes two lines,
 * taller than a one-line value.
 */
export function frameworkPortraitMatrixLabelHeight(label: string, family?: string): number {
  const type = TYPE.matrixLabel;
  const scale = matrixFaceScale(family);
  const widthOf = (text: string): number => mktgPortraitTextWidth(text, type.size, { weight: type.weight, caps: true, family }) * scale;
  let lines = 1;
  let line = '';
  for (const word of label.split(/\s+/).filter((part) => part !== '')) {
    const next = line === '' ? word : `${line} ${word}`;
    if (line === '' || widthOf(next) <= ROOM.matrixLabelColumn) {
      line = next;
    } else {
      lines += 1;
      line = word;
    }
  }
  return lines * type.size * type.line;
}

/** The matrix's width scale over the glyph table's for a face: its own factor over the family table's, 1 where it has none. */
function matrixFaceScale(family?: string): number {
  const first = mktgPortraitFirstFamily(family);
  const own = FRAMEWORK_PORTRAIT_MATRIX_FACE_WIDTH[first];
  return own === undefined ? 1 : own / (MKTG_PORTRAIT_FAMILY_WIDTH[first] ?? MKTG_PORTRAIT_FAMILY_WIDTH_DEFAULT);
}

/** A text wrapped word by word on the glyph measure (the matrix's face factor): its line count and its last line (empty after a word wider than the column). */
function glyphLines(text: string, type: FoundationMessagePrintType, width: number, family?: string): { lines: number; last: string } {
  const para = { weight: type.weight, family };
  const scale = matrixFaceScale(family);
  const widthOf = (line: string): number => mktgPortraitTextWidth(line, type.size, para) * scale;
  let lines = 0;
  let line = '';
  for (const hard of text.split('\n')) {
    const words = hard.split(/\s+/).filter((word) => word !== '');
    line = '';
    if (words.length === 0) {
      lines += 1;
      continue;
    }
    lines += 1;
    for (const word of words) {
      if (widthOf(word) > width) {
        // The word fills whole lines and ends part way along the last; what follows may share that last line.
        if (line !== '') lines += 1;
        lines += Math.ceil(widthOf(word) / width) - 1;
        line = '';
        continue;
      }
      const next = line === '' ? word : `${line} ${word}`;
      if (widthOf(next) <= width) {
        line = next;
      } else {
        lines += 1;
        line = word;
      }
    }
  }
  return { lines, last: line };
}

/** The room the muted line under a cut list takes: its gap above and one line. */
export function frameworkPortraitCutNoteHeight(): number {
  return ROOM.cutNoteGap + TYPE.cutNote.size * TYPE.cutNote.line;
}

/**
 * A list fitted to its room by the design reader's rule: every row at the normal measure when they all fit; else every
 * row at the tight measure when they all fit; else the leading whole rows that fit at the tight measure with the cut
 * note under them. Nothing is added in a cut row's place; the note's count is the rows left off.
 */
export function frameworkPortraitCutList<T>(
  rows: readonly T[],
  room: number,
  normal: (row: T) => number,
  tight: (row: T) => number,
  noteHeight = frameworkPortraitCutNoteHeight()
): FoundationMessagePrintCutList<T> {
  const total = (measure: (row: T) => number): number => rows.reduce((sum, row) => sum + measure(row), 0);
  if (total(normal) <= room) return { rows: [...rows], cut: 0, tight: false, note: '' };
  if (total(tight) <= room) return { rows: [...rows], cut: 0, tight: true, note: '' };
  const kept: T[] = [];
  let used = noteHeight;
  for (const row of rows) {
    used += tight(row);
    if (used > room) break;
    kept.push(row);
  }
  const cut = rows.length - kept.length;
  return { rows: kept, cut, tight: true, note: foundationMessagePrintCutNote(cut) };
}

/** The size at which a figure sits on one line of `width` px, stepped down from the tile figure's size in whole px, never under half of it; null when the floor does not hold it (the numbers then print as the table). */
export function frameworkPortraitFigureSize(figure: string, width: number): number | null {
  const type = TYPE.tileFigure;
  const fits = (size: number): boolean => mktgPortraitCharsPerLine(width, size, { weight: type.weight }) >= figure.length;
  let size = type.size;
  while (size > type.size / 2 && !fits(size)) size -= 1;
  return fits(size) ? size : null;
}

/**
 * The tiles for a count the tiles hold (1 to FRAMEWORK_PORTRAIT_MAX_TILES), each with its share of a row and its text fitted to the
 * tile: the figure on one line, the label in the room under it less the source pill's when the figure has a source; none past that
 * count, and none when a figure does not sit on one line at the figure's floor (the numbers then print as the table, whole).
 */
export function frameworkPortraitNumberTiles(numbers: readonly FoundationMessagePrintNumber[]): FoundationMessagePrintNumberTile[] {
  const shares: readonly number[] | undefined = FRAMEWORK_PORTRAIT_TILE_SHARES[numbers.length as keyof typeof FRAMEWORK_PORTRAIT_TILE_SHARES];
  if (!shares || numbers.length > FRAMEWORK_PORTRAIT_MAX_TILES) return [];
  const tile = FRAMEWORK_PORTRAIT_NUMBER_TILE;
  // A tile's content width: its share of the row less the gaps between tiles, less the side padding.
  const widthOf = (share: number): number => (PAGE.contentWidth - (share - 1) * tile.gap) / share - 2 * tile.paddingSide;
  const sizes = numbers.map((row, index) => frameworkPortraitFigureSize(row.number, widthOf(shares[index])));
  if (sizes.some((size) => size === null)) return [];
  return numbers.map((row, index) => {
    const share = shares[index];
    const width = widthOf(share);
    const figureSize = sizes[index] ?? TYPE.tileFigure.size;
    const pillRoom = row.source ? tile.labelGap + tile.sourceHeight : 0;
    const labelRoom = tile.height - 2 * tile.paddingTop - figureSize * TYPE.tileFigure.line - tile.labelGap - pillRoom;
    const label = mktgPortraitFitBlock({ paras: [{ text: row.label, ...TYPE.tileLabel }] }, width, labelRoom).block.paras[0];
    return { ...row, share, wide: share === 1, figureSize, labelText: label?.text ?? row.label, labelSize: label?.size ?? TYPE.tileLabel.size };
  });
}

/** The key numbers table's two cell widths at the `<colgroup>` shares, less the cells' padding. */
function numbersCellWidths(): [number, number] {
  const [figure, label] = FRAMEWORK_PORTRAIT_NUMBER_COLUMNS.map((share) => (PAGE.contentWidth * share) / 100 - ROOM.factCellPadding);
  return [figure, label];
}

/** The height of a key numbers table row at the fact type: the taller of its two cells, with the row's padding and hairline. */
function numbersRowHeight(row: FoundationMessageNumberRow, tight: boolean): number {
  const [figure, label] = numbersCellWidths();
  return (
    Math.max(frameworkPortraitTextHeight(row.number, TYPE.fact, figure), frameworkPortraitTextHeight(row.label, TYPE.fact, label)) +
    (tight ? ROOM.factRowTight : ROOM.factRow)
  );
}

/**
 * A key numbers table row that is taller than a whole page's room, cut at a sentence (then a word) in each cell until the row
 * ends inside it, at the fact type (never set smaller): the row stays one row on its page instead of running under the footer.
 * The row keeps its type and every other field it carries (a print row's source): only the two cells change.
 */
export function frameworkPortraitNumbersRowIn<T extends FoundationMessageNumberRow>(row: T, room: number): T {
  if (numbersRowHeight(row, false) <= room) return row;
  const [figure, label] = numbersCellWidths();
  // Each cell cut at a sentence (then a word) in the fit model's steps until it ends in the room the row's chrome leaves.
  const cell = (text: string, width: number): string => {
    let current = text;
    for (let guard = 0; guard < FIT.maxCuts && frameworkPortraitTextHeight(current, TYPE.fact, width) > room - ROOM.factRow; guard++) {
      const next = mktgPortraitCutText(current, Math.floor(current.length * FIT.cutShare));
      if (next === current || next.length >= current.length) break;
      current = next;
    }
    return current;
  };
  return { ...row, number: cell(row.number, figure), label: cell(row.label, label) };
}

/** The room the muted line under a cut list takes in a column `width` px wide: its gap above and its wrapped lines. */
export function frameworkPortraitCutNoteHeightIn(cut: number, width: number): number {
  return ROOM.cutNoteGap + frameworkPortraitTextHeight(foundationMessagePrintCutNote(cut), TYPE.cutNote, width);
}

/**
 * A page's title in the grammar's title room: one line at the grammar's 34 px where it fits, smaller in whole px to the fit
 * model's floor where that holds it on one line, and at the floor over the lines it needs past that, never cut; the lines
 * say how much room the page's first block must leave it. The goal pages' `Goal 2 · <title>` is the one that can run long.
 */
export function frameworkPortraitTitle(title: string): FoundationMessagePrintFittedTitle {
  const type = TYPE.pageTitle;
  const width = PAGE.contentWidth;
  const floor = Math.ceil(type.size * FIT.minScale);
  for (let size = type.size; size >= floor; size -= 1) {
    if (mktgPortraitCharsPerLine(width, size, { weight: type.weight }) >= title.length) return { text: title, size, lines: 1 };
  }
  return { text: title, size: floor, lines: mktgPortraitWrapLines(title, mktgPortraitCharsPerLine(width, floor, { weight: type.weight })) };
}

/**
 * The goal pages' titles at ONE size (the editor's rule: a reader sees one book, not a page set smaller than the last):
 * the smallest size `frameworkPortraitTitle` gives any of them, every title then set at it, with the lines it takes there.
 * One page, or none, is the plain fit.
 */
export function frameworkPortraitTitlesAtOneSize(titles: readonly string[]): FoundationMessagePrintFittedTitle[] {
  const fits = titles.map((title) => frameworkPortraitTitle(title));
  const size = Math.min(TYPE.pageTitle.size, ...fits.map((fit) => fit.size));
  const perLine = mktgPortraitCharsPerLine(PAGE.contentWidth, size, { weight: TYPE.pageTitle.weight });
  return fits.map((fit) => (fit.size === size ? fit : { text: fit.text, size, lines: mktgPortraitWrapLines(fit.text, perLine) }));
}

/** The top of a page's first block under its title: the design's body top, lower by the lines a title takes past its first. */
export function frameworkPortraitBodyTop(title: FoundationMessagePrintFittedTitle): number {
  return PAGE.bodyTop + (title.lines - 1) * title.size * TYPE.pageTitle.line;
}

/** A statement card's text width, px: the card's share of the row less the gaps, less its padding (and the tagline's rule and inset). */
export function frameworkPortraitStatementWidth(share: number, tagline = false): number {
  const shares = FRAMEWORK_PORTRAIT_STATEMENT_SHARES;
  const total = shares.vision + shares.mission + shares.positioning + shares.tagline;
  const row = PAGE.contentWidth - 3 * ROOM.statementGap;
  return (row * share) / total - ROOM.statementPadding - (tagline ? ROOM.taglineInset : 0);
}

/**
 * The tagline's size in its card: the design's 18 px where a line holds two words, else smaller in whole px, to the fit
 * model's floor, until the longest pair of neighboring words fits one line (no one-word lines, the editor's rule). A
 * tagline of one word keeps the design's size.
 */
export function frameworkPortraitTaglineSize(tagline: string, width: number): number {
  const words = tagline.split(/\s+/).filter((word) => word !== '');
  const pairs = words.slice(1).map((word, index) => words[index].length + 1 + word.length);
  const longest = pairs.length ? Math.max(...pairs) : 0;
  const type = TYPE.tagline;
  const floor = Math.ceil(type.size * FIT.minScale);
  for (let size = type.size; size > floor; size -= 1) {
    if (mktgPortraitCharsPerLine(width, size, { weight: type.weight }) >= longest) return size;
  }
  return floor;
}

/** A goal matrix column's width, px: the content width less the row's padding, the label column and the gaps, shared by the goals. */
export function frameworkPortraitMatrixColumn(goals: number): number {
  return (PAGE.contentWidth - ROOM.matrixPadding - ROOM.matrixLabelColumn - goals * ROOM.matrixGap) / Math.max(1, goals);
}

/** A text fitted into a `width` × `height` box at `type` by the portrait fit model: smaller first (to its floor), then cut at a sentence. */
function fitText(text: string, type: FoundationMessagePrintType, width: number, height: number): FoundationMessagePrintFittedText {
  const para = mktgPortraitFitBlock({ paras: [{ text, ...type }] }, width, Math.max(0, height)).block.paras[0];
  return { text: para?.text ?? text, size: para?.size ?? type.size };
}

/**
 * The one size the goal matrix's head titles print at, px: the grammar's `TYPE.matrixGoal.size`, brought down in half-px
 * steps until every title's LONGEST WORD fits the column (a word never breaks inside the head, so the fit model's
 * character measure is applied to the word, not the line), the same size for every title (the editor's rule: one size
 * across the row). It can fall under `ROOM.matrixTitleMin`: then the strip is too narrow for these titles and the
 * matrix breaks into bands (`frameworkPortraitMatrixColumns`).
 */
export function frameworkPortraitMatrixTitleSize(titles: readonly string[], column: number): number {
  const em = mktgPortraitCharEm({ weight: TYPE.matrixGoal.weight });
  const longest = titles.reduce((max, title) => Math.max(max, ...title.split(/\s+/).map((word) => word.length)), 1);
  let size = TYPE.matrixGoal.size;
  while (size > 0 && longest * size * em > column) size -= 0.5;
  return Math.max(0, size);
}

/**
 * How many columns the goal matrix's strip holds: every goal in one strip where the head titles stay readable there (at
 * `ROOM.matrixTitleMin` or above, `frameworkPortraitMatrixTitleSize`), else the board's four (`ROOM.matrixBandColumns`),
 * the goals in bands of four under each other (the editor's second shape, when wrapping cannot fit the titles). At the
 * board's count or fewer the strip IS the widest shape (a band of four would be narrower than a strip of three), so it
 * stays one strip whatever the titles.
 */
export function frameworkPortraitMatrixColumns(goals: readonly Pick<FoundationMessagePrintGoal, 't'>[]): number {
  if (goals.length <= ROOM.matrixBandColumns) return Math.max(1, goals.length);
  const titles = goals.map((goal) => goal.t);
  if (frameworkPortraitMatrixTitleSize(titles, frameworkPortraitMatrixColumn(goals.length)) >= ROOM.matrixTitleMin) return goals.length;
  return ROOM.matrixBandColumns;
}

/**
 * The framework page's goal matrix, bounded in its `room`: the goals in one strip, or in bands of the board's four
 * columns where the strip's columns cannot hold the titles (`frameworkPortraitMatrixColumns`); every head title at ONE
 * size, the largest whose longest word fits the column (`frameworkPortraitMatrixTitleSize`), floored at
 * `ROOM.matrixTitleMin`: below that floor the bands take over (at more goals than the board's four), or, at four or
 * fewer, the title prints at the floor. Every title prints WHOLE and the head row grows to hold it (the editor's FA1,
 * 7 Nov 2026: clamps are for body rows only; a word longer than the column at the floor breaks inside, as the head's
 * `overflow-wrap` lets it), its height coming off the body's room; the crosscut measured once at its type under the
 * last band. In a strip: the value, key message and sound bite rows at their type where the three leave the proofs
 * row at least its note (the muted line at the count every proof would make), else each cell fitted by the portrait
 * fit model (smaller first, then cut at a sentence) into the rows' share of the room that stays. In bands (the
 * editor's W1b, 7 Nov 2026: a clamp loses the meaning): the value-proposition and sound-bite rows are dropped from
 * every band (each goal page prints both in full) and every key message prints WHOLE at its type, never clamped, never
 * set smaller; the one caption line under the bands says so (`FRAMEWORK_PORTRAIT_MATRIX_BAND_NOTES.goalPages`). A key
 * message that cannot print whole in its column at the room left is a two-page matrix, a board change, never a cut.
 * Then each goal's proof cell a cut list in the room the
 * fitted rows leave (tightened first, then whole rows with the muted line). A proof cell never holds only the note
 * (the editor's rule): the proofs row is floored at every goal's first proof (at the fit model's floor) with the note
 * counting the rest, and a cell whose rows would all be cut keeps its first proof, set smaller in the fit model's
 * steps to the room above its note, then cut at a sentence, carrying its own size. The bands' room, less the crosscut,
 * the notes and the gaps between them, is re-measured at each level of the ladder (the editor's rule, 7 Nov 2026): each
 * band's head and printed text rows first, then the room the dropped rows freed to the proof rows, each band's minimal
 * proof row (one whole first proof at the tight type beside its note) before any equal share, so the proofs drop only
 * when that minimal row does not fit the room the whole key messages leave. `cells` and `proofs` are in the goals' order across the
 * bands; `bands` says where each starts and how many columns it is laid in; `rows` and `notes` say what was dropped. A band's
 * cells are measured on the glyph table for the book's `family` (the look's font stack; the table's default width without it).
 */
export function frameworkPortraitMatrix(
  goals: readonly FoundationMessagePrintGoal[],
  crosscut: string,
  room: number,
  family?: string
): FoundationMessagePrintMatrix {
  const columns = frameworkPortraitMatrixColumns(goals);
  const column = frameworkPortraitMatrixColumn(columns);
  const titleSize = Math.max(
    ROOM.matrixTitleMin,
    frameworkPortraitMatrixTitleSize(
      goals.map((goal) => goal.t),
      column
    )
  );
  const titles: FoundationMessagePrintFittedText[] = goals.map((goal) => ({ text: goal.t, size: titleSize }));
  const note = crosscut ? ROOM.matrixCrosscutGap + frameworkPortraitTextHeight(crosscut, TYPE.matrixCrosscut, PAGE.contentWidth - ROOM.matrixPadding) : 0;
  const bands: FoundationMessagePrintMatrixBand[] = [];
  for (let offset = 0; offset < goals.length; offset += columns) bands.push({ offset, columns, count: Math.min(columns, goals.length - offset) });
  const banded = bands.length > 1;
  const frames = bands.map((band) =>
    frameworkPortraitMatrixBandFrame(
      goals.slice(band.offset, band.offset + band.count),
      titles.slice(band.offset, band.offset + band.count),
      column,
      banded,
      family
    )
  );
  // The rows the bands print (the editor's ladder, 7 Nov 2026, the same standalone and in the family): every row whole, then, in a
  // fixed order, the sound bites dropped, then the value propositions, then the cells' "+N more" lines FOLDED into the one caption
  // under the bands (the maintainer's word, order 43: the room they took goes to the proofs), then the proofs, each step taken only
  // while the matrix does not fit its room with every kept row whole and the proofs at the tight floor or above (the proof clamp,
  // first proof and "+N more", is the proof row's own format, not a drop); the one caption line under the bands names what dropped,
  // each goal page printing it in full. The key message and the goal name never drop and never clamp. A strip fits its text rows and
  // keeps them; the floor holds there too: a strip whose proofs would print below it drops them alone, with its own note.
  const ladder: FrameworkPortraitMatrixLevel[] = banded
    ? [
        { rows: { value: true, bite: true, proof: true }, fold: false, notes: [] },
        { rows: { value: true, bite: false, proof: true }, fold: false, notes: [FRAMEWORK_PORTRAIT_MATRIX_BAND_NOTES.bites] },
        { rows: { value: false, bite: false, proof: true }, fold: false, notes: [FRAMEWORK_PORTRAIT_MATRIX_BAND_NOTES.goalPages] },
        { rows: { value: false, bite: false, proof: true }, fold: true, notes: [FRAMEWORK_PORTRAIT_MATRIX_BAND_NOTES.goalPagesFold] },
        { rows: { value: false, bite: false, proof: false }, fold: false, notes: [FRAMEWORK_PORTRAIT_MATRIX_BAND_NOTES.goalPagesAll] },
      ]
    : [
        { rows: { value: true, bite: true, proof: true }, fold: false, notes: [] },
        { rows: { value: true, bite: true, proof: false }, fold: false, notes: [FRAMEWORK_PORTRAIT_MATRIX_BAND_NOTES.proofs] },
      ];
  // The one caption under the bands is measured on its own width, as the crosscut is: the fold's sentence must stay on its line.
  const chrome = (level: FrameworkPortraitMatrixLevel): number =>
    note +
    level.notes.reduce(
      (sum, caption) => sum + ROOM.cutNoteGap + frameworkPortraitGlyphTextHeight(caption, TYPE.cutNote, PAGE.contentWidth - ROOM.matrixPadding, family),
      0
    ) +
    (bands.length - 1) * ROOM.matrixBandGap;
  const sum = (heights: readonly number[]): number => heights.reduce((total, height) => total + height, 0);
  // The bands lay in the room less a real buffer above its end (the editor's allowance for a browser setting the face wider, order 43
  // addendum 14): a proof row that would end a few px short of the footer gap is one the ladder's next step decides.
  const laid = banded ? room - ROOM.matrixBuffer : room;
  const lay = (level: FrameworkPortraitMatrixLevel): FoundationMessagePrintMatrix => {
    // Each band's room is re-measured at this level (the editor's rule, 7 Nov 2026): its head and the text rows it prints, at their
    // type, then the room the dropped rows freed goes to the proof rows FIRST, every band's minimal proof row (one whole first proof
    // at the tight type beside its note, `proofsMin`; without the note when the level folds it) where the minimal rows all fit, the
    // rest in equal shares; where they do not all fit, the room that stays is shared equally and the ladder's next level decides. One
    // band is the whole room either way.
    const free = laid - chrome(level);
    const fixed = frames.map((frame) => {
      const rows = frame.measure(frame.cells, level.rows);
      return frame.head + rows.value + rows.key + rows.bite;
    });
    const minimal = frames.map((frame) => (level.rows.proof ? frame.proofsMin(level.fold) : 0));
    const granted = sum(fixed) + sum(minimal) <= free + 0.01;
    const share = (free - sum(fixed) - (granted ? sum(minimal) : 0)) / Math.max(1, bands.length);
    const cells: FoundationMessagePrintMatrixCell[] = [];
    const proofs: FoundationMessagePrintCutList<FoundationMessagePrintGoalProof>[] = [];
    let height = chrome(level);
    frames.forEach((frame, index) => {
      const laid = frameworkPortraitMatrixBand(frame, fixed[index] + (granted ? minimal[index] : 0) + share, level.rows, level.fold);
      cells.push(...laid.cells);
      proofs.push(...laid.proofs);
      height += laid.height;
    });
    return { cells, proofs, bands, height, rows: level.rows, notes: level.notes };
  };
  // A band's kept first proof is the record's, whole: a cell whose room fell short of it, cut at a word (the strip's fit model), is
  // not a fit, the ladder's next step is (fold, then drop); a cell's fact is never cut in a band.
  const whole = (matrix: FoundationMessagePrintMatrix): boolean =>
    !banded || goals.every((goal, index) => matrix.proofs[index].rows.length === 0 || matrix.proofs[index].rows[0].fact === goal.proofRows[0].fact);
  const fits = (matrix: FoundationMessagePrintMatrix): boolean =>
    matrix.height <= laid + 0.01 &&
    (!matrix.rows.proof || goals.every((goal, index) => goal.proofRows.length === 0 || matrix.proofs[index].rows.length > 0)) &&
    whole(matrix) &&
    bands.every((band) => frameworkPortraitMatrixProofRowSize(matrix.proofs.slice(band.offset, band.offset + band.count)) >= TYPE.matrixProofTight.size);
  let matrix = lay(ladder[0]);
  for (let step = 1; step < ladder.length && !fits(matrix); step += 1) matrix = lay(ladder[step]);
  return matrix;
}

/** The tallest of some heights, 0 when there are none. */
function tallest(heights: readonly number[]): number {
  return heights.reduce((max, height) => Math.max(max, height), 0);
}

/** One step of the band ladder: the rows it prints, whether the proof cells' "+N more" lines are folded into the caption, and the caption. */
interface FrameworkPortraitMatrixLevel extends Pick<FoundationMessagePrintMatrix, 'rows' | 'notes'> {
  fold: boolean;
}

/** The heights of a band's three text rows, px, each the row's chrome and its tallest cell (0 for a row the band does not print). */
interface FrameworkPortraitMatrixRowHeights {
  value: number;
  key: number;
  bite: number;
}

/**
 * One band of the goal matrix before its room is known (`frameworkPortraitMatrix`): its goals, its measures, its head row's
 * height, the proofs row's least (every goal's first proof at the fit model's floor beside its note, never only the note),
 * and its text cells at their type, whole (in a strip to be fitted into the room that stays; in a band the key message prints
 * as set, the editor's W1b).
 */
interface FrameworkPortraitMatrixBandFrame {
  goals: readonly FoundationMessagePrintGoal[];
  titles: readonly FoundationMessagePrintFittedText[];
  column: number;
  banded: boolean;
  head: number;
  /** The proofs row's least height, px, with the cells' "+N more" lines (`false`) or with them folded into the caption (`true`). */
  proofsLeast: (fold: boolean) => number;
  /** The proofs row in its minimal format: its chrome, every goal's first proof WHOLE at the tight type beside the note counting the rest (or without it, folded). */
  proofsMin: (fold: boolean) => number;
  cells: FoundationMessagePrintMatrixCell[];
  measure: (cells: readonly FoundationMessagePrintMatrixCell[], printed: FoundationMessagePrintMatrixRows) => FrameworkPortraitMatrixRowHeights;
  proofRow: (proof: FoundationMessagePrintGoalProof, type: FoundationMessagePrintType) => number;
  noteIn: (cut: number) => number;
  /** The proof row label's height, px (`frameworkPortraitMatrixLabelHeight`): the row is at least as tall. */
  proofLabel: number;
}

/** A band's frame (`FrameworkPortraitMatrixBandFrame`): its measures and its text cells as the shape sets them, before the room is shared. */
function frameworkPortraitMatrixBandFrame(
  goals: readonly FoundationMessagePrintGoal[],
  titles: readonly FoundationMessagePrintFittedText[],
  column: number,
  banded: boolean,
  family?: string
): FrameworkPortraitMatrixBandFrame {
  const biteWidth = column - ROOM.matrixBiteInset;
  // A band's cells are measured on the glyph table (`frameworkPortraitGlyphTextHeight`): the flat average would drop a proof row the
  // page has room for. A strip keeps the fit model's measure.
  const textHeight = (text: string, type: FoundationMessagePrintType, width: number): number =>
    banded ? frameworkPortraitGlyphTextHeight(text, type, width, family) : frameworkPortraitTextHeight(text, type, width);
  // The head row as the sheet draws it (`.fwp-matrix-head`): its padding, no hairline, the "Goal N" label on the page body's line
  // and the title's margin above it (`ROOM.matrixGoalHeadRow`, `.matrixGoalHeadLabel`, `.matrixGoalHeadTitleTop`).
  const head =
    ROOM.matrixGoalHeadRow +
    ROOM.matrixGoalHeadLabel +
    ROOM.matrixGoalHeadTitleTop +
    tallest(titles.map((title) => textHeight(title.text, { ...TYPE.matrixGoal, size: title.size }, column)));
  const proofRow = (proof: FoundationMessagePrintGoalProof, type: FoundationMessagePrintType): number =>
    (banded
      ? frameworkPortraitGlyphProofHeight(proof.fact, proof.source, { ...type, size: proof.size ?? type.size }, column, family)
      : textHeight(`${proof.fact} ${proof.source}`, { ...type, size: proof.size ?? type.size }, column)) + ROOM.matrixProofGap;
  // A cell's own "+N more" line costs its gap less the last proof's margin: the two margins meet at the list's end and collapse to the
  // larger (`.fwp-matrix-proofs li` 5 px under `.fwp-cut-note` 6 px above), as Chromium and WebKit both lay it.
  const noteIn = (cut: number): number => (cut > 0 ? frameworkPortraitCutNoteHeightIn(cut, column) - ROOM.matrixProofGap : 0);
  // The proofs row keeps at least its chrome, every goal's first proof at the fit model's floor and the note counting the rest
  // (never only the note, the editor's rule): never less, whatever the text rows run to.
  const floorType: FoundationMessagePrintType = { ...TYPE.matrixProofTight, size: TYPE.matrixProofTight.size * FIT.minScale };
  const proofsLeast = (fold: boolean): number =>
    ROOM.matrixRow +
    tallest(goals.map((goal) => (goal.proofRows.length ? proofRow(goal.proofRows[0], floorType) + (fold ? 0 : noteIn(goal.proofRows.length - 1)) : 0)));
  const proofsMin = (fold: boolean): number =>
    ROOM.matrixRow +
    tallest(
      goals.map((goal) => (goal.proofRows.length ? proofRow(goal.proofRows[0], TYPE.matrixProofTight) + (fold ? 0 : noteIn(goal.proofRows.length - 1)) : 0))
    );
  const quoted = (bite: string): string => `“${bite}”`;
  // Each row is as tall as its label or its tallest cell: the label column is the row's first grid cell.
  const label = (text: string): number => frameworkPortraitMatrixLabelHeight(text, family);
  const measure = (cells: readonly FoundationMessagePrintMatrixCell[], printed: FoundationMessagePrintMatrixRows): FrameworkPortraitMatrixRowHeights => ({
    value: printed.value
      ? ROOM.matrixRow +
        Math.max(label(LABELS.value), tallest(cells.map((cell) => textHeight(cell.vp.text, { ...TYPE.matrixCell, size: cell.vp.size }, column))))
      : 0,
    key:
      ROOM.matrixRow + Math.max(label(LABELS.key), tallest(cells.map((cell) => textHeight(cell.key.text, { ...TYPE.matrixKey, size: cell.key.size }, column)))),
    bite: printed.bite
      ? ROOM.matrixRow +
        Math.max(
          label(LABELS.bite),
          tallest(cells.map((cell) => (cell.bite ? textHeight(quoted(cell.bite.text), { ...TYPE.matrixBite, size: cell.bite.size }, biteWidth) : 0)))
        )
      : 0,
  });
  // The value and the key message at their type, whole: in a band the key message prints as set (the editor's W1b: never clamped, never
  // smaller); in a strip they are fitted later where the rows would crowd the proofs out.
  const cells: FoundationMessagePrintMatrixCell[] = goals.map((goal, index) => ({
    title: titles[index],
    vp: { text: goal.vp, size: TYPE.matrixCell.size },
    key: { text: goal.key, size: TYPE.matrixKey.size },
    bite: goal.bite ? { text: goal.bite, size: TYPE.matrixBite.size } : null,
  }));
  return { goals, titles, column, banded, head, proofsLeast, proofsMin, cells, measure, proofRow, noteIn, proofLabel: label(LABELS.proof) };
}

/**
 * One band of the goal matrix (`frameworkPortraitMatrix`): its frame's text rows (those `printed`) and proof cells fitted into
 * `room`; with `fold` the cells' "+N more" lines are not printed (the caption under the bands carries them), so each cell's room
 * is the row's, and its `note` is empty while its `cut` still counts what the goal page holds.
 */
function frameworkPortraitMatrixBand(
  frame: FrameworkPortraitMatrixBandFrame,
  room: number,
  printed: FoundationMessagePrintMatrixRows,
  fold = false
): { cells: FoundationMessagePrintMatrixCell[]; proofs: FoundationMessagePrintCutList<FoundationMessagePrintGoalProof>[]; height: number } {
  const { goals, titles, column, head, measure, proofRow } = frame;
  const noteIn = (cut: number): number => (fold ? 0 : frame.noteIn(cut));
  const noteLine = noteIn(1);
  const biteWidth = column - ROOM.matrixBiteInset;
  let cells = frame.cells;
  let rows = measure(cells, printed);
  // The proof row dropped (its cells would print below the floor): it takes no room, and the band's proof cells are empty.
  const proofsLeast = printed.proof ? frame.proofsLeast(fold) : 0;
  const textRoom = room - head - proofsLeast;
  const natural = rows.value + rows.key + rows.bite;
  if (!frame.banded && natural > textRoom) {
    // A strip: each row's text gets its share of the room that stays, by its natural height; the cells are fitted into it.
    const chrome = 3 * ROOM.matrixRow;
    const share = (height: number): number => ((textRoom - chrome) * (height - ROOM.matrixRow)) / Math.max(1, natural - chrome);
    const valueRoom = share(rows.value);
    const keyRoom = share(rows.key);
    const biteRoom = share(rows.bite);
    cells = goals.map((goal, index) => ({
      title: titles[index],
      vp: fitText(goal.vp, TYPE.matrixCell, column, valueRoom),
      key: fitText(goal.key, TYPE.matrixKey, column, keyRoom),
      bite: goal.bite
        ? fitText(goal.bite, TYPE.matrixBite, biteWidth - 2 * TYPE.matrixBite.size * mktgPortraitCharEm({ weight: TYPE.matrixBite.weight }), biteRoom)
        : null,
    }));
    rows = measure(cells, printed);
  }
  if (!printed.proof) {
    const none: FoundationMessagePrintCutList<FoundationMessagePrintGoalProof> = { rows: [], cut: 0, tight: false, note: '' };
    return { cells, proofs: goals.map(() => ({ ...none })), height: head + rows.value + rows.key + rows.bite };
  }
  const proofsRoom = Math.max(proofsLeast - ROOM.matrixRow, room - head - ROOM.matrixRow - rows.value - rows.key - rows.bite);
  const proofs = goals.map((goal): FoundationMessagePrintCutList<FoundationMessagePrintGoalProof> => {
    const list = frameworkPortraitCutList(
      goal.proofRows,
      proofsRoom,
      (proof) => proofRow(proof, TYPE.matrixProof),
      (proof) => proofRow(proof, TYPE.matrixProofTight),
      noteLine
    );
    // A cell none of whose rows fit at the tight type prints nothing here (never only its note, the editor's F3, and never a proof
    // under the floor): the matrix's ladder sees the empty cell and drops the proof row to the goal pages.
    if (list.rows.length > 0 || goal.proofRows.length === 0) return fold ? { ...list, note: '' } : list;
    return { rows: [], cut: goal.proofRows.length, tight: true, note: fold ? '' : foundationMessagePrintCutNote(goal.proofRows.length) };
  });
  // One size across the proof row (the editor's W4, as the titles): the smallest any cell needed, every cell then re-cut at it, so
  // no cell prints smaller than its neighbors; a cell re-cut smaller keeps at least the rows it had.
  const rowSize = frameworkPortraitMatrixProofRowSize(proofs);
  const unified =
    rowSize === TYPE.matrixProof.size
      ? proofs
      : goals.map((goal) => frameworkPortraitMatrixProofsAt(goal.proofRows, rowSize, proofsRoom, proofRow, noteIn, fold));
  const proofsHeight =
    ROOM.matrixRow +
    Math.max(
      frame.proofLabel,
      tallest(
        unified.map(
          (cell) => cell.rows.reduce((sum, proof) => sum + proofRow(proof, cell.tight ? TYPE.matrixProofTight : TYPE.matrixProof), 0) + noteIn(cell.cut)
        )
      )
    );
  return { cells, proofs: unified, height: head + rows.value + rows.key + rows.bite + proofsHeight };
}

/**
 * The one size a goal matrix's proof row prints at (the editor's W4, 7 Nov 2026: one size per row, as the titles): the type's where
 * every cell printed at it, else the tight type's, else the smallest a kept first proof fell to (editor F3); a cell with no proofs
 * says nothing.
 */
export function frameworkPortraitMatrixProofRowSize(cells: readonly FoundationMessagePrintCutList<FoundationMessagePrintGoalProof>[]): number {
  return cells.reduce((size: number, cell) => {
    if (cell.rows.length === 0) return size;
    const own = cell.tight ? Math.min(...cell.rows.map((row) => row.size ?? TYPE.matrixProofTight.size)) : TYPE.matrixProof.size;
    return Math.min(size, own);
  }, TYPE.matrixProof.size);
}

/**
 * A goal's proof cell re-cut at the row's one `size` (under the type's): the whole rows that fit the room beside the note, every row
 * carrying the size where it is under the tight type's (the tight type's is the cell's class); a cell none of whose rows fit keeps
 * its first proof at that size, cut at a sentence to the room above its note (editor F3), never only the note.
 */
function frameworkPortraitMatrixProofsAt(
  rows: readonly FoundationMessagePrintGoalProof[],
  size: number,
  room: number,
  proofRow: (proof: FoundationMessagePrintGoalProof, type: FoundationMessagePrintType) => number,
  noteIn: (cut: number) => number,
  fold = false
): FoundationMessagePrintCutList<FoundationMessagePrintGoalProof> {
  if (rows.length === 0) return { rows: [], cut: 0, tight: false, note: '' };
  const type: FoundationMessagePrintType = { ...TYPE.matrixProofTight, size };
  const at = (proof: FoundationMessagePrintGoalProof): FoundationMessagePrintGoalProof => (size < TYPE.matrixProofTight.size ? { ...proof, size } : proof);
  const measure = (proof: FoundationMessagePrintGoalProof): number => proofRow(proof, type);
  const list = frameworkPortraitCutList(rows.map(at), room, measure, measure, noteIn(1));
  if (list.rows.length > 0) return { ...list, tight: true, note: fold ? '' : list.note };
  const cut = rows.length - 1;
  const firstRoom = room - noteIn(cut);
  let kept = at(rows[0]);
  for (let guard = 0; guard < FIT.maxCuts && measure(kept) > firstRoom; guard++) {
    const fact = mktgPortraitCutText(kept.fact, Math.floor(kept.fact.length * FIT.cutShare));
    if (fact === kept.fact || fact.length >= kept.fact.length) break;
    kept = { ...kept, fact };
  }
  return { rows: [kept], cut, tight: true, note: fold ? '' : foundationMessagePrintCutNote(cut) };
}

/** The room the cover's contents list has, px: from its eyebrow's top to the cover strip, less the eyebrow and the list's margin. */
export function frameworkPortraitContentsRoom(): number {
  return TOPS.coverStrip - TOPS.coverContents - ROOM.label - ROOM.contentsTop;
}

/** The width a contents row's title has, px: a column of the list (the content width less the gap, halved) less the page number's. */
export function frameworkPortraitContentsTitleWidth(): number {
  return (PAGE.contentWidth - ROOM.contentsColumnGap * (ROOM.contentsColumns - 1)) / ROOM.contentsColumns - ROOM.contentsNumber;
}

/** The height a contents list of `count` rows takes in its columns at the normal or the tight measure: one line a row (the titles are set one line, `frameworkPortraitContents`), the rows split across the columns. */
export function frameworkPortraitContentsHeight(count: number, tight: boolean): number {
  const type = tight ? TYPE.contentsRowTight : TYPE.contentsRow;
  const row = type.size * type.line + (tight ? ROOM.contentsRowTight : ROOM.contentsRow);
  return Math.ceil(count / ROOM.contentsColumns) * row;
}

/** The run a planned page belongs to (`goal`, `icps`, `key-numbers`) when its id is one of a numbered series, else null. */
function contentsRunOf(id: string): string | null {
  const match = /^(goal|icps|key-numbers)-\d+$/.exec(id);
  if (match) return match[1];
  return id === FRAMEWORK_PORTRAIT_PAGE_IDS.keyNumbers ? 'key-numbers' : null;
}

/**
 * A text cut to one line `width` px wide at `size` px, at a word, always ending in an ellipsis when it drops anything
 * (never a sentence cut: a contents title is a name, and its reader must see that it goes on). The kept words lose
 * the function word they would end on and the punctuation before the mark (the grammar's rules). Unchanged when it fits.
 */
export function frameworkPortraitWordCut(text: string, width: number, size: number, weight?: number): string {
  const max = mktgPortraitCharsPerLine(width, size, { weight });
  if (text.length <= max) return text;
  const words: string[] = [];
  let length = 0;
  for (const word of text.split(/\s+/)) {
    const next = length === 0 ? word.length : length + 1 + word.length;
    if (next + 1 > max) break;
    words.push(word);
    length = next;
  }
  const kept = mktgPortraitTrimStopWords(words).join(' ');
  return `${mktgPortraitTrimTail(kept || text.slice(0, Math.max(1, max - 1)))}…`;
}

/**
 * The cover's contents, bounded in the room above the cover strip (the design reader's list rule): every page after the
 * cover, one row each, its title set on one line (the board's row; a title longer than the row's measure is cut at a
 * word with an ellipsis, `frameworkPortraitWordCut`) at the design's measure where the rows fit; tightened where they do not;
 * and where the tight rows still run past the strip, each run of repeated pages (the goals, the profiles, a continued
 * key-numbers table) collapsed to ONE row with its page range (`Goals 1–8 · 03–10`), so every page stays listed and
 * nothing is dropped. A provisional call: the design's board shows the short book only.
 */
export function frameworkPortraitContents(plan: readonly MktgPortraitPlanPage[], firstPage: number): FoundationMessagePrintContents {
  const entries = plan
    .map((page, index) => ({ id: page.id, title: page.title, number: firstPage + index, numberLabel: mktgPortraitPageNumber(firstPage + index) }))
    .filter((entry) => entry.id !== FRAMEWORK_PORTRAIT_PAGE_IDS.cover);
  const room = frameworkPortraitContentsRoom();
  const width = frameworkPortraitContentsTitleWidth();
  const oneLine = (list: readonly FoundationMessagePrintContentsEntry[], tight: boolean): FoundationMessagePrintContentsEntry[] => {
    const type = tight ? TYPE.contentsRowTight : TYPE.contentsRow;
    return list.map((entry) => ({ ...entry, title: frameworkPortraitWordCut(entry.title, width, type.size, type.weight) }));
  };
  if (frameworkPortraitContentsHeight(entries.length, false) <= room) return { rows: oneLine(entries, false), tight: false, collapsed: false };
  if (frameworkPortraitContentsHeight(entries.length, true) <= room) return { rows: oneLine(entries, true), tight: true, collapsed: false };
  const rows: FoundationMessagePrintContentsEntry[] = [];
  for (const entry of entries) {
    const run = contentsRunOf(entry.id);
    const last = rows[rows.length - 1];
    if (run && last && contentsRunOf(last.id) === run) {
      const first = last.number;
      const title = run === 'goal' ? `Goals 1–${entry.number - first + 1}` : last.title.replace(/ \(\d+\)$/, '');
      rows[rows.length - 1] = { ...last, title, numberLabel: `${mktgPortraitPageNumber(first)}–${entry.numberLabel}` };
    } else {
      rows.push(entry);
    }
  }
  const tight = frameworkPortraitContentsHeight(rows.length, false) > room;
  return { rows: oneLine(rows, tight), tight, collapsed: true };
}

/** The width a say pill takes, px: its text at the pill's type plus its padding and border, at the normal or the tight measure. */
export function frameworkPortraitPillWidth(text: string, tight: boolean): number {
  const type = tight ? TYPE.sayPillTight : TYPE.sayPill;
  return (
    Math.ceil(text.length * type.size * mktgPortraitCharEm({ weight: type.weight })) + (tight ? ROOM.sayPillPaddingAcrossTight : ROOM.sayPillPaddingAcross)
  );
}

/**
 * The height a pill takes in a column `width` px wide: one line of its type with its padding, or, when the phrase is wider
 * than the column, the lines its text wraps to inside the padded width, word by word on the glyph measure as `.fwp-say-pill`
 * breaks it (a pill's text wraps; the phrase count is bounded, not the phrase). Dividing the phrase's width by the column's
 * counted the lines as if words could break anywhere: a phrase whose words do not pack evenly takes one more (#5345, 607OFx).
 */
export function frameworkPortraitPillHeight(pill: string, width: number, tight: boolean): number {
  const type = tight ? TYPE.sayPillTight : TYPE.sayPill;
  const across = tight ? ROOM.sayPillPaddingAcrossTight : ROOM.sayPillPaddingAcross;
  const lines = frameworkPortraitPillWidth(pill, tight) <= width ? 1 : glyphLines(pill, type, Math.max(1, width - across)).lines;
  return lines * type.size * type.line + (tight ? ROOM.sayPillPaddingTight : ROOM.sayPillPadding);
}

/** The height a row of pills wraps to in a column `width` px wide: the pills packed greedily, each row as tall as its tallest pill, the gap between rows. */
export function frameworkPortraitPillsHeight(pills: readonly string[], width: number, tight: boolean): number {
  if (pills.length === 0) return 0;
  const rows: number[] = [];
  let used = 0;
  for (const pill of pills) {
    const pillWidth = Math.min(width, frameworkPortraitPillWidth(pill, tight));
    const height = frameworkPortraitPillHeight(pill, width, tight);
    if (rows.length === 0 || (used > 0 && used + ROOM.sayPillGap + pillWidth > width)) {
      rows.push(height);
      used = pillWidth;
    } else {
      rows[rows.length - 1] = Math.max(rows[rows.length - 1], height);
      used += (used > 0 ? ROOM.sayPillGap : 0) + pillWidth;
    }
  }
  return rows.reduce((sum, height) => sum + height, 0) + (rows.length - 1) * ROOM.sayPillGap;
}

/**
 * The say pills fitted to their column by the design reader's rule: every pill at the normal measure when the rows fit; else
 * every pill at the tight measure; else the leading pills that fit at the tight measure with the muted line under them.
 */
export function frameworkPortraitPillList(pills: readonly string[], width: number, room: number): FoundationMessagePrintCutList<string> {
  if (frameworkPortraitPillsHeight(pills, width, false) <= room) return { rows: [...pills], cut: 0, tight: false, note: '' };
  if (frameworkPortraitPillsHeight(pills, width, true) <= room) return { rows: [...pills], cut: 0, tight: true, note: '' };
  let kept = pills.length - 1;
  while (kept > 0 && frameworkPortraitPillsHeight(pills.slice(0, kept), width, true) + frameworkPortraitCutNoteHeightIn(pills.length - kept, width) > room)
    kept -= 1;
  const cut = pills.length - kept;
  return { rows: pills.slice(0, kept), cut, tight: true, note: foundationMessagePrintCutNote(cut) };
}

/** The height an avoid row takes: the taller of its two cells (each half the column less the arrow), the row's padding and hairline. */
export function frameworkPortraitAvoidRowHeight(row: FoundationMessageAvoidRow, width: number, tight: boolean): number {
  const type = tight ? TYPE.avoidRowTight : TYPE.avoidRow;
  const cell = (width - ROOM.avoidArrow) / 2;
  return (
    Math.max(frameworkPortraitTextHeight(row.avoid, type, cell), frameworkPortraitTextHeight(row.instead, type, cell)) +
    (tight ? ROOM.avoidRowTight : ROOM.avoidRow)
  );
}

/** The avoid rows fitted to their column: tightened first, then cut to whole rows with the muted line (the design reader's rule). */
export function frameworkPortraitAvoidList(
  rows: readonly FoundationMessageAvoidRow[],
  width: number,
  room: number
): FoundationMessagePrintCutList<FoundationMessageAvoidRow> {
  return frameworkPortraitCutList(
    rows,
    room,
    (row) => frameworkPortraitAvoidRowHeight(row, width, false),
    (row) => frameworkPortraitAvoidRowHeight(row, width, true),
    frameworkPortraitCutNoteHeightIn(1, width)
  );
}

/** The room the say and avoid lists share: from their top to the anchors' top, less the label, the list's margin and a gap. */
export function frameworkPortraitSayRoom(): number {
  return TOPS.anchors - TOPS.sayLists - ROOM.label - ROOM.sayListTop - ROOM.gap;
}

/** The height an anchor row takes at a question size: the taller of the number and the question's lines, the row's padding and hairline. */
function anchorRowHeight(question: string, size: number): number {
  const width = PAGE.contentWidth - ROOM.anchorNumber - ROOM.anchorGap;
  const questionHeight = frameworkPortraitTextHeight(question, { ...TYPE.anchorQuestion, size }, width);
  return Math.max(TYPE.anchorNumber.size * TYPE.anchorNumber.line, questionHeight) + ROOM.anchorRow;
}

/** The height of the crosscut box: its padding, the label, the text's margin and its lines. */
function crosscutHeight(crosscut: string): number {
  return (
    ROOM.crosscutPadding +
    ROOM.label +
    ROOM.crosscutTextTop +
    frameworkPortraitTextHeight(crosscut, TYPE.crosscutText, PAGE.contentWidth - ROOM.crosscutPaddingAcross)
  );
}

/**
 * The anchor questions and the crosscut box on the say-and-avoid page: the anchors never move (their top is the design's);
 * their questions are set smaller, in the fit model's steps to its floor, then cut, until the block and the crosscut box
 * under it end above the footer; the crosscut box sits at the design's top, or under the anchors when they run longer.
 */
export function frameworkPortraitAnchors(questions: readonly string[], crosscut: string): { anchors: FoundationMessagePrintAnchorRow[]; crosscutTop: number } {
  const footer = TOPS.footer;
  const listTop = TOPS.anchors + ROOM.label + ROOM.anchorListTop;
  const boxHeight = crosscut ? crosscutHeight(crosscut) + ROOM.gap : 0;
  const room = footer - listTop - boxHeight;
  const rows = (texts: readonly string[], size: number): FoundationMessagePrintAnchorRow[] =>
    texts.map((question, rank) => ({ numberLabel: mktgPortraitPageNumber(rank + 1), question, size }));
  const finish = (anchors: FoundationMessagePrintAnchorRow[]): { anchors: FoundationMessagePrintAnchorRow[]; crosscutTop: number } => {
    const bottom = listTop + anchors.reduce((sum, anchor) => sum + anchorRowHeight(anchor.question, anchor.size), 0);
    return { anchors, crosscutTop: Math.max(TOPS.sayCrosscut, bottom + ROOM.gap) };
  };
  const size = TYPE.anchorQuestion.size;
  for (let scale = 1; scale >= FIT.minScale - 1e-9; scale -= FIT.scaleStep) {
    const stepped = Math.round(size * scale * 10) / 10;
    if (questions.reduce((sum, question) => sum + anchorRowHeight(question, stepped), 0) <= room) return finish(rows(questions, stepped));
  }
  // Past the floor: the fit model takes the questions to its floor and cuts them at a sentence, in the room less the rows' own chrome.
  const chrome = questions.length * ROOM.anchorRow;
  const width = PAGE.contentWidth - ROOM.anchorNumber - ROOM.anchorGap;
  const fitted = mktgPortraitFitBlock(
    { paras: questions.map((question) => ({ text: question, size, line: TYPE.anchorQuestion.line, weight: TYPE.anchorQuestion.weight })) },
    width,
    Math.max(0, room - chrome)
  );
  return finish(fitted.block.paras.map((para, rank) => ({ numberLabel: mktgPortraitPageNumber(rank + 1), question: para.text, size: para.size })));
}

/** The height a pillar's fixed part takes in a column `width` px wide: its rule and padding, title and message. */
export function frameworkPortraitPillarHeadHeight(pillar: FoundationMessagePillarView, width: number): number {
  const message = pillar.m ? ROOM.pillarMessageTop + frameworkPortraitTextHeight(pillar.m, TYPE.pillarMessage, width) : 0;
  return ROOM.pillarTop + frameworkPortraitTextHeight(pillar.t, TYPE.pillarTitle, width) + message;
}

/** The height a pillar's proof row takes: its hairline and padding, the fact's lines, and the source chip on its own line (its margin and its measured height). */
export function frameworkPortraitPillarProofHeight(proof: FoundationMessageProofView, width: number): number {
  return (
    ROOM.pillarProofRow +
    frameworkPortraitTextHeight(proof.fact, TYPE.pillarProof, width) +
    ROOM.pillarProofChipTop +
    frameworkPortraitChipHeight(proof.source, width)
  );
}

/** The height a pillar takes with the proof rows it prints: its head, then the list's margin and the rows (and the cut's line). */
function pillarHeight(pillar: FoundationMessagePillarView, proofs: FoundationMessagePrintCutList<FoundationMessageProofView>, width: number): number {
  const rows = proofs.rows.reduce((sum, proof) => sum + frameworkPortraitPillarProofHeight(proof, width), 0);
  const note = proofs.cut > 0 ? frameworkPortraitCutNoteHeightIn(proofs.cut, width) : 0;
  return frameworkPortraitPillarHeadHeight(pillar, width) + (pillar.proofRows.length ? ROOM.pillarProofsTop + rows + note : 0);
}

/** The height an audience row takes at a measure: its name and lead as one text in the column, and the row's chrome. */
function audienceRowHeight(audience: FoundationMessageAudienceRow, type: FoundationMessagePrintType, chrome: number): number {
  return frameworkPortraitTextHeight(`${audience.name}. ${audience.lead}`, type, ROOM.audiencesColumn) + chrome;
}

/**
 * The audiences cut to the room: the list rule, and, when it would keep no row, the first audience at least (the editor's
 * read, 7 Nov 2026: a list that prints only its note leaves the block empty), set tight, its lead cut at a sentence (then
 * at a word) to the room above the note, down to its name alone.
 */
function frameworkPortraitAudiences(
  audiences: readonly FoundationMessageAudienceRow[],
  room: number
): FoundationMessagePrintCutList<FoundationMessageAudienceRow> {
  const list = frameworkPortraitCutList(
    audiences,
    room,
    (audience) => audienceRowHeight(audience, TYPE.audienceRow, ROOM.audienceRow),
    (audience) => audienceRowHeight(audience, TYPE.audienceRowTight, ROOM.audienceRowTight),
    frameworkPortraitCutNoteHeightIn(1, ROOM.audiencesColumn)
  );
  if (list.rows.length > 0 || audiences.length === 0) return list;
  const [first] = audiences;
  const cut = audiences.length - 1;
  const firstRoom = room - frameworkPortraitCutNoteHeightIn(cut, ROOM.audiencesColumn);
  const fits = (audience: FoundationMessageAudienceRow): boolean => audienceRowHeight(audience, TYPE.audienceRowTight, ROOM.audienceRowTight) <= firstRoom;
  let kept = first;
  for (let guard = 0; guard < FIT.maxCuts && kept.lead !== '' && !fits(kept); guard++) {
    const lead = kept.lead.length < FIT.minCutLength ? '' : mktgPortraitCutText(kept.lead, Math.floor(kept.lead.length * FIT.cutShare));
    kept = { ...kept, lead: lead.length < kept.lead.length ? lead : '' };
  }
  return { rows: [kept], cut, tight: true, note: foundationMessagePrintCutNote(cut) };
}

/**
 * The message house page, bounded: each pillar's proofs cut to whole rows in the room that leaves the lower blocks their
 * least (the design reader's rule; a pillar's proofs have no tight measure, so the cut is to whole rows and the muted
 * line); then Why now and the audiences a gap under the tallest pillar, where the umbrella, the brand line and the pillars
 * end (the editor's read, 7 Nov 2026: no empty band at the design's fixed 780), the Why now text at its body size, cut at
 * a sentence when the room is short (never set smaller: the editor's read of the overfull record), and the audiences cut
 * to the whole rows that end above the footer, the first kept at least.
 */
export function frameworkPortraitHouse(view: FoundationMessagePrintView, umbrella: FoundationMessagePrintFittedText): FoundationMessagePrintHousePage {
  const width = PAGE.contentWidth;
  const umbrellaHeight = umbrella.text
    ? ROOM.houseUmbrellaPadding +
      frameworkPortraitTextHeight(umbrella.text, { ...TYPE.houseUmbrella, size: umbrella.size }, width - ROOM.houseUmbrellaPaddingAcross)
    : 0;
  // The brand line as the page prints it (`Brand line · <text>`, the framework's separator), over the lines it wraps to at the width.
  const line = view.mh.line
    ? ROOM.houseLineMargins + frameworkPortraitTextHeight(mktgPrintJoin(['Brand line', view.mh.line], FRAMEWORK_PORTRAIT_SEP), TYPE.houseLine, width)
    : 0;
  const count = Math.max(1, view.pillars.length);
  const column = (width - (count - 1) * ROOM.pillarGap) / count;
  const pillarsTop = TOPS.house + umbrellaHeight + line;
  const pillarsRoom = TOPS.footer - ROOM.houseLowerMin - ROOM.houseLowerGap - pillarsTop;
  const pillars = view.pillars.map((pillar) => {
    const measure = (proof: FoundationMessageProofView): number => frameworkPortraitPillarProofHeight(proof, column);
    const room = pillarsRoom - frameworkPortraitPillarHeadHeight(pillar, column) - ROOM.pillarProofsTop;
    return frameworkPortraitCutList(pillar.proofRows, room, measure, measure, frameworkPortraitCutNoteHeightIn(1, column));
  });
  const tallest = view.pillars.reduce((max, pillar, index) => Math.max(max, pillarHeight(pillar, pillars[index], column)), 0);
  const top = pillarsTop + tallest + ROOM.houseLowerGap;
  const room = TOPS.footer - top - ROOM.label;
  const whyNow = view.mh.found
    ? mktgPortraitFitBlock({ paras: [{ text: view.mh.found, ...TYPE.whyNow }] }, ROOM.whyNowColumn, room - ROOM.whyNowTextTop, 1).block.paras[0]
    : null;
  return {
    pillars,
    lowerTop: top,
    whyNow: whyNow ? { text: whyNow.text, size: whyNow.size } : null,
    audiences: frameworkPortraitAudiences(view.audiences, room - ROOM.audienceListTop),
  };
}

/**
 * The height a profile card takes across the page, px: its hairline and padding, then the taller of its two columns, the
 * name-and-tags column (the name, the chips line, the who text, the persona rows, at the card's own who width) and the
 * fields grid (the fields the profile has, three a row, each its eyebrow and text, the channels field holding the proof
 * rows), at the fields' normal or tight measure.
 */
export function frameworkPortraitIcpHeight(icp: FoundationMessagePrintIcp, tight = false): number {
  const field = tight ? TYPE.icpFieldTight : TYPE.icpField;
  const who = icp.whoWidth;
  const whoColumn =
    frameworkPortraitTextHeight(icp.name, TYPE.icpName, who) +
    ROOM.icpChipsTop +
    ROOM.icpChipLine +
    (icp.who ? ROOM.icpWhoTextTop + frameworkPortraitTextHeight(icp.who, TYPE.icpWho, who) : 0) +
    (icp.personaLines.length
      ? ROOM.icpPersonasTop + icp.personaLines.reduce((sum, line) => sum + frameworkPortraitTextHeight(line, TYPE.icpPersona, who), 0)
      : 0);
  const column = (PAGE.contentWidth - who - ROOM.icpColumnGap - 2 * ROOM.icpGridColumnGap) / 3;
  const texts: string[] = [];
  if (icp.need) texts.push(icp.need);
  if (icp.value) texts.push(icp.value);
  if (icp.lead) texts.push(icp.lead);
  if (icp.cta) texts.push(icp.cta);
  if (icp.objectionText)
    texts.push(icp.objectionResponse ? `“${icp.objectionText}”${MKTG_PRINT_OBJECTION_DASH}${icp.objectionResponse}` : `“${icp.objectionText}”`);
  const fields = texts.map((text) => frameworkPortraitTextHeight(text, field, column));
  if (icp.channelsLabel || icp.proofRows.length > 0) {
    const proofs = icp.proofRows.reduce((sum, proof) => sum + frameworkPortraitTextHeight(`${proof.fact} ${proof.source}`, field, column), 0);
    fields.push(
      (icp.channelsLabel ? frameworkPortraitTextHeight(icp.channelsLabel, field, column) : 0) + (icp.proofRows.length ? ROOM.icpProofsTop + proofs : 0)
    );
  }
  const eyebrow = TYPE.icpEyebrow.size * TYPE.icpEyebrow.line + ROOM.icpFieldGap;
  let grid = 0;
  for (let row = 0; row < fields.length; row += 3) {
    grid += (row > 0 ? ROOM.icpGridRowGap : 0) + eyebrow + Math.max(...fields.slice(row, row + 3));
  }
  return ROOM.icpRow + Math.max(whoColumn, grid);
}

/** The room an ICP page's cards have: from the rows' top (under the long intro on the first page) to the footer rule, less the card's least room above it. */
export function frameworkPortraitIcpRoom(pageIndex: number): number {
  return TOPS.footer - ROOM.icpFooterRoom - (pageIndex === 1 ? TOPS.icpRowsFirst : TOPS.icpRows);
}

/** The texts of a profile card that may be cut when a lone card outruns its page at the tight measure, longest first. */
const ICP_CUT_FIELDS = ['who', 'need', 'value', 'lead', 'cta', 'objectionResponse'] as const;

/**
 * A lone profile that still outruns its page at the tight measure: its longest text cut at a sentence (then a word) in the
 * fit model's steps, again and again, until the card ends in the room. No stored record reaches this (the longest live card
 * is 533 px against 782 of room), but the bound holds for any.
 */
export function frameworkPortraitIcpIn(icp: FoundationMessagePrintIcp, room: number): FoundationMessagePrintIcp {
  let current = icp;
  for (let guard = 0; guard < FIT.maxCuts && frameworkPortraitIcpHeight(current, true) > room; guard++) {
    const field = ICP_CUT_FIELDS.filter((name) => current[name].length >= FIT.minCutLength).sort((a, b) => current[b].length - current[a].length)[0];
    if (!field) break;
    const text = mktgPortraitCutText(current[field], Math.floor(current[field].length * FIT.cutShare));
    if (text === current[field] || text.length >= current[field].length) break;
    current = { ...current, [field]: text };
  }
  return current;
}

/**
 * The profiles with ONE name-and-tags column width (the editor's rule, 7 Nov 2026: the fields' columns start at one x on
 * every profile page, a lone card included): the widest column any profile's tags grew to (`frameworkPortraitIcpWhoWidth`,
 * carried on each card as `whoWidth`) is set on every card, so the fields grid's left edge is the same on every row. A
 * card already at it is the same object.
 */
export function frameworkPortraitIcpsAligned(icps: readonly FoundationMessagePrintIcp[]): FoundationMessagePrintIcp[] {
  const width = Math.max(ROOM.icpWho, ...icps.map((icp) => icp.whoWidth));
  return icps.map((icp) => (icp.whoWidth === width ? icp : { ...icp, whoWidth: width }));
}

/**
 * The profiles paged in data order, two a page at most (the design), fewer where two measured cards would end past the
 * footer: a card never crosses the footer rule, so a profile that would moves whole to the next page (the harness's A4
 * finding: the last line crossed it). A card alone that outruns its page sets its fields at the tight measure, and past
 * that has its longest texts cut until it ends in the room (frameworkPortraitIcpIn). Every card takes the book's one
 * name-and-tags column width first (frameworkPortraitIcpsAligned), so the cards are measured as they print.
 */
export function frameworkPortraitIcpPages(icps: readonly FoundationMessagePrintIcp[]): FoundationMessagePrintIcpPageRows[] {
  const pages: FoundationMessagePrintIcpPageRows[] = [];
  for (const icp of frameworkPortraitIcpsAligned(icps)) {
    const height = frameworkPortraitIcpHeight(icp);
    const last = pages[pages.length - 1];
    if (last && !last.tight && last.icps.length < FOUNDATION_MESSAGE_PRINT_ICPS_PER_PAGE && last.height + height <= frameworkPortraitIcpRoom(pages.length)) {
      last.icps.push(icp);
      last.height += height;
      continue;
    }
    const room = frameworkPortraitIcpRoom(pages.length + 1);
    const tight = height > room;
    const fitted = tight ? frameworkPortraitIcpIn(icp, room) : icp;
    pages.push({ icps: [fitted], tight, cut: fitted !== icp, height: tight ? frameworkPortraitIcpHeight(fitted, true) : height });
  }
  return pages;
}

/** How many "Who it's for" cards a goal page's row holds at the board's narrowest card (ROOM.servedCardMin) with the row's gaps: four across the page. */
export function frameworkPortraitServedCount(width: number = PAGE.contentWidth): number {
  return Math.max(1, Math.floor((width + ROOM.servedGap) / (ROOM.servedCardMin + ROOM.servedGap)));
}

/** The "Needs" and "Ask them to" lines a served card prints: the lead words the template sets in bold, fitted with the text so a wrap counts them. */
const SERVED_LEADS = { need: 'Needs ', cta: 'Ask them to ' } as const;

/**
 * A goal page's "Who it's for" cards at ONE size across the row (the editor's S-a, 7 Nov 2026: never one card set larger than its
 * siblings, as the statement cards): each card's name and two lines fitted to the card together by the fit model (smaller first, then
 * cut at a sentence), then every card set at the smallest scale any of them needed, so the row reads at one size; a card already at
 * the floor keeps the cut the fit gave it. `cardWidth` is a card's text width and `cardRoom` the room its three lines share.
 */
export function frameworkPortraitServedCards(
  served: readonly Pick<FoundationMessagePrintIcp, 'id' | 'name' | 'need' | 'cta'>[],
  cardWidth: number,
  cardRoom: number
): FoundationMessagePrintServedCard[] {
  const para = (text: string, type: FoundationMessagePrintType) => ({ text, size: type.size, line: type.line, weight: type.weight });
  const blocks: MktgPortraitFitBlock[] = served.map((icp) => ({
    paras: [para(icp.name, TYPE.servedName), para(`${SERVED_LEADS.need}${icp.need}`, TYPE.servedLine), para(`${SERVED_LEADS.cta}${icp.cta}`, TYPE.servedLine)],
  }));
  const own = blocks.map((block) => mktgPortraitFitBlock(block, cardWidth, cardRoom));
  const rowScale = own.reduce((scale, fit) => Math.min(scale, fit.scale), 1);
  return served.map((icp, index) => {
    // A card that fit at a larger scale is set at the row's: the smaller block fits where the larger did, so the fit model returns it as it is.
    const block =
      own[index].scale === rowScale ? own[index].block : mktgPortraitFitBlock(mktgPortraitScaleBlock(blocks[index], rowScale), cardWidth, cardRoom).block;
    const [name, need, cta] = block.paras;
    const lead = (text: string, prefix: string): string => (text.startsWith(prefix) ? text.slice(prefix.length) : text);
    return {
      id: icp.id,
      name: { text: name.text, size: name.size },
      need: { text: lead(need.text, SERVED_LEADS.need), size: need.size },
      cta: { text: lead(cta.text, SERVED_LEADS.cta), size: cta.size },
    };
  });
}

/** The height the goals × profiles matrix takes under a lone card: its label, note, head row and one cell row per profile. */
export function frameworkPortraitIcpMatrixHeight(rows: number): number {
  return (
    ROOM.label +
    ROOM.matrixNoteTop +
    TYPE.matrixNote.size * TYPE.matrixNote.line +
    ROOM.matrixTableTop +
    ROOM.matrixHeadRow +
    2 * TYPE.matrixHead.size * TYPE.matrixHead.line +
    rows * (ROOM.matrixCellRow + TYPE.matrixCellText.size * TYPE.matrixCellText.line)
  );
}

/** The width a chip takes, px: its text in the grammar's capitals at `.pp-chip`'s size, plus its padding and border. */
export function frameworkPortraitChipWidth(text: string): number {
  return Math.ceil(text.trim().length * ROOM.chipSize * mktgPortraitCharEm({ caps: true })) + ROOM.chipPadding;
}

/**
 * The width of a profile's name-and-tags column, px: the board's 190, grown to hold the kind and goal tags on one line (they never
 * wrap, the editor's rule), to a cap that leaves the fields their three columns.
 */
export function frameworkPortraitIcpWhoWidth(chips: readonly string[]): number {
  const tags = chips.reduce((width, chip) => width + frameworkPortraitChipWidth(chip), 0) + Math.max(0, chips.length - 1) * ROOM.chipGap;
  return Math.min(ROOM.icpWhoMax, Math.max(ROOM.icpWho, tags));
}

/** The height of a facts table row: the tallest of its three cells at the `<colgroup>` widths (the source as the wrapping chip it prints as), with the row's padding and hairline. */
export function frameworkPortraitFactRowHeight(fact: FoundationMessagePrintFactRow, tight: boolean): number {
  const [factWidth, sourceWidth, usedWidth] = FRAMEWORK_PORTRAIT_FACT_COLUMNS.map((share) => (PAGE.contentWidth * share) / 100 - ROOM.factCellPadding);
  return (
    Math.max(
      frameworkPortraitTextHeight(fact.fact, TYPE.fact, factWidth),
      frameworkPortraitChipHeight(fact.source, sourceWidth),
      frameworkPortraitTextHeight(fact.usedBy, TYPE.fact, usedWidth)
    ) + (tight ? ROOM.factRowTight : ROOM.factRow)
  );
}

/** Whether a printed source label is LFX's (the project record, LFX Insights), whose figures the "as of" date dates. */
export function frameworkPortraitLfxSourced(source: string): boolean {
  return /\bLFX\b/.test(source);
}

/** The rows of tiles a count takes (each FRAMEWORK_PORTRAIT_NUMBER_TILE.height high). */
function tileRows(tiles: readonly FoundationMessagePrintNumberTile[]): number {
  return Math.ceil(tiles.reduce((sum, tile) => sum + 1 / tile.share, 0) - 1e-9);
}

/**
 * The key numbers pages the data needs, laid out: page 1 with the intro and the tiles (when the count allows them) or
 * the start of the key numbers table; more pages while table rows remain; the facts table on the last page in the room
 * left (on a page of its own when none is left), cut by the rule. At least one page, even with no figure.
 */
export function frameworkPortraitNumbersPages(view: FoundationMessagePrintView): FoundationMessagePrintNumbersPage[] {
  const tile = FRAMEWORK_PORTRAIT_NUMBER_TILE;
  const tops = FRAMEWORK_PORTRAIT_TOPS;
  const date = view.dateReadLabel;
  // The "as of" sentence is the LFX figures': it prints only when a figure on these pages (a key number, a fact) is LFX-sourced (editor S-c).
  const lfxFigures = [...view.numbers, ...view.facts].some((row) => frameworkPortraitLfxSourced(row.source));
  const intro = `The figures the framework leans on, with where each came from.${date && lfxFigures ? ` LFX figures are as of ${date}.` : ''}`;
  const tiles = frameworkPortraitNumberTiles(view.numbers);
  const tableRows = tiles.length ? [] : [...view.numbers];
  const noFacts: FoundationMessagePrintCutList<FoundationMessagePrintFactRow> = { rows: [], cut: 0, tight: false, note: '' };
  const pages: FoundationMessagePrintNumbersPage[] = [];
  // Page 1's content starts at the tiles' top; the tiles, when any, leave the facts their gap under the rows.
  let cursor: number = tile.top;
  if (tiles.length) {
    const rows = tileRows(tiles);
    cursor = tile.top + rows * tile.height + Math.max(0, rows - 1) * tile.gap + tile.tableGap;
  }
  let remaining = tableRows;
  for (;;) {
    const index = pages.length + 1;
    const numbersTop = index === 1 ? tile.top : tops.numbersContinued;
    if (index > 1) cursor = numbersTop;
    const page: FoundationMessagePrintNumbersPage = {
      index,
      intro: index === 1 ? intro : '',
      tiles: index === 1 ? tiles : [],
      numbersTable: [],
      numbersTop,
      factsTop: null,
      facts: noFacts,
    };
    if (remaining.length) {
      // The key numbers table: whole rows down to the footer, the rest on the next page; never cut, save a row taller than a
      // whole page, cut inside it. A fresh page always keeps at least one row (K's paginate rule), so the loop moves on.
      let used = cursor + ROOM.label + ROOM.tableHead;
      const kept: FoundationMessageNumberRow[] = [];
      for (const row of remaining) {
        const height = numbersRowHeight(row, false);
        if (kept.length > 0 && used + height > tops.footer) break;
        // A first row taller than the page's whole room is cut in its cells to end inside it (frameworkPortraitNumbersRowIn).
        const fitted = frameworkPortraitNumbersRowIn(row, tops.footer - used);
        used += numbersRowHeight(fitted, false);
        kept.push(fitted);
      }
      page.numbersTable = kept;
      remaining = remaining.slice(kept.length);
      cursor = used + tile.tableGap;
      if (remaining.length) {
        pages.push(page);
        continue;
      }
    }
    // The facts table, in the room left on this page: at least its head, one tight row and the cut note's room, else on a page of its own.
    const factsRoom = tops.footer - cursor - ROOM.label - ROOM.tableHead;
    const firstRow = view.facts[0] ? frameworkPortraitFactRowHeight(view.facts[0], true) + frameworkPortraitCutNoteHeight() : 0;
    if (view.facts.length && factsRoom < firstRow && (page.numbersTable.length || page.tiles.length)) {
      pages.push(page);
      cursor = tops.numbersContinued;
      pages.push({
        index: index + 1,
        intro: '',
        tiles: [],
        numbersTable: [],
        numbersTop: tops.numbersContinued,
        factsTop: tops.numbersContinued,
        facts: frameworkPortraitCutList(
          view.facts,
          tops.footer - tops.numbersContinued - ROOM.label - ROOM.tableHead,
          (fact) => frameworkPortraitFactRowHeight(fact, false),
          (fact) => frameworkPortraitFactRowHeight(fact, true)
        ),
      });
      return pages;
    }
    // No fact (a record whose goals state no proof): no "Figures and their sources" heading over an empty table.
    page.factsTop = view.facts.length ? cursor : null;
    page.facts = frameworkPortraitCutList(
      view.facts,
      factsRoom,
      (fact) => frameworkPortraitFactRowHeight(fact, false),
      (fact) => frameworkPortraitFactRowHeight(fact, true)
    );
    pages.push(page);
    return pages;
  }
}
