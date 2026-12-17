// 1.1.1.23: Advanced mode (Category or Label bound) with Fields also bound.
// Neil 2026-12-15 had Period in Fields AND in Category; every Fields group was
// greyed with the reason only in a hover tooltip, and he read it as a frozen pane.
//
//   node tests/advanced_mode.cjs <pkg.pbiviz> [--base <1.1.1.22.pbiviz>] [--shots <dir>]
//
// Pane: Advanced + Fields shows NO per-field groups, one disabled group whose
// text says why. Bar: an "Fields ignored" note in edit mode only. With --base,
// everything that is not Advanced + Fields renders the same DOM and pane as
// the base package in view and edit mode.
// Prints PASS/FAIL per check and "N passed, M failed"; exit 1 on any fail.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { createVisual } = require("./harness.cjs");
const cases = require("./legacy_cases.cjs");

const args = process.argv.slice(2);
const pkg = args[0];
const opt = name => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const base = opt("--base");
const shotsDir = opt("--shots");
if (!pkg) { console.error("usage: advanced_mode.cjs <pkg.pbiviz> [--base <pkg>] [--shots <dir>]"); process.exit(2); }

const NOTE = "Advanced mode: Category or Label is in use, so these Fields settings don't apply. Remove Category and Label to use them.";
const HINT = "Fields ignored: Category/Label in use";
const VIEW = { viewMode: 0 }, EDIT = { viewMode: 1 }, FOCUS = { viewMode: 2 };

const field = (name, values, objects) => Object.assign(
    { roles: { fields: true }, displayName: name, queryName: `Dim${name}.${name}`, values }, objects ? { objects } : {});
const category = { roles: { category: true }, displayName: "Period", queryName: "DimPeriod.Period", values: ["Q1", "Q2", "Q1", "Q2"] };
const label = { roles: { label: true }, displayName: "Label", queryName: "Config.Label", values: ["a", "b", "c", "d"] };
const PERIOD = ["Q1", "Q2", "Q1", "Q2"], REGION = ["North", "North", "South", "South"];
const fieldsOnly = (ov = {}) => ({ categories: [field("Period", PERIOD, ov[0]), field("Region", REGION, ov[1])] });
const advancedWithFields = (ov = {}) => ({ categories: [category, field("Period", PERIOD, ov[0]), field("Region", REGION, ov[1])] });
const advancedOnly = () => ({ categories: [category] });

const checks = [];
const check = (name, fn) => checks.push([name, fn]);
const fieldsCard = v => v.visual.getFormattingModel().cards.find(c => c.uid.startsWith("sectionOverride"));
const hint = v => v.document.querySelector(".osb-fields-ignored");
function allUids(model) {
    const out = [];
    const add = o => { if (o && o.uid !== undefined) out.push(o.uid); };
    for (const c of model.cards) { add(c); add(c.topLevelToggle); for (const g of c.groups || []) { add(g); add(g.topLevelToggle); for (const s of g.slices || []) add(s); } }
    return out;
}

// ── P2: the pane in Advanced + Fields ──────────────────────────────────────
for (const [name, spec] of [["Category + 2 Fields", advancedWithFields()], ["Label + 1 Field", { categories: [label, field("Region", REGION)] }]]) {
    check(`${name}: no per-field groups, one disabled group with the reason as text`, () => {
        const v = createVisual(pkg).update(spec, EDIT);
        const card = fieldsCard(v);
        assert.ok(card, "card present");
        assert.strictEqual(card.groups.length, 1);
        const g = card.groups[0];
        assert.ok(!/fieldSection/.test(g.uid), `group uid ${g.uid}`);
        assert.strictEqual(g.displayName, "Advanced mode is on");
        assert.strictEqual(g.disabled, true);
        assert.strictEqual(g.slices.length, 1);
        assert.strictEqual(g.slices[0].control.type, "TextInput");
        assert.strictEqual(g.slices[0].control.properties.value, NOTE);
        const d = g.slices[0].control.properties.descriptor;
        assert.deepStrictEqual([d.objectName, d.propertyName, d.selector], ["sectionOverride", "advancedNote", undefined]);
        const uids = allUids(v.visual.getFormattingModel());
        assert.deepStrictEqual(uids.filter((u, i) => uids.indexOf(u) !== i), [], "duplicate uids");
        assert.deepStrictEqual(v.calls.renderingFailed, []);
    });
}
check("saved per-field values survive Advanced mode and apply once Category is removed", () => {
    const ov = { 0: { sectionOverride: { displayMode: "dropdown" } }, 1: { sectionOverride: { displayMode: "chips" } } };
    const v = createVisual(pkg).update(advancedWithFields(ov), EDIT);
    assert.strictEqual(fieldsCard(v).groups.length, 1);
    v.update(fieldsOnly(ov), EDIT);
    assert.strictEqual(v.document.querySelectorAll(".osb-dropdown-trigger").length, 1, "Period is a dropdown");
    assert.ok(v.chip("Region", "North"), "Region is chips");
    assert.deepStrictEqual(fieldsCard(v).groups.map(g => g.slices[0].control.properties.value.value), ["dropdown", "chips"]);
});

