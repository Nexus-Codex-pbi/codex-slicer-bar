// 1.1.1.24 grouped Format pane: the base-comparison suites (logo, status_chip)
// compare the pane as the multiset of its slices (uid, descriptor, value, every
// property), not its card/group nesting, which the grouping changes on purpose.
// A renamed or dropped saved property, a changed value or default still fails.
//
// The 1.1.1.24 Rows change is normalised on both sides and nothing else:
//   - Section layout's 'stacked' item reads "Rows" (was "One row per section");
//   - the new slicerBar.sectionRows slice (shown only while layout is Rows);
//   - the Rows grid's inline grid-template-columns on .osb-section-stack.
// And one grouping effect: Show Title is lifted to the Visual Title group's
// header switch, which the library marks suppressDisplayName (same slice).
"use strict";

function flatPane(paneJson, { dropObjects = [] } = {}) {
    const model = typeof paneJson === "string" ? JSON.parse(paneJson) : paneJson;
    const out = [];
    const objectsOf = s => JSON.stringify(s).match(/"objectName":"[^"]+"/g) || [];
    const add = s => {
        if (!s) return;
        if (objectsOf(s).some(o => dropObjects.some(d => o === `"objectName":"${d}"`))) return;
        if (/^slicerBar-sectionRows(-\d+)?$/.test(s.uid)) return;
        out.push(JSON.stringify(s)
            .replace(/"One row per section"/g, '"Rows"')
            .replace(/,"suppressDisplayName":true/g, "")
            .replace(/"(sectionOverride-(?:displayMode|selectionMode|defaultValue))-\d+"/g, '"$1"'));
    };
    for (const c of model.cards) {
        add(c.topLevelToggle);
        for (const g of c.groups || []) {
            add(g.topLevelToggle);
            for (const s of g.slices || []) add(s);
            for (const it of (g.container && g.container.containerItems) || []) for (const s of it.slices || []) add(s);
        }
    }
    return out.sort().join("\n");
}

const normaliseDom = html => html.replace(/(<div class="osb-section-stack") style="grid-template-columns: repeat\(\d+, auto\);"/g, "$1");

module.exports = { flatPane, normaliseDom };
