import { afterEach, describe, expect, it } from "vitest"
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

	it("prints each format ERPNext offers", () => {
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
		for (const [format, text] of Object.entries(printed)) {
			site(format)
			expect(formatCurrencyNumber(1234567.5)).toBe(text)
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