// ── P3: the edit-mode note on the bar ──────────────────────────────────────
check("Advanced + Fields, edit mode: note on the bar", () => {
    const v = createVisual(pkg).update(advancedWithFields(), EDIT);
    assert.ok(hint(v), "no note");
    assert.strictEqual(hint(v).textContent, HINT);
    assert.strictEqual(hint(v).getAttribute("title"), NOTE);
    assert.strictEqual(hint(v).getAttribute("tabindex"), null);
    assert.strictEqual(hint(v).parentElement, v.document.querySelector(".osb-slicer-row"));
});
check("Advanced + Fields, in-focus edit: note on the bar", () => {
    assert.ok(hint(createVisual(pkg).update(advancedWithFields(), FOCUS)));
});
check("Advanced + Fields, reading view (viewMode 0): no note", () => {
    assert.strictEqual(hint(createVisual(pkg).update(advancedWithFields(), VIEW)), null);
});
check("Advanced + Fields, viewMode absent: no note", () => {
    assert.strictEqual(hint(createVisual(pkg).update(advancedWithFields())), null);
});
check("Advanced only (Fields unbound), edit mode: no note", () => {
    assert.strictEqual(hint(createVisual(pkg).update(advancedOnly(), EDIT)), null);
});
check("Fields only, edit mode: no note", () => {
    assert.strictEqual(hint(createVisual(pkg).update(fieldsOnly(), EDIT)), null);
});
check("edit then view: note goes away", () => {
    const v = createVisual(pkg).update(advancedWithFields(), EDIT);
    v.update(advancedWithFields(), VIEW);
    assert.strictEqual(hint(v), null);
});

// ── P1: everything else = base ─────────────────────────────────────────────
if (base) {
    const same = (label, run) => check(label, () => {
        const a = run(base), b = run(pkg);
        assert.strictEqual(b.snapshot(), a.snapshot(), "dom");
        assert.strictEqual(b.pane(), a.pane(), "pane");
        assert.deepStrictEqual(b.calls.applyJsonFilter, a.calls.applyJsonFilter, "filters");
    });
    for (const [mname, mode] of [["no viewMode", undefined], ["view", VIEW], ["edit", EDIT]]) {
        for (const c of cases) {
            same(`${mname} = base: ${c.name}`, p => {
                const v = createVisual(p);
                for (const [op, a, b] of c.steps) {
                    if (op === "update") v.update(a, Object.assign({}, b, mode));
                    else v.click(v.chip(a, b));
                }
                return v;
            });
        }
        same(`${mname} = base: Fields only, 2 fields with saved modes`,
            p => createVisual(p).update(fieldsOnly({ 0: { sectionOverride: { displayMode: "dropdown" } } }), mode));
        same(`${mname} = base: Advanced only`, p => createVisual(p).update(advancedOnly(), mode));
    }
    check("Advanced + Fields in view mode: bar DOM = base (only the pane differs)", () => {
        const a = createVisual(base).update(advancedWithFields(), VIEW), b = createVisual(pkg).update(advancedWithFields(), VIEW);
        assert.strictEqual(b.snapshot(), a.snapshot());
    });
}

(async () => {
    let pass = 0, fail = 0;
    for (const [name, fn] of checks) {
        try { fn(); console.log(`PASS ${name}`); pass++; } catch (e) { console.log(`FAIL ${name}: ${e.message}`); fail++; }
    }
    if (shotsDir) {
        // A look at the note in real layout (not an assertion).
        fs.mkdirSync(shotsDir, { recursive: true });
        const { openBrowser, loadVisual } = require("./layout.cjs");
        const browser = await openBrowser();
        try {
            for (const [name, vm] of [["advanced-fields-edit", 1], ["advanced-fields-view", 0]]) {
                const v = await loadVisual(browser, pkg, advancedWithFields(), { width: 600, height: 120 });
                await v.page.evaluate((s, m) => {
                    window.__visual.update({ dataViews: [dataView(s)], viewport: window.__viewport, type: 2, viewMode: m });   // eslint-disable-line no-undef
                }, advancedWithFields(), vm);
                await v.page.screenshot({ path: path.join(shotsDir, `${name}.png`) });
                await v.page.close();
            }
        } finally { await browser.close(); }
    }
    console.log(`${pass} passed, ${fail} failed (${createVisual(pkg).version})`);
    process.exit(fail ? 1 : 0);
})();
