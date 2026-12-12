/**
 * The opening dialog puts closing first for a shift from an earlier day, keeps
 * the cashier's Resume for the sale screen, shows an older open shift that
 * comes back after a close, and still offers Resume when the server is out of
 * reach.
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
		// nothing queued offline (the close path is covered with the real store
		// in ShiftOpeningDialogClose.spec.js)
		sync: {
			isOffline: false,
			pendingExpensesCount: 0,
			syncAllPending: async () => ({ success: 0 }),
			updatePendingCount: async () => {},
		},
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
					if (data instanceof Error) throw data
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
vi.mock("@/data/session", () => ({ sessionUser: () => "cashier@example.com" }))

const { resumedShiftName, shiftState } = await import("@/composables/useShift")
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
		shiftState.value = {
			...shiftState.value,
			isOpen: false,
			pos_opening_shift: null,
		}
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

	const linkDropped = () => {
		answers["pos_next.api.pos_profile.get_pos_profiles"] = new Error(
			"Failed to fetch",
		)
		answers[CHECK] = new Error("Failed to fetch")
	}
	const tillHolds = (name, start, user, overrides = {}) => {
		const held = openShift(name, start)
		held.pos_opening_shift.user = user
		shiftState.value = {
			...held,
			isOpen: true,
			_receivedAt: Date.now(),
			_serverNow: SERVER_NOW,
			...overrides,
		}
	}

	it("offers Resume on the till's own shift when the server is out of reach", async () => {
		// the start read the shift from the server, then the link dropped
		tillHolds(
			"POSA-OS-26-0000174",
			"2026-12-11 07:10:00",
			"cashier@example.com",
		)
		linkDropped()
		const wrapper = await mountDialog()
		expect(wrapper.text()).toContain("Existing Shift Found")
		expect(wrapper.text()).not.toContain("This shift began on an earlier day")
		await click(wrapper, "Resume Shift")
		expect(resumedShiftName.value).toBe("POSA-OS-26-0000174")
		expect(wrapper.emitted("shift-opened")).toHaveLength(1)
	})

	it("does not offer another user's shift held by the till", async () => {
		tillHolds("POSA-OS-26-0000133", "2026-12-11 07:10:00", "other@example.com")
		linkDropped()
		const wrapper = await mountDialog()
		expect(wrapper.text()).not.toContain("Existing Shift Found")
	})

	it("counts the age of the till's answer in the shift's day", async () => {
		// answered at 23:50, the link dropped, the cashier looks 20 minutes later
		tillHolds(
			"POSA-OS-26-0000171",
			"2026-12-10 08:00:00",
			"cashier@example.com",
			{
				_serverNow: "2026-12-10 23:50:00",
				_receivedAt: Date.now() - 20 * 60 * 1000,
			},
		)
		linkDropped()
		const wrapper = await mountDialog()
		expect(wrapper.text()).toContain("This shift began on an earlier day")
	})
})
