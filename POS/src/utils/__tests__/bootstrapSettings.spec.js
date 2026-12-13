// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"

const store = {
	loaded: false,
	precision: null,
	reset: vi.fn(),
	loadInitialData: vi.fn(async () => null),
	hasBootstrapData: () => store.loaded,
	// what the real store answers when the call failed: defaults, with no format
	getPreloadedPrecision: () =>
		store.precision || {
			currency: 2,
			float: 3,
			rounding_method: null,
			number_format: null,
		},
	getPreloadedPrintSettings: () => null,
	getPreloadedPOSProfile: () => null,
}

vi.mock("@/stores/bootstrap", () => ({ useBootstrapStore: () => store }))
vi.mock("../printInvoice", () => ({
	configureReceipt: vi.fn(),
	rememberProfilePrintSettings: vi.fn(),
}))

import { applyBootstrapSettings } from "../bootstrapSettings"
import { formatCurrencyNumber, initPrecision, setLocale } from "../currency"
import { configureReceipt } from "../printInvoice"

describe("applyBootstrapSettings", () => {
	beforeEach(() => {
		store.loaded = false
		store.precision = null
		vi.clearAllMocks()
		setLocale("fr")
		initPrecision({ currency: 2, float: 3, number_format: null })
	})

	it("gives the formatter the site's number format from the bootstrap", async () => {
		store.loadInitialData.mockImplementationOnce(async () => {
			store.loaded = true
			store.precision = { currency: 2, float: 3, number_format: "#,###.##" }
		})
		const returned = await applyBootstrapSettings()
		expect(formatCurrencyNumber(1234.5)).toBe("1,234.50")
		expect(configureReceipt).toHaveBeenCalled()
		expect(store.reset).not.toHaveBeenCalled()
		expect(returned).toBe(store)
	})

	it("keeps the remembered format when the bootstrap call fails", async () => {
		initPrecision({ currency: 2, float: 3, number_format: "#,###.##" })
		await applyBootstrapSettings()
		expect(store.loadInitialData).toHaveBeenCalled()
		expect(formatCurrencyNumber(1234.5)).toBe("1,234.50")
	})

	it("asks the server again for a sign-in", async () => {
		const order = []
		store.reset.mockImplementationOnce(() => order.push("reset"))
		store.loadInitialData.mockImplementationOnce(async () => order.push("load"))
		await applyBootstrapSettings({ reload: true })
		expect(order).toEqual(["reset", "load"])
	})
})
