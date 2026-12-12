/**
 * "Close & Open New" in the opening dialog sends the documents queued offline
 * first, then keeps the till's guard on expenses still waiting. Runs the real
 * sync store; only its storage layer is faked. The dialog is the first screen
 * after sign-in, so nothing else has made the store yet.
 * @vitest-environment jsdom
 */
import { flushPromises, mount } from "@vue/test-utils"
import { createPinia, setActivePinia } from "pinia"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { answers, showError, queue, connection } = vi.hoisted(() => {
	globalThis.__ = (s) => s
	return {
		answers: {},
		showError: vi.fn(),
		queue: { invoices: 0, expenses: 0, syncs: [] },
		connection: { offline: false },
	}
})

vi.mock("frappe-ui", async () => {
	const { h, reactive } = await import("vue")
	return {
		call: vi.fn(),
		Button: {
			inheritAttrs: false,
			render() {
				return h(
					"button",
					{ onClick: this.$attrs.onClick },
					this.$slots.default?.(),
				)
			},
		},
		Input: { render: () => h("input") },
		Dialog: {
			props: ["modelValue", "options"],
			render() {
				return this.modelValue
					? h("div", [this.$slots["body-content"]?.(), this.$slots.actions?.()])
					: null
			},
		},
		createResource: (options) => {
			const resource = reactive({
				data: null,
				error: null,
				loading: false,
				reset() {
					resource.data = null
				},
				async fetch() {
					const data = answers[options.url]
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
vi.mock("@/components/ShiftClosingDialog.vue", () => ({
	default: {
		name: "ShiftClosingDialog",
		props: ["modelValue", "openingShift"],
		emits: ["shift-closed"],
		render: () => null,
	},
}))
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showError, showSuccess: vi.fn(), showWarning: vi.fn() }),
}))
vi.mock("@/utils/offline", () => ({
	getPendingExpenseCount: async () => queue.expenses,
	syncOfflineInvoices: async () => {
		queue.syncs.push("invoices")
		const success = queue.invoices
		queue.invoices = 0
		return { success, failed: 0 }
	},
	syncOfflineExpenses: async () => {
		queue.syncs.push("expenses")
		const success = queue.expenses
		queue.expenses = 0
		return { success, failed: 0 }
	},
	saveOfflineExpense: vi.fn(),
	getPendingExpenses: vi.fn(),
	deleteOfflineExpense: vi.fn(),
	discardOfflineExpenseAttachments: vi.fn(),
	cacheCustomersFromServer: vi.fn(),
	cachePaymentMethodsFromServer: vi.fn(),
	cacheSalesPersonsFromServer: vi.fn(),
	cacheExpenseDialogData: vi.fn(),
	cacheInvoiceHistory: vi.fn(),
	cacheUnpaidInvoices: vi.fn(),
	cacheUnpaidSummary: vi.fn(),
}))
vi.mock("@/utils/offline/workerClient", () => ({
	offlineWorker: { getOfflineInvoiceCount: async () => queue.invoices },
}))
vi.mock("@/utils/offline/offlineState", () => ({
	offlineState: {
		get isOffline() {
			return connection.offline
		},
		getConnectionQuality: () => "good",
		subscribe: vi.fn(),
	},
}))
vi.mock("@/utils/apiWrapper", () => ({ call: vi.fn() }))

const { default: ShiftOpeningDialog } = await import(
	"../ShiftOpeningDialog.vue"
)

const openDialogOnYesterdaysShift = async () => {
	answers["pos_next.api.pos_profile.get_pos_profiles"] = [
		{ name: "Till A", company: "Shop" },
	]
	answers["pos_next.api.shifts.check_opening_shift"] = {
		pos_opening_shift: {
			name: "POSA-OS-26-0000171",
			period_start_date: "2026-12-10 07:27:12",
		},
		pos_profile: { name: "Till A" },
		company: { name: "Shop" },
		server_now: "2026-12-11 07:30:00.000000",
	}
	const wrapper = mount(ShiftOpeningDialog, {
		props: { modelValue: true },
		global: { mocks: { __: globalThis.__ }, stubs: { TranslatedHTML: true } },
	})
	await flushPromises()
	return wrapper
}
const closeAndOpenNew = async (wrapper) => {
	await wrapper
		.findAll("button")
		.find((b) => b.text() === "Close & Open New")
		.trigger("click")
	await flushPromises()
}
const closingDialogOpen = (wrapper) =>
	wrapper.findComponent({ name: "ShiftClosingDialog" }).props("modelValue")

describe("Close & Open New with documents queued offline", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		showError.mockClear()
		Object.assign(queue, { invoices: 0, expenses: 0, syncs: [] })
		connection.offline = false
		localStorage.clear()
	})

	it("sends the queued sales and expenses before the close", async () => {
		Object.assign(queue, { invoices: 3, expenses: 2 })
		const wrapper = await openDialogOnYesterdaysShift()
		await closeAndOpenNew(wrapper)
		expect(queue.syncs).toEqual(
			expect.arrayContaining(["invoices", "expenses"]),
		)
		expect(showError).not.toHaveBeenCalled()
		expect(closingDialogOpen(wrapper)).toBe(true)
	})

	it("refuses the close while offline expenses still wait", async () => {
		connection.offline = true
		queue.expenses = 2
		const wrapper = await openDialogOnYesterdaysShift()
		await closeAndOpenNew(wrapper)
		expect(queue.syncs).toEqual([])
		expect(showError).toHaveBeenCalledTimes(1)
		expect(closingDialogOpen(wrapper)).toBe(false)
	})

	it("lets the close through offline when nothing waits", async () => {
		connection.offline = true
		const wrapper = await openDialogOnYesterdaysShift()
		await closeAndOpenNew(wrapper)
		expect(showError).not.toHaveBeenCalled()
		expect(closingDialogOpen(wrapper)).toBe(true)
	})
})
