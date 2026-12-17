// #1192 Status chip: an optional Status measure shown as a chip that cannot be
// clicked (Neil 2026-12-11: [Last Complete Load] → "Data to 10/12/2026").
//
//   node tests/status_chip.cjs <pkg.pbiviz> [--base <1.1.1.19.pbiviz>] [--shots <dir>]
//
// jsdom (harness.cjs) for text, selection and pane checks; headless Chrome
// (layout.cjs) for alignment. With --base, the Status well EMPTY must render
// the same DOM (jsdom) and the same pixels (Chrome) as the base package.
// Dates are built in local time: Power BI hands a date to a visual as a Date at
// local midnight, and the shared dateFormat reads the local calendar day.
// Prints PASS/FAIL per check and "N passed, M failed"; exit 1 on any fail.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { createVisual } = require("./harness.cjs");
const { openBrowser, loadVisual } = require("./layout.cjs");

const args = process.argv.slice(2);
const pkg = args[0];
const opt = name => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const base = opt("--base");
const shotsDir = opt("--shots");
if (!pkg) { console.error("usage: status_chip.cjs <pkg.pbiviz> [--base <pkg>] [--shots <dir>]"); process.exit(2); }
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

// Layout width 800: two sections + Clear all + the chip overflow 600 px, and an
// overflowing bar starts left by design ("safe" alignment, align.cjs).
const W = 600, LW = 800, H = 300, PAD = 12, TOL = 1;
const field = (displayName, queryName, values) => ({ roles: { fields: true }, displayName, queryName, values });
const status = (values, { format, type } = {}) => ({
    roles: { status: true }, displayName: "Last Complete Load", queryName: "Measures.Last Complete Load",
    type: type || { dateTime: true }, format, values,
});
const twoFields = (values, objects = {}) => ({
    categories: [
        field("Period", "DimPeriod.Period", ["Q1", "Q1", "Q2", "Q2"]),
        field("Centre", "DimCentre.Centre", ["Sydney", "Perth", "Sydney", "Perth"]),
    ],
    values: values ? [values] : [],
    objects,
});
const DEC = d => new Date(2026, 11, d);          // local midnight, as Power BI hands it
const ROWS4 = d => [DEC(d), DEC(d), DEC(d), DEC(d)];
const DARK = { background: { backgroundColor: { solid: { color: "#0b0f1a" } }, transparency: 0 } };

const statusEl = v => v.document.querySelector(".osb-status-chip");
const statusText = v => (statusEl(v) ? statusEl(v).textContent : null);

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

