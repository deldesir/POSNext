/**
 * The line at the bottom of the till, as the site's branding record sends it: base64 of UTF-8 text.
 * Until the record is read (or with no connection) the till shows its own neutral name.
 */

/** Decode base64 of UTF-8 text: atob alone turns "Épicerie" into "Ã‰picerie" */
export function decodeBase64Text(encoded) {
	if (!encoded) return "";
	return new TextDecoder().decode(Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)));
}

/** { text, name, url } of a branding response; the neutral name for what it lacks */
export function footerBrand(config, origin = window.location.origin) {
	return {
		text: decodeBase64Text(config?._t),
		name: decodeBase64Text(config?._l) || "POS",
		url: decodeBase64Text(config?._u) || origin,
	};
}
