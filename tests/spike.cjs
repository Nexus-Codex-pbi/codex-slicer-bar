// #1186 G1 spike + simple-mode suite: the Fields well, run on the SHIPPED bundle.
//
//   node tests/spike.cjs <pkg.pbiviz>
//
// Prints PASS/FAIL per check and a final "N passed, M failed"; exit 1 on any fail.
"use strict";
const assert = require("assert");
const { createVisual } = require("./harness.cjs");

const pkg = process.argv[2];
if (!pkg) { console.error("usage: spike.cjs <pkg.pbiviz>"); process.exit(2); }

const BASIC = "http://powerbi.com/product/schema#basic";
const field = (displayName, queryName, values, extra = {}) =>
    Object.assign({ roles: { fields: true }, displayName, queryName, values }, extra);
// Two columns as the host sends them: rows grouped by the first column, the
// second in its own (sort-by) order inside each group.
const REGION = ["North", "North", "South", "South", "West", "West"];
const PERIOD = ["Q2", "Q1", "Q2", "Q1", "Q2", "Q1"];
const twoFields = (objects = {}) => ({
    categories: [field("Region", "DimRegion.Region", REGION), field("Period", "DimPeriod.Period", PERIOD)],
    objects,
});
const filterOf = v => {
    const last = v.lastFilter();
    return last && { ...last, filter: Array.isArray(last.filter) ? last.filter : last.filter ? [last.filter] : null };
};
const sectionItems = (v, name) => [...v.document.querySelectorAll(".osb-period-chip")]
    .map(el => JSON.parse(el.dataset.focusKey)).filter(k => k[1] === name).map(k => k[2]);
const CHIPS = { objects: { sectionOverride: { displayMode: "chips" } } };
const chipRaws = v => [...v.document.querySelectorAll(".osb-period-chip")].map(el => JSON.parse(el.dataset.focusKey)[2]);
const fieldsCard = v => JSON.parse(v.pane()).cards.find(c => c.uid.startsWith("sectionOverride"));

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check("a: two Fields columns render two sections, in well order", () => {
    const v = createVisual(pkg).update(twoFields());
    assert.deepStrictEqual(v.calls.renderingFailed, []);
    assert.deepStrictEqual(v.sectionLabels(), ["REGION:", "PERIOD:"]);
    for (const [s, raw] of [["Region", "North"], ["Region", "South"], ["Region", "West"], ["Period", "Q1"], ["Period", "Q2"]]) {
        assert.ok(v.chip(s, raw), `chip ${s}/${raw}`);
    }
    assert.strictEqual(v.document.querySelectorAll(".osb-period-chip").length, 5, "one chip per distinct value");
    // Items keep the host's arrival order (it carries the sort-by column); Q2 precedes Q1 in every group.
    assert.deepStrictEqual(chipRaws(v), ["North", "South", "West", "Q2", "Q1"]);
    assert.strictEqual(v.calls.applyJsonFilter.length, 0, "no filter on first render without defaults");
});

check("b1: selecting in section 2 filters column 2's own table/column", () => {
    const v = createVisual(pkg).update(twoFields());
    v.click(v.chip("Period", "Q1"));
    const f = filterOf(v);
    assert.strictEqual(f.objectName, "general");
    assert.strictEqual(f.propertyName, "filter");
    assert.strictEqual(f.action, 0, "FilterAction.merge");
    assert.deepStrictEqual(f.filter, [{ $schema: BASIC, target: { table: "DimPeriod", column: "Period" }, operator: "In", values: ["Q1"], filterType: 1 }]);
});

check("b2: selecting in both sections sends one call carrying both column filters", () => {
    const v = createVisual(pkg).update(twoFields());
    v.click(v.chip("Period", "Q1"));
    v.click(v.chip("Region", "West"));
    const f = filterOf(v);
    assert.strictEqual(v.calls.applyJsonFilter.length, 2, "one call per click");
    assert.deepStrictEqual(f.filter.map(x => x.target), [{ table: "DimRegion", column: "Region" }, { table: "DimPeriod", column: "Period" }]);
    assert.deepStrictEqual(f.filter.map(x => x.values), [["West"], ["Q1"]]);
});

