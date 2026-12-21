// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { TemplateRef } from '@angular/core';

/** A tab in the uikit underline tabs. */
export interface UiTabItem {
  /** Stable value written to the tabs' selected value when this tab is chosen. */
  value: string;
  /** Visible tab label. */
  label: string;
  /** Optional count shown after the label. */
  count?: number;
  /** Text the collapsed select's trigger shows instead of the label and count while this tab is chosen, such as `All types`. */
  selectLabel?: string;
  /** Spoken form of the count, announced as "label, countLabel" (for example `102 meetings`). Use it when the bare number is not enough. */
  countLabel?: string;
  /** Shows the count in an accent pill, for a count that asks for attention (such as votes awaiting the viewer's ballot). Also shown in the collapsed select. */
  highlightCount?: boolean;
  /** Font Awesome class string for an icon before the label, 14px (13px in small default tabs), for example `fa-brands fa-github`. */
  icon?: string;
  /** Colour role of a 7px dot before the label, such as a group type's colour. Also shown in the collapsed select. */
  dotTone?: UiTone;
  /** Greys the tab out and blocks selection. Arrow keys, Home and End still move focus onto it so its reason tooltip opens; it stays out of the initial tab stop. */
  disabled?: boolean;
  /** Tooltip explaining why a disabled tab is unavailable. Shown on hover; ignored while the tab is enabled. */
  disabledReason?: string;
}

/** Two-step density shared by the uikit tabs and collapse, and extended by `UiNoteSize`: `default`, or `small` for dense places. */
export type UiDensitySize = 'default' | 'small';

/** Size of a uikit note: the shared density, or `tiny` (24px, 12px text) inside rows, cards and data blocks. */
export type UiNoteSize = UiDensitySize | 'tiny';

/** Size of uikit tabs: `default` is 14px, `small` is 13px with tighter bottom padding. The secondary variant ignores it. */
export type UiTabsSize = UiDensitySize;

/** Look of uikit tabs: `default` is an underline on a rule, `secondary` is 32px pills. */
export type UiTabsVariant = 'default' | 'secondary';

/** Height of a uikit form control: `tiny` 24px, `small` 32px, `medium` 40px. Shared by the switch and text input. */
export type UiControlSize = 'tiny' | 'small' | 'medium';

/** The six colour roles of the LFX UI Library. */
export type UiTone = 'neutral' | 'accent' | 'feature' | 'warning' | 'danger' | 'success';

/** Colour role of a uikit badge and its status dot. `neutral` is the default. */
export type UiBadgeTone = UiTone;

/** Look of a uikit badge: the role's `subtle` fill, its `solid` fill, the neutral `outline` ring, or the `line` form: the role's solid colour as text and a ring on a transparent fill. */
export type UiBadgeVariant = 'subtle' | 'solid' | 'outline' | 'line';

/** Height of a uikit badge and chip: `sm` is 20px with 11px text, `md` is 24px with 12px text. */
export type UiBadgeSize = 'sm' | 'md';

/** A uikit gauge ring's geometry in its 100-unit viewBox: radius, stroke width, circumference and arc ends. */
export interface UiGaugeGeometry {
  radius: number;
  stroke: number;
  circumference: number;
  linecap: 'round' | 'butt';
}

/** Look of a uikit chip: the badge's `subtle` role fill, or the neutral `outline` ring. */
export type UiChipVariant = 'subtle' | 'outline';

/** Colour role that tints a uikit avatar. `neutral` is the default: an accent-200 fill with accent-800 text. */
export type UiAvatarTone = UiTone;

/** A person, organization or bot shown in a uikit avatar group. */
export interface UiAvatarItem {
  /** The literal name. Becomes the avatar's accessible name and its initials. */
  name: string;
  /** Photo URL. When it is missing or fails to load, the initials show instead. */
  src?: string;
  /** Colour role that tints the initials circle, to tell people apart in dense lists. */
  tone?: UiAvatarTone;
}

/** Shape of a uikit avatar: `circle` for people, `rounded` for entities, `logo` for the bordered company logo box. */
export type UiAvatarShape = 'circle' | 'rounded' | 'logo';

/** Weight of a uikit avatar's initials. */
export type UiAvatarInitialsWeight = 'medium' | 'semibold';

