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
	printSettings: null,
	profile: null,
	getPreloadedPrintSettings: () => store.printSettings,
	getPreloadedPOSProfile: () => store.profile,
}

vi.mock("@/stores/bootstrap", () => ({ useBootstrapStore: () => store }))
vi.mock("../printInvoice", () => ({
	configureReceipt: vi.fn(),
	rememberProfilePrintSettings: vi.fn(),
}))

import { applyBootstrapSettings } from "../bootstrapSettings"
import { formatCurrencyNumber, initPrecision, setLocale } from "../currency"
import { configureReceipt, rememberProfilePrintSettings } from "../printInvoice"

describe("applyBootstrapSettings", () => {
	beforeEach(() => {
		store.loaded = false
		store.precision = null
		store.printSettings = null
		store.profile = null
		vi.clearAllMocks()
		setLocale("fr")
		initPrecision({ currency: 2, float: 3, number_format: null })
	})

	it("applies the bootstrap's number format and receipt settings", async () => {
		store.loadInitialData.mockImplementationOnce(async () => {
			store.loaded = true
			store.precision = { currency: 2, float: 3, number_format: "#,###.##" }
			store.printSettings = { print_uom_after_quantity: 1 }
			store.profile = { name: "Main till", print_format: "Receipt" }
		})
		const returned = await applyBootstrapSettings()
		expect(formatCurrencyNumber(1234.5)).toBe("1,234.50")
		expect(configureReceipt).toHaveBeenCalledWith(store.printSettings)
		expect(rememberProfilePrintSettings).toHaveBeenCalledWith(store.profile)
		expect(store.reset).not.toHaveBeenCalled()
		expect(returned).toBe(store)
	})

	it("keeps the remembered format when the bootstrap call gives nothing", async () => {
		initPrecision({ currency: 2, float: 3, number_format: "#,###.##" })
		await applyBootstrapSettings()
		expect(store.loadInitialData).toHaveBeenCalled()
		expect(formatCurrencyNumber(1234.5)).toBe("1,234.50")
	})

	it("does not reject when the bootstrap call throws", async () => {
		initPrecision({ currency: 2, float: 3, number_format: "#,###.##" })
		store.loadInitialData.mockRejectedValueOnce(new Error("offline"))
		await expect(applyBootstrapSettings()).resolves.toBe(store)
		expect(formatCurrencyNumber(1234.5)).toBe("1,234.50")
	})
})
