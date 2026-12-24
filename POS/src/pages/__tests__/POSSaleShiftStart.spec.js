/**
 * The sale screen asks before it resumes a shift from an earlier day, and
 * shows the till and its shift actions only once it is set up on the open
 * shift. Child components and the stores unrelated to shifts are stand-ins;
 * the shift state, the shift store and the UI store are real.
 * @vitest-environment jsdom
 */
import { flushPromises, mount } from "@vue/test-utils"
import { createPinia, setActivePinia } from "pinia"
import { beforeEach, describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => {
	globalThis.__ = (s, args) =>
		args ? s.replace(/\{(\d+)\}/g, (_, n) => args[n]) : s
	window.matchMedia ||= () => ({
		matches: false,
		addEventListener() {},
		removeEventListener() {},
	})
	const stores = {}
	// A stand-in whose unknown members are async no-op functions; pass a
	// reactive object for values the sale screen watches
	const standIn = (name, target = {}) => {
		const proxy = new Proxy(target, {
			get(t, key) {
				if (typeof key === "symbol" || key === "then" || key === "toJSON")
					return t[key]
				if (key.startsWith("__v")) return t[key]
				if (!(key in t)) t[key] = vi.fn(async () => undefined)
				return t[key]
			},
			// write through the reactive object itself, so watchers see it
			set(t, key, value) {
				t[key] = value
				return true
			},
		})
		stores[name] = proxy
		return proxy
	}
	return { answers: {}, stores, standIn }
})

vi.mock("frappe-ui", async () => {
	const { h: render, reactive } = await import("vue")
	return {
		call: vi.fn(),
		Button: {
			inheritAttrs: false,
			render() {
				return render(
					"button",
					{ onClick: this.$attrs.onClick },
					this.$slots.default?.(),
				)
			},
		},
		Dialog: { render: () => null },
		createResource: (options) => {
			const resource = reactive({
				data: null,
				loading: false,
				reset() {},
				reload() {
					return resource.fetch()
				},
				async fetch() {
					const answer = h.answers[options.url]
					let data
					try {
						data = await (typeof answer === "function" ? answer() : answer)
					} catch (error) {
						options.onError?.(error)
						throw error
					}
					resource.data = data
					options.onSuccess?.(data)
					return data
				},
				submit() {
					return resource.fetch()
				},
			})
			return resource
		},
	}
})
vi.mock("@/data/session", () => ({
	session: h.standIn("session", { user: "cashier@example.com" }),
}))
vi.mock("@/utils/qzTray", async () => {
	const { ref } = await import("vue")
	return { qzConnected: ref(false), connect: vi.fn(), disconnect: vi.fn() }
})
vi.mock("@/utils/offline/workerClient", () => ({
	CACHE_WRITE_FAILED_EVENT: "pos-cache-write-failed",
	offlineWorker: h.standIn("offlineWorker"),
}))
vi.mock("@/utils/offline/items", () => ({ deductCachedBatchQty: vi.fn() }))
vi.mock("@/utils/offline/offlineReceiptCache", () => ({
	cacheOfflineReceiptPayload: vi.fn(),
}))
vi.mock("@/utils/offline/sync", () => ({
	cacheInvoiceHistory: vi.fn(),
	getCachedInvoiceHistory: vi.fn(async () => []),
}))
vi.mock("@/utils/printInvoice", () => ({
	hydrateLocalOnlyInvoice: vi.fn(),
	printInvoice: vi.fn(),
	printInvoiceByName: vi.fn(),
	printWithSilentFallback: vi.fn(),
}))
vi.mock("@/utils/sessionCleanup", () => ({ cleanupUserSession: vi.fn() }))
vi.mock("@/utils/apiWrapper", () => ({ call: vi.fn(async () => ({})) }))