/** One numbered page button of a uikit pagination. */
export interface UiPaginationPage {
  /** Zero-based page index. */
  index: number;
  /** The one-based number shown on the button. */
  label: string;
  /** Accessible name, such as `Page 3`. */
  ariaLabel: string;
  /** A round button for up to three digits; a pill for longer page numbers. */
  round: boolean;
  /** Secondary for the current page, tertiary for the others. */
  variant: UiButtonVariant;
  /** `page` on the current page, for `aria-current`. */
  ariaCurrent: 'page' | null;
}

/** A status pinned to the top right of a uikit avatar, such as an RSVP answer or attendance. */
export interface UiAvatarStatus {
  /** Font Awesome class string for the glyph, such as `fa-solid fa-check`. */
  icon: string;
  /** Colour role of the circle. The glyph is white, or neutral-900 on `warning` for contrast. */
  tone: UiTone;
  /** What the status means, such as `RSVP: Yes`. It is the tooltip and is added to the avatar's accessible name. */
  label: string;
}

/** Options for `UiModalService.open`. Every field is optional. */
export interface UiModalConfig<D = unknown> {
  /** Passed to the modal content, which reads it with the CDK `DIALOG_DATA` token. */
  data?: D;
  /** `alertdialog` for confirmations that need an answer, such as deleting something. Defaults to `dialog`. */
  role?: 'dialog' | 'alertdialog';
  /** Close when the user clicks the dimmed backdrop. Defaults to `true`. */
  closeOnBackdropClick?: boolean;
  /** Close when the user presses Escape. Defaults to `true`. */
  closeOnEscape?: boolean;
  /** Describe the dialog by its subtitle, so a screen reader reads the consequence when it opens. Set it only when the layout has a subtitle. */
  describedBy?: boolean;
  /** Element that gets focus on open: `first-tabbable` (default), `first-heading`, `dialog`, or a CSS selector such as `[data-autofocus]`. */
  autoFocus?: string;
}

/** Edge of the window a uikit drawer is anchored to. */
export type UiDrawerSide = 'left' | 'right';

/** Width preset of a uikit drawer: `default` is 560px (or `width`), `wide` is 75vw and at least 560px. */
export type UiDrawerSize = 'default' | 'wide';

/** Options for `UiDrawerService.open`. Every field is optional. Takes the modal options, except `role`: a drawer is always a `dialog`. */
export interface UiDrawerConfig<D = unknown> extends Omit<UiModalConfig<D>, 'role'> {
  /** Edge the drawer slides in from. Defaults to `right`. */
  side?: UiDrawerSide;
  /** Width preset. Defaults to `default`. */
  size?: UiDrawerSize;
  /** Custom width in px for the `default` size, in place of 560. It never exceeds the window less its 8px insets. */
  width?: number;
  /** Same as the layout's `bare` input: no header or footer, and the content fills an unpadded scrolling body. Don't project the header or footer slots. Defaults to `false`. */
  bare?: boolean;
  /**
   * Asked before the user dismisses the drawer with Escape, a backdrop click or the close button; return `false` to keep it open,
   * for example while a form has unsaved changes. It may return a promise, such as the answer of a confirm modal. A promise that
   * never settles blocks dismissal until `ref.close()`. A throw or a rejection is logged and keeps the drawer open.
   * `DialogRef.close()` does not ask: call it once the work is saved or discarded.
   */
  canClose?: () => boolean | Promise<boolean>;
}

/** One day button in a uikit calendar month grid. */
export interface UiCalendarDay {
  /** Local `YYYY-MM-DD` key. Stable per date. */
  key: string;
  /** The date at local midnight. */
  date: Date;
  /** Day of the month, shown on the button. */
  number: number;
  /** Full spoken date, such as "Monday, October 12, 2026". */
  label: string;
  /** True when the day belongs to the previous or next month. */
  outside: boolean;
  /** True for today. Read when the grid rebuilds, so it updates on the next change, not live at midnight. */
  today: boolean;
  /** True for the selected date. */
  selected: boolean;
  /** True when the consumer's disabled rule rejects the date. */
  disabled: boolean;
  /** Tailwind classes for the day button, covering today, selected, unavailable and form-disabled states. */
  classes: string;
}

/** One row of seven days in a uikit calendar month grid. */
export interface UiCalendarWeek {
  /** Key of the week's first day. Stable per week. */
  key: string;
  /** The seven days, in display order. */
  days: UiCalendarDay[];
}

/** Which side of its host a uikit tooltip prefers. */
export type UiTooltipSide = 'top' | 'right' | 'bottom' | 'left';

