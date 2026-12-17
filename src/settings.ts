"use strict";

import powerbi from "powerbi-visuals-api";

import { formattingSettings } from "powerbi-visuals-utils-formattingmodel";
import FormattingSettingsCard = formattingSettings.SimpleCard;
import FormattingSettingsSlice = formattingSettings.Slice;
import FormattingSettingsModel = formattingSettings.Model;

import { BackgroundSettings } from "./shared/backgroundSettings";
import { CodexThemeSettings } from "./shared/codexThemeSettings";
import { TitleSettings } from "./shared/titleSettings";
import { LicenceSettings } from "./shared/licenceSettings";
import { BorderSettings } from "./shared/borderSettings";
import { CardSignatureSettings } from "./shared/cardSignatureSettings";
import { textAlignFor, makeFontControl } from "./shared/textFormatting";
import { groupFromCard, groupFromSlices, PaneCard } from "./paneLayout";

// TitleSettings + alignment helpers live in _shared/formatting/ (D-13,
// D-14 — frozen v2 standard from Plan 10). Re-exported so visual.ts can
// import them from "./settings" (stable import path, mirrors pbiKpiCard).
export { TitleSettings, textAlignFor };

const ConstantOrRule = powerbi.VisualEnumerationInstanceKinds.ConstantOrRule;

// Matches the pre-existing @font-stack in style/visual.less so the new
// font-family defaults render pixel-identical on old saved reports (D-06).
const FONT_STACK = "Segoe UI, Tahoma, Geneva, Verdana, sans-serif";

export class SlicerBarSettings extends FormattingSettingsCard {
    name = "slicerBar";
    displayName = "Slicer Bar";

