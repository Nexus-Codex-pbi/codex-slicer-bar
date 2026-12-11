"use strict";

import powerbi from "powerbi-visuals-api";
import DataView = powerbi.DataView;
import { formatModelNumber } from "./shared/numberFormat";
import { formatDate } from "./shared/dateFormat";

/* ─── Interfaces ─── */

export type FilterValue = string | number | boolean | null;

export interface SlicerItem {
    label: string;
    rawValue: FilterValue;
    value: string;
    shortLabel: string;
    sort: number;
}

export interface SlicerSection {
    /** Category name from the bridge table — used as section identifier */
    name: string;
    /** "chips" or "dropdown" — from data column or formatting fallback */
    displayMode: string;
    displayModeFromData: boolean;
    /** "single" or "multi" — from data column or formatting fallback */
    selectionMode: string;
    selectionModeFromData: boolean;
    /** Whether this section applies filters (false = static display) */
    interactive: boolean;
    /** Filter target: { table, column } parsed from Value field (Table.Column format) */
    filterTarget: { table: string; column: string } | null;
    /** Default selected value (from data or formatting) */
    defaultValue: string;
    /** Section-level sort order (minimum sortOrder of items) */
    sectionSort: number;
    /** Items in this section, sorted by sortOrder */
    items: SlicerItem[];
    /** Simple mode only: queryName of the Fields column behind this section
     * (the format-pane selector for its sectionOverride settings). */
    fieldQueryName?: string;
}

/* ─── Bridge Table Row ─── */

interface BridgeRow {
    category: string;
    label: string;
    rawValue: FilterValue;
    value: string;
    shortLabel: string;
    defaultValue: string;
    sortOrder: number;
    displayMode: string;
    selectionMode: string;
}

/* ─── Filter target extraction ─── */

/**
 * Derive { table, column } from a bound category column's source.expr —
 * a faithful mirror of Microsoft's extractFilterColumnTarget
 * (powerbi-visuals-utils-interactivityutils/src/interactivityFilterService.ts),
 * vendored rather than imported to keep the cert-audited bundle lean.
 * Detection is structural (shape of expr), not SQExprKind numerics, so it
 * carries no dependency on powerbi-models enum values:
 *  - plain column:      expr.source.entity + expr.ref
 *  - hierarchy level:   column = expr.level; table = the LAST identityExpr's
 *    source.entity when present (date hierarchies live in a virtual
 *    'LocalDateTable_<guid>' — the only correct filter target), else the
 *    hierarchy's own entity at expr.arg.arg.entity.
 * Returns null when no shape matches; callers fall back to queryName.
 */
function extractColumnTarget(
    categoryColumn: powerbi.DataViewCategoryColumn
): { table: string; column: string } | null {
    const col = categoryColumn as any;
    const expr = col?.source?.expr ?? col?.expr;
    if (!expr) return null;

    // Hierarchy level (incl. auto date hierarchy): column name is the level.
    if (typeof expr.level === "string" && expr.level) {
        let table: string | null = null;
        const idExprs = col.identityExprs;
        if (Array.isArray(idExprs) && idExprs.length) {
            table = idExprs[idExprs.length - 1]?.source?.entity ?? null;
        }
        if (!table) table = expr.arg?.arg?.entity ?? null;
        return table ? { table, column: expr.level } : null;
    }

    // Plain column reference.
    if (typeof expr.ref === "string" && expr.ref && expr.source?.entity) {
        return { table: expr.source.entity, column: expr.ref };
    }
    return null;
}

/* ─── Parser ─── */

/**
 * Parse the slicer config bridge table into generic sections.
 * Each row: Category, Label, Value, SortOrder, DisplayMode (optional), SelectionMode (optional)
 *
 * - Rows are grouped by distinct Category values
 * - DisplayMode: "chips" or "dropdown" (default: "chips" for ≤8 items, "dropdown" otherwise)
 * - SelectionMode: "single" or "multi" (default: "single")
 * - Value field encodes filter target as "Table.Column" — if empty, section is non-interactive (static)
 */