/** One "label value" pair in a uikit tooltip that lists counts, with an optional colour dot. */
export interface UiTooltipItem {
  label: string;
  value: string;
  /** Background class of the dot before the label, such as `bg-blue-500`; no dot when absent. */
  dotClass?: string;
}

/** Size of a uikit toggle: `default` 28x16, `medium` 36x20 or `large` 44x24. */
export type UiToggleSize = 'default' | 'medium' | 'large';

/** Colour of a uikit toggle when on. `warning` and `danger` flag settings with consequences. */
export type UiToggleTone = 'accent' | 'warning' | 'danger';

/** Side of a uikit toggle its label sits on: `end` after the switch, or `start` before it with the switch at the row's end. */
export type UiToggleLabelPosition = 'start' | 'end';

/** Size of the uikit loading dots: 4, 5 or 7px dots. */
export type UiLoadingDotsSize = 'sm' | 'md' | 'lg';

/** Height of a uikit text input: `tiny` 24px, `small` 32px, `medium` 40px. Pair it with the `tiny`, `default` or `large` button. */
export type UiInputSize = UiControlSize;

/** Native `type` of a uikit text input. There is no `number`: it would hand forms a string. Use `text` with the input's `inputmode` instead. */
export type UiInputType = 'text' | 'email' | 'url' | 'tel' | 'password' | 'search';

/** Virtual keyboard hint of a uikit text input, the native `inputmode` values. */
export type UiInputMode = 'none' | 'text' | 'tel' | 'url' | 'email' | 'numeric' | 'decimal' | 'search';

/** Makes a `lfx-ui-input` the combobox of a listbox drawn beside it, so focus stays in the field while arrows move the highlight. */
export interface UiInputCombobox {
  /** The listbox's id. */
  controls: string;
  /** Whether the listbox shows. */
  expanded: boolean;
  /** The highlighted option's id, or `null` when none is. */
  activeDescendant: string | null;
}

/** Scroll axis of the uikit scroller: a snapping rail, a fading list, or a free two-axis pane. */
export type UiScrollerDirection = 'horizontal' | 'vertical' | 'both';

/** Colour role of a uikit project banner: `default` for a mode that is on, `gray` for a routine notice. */
export type UiProjectBannerVariant = 'default' | 'success' | 'warning' | 'error' | 'gray';

/** Horizontal alignment of a uikit table column. `end` right-aligns numbers and uses tabular figures. */
export type UiTableAlign = 'start' | 'end';

/** Direction a uikit table is sorted in. */
export type UiTableSortDirection = 'asc' | 'desc';

/** A column of the uikit table. */
export interface UiTableColumn {
  /** Row field this column shows. Also the key of the column's custom cell template and of its sort state. */
  key: string;
  /** Header text. */
  header: string;
  /** `end` for numbers. Defaults to `start`. The header follows the column. */
  align?: UiTableAlign;
  /** Shows the cells in the secondary text colour. */
  muted?: boolean;
  /** Turns the header into a button that asks for the table to be sorted by this column. */
  sortable?: boolean;
  /** Preferred CSS width of the column, such as `120px`, so action columns line up across tables. Cells wider than it still widen the column. */
  width?: string;
  /** CSS minimum width of the column, such as `150px`. */
  minWidth?: string;
}

/** The column and direction a uikit table is sorted by. */
export interface UiTableSort {
  /** Key of the sorted column. */
  key: string;
  /** Sort direction. */
  direction: UiTableSortDirection;
}

/** What a custom uikit table cell template receives: the row as the implicit value and the column as `column`. */
export interface UiTableCellContext {
  /** The row object. */
  $implicit: Record<string, unknown>;
  /** The column this cell belongs to. */
  column: UiTableColumn;
}

/** Everything the uikit table template needs for one column, derived once from the columns, sort and interactive state. */
export interface UiTableColumnView {
  /** The column definition. */
  column: UiTableColumn;
  /** Classes of the header cell. */
  headClasses: string;
  /** Classes of the body cells. */
  bodyClasses: string;
  /** Classes of the footer cell. */
  footClasses: string;
  /** `aria-sort` of the header cell: set only on the sorted column. */
  ariaSort: 'ascending' | 'descending' | null;
  /** Custom body cell template for this column, if the page projected one. */
  template: TemplateRef<UiTableCellContext> | null;
  /** Font Awesome classes of the sort arrow of a sortable header. */
  sortIcon: string;
}