    // backgroundColor + borderColor slices RETIRED from the pane (Neil live-QA
    // 2026-07-16): the shared Background and Border cards supersede both — two
    // pickers for the same surface is exactly the "duplicate knobs" audit gap
    // (feedback_pbi_border_card_not_uniform_across_suite). Capability
    // properties stay DECLARED (GUID-locked schema, additive-only); dropdown
    // panel/trigger outlines now key off the theme surface token instead.
    labelColor = new formattingSettings.ColorPicker({
        name: "labelColor",
        displayName: "Label colour",
        value: { value: "#5e5d5a" },
        instanceKind: ConstantOrRule
    });
    // Section label text (TEXT-01) — FontControl composite via the shared
    // makeFontControl helper. The bundle's fontSize slice is named
    // "labelFontSize", deliberately matching the PRE-EXISTING capability
    // property (D-06/D-07: additive-only, no schema rename) so old saved
    // font-size values load into the composite unchanged; family/bold/
    // italic/underline are NEW sibling properties. Bold defaults true —
    // .osb-slicer-label carries a pre-existing hardcoded font-weight:600
    // (semibold-or-bolder maps to Bold-default-true per the suite's
    // weightFor idiom; bold-off explicitly renders normal weight).
    // Alignment omitted — the bar is a flex row, label position is
    // layout-determined (matches 01-11/01-12/01-13 precedent).
    private labelFontBundle = makeFontControl("label", { fontFamily: FONT_STACK, fontSize: 11, bold: true });
    labelFontFamily = this.labelFontBundle.fontFamily;
    labelFontSize = this.labelFontBundle.fontSize;
    labelBold = this.labelFontBundle.bold;
    labelItalic = this.labelFontBundle.italic;
    labelUnderline = this.labelFontBundle.underline;
    labelFont = this.labelFontBundle.control;
    // v2 default flip (LOOK-05, D-16): the declared default moves from the
    // old filled-pill purple (#130064) to the brand cyan accent token
    // (dark-theme reference value, matches the suite's other static-hex
    // picker defaults) — under v2 this colour now drives the SELECTED
    // chip's border + glow (no solid fill), so an untouched report renders
    // the suite-wide cyan "selected" ring. A user who overrides this
    // picker still gets their own colour as the ring/glow tint (D-16).
    chipColor = new formattingSettings.ColorPicker({
        name: "chipColor",
        displayName: "Selected chip",
        value: { value: "#00d9ff" },
        instanceKind: ConstantOrRule
    });
    // Per-region transparency (D-05) sibling to the existing Selected chip
    // colour above — applied to the selected-chip fill in BOTH the compact
    // chip button and the dropdown panel's selected item (same underlying
    // colour, two render sites). Default 0 (opaque): the selected chip is
    // ALWAYS painted a solid colour today, never "unpainted" (T-07-02:
    // selection affordance must stay legible — dedicated layer, not
    // whole-root opacity).
    chipTransparency = new formattingSettings.Slider({
        name: "chipTransparency",
        displayName: "Selected Chip Transparency",
        description: "Transparency applied to the selected-chip fill colour",
        value: 0,
        options: {
            minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 },
            maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 100 }
        }
    });
    // v2 default flip (LOOK-05, D-16): declared default moves from white
    // (the old on-fill text colour) to the same brand cyan accent token as
    // chipColor above — under v2 the selected chip has no fill, so its
    // text now matches the ring colour by default; still independently
    // overridable (D-16).
    chipTextColor = new formattingSettings.ColorPicker({
        name: "chipTextColor",
        displayName: "Selected chip text",
        value: { value: "#00d9ff" },
        instanceKind: ConstantOrRule
    });
    // Chip/item/trigger text (TEXT-01) — all-new FontControl composite
    // (distinct "chip" prefix, every property NEW/additive) governing the
    // chip buttons, dropdown triggers and dropdown-panel items. Bold
    // defaults false — the dominant surface (.osb-period-chip) carries a
    // pre-existing hardcoded font-weight:500 (below the semibold
    // threshold); bold-off renders each surface's OWN pre-existing weight
    // (chip 500, trigger 400, dropdown item 600) via the weightFor idiom
    // so old saved reports render pixel-identical (D-06). Font size
    // defaults to the pre-existing 11px CSS on all three surfaces.
    // Alignment omitted — flex-row layout-determined.
    private chipFontBundle = makeFontControl("chip", { fontFamily: FONT_STACK, fontSize: 11 });
    chipFontFamily = this.chipFontBundle.fontFamily;
    chipFontSize = this.chipFontBundle.fontSize;
    chipBold = this.chipFontBundle.bold;
    chipItalic = this.chipFontBundle.italic;
    chipUnderline = this.chipFontBundle.underline;
    chipFont = this.chipFontBundle.control;
    defaultDisplayMode = new formattingSettings.ItemDropdown({
        name: "defaultDisplayMode",
        displayName: "Default display mode",
        items: [
            { displayName: "Auto", value: "auto" },
            { displayName: "Chips", value: "chips" },
            { displayName: "Dropdown", value: "dropdown" },
        ],
        value: { displayName: "Auto", value: "auto" },
    });
    defaultSelectionMode = new formattingSettings.ItemDropdown({
        name: "defaultSelectionMode",
        displayName: "Default selection mode",
        items: [
            { displayName: "Single", value: "single" },
            { displayName: "Multi", value: "multi" },
        ],
        value: { displayName: "Single", value: "single" },
    });
    maxVisibleChips = new formattingSettings.NumUpDown({
        name: "maxVisibleChips",
        displayName: "Max visible chips",
        value: 8,
    });
    maxVisibleSections = new formattingSettings.NumUpDown({
        name: "maxVisibleSections",
        displayName: "Max visible sections",
        value: 10,
    });
    fanDirection = new formattingSettings.ItemDropdown({
        name: "fanDirection",
        displayName: "Dropdown direction",
        items: [
            { displayName: "Auto", value: "auto" },
            { displayName: "Fan Right", value: "right" },
            { displayName: "Fan Left", value: "left" },
            { displayName: "Fan Up", value: "up" },
            { displayName: "Fan Down", value: "down" },
        ],
        value: { displayName: "Auto", value: "auto" },
    });
    // Title placement: when on, the visual's Title renders as the first item
    // INSIDE the slicer bar row (inline with the chips) rather than as a
    // separate row above it. Default off = pre-existing above-the-bar layout.
    titleInline = new formattingSettings.ToggleSwitch({
        name: "titleInline",
        displayName: "Title inline with bar",
        value: false,
    });
    // Bar alignment (#1191). Auto keeps the pre-1.1.1.19 rule: left, or right
    // when Dropdown direction is Fan Left.
    barAlignHorizontal = new formattingSettings.ItemDropdown({
        name: "barAlignHorizontal",
        displayName: "Horizontal alignment",
        items: [
            { displayName: "Auto", value: "auto" },
            { displayName: "Left", value: "left" },
            { displayName: "Centre", value: "center" },
            { displayName: "Right", value: "right" },
        ],
        value: { displayName: "Auto", value: "auto" },
    });
    // Default Top: 1.1.1.9 to 1.1.1.18 render the bar at the top of the tile
    // (measured #1191 G1), so Top keeps every saved report where it is.
    barAlignVertical = new formattingSettings.ItemDropdown({
        name: "barAlignVertical",
        displayName: "Vertical alignment",
        items: [
            { displayName: "Top", value: "top" },
            { displayName: "Middle", value: "middle" },
            { displayName: "Bottom", value: "bottom" },
        ],
        value: { displayName: "Top", value: "top" },
    });
    // One row (default) = every section on the bar's single row, as before.
    sectionLayout = new formattingSettings.ItemDropdown({
        name: "sectionLayout",
        displayName: "Section layout",
        items: [
            { displayName: "One row", value: "row" },
            { displayName: "Rows", value: "stacked" },
        ],
        value: { displayName: "One row", value: "row" },
    });
    // Rows (1.1.1.24, Neil): sections fill a grid of this many rows, left to
    // right then down, so 4 sections in 2 rows read as 2 x 2.
    sectionRows = new formattingSettings.NumUpDown({
        name: "sectionRows",
        displayName: "Number of rows",
        value: 2,
        options: {
            minValue: { type: powerbi.visuals.ValidatorType.Min, value: 1 },
            maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 10 },
        },
    });

    slices: FormattingSettingsSlice[] = [
        this.labelColor,
        this.labelFont,
        this.chipColor,
        this.chipTransparency,
        this.chipTextColor,
        this.chipFont,
        this.defaultDisplayMode,
        this.defaultSelectionMode,
        this.maxVisibleChips,
        this.maxVisibleSections,
        this.fanDirection,
        this.titleInline,
        this.barAlignHorizontal,
        this.barAlignVertical,
        this.sectionLayout,
        this.sectionRows,
    ];
}

