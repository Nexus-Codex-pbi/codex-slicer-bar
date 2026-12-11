// #1191 bar alignment + section layout, measured in real layout (headless Chrome).
//
//   node tests/align.cjs <pkg.pbiviz> [--shots <dir>]
//
// Every case runs in both host modes (see layout.cjs): a setting that works must
// land the bar in the same place whether or not the host gives the visual's
// parent a definite height. Boxes are asserted to within TOL px.
// Prints PASS/FAIL per check and "N passed, M failed"; exit 1 on any fail.
"use strict";
const fs = require("fs");
const path = require("path");
const { openBrowser, loadVisual } = require("./layout.cjs");

const args = process.argv.slice(2);
const pkg = args[0];
const shotsDir = args.includes("--shots") ? args[args.indexOf("--shots") + 1] : null;
if (!pkg) { console.error("usage: align.cjs <pkg.pbiviz> [--shots <dir>]"); process.exit(2); }
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

const W = 600, H = 300, PAD = 12, TOL = 1;
const field = (displayName, queryName, values) => ({ roles: { fields: true }, displayName, queryName, values });
const twoFields = (slicerBar = {}, extra = {}) => ({
    categories: [
        field("Period", "DimPeriod.Period", ["Q1", "Q1", "Q2", "Q2"]),
        field("Centre", "DimCentre.Centre", ["Sydney", "Perth", "Sydney", "Perth"]),
    ],
    objects: Object.assign({ slicerBar }, extra),
});
// Six values per section with Max visible chips 3: each section overflows into "+3 more".
const SIX = ["A", "B", "C", "D", "E", "F"];
const overflowFields = slicerBar => ({
    categories: [
        field("Period", "DimPeriod.Period", SIX.flatMap(p => SIX.map(() => `P${p}`))),
        field("Centre", "DimCentre.Centre", SIX.flatMap(() => SIX.map(c => `C${c}`))),
    ],
    objects: { slicerBar: Object.assign({ defaultDisplayMode: "chips", maxVisibleChips: 3 }, slicerBar) },
});

const near = (actual, expected, what) => {
    if (!(Math.abs(actual - expected) <= TOL)) throw new Error(`${what}: ${actual.toFixed(2)} not within ${TOL}px of ${expected}`);
};
const atLeast = (actual, min, what) => {
    if (!(actual >= min)) throw new Error(`${what}: ${actual.toFixed(2)} < ${min}`);
};
const centreX = r => (r.left + r.right) / 2;
const centreY = r => (r.top + r.bottom) / 2;

function horizontal(m, h) {
    const c = m.content;
    if (h === "left") { near(c.left, PAD, "content left"); near(m.labels[0].left, PAD, "first label left"); }
    if (h === "right") { near(c.right, W - PAD, "content right"); atLeast(m.labels[0].left, PAD + 20, "first label moved off the left edge"); }
    if (h === "center") {
        near(centreX(c), W / 2, "content centre x");
        // Without this a left bar whose Clear All sits on the right edge also "centres".
        atLeast(m.labels[0].left, PAD + 20, "first label moved off the left edge");
    }
}
function vertical(m, v) {
    if (v === "top") near(m.row.top, 0, "bar top");
    if (v === "middle") near(centreY(m.row), H / 2, "bar centre y");
    if (v === "bottom") near(m.row.bottom, H, "bar bottom");
}

const cases = [];
for (const h of ["left", "center", "right"]) {
    for (const v of ["top", "middle", "bottom"]) {
        cases.push({ name: `h=${h} v=${v}`, shot: `grid_${h}_${v}`, spec: twoFields({ barAlignHorizontal: h, barAlignVertical: v }),
            assert: m => { horizontal(m, h); vertical(m, v); } });
    }
}
cases.push({ name: "defaults: Auto + Top = left, top (1.1.1.18 layout)", spec: twoFields(),
    assert: m => { horizontal(m, "left"); vertical(m, "top"); } });
cases.push({ name: "Auto + Fan Left = right", shot: "auto_fanleft", spec: twoFields({ fanDirection: "left" }),
    assert: m => { horizontal(m, "right"); vertical(m, "top"); } });