export function parseDataView(dataView: DataView, locale?: string): SlicerSection[] {
    if (!dataView?.categorical) return [];

    const cat = dataView.categorical;
    const categories = cat.categories || [];

    const roleToCatIdx: Record<string, number> = {};
    categories.forEach((c, i) => {
        const roles = c.source.roles || {};
        for (const role of Object.keys(roles)) {
            if (roles[role]) roleToCatIdx[role] = i;
        }
    });

    const catIdx = roleToCatIdx["category"];
    const labelIdx = roleToCatIdx["label"];
    const valueIdx = roleToCatIdx["value"];
    const shortLabelIdx = roleToCatIdx["shortLabel"];
    const defaultValueIdx = roleToCatIdx["defaultValue"];
    const displayModeIdx = roleToCatIdx["displayMode"];
    const selectionModeIdx = roleToCatIdx["selectionMode"];
    const sortIdx = roleToCatIdx["sortOrder"];
    const sortColumn = sortIdx !== undefined ? categories[sortIdx]
        : cat.values?.find(column => column.source.roles?.sortOrder);

    // Single-field simple mode (Neil live-QA 2026-07-16): when only ONE of
    // Category/Label is bound, that column supplies the item labels and the
    // visual renders a single section named after the column. Previously BOTH
    // were hard-required and the visual silently rendered nothing — which is
    // also the default cert-reviewer experience, since dragging one field onto
    // the visual lands it in Category (the first well). Bridge mode (both
    // bound) is unchanged.
    const effLabelIdx = labelIdx !== undefined ? labelIdx : catIdx;
    // Simple mode (#1186): Category and Label both unbound, one or more
    // columns in the Fields well. Advanced (table-driven) mode wins whenever
    // Category or Label is bound, so every saved report keeps its behaviour.
    if (effLabelIdx === undefined) return parseFieldsWell(dataView, locale);
    const singleSectionName: string | null = (catIdx === undefined || labelIdx === undefined)
        ? (categories[effLabelIdx].source.displayName || "Filter")
        : null;

    const rowCount = categories[effLabelIdx]?.values?.length ?? 0;

    const rows: BridgeRow[] = [];
    for (let r = 0; r < rowCount; r++) {
        const raw = categories[effLabelIdx].values[r];
        const rawValue: FilterValue = raw instanceof Date ? raw.toISOString() : raw ?? null;
        const label = raw === null || raw === undefined ? "(Blank)"
            : raw === "" ? "(Empty)"
            : raw instanceof Date ? raw.toLocaleDateString(locale)
            : typeof raw === "number" ? formatModelNumber(raw, categories[effLabelIdx].source.format, locale)
            : String(raw);
        rows.push({
            category: singleSectionName ?? String(categories[catIdx].values[r] ?? "(Blank)"),
            label,
            rawValue,
            value: valueIdx !== undefined ? String(categories[valueIdx].values[r] ?? "") : "",
            shortLabel: shortLabelIdx !== undefined ? String(categories[shortLabelIdx].values[r] ?? "") : "",
            defaultValue: defaultValueIdx !== undefined ? String(categories[defaultValueIdx].values[r] ?? "") : "",
            sortOrder: sortColumn ? Number(sortColumn.values[r]) || 0 : 0,
            displayMode: displayModeIdx !== undefined ? String(categories[displayModeIdx].values[r] || "").toLowerCase() : "",
            selectionMode: selectionModeIdx !== undefined ? String(categories[selectionModeIdx].values[r] || "").toLowerCase() : "",
        });
    }

    // Group rows by category
    const grouped = new Map<string, BridgeRow[]>();
    const categoryOrder: string[] = [];
    for (const row of rows) {
        if (!row.category) continue;
        if (!grouped.has(row.category)) {
            grouped.set(row.category, []);
            categoryOrder.push(row.category);
        }
        grouped.get(row.category)!.push(row);
    }

    // Build sections in category order
    const sections: SlicerSection[] = [];
    for (const name of categoryOrder) {
        const groupRows = grouped.get(name)!;

        // Display strings are not identities: 0 and "0" must remain distinct.
        const seen = new Set<string>();
        const items: SlicerItem[] = [];
        for (const row of groupRows) {
            const key = JSON.stringify(row.rawValue);
            if (seen.has(key)) continue;
            seen.add(key);
            items.push({ label: row.label, rawValue: row.rawValue, value: row.value, shortLabel: row.shortLabel, sort: row.sortOrder });
        }
        items.sort((a, b) => a.sort - b.sort);

        if (items.length === 0) continue;

        // Take config from first row (all rows in a category should share the same config)
        const firstRow = groupRows[0];

        // Section-level sort: minimum sortOrder of all items in this section
        const sectionSort = Math.min(...groupRows.map(r => r.sortOrder));

        // Resolve filter target — the bound field IS the link (1180.2.2.3,
        // fourth finding 2026-08-13). Priority order:
        //   1. Bridge-table mode: explicit "Table.Column" string in the Value
        //      data column. Kept as an OVERRIDE for multi-section composite
        //      slicers where one bridge feeds N different filter targets.
        //   2. DEFAULT — structural extraction from the bound column's
        //      source.expr, mirroring Microsoft's own
        //      extractFilterColumnTarget (utils-interactivityutils). This is
        //      what makes a bare "drag one column in" filter outwards with no
        //      configuration: entity+ref for plain columns, and for hierarchy
        //      levels the COLUMN is expr.level while the TABLE must come from
        //      the last identityExpr — date fields resolve to a virtual
        //      'LocalDateTable_<guid>' that no queryName string-split can
        //      ever produce, which is precisely how a reviewer dragging a
        //      date field got a filter aimed at a non-existent table.
        //   3. queryName "Table.Column" split — legacy last resort only.
        let filterTarget: { table: string; column: string } | null = null;
        const firstValue = firstRow.value || "";
        if (firstValue.includes(".")) {
            const dotIdx = firstValue.indexOf(".");
            filterTarget = {
                table: firstValue.substring(0, dotIdx),
                column: firstValue.substring(dotIdx + 1),
            };
        } else {
            // effLabelIdx: in single-field mode the bound column (whichever
            // well it landed in) is the filter target source.
            filterTarget = extractColumnTarget(categories[effLabelIdx]);
            if (!filterTarget) {
                const qn = (categories[effLabelIdx].source as { queryName?: string }).queryName || "";
                const dotIdx = qn.lastIndexOf(".");
                if (dotIdx > 0) {
                    filterTarget = {
                        table: qn.substring(0, dotIdx).replace(/^'|'$/g, ""),
                        column: qn.substring(dotIdx + 1),
                    };
                }
            }
        }

        // Determine interactive state — if no filter target, it's static display
        const interactive = filterTarget !== null;

        // Display mode: data column > smart default (≤8 items = chips, else dropdown)
        const dataDisplayMode = firstRow.displayMode;
        const displayMode = (dataDisplayMode === "chips" || dataDisplayMode === "dropdown")
            ? dataDisplayMode
            : (items.length <= 8 ? "chips" : "dropdown");

        // Selection mode: data column > default single
        const dataSelectionMode = firstRow.selectionMode;
        const selectionMode = (dataSelectionMode === "single" || dataSelectionMode === "multi")
            ? dataSelectionMode
            : "single";

        // Default value: first non-empty defaultValue from any row in this section
        const defaultValue = groupRows.find(r => r.defaultValue)?.defaultValue || "";

        sections.push({
            name,
            displayMode,
            displayModeFromData: dataDisplayMode === "chips" || dataDisplayMode === "dropdown",
            selectionMode,
            selectionModeFromData: dataSelectionMode === "single" || dataSelectionMode === "multi",
            interactive,
            filterTarget,
            defaultValue,
            sectionSort,
            items,
        });
    }

    // Sort sections by their minimum sortOrder
    sections.sort((a, b) => a.sectionSort - b.sectionSort);

    return sections;
}