// ── Text ───────────────────────────────────────────────────────────────────
check("date measure, format dd/MM/yyyy → 10/12/2026", () => {
    const v = createVisual(pkg).update(twoFields(status(ROWS4(10), { format: "dd/MM/yyyy" })));
    assert.strictEqual(statusText(v), "10/12/2026");
});
check("prefix \"Data to\" → \"Data to 10/12/2026\"", () => {
    const v = createVisual(pkg).update(twoFields(status(ROWS4(10), { format: "dd/MM/yyyy" }), { statusChip: { prefix: "Data to" } }));
    assert.strictEqual(statusText(v), "Data to 10/12/2026");
    assert.strictEqual(statusEl(v).getAttribute("aria-label"), "Data to 10/12/2026");
});
check("a different format: d MMM yyyy → 10 Dec 2026", () => {
    const v = createVisual(pkg).update(twoFields(status(ROWS4(10), { format: "d MMM yyyy" })));
    assert.strictEqual(statusText(v), "10 Dec 2026");
});
check("a different format: yyyy-MM-dd → 2026-12-10", () => {
    const v = createVisual(pkg).update(twoFields(status(ROWS4(10), { format: "yyyy-MM-dd" })));
    assert.strictEqual(statusText(v), "2026-12-10");
});
check("rows with differing dates → the latest is shown", () => {
    const v = createVisual(pkg).update(twoFields(status([DEC(8), null, DEC(10), DEC(9)], { format: "dd/MM/yyyy" })));
    assert.strictEqual(statusText(v), "10/12/2026");
});
check("text measure shows as written (first non-blank row)", () => {
    const v = createVisual(pkg).update(twoFields(status([null, "Loaded OK", "Other", ""], { type: { text: true } })));
    assert.strictEqual(statusText(v), "Loaded OK");
});
check("number measure uses the shared number formatter with its format (#,0.00)", () => {
    const v = createVisual(pkg).update(twoFields(status([null, 1234.5, 2, 3], { type: { numeric: true }, format: "#,0.00" })));
    assert.strictEqual(statusText(v), "1,234.50");
});
check("null → no chip", () => {
    const v = createVisual(pkg).update(twoFields(status([null, null, null, null], { format: "dd/MM/yyyy" })));
    assert.strictEqual(statusEl(v), null);
});
check("all blank (null and empty) → no chip", () => {
    const v = createVisual(pkg).update(twoFields(status([null, "", null, ""], { type: { text: true } })));
    assert.strictEqual(statusEl(v), null);
});
check("Show off → no chip", () => {
    const v = createVisual(pkg).update(twoFields(status(ROWS4(10), { format: "dd/MM/yyyy" }), { statusChip: { show: false } }));
    assert.strictEqual(statusEl(v), null);
});
check("no Category or Fields bound: one row, the chip alone", () => {
    const v = createVisual(pkg).update({ categories: [], values: [status([DEC(10)], { format: "dd/MM/yyyy" })] });
    assert.strictEqual(statusText(v), "10/12/2026");
    assert.strictEqual(v.document.querySelectorAll(".osb-slicer-label").length, 0);
    assert.deepStrictEqual(v.calls.renderingFailed, []);
});

