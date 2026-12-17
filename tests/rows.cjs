// 1.1.1.24 Rows layout (Neil 2026-12-18): Section layout "Rows" (saved value
// 'stacked') lays the sections in a grid of "Number of rows" rows (default 2),
// filled left to right then down, columns aligned: 4 sections in 2 rows read
// as 2 x 2. Measured in real layout (headless Chrome), both host modes.
//
//   node tests/rows.cjs <pkg.pbiviz> [--shots <dir>]
//
// Prints PASS/FAIL per check and "N passed, M failed"; exit 1 on any fail.
"use strict";
const fs = require("fs");
const path = require("path");
const { openBrowser, loadVisual } = require("./layout.cjs");

const args = process.argv.slice(2);
const pkg = args[0];
const shotsDir = args.includes("--shots") ? args[args.indexOf("--shots") + 1] : null;
if (!pkg) { console.error("usage: rows.cjs <pkg.pbiviz> [--shots <dir>]"); process.exit(2); }
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

const W = 700, H = 300, TOL = 1;
const NAMES = ["Period", "Centre", "Product", "Channel", "Region"];
const VALUES = [["Q1", "Q2"], ["Sydney", "Perth"], ["Bikes", "Cars"], ["Web", "Store"], ["North", "South"]];
const fields = (n, slicerBar = {}) => ({
    categories: Array.from({ length: n }, (_, i) => ({
        roles: { fields: true }, displayName: NAMES[i], queryName: `Dim${NAMES[i]}.${NAMES[i]}`,
        values: Array.from({ length: 4 }, (_, k) => VALUES[i][k % 2]),
    })),
    objects: { slicerBar },
});

const near = (a, b, what) => { if (!(Math.abs(a - b) <= TOL)) throw new Error(`${what}: ${a.toFixed(2)} vs ${b.toFixed(2)}`); };
/** Labels grouped into visual rows by their top edge, each row ordered left to right. */
function gridOf(labels) {
    const rows = [];
    for (const l of labels) {
        const r = rows.find(row => Math.abs(row[0].top - l.top) <= TOL);
        if (r) r.push(l); else rows.push([l]);
    }
    rows.sort((a, b) => a[0].top - b[0].top);
    rows.forEach(r => r.sort((a, b) => a.left - b.left));
    return rows;
}
/** Expect `shape` labels per row, DOM order filling left to right then down, columns aligned. */
function expectGrid(m, shape) {
    if (m.labels.length !== shape.reduce((a, b) => a + b, 0)) throw new Error(`labels: ${m.labels.length}`);
    const rows = gridOf(m.labels);
    const got = rows.map(r => r.length);
    if (JSON.stringify(got) !== JSON.stringify(shape)) throw new Error(`rows x cols ${JSON.stringify(got)}, expected ${JSON.stringify(shape)}`);
    let k = 0;
    for (const r of rows) for (const l of r) { if (l.text !== m.labels[k].text) throw new Error(`fill order: ${l.text} at ${k}`); k++; }
    for (let c = 0; c < rows[0].length; c++) {
        for (let i = 1; i < rows.length; i++) if (rows[i][c]) near(rows[i][c].left, rows[0][c].left, `column ${c + 1} label left, row ${i + 1}`);
    }
    for (let i = 1; i < rows.length; i++) if (!(rows[i][0].top >= rows[i - 1][0].bottom)) throw new Error(`row ${i + 1} overlaps row ${i}`);
    return rows;
}

const cases = [
    { name: "4 sections, Rows default (2): 2 rows x 2 columns", shot: "rows_4x2_default", spec: fields(4, { sectionLayout: "stacked" }), assert: m => expectGrid(m, [2, 2]) },
    { name: "4 sections, rows 2: 2 rows x 2 columns", spec: fields(4, { sectionLayout: "stacked", sectionRows: 2 }), assert: m => expectGrid(m, [2, 2]) },
    { name: "4 sections, rows 1: one row", shot: "rows_4x1", spec: fields(4, { sectionLayout: "stacked", sectionRows: 1 }), assert: m => expectGrid(m, [4]) },
    { name: "4 sections, rows 4: one section per row", spec: fields(4, { sectionLayout: "stacked", sectionRows: 4 }), assert: m => expectGrid(m, [1, 1, 1, 1]) },
    { name: "5 sections, rows 2: 3 then 2, columns aligned", shot: "rows_5x2", spec: fields(5, { sectionLayout: "stacked", sectionRows: 2 }), assert: m => expectGrid(m, [3, 2]) },
    { name: "2 sections, rows 2: one section per row (the old stack)", spec: fields(2, { sectionLayout: "stacked", sectionRows: 2 }),
        assert: m => { const r = expectGrid(m, [1, 1]); near(r[0][0].left, 12, "first label left"); } },
    { name: "2 sections, rows 5: capped at the section count", spec: fields(2, { sectionLayout: "stacked", sectionRows: 5 }), assert: m => expectGrid(m, [1, 1]) },
    { name: "One row layout ignores Number of rows", spec: fields(4, { sectionLayout: "row", sectionRows: 2 }), assert: m => expectGrid(m, [4]) },
];

(async () => {
    const browser = await openBrowser();
    let passed = 0, failed = 0, version = "?";
    for (const hostSized of [true, false]) {
        for (const c of cases) {
            const label = `${hostSized ? "sized host" : "unsized host"} | ${c.name}`;
            try {
                const v = await loadVisual(browser, pkg, c.spec, { width: W, height: H, hostSized });
                version = v.version;
                const m = await v.measure();
                if (m.failed.length) throw new Error(`renderingFailed: ${m.failed.join("; ")}`);
                if (shotsDir && c.shot && hostSized) {
                    await v.page.evaluate(() => { document.body.style.background = "#d8dbe2"; });
                    await v.page.screenshot({ path: path.join(shotsDir, `${c.shot}.png`) });
                }
                c.assert(m);
                passed++; console.log(`PASS ${label}`);
                await v.page.close();
            } catch (e) {
                failed++; console.log(`FAIL ${label}: ${e.message}`);
            }
        }
    }
    await browser.close();
    console.log(`${passed} passed, ${failed} failed (${version})`);
    process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
