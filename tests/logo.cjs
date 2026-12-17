// v1.1.1.21 Logo slot (ROADMAP "v1.1.2.0 Header Bar", logo part).
//
//   node tests/logo.cjs <pkg.pbiviz> [--base <1.1.1.20.pbiviz>] [--shots <dir>]
//
// jsdom (harness.cjs) for validation, DOM order, pane and context-menu checks;
// headless Chrome (layout.cjs) for where the logo lands. With --base, every
// legacy control case with Show logo OFF (and with Show logo ON but an invalid
// image) must render the same DOM, filters and pane (minus the new Logo card)
// in jsdom, and the same pixels in Chrome, as the base package.
// Prints PASS/FAIL per check and "N passed, M failed"; exit 1 on any fail.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { createVisual } = require("./harness.cjs");
const { flatPane, normaliseDom } = require("./pane_flat.cjs");
const { openBrowser, loadVisual } = require("./layout.cjs");
const cases = require("./legacy_cases.cjs");

const args = process.argv.slice(2);
const pkg = args[0];
const opt = name => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const base = opt("--base");
const shotsDir = opt("--shots");
if (!pkg) { console.error("usage: logo.cjs <pkg.pbiviz> [--base <pkg>] [--shots <dir>]"); process.exit(2); }
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

const W = 600, H = 160, PAD = 12, TOL = 1;
// 3:1 test mark: magenta bar, cyan dot. No text, so no font dependence.
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="32" viewBox="0 0 96 32">'
    + '<rect width="96" height="32" rx="6" fill="#ff2bd6"/><circle cx="16" cy="16" r="9" fill="#00d9ff"/></svg>';
const SVG_B64 = "data:image/svg+xml;base64," + Buffer.from(SVG).toString("base64");
const SVG_TEXT = "data:image/svg+xml;utf8," + encodeURIComponent(SVG);
// 1x1 PNG / JPEG.
const PNG_B64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const JPEG_B64 = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP////////////////////////////////////////////////////////////////////////////////////8AAAsIAAEAAQEBEQD/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAA/AKf/2Q==";

const field = (displayName, queryName, values) => ({ roles: { fields: true }, displayName, queryName, values });
const twoFields = (objects = {}) => ({
    categories: [
        field("Period", "DimPeriod.Period", ["Q1", "Q1", "Q2", "Q2"]),
        field("Centre", "DimCentre.Centre", ["Sydney", "Perth", "Sydney", "Perth"]),
    ],
    objects,
});
const logo = (props = {}) => Object.assign({ show: true, image: SVG_B64 }, props);
const title = (props = {}) => Object.assign({ showTitle: true, titleText: "SALES PIPELINE" }, props);

const checks = [];
const check = (name, fn) => checks.push([name, fn]);
const img = v => v.document.querySelector("img.osb-slicer-logo");
const header = v => v.document.querySelector(".osb-slicer-header");   // retired in 1.1.1.24: must never exist
const area = v => v.document.querySelector(".osb-logo-area");