/** Pane wording for the Fields well (#1186). One source for the card and its groups. */
export const FIELDS_MODE_RULE =
    "Each column in Fields becomes its own section and filters that column directly. " +
    "If Category or Label is bound, the visual uses Advanced mode (driven by a configuration table) and ignores Fields. " +
    "Sync slicers is not supported: Power BI disables it for a custom slicer bound to more than one field.";
export const FIELDS_IGNORED_REASON =
    "Advanced mode is on because Category or Label is bound, so Fields is ignored. Remove Category and Label to use Fields.";

/** 1.1.1.23: shown up front (not only in the hover tooltip) when Advanced mode
 *  makes Fields settings inert. Neil 2026-12-15: Period in Fields AND in
 *  Category greyed every Fields group and he read it as a frozen pane. */
export const FIELDS_ADVANCED_NOTE =
    "Advanced mode: Category or Label is in use, so these Fields settings don't apply. Remove Category and Label to use them.";
export const FIELDS_IGNORED_HINT = "Fields ignored: Category/Label in use";

export interface FieldSectionPane {
    name: string;
    queryName: string;
    displayMode: string;
    selectionMode: string;
    defaultValue: string;
}

/**
 * Per-section settings for simple mode (#1186). Reuses the sectionOverride
 * object declared in capabilities since 1.0 (displayMode, selectionMode,
 * defaultValue); each group binds to one Fields column through a metadata
 * selector (its queryName), so values persist per column. Built per update
 * and added to the model only when the Fields well is bound, so the pane of a
 * report that never binds Fields is unchanged.
 */