vi.mock("@/components/ShiftClosingDialog.vue", () => ({
	default: { name: "ShiftClosingDialog", render: () => null },
}))
vi.mock("@/components/ShiftOpeningDialog.vue", () => ({
	default: {
		name: "ShiftOpeningDialog",
		props: ["modelValue"],
		emits: ["shift-opened"],
		render: () => null,
	},
}))
vi.mock("@/components/common/ClearCacheOverlay.vue", () => ({
	default: { name: "ClearCacheOverlay", render: () => null },
}))
vi.mock("@/components/common/LoadingSpinner.vue", () => ({
	default: { name: "LoadingSpinner", render: () => null },
}))
vi.mock("@/components/common/POSFooter.vue", () => ({
	default: { name: "POSFooter", render: () => null },
}))
vi.mock("@/components/common/SessionLockScreen.vue", () => ({
	default: { name: "SessionLockScreen", render: () => null },
}))
vi.mock("@/components/invoices/InvoiceDetailDialog.vue", () => ({
	default: { name: "InvoiceDetailDialog", render: () => null },
}))
vi.mock("@/components/invoices/InvoiceManagement.vue", () => ({
	default: { name: "InvoiceManagement", render: () => null },
}))
vi.mock("@/components/pos/ManagementSlider.vue", () => ({
	default: { name: "ManagementSlider", render: () => null },
}))
vi.mock("@/components/pos/POSHeader.vue", async () => {
	const { h: render } = await import("vue")
	return {
		default: {
			name: "POSHeader",
			render() {
				return render("div", { class: "header-menu" }, [
					this.$slots["menu-items"]?.(),
					this.$slots["additional-actions"]?.(),
				])
			},
		},
	}
})
vi.mock("@/components/sale/BatchSerialDialog.vue", () => ({
	default: { name: "BatchSerialDialog", render: () => null },
}))
vi.mock("@/components/sale/CouponDialog.vue", () => ({
	default: { name: "CouponDialog", render: () => null },
}))
vi.mock("@/components/sale/CreateCustomerDialog.vue", () => ({
	default: { name: "CreateCustomerDialog", render: () => null },
}))
vi.mock("@/components/sale/CustomerDialog.vue", () => ({
	default: { name: "CustomerDialog", render: () => null },
}))
vi.mock("@/components/sale/DraftInvoicesDialog.vue", () => ({
	default: { name: "DraftInvoicesDialog", render: () => null },
}))
vi.mock("@/components/sale/ExpenseDialog.vue", () => ({
	default: { name: "ExpenseDialog", render: () => null },
}))
vi.mock("@/components/sale/InvoiceCart.vue", () => ({
	default: { name: "InvoiceCart", render: () => null },
}))
vi.mock("@/components/sale/InvoiceHistoryDialog.vue", () => ({
	default: { name: "InvoiceHistoryDialog", render: () => null },
}))
vi.mock("@/components/sale/ItemSelectionDialog.vue", () => ({
	default: { name: "ItemSelectionDialog", render: () => null },
}))
vi.mock("@/components/sale/ItemsSelector.vue", () => ({
	default: { name: "ItemsSelector", render: () => null },
}))
vi.mock("@/components/sale/OffersDialog.vue", () => ({
	default: { name: "OffersDialog", render: () => null },
}))
vi.mock("@/components/sale/OfflineInvoicesDialog.vue", () => ({
	default: { name: "OfflineInvoicesDialog", render: () => null },
}))
vi.mock("@/components/sale/PaymentDialog.vue", () => ({
	default: { name: "PaymentDialog", render: () => null },
}))
vi.mock("@/components/sale/ProductManagement.vue", () => ({
	default: { name: "ProductManagement", render: () => null },
}))
vi.mock("@/components/sale/PromotionManagement.vue", () => ({
	default: { name: "PromotionManagement", render: () => null },
}))
vi.mock("@/components/sale/ReturnInvoiceDialog.vue", () => ({
	default: { name: "ReturnInvoiceDialog", render: () => null },
}))
vi.mock("@/components/sale/ShiftHistoryDialog.vue", () => ({
	default: { name: "ShiftHistoryDialog", render: () => null },
}))
vi.mock("@/components/sale/WarehouseAvailabilityDialog.vue", () => ({
	default: { name: "WarehouseAvailabilityDialog", render: () => null },
}))
vi.mock("@/components/settings/POSSettings.vue", () => ({
	default: { name: "POSSettings", render: () => null },
}))
vi.mock("@/composables/useKeyboardShortcuts", () => ({
	useGlobalShortcuts: () =>
		h.stores.useGlobalShortcuts || h.standIn("useGlobalShortcuts"),
}))
vi.mock("@/composables/useLocale", () => ({
	useLocale: () => h.stores.useLocale || h.standIn("useLocale"),
}))
vi.mock("@/composables/usePOSEvents", () => ({
	usePOSEvents: () => h.stores.usePOSEvents || h.standIn("usePOSEvents"),
}))
vi.mock("@/composables/useRealtimeStock", () => ({
	useRealtimeStock: () =>
		h.stores.useRealtimeStock || h.standIn("useRealtimeStock"),
}))
vi.mock("@/composables/useSessionLock", () => ({
	useSessionLock: () => h.stores.useSessionLock || h.standIn("useSessionLock"),
}))
vi.mock("@/composables/useToast", () => ({
	useToast: () => h.stores.useToast || h.standIn("useToast"),
}))
vi.mock("@/data/user", () => ({
	useUserData: () => h.stores.useUserData || h.standIn("useUserData"),
}))
vi.mock("@/stores/bootstrap", () => ({
	useBootstrapStore: () =>
		h.stores.useBootstrapStore || h.standIn("useBootstrapStore"),
}))
vi.mock("@/stores/customerSearch", () => ({
	useCustomerSearchStore: () =>
		h.stores.useCustomerSearchStore || h.standIn("useCustomerSearchStore"),
}))
vi.mock("@/stores/itemSearch", () => ({
	useItemSearchStore: () =>
		h.stores.useItemSearchStore || h.standIn("useItemSearchStore"),
}))
vi.mock("@/stores/posCart", () => ({
	usePOSCartStore: () =>
		h.stores.usePOSCartStore || h.standIn("usePOSCartStore"),
}))
vi.mock("@/stores/posDrafts", () => ({
	usePOSDraftsStore: () =>
		h.stores.usePOSDraftsStore || h.standIn("usePOSDraftsStore"),
}))
vi.mock("@/stores/posSettings", () => ({
	usePOSSettingsStore: () =>
		h.stores.usePOSSettingsStore || h.standIn("usePOSSettingsStore"),
}))
vi.mock("@/stores/posSync", () => ({
	usePOSSyncStore: () =>
		h.stores.usePOSSyncStore || h.standIn("usePOSSyncStore"),
}))
vi.mock("@/stores/serialNumber", () => ({
	useSerialNumberStore: () =>
		h.stores.useSerialNumberStore || h.standIn("useSerialNumberStore"),
}))
vi.mock("@/stores/stock", () => ({
	useStockStore: () => h.stores.useStockStore || h.standIn("useStockStore"),
}))

