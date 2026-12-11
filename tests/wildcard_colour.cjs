// #1190: a colour swatch picked in Desktop must stick (Neil 2026-12-11: "Selected
// chip" / "Selected chip text" switch back to the blue).
//
//   node tests/wildcard_colour.cjs <pkg.pbiviz>
//
// Up to 1.1.1.17 the two chip colours carried a dataViewWildcard selector, so
// Desktop saved a picked constant ONLY as per-row objects (categories[0].objects[i])
// and nothing in metadata.objects: the render and the pane both read the default
// cyan. These cases put the swatch where Desktop puts it, and where the fixed
// visual makes Desktop put it (metadata.objects).
"use strict";
const assert = require("assert");
const { createVisual } = require("./harness.cjs");

const pkg = process.argv[2];
if (!pkg) { console.error("usage: wildcard_colour.cjs <pkg.pbiviz>"); process.exit(2); }

const field = (displayName, queryName, values) => ({ roles: { fields: true }, displayName, queryName, values });
const REGION = ["North", "North", "South", "South", "West", "West"];
const PERIOD = ["Q2", "Q1", "Q2", "Q1", "Q2", "Q1"];
const swatch = c => ({ solid: { color: c } });
/** Every row carries the same slicerBar objects, as Desktop saves a wildcard constant. */
const rowsWith = (props, n = REGION.length) => Array.from({ length: n }, () => ({ slicerBar: props }));
const spec = ({ objects = {}, rowObjects } = {}) => ({
    categories: [Object.assign(field("Region", "DimRegion.Region", REGION), rowObjects ? { rowObjects } : {}),
        field("Period", "DimPeriod.Period", PERIOD)],
    objects: Object.assign({ sectionOverride: { displayMode: "chips" } }, objects),
});
const DEFAULT_SELECTED = "#00d9ff";

function hasColour(html, hex) {
    const h = hex.toLowerCase();
    const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    return html.toLowerCase().includes(h) || html.includes(`rgb(${r}, ${g}, ${b})`);
}
function paneValue(v, prop) {
    const model = JSON.parse(v.pane());
    for (const card of model.cards) {
        const stack = [card];
        while (stack.length) {
            const n = stack.pop();
            if (n && typeof n === "object") {
                if (n.control?.properties?.descriptor?.propertyName === prop && n.control.properties.descriptor.objectName === "slicerBar") {
                    return { value: n.control.properties.value?.value, descriptor: n.control.properties.descriptor };
                }
                for (const k of Object.keys(n)) stack.push(n[k]);
            }
        }
    }
    return null;
}
/** A selected chip exists (single select picks the first row by default when clicked). */
function selectFirst(v) {
    const chip = v.document.querySelector(".osb-period-chip");
    v.click(chip);
    return v;
}

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check("W1 chipColor saved per-row only (Desktop wildcard save) paints the selected chip", () => {
    const v = selectFirst(createVisual(pkg).update(spec({ rowObjects: rowsWith({ chipColor: swatch("#ff00aa") }) })));
    assert.deepStrictEqual(v.calls.renderingFailed, []);
    assert.ok(hasColour(v.snapshot(), "#ff00aa"), "selected chip does not use the saved #ff00aa");
});
check("W2 chipColor saved per-row only shows in the pane (no snap back to blue)", () => {
    const v = createVisual(pkg).update(spec({ rowObjects: rowsWith({ chipColor: swatch("#ff00aa") }) }));
    const p = paneValue(v, "chipColor");
    assert.ok(p, "no chipColor slice in pane");
    assert.strictEqual(String(p.value).toLowerCase(), "#ff00aa");
});
check("W3 chipTextColor saved per-row only paints the selected chip text and shows in the pane", () => {
    const v = selectFirst(createVisual(pkg).update(spec({ rowObjects: rowsWith({ chipTextColor: swatch("#123456") }) })));
    assert.ok(hasColour(v.snapshot(), "#123456"), "selected chip text does not use the saved #123456");
    assert.strictEqual(String(paneValue(v, "chipTextColor").value).toLowerCase(), "#123456");
});
check("W4 new saves persist card-level: chipColor / chipTextColor descriptors carry no selector", () => {
    const v = createVisual(pkg).update(spec());
    for (const prop of ["chipColor", "chipTextColor"]) {
        const p = paneValue(v, prop);
        assert.ok(p, `no ${prop} slice`);
        assert.strictEqual(p.descriptor.selector, undefined, `${prop} still has selector ${JSON.stringify(p.descriptor.selector)}`);
    }
});
check("W5 card-level chipColor (metadata.objects) paints and shows in the pane", () => {
    const v = selectFirst(createVisual(pkg).update(spec({ objects: { slicerBar: { chipColor: swatch("#ff00aa") } } })));
    assert.ok(hasColour(v.snapshot(), "#ff00aa"));
    assert.strictEqual(String(paneValue(v, "chipColor").value).toLowerCase(), "#ff00aa");
});
check("W6 card-level value wins over an older per-row save", () => {
    const v = selectFirst(createVisual(pkg).update(spec({
        objects: { slicerBar: { chipColor: swatch("#00aa44") } },
        rowObjects: rowsWith({ chipColor: swatch("#ff00aa") }),
    })));
    const html = v.snapshot();
    assert.ok(hasColour(html, "#00aa44") && !hasColour(html, "#ff00aa"));
});
check("W7 rows that disagree (a rule's per-row output) are not taken as the constant", () => {
    const rows = rowsWith({ chipColor: swatch("#ff00aa") });
    rows[3] = { slicerBar: { chipColor: swatch("#aa00ff") } };
    const v = createVisual(pkg).update(spec({ rowObjects: rows }));
    assert.strictEqual(String(paneValue(v, "chipColor").value).toLowerCase(), DEFAULT_SELECTED);
});
check("W8 labelColor (card-level, no selector) paints the section labels and shows in the pane", () => {
    const v = createVisual(pkg).update(spec({ objects: { slicerBar: { labelColor: swatch("#aa3300") } } }));
    const label = v.document.querySelector(".osb-slicer-label");
    assert.ok(label && hasColour(label.outerHTML + (label.getAttribute("style") || ""), "#aa3300"), "label not #aa3300");
    assert.strictEqual(String(paneValue(v, "labelColor").value).toLowerCase(), "#aa3300");
});

let passed = 0, failed = 0;
for (const [name, fn] of checks) {
    try { fn(); passed++; console.log(`PASS ${name}`); }
    catch (e) { failed++; console.log(`FAIL ${name}: ${e.message.split("\n")[0]}`); }
}
console.log(`${passed} passed, ${failed} failed (${require("./harness.cjs").readPackage(pkg).visual.version})`);
process.exit(failed ? 1 : 0);
