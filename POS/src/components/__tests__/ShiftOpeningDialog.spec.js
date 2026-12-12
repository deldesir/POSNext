/**
 * The opening dialog puts closing first for a shift from an earlier day, keeps
 * the cashier's Resume for the sale screen, and shows an older open shift that
 * comes back after a close.
 * @vitest-environment jsdom
 */
import { flushPromises, mount } from "@vue/test-utils"
import { createPinia, setActivePinia } from "pinia"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { answers, showError, sync } = vi.hoisted(() => {
	globalThis.__ = (s, args) =>
		args ? s.replace(/\{(\d+)\}/g, (_, n) => args[n]) : s
	return {
		answers: {},
		showError: vi.fn(),
		sync: { pendingExpensesCount: 0 },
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
					const answer = answers[options.url]
					const data = typeof answer === "function" ? answer() : answer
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
vi.mock("@/composables/useToast", () => ({ useToast: () => ({ showError }) }))
vi.mock("@/stores/posSync", () => ({ usePOSSyncStore: () => sync }))

const { resumedShiftName } = await import("@/composables/useShift")
const { default: ShiftOpeningDialog } = await import(
	"../ShiftOpeningDialog.vue"
)

const CHECK = "pos_next.api.shifts.check_opening_shift"
const SERVER_NOW = "2026-12-11 07:30:00.000000"
const openShift = (name, start) => ({
	pos_opening_shift: { name, period_start_date: start },
	pos_profile: { name: "Till A", company: "Shop" },
	company: { name: "Shop" },
	server_now: SERVER_NOW,
})

const mountDialog = async () => {
	const wrapper = mount(ShiftOpeningDialog, {
		props: { modelValue: true },
		global: { mocks: { __: globalThis.__ }, stubs: { TranslatedHTML: true } },
	})
	await flushPromises()
	return wrapper
}
const buttonLabels = (wrapper) => wrapper.findAll("button").map((b) => b.text())
const click = (wrapper, label) =>
	wrapper
		.findAll("button")
		.find((b) => b.text() === label)
		.trigger("click")

describe("ShiftOpeningDialog with an open shift", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		resumedShiftName.value = null
		showError.mockClear()
		sync.pendingExpensesCount = 0
		localStorage.clear()
		answers["pos_next.api.pos_profile.get_pos_profiles"] = [
			{ name: "Till A", company: "Shop", currency: "HTG" },
		]
		answers["pos_next.api.shifts.get_opening_dialog_data"] = {
			payments_method: [],
		}
	})

	it("puts Close & Open New first for a shift from an earlier day", async () => {
		answers[CHECK] = openShift(
			"POSA-OS-26-0000171",
			"2026-12-08 07:27:12.123456",
		)
		const wrapper = await mountDialog()
		const labels = buttonLabels(wrapper)
		expect(wrapper.text()).toContain("This shift began on an earlier day")
		expect(labels.indexOf("Close & Open New")).toBeGreaterThanOrEqual(0)
		expect(labels.indexOf("Close & Open New")).toBeLessThan(
			labels.indexOf("Resume Shift"),
		)
	})

	it("keeps Resume first for a shift opened today", async () => {
		answers[CHECK] = openShift("POSA-OS-26-0000174", "2026-12-11 07:10:00")
		const wrapper = await mountDialog()
		const labels = buttonLabels(wrapper)
		expect(wrapper.text()).not.toContain("This shift began on an earlier day")
		expect(labels.indexOf("Resume Shift")).toBeLessThan(
			labels.indexOf("Close & Open New"),
		)
	})

	it("hands the cashier's Resume to the sale screen", async () => {
		answers[CHECK] = openShift("POSA-OS-26-0000171", "2026-12-08 07:27:12")
		const wrapper = await mountDialog()
		await click(wrapper, "Resume Shift")
		expect(resumedShiftName.value).toBe("POSA-OS-26-0000171")
		expect(wrapper.emitted("shift-opened")).toHaveLength(1)
	})

	it("shows an older open shift that comes back after a close", async () => {
		const shifts = [
			openShift("POSA-OS-26-0000173", "2026-12-10 07:40:00"),
			openShift("POSA-OS-26-0000171", "2026-12-08 07:27:12"),
		]
		answers[CHECK] = () => shifts[0] || null
		const wrapper = await mountDialog()
		await click(wrapper, "Close & Open New")
		shifts.shift() // the closing dialog closed 173
		wrapper
			.findComponent({ name: "ShiftClosingDialog" })
			.vm.$emit("shift-closed")
		await flushPromises()
		expect(wrapper.text()).toContain("Existing Shift Found")
		expect(wrapper.text()).toContain("This shift began on an earlier day")
		expect(buttonLabels(wrapper)).not.toContain("Open Shift")
	})

	it("opens the new-shift form once no shift is left open", async () => {
		const shifts = [openShift("POSA-OS-26-0000171", "2026-12-08 07:27:12")]
		answers[CHECK] = () => shifts[0] || null
		const wrapper = await mountDialog()
		await click(wrapper, "Close & Open New")
		shifts.shift()
		wrapper
			.findComponent({ name: "ShiftClosingDialog" })
			.vm.$emit("shift-closed")
		await flushPromises()
		expect(buttonLabels(wrapper)).toContain("Open Shift")
	})

	it("does not start a close while offline expenses wait to sync", async () => {
		answers[CHECK] = openShift("POSA-OS-26-0000171", "2026-12-08 07:27:12")
		sync.pendingExpensesCount = 2
		const wrapper = await mountDialog()
		await click(wrapper, "Close & Open New")
		expect(showError).toHaveBeenCalledTimes(1)
		expect(
			wrapper.findComponent({ name: "ShiftClosingDialog" }).props("modelValue"),
		).toBe(false)
	})
})