export class SectionOverrideCard extends formattingSettings.CompositeCard {
    name = "sectionOverride";
    displayName = "Fields sections";
    description = FIELDS_MODE_RULE;
    groups: formattingSettings.Group[] = [];

    constructor(sections: FieldSectionPane[], ignored: boolean, globalSelection: string) {
        super();
        if (ignored) {
            // Advanced mode: no per-field groups at all, so nothing in the pane
            // looks editable and nothing is written. One disabled group carries
            // the reason as visible text (a TextInput on the advancedNote text
            // property, which nothing reads). Saved per-field values are left
            // exactly as persisted and apply again once Category/Label go.
            this.groups = [new formattingSettings.Group({
                name: "advancedMode",
                displayName: "Advanced mode is on",
                disabled: true,
                disabledReason: FIELDS_IGNORED_REASON,
                slices: [new formattingSettings.TextInput({
                    name: "advancedNote",
                    displayName: "Why these settings are off",
                    placeholder: "",
                    value: FIELDS_ADVANCED_NOTE,
                })],
            })];
            return;
        }
        this.groups = sections.map((section, i) => {
            const selector = { metadata: section.queryName };
            const displayItems = [
                { displayName: "Auto", value: "auto" },
                { displayName: "Chips", value: "chips" },
                { displayName: "Dropdown", value: "dropdown" },
            ];
            const selectionItems = [
                { displayName: "Single", value: "single" },
                { displayName: "Multi", value: "multi" },
            ];
            const display = section.displayMode === "chips" || section.displayMode === "dropdown" ? section.displayMode : "auto";
            const selection = section.selectionMode === "single" || section.selectionMode === "multi" ? section.selectionMode : globalSelection;
            return new formattingSettings.Group({
                name: `fieldSection${i}`,
                displayName: section.name,
                collapsible: true,
                disabled: ignored,
                disabledReason: ignored ? FIELDS_IGNORED_REASON : undefined,
                slices: [
                    new formattingSettings.ItemDropdown({
                        name: "displayMode",
                        displayName: "Display mode",
                        items: displayItems,
                        value: displayItems.find(item => item.value === display),
                        selector,
                    }),
                    new formattingSettings.ItemDropdown({
                        name: "selectionMode",
                        displayName: "Selection mode",
                        items: selectionItems,
                        value: selectionItems.find(item => item.value === selection) || selectionItems[0],
                        selector,
                    }),
                    new formattingSettings.TextInput({
                        name: "defaultValue",
                        displayName: "Default value",
                        description: "Item label to select when the report opens. Leave empty for no default.",
                        placeholder: "",
                        value: section.defaultValue,
                        selector,
                    }),
                ],
            });
        });
    }
}

/**
 * Status chip (#1192): a read-only chip showing the Status measure (e.g.
 * [Last Complete Load] → "Data to 10/12/2026"). The card is in the model so
 * populate reads its saved values, but it is shown in the pane only while the
 * Status well is bound (visual.ts sets `visible`), the same rule as the Fields
 * sections card: a report without the well keeps the 1.1.1.19 pane.
 *
 * Until the author sets them, neither colour picker's declared value is
 * painted: the chip has no fill (so it does not read as a pressable chip) and
 * takes the surface tone's muted ink. A picked fill or text colour is used as set.
 */
export const STATUS_CHIP_FILL_DEFAULT = "#f5f4f0";
export const STATUS_CHIP_TEXT_DEFAULT = "#5e5d5a";

export class StatusChipSettings extends FormattingSettingsCard {
    name = "statusChip";
    displayName = "Status chip";
    description = "Shows the Status measure as a chip that cannot be clicked.";
    visible = false;

