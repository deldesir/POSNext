/**
 * Signing out forgets the cashier's Resume, so the next sign-in asks again
 * about a shift from an earlier day.
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from "vitest"

vi.mock("frappe-ui", () => ({
	call: vi.fn(),
	createResource: () => ({ submit: vi.fn(), reload: vi.fn(), fetch: vi.fn() }),
}))
vi.mock("@/utils/draftManager", () => ({ clearAllDrafts: vi.fn() }))
vi.mock("@/utils/offline/offlineReceiptCache", () => ({
	clearAllOfflineReceiptPayloads: vi.fn(),
}))
vi.mock("@/stores/posCart", () => ({
	usePOSCartStore: () => ({ dropPendingSubmit: vi.fn(), stopCartPersistence: vi.fn() }),
}))
vi.mock("@/stores/customerSearch", () => ({
	useCustomerSearchStore: () => ({ reset: vi.fn() }),
}))
vi.mock("@/stores/posUI", () => ({
	usePOSUIStore: () => ({ resetAllDialogs: vi.fn() }),
}))
vi.mock("@/composables/useSessionLock", () => ({
	useSessionLock: () => ({ clearLock: vi.fn(), stopActivityTracking: vi.fn() }),
}))

const { resumedShiftName, shiftState } = await import("@/composables/useShift")
const { cleanupUserSession } = await import("../sessionCleanup")

describe("cleanupUserSession", () => {
	it("forgets the shift the cashier chose to resume", async () => {
		resumedShiftName.value = "POSA-OS-26-0000171"
		shiftState.value = { ...shiftState.value, isOpen: true }
		await cleanupUserSession()
		expect(resumedShiftName.value).toBe(null)
		expect(shiftState.value.isOpen).toBe(false)
	})
})