// ── Not selectable ─────────────────────────────────────────────────────────
check("chip is not a button: span, role=status, no tabindex, not aria-pressed", () => {
    const v = createVisual(pkg).update(twoFields(status(ROWS4(10), { format: "dd/MM/yyyy" })));
    const el = statusEl(v);
    assert.strictEqual(el.tagName, "SPAN");
    assert.strictEqual(el.getAttribute("role"), "status");
    assert.strictEqual(el.hasAttribute("tabindex"), false);
    assert.strictEqual(el.hasAttribute("aria-pressed"), false);
    assert.strictEqual(el.hasAttribute("data-focus-key"), false);
});
check("click, Enter and Space on the chip: no select, no clear, no filter, no selection change", () => {
    const v = createVisual(pkg).update(twoFields(status(ROWS4(10), { format: "dd/MM/yyyy" })));
    const sm = v.visual.selectionManager;
    let selects = 0, clears = 0;
    sm.select = () => { selects++; return Promise.resolve([]); };
    sm.clear = () => { clears++; return Promise.resolve(); };
    const filtersBefore = v.calls.applyJsonFilter.length;
    const selBefore = JSON.stringify(v.selectedChips());
    v.click(statusEl(v));
    for (const key of ["Enter", " "]) {
        statusEl(v).dispatchEvent(new v.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    }
    assert.strictEqual(selects, 0, "selectionManager.select calls");
    assert.strictEqual(clears, 0, "selectionManager.clear calls");
    assert.strictEqual(v.calls.applyJsonFilter.length, filtersBefore, "applyJsonFilter calls");
    assert.strictEqual(JSON.stringify(v.selectedChips()), selBefore);
    assert.strictEqual(statusText(v), "10/12/2026");
});
check("Clear all leaves the chip", () => {
    const v = createVisual(pkg).update(twoFields(status(ROWS4(10), { format: "dd/MM/yyyy" }), { statusChip: { prefix: "Data to" } }));
    v.click(v.chip("Period", "Q1"));
    assert.deepStrictEqual(v.selectedChips(), [["Period", "Q1"]]);
    v.click(v.document.querySelector(".osb-clear-all"));
    assert.deepStrictEqual(v.selectedChips(), []);
    assert.strictEqual(statusText(v), "Data to 10/12/2026");
});

// ── Position ───────────────────────────────────────────────────────────────
check("position End (default): the last bar item, after the active count", () => {
    const v = createVisual(pkg).update(twoFields(status(ROWS4(10), { format: "dd/MM/yyyy" })));
    const row = v.document.querySelector(".osb-slicer-row");
    assert.strictEqual(row.lastElementChild, statusEl(v));
    assert.ok(statusEl(v).previousElementSibling.classList.contains("osb-total-active"));
});
check("position Start: the first bar item, then a separator, then the first section", () => {
    const v = createVisual(pkg).update(twoFields(status(ROWS4(10), { format: "dd/MM/yyyy" }), { statusChip: { position: "start" } }));
    const row = v.document.querySelector(".osb-slicer-row");
    assert.strictEqual(row.firstElementChild, statusEl(v));
    assert.ok(statusEl(v).nextElementSibling.classList.contains("osb-slicer-sep"));
    assert.ok(statusEl(v).nextElementSibling.nextElementSibling.classList.contains("osb-slicer-label"));
});
check("position Start with an inline title: after the title and its separator", () => {
    const v = createVisual(pkg).update(twoFields(status(ROWS4(10), { format: "dd/MM/yyyy" }), {
        statusChip: { position: "start" }, slicerBar: { titleInline: true },
        titleSettings: { showTitle: true, titleText: "SALES" },
    }));
    const kids = [...v.document.querySelector(".osb-slicer-row").children];
    assert.strictEqual(kids.indexOf(statusEl(v)), 2);
    assert.ok(kids[0].classList.contains("osb-slicer-title"));
});

// ── Pane ───────────────────────────────────────────────────────────────────
check("pane: Status chip card shown only while the Status well is bound", () => {
    const cards = v => JSON.parse(v.pane()).cards.map(c => c.uid);
    const bound = createVisual(pkg).update(twoFields(status(ROWS4(10), { format: "dd/MM/yyyy" })));
    const unbound = createVisual(pkg).update(twoFields(null));
    assert.ok(cards(bound).includes("statusChip-card"), "bound: card present");
    assert.ok(!cards(unbound).includes("statusChip-card"), "unbound: card absent");
    const blank = createVisual(pkg).update(twoFields(status([null, null, null, null])));
    assert.ok(cards(blank).includes("statusChip-card"), "bound but blank: card present (Show stays reachable)");
});

// ── Empty well = 1.1.1.19 (jsdom DOM + pane) ───────────────────────────────
const EMPTY_SPECS = {
    "fields default": twoFields(null),
    "fields dark, Start set but no well": twoFields(null, Object.assign({ statusChip: { position: "start", prefix: "Data to" } }, DARK)),
    "fields stacked centre middle": twoFields(null, { slicerBar: { sectionLayout: "stacked", barAlignHorizontal: "center", barAlignVertical: "middle" } }),
};
if (base) {
    for (const [name, spec] of Object.entries(EMPTY_SPECS)) {
        check(`empty well, DOM and pane identical to base: ${name}`, () => {
            const a = createVisual(base).update(spec), b = createVisual(pkg).update(spec);
            assert.strictEqual(b.snapshot(), a.snapshot(), "dom");
            // 1.1.1.21 adds the Logo card to every pane, and 1.1.1.22 suffixes the
            // repeated Fields-section slice uids (-1, -2; tests/pane_uids.cjs); the
            // rest must not move.
            const noLogo = v => {
                const m = JSON.parse(v.pane());
                m.cards = m.cards.filter(c => !JSON.stringify(c).includes('"objectName":"logo"'));
                return JSON.stringify(m).replace(/"(sectionOverride-(?:displayMode|selectionMode|defaultValue))-\d+"/g, '"$1"');
            };
            assert.strictEqual(noLogo(b), noLogo(a), "pane minus Logo card");
        });
    }
}

// ── Layout (headless Chrome) ───────────────────────────────────────────────
// Dates cannot cross page.evaluate, so the status values travel as markers and
// are revived in the page before a second update().
const REVIVE = `window.__reviveUpdate = function (spec) {
    for (const m of spec.values || []) m.values = m.values.map(x => x && x.__date ? new Date(x.__date[0], x.__date[1], x.__date[2]) : x);
    window.__update(spec);
};`;
const dateMarker = d => ({ __date: [2026, 11, d] });
const layoutSpec = (statusObjects, extra = {}) => twoFields(
    status([dateMarker(10), dateMarker(10), dateMarker(10), dateMarker(10)], { format: "dd/MM/yyyy" }),
    Object.assign({ statusChip: Object.assign({ prefix: "Data to" }, statusObjects) }, extra));

async function render(browser, pkgPath, spec, size = {}) {
    const v = await loadVisual(browser, pkgPath, spec, Object.assign({ width: LW, height: H }, size));
    await v.page.addScriptTag({ content: REVIVE });
    await v.page.evaluate(s => window.__reviveUpdate(s), spec);
    await v.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    return v;
}
const statusBox = page => page.evaluate(() => {
    const el = document.querySelector(".osb-status-chip");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const label = document.querySelector(".osb-slicer-label").getBoundingClientRect();
    const cs = getComputedStyle(el), dot = getComputedStyle(el, "::before");
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, text: el.textContent,
        labelMid: (label.top + label.bottom) / 2, cursor: cs.cursor,
        background: cs.backgroundColor, borderColor: cs.borderTopColor, color: cs.color,
        dot: { width: dot.width, height: dot.height, background: dot.backgroundColor } };
});
const near = (actual, expected, what) => {
    if (!(Math.abs(actual - expected) <= TOL)) throw new Error(`${what}: ${actual.toFixed(2)} not within ${TOL}px of ${expected}`);
};