check("b3: the filter target comes from source.expr when present (entity + ref)", () => {
    const v = createVisual(pkg).update({ categories: [
        field("Month name", "Sum(Calendar.Month)", ["Jan", "Feb"], { expr: { source: { entity: "Sales Calendar" }, ref: "Month" } }),
    ] });
    v.click(v.chip("Month name", "Feb"));
    assert.deepStrictEqual(filterOf(v).filter[0].target, { table: "Sales Calendar", column: "Month" });
});

check("b4: deselecting the last item removes the filter (action remove, null)", () => {
    const v = createVisual(pkg).update(twoFields());
    v.click(v.chip("Region", "South"));
    v.click(v.chip("Region", "South"));
    assert.deepStrictEqual(v.lastFilter(), { filter: null, objectName: "general", propertyName: "filter", action: 1 });
});

check("c1: a saved jsonFilters state (bookmark) reselects the right items and emits nothing", () => {
    const v = createVisual(pkg).update(twoFields(), { jsonFilters: [
        { $schema: BASIC, target: { table: "DimRegion", column: "Region" }, operator: "In", values: ["South"], filterType: 1 },
        { $schema: BASIC, target: { table: "DimPeriod", column: "Period" }, operator: "In", values: ["Q2"], filterType: 1 },
    ] });
    assert.deepStrictEqual(v.selectedChips(), [["Region", "South"], ["Period", "Q2"]]);
    assert.strictEqual(v.calls.applyJsonFilter.length, 0, "a restore is not re-emitted");
});

check("c2: switching bookmark replaces the live selection", () => {
    const v = createVisual(pkg).update(twoFields());
    v.click(v.chip("Region", "North"));
    v.update(twoFields(), { jsonFilters: [
        { $schema: BASIC, target: { table: "DimPeriod", column: "Period" }, operator: "In", values: ["Q1"], filterType: 1 },
    ] });
    assert.deepStrictEqual(v.selectedChips(), [["Period", "Q1"]]);
});

check("c3: a bookmark with no filters clears the selection", () => {
    const v = createVisual(pkg).update(twoFields());
    v.click(v.chip("Region", "North"));
    v.update(twoFields(), { jsonFilters: [] });
    assert.deepStrictEqual(v.selectedChips(), []);
});

check("d: per-section display / selection / default from sectionOverride on the column", () => {
    const ov = { sectionOverride: { displayMode: "dropdown", selectionMode: "multi", defaultValue: "west" } };
    const v = createVisual(pkg).update({ categories: [
        field("Region", "DimRegion.Region", REGION, { objects: ov }),
        field("Period", "DimPeriod.Period", PERIOD),
    ] });
    assert.strictEqual(v.document.querySelectorAll(".osb-dropdown-trigger").length, 1, "Region renders as a dropdown");
    assert.ok(!v.chip("Region", "West"), "no Region chips");
    assert.ok(v.chip("Period", "Q1"), "Period stays chips");
    assert.deepStrictEqual(filterOf(v).filter, [{ $schema: BASIC, target: { table: "DimRegion", column: "Region" }, operator: "In", values: ["West"], filterType: 1 }],
        "default (case-insensitive label match) is applied on load");
    v.click(v.chip("Period", "Q1"));
    v.click(v.chip("Period", "Q2"));
    assert.deepStrictEqual(filterOf(v).filter.map(x => x.values), [["West"], ["Q2"]], "Period has no override, so single: Q2 replaces Q1");
});

