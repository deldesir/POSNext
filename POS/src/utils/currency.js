/**
 * Currency Utility for POS Next
 * Handles formatting and rounding with ERPNext System Settings compatibility
 *
 * Rounding Methods (matches frappe/utils/data.py):
 * - Banker's Rounding: Rounds .5 to nearest even number
 * - Commercial Rounding: Rounds .5 away from zero
 */

import { ref } from "vue";

// =============================================================================
// Settings (initialized from bootstrap)
// =============================================================================

let settings = {
	currency: 2,
	float: 3,
	rounding_method: "Banker's Rounding",
	number_format: "#,###.##",
};

/**
 * Grouping and decimal marks of ERPNext's number formats with decimals
 * (System Settings), as frappe's own number_format_info gives them. A space
 * that groups digits is written as a no-break space, so an amount never wraps.
 * The two formats without decimals ("#.###", "#,###") are left to the language.
 */
const NUMBER_FORMAT_MARKS = new Map([
	["#,###.##", [",", "."]],
	["#.###,##", [".", ","]],
	["# ###.##", ["\u00A0", "."]],
	["# ###,##", ["\u00A0", ","]],
	["#'###.##", ["'", "."]],
	["#, ###.##", [",\u00A0", "."]],
	["#,##,###.##", [",", "."]],
	["#,###.###", [",", "."]],
]);

const PRECISION_KEY = "pos_next_precision";

/** The site's number format once the till knows it, else null */
let siteNumberFormat = null;

/**
 * Counts the settings the till has applied. The formatters read it, so the
 * amounts already on screen are drawn again when the bootstrap brings others.
 */
const settingsRevision = ref(0);

/** A count of decimals the formatters can use, else the fallback */
function decimals(value, fallback) {
	return Number.isInteger(value) && value >= 0 && value <= 9 ? value : fallback;
}

function applyPrecision(data) {
	const format = typeof data.number_format === "string" ? data.number_format : null;
	settings = {
		currency: decimals(data.currency, 2),
		float: decimals(data.float, 3),
		rounding_method: data.rounding_method || "Banker's Rounding",
		number_format: format || "#,###.##",
	};
	siteNumberFormat = format;
	_formatterCache.clear();
	settingsRevision.value++;
}

/** Initialize settings from bootstrap data, and keep them for a start without the server */
export function initPrecision(data) {
	if (!data) return;
	applyPrecision(data);
	try {
		globalThis.localStorage?.setItem(PRECISION_KEY, JSON.stringify(data));
	} catch {
		// storage unavailable: the values still apply this session
	}
}

/** The settings the server gave last, so a till started offline prints the same way */
function rememberedPrecision() {
	try {
		return JSON.parse(globalThis.localStorage?.getItem(PRECISION_KEY) || "null");
	} catch {
		return null;
	}
}

/** Get current settings */
export function getPrecision() {
	return { ...settings };
}

// =============================================================================
// Currency Symbols
// =============================================================================

export const DEFAULT_CURRENCY = "USD";
const FALLBACK_LOCALE = "en-US";

/** BCP 47 locale for a language code, with Latin digits (e.g. "ar" → "ar-EG-u-nu-latn") */
function toLocale(lang) {
	const tag = { ar: "ar-EG", en: "en-US" }[lang?.toLowerCase()] || lang;
	try {
		return tag ? Intl.getCanonicalLocales(`${tag}-u-nu-latn`)[0] : FALLBACK_LOCALE;
	} catch {
		return FALLBACK_LOCALE;
	}
}

/** User's locale from boot/session, falling back to en-US; updated by setLocale() */
export let DEFAULT_LOCALE = toLocale(
	globalThis.frappe?.boot?.lang || globalThis.localStorage?.getItem("pos_next_language")
);

/** Switch formatting to the given language code (null resets to en-US) */
export function setLocale(lang) {
	DEFAULT_LOCALE = toLocale(lang);
	_formatterCache.clear();
}

const isArabic = (locale) => locale.startsWith("ar");

const SYMBOLS = {
	USD: "$",
	EUR: "€",
	GBP: "£",
	JPY: "¥",
	CNY: "¥",
	INR: "₹",
	EGP: "E£",
	SAR: "\u00EA",
	AED: "د.إ",
};

const _symbolCache = new Map();