const layoutCases = [];
for (const position of ["end", "start"]) {
    for (const h of ["left", "center", "right"]) {
        for (const v of ["top", "middle", "bottom"]) {
            layoutCases.push({ name: `alignment with chip ${position}: h=${h} v=${v}`,
                spec: layoutSpec({ position }, { slicerBar: { barAlignHorizontal: h, barAlignVertical: v } }),
                assert: (m, chip) => {
                    if (!chip) throw new Error("no status chip");
                    if (chip.text !== "Data to 10/12/2026") throw new Error(`text ${chip.text}`);
                    const c = m.content;
                    if (h === "left") near(c.left, PAD, "content left");
                    if (h === "right") near(c.right, LW - PAD, "content right");
                    if (h === "center") near((c.left + c.right) / 2, LW / 2, "content centre x");
                    if (v === "top") near(m.row.top, 0, "bar top");
                    if (v === "middle") near((m.row.top + m.row.bottom) / 2, H / 2, "bar centre y");
                    if (v === "bottom") near(m.row.bottom, H, "bar bottom");
                    near((chip.top + chip.bottom) / 2, chip.labelMid, "chip centred on the section label");
                    if (chip.left < c.left - TOL || chip.right > c.right + TOL) throw new Error("chip outside the bar content");
                    if (position === "start" && h === "left") near(chip.left, PAD, "Start chip at the left edge");
                    if (position === "end" && h !== "left") near(chip.right, c.right, "End chip is the bar's last item");
                    if (position === "end" && h === "left") near(chip.right, LW - PAD, "End chip after Clear all at the right edge");
                    // Not clickable-looking (#1192 decision 2): no fill, no visible
                    // border, default cursor, a 6 px dot in the text ink.
                    if (chip.cursor !== "default") throw new Error(`cursor ${chip.cursor}`);
                    if (chip.background !== "rgba(0, 0, 0, 0)") throw new Error(`fill ${chip.background}`);
                    if (chip.borderColor !== "rgba(0, 0, 0, 0)") throw new Error(`border ${chip.borderColor}`);
                    if (chip.dot.width !== "6px" || chip.dot.height !== "6px") throw new Error(`dot ${JSON.stringify(chip.dot)}`);
                    if (chip.dot.background !== chip.color) throw new Error(`dot ${chip.dot.background} vs ink ${chip.color}`);
                } });
        }
    }
}
layoutCases.push({ name: "hover changes nothing on the chip", hover: true,
    spec: layoutSpec({}),
    assert: (m, chip, hovered) => {
        if (JSON.stringify(chip) !== JSON.stringify(hovered)) throw new Error(`hover changed ${JSON.stringify(chip)} -> ${JSON.stringify(hovered)}`);
    } });
