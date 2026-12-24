/**
 * The till asks before it resumes a shift from an earlier day; a Resume the
 * cashier chose in the opening dialog counts once.
 * @vitest-environment jsdom
 */
import { createPinia, setActivePinia } from "pinia"
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("frappe-ui", () => ({
	call: vi.fn(),
	createResource: () => ({ submit: vi.fn(), reload: vi.fn(), fetch: vi.fn() }),
}))

const { resumedShiftName, shiftState } = await import("@/composables/useShift")
const { usePOSShiftStore } = await import("../posShift")

const openShift = (periodStartDate, serverNow) => {
	shiftState.value = {
		pos_opening_shift: {
			name: "POSA-OS-26-0000171",
			period_start_date: periodStartDate,
		},
		pos_profile: { name: "Till A" },
		company: null,
		isOpen: true,
		_initialElapsedMs: 0,
		_receivedAt: Date.now(),
		_serverNow: serverNow,
	}
}

describe("posShift startAction", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		resumedShiftName.value = null
	})

	it("asks about a shift opened on an earlier day", () => {
		openShift("2026-12-08 07:27:12.123456", "2026-12-11 07:30:00.000000")
		expect(usePOSShiftStore().startAction()).toBe("ask")
	})

	it("resumes a shift opened today", () => {
		openShift("2026-12-11 07:10:00", "2026-12-11 07:30:00")
		expect(usePOSShiftStore().startAction()).toBe("resume")
	})

	it("takes the cashier's Resume once, then asks again", () => {
		openShift("2026-12-08 07:27:12", "2026-12-11 07:30:00")
		resumedShiftName.value = "POSA-OS-26-0000171"
		const store = usePOSShiftStore()
		expect(store.startAction()).toBe("resume")
		expect(resumedShiftName.value).toBe(null)
		expect(store.startAction()).toBe("ask")
	})

	it("keeps a cached shift from an earlier day when the server did not answer", () => {
		openShift("2026-12-08 07:27:12", "2026-12-10 18:00:00")
		shiftState.value = { ...shiftState.value, _fromCache: true }
		expect(usePOSShiftStore().startAction()).toBe("resume")
	})

	it("opens a shift when none is open", () => {
		shiftState.value = {
			...shiftState.value,
			pos_opening_shift: null,
			isOpen: false,
		}
		expect(usePOSShiftStore().startAction()).toBe("open")
	})
})