function getSymbol(currency, locale = DEFAULT_LOCALE) {
	if (!currency) return SYMBOLS[DEFAULT_CURRENCY];
	if (currency === "EGP" && isArabic(locale)) return "ج.م";
	if (SYMBOLS[currency]) return SYMBOLS[currency];
	const key = `${locale}:${currency}`;
	if (_symbolCache.has(key)) return _symbolCache.get(key);

	try {
		const parts = new Intl.NumberFormat(locale, {
			style: "currency",
			currency,
			currencyDisplay: "narrowSymbol",
		}).formatToParts(0);
		const symbol = parts.find((p) => p.type === "currency")?.value || currency;
		_symbolCache.set(key, symbol);
		return symbol;
	} catch {
		_symbolCache.set(key, currency);
		return currency;
	}
}

export { getSymbol as getCurrencySymbol };

// =============================================================================
// Number Formatting
// =============================================================================

const _formatterCache = new Map();

const remembered = rememberedPrecision();
if (remembered) applyPrecision(remembered);

/**
 * Digits follow the site's number format when the till knows it, so the till,
 * the desk and the receipts print the same marks; otherwise the language's.
 */
function getFormatter(minDigits, locale = DEFAULT_LOCALE, maxDigits = minDigits) {
	settingsRevision.value; // read, so a render that formats follows the settings
	const format = siteNumberFormat;
	const marks = NUMBER_FORMAT_MARKS.get(format);
	const key = `${marks ? `${format}|` : ""}${locale}:${minDigits}:${maxDigits}`;
	if (!_formatterCache.has(key)) {
		const options = { minimumFractionDigits: minDigits, maximumFractionDigits: maxDigits };
		_formatterCache.set(
			key,
			marks
				? siteFormatter(format, marks, options, locale)
				: new Intl.NumberFormat(locale, options)
		);
	}
	return _formatterCache.get(key);
}

/** The language's own minus sign: Arabic puts a left-to-right mark before it */
function minusSign(locale) {
	try {
		const parts = new Intl.NumberFormat(locale).formatToParts(-1);
		const at = parts.findIndex((part) => part.type === "minusSign");
		if (at < 0) return "-";
		return parts
			.slice(0, at + 1)
			.map((part) => part.value)
			.join("");
	} catch {
		return "-";
	}
}

/** A formatter that prints en-US digits with the site format's own marks */
function siteFormatter(format, [group, decimal], options, locale) {
	// "#,##,###.##" groups the Indian way: 12,34,567.00
	const digits = new Intl.NumberFormat(format === "#,##,###.##" ? "en-IN" : "en-US", options);
	const swap = { group, decimal, minusSign: minusSign(locale) };
	return {
		format: (value) =>
			digits
				.formatToParts(value)
				.map((part) => swap[part.type] ?? part.value)
				.join(""),
	};
}

/** Format a plain number, such as a quantity, with up to maxDigits decimals */
export function formatNumber(value, maxDigits = 3, locale = DEFAULT_LOCALE) {
	if (typeof value !== "number" || Number.isNaN(value)) return "";
	return getFormatter(0, locale, maxDigits).format(value);
}

/** Format value as currency string with symbol (after the amount in Arabic: "1,234.50 ج.م") */
export function formatCurrency(value, currency = DEFAULT_CURRENCY, locale = DEFAULT_LOCALE) {
	if (typeof value !== "number" || Number.isNaN(value)) return "";
	const abs = Math.abs(value);
	const number = getFormatter(settings.currency, locale).format(abs);
	if (isArabic(locale)) {
		// LTR isolate keeps the minus sign left of the digits in RTL text, and
		// keeps in order the digits a site format groups with ' or with ", "
		const amount = value < 0 ? `-${number}` : number;
		const isolate = value < 0 || !/^\d+(?:[.,\u00A0]\d+)*$/.test(number);
		return `${isolate ? `\u2066${amount}\u2069` : amount} ${getSymbol(currency, locale)}`;
	}
	const formatted = `${getSymbol(currency, locale)} ${number}`;
	return value < 0 ? `-${formatted}` : formatted;
}

/** Format value as number string (no symbol) */
export function formatCurrencyNumber(value, locale = DEFAULT_LOCALE) {
	const number = typeof value !== "number" || Number.isNaN(value) ? 0 : value;
	return getFormatter(settings.currency, locale).format(number);
}

// =============================================================================
// Date Formatting
// =============================================================================

const DATE_OPTIONS = { day: "numeric", month: "short", year: "numeric" };
const TIME_OPTIONS = { hour: "numeric", minute: "2-digit", hour12: true };
// French writes the time on 24 hours: "21:15"
const TIME_OPTIONS_24H = { hour: "2-digit", minute: "2-digit", hour12: false };
const timeOptions = (locale) => (locale.startsWith("fr") ? TIME_OPTIONS_24H : TIME_OPTIONS);