    show = new formattingSettings.ToggleSwitch({
        name: "show",
        displayName: "Show",
        value: true,
    });
    topLevelSlice = this.show;
    prefix = new formattingSettings.TextInput({
        name: "prefix",
        displayName: "Prefix label",
        description: "Text before the value, e.g. \"Data to\". Leave empty for the value alone.",
        placeholder: "",
        value: "",
    });
    textColor = new formattingSettings.ColorPicker({
        name: "textColor",
        displayName: "Text colour",
        value: { value: STATUS_CHIP_TEXT_DEFAULT },
    });
    fillColor = new formattingSettings.ColorPicker({
        name: "fillColor",
        displayName: "Chip fill",
        value: { value: STATUS_CHIP_FILL_DEFAULT },
    });
    position = new formattingSettings.ItemDropdown({
        name: "position",
        displayName: "Position",
        items: [
            { displayName: "Start", value: "start" },
            { displayName: "End", value: "end" },
        ],
        value: { displayName: "End", value: "end" },
    });

    slices: FormattingSettingsSlice[] = [this.prefix, this.textColor, this.fillColor, this.position];
}

/**
 * Logo (v1.1.1.21, ROADMAP "v1.1.2.0 Header Bar", logo part). Off by default,
 * so a saved report renders exactly as 1.1.1.20.
 *
 * Image storage: a TextInput holding a data: URI. powerbi-visuals-utils-
 * formattingmodel 6.0.4 ships an ImageUpload slice, but API 5.11.0's
 * capabilities schema has no image value type to back it (valueType keys:
 * bool, enumeration, fill, fillRule, formatting, integer, numeric, filter,
 * operations, text, scripting, geography), and Microsoft Learn's format-pane
 * mapping table lists none. Only svg/png/jpeg data URIs are drawn (visual.ts
 * safeLogoSrc); anything else, http(s) included, draws nothing. No network.
 */
export const LOGO_HEIGHT_DEFAULT = 32;
export const LOGO_HEIGHT_MIN = 16;
export const LOGO_HEIGHT_MAX = 64;

export class LogoSettings extends FormattingSettingsCard {
    name = "logo";
    displayName = "Logo";
    description = "A logo in a fixed area at the far left of the visual. The title and the bar start to its right.";

    show = new formattingSettings.ToggleSwitch({
        name: "show",
        displayName: "Show logo",
        value: false,
    });
    topLevelSlice = this.show;
    image = new formattingSettings.TextInput({
        name: "image",
        displayName: "Logo image",
        description: "Paste a data URI (data:image/svg+xml, data:image/png or data:image/jpeg). Keep it under 100 KB; SVG is preferred. Values over 200,000 characters are not drawn. Web links are not loaded.",
        placeholder: "data:image/svg+xml;base64,…",
        value: "",
    });
    // Kept in capabilities so saved reports still parse; never shown since
    // 1.1.1.24 (the logo always sits in its fixed left area).
    position = new formattingSettings.ItemDropdown({
        name: "position",
        displayName: "Position",
        visible: false,
        items: [
            { displayName: "Left", value: "left" },
            { displayName: "Centre", value: "center" },
            { displayName: "Right", value: "right" },
        ],
        value: { displayName: "Left", value: "left" },
    });
    autoHeight = new formattingSettings.ToggleSwitch({
        name: "autoHeight",
        displayName: "Auto height",
        description: "Match the title's line height (24 px without a title).",
        value: true,
    });
    height = new formattingSettings.NumUpDown({
        name: "height",
        displayName: "Height (px)",
        value: LOGO_HEIGHT_DEFAULT,
        options: {
            minValue: { type: powerbi.visuals.ValidatorType.Min, value: LOGO_HEIGHT_MIN },
            maxValue: { type: powerbi.visuals.ValidatorType.Max, value: LOGO_HEIGHT_MAX },
        },
    });
    gap = new formattingSettings.NumUpDown({
        name: "gap",
        displayName: "Gap (px)",
        value: 8,
        options: {
            minValue: { type: powerbi.visuals.ValidatorType.Min, value: 0 },
            maxValue: { type: powerbi.visuals.ValidatorType.Max, value: 32 },
        },
    });