/** Size of a uikit collapse group: `default` has 20px headings, `small` 14px headings and tighter padding. */
export type UiCollapseSize = UiDensitySize;

/** Visual style of a uikit button. `primary` is the accent fill; `secondary` and `tertiary` are neutral; `danger` is for destructive actions; `recording` is the green recording action. */
export type UiButtonVariant = 'primary' | 'secondary' | 'secondary-accent' | 'tertiary' | 'tertiary-accent' | 'danger' | 'danger-tertiary' | 'recording';

/** Size of a uikit button: `tiny` 24px, `small` 28px, `default` 32px or `large` 40px tall. */
export type UiButtonSize = 'tiny' | 'small' | 'default' | 'large';

/** Which trigger edge a uikit menu lines up with: `start` extends toward the end, `end` extends back toward the start. */
export type UiMenuAlign = 'start' | 'end';

/** Which host edge a uikit popover lines up with; `center` centers it under the host. */
export type UiPopoverAlign = UiMenuAlign | 'center';

/** Size of a uikit switch (segmented control): `tiny` 24px, `small` 32px or `medium` 40px tall. */
export type UiSwitchSize = UiControlSize;

/** Whether a uikit choicebox group picks one tile (`radio`) or any number of tiles (`checkbox`). A group never mixes the two. */
export type UiChoiceboxType = 'radio' | 'checkbox';

/** Number of equal columns in a uikit choicebox group. */
export type UiChoiceboxColumns = 1 | 2 | 3 | 4;

/** Fill of a uikit choicebox's icon chip once the tile is chosen; the chip is neutral until then. */
export type UiChoiceboxIconTone = 'accent' | 'success' | 'warning' | 'danger' | 'feature' | 'neutral';

/** Shape of a uikit choicebox's icon chip: `round`, or a `square` tile with 8px corners. */
export type UiChoiceboxIconShape = 'round' | 'square';

/** `row` puts the chip beside the text; `stacked` puts it above the text, with the control in the top-right corner. */
export type UiChoiceboxLayout = 'row' | 'stacked';

/** Which side of a uikit choicebox tile holds its radio or checkbox. */
export type UiChoiceboxControlPosition = 'start' | 'end';

/** Heading level (`aria-level`) of a uikit component's title, such as the collapse triggers and the empty state title. */
export type UiHeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

/** Colour and urgency of a uikit toast. `error` announces assertively and stays until closed; `dark` is a short confirmation with a check. */
export type UiToastVariant = 'default' | 'success' | 'warning' | 'error' | 'dark';

/** Where `UiToastService` stacks a toast: the bottom-right corner or the bottom centre of the window. */
export type UiToastPosition = 'bottom-right' | 'bottom-center';

/** An action button on a uikit toast, such as Undo. Running it dismisses the toast. */
export interface UiToastAction {
  /** Button text, in Title Case. */
  label: string;
  /** Called when the button is pressed. */
  run: () => void;
  /** Gives the button the accent fill. Only honoured on the `default` variant; on coloured toasts every action is a quiet text button. */
  primary?: boolean;
}

/** What `UiToastService.show` needs to put a toast on screen. */
export interface UiToastConfig {
  /** The message: a short sentence about something that just happened, or the title when there is a `description`. */
  message: string;
  /** A second, quieter line under the message. */
  description?: string;
  /** Lets a short message keep to one line past the toast's 420px maximum width; it still wraps in a window too narrow for it. */
  wide?: boolean;
  /** Defaults to `default`. */
  variant?: UiToastVariant;
  /** Defaults to `bottom-center` for `dark` and `bottom-right` for every other variant. */
  position?: UiToastPosition;
  /** Up to two action buttons; any more are ignored. */
  actions?: UiToastAction[];
  /** Milliseconds before the toast dismisses itself. Defaults to 5000, 3000 for `dark`, 8000 with actions, and never for `error`. */
  duration?: number;
  /** Keeps the toast out of Datadog Session Replay (`data-dd-privacy="mask"`). Set it when the text names people. */
  mask?: boolean;
}

/** A toast in the stack, as `UiToastService` holds it. */
export interface UiToastItem extends UiToastConfig {
  /** Unique id, used to dismiss the toast. */
  id: string;
}

/** Handle returned by `UiToastService.show`. */
export interface UiToastRef {
  /** The toast's unique id. */
  id: string;
  /** Removes the toast now. Does nothing if it is already gone. */
  dismiss(): void;
}

