// Advanced-mode (old 8-well) cases for the #1186 control: these bind only the
// pre-1186 roles, so a build that adds the Fields well must render every one
// of them byte-identical to main. Data and objects for `bridge-*` come from the
// render-harness profile profiles/slicerbar.json (the listing look).
"use strict";

const SECTION = ["Region", "Region", "Region", "Region", "Region", "Period", "Period", "Period", "Period", "Status", "Status", "Status"];
const LABEL = ["North", "South", "East", "West", "Central", "Q1 2025", "Q2 2025", "Q3 2025", "Q4 2025", "Open", "Won", "Lost"];
const TARGET = ["DimRegion.Region", "DimRegion.Region", "DimRegion.Region", "DimRegion.Region", "DimRegion.Region",
    "DimPeriod.Period", "DimPeriod.Period", "DimPeriod.Period", "DimPeriod.Period",
    "DimStatus.Status", "DimStatus.Status", "DimStatus.Status"];
const SORT = [1, 2, 3, 4, 5, 11, 12, 13, 14, 21, 22, 23];
const DEFAULTS = ["North", "North", "North", "North", "North", "Q2 2025", "Q2 2025", "Q2 2025", "Q2 2025", "Won", "Won", "Won"];

const DARK_OBJECTS = {
    background: { backgroundColor: { solid: { color: "#000000" } }, transparency: 0 },
    titleSettings: { showTitle: true, titleText: "SALES PIPELINE REVIEW", titleColor: { solid: { color: "#00d9ff" } }, titleFontSize: 13, titleBold: true, titleAlign: "center" },
    slicerBar: { titleInline: true, defaultDisplayMode: "chips", defaultSelectionMode: "single", chipColor: { solid: { color: "#00d9ff" } }, chipTextColor: { solid: { color: "#00d9ff" } }, labelColor: { solid: { color: "#8b90a0" } } },
    visualBorder: { show: true, color: { solid: { color: "#00d9ff" } }, width: 1, radius: 12 },
    cardSignature: { show: false, style: "cornerBracket", autoColor: false, color: { solid: { color: "#00d9ff" } } },
};

function col(role, displayName, values, queryName) {
    return { roles: { [role]: true }, displayName, queryName: queryName || `Config.${displayName}`, values };
}

function bridge(objects, extra = []) {
    return {
        categories: [
            col("category", "Section", SECTION),
            col("label", "Label", LABEL),
            col("value", "Filter target", TARGET),
            Object.assign(col("sortOrder", "Sort order", SORT), { type: { numeric: true } }),
            col("defaultValue", "Default value", DEFAULTS),
            ...extra,
        ],
        objects,
    };
}

/** Each case: steps run in order against one visual; the dump records the
 * DOM, the pane and every host filter call after the last step. */
module.exports = [
    { name: "bridge-dark", steps: [["update", bridge(DARK_OBJECTS)]] },
    { name: "bridge-light", steps: [["update", bridge({ background: { backgroundColor: { solid: { color: "#FFFFFF" } } }, titleSettings: { titleText: "SALES PIPELINE REVIEW" } })]] },
    { name: "bridge-dropdown-multi", steps: [["update", bridge({}, [
        col("displayMode", "Display mode", SECTION.map(s => (s === "Region" ? "dropdown" : "chips"))),
        col("selectionMode", "Selection mode", SECTION.map(s => (s === "Period" ? "multi" : "single"))),
    ])]] },
    { name: "bridge-click-period", steps: [["update", bridge(DARK_OBJECTS)], ["click", "Period", "Q3 2025"]] },
    { name: "bridge-click-two-sections", steps: [["update", bridge({})], ["click", "Status", "Lost"], ["click", "Region", "West"]] },
    { name: "bridge-restore", steps: [["update", bridge({}), { jsonFilters: [
        { $schema: "http://powerbi.com/product/schema#basic", target: { table: "DimRegion", column: "Region" }, operator: "In", values: ["South"], filterType: 1 },
        { $schema: "http://powerbi.com/product/schema#basic", target: { table: "DimStatus", column: "Status" }, operator: "In", values: ["Open"], filterType: 1 },
    ] }]] },
    { name: "single-field-category", steps: [["update", { categories: [col("category", "Region", ["North", "South", "East", "North"], "DimRegion.Region")] }]] },
    { name: "single-field-label-numeric", steps: [["update", { categories: [Object.assign(col("label", "Year", [2023, 2024, 2025], "DimDate.Year"), { type: { numeric: true }, format: "0" })] }]] },
    { name: "single-field-click", steps: [["update", { categories: [col("category", "Region", ["North", "South", "East"], "DimRegion.Region")] }], ["click", "Region", "East"]] },
    { name: "static-no-target", steps: [["update", { categories: [col("category", "Section", ["A", "A", "B"], "Section"), col("label", "Label", ["x", "y", "z"], "Label")] }]] },
    { name: "many-items-auto-dropdown", steps: [["update", { categories: [col("category", "Store", Array.from({ length: 12 }, (_, i) => `Store ${i + 1}`), "DimStore.Store")] }]] },
    { name: "empty-categories", steps: [["update", { categories: [] }]] },
    { name: "no-dataviews", steps: [["update", null]] },
];
