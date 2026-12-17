"use strict";

// Logo slot (v1.1.1.21). The logo is a data: URI typed into the format pane.
// Certification (no outbound network, no HTML injection): the value is only ever
// assigned to an <img>'s src, and only after it passes this check. A web URL,
// javascript:, any other data: type (text/html included) or a malformed value
// returns null and nothing is drawn. An SVG drawn through <img> cannot run
// script or fetch anything (browsers load SVG-as-image in secure static mode).

/** Hard ceiling on what is drawn at all (about 150 KB of image as base64);
 *  the pane recommends ≤100 KB. Longer values draw nothing. */
export const LOGO_MAX_CHARS = 200_000;

const BASE64 = /^data:image\/(svg\+xml|png|jpeg|jpg)(;[a-z0-9-]+=[a-z0-9._-]+)*;base64,[A-Za-z0-9+/]+={0,2}$/i;
// SVG may also be written out (URL-encoded or plain UTF-8). No base64 marker.
const SVG_TEXT = /^data:image\/svg\+xml(;[a-z0-9-]+=[a-z0-9._-]+|;utf8)*,.+$/i;

/** The value to put in img.src, or null when the logo must not be drawn. */
export function safeLogoSrc(raw: unknown): string | null {
    if (typeof raw !== "string") return null;
    let v = raw.trim();
    if (!v || v.length > LOGO_MAX_CHARS) return null;
    if (!/^data:image\//i.test(v)) return null;
    const comma = v.indexOf(",");
    if (comma < 0) return null;
    const head = v.slice(0, comma);
    if (/;base64$/i.test(head)) {
        // Pasted base64 often carries line breaks; drop whitespace in the payload only.
        v = head + "," + v.slice(comma + 1).replace(/\s+/g, "");
        return BASE64.test(v) ? v : null;
    }
    // The URL parser drops tab/CR/LF anyway; drop them first so the check sees what loads.
    v = v.replace(/[\r\n\t]+/g, "");
    return SVG_TEXT.test(v) ? v : null;
}

export type LogoSlot = "left" | "center" | "right";

export function logoSlotFor(v: unknown): LogoSlot {
    return v === "center" || v === "right" ? v : "left";
}