// ── Validation (P3) ────────────────────────────────────────────────────────
const INVALID = {
    "javascript: URL": "javascript:alert(1)",
    "http URL": "http://example.com/logo.png",
    "https URL": "https://example.com/logo.svg",
    "protocol-relative URL": "//example.com/logo.png",
    "data:text/html": "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
    "data:image/gif": "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
    "png with non-base64 payload": "data:image/png;base64,<script>alert(1)</script>",
    "png without base64 marker": "data:image/png,abc",
    "data: with no comma": "data:image/svg+xml;base64",
    "html tag": "<img src=x onerror=alert(1)>",
    "empty": "",
};
for (const [name, value] of Object.entries(INVALID)) {
    check(`invalid image (${name}): no img, no header, no error`, () => {
        const v = createVisual(pkg).update(twoFields({ logo: logo({ image: value }) }));
        assert.strictEqual(img(v), null);
        assert.strictEqual(header(v), null);
        assert.deepStrictEqual(v.calls.renderingFailed, []);
    });
}
const VALID = { "svg base64": SVG_B64, "svg utf8 encoded": SVG_TEXT, "png base64": PNG_B64, "jpeg base64": JPEG_B64 };
for (const [name, value] of Object.entries(VALID)) {
    check(`valid image (${name}): img.src is the data URI`, () => {
        const v = createVisual(pkg).update(twoFields({ logo: logo({ image: value }) }));
        assert.ok(img(v), "no img");
        assert.strictEqual(img(v).getAttribute("src"), value);
    });
}
check("base64 pasted with line breaks: whitespace dropped from the payload", () => {
    const wrapped = SVG_B64.replace(/(.{60})/g, "$1\n");
    const v = createVisual(pkg).update(twoFields({ logo: logo({ image: "  " + wrapped + "  " }) }));
    assert.strictEqual(img(v).getAttribute("src"), SVG_B64);
});
check("200,000-char cap: a value of exactly 200,000 draws, 200,001 does not", () => {
    const head = "data:image/svg+xml;base64,";
    const at = len => head + "A".repeat(len - head.length);
    const v1 = createVisual(pkg).update(twoFields({ logo: logo({ image: at(200000) }) }));
    assert.ok(img(v1), "200,000 not drawn");
    const v2 = createVisual(pkg).update(twoFields({ logo: logo({ image: at(200001) }) }));
    assert.strictEqual(img(v2), null, "200,001 drawn");
});
check("Show logo off with a valid image: no img, no header", () => {
    const v = createVisual(pkg).update(twoFields({ logo: logo({ show: false }) }));
    assert.strictEqual(img(v), null);
    assert.strictEqual(header(v), null);
});

// ── Placement in the DOM ───────────────────────────────────────────────────
const paneCards = v => JSON.parse(v.pane()).cards;
const isLogoCard = c => JSON.stringify(c).includes('"objectName":"logo"');
const rowOf = v => v.document.querySelector(".osb-slicer-row");
const MODES = {
    "no title": {},
    "title above": { titleSettings: title() },
    "title inline": { titleSettings: title(), slicerBar: { titleInline: true } },
    "title inline, stacked": { titleSettings: title(), slicerBar: { titleInline: true, sectionLayout: "stacked" } },
};
for (const [mode, objs] of Object.entries(MODES)) {
    check(`${mode}: logo in its own area, first child of the root, no header; title and bar untouched`, () => {
        const v = createVisual(pkg).update(twoFields(Object.assign({ logo: logo() }, objs)));
        const root = rowOf(v).parentElement;
        assert.strictEqual(header(v), null);
        assert.strictEqual(img(v).parentElement, area(v));
        assert.strictEqual(root.firstElementChild, area(v));
        assert.ok(!rowOf(v).contains(img(v)), "logo inside the bar row");
        const t = v.document.querySelector(".osb-slicer-title");
        if (objs.slicerBar && objs.slicerBar.titleInline) assert.strictEqual(t.parentElement, rowOf(v));
        else if (objs.titleSettings) assert.strictEqual(t.nextElementSibling, rowOf(v));
        assert.ok(/px$/.test(root.style.paddingLeft), "root left padding reserves the area");
    });
}
check("title mode switches keep the logo in the same area", () => {
    const v = createVisual(pkg).update(twoFields({ logo: logo(), titleSettings: title(), slicerBar: { titleInline: true } }));
    const a1 = area(v);
    v.update(twoFields({ logo: logo(), titleSettings: title() }));
    v.update(twoFields({ logo: logo() }));
    assert.strictEqual(area(v), a1);
    assert.strictEqual(v.document.querySelectorAll("img.osb-slicer-logo").length, 1);
});
check("pane: logo Position hidden in every title mode", () => {
    for (const objs of Object.values(MODES)) {
        const v = createVisual(pkg).update(twoFields(Object.assign({ logo: logo() }, objs)));
        assert.ok(!JSON.stringify(paneCards(v).find(isLogoCard)).includes('"logo-position"'));
    }
});
check("logo turned off after on: area gone, padding cleared, title above the bar row", () => {
    const v = createVisual(pkg).update(twoFields({ logo: logo(), titleSettings: title() }));
    v.update(twoFields({ logo: logo({ show: false }), titleSettings: title() }));
    assert.strictEqual(area(v), null);
    assert.strictEqual(rowOf(v).parentElement.style.paddingLeft, "");
    const t = v.document.querySelector(".osb-slicer-title");
    assert.strictEqual(t.parentElement, v.document.querySelector(".osb-slicer-row").parentElement);
    assert.strictEqual(t.nextElementSibling, v.document.querySelector(".osb-slicer-row"));
});
if (base) {
    check("logo turned off after on: DOM identical to base rendering the same spec once", () => {
        const spec = twoFields({ titleSettings: title() });
        const a = createVisual(base).update(spec);
        const b = createVisual(pkg).update(twoFields({ logo: logo(), titleSettings: title() })).update(spec);
        assert.strictEqual(b.snapshot(), a.snapshot());
    });
}

