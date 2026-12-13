// @vitest-environment jsdom
import { mount } from "@vue/test-utils"
import { afterEach, describe, expect, it, vi } from "vitest"
import { nextTick } from "vue"
import {
	formatCurrency,
	formatCurrencyNumber,
	formatDate,
	formatNumber,
	initPrecision,
	setLocale,
} from "../currency"

const site = (number_format) =>
	initPrecision({ currency: 2, float: 3, number_format })

describe("the site's number format", () => {
	afterEach(() => {
		site(null)
		setLocale("en")
	})

	it("keeps the site's marks whatever the language", () => {
		site("#,###.##")
		for (const lang of ["en", "fr", "pt-br", "ar"]) {
			setLocale(lang)
			expect(formatCurrencyNumber(1234567.5)).toBe("1,234,567.50")
			expect(formatNumber(1234.5)).toBe("1,234.5")
		}
	})

	it("prints each format with decimals, in any language", () => {
		const printed = {
			"#,###.##": "1,234,567.50",
			"#.###,##": "1.234.567,50",
			"# ###.##": "1 234 567.50",
			"# ###,##": "1 234 567,50",
			"#'###.##": "1'234'567.50",
			"#, ###.##": "1, 234, 567.50",
			"#,##,###.##": "12,34,567.50",
			"#,###.###": "1,234,567.50",
		}
		for (const lang of ["en", "fr"]) {
			setLocale(lang)
			for (const [format, text] of Object.entries(printed)) {
				site(format)
				expect(formatCurrencyNumber(1234567.5)).toBe(text)
			}
		}
	})

	it("leaves the formats without decimals, and names that are no format, to the language", () => {
		setLocale("en")
		for (const format of [
			"#.###",
			"#,###",
			"constructor",
			"toString",
			" #,###.## ",
		]) {
			site(format)
			expect(formatCurrencyNumber(1234.5)).toBe("1,234.50")
		}
	})

	it("rounds an amount to the precision and keeps quantities apart from amounts", () => {
		site("#,###.##")
		expect(formatCurrencyNumber(1234.567)).toBe("1,234.57")
		initPrecision({ currency: 0, float: 3, number_format: "#,###.##" })
		expect(formatCurrencyNumber(1234.4)).toBe("1,234")
		expect(formatNumber(1234.4)).toBe("1,234.4")
	})

	it("prints zero for an amount that is not a number, and nothing for such a quantity", () => {
		site("# ###,##")
		expect(formatCurrencyNumber("12")).toBe("0,00")
		expect(formatCurrencyNumber(undefined)).toBe("0,00")
		expect(formatNumber("12")).toBe("")
	})

	it("keeps Arabic amounts in reading order with the site's marks", () => {
		setLocale("ar")
		site("#,###.##")
		expect(formatCurrency(1234.5, "EGP")).toBe("1,234.50 ج.م")
		expect(formatCurrency(-1234.5, "EGP")).toBe("\u2066-1,234.50\u2069 ج.م")
		// the language's own minus sign, with its left-to-right mark
		expect(formatCurrencyNumber(-1234.5)).toBe("\u200e-1,234.50")
		expect(formatNumber(-2.5)).toBe("\u200e-2.5")
		// each language keeps its own sign beside the same site format
		expect(formatCurrencyNumber(-5, "en-US")).toBe("-5.00")
		expect(formatCurrencyNumber(-5, "ar-EG-u-nu-latn")).toBe("\u200e-5.00")
		// a mark that is no number separator would let the groups change places
		site("#'###.##")
		expect(formatCurrency(1234567.5, "EGP")).toBe(
			"\u20661'234'567.50\u2069 ج.م",
		)
		site("#, ###.##")
		expect(formatCurrency(1234567.5, "EGP")).toBe(
			"\u20661,\u00a0234,\u00a0567.50\u2069 ج.م",
		)
		site("# ###,##")
		expect(formatCurrency(1234567.5, "EGP")).toBe("1\u00a0234\u00a0567,50 ج.م")
	})

	it("draws again the amounts on screen when the format arrives", async () => {
		site(null)
		setLocale("pt-br")
		const shown = mount({ render: () => formatCurrencyNumber(1234.5) })
		expect(shown.text()).toBe("1.234,50")
		site("#,###.##")
		await nextTick()
		expect(shown.text()).toBe("1,234.50")
		// a precision that changes alone is drawn again too
		initPrecision({ currency: 0, float: 3, number_format: "#,###.##" })
		await nextTick()
		expect(shown.text()).toBe("1,235")
		shown.unmount()
	})

	it("starts with the settings the server gave last", async () => {
		initPrecision({
			currency: 3,
			float: 2,
			rounding_method: "Commercial Rounding",
			number_format: "# ###,##",
		})
		vi.resetModules()
		const again = await import("../currency")
		expect(again.formatCurrencyNumber(1234.5)).toBe("1\u00a0234,500")
		expect(again.getPrecision()).toEqual({
			currency: 3,
			float: 2,
			rounding_method: "Commercial Rounding",
			number_format: "# ###,##",
		})
	})

	it("starts with the language's marks when nothing usable is stored", async () => {
		const stored = [
			null,
			"not json",
			'"#,###.##"',
			'["#,###.##"]',
			'{"currency":"abc","float":-1,"number_format":5}',
			'{"currency":101}',
		]
		for (const value of stored) {
			localStorage.clear()
			if (value !== null) localStorage.setItem("pos_next_precision", value)
			vi.resetModules()
			const fresh = await import("../currency")
			fresh.setLocale("pt-br")
			expect(fresh.formatCurrencyNumber(1234.5)).toBe("1.234,50")
			expect(fresh.getPrecision()).toMatchObject({
				currency: 2,
				float: 3,
				number_format: "#,###.##",
			})
			expect(fresh.roundCurrency(1.005)).not.toBeNaN()
		}
	})

	it("applies the settings when they cannot be stored", () => {
		const full = vi
			.spyOn(Storage.prototype, "setItem")
			.mockImplementation(() => {
				throw new Error("storage full")
			})
		try {
			site("# ###,##")
			expect(formatCurrencyNumber(1234.5)).toBe("1\u00a0234,50")
		} finally {
			full.mockRestore()
		}
	})

	it("puts the currency and the minus sign around the site's digits", () => {
		site("# ###,##")
		setLocale("fr")
		expect(formatCurrency(1234.5, "HTG")).toBe("HTG 1 234,50")
		expect(formatCurrency(-1234.5, "HTG")).toBe("-HTG 1 234,50")
		expect(formatCurrencyNumber(-0.5)).toBe("-0,50")
	})

	it("follows the language while the site's format is not known", () => {
		site(null)
		setLocale("pt-br")
		expect(formatCurrencyNumber(1234.5)).toBe("1.234,50")
		site("#.###")
		expect(formatCurrencyNumber(1234.5)).toBe("1.234,50")
		setLocale("en")
		expect(formatCurrencyNumber(1234.5)).toBe("1,234.50")
	})

	it("leaves dates to the language", () => {
		site("#,###.##")
		setLocale("fr")
		expect(formatDate("2026-11-05")).toBe("5 nov. 2026")
	})

	it("trims a quantity to three decimals, without padding", () => {
		site("#,###.##")
		expect(formatNumber(2)).toBe("2")
		expect(formatNumber(1234.56789)).toBe("1,234.568")
		expect(formatNumber(Number.NaN)).toBe("")
	})
})