cases.push({ name: "Left beats Fan Left", spec: twoFields({ fanDirection: "left", barAlignHorizontal: "left" }),
    assert: m => horizontal(m, "left") });
cases.push({ name: "two rows: one row per section, stacked", shot: "tworows_left_top", spec: twoFields({ sectionLayout: "stacked" }),
    assert: m => {
        if (m.sectionRows.length !== 2) throw new Error(`section rows: ${m.sectionRows.length}`);
        const [a, b] = m.sectionRows;
        atLeast(b.top, a.bottom, "row 2 below row 1");
        near(m.labels[0].left, m.labels[1].left, "labels line up");
        if (!(m.labels[0].top >= a.top && m.labels[0].bottom <= a.bottom && m.labels[1].top >= b.top)) throw new Error("labels not in their own rows");
        horizontal(m, "left"); vertical(m, "top");
    } });
cases.push({ name: "two rows + Centre + Middle: the stack is centred", shot: "tworows_center_middle",
    spec: twoFields({ sectionLayout: "stacked", barAlignHorizontal: "center", barAlignVertical: "middle" }),
    assert: m => {
        if (m.sectionRows.length !== 2) throw new Error(`section rows: ${m.sectionRows.length}`);
        horizontal(m, "center"); vertical(m, "middle");
        near(centreY({ top: m.sectionRows[0].top, bottom: m.sectionRows[1].bottom }), H / 2, "stack centre y");
    } });
cases.push({ name: "two rows + Right + Bottom", shot: "tworows_right_bottom",
    spec: twoFields({ sectionLayout: "stacked", barAlignHorizontal: "right", barAlignVertical: "bottom" }),
    assert: m => { horizontal(m, "right"); vertical(m, "bottom"); } });
for (const h of ["left", "center", "right"]) {
    cases.push({ name: `two rows, overflow: Max visible chips 3 kept, "+3 more" per row, panel inside the visual (h=${h})`,
        shot: h === "center" ? "tworows_overflow_center" : null,
        spec: overflowFields({ sectionLayout: "stacked", barAlignHorizontal: h, barAlignVertical: "middle" }),
        panel: "+3 more",
        assert: (m, panel) => {
            if (m.sectionRows.length !== 2) throw new Error(`section rows: ${m.sectionRows.length}`);
            horizontal(m, h); vertical(m, "middle");
            if (m.chips !== 6) throw new Error(`chips: ${m.chips}, want 3 per section`);
            if (m.overflowTriggers.filter(t => t.startsWith("+3 more")).length !== 2) throw new Error(`overflow triggers: ${JSON.stringify(m.overflowTriggers)}`);
            if (!panel) throw new Error("no fan-out panel opened");
            if (panel.left < 0 || panel.top < 0 || panel.right > W || panel.bottom > H) throw new Error(`panel out of bounds: ${JSON.stringify(panel)}`);
        } });
}
for (const h of ["center", "right"]) {
    cases.push({ name: `one row too wide for the visual: starts left, panel inside (h=${h}, Fan Left)`,
        spec: overflowFields({ barAlignHorizontal: h, fanDirection: "left" }), panel: "+3 more",
        // Two sections of 3 chips + "+3 more" are wider than 600px: "safe" alignment
        // falls back to the start, so the row scrolls exactly as a left bar does today.
        assert: (m, panel) => {
            atLeast(m.content.width, W - 2 * PAD + 1, "bar wider than the visual");
            near(m.content.left, PAD, "overflowing bar starts at the left edge (scrolls, nothing clipped)");
            if (!panel) throw new Error("no fan-out panel opened");
            if (panel.left < 0 || panel.top < 0 || panel.right > W || panel.bottom > H) throw new Error(`panel out of bounds: ${JSON.stringify(panel)}`);
        } });
}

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
                const panel = c.panel ? await v.openPanel(c.panel) : null;
                if (shotsDir && c.shot && hostSized && panel) await v.page.screenshot({ path: path.join(shotsDir, `${c.shot}_panel.png`) });
                c.assert(m, panel);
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