const { reactive } = await import("vue")
const { resumedShiftName, shiftState } = await import("@/composables/useShift")
const { usePOSUIStore } = await import("@/stores/posUI")
const { default: POSSale } = await import("../POSSale.vue")

const CHECK = "pos_next.api.shifts.check_opening_shift"
const shiftAnswer = (name, start) => ({
	pos_opening_shift: { name, period_start_date: start },
	pos_profile: { name: "Till A", company: "Shop", warehouse: "Stores" },
	company: { name: "Shop", default_currency: "HTG" },
	server_now: "2026-12-11 07:30:00.000000",
})

// The header's shift actions; "Switch To Desk" also needs the desk role
const SHIFT_ACTIONS = [
	"Draft Invoices",
	"Invoice History",
	"Return Invoice",
	"Close Shift",
]
const menuLabels = (wrapper) =>
	wrapper
		.find(".header-menu")
		.findAll("button")
		.map((b) => b.text())

const mountSale = async () => {
	const wrapper = mount(POSSale, { global: { mocks: { __: globalThis.__ } } })
	await flushPromises()
	await flushPromises()
	return wrapper
}

describe("POSSale start with an open shift", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		for (const key of Object.keys(h.stores)) delete h.stores[key]
		h.standIn(
			"usePOSCartStore",
			reactive({
				posOpeningShift: null,
				posProfile: null,
				appliedOffers: [],
				invoiceItems: [],
				items: [],
			}),
		)
		h.standIn("usePOSSyncStore", { isOffline: false, totalPendingCount: 0 })
		h.standIn("usePOSSettingsStore", { settings: {} })
		// subscriptions hand back their own cleanup
		h.standIn("useRealtimeStock", { onStockUpdate: () => () => {} })
		h.standIn("useBootstrapStore", { data: {} })
		resumedShiftName.value = null
		shiftState.value = {
			...shiftState.value,
			isOpen: false,
			pos_opening_shift: null,
		}
		localStorage.clear()
	})

	it("asks before a shift from an earlier day and keeps the till hidden", async () => {
		h.answers[CHECK] = shiftAnswer("POSA-OS-26-0000171", "2026-12-08 07:27:12")
		const wrapper = await mountSale()
		expect(usePOSUIStore().showOpenShiftDialog).toBe(true)
		expect(h.stores.usePOSCartStore.posOpeningShift).toBe(null)
		expect(wrapper.text()).toContain("A shift is still open")
		expect(menuLabels(wrapper)).toContain("View Shift")
		for (const action of SHIFT_ACTIONS)
			expect(menuLabels(wrapper)).not.toContain(action)
	})

	it("sets the till up on a shift opened today", async () => {
		h.answers[CHECK] = shiftAnswer("POSA-OS-26-0000174", "2026-12-11 07:10:00")
		const wrapper = await mountSale()
		expect(usePOSUIStore().showOpenShiftDialog).toBe(false)
		expect(h.stores.usePOSCartStore.posOpeningShift).toBe("POSA-OS-26-0000174")
		expect(wrapper.text()).not.toContain("A shift is still open")
		for (const action of SHIFT_ACTIONS)
			expect(menuLabels(wrapper)).toContain(action)
	})

	it("takes the Resume chosen at sign-in without asking again", async () => {
		h.answers[CHECK] = shiftAnswer("POSA-OS-26-0000171", "2026-12-08 07:27:12")
		resumedShiftName.value = "POSA-OS-26-0000171"
		await mountSale()
		expect(usePOSUIStore().showOpenShiftDialog).toBe(false)
		expect(h.stores.usePOSCartStore.posOpeningShift).toBe("POSA-OS-26-0000171")
		expect(resumedShiftName.value).toBe(null)
	})

	it("sets the till up once the cashier resumes, and forgets the choice", async () => {
		h.answers[CHECK] = shiftAnswer("POSA-OS-26-0000171", "2026-12-08 07:27:12")
		const wrapper = await mountSale()
		resumedShiftName.value = "POSA-OS-26-0000171" // what the dialog's Resume does
		wrapper
			.findComponent({ name: "ShiftOpeningDialog" })
			.vm.$emit("shift-opened")
		await flushPromises()
		expect(h.stores.usePOSCartStore.posOpeningShift).toBe("POSA-OS-26-0000171")
		expect(wrapper.text()).not.toContain("A shift is still open")
		expect(resumedShiftName.value).toBe(null)
	})

	it("keeps a cached shift on an offline start", async () => {
		localStorage.setItem(
			"pos_shift_data",
			JSON.stringify({
				...shiftAnswer("POSA-OS-26-0000171", "2026-12-08 07:27:12"),
				_receivedAt: Date.now(),
			}),
		)
		h.answers[CHECK] = () => {
			throw new Error("Failed to fetch")
		}
		await mountSale()
		expect(usePOSUIStore().showOpenShiftDialog).toBe(false)
		expect(h.stores.usePOSCartStore.posOpeningShift).toBe("POSA-OS-26-0000171")
	})

	it("shows the loading state while it starts again in the same tab", async () => {
		h.answers[CHECK] = shiftAnswer("POSA-OS-26-0000174", "2026-12-11 07:10:00")
		const first = await mountSale()
		first.unmount()
		const ui = usePOSUIStore()
		expect(ui.isLoading).toBe(false)
		// a sign-out from the lock screen clears the till's shift
		h.stores.usePOSCartStore.posOpeningShift = null
		let answerCheck
		h.answers[CHECK] = () =>
			new Promise((resolve) => {
				answerCheck = resolve
			})
		mount(POSSale, { global: { mocks: { __: globalThis.__ } } })
		await flushPromises()
		expect(ui.isLoading).toBe(true)
		answerCheck(shiftAnswer("POSA-OS-26-0000174", "2026-12-11 07:10:00"))
		await flushPromises()
		await flushPromises()
		expect(ui.isLoading).toBe(false)
		expect(h.stores.usePOSCartStore.posOpeningShift).toBe("POSA-OS-26-0000174")
	})
})