check("e: pane gets a Fields sections card, one group per field, bound by metadata selector", () => {
    const v = createVisual(pkg).update(twoFields());
    const card = fieldsCard(v);
    assert.ok(card, "sectionOverride card present");
    assert.match(card.description, /Advanced mode/);
    assert.match(card.description, /Sync slicers is not supported/);
    assert.deepStrictEqual(card.groups.map(g => g.displayName), ["Region", "Period"]);
    const descriptors = card.groups.flatMap(g => g.slices.map(s => s.control.properties.descriptor));
    assert.deepStrictEqual(descriptors.map(d => `${d.objectName}.${d.propertyName}@${d.selector.metadata}`), [
        "sectionOverride.displayMode@DimRegion.Region", "sectionOverride.selectionMode@DimRegion.Region", "sectionOverride.defaultValue@DimRegion.Region",
        "sectionOverride.displayMode@DimPeriod.Period", "sectionOverride.selectionMode@DimPeriod.Period", "sectionOverride.defaultValue@DimPeriod.Period",
    ]);
    assert.ok(card.groups.every(g => !g.disabled));
    const cards = JSON.parse(v.pane()).cards.map(c => c.uid);
    assert.strictEqual(cards.indexOf(card.uid), cards.indexOf("slicerBar-card") + 1, "card sits after Slicer Bar");
});

check("f: Category bound as well -> Advanced mode wins, Fields ignored, pane says so", () => {
    const v = createVisual(pkg).update({ categories: [
        { roles: { category: true }, displayName: "Store", queryName: "DimStore.Store", values: ["A", "A", "B", "B"] },
        field("Region", "DimRegion.Region", ["North", "South", "North", "South"]),
    ] });
    assert.deepStrictEqual(v.sectionLabels(), ["STORE:"]);
    const card = fieldsCard(v);
    assert.ok(card.groups.every(g => g.disabled && /Advanced mode is on/.test(g.disabledReason)));
});

check("g: no Fields bound -> no Fields sections card", () => {
    const v = createVisual(pkg).update({ categories: [{ roles: { category: true }, displayName: "Store", queryName: "DimStore.Store", values: ["A", "B"] }] });
    assert.strictEqual(fieldsCard(v), undefined);
});

check("h: two fields with the same display name get distinct sections", () => {
    const v = createVisual(pkg).update({ categories: [
        // Two items each: selecting every item of a section emits no filter by design.
        field("Name", "DimRegion.Name", ["N1", "N2"]), field("Name", "DimStore.Name", ["S1", "S2"]),
    ] });
    assert.deepStrictEqual(v.sectionLabels(), ["NAME:", "NAME (2):"]);
    v.click(v.chip("Name (2)", "S1"));
    assert.deepStrictEqual(filterOf(v).filter[0].target, { table: "DimStore", column: "Name" });
});

check("i: numbers and blanks keep the host's order and format (the visual does not re-sort)", () => {
    const v = createVisual(pkg).update({ categories: [field("Year", "DimDate.Year", [10, 2023, 2025, null], { type: { numeric: true }, format: "0" })] });
    assert.deepStrictEqual(chipRaws(v), [10, 2023, 2025, null]);
    const w = createVisual(pkg).update({ categories: [field("Year", "DimDate.Year", [2025, null, 2023, 10], { type: { numeric: true }, format: "0" })] });
    assert.deepStrictEqual(chipRaws(w), [2025, null, 2023, 10]);
});

// Desktop 2.160 measurements (#1186, scratchpad desk1186b): Period[Period] has sort-by Period[Sort];
// Centre[Centre] has sort-by Centre[CentreOrder]; Calls relates to both; Custom has no Calls rows.
const PERIOD_SORTED = ["Yesterday", "This week", "Last week", "This month", "Last month",
    "Last 3 months", "Last 12 months", "YTD", "Custom"];
const CENTRE_SORTED = ["Sydney", "Melbourne", "Adelaide", "Perth"];
// Probe E: Fields = Centre, Period (+ Relate by): 26 rows, Perth only has Yesterday and This week.
const PROBE_E = [];
for (const c of CENTRE_SORTED) for (const p of PERIOD_SORTED.slice(0, 8)) {
    if (c !== "Perth" || p === "Yesterday" || p === "This week") PROBE_E.push([c, p]);
}

check("j: one field with a sort-by column keeps the host order, not alphabetical (Neil's Period list)", () => {
    const v = createVisual(pkg, { width: 1600 }).update({ categories: [field("Period", "Period.Period", PERIOD_SORTED, CHIPS)] });
    // Chips show the first 8 and a "+1 more" chip holds the 9th (existing overflow rule).
    assert.deepStrictEqual(sectionItems(v, "Period"), PERIOD_SORTED.slice(0, 8));
    assert.ok(v.document.body.textContent.includes("+1 more"), "Custom sits in the overflow, last");
});