    slices: FormattingSettingsSlice[] = [this.image, this.position, this.autoHeight, this.height, this.gap];
}

export class VisualFormattingSettingsModel extends FormattingSettingsModel {
    titleSettings = new TitleSettings();
    logo = new LogoSettings();
    slicerBarCard = new SlicerBarSettings();
    statusChip = new StatusChipSettings();
    background = new BackgroundSettings();
    codexTheme = new CodexThemeSettings();
    cardSignature = new CardSignatureSettings();
    visualBorder = new BorderSettings();

    // No transparency-default override here (unlike most of this batch):
    // pbiSlicerBar's PRE-EXISTING default was already a genuine opaque-white
    // happy path — confirmed via direct inspection of src/visual.ts's
    // renderSlicerBar(): `this.slicerRow.style.background` is set
    // unconditionally on every render (before any dataView/empty check),
    // reading the old `slicerBarCard.backgroundColor` (default #ffffff),
    // matching the pbiKpiCard/pbiKpiSparklineCard pattern rather than the
    // more common "never painted" case. The shared Background card's own
    // raw default (opaque white, transparency 0) is pixel-identical.

    licence = new LicenceSettings();

    // statusChip is hidden (visible=false) unless the Status well is bound,
    // so the built pane of a report without it is the 1.1.1.19 pane.
    //
    // Grouped like the rest of the suite (#1184, Neil 2026-12-18: the standard for
    // every submission): Appearance (Theme first), then Chart settings (the old
    // flat "Slicer Bar" card split into Labels, Chips, Layout, Behaviour), then
    // the visual's own cards, Licence last. Only the pane is grouped: every slice
    // stays pinned to the capabilities object it was saved under (paneLayout.ts),
    // so saved reports keep their settings.
    private sb = this.slicerBarCard;
    appearanceCard = new PaneCard("appearance", "Appearance", [
        groupFromCard(this.codexTheme, { name: "appearanceTheme", displayName: "Theme" }),
        groupFromCard(this.titleSettings, { name: "appearanceTitle", toggle: this.titleSettings.showTitle }),
        groupFromCard(this.background, { name: "appearanceBackground" }),
        groupFromCard(this.visualBorder, { name: "appearanceBorder" }),
        groupFromCard(this.cardSignature, { name: "appearanceCornerAccents" }),
    ]);
    chartSettingsCard = new PaneCard("chartSettings", "Chart settings", [
        groupFromSlices(this.sb, () => [this.sb.labelColor, this.sb.labelFont], { name: "chartLabels", displayName: "Labels" }),
        groupFromSlices(this.sb, () => [this.sb.chipColor, this.sb.chipTransparency, this.sb.chipTextColor, this.sb.chipFont],
            { name: "chartChips", displayName: "Chips" }),
        groupFromSlices(this.sb, () => [this.sb.titleInline, this.sb.barAlignHorizontal, this.sb.barAlignVertical, this.sb.sectionLayout, this.sb.sectionRows],
            { name: "chartLayout", displayName: "Layout" }),
        groupFromSlices(this.sb, () => [this.sb.defaultDisplayMode, this.sb.defaultSelectionMode, this.sb.maxVisibleChips, this.sb.maxVisibleSections, this.sb.fanDirection],
            { name: "chartBehaviour", displayName: "Behaviour" }),
    ]);
    cards: formattingSettings.Cards[] = [this.appearanceCard, this.chartSettingsCard, this.logo, this.statusChip, this.licence];

    /** Simple mode (#1186): the Fields sections card sits right after Chart settings. */
    addFieldsCard(card: SectionOverrideCard): void {
        this.cards.splice(this.cards.indexOf(this.chartSettingsCard) + 1, 0, card);
    }
}
