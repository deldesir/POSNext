/**
 * The shift check keeps the server's clock with the shift, and marks a shift
 * read back from the offline cache, so the till can tell an earlier day's
 * shift and an offline start apart.
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

const { resources } = vi.hoisted(() => ({ resources: {} }))

vi.mock("frappe-ui", () => ({
	createResource: (options) => {
		resources[options.url] = options
		return { fetch: vi.fn(), submit: vi.fn(), reset: vi.fn() }
	},
}))

const { shiftState, useShift } = await import("../useShift")

const answer = {
	pos_opening_shift: {
		name: "POSA-OS-26-0000171",
		period_start_date: "2026-12-08 07:27:12.123456",
	},
	pos_profile: { name: "Till A" },
	company: { name: "Shop" },
	server_now: "2026-12-11 07:30:00.000000",
}
const check = () => resources["pos_next.api.shifts.check_opening_shift"]

describe("useShift check", () => {
	beforeEach(() => {
		localStorage.clear()
		vi.spyOn(console, "error").mockImplementation(() => {})
		useShift()
	})

	it("keeps the server's clock with the shift it found", () => {
		check().onSuccess(answer)
		expect(shiftState.value.isOpen).toBe(true)
		expect(shiftState.value._serverNow).toBe("2026-12-11 07:30:00.000000")
		expect(shiftState.value._fromCache).toBeFalsy()
	})

	it("marks a shift read back from the offline cache", () => {
		check().onSuccess(answer)
		check().onError(new Error("Failed to fetch"))
		expect(shiftState.value.isOpen).toBe(true)
		expect(shiftState.value._fromCache).toBe(true)
		expect(shiftState.value._serverNow).toBe("2026-12-11 07:30:00.000000")
	})

	it("treats a shift opened just now as today's", () => {
		resources["pos_next.api.shifts.create_opening_shift"].onSuccess(answer)
		expect(shiftState.value.isOpen).toBe(true)
		expect(shiftState.value._serverNow).toBe(null)
		expect(shiftState.value._fromCache).toBeFalsy()
	})
})
