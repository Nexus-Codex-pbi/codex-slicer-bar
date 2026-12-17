// Real-layout host for the SHIPPED Slicer Bar bundle (#1191).
//
// jsdom (harness.cjs) has no layout engine, so every bounding box there is 0.
// This loads the same packaged content.js + content.css into headless Chrome,
// sizes the host element to the viewport the way Power BI does, runs update()
// and returns real bounding boxes.
//
// puppeteer-core: PUPPETEER_PATH, else `require("puppeteer-core")`, else the
// render engine's copy (pbi-media-pipeline/render-harness/engine, a sibling
// project of pbi-visuals). Chrome: CHROME_PATH, else /usr/bin/google-chrome.
"use strict";
const path = require("path");
const { readPackage, dataView, column } = require("./harness.cjs");

function loadPuppeteer() {
    const candidates = [process.env.PUPPETEER_PATH, "puppeteer-core",
        path.resolve(__dirname, "..", "..", "..", "pbi-media-pipeline", "render-harness", "engine", "node_modules", "puppeteer-core")].filter(Boolean);
    for (const p of candidates) {
        try { return require(p); } catch { /* next */ }
    }
    throw new Error("puppeteer-core not found: set PUPPETEER_PATH");
}

// Browser-side host + boot. Mirrors harness.cjs createVisual(): same host
// surface, same dataView builder (shipped as source text).
const BOOT = `
window.__calls = { applyJsonFilter: [], renderingFailed: [] };
window.__boot = function (guid, width, height) {
    const host = {
        eventService: { renderingStarted() {}, renderingFinished() {},
            renderingFailed(_, e) { window.__calls.renderingFailed.push(String(e)); } },
        createSelectionManager: () => ({ showContextMenu() { return Promise.resolve(); }, registerOnSelectCallback() {},
            select: () => Promise.resolve([]), clear: () => Promise.resolve(), getSelectionIds: () => [], hasSelection: () => false }),
        tooltipService: { enabled: () => true, show() {}, hide() {}, move() {} },
        colorPalette: { isHighContrast: false, foreground: { value: "#000" }, background: { value: "#fff" },
            foregroundSelected: { value: "#000" }, backgroundLight: { value: "#eee" },
            foregroundNeutralSecondary: { value: "#666" }, getColor: () => ({ value: "#118DFF" }) },
        createLocalizationManager: () => ({ getDisplayName: k => k }),
        persistProperties() {},
        applyJsonFilter(filter, objectName, propertyName, action) {
            window.__calls.applyJsonFilter.push(JSON.parse(JSON.stringify({ filter, objectName, propertyName, action })));
        },
        locale: "en-AU", allowInteractions: true, hostCapabilities: { allowInteractions: true },
    };
    const root = document.getElementById("v");
    root.style.width = width + "px";
    window.__visual = window.powerbi.visuals.plugins[guid].create({ element: root, host });
    window.__viewport = { width, height };
};
window.__update = function (spec) {
    const dv = spec ? dataView(spec) : undefined;
    window.__visual.update({ dataViews: dv ? [dv] : [], viewport: window.__viewport, type: 2 });
};
`;

const rectOf = r => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });

/** Measure in the page: the row box, the union of everything rendered inside
 * it (the bar's real extent), each section-row box when present, and the
 * first-chip box per section. */
function measureInPage() {
    const r2 = r => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
    const row = document.querySelector(".osb-slicer-row");
    const leaves = [...row.querySelectorAll("*")].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && !el.closest(".osb-fixed-panel") && !el.classList.contains("osb-section-row");
    });
    let u = null;
    for (const el of leaves) {
        const r = el.getBoundingClientRect();
        u = u ? { left: Math.min(u.left, r.left), top: Math.min(u.top, r.top), right: Math.max(u.right, r.right), bottom: Math.max(u.bottom, r.bottom) }
            : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }
    if (u) { u.width = u.right - u.left; u.height = u.bottom - u.top; }
    const labels = [...row.querySelectorAll(".osb-slicer-label")].map(el => ({ text: el.textContent, ...r2(el.getBoundingClientRect()) }));
    return {
        root: r2(document.getElementById("v").getBoundingClientRect()),
        row: r2(row.getBoundingClientRect()),
        content: u,
        sectionRows: [...row.querySelectorAll(".osb-section-row")].map(el => r2(el.getBoundingClientRect())),
        labels,
        clearAll: (el => el ? r2(el.getBoundingClientRect()) : null)(row.querySelector(".osb-clear-all")),
        chips: row.querySelectorAll(".osb-period-chip").length,
        overflowTriggers: [...row.querySelectorAll(".osb-dropdown-trigger")].map(el => el.textContent),
        failed: window.__calls.renderingFailed.slice(),
    };
}

async function openBrowser() {
    const puppeteer = loadPuppeteer();
    return puppeteer.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
        headless: true, args: ["--no-sandbox", "--font-render-hinting=none"] });
}

/** Load a package into a fresh page at width x height and run one update(spec).
 * Returns { page, version, measure() }. `extraCss` is appended after the
 * visual's sheet (used by the G1 cause check). */
//
// Host modes. The visual sets its own root to height:100%, so where it lands
// depends on the parent the host gives it:
//   hostSized=true (default) - the parent is exactly width x height. This is
//     what Desktop does: in the #1191 Desktop shots (1.1.1.18, tile height
//     300) the bottom-right corner bracket sits on the tile's bottom edge, so
//     the root fills the tile; the bar still sits at the top because update()
//     resets the root to display:block.
//   hostSized=false - the parent has no definite height, so 100% resolves to
//     the content height.
// An alignment setting that is meant to work has to give the same box in both.
async function loadVisual(browser, pkgPath, spec, { width = 600, height = 300, extraCss = "", hostSized = true } = {}) {
    const resource = readPackage(pkgPath);
    const page = await browser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><html><head><style>html,body{margin:0;padding:0;}</style>
<style>${resource.content.css || ""}</style><style>${extraCss}</style></head>
<body>${hostSized ? `<div id="host" style="width:${width}px;height:${height}px">` : ""}<div id="v"></div>${hostSized ? "</div>" : ""}</body></html>`);
    await page.addScriptTag({ content: `window.powerbi = { visuals: { plugins: {} } };` });
    await page.addScriptTag({ content: resource.content.js });
    await page.addScriptTag({ content: `${column.toString()}\n${dataView.toString()}\n${BOOT}` });
    await page.evaluate((g, w, h) => window.__boot(g, w, h), resource.visual.guid, width, height);
    await page.evaluate(s => window.__update(s), spec);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    return {
        page, version: resource.visual.version,
        measure: () => page.evaluate(measureInPage),
        /** Click a dropdown trigger by its visible text prefix, then return the open panel box. */
        async openPanel(textPrefix) {
            return page.evaluate(prefix => {
                const t = [...document.querySelectorAll(".osb-dropdown-trigger")].find(el => el.textContent.startsWith(prefix));
                if (!t) return null;
                t.click();
                const p = document.querySelector(".osb-fixed-panel");
                if (!p) return { trigger: true, panel: null };
                const r = p.getBoundingClientRect();
                return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
            }, textPrefix);
        },
    };
}

module.exports = { openBrowser, loadVisual, rectOf };