check("k: a second field merges its per-group orders into one (Desktop probe E rows)", () => {
    const v = createVisual(pkg, { width: 1600 }).update({ categories: [
        field("Centre", "Centre.Centre", PROBE_E.map(r => r[0])), field("Period", "Period.Period", PROBE_E.map(r => r[1])),
    ] });
    assert.deepStrictEqual(v.sectionLabels(), ["CENTRE:", "PERIOD:"]);
    assert.deepStrictEqual(sectionItems(v, "Period"), PERIOD_SORTED.slice(0, 8));
    assert.deepStrictEqual(sectionItems(v, "Centre"), CENTRE_SORTED);
});

check("l: a value missing from the first group lands where the other groups put it", () => {
    // Group A lacks "Mid"; group B shows Low < Mid < High. First-seen would give Low, High, Mid.
    const v = createVisual(pkg).update({ categories: [
        field("Grp", "T.Grp", ["A", "A", "B", "B", "B"]), field("Level", "T.Level", ["Low", "High", "Low", "Mid", "High"]),
    ] });
    assert.deepStrictEqual(chipRaws(v), ["A", "B", "Low", "Mid", "High"]);
});

check("m: conflicting group orders (a cycle) fall back to first-seen order", () => {
    const v = createVisual(pkg).update({ categories: [
        field("Grp", "T.Grp", ["A", "A", "B", "B"]), field("Level", "T.Level", ["Y", "X", "X", "Y"]),
    ] });
    assert.deepStrictEqual(chipRaws(v), ["A", "B", "Y", "X"]);
});

check("n: a third field is grouped by both fields before it", () => {
    // Inside (P,1) and (Q,1) the third column runs c, a; merged across groups it stays c, a, b.
    const v = createVisual(pkg, { width: 1600 }).update({ categories: [
        field("F1", "T.F1", ["P", "P", "P", "Q", "Q"]), field("F2", "T.F2", ["1", "1", "2", "1", "1"]),
        field("F3", "T.F3", ["c", "a", "b", "c", "a"]),
    ] });
    assert.deepStrictEqual(chipRaws(v), ["P", "Q", "1", "2", "c", "a", "b"]);
});

check("o: a Relate by measure bound with the Fields renders the same sections and emits no error", () => {
    const v = createVisual(pkg, { width: 1600 }).update({
        categories: [field("Period", "Period.Period", PROBE_E.map(r => r[1])), field("Centre", "Centre.Centre", PROBE_E.map(r => r[0]))],
        values: [{ roles: { relateBy: true }, displayName: "Total Calls", queryName: "Calls.Total Calls", type: { numeric: true }, values: PROBE_E.map((_, i) => i + 1) }],
    });
    assert.deepStrictEqual(v.calls.renderingFailed, []);
    assert.deepStrictEqual(v.sectionLabels(), ["PERIOD:", "CENTRE:"]);
});

check("p: capabilities add relateBy as an optional Measure role (max 1) bound to categorical values", () => {
    const caps = require("./harness.cjs").readPackage(pkg).capabilities;
    const role = caps.dataRoles.find(r => r.name === "relateBy");
    assert.ok(role && role.kind === "Measure", "relateBy is a Measure role");
    const m = caps.dataViewMappings[0];
    assert.deepStrictEqual(m.conditions[0].relateBy, { max: 1 });
    // #1192 adds the Status measure as the second binding; the full list stays pinned.
    assert.deepStrictEqual(m.categorical.values.select[0], { bind: { to: "relateBy" } });
    assert.strictEqual(m.categorical.values.select.length, 2);
    assert.deepStrictEqual(m.categorical.values.select[1], { bind: { to: "status" } });
    assert.deepStrictEqual(Object.keys(m.categorical.values), ["select"]);
});

let passed = 0, failed = 0;
for (const [name, fn] of checks) {
    try { fn(); passed++; console.log(`PASS ${name}`); }
    catch (e) { failed++; console.log(`FAIL ${name}\n     ${String(e.message).split("\n").join("\n     ")}`); }
}
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