layoutCases.push({ name: "user-set fill and text colour still apply",
    spec: layoutSpec({ fillColor: { solid: { color: "#123456" } }, textColor: { solid: { color: "#ffcc00" } } }),
    assert: (m, chip) => {
        if (chip.background !== "rgb(18, 52, 86)") throw new Error(`fill ${chip.background}`);
        if (chip.color !== "rgb(255, 204, 0)" || chip.dot.background !== chip.color) throw new Error(`ink ${chip.color} dot ${chip.dot.background}`);
    } });
layoutCases.push({ name: "stacked (one row per section) + chip start: chip beside the stack",
    spec: layoutSpec({ position: "start" }, { slicerBar: { sectionLayout: "stacked" } }),
    assert: (m, chip) => {
        if (!chip) throw new Error("no status chip");
        if (m.sectionRows.length !== 2) throw new Error(`section rows ${m.sectionRows.length}`);
        if (!(chip.right <= m.sectionRows[0].left + TOL)) throw new Error("chip not left of the stack");
    } });

const SHOTS = [
    ["light_end", {}, {}],
    ["light_start", { position: "start" }, {}],
    ["dark_end", {}, DARK],
    ["dark_start", { position: "start" }, DARK],
];

(async () => {
    let passed = 0, failed = 0;
    const pass = n => { passed++; console.log(`PASS ${n}`); };
    const fail = (n, e) => { failed++; console.log(`FAIL ${n}\n     ${String(e && e.message || e).split("\n").join("\n     ")}`); };
    let version = "?";
    for (const [name, fn] of checks) {
        try { fn(); pass(name); } catch (e) { fail(name, e); }
    }
    const browser = await openBrowser();
    for (const c of layoutCases) {
        try {
            const v = await render(browser, pkg, c.spec);
            version = v.version;
            const m = await v.measure();
            if (m.failed.length) throw new Error(`renderingFailed: ${m.failed.join("; ")}`);
            const box = await statusBox(v.page);
            let hovered = null;
            if (c.hover) { await v.page.hover(".osb-status-chip"); hovered = await statusBox(v.page); }
            c.assert(m, box, hovered);
            await v.page.close();
            pass(`chrome | ${c.name}`);
        } catch (e) { fail(`chrome | ${c.name}`, e); }
    }
    if (base) {
        for (const [name, spec] of Object.entries(EMPTY_SPECS)) {
            const label = `chrome | empty well, pixels identical to base: ${name}`;
            try {
                const shots = [];
                for (const p of [base, pkg]) {
                    const v = await loadVisual(browser, p, spec, { width: W, height: H });
                    shots.push(await v.page.screenshot());
                    await v.page.close();
                }
                if (!shots[0].equals(shots[1])) throw new Error(`PNG differs (${shots[0].length} vs ${shots[1].length} bytes)`);
                pass(label);
            } catch (e) { fail(label, e); }
        }
    }
    if (shotsDir) {
        for (const [name, statusObjects, extra] of SHOTS) {
            const spec = layoutSpec(statusObjects, extra);
            const v = await render(browser, pkg, spec, { width: LW, height: 120 });
            await v.page.evaluate(() => { document.body.style.background = "#d8dbe2"; });
            await v.page.screenshot({ path: path.join(shotsDir, `status_${name}.png`) });
            await v.page.close();
        }
        console.log(`shots: ${SHOTS.length} in ${shotsDir}`);
    }
    await browser.close();
    console.log(`${passed} passed, ${failed} failed (${version})`);
    process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