/* ─── Simple mode: the Fields well (#1186) ─── */

/** Spacing between field sections in the shared numeric sort key, so a
 * section's minimum item sort (which update() recomputes from its items)
 * still equals its position in the Fields well. */
const FIELD_SORT_STRIDE = 1e6;

function readSectionOverride(source: powerbi.DataViewMetadataColumn): { displayMode: string; selectionMode: string; defaultValue: string } {
    const o = (source as { objects?: powerbi.DataViewObjects }).objects?.sectionOverride || {};
    const text = (v: unknown) => (typeof v === "string" ? v : "");
    return {
        displayMode: text(o.displayMode).toLowerCase(),
        selectionMode: text(o.selectionMode).toLowerCase(),
        defaultValue: text(o.defaultValue),
    };
}

function rawKey(raw: powerbi.PrimitiveValue): string {
    return JSON.stringify(raw instanceof Date ? raw.toISOString() : raw ?? null);
}

/**
 * Distinct values of Fields column `k`, in the order the host delivered them.
 *
 * Power BI sends the rows sorted by each column's sort-by column, in well order
 * (measured in Desktop 2.160, #1186: Period[Period] sorted by Period[Sort] arrives
 * Yesterday, This week, ..., Custom; rows of two columns arrive grouped by the
 * first, the second sorted inside each group). A custom visual cannot see the
 * sort-by column, so arrival order is the only carrier of it.
 *
 * Column 0: first-seen order. Column k > 0: rows are grouped by the values of
 * columns 0..k-1, and each group lists its own values of column k in order.
 * Those within-group orders are merged into one: a topological sort of the
 * "a before b" pairs, ties broken by first-seen. If the pairs conflict (a cycle)
 * the column falls back to first-seen order.
 */
