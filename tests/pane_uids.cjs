// 1.1.1.22: every uid in the format pane model is unique (formatting-model-api.d.ts
// "A unique Identifier"). Up to 1.1.1.21 the Fields sections card repeated
// sectionOverride-displayMode / -selectionMode / -defaultValue once per bound
// field; suspected cause of the Desktop pane freeze (Neil 2026-12-15).
//
//   node tests/pane_uids.cjs <pkg.pbiviz>
//
// Also proves the de-duplication leaves the per-field binding alone: the
// descriptors keep their metadata selector, and a different saved displayMode
// on field 1 and field 2 still renders per field.
// Prints PASS/FAIL per check and "N passed, M failed"; exit 1 on any fail.
"use strict";
const assert = require("assert");
const { createVisual } = require("./harness.cjs");

const pkg = process.argv[2];
if (!pkg) { console.error("usage: pane_uids.cjs <pkg.pbiviz>"); process.exit(2); }

const NAMES = ["Region", "Period", "Centre", "Product", "Channel"];
const VALUES = [["North", "South"], ["Q1", "Q2"], ["Sydney", "Perth"], ["Bikes", "Cars"], ["Web", "Store"]];
const field = (i, objects) => Object.assign(
    { roles: { fields: true }, displayName: NAMES[i], queryName: `Dim${NAMES[i]}.${NAMES[i]}`, values: VALUES[i] },
    objects ? { objects } : {});
const fields = (n, perField = {}, objects = {}) => ({ categories: Array.from({ length: n }, (_, i) => field(i, perField[i])), objects });
const SVG = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>').toString("base64");

/** Every uid in the model, in order: cards, toggles, groups, slices, container items. */
function allUids(model) {
    const out = [];
    const add = o => { if (o && o.uid !== undefined) out.push(o.uid); };
    for (const card of model.cards) {
        add(card); add(card.topLevelToggle);
        for (const g of card.groups || []) {
            add(g); add(g.topLevelToggle);
            for (const s of g.slices || []) add(s);
            for (const it of (g.container && g.container.containerItems) || []) { add(it); for (const s of it.slices || []) add(s); }
        }
    }
    return out;
}
const dups = uids => [...new Set(uids.filter((u, i) => uids.indexOf(u) !== i))];

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

for (const n of [1, 2, 3, 5]) {
    for (const [label, objects] of [["defaults", {}], ["logo on, auto height off", { logo: { show: true, image: SVG, autoHeight: false } }]]) {
        check(`${n} field(s), ${label}: no duplicate uids, ${n} Fields groups`, () => {
            const v = createVisual(pkg).update(fields(n, {}, objects));
            const model = v.visual.getFormattingModel();
            const uids = allUids(model);
            assert.deepStrictEqual(dups(uids), [], "duplicates");
            assert.ok(uids.every(u => typeof u === "string" && u.length), "empty uid");
            const card = model.cards.find(c => c.uid.startsWith("sectionOverride"));
            assert.strictEqual(card.groups.length, n);
            const selectors = card.groups.map(g => g.slices.map(s => s.control.properties.descriptor.selector.metadata));
            assert.deepStrictEqual(selectors, Array.from({ length: n }, (_, i) => Array(3).fill(`Dim${NAMES[i]}.${NAMES[i]}`)), "selectors per field");
        });
    }
}
check("Advanced mode (Category bound) + 3 Fields: no duplicate uids", () => {
    const spec = fields(3);
    spec.categories.unshift({ roles: { category: true }, displayName: "Store", queryName: "DimStore.Store", values: ["A", "B"] });
    const v = createVisual(pkg).update(spec);
    assert.deepStrictEqual(dups(allUids(v.visual.getFormattingModel())), []);
});
check("no dataView: no duplicate uids", () => {
    const v = createVisual(pkg).update(null);
    assert.deepStrictEqual(dups(allUids(v.visual.getFormattingModel())), []);
});
check("first field keeps its 1.1.1.21 uids; later fields get -1, -2 suffixes", () => {
    const v = createVisual(pkg).update(fields(3));
    const card = v.visual.getFormattingModel().cards.find(c => c.uid.startsWith("sectionOverride"));
    assert.deepStrictEqual(card.groups.map(g => g.slices.map(s => s.uid)), [
        ["sectionOverride-displayMode", "sectionOverride-selectionMode", "sectionOverride-defaultValue"],
        ["sectionOverride-displayMode-1", "sectionOverride-selectionMode-1", "sectionOverride-defaultValue-1"],
        ["sectionOverride-displayMode-2", "sectionOverride-selectionMode-2", "sectionOverride-defaultValue-2"],
    ]);
});

// ── Saved values still bind per field ──────────────────────────────────────
const triggers = v => [...v.document.querySelectorAll(".osb-dropdown-trigger")].map(t => t.textContent);
for (const [a, b] of [["dropdown", "chips"], ["chips", "dropdown"]]) {
    check(`saved displayMode field 1 = ${a}, field 2 = ${b}: each section renders as saved`, () => {
        const v = createVisual(pkg).update(fields(2, { 0: { sectionOverride: { displayMode: a } }, 1: { sectionOverride: { displayMode: b } } }));
        assert.strictEqual(!!v.chip("Region", "North"), a === "chips", "Region chips");
        assert.strictEqual(!!v.chip("Period", "Q1"), b === "chips", "Period chips");
        assert.strictEqual(triggers(v).length, 1, "one dropdown");
        const card = v.visual.getFormattingModel().cards.find(c => c.uid.startsWith("sectionOverride"));
        assert.deepStrictEqual(card.groups.map(g => g.slices[0].control.properties.value.value), [a, b], "pane shows each field's saved mode");
    });
}

let pass = 0, fail = 0;
for (const [name, fn] of checks) {
    try { fn(); console.log(`PASS ${name}`); pass++; } catch (e) { console.log(`FAIL ${name}: ${e.message}`); fail++; }
}
console.log(`${pass} passed, ${fail} failed (${createVisual(pkg).version})`);
process.exit(fail ? 1 : 0);
