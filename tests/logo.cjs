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
const header = v => v.document.querySelector(".osb-slicer-header");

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
const slotOf = el => el.closest(".osb-header-slot").dataset.slot;
for (const pos of ["left", "center", "right"]) {
    check(`position ${pos}: logo in the ${pos} slot, header before the bar row`, () => {
        const v = createVisual(pkg).update(twoFields({ logo: logo({ position: pos }) }));
        assert.strictEqual(slotOf(img(v)), pos);
        assert.strictEqual(header(v).nextElementSibling, v.document.querySelector(".osb-slicer-row"));
    });
}
check("logo + title same slot (left): logo first, then title", () => {
    const v = createVisual(pkg).update(twoFields({ logo: logo(), titleSettings: title({ titleAlign: "left" }) }));
    const t = v.document.querySelector(".osb-slicer-title");
    assert.strictEqual(slotOf(t), "left");
    assert.strictEqual(img(v).nextElementSibling, t);
});
check("logo left, title right: each in its own slot", () => {
    const v = createVisual(pkg).update(twoFields({ logo: logo(), titleSettings: title({ titleAlign: "right" }) }));
    assert.strictEqual(slotOf(img(v)), "left");
    assert.strictEqual(slotOf(v.document.querySelector(".osb-slicer-title")), "right");
});
check("inline title stays in the bar row; logo in the header", () => {
    const v = createVisual(pkg).update(twoFields({ logo: logo(), titleSettings: title(), slicerBar: { titleInline: true } }));
    assert.ok(v.document.querySelector(".osb-slicer-row .osb-slicer-title"));
    assert.strictEqual(slotOf(img(v)), "left");
});
check("logo turned off after on: header gone, title back above the bar row", () => {
    const v = createVisual(pkg).update(twoFields({ logo: logo(), titleSettings: title() }));
    v.update(twoFields({ logo: logo({ show: false }), titleSettings: title() }));
    assert.strictEqual(header(v), null);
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
check("right-click on the logo and on the header calls showContextMenu", () => {
    const v = createVisual(pkg).update(twoFields({ logo: logo(), titleSettings: title() }));
    const seen = [];
    v.visual.selectionManager.showContextMenu = (sel, pos) => { seen.push(pos); return Promise.resolve(); };
    for (const el of [img(v), header(v)]) {
        el.dispatchEvent(new v.window.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 }));
    }
    assert.strictEqual(seen.length, 2);
});

// ── Pane ───────────────────────────────────────────────────────────────────
const paneCards = v => JSON.parse(v.pane()).cards;
const isLogoCard = c => JSON.stringify(c).includes('"objectName":"logo"');
check("pane: Logo card present, Height hidden while Auto height is on", () => {
    const v = createVisual(pkg).update(twoFields());
    const uids = vis => paneCards(vis).find(isLogoCard).groups.flatMap(g => g.slices.map(sl => sl.uid));
    assert.deepStrictEqual(uids(v), ["logo-image", "logo-position", "logo-autoHeight", "logo-gap"]);
    const v2 = createVisual(pkg).update(twoFields({ logo: { autoHeight: false } }));
    assert.deepStrictEqual(uids(v2), ["logo-image", "logo-position", "logo-autoHeight", "logo-height", "logo-gap"]);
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
    const pane = JSON.parse(v.pane());
    pane.cards = pane.cards.filter(cd => !isLogoCard(cd));
    return { dom: v.snapshot(), pane: JSON.stringify(pane), filters: v.calls.applyJsonFilter, failed: v.calls.renderingFailed };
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
    return {
        logo: r(im), loaded: im ? im.complete && im.naturalWidth > 0 : false,
        title: r(document.querySelector(".osb-slicer-header .osb-slicer-title")),
        header: r(document.querySelector(".osb-slicer-header")),
        row: r(document.querySelector(".osb-slicer-row")),
    };
});
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= TOL, `${what}: ${a} vs ${b}`);
const CASES = {
    "logo-left": twoFields({ logo: logo({ position: "left" }) }),
    "logo-centre": twoFields({ logo: logo({ position: "center" }) }),
    "logo-right": twoFields({ logo: logo({ position: "right" }) }),
    "logo-with-title-same-slot": twoFields({ logo: logo({ position: "left" }), titleSettings: title({ titleAlign: "left" }) }),
    "logo-height-48": twoFields({ logo: logo({ autoHeight: false, height: 48 }) }),
    "logo-centre-title-centre": twoFields({ logo: logo({ position: "center" }), titleSettings: title({ titleAlign: "center" }) }),
};
const ASSERT = {
    "logo-left": b => { near(b.logo.left, PAD, "logo left at padding"); },
    "logo-centre": b => { near((b.logo.left + b.logo.right) / 2, W / 2, "logo centre at bar centre"); },
    "logo-right": b => { near(b.logo.right, W - PAD, "logo right at padding"); },
    "logo-with-title-same-slot": b => {
        near(b.logo.left, PAD, "logo left at padding");
        near(b.title.left, b.logo.right + 8, "title starts gap 8 after logo");
    },
    "logo-height-48": b => { near(b.logo.height, 48, "logo height"); near(b.logo.width, 144, "width keeps 3:1"); },
    "logo-centre-title-centre": b => {
        assert.ok(b.title.left > b.logo.right, "title after logo");
        near((b.logo.left + b.title.right) / 2, W / 2, "group centred");
    },
};
for (const [name, spec] of Object.entries(CASES)) {
    chrome(`chrome | ${name}: logo loaded, above the bar row, placed as named`, async browser => {
        const v = await loadVisual(browser, pkg, spec, { width: W, height: H });
        const b = await boxes(v.page);
        if (shotsDir) await v.page.screenshot({ path: path.join(shotsDir, `${name}.png`) });
        await v.page.close();
        assert.ok(b.logo, "no logo");
        assert.ok(b.loaded, "image did not decode");
        assert.ok(b.logo.bottom <= b.row.top + TOL, `logo bottom ${b.logo.bottom} below row top ${b.row.top}`);
        if (name !== "logo-height-48") near(b.logo.height, name.includes("title") ? 21 : 24, "auto height");
        ASSERT[name](b);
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