export function arrivalOrder(columns: powerbi.PrimitiveValue[][], k: number): powerbi.PrimitiveValue[] {
    const col = columns[k] || [];
    const index = new Map<string, number>();
    const raws: powerbi.PrimitiveValue[] = [];
    for (const raw of col) {
        const key = rawKey(raw);
        if (!index.has(key)) { index.set(key, raws.length); raws.push(raw); }
    }
    if (k === 0 || raws.length < 2) return raws;

    const n = raws.length;
    const after: Set<number>[] = raws.map(() => new Set<number>());
    const indegree = new Array<number>(n).fill(0);
    const lastInGroup = new Map<string, number>();
    for (let r = 0; r < col.length; r++) {
        const group = JSON.stringify(columns.slice(0, k).map(c => rawKey(c[r])));
        const cur = index.get(rawKey(col[r]))!;
        const prev = lastInGroup.get(group);
        if (prev !== undefined && prev !== cur && !after[prev].has(cur)) {
            after[prev].add(cur);
            indegree[cur]++;
        }
        lastInGroup.set(group, cur);
    }
    const out: number[] = [];
    const done = new Array<boolean>(n).fill(false);
    for (let step = 0; step < n; step++) {
        let pick = -1;
        for (let i = 0; i < n; i++) if (!done[i] && indegree[i] === 0) { pick = i; break; }
        if (pick < 0) return raws;          // cycle: conflicting orders, keep first-seen
        done[pick] = true;
        out.push(pick);
        for (const j of after[pick]) indegree[j]--;
    }
    return out.map(i => raws[i]);
}

export interface FieldColumnInfo {
    column: powerbi.DataViewCategoryColumn;
    name: string;
    queryName: string;
    override: { displayMode: string; selectionMode: string; defaultValue: string };
}

/**
 * The Fields-well columns in well order, each with its unique section name
 * (display name; a repeat gets " (2)" since names key selections) and the
 * sectionOverride values persisted against it. `advanced` is true when
 * Category or Label is bound, which makes the visual ignore Fields.
 */
export function describeFieldsWell(dataView: DataView): { advanced: boolean; fields: FieldColumnInfo[] } {
    const categories = dataView?.categorical?.categories || [];
    const advanced = categories.some(c => c.source.roles?.category || c.source.roles?.label);
    const usedNames = new Set<string>();
    const fields = categories.filter(c => c.source.roles?.fields).map((column, fieldIndex) => {
        const baseName = column.source.displayName || `Field ${fieldIndex + 1}`;
        let name = baseName;
        for (let n = 2; usedNames.has(name); n++) name = `${baseName} (${n})`;
        usedNames.add(name);
        return { column, name, queryName: column.source.queryName || "", override: readSectionOverride(column.source) };
    });
    return { advanced, fields };
}