/** One choice of a uikit list. Select, combobox and multi-select share it: they differ in how they pick, not in what they pick from. The CDK key manager reads `disabled`. */
export interface UiOption {
  /** DOM id of the option row. The list points `aria-activedescendant` at it. */
  readonly id: string;
  /** Stable identifier written to the form control and the `value` model. Unique within the list. */
  readonly value: string;
  /** Plain text of the choice: shown in the trigger once picked and matched by type-ahead, whatever rich content the row holds. */
  readonly label: string;
  /** The option stays visible but cannot be picked, and the keyboard skips it. */
  readonly disabled: boolean;
  /** Font Awesome class string for a leading icon, e.g. `fa-light fa-globe`. Empty when the option has none. */
  readonly icon: string;
}

/** A plain option label split around the part a filtering list emphasises. `match` is empty when nothing is emphasised. */
export interface UiOptionLabelParts {
  /** Text before the emphasised part, or the whole label when nothing is emphasised. */
  before: string;
  /** The emphasised part, such as the text typed in a combobox. */
  match: string;
  /** Text after the emphasised part. */
  after: string;
}

/** What a custom uikit select value template receives: the picked option as the implicit value. */
export interface UiSelectValueContext {
  /** The picked option. */
  $implicit: UiOption;
}

/** Visual style of a uikit split button: the accent `primary`, the neutral `secondary` or the green `recording`. A split button is never destructive. */
export type UiSplitButtonVariant = 'primary' | 'secondary' | 'recording';

/** One command in a uikit command menu: a place to go or an action to run. */
export interface UiCommandItem {
  /** Stable identifier, unique within the menu. The chosen item is handed back whole, so match on this. */
  value: string;
  /** What the row says and what typing matches, such as "Create Committee". */
  label: string;
  /** Font Awesome class string for a leading icon, e.g. `fa-light fa-users`. */
  icon?: string;
  /** Shortcut hint at the end of the row, one entry per key, such as `['⌘', 'M']`. A hint only; wire the shortcut yourself. */
  shortcut?: string[];
  /** Extra words that typing matches but the row does not show, such as "meeting" for "Schedule Meeting". */
  keywords?: string[];
  /** The row stays visible but cannot be chosen, and the keyboard skips it. */
  disabled?: boolean;
}

/** A titled run of commands in a uikit command menu. Groups with no matching command are hidden while the user types. */
export interface UiCommandGroup {
  /** Small heading above the group, such as "Projects". */
  label: string;
  /** The commands in the group, in display order. */
  items: UiCommandItem[];
}

/** What `UiCommandMenuService.open` needs to show a command menu. */
export interface UiCommandMenuConfig {
  /** The commands, grouped. */
  groups: UiCommandGroup[];
  /** Accessible name of the dialog, read when it opens. Defaults to "Command menu". */
  label?: string;
  /** Placeholder of the search field. */
  placeholder?: string;
}

/** A command row of the uikit command menu with the ids and position its template needs. */
export interface UiCommandItemView {
  /** The command. */
  item: UiCommandItem;
  /** DOM id of the row, the target of `aria-activedescendant`. */
  id: string;
  /** Position among all visible commands, across groups. */
  index: number;
}

/** A group of the uikit command menu after filtering. */
export interface UiCommandGroupView {
  /** DOM id of the group heading, which names the group. */
  id: string;
  /** Heading text. */
  label: string;
  /** The commands that match the search. */
  items: UiCommandItemView[];
}

/** Anything that can take focus, such as an element or an `lfx-ui-button`. */
export interface UiFocusable {
  /** Moves focus to it. */
  focus(): void;
}

/** Padding of a uikit popover panel: the default 16px, or none for content that runs edge to edge. */
export type UiPopoverPadding = 'default' | 'none';

/** Which side of its host a uikit hover card prefers; it flips to the other when it does not fit. */
export type UiHoverCardSide = 'top' | 'bottom';

/** Size of a uikit empty state: `default` for pages and lists, `small` for cards, side panels and popovers. */
export type UiEmptyStateSize = 'default' | 'small';

/** What a uikit popover passes to its template: `<ng-template let-close="close">` closes the popover from inside, such as a Done button. */
export interface UiPopoverContext {
  /** Closes the popover and returns focus to the trigger. */
  close: () => void;
}