// ── Context menu, policy 1180.2.5 ──────────────────────────────────────────
check("right-click on the logo and on its area calls showContextMenu", () => {
    const v = createVisual(pkg).update(twoFields({ logo: logo(), titleSettings: title() }));
    const seen = [];
    v.visual.selectionManager.showContextMenu = (sel, pos) => { seen.push(pos); return Promise.resolve(); };
    for (const el of [img(v), area(v)]) {
        el.dispatchEvent(new v.window.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 }));
    }
    assert.strictEqual(seen.length, 2);
});

// ── Pane ───────────────────────────────────────────────────────────────────
check("pane: Logo card present, Height hidden while Auto height is on, Position never shown", () => {
    const v = createVisual(pkg).update(twoFields());
    const uids = vis => paneCards(vis).find(isLogoCard).groups.flatMap(g => g.slices.map(sl => sl.uid));
    assert.deepStrictEqual(uids(v), ["logo-image", "logo-autoHeight", "logo-gap"]);
    const v2 = createVisual(pkg).update(twoFields({ logo: { autoHeight: false } }));
    assert.deepStrictEqual(uids(v2), ["logo-image", "logo-autoHeight", "logo-height", "logo-gap"]);
});

// ── P1: Show logo off = base, in jsdom ─────────────────────────────────────
function runCase(p, c, logoObj) {
    const v = createVisual(p);
    for (const [op, a, b] of c.steps) {
        if (op === "update") {
            const spec = a && logoObj ? Object.assign({}, a, { objects: Object.assign({}, a.objects, { logo: logoObj }) }) : a;
            v.update(spec, b);
        } else if (op === "click") v.click(v.chip(a, b));
    }
    // 1.1.1.24: the pane is compared slice by slice (tests/pane_flat.cjs), as the grouped pane nests them anew.
    return { dom: normaliseDom(v.snapshot()), pane: flatPane(v.pane(), { dropObjects: ["logo"] }), filters: v.calls.applyJsonFilter, failed: v.calls.renderingFailed };
}
if (base) {
    const variants = { "logo off (default)": null, "show on, invalid http image": { show: true, image: "http://example.com/x.png" } };
    for (const c of cases) {
        for (const [vn, obj] of Object.entries(variants)) {
            check(`${vn} = base: ${c.name} (dom, pane minus Logo card, filters)`, () => {
                const x = runCase(base, c, null), y = runCase(pkg, c, obj);
                assert.strictEqual(y.dom, x.dom, "dom");
                assert.strictEqual(y.pane, x.pane, "pane");
                assert.deepStrictEqual(y.filters, x.filters, "filters");
                assert.deepStrictEqual(y.failed, x.failed, "failed");
            });
        }
    }
}