/**
 * One section per column in the Fields well. Items are the column's distinct
 * values in host arrival order (see arrivalOrder: this carries the model's
 * sort-by column); the filter target is the column itself (source.expr,
 * then queryName), so a selection filters that column directly. Per-section
 * display mode, selection mode and default come from the sectionOverride
 * object persisted against the column (format pane, selector = column queryName).
 */
function parseFieldsWell(dataView: DataView, locale?: string): SlicerSection[] {
    const sections: SlicerSection[] = [];
    const fields = describeFieldsWell(dataView).fields;
    const columns = fields.map(f => (f.column.values || []) as powerbi.PrimitiveValue[]);
    fields.forEach(({ column, name, queryName, override }, fieldIndex) => {
        const raws = arrivalOrder(columns, fieldIndex);
        if (raws.length === 0) return;

        const items: SlicerItem[] = raws.map((raw, rank) => ({
            label: raw === null || raw === undefined ? "(Blank)"
                : raw === "" ? "(Empty)"
                : raw instanceof Date ? raw.toLocaleDateString(locale)
                : typeof raw === "number" ? formatModelNumber(raw, column.source.format, locale)
                : String(raw),
            rawValue: raw instanceof Date ? raw.toISOString() : raw ?? null,
            value: "",
            shortLabel: "",
            sort: fieldIndex * FIELD_SORT_STRIDE + rank,
        }));

        let filterTarget = extractColumnTarget(column);
        if (!filterTarget) {
            const qn = column.source.queryName || "";
            const dotIdx = qn.lastIndexOf(".");
            if (dotIdx > 0) {
                filterTarget = {
                    table: qn.substring(0, dotIdx).replace(/^'|'$/g, ""),
                    column: qn.substring(dotIdx + 1),
                };
            }
        }

        const displayModeSet = override.displayMode === "chips" || override.displayMode === "dropdown";
        const selectionModeSet = override.selectionMode === "single" || override.selectionMode === "multi";
        sections.push({
            name,
            displayMode: displayModeSet ? override.displayMode : (items.length <= 8 ? "chips" : "dropdown"),
            displayModeFromData: displayModeSet,
            selectionMode: selectionModeSet ? override.selectionMode : "single",
            selectionModeFromData: selectionModeSet,
            interactive: filterTarget !== null,
            filterTarget,
            defaultValue: override.defaultValue,
            sectionSort: fieldIndex * FIELD_SORT_STRIDE,
            items,
            fieldQueryName: queryName,
        });
    });
    return sections;
}

/* ─── Status measure (#1192) ─── */

const isBlank = (v: unknown): boolean => v === null || v === undefined || v === "";

/**
 * The Status well's text, or null when the well is unbound or every value is
 * blank (no chip). The measure arrives once per category row (categorical
 * mapping), so one value is chosen (Orion, 2026-12-11):
 *   - a date measure (column type dateTime, or Date values): the LATEST non-blank
 *     date, formatted with the column's own format string (shared dateFormat);
 *   - anything else: the FIRST non-blank value in row order — a number through
 *     the shared formatModelNumber with the column's format, text as written.
 * With no Category or Fields bound there is one row, the measure's total.
 */
export function parseStatus(dataView: DataView, locale?: string): string | null {
    const column = dataView?.categorical?.values?.find(c => c?.source?.roles?.status);
    if (!column) return null;
    const source = column.source;
    const values = (column.values || []) as unknown[];
    const format = source.format;
    const isDateType = !!source.type?.dateTime || values.some(v => v instanceof Date);
    if (isDateType) {
        let latest: Date | null = null;
        for (const v of values) {
            if (isBlank(v)) continue;
            const d = v instanceof Date ? v : new Date(v as string | number);
            if (!Number.isFinite(d.getTime())) continue;
            if (!latest || d.getTime() > latest.getTime()) latest = d;
        }
        if (!latest) return null;
        const text = formatDate(latest, format, locale || "en-US");
        return text === "" ? null : text;
    }
    const first = values.find(v => !isBlank(v));
    if (first === undefined) return null;
    if (typeof first === "number") return Number.isFinite(first) ? formatModelNumber(first, format, locale) : null;
    return String(first);
}