/** Parse a Date, timestamp, "YYYY-MM-DD" (local day), "HH:MM[:SS]" or Frappe datetime string */
function toDate(value) {
	const ymd = typeof value === "string" && value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
	const hms = typeof value === "string" && value.match(/^(\d{1,2}):(\d{2})/);
	const date = ymd
		? new Date(ymd[1], ymd[2] - 1, ymd[3])
		: hms
			? new Date(1970, 0, 1, hms[1], hms[2])
			: new Date(typeof value === "string" ? value.replace(" ", "T") : value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** Format date with month name: "5 نوفمبر 2026" / "Nov 5, 2026" */
export function formatDate(value, locale = DEFAULT_LOCALE) {
	const date = value ? toDate(value) : null;
	return date ? date.toLocaleDateString(locale, DATE_OPTIONS) : "";
}

/** Format time: "9:15 م" / "9:15 PM" / "21:15" in French */
export function formatTime(value, locale = DEFAULT_LOCALE) {
	const date = value ? toDate(value) : null;
	return date ? date.toLocaleTimeString(locale, timeOptions(locale)) : "";
}

/** Format date and time: "5 نوفمبر 2026، 9:15 م" / "Nov 5, 2026, 9:15 PM" / "5 nov. 2026, 21:15" */
export function formatDateTime(value, locale = DEFAULT_LOCALE) {
	const date = value ? toDate(value) : null;
	return date ? date.toLocaleString(locale, { ...DATE_OPTIONS, ...timeOptions(locale) }) : "";
}

/** Get CSS class for positive/negative values */
export function getCurrencyClass(value) {
	return value < 0 ? "text-red-600" : "text-gray-900";
}

// =============================================================================
// Rounding (matches frappe/utils/data.py exactly)
// =============================================================================

/**
 * Banker's Rounding - rounds .5 to nearest even
 * Matches frappe _bankers_rounding()
 */
function bankersRound(num, precision) {
	const multiplier = 10 ** precision;
	// Round to 12 decimal places first to handle floating point errors
	let shifted = Number((num * multiplier).toFixed(12));

	if (shifted === 0) return 0;

	const floor = Math.floor(shifted);
	const decimal = shifted - floor;

	// Calculate epsilon for this number's magnitude
	const epsilon = 2 ** (Math.log2(Math.abs(shifted)) - 52);

	if (Math.abs(decimal - 0.5) < epsilon) {
		// Exactly .5 - round to even
		shifted = floor % 2 === 0 ? floor : floor + 1;
	} else {
		shifted = Math.round(shifted);
	}

	return shifted / multiplier;
}

/**
 * Commercial Rounding - .5 rounds away from zero
 * Matches frappe _round_away_from_zero()
 */
function commercialRound(num, precision) {
	if (num === 0) return 0;

	// Calculate epsilon for this number's magnitude
	const epsilon = 2 ** (Math.log2(Math.abs(num)) - 52);

	// Add epsilon in the direction of the sign, then round
	const adjusted = num + Math.sign(num) * epsilon;
	return Number(adjusted.toFixed(precision));
}

/**
 * Round using system rounding method
 * @param {number} value - Value to round
 * @param {number} precision - Decimal places
 * @returns {number} Rounded value
 */
function round(value, precision) {
	if (typeof value !== "number" || Number.isNaN(value)) return 0;

	// Use Frappe's flt() if available in browser context
	if (typeof window !== "undefined" && typeof window.flt === "function") {
		return window.flt(value, precision);
	}

	// Apply rounding based on system setting
	if (settings.rounding_method === "Commercial Rounding") {
		return commercialRound(value, precision);
	}
	return bankersRound(value, precision);
}

// =============================================================================
// Exported Rounding Functions
// =============================================================================

/** Round to 2 decimal places */
export function round2(value) {
	return round(value, 2);
}

/** Round to 3 decimal places */
export function round3(value) {
	return round(value, 3);
}

/** Round using system currency precision */
export function roundCurrency(value) {
	return round(value, settings.currency);
}

/**
 * What the customer owes on a sale: the exact total, or - when the POS Profile rounds totals
 * (its "Disable Rounded Total" is off) - the total rounded to the whole currency unit, the way
 * ERPNext computes rounded_total (same rounding method as the server). The cart, the payment
 * dialog and the receipt must all read this figure, or whole-gourde cash against an exact total
 * leaves centimes due.
 */
export function roundGrandTotal(value, disableRoundedTotal = true) {
	const exact = roundCurrency(value);
	return disableRoundedTotal ? exact : round(exact, 0);
}

/** Round using system float precision */
export function roundFloat(value) {
	return round(value, settings.float);
}
