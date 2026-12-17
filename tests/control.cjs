// #1186 control: the Advanced-mode cases must render byte-identical between
// two packages (main vs the Fields-well build).
//
//   node tests/control.cjs dump <pkg.pbiviz> <outDir>
//   node tests/control.cjs diff <dirA> <dirB>     # exit 1 when any case differs
"use strict";
const fs = require("fs");
const path = require("path");
const { createVisual } = require("./harness.cjs");
const cases = require("./legacy_cases.cjs");

function runCase(pkg, c) {
    const v = createVisual(pkg);
    for (const [op, a, b] of c.steps) {
        if (op === "update") v.update(a, b);
        else if (op === "click") {
            const chip = v.chip(a, b);
            if (!chip) throw new Error(`${c.name}: no chip ${a}/${b}`);
            v.click(chip);
        }
    }
    return { dom: v.snapshot(), pane: v.pane(), filters: v.calls.applyJsonFilter, failed: v.calls.renderingFailed };
}

const [mode, a, b] = process.argv.slice(2);
if (mode === "dump") {
    fs.mkdirSync(b, { recursive: true });
    for (const c of cases) {
        fs.writeFileSync(path.join(b, `${c.name}.json`), JSON.stringify(runCase(a, c), null, 1));
    }
    console.log(`dumped ${cases.length} cases to ${b}`);
} else if (mode === "diff") {
    let differing = 0;
    for (const c of cases) {
        const x = JSON.parse(fs.readFileSync(path.join(a, `${c.name}.json`), "utf8"));
        const y = JSON.parse(fs.readFileSync(path.join(b, `${c.name}.json`), "utf8"));
        const parts = ["dom", "pane", "filters", "failed"].filter(k => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
        if (parts.length) { differing++; console.log(`DIFF ${c.name}: ${parts.join(",")}`); }
        else console.log(`same ${c.name} (dom ${x.dom.length} chars, ${x.filters.length} filter calls)`);
    }
    console.log(`${differing} differing of ${cases.length} cases`);
    process.exit(differing ? 1 : 0);
} else {
    console.error("usage: control.cjs dump <pkg> <dir> | diff <dirA> <dirB>");
    process.exit(2);
}
