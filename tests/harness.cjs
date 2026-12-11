// Headless host for the SHIPPED Slicer Bar bundle (#1186).
//
// Loads resources/*.pbiviz.json `content.js` out of a packaged .pbiviz and runs
// it in jsdom, the same way scripts/verify-pbiviz.js in the suite does, with a
// recording host: every applyJsonFilter call is kept so a test can assert the
// filter targets the visual emitted.
//
// jsdom: set JSDOM_PATH, else `require("jsdom")`, else the suite's
// scripts/node_modules/jsdom (sibling of this repo in pbi-visuals/).
"use strict";
const { execFileSync } = require("child_process");
const path = require("path");

function loadJsdom() {
    const candidates = [process.env.JSDOM_PATH, "jsdom",
        path.resolve(__dirname, "..", "..", "scripts", "node_modules", "jsdom")].filter(Boolean);
    for (const p of candidates) {
        try { return require(p).JSDOM; } catch { /* next */ }
    }
    throw new Error("jsdom not found: set JSDOM_PATH");
}
const JSDOM = loadJsdom();

function readPackage(pkgPath) {
    const inner = execFileSync("unzip", ["-Z1", pkgPath]).toString().split("\n")
        .find(f => f.startsWith("resources/") && f.endsWith(".pbiviz.json"));
    return JSON.parse(execFileSync("unzip", ["-p", pkgPath, inner], { maxBuffer: 64 * 1024 * 1024 }).toString());
}

/** Column spec → DataViewMetadataColumn. The same object is used as the
 * category `source` and in metadata.columns, as the host does. */
function column(spec) {
    const source = {
        displayName: spec.displayName,
        queryName: spec.queryName,
        roles: spec.roles,
        type: spec.type || { text: true },
    };
    if (spec.format) source.format = spec.format;
    if (spec.expr) source.expr = spec.expr;
    if (spec.objects) source.objects = spec.objects;
    return source;
}

function dataView(spec) {
    const sources = spec.categories.map(column);
    return {
        metadata: { columns: sources, objects: spec.objects || {} },
        categorical: {
            // Per-row objects (c.rowObjects) are where Desktop saves a swatch picked on a
            // dataViewWildcard slice (#1190); absent, the category is as before.
            categories: spec.categories.map((c, i) => Object.assign({ source: sources[i], values: c.values.slice() },
                c.rowObjects ? { objects: c.rowObjects.slice() } : {})),
            // Optional measure columns (e.g. the relateBy well): { roles, displayName, queryName, values }.
            values: Object.assign((spec.values || []).map(m => ({ source: column(m), values: m.values.slice() })), { grouped: () => [] }),
        },
    };
}

/** A fresh window + bundle load per visual, so module-level counters
 * (Visual.instanceCount) start equal in every case and every build. */
function createVisual(pkgPath, { width = 900, height = 60 } = {}) {
    const resource = readPackage(pkgPath);
    const dom = new JSDOM("<!doctype html><body><div id='v'></div></body>", { pretendToBeVisual: true });
    const { window } = dom;
    const { document } = window;
    for (const proto of [window.SVGElement.prototype, window.Element.prototype]) {
        proto.getBBox = proto.getBBox || (() => ({ x: 0, y: 0, width: 50, height: 12 }));
        proto.getComputedTextLength = proto.getComputedTextLength || (() => 50);
    }
    window.requestAnimationFrame = cb => setTimeout(cb, 0);
    window.cancelAnimationFrame = clearTimeout;
    window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() { }, removeEventListener() { } }));
    window.ResizeObserver = window.ResizeObserver || class { observe() { } unobserve() { } disconnect() { } };
    window.HTMLCanvasElement.prototype.getContext = function () {
        return new Proxy({}, { get: (t, k) => (k === "measureText" ? () => ({ width: 50 }) : () => ({})) });
    };
    window.powerbi = { visuals: { plugins: {} } };

    const calls = { applyJsonFilter: [], renderingFailed: [] };
    const host = {
        eventService: {
            renderingStarted() { }, renderingFinished() { },
            renderingFailed(_, e) { calls.renderingFailed.push(String(e)); },
        },
        createSelectionManager: () => ({ showContextMenu() { return Promise.resolve(); }, registerOnSelectCallback() { }, select: () => Promise.resolve([]), clear: () => Promise.resolve(), getSelectionIds: () => [], hasSelection: () => false }),
        tooltipService: { enabled: () => true, show() { }, hide() { }, move() { } },
        colorPalette: { isHighContrast: false, foreground: { value: "#000" }, background: { value: "#fff" }, foregroundSelected: { value: "#000" }, backgroundLight: { value: "#eee" }, foregroundNeutralSecondary: { value: "#666" }, getColor: () => ({ value: "#118DFF" }) },
        createLocalizationManager: () => ({ getDisplayName: k => k }),
        persistProperties() { },
        applyJsonFilter(filter, objectName, propertyName, action) {
            calls.applyJsonFilter.push(JSON.parse(JSON.stringify({ filter, objectName, propertyName, action })));
        },
        locale: "en-AU", allowInteractions: true,
        hostCapabilities: { allowInteractions: true },
    };

    new Function("window", "document", "navigator", "globalThis", resource.content.js)(window, document, window.navigator, window);
    const plugin = window.powerbi.visuals.plugins[resource.visual.guid];
    if (!plugin) throw new Error(`plugin ${resource.visual.guid} not registered`);
    const root = document.getElementById("v");
    Object.defineProperty(root, "clientWidth", { get: () => width });
    const visual = plugin.create({ element: root, host });

    const api = {
        window, document, root, visual, calls, version: resource.visual.version,
        update(spec, extra = {}) {
            const dv = spec ? dataView(spec) : undefined;
            visual.update(Object.assign({ dataViews: dv ? [dv] : [], viewport: { width, height }, type: 2 }, extra));
            return api;
        },
        chip(section, rawValue) {
            const key = JSON.stringify(["chip", section, rawValue]);
            return [...document.querySelectorAll(".osb-period-chip")].find(el => el.dataset.focusKey === key) || null;
        },
        click(el) {
            el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
            return api;
        },
        /** Section labels in render order. */
        sectionLabels() {
            return [...document.querySelectorAll(".osb-slicer-label")].map(el => el.textContent);
        },
        selectedChips() {
            return [...document.querySelectorAll(".osb-period-chip.selected")].map(el => JSON.parse(el.dataset.focusKey).slice(1));
        },
        lastFilter() { return calls.applyJsonFilter[calls.applyJsonFilter.length - 1] || null; },
        snapshot() { return document.body.innerHTML; },
        pane() { return JSON.stringify(visual.getFormattingModel()); },
    };
    return api;
}

module.exports = { createVisual, dataView, column, readPackage };