// ── Chrome ─────────────────────────────────────────────────────────────────
const chromeChecks = [];
const chrome = (name, fn) => chromeChecks.push([name, fn]);
const boxes = page => page.evaluate(() => {
    const r = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
    const im = document.querySelector("img.osb-slicer-logo");
    const row = document.querySelector(".osb-slicer-row");
    const firstItem = row && Array.from(row.querySelectorAll(".osb-slicer-title, .osb-slicer-label")).map(e => e.getBoundingClientRect()).sort((x, y) => x.left - y.left)[0];
    const t = document.querySelector(".osb-slicer-title");
    const parts = [row].concat(t && t.style.display !== "none" ? [t] : []).map(e => e.getBoundingClientRect()).filter(x => x.height > 0);
    const root = parts.length ? { top: Math.min(...parts.map(x => x.top)), bottom: Math.max(...parts.map(x => x.bottom)) } : null;
    return {
        logo: r(im), loaded: im ? im.complete && im.naturalWidth > 0 : false,
        title: r(document.querySelector(".osb-slicer-title")),
        row: r(row), first: firstItem ? { left: firstItem.left } : null,
        root: root ? { top: root.top, bottom: root.bottom } : null,
    };
});
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= TOL, `${what}: ${a} vs ${b}`);
const CASES = {
    "no-title": [twoFields({ logo: logo() }), 24],
    "title-above": [twoFields({ logo: logo(), titleSettings: title() }), 21],
    "title-inline": [twoFields({ logo: logo(), titleSettings: title(), slicerBar: { titleInline: true } }), 21],
    "title-inline-stacked": [twoFields({ logo: logo(), titleSettings: title(), slicerBar: { titleInline: true, sectionLayout: "stacked" } }), 21],
    "height-48-gap-16": [twoFields({ logo: logo({ autoHeight: false, height: 48, gap: 16 }), titleSettings: title() }), 48],
};
for (const [name, [spec, hExp]] of Object.entries(CASES)) {
    chrome(`chrome | ${name}: logo at the far left, centred vertically, everything else to its right`, async browser => {
        const v = await loadVisual(browser, pkg, spec, { width: W, height: H });
        const b = await boxes(v.page);
        if (shotsDir) await v.page.screenshot({ path: path.join(shotsDir, `${name}.png`) });
        await v.page.close();
        assert.ok(b.logo, "no logo");
        assert.ok(b.loaded, "image did not decode");
        near(b.logo.left, PAD, "logo left at padding");
        near(b.logo.height, hExp, "logo height");
        near(b.logo.width, hExp * 3, "width keeps 3:1");
        near((b.logo.top + b.logo.bottom) / 2, (b.root.top + b.root.bottom) / 2, "logo centred on the content (title + bar)");
        const gap = name === "height-48-gap-16" ? 16 : 8;
        near(b.first.left, b.logo.right + gap, "first title/label starts one gap after the logo");
        if (b.title && name !== "no-title" && !name.startsWith("title-inline")) near(b.title.left + 12, b.logo.right + gap, "title-above text (12 px padding) starts one gap after the logo");
    });
}
chrome("chrome | invalid http image: no img element, nothing requested", async browser => {
    const v = await loadVisual(browser, pkg, twoFields({ logo: logo({ image: "http://127.0.0.1:9/x.png" }) }), { width: W, height: H });
    const n = await v.page.evaluate(() => document.querySelectorAll("img").length);
    await v.page.close();
    assert.strictEqual(n, 0);
});
if (base) {
    for (const c of cases) {
        const first = c.steps[0];
        if (first[0] !== "update" || first[2] || !first[1]) continue;   // pixel check covers plain first renders
        chrome(`chrome | logo off, pixels identical to base: ${c.name}`, async browser => {
            const shots = [];
            for (const p of [base, pkg]) {
                const v = await loadVisual(browser, p, first[1], { width: W, height: 300 });
                shots.push(await v.page.screenshot());
                await v.page.close();
            }
            assert.ok(Buffer.compare(shots[0], shots[1]) === 0, "screenshots differ");
        });
    }
}

(async () => {
    let pass = 0, fail = 0;
    for (const [name, fn] of checks) {
        try { fn(); console.log(`PASS ${name}`); pass++; } catch (e) { console.log(`FAIL ${name}: ${e.message}`); fail++; }
    }
    const browser = await openBrowser();
    try {
        for (const [name, fn] of chromeChecks) {
            try { await fn(browser); console.log(`PASS ${name}`); pass++; } catch (e) { console.log(`FAIL ${name}: ${e.message}`); fail++; }
        }
    } finally { await browser.close(); }
    let version = "?";
    try { version = createVisual(pkg).version; } catch { /* ignore */ }
    console.log(`${pass} passed, ${fail} failed (${version})`);
    process.exit(fail ? 1 : 0);
})();
