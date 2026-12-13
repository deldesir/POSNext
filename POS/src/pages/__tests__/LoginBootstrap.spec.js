/**
 * A sign-in on the till's own page loads the site's settings (number format,
 * precision, receipt options) as a page load does. The page's helpers are
 * stand-ins; the watcher on the session is the page's own.
 * @vitest-environment jsdom
 */
import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => {
	globalThis.__ = (s) => s
	return { session: null, applyBootstrapSettings: null, order: [] }
})

vi.mock("frappe-ui", () => ({ FeatherIcon: { template: "<i />" } }))
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/utils/secureLogin", () => ({
	canLogin: () => true,
	currentLoginEnv: () => ({}),
}))
vi.mock("../../components/ShiftOpeningDialog.vue", () => ({
	default: {
		name: "ShiftOpeningDialog",
		props: ["modelValue"],
		template: "<div />",
	},
}))
vi.mock("../../data/session", async () => {
	const { reactive } = await import("vue")
	h.session = reactive({
		user: null,
		login: { error: null, loading: false, reset() {}, submit() {} },
		get isLoggedIn() {
			return Boolean(this.user)
		},
	})
	return { session: h.session }
})
vi.mock("../../composables/useSessionLock", () => ({
	useSessionLock: () => ({ cachePasswordHashFromLogin: vi.fn() }),
}))
vi.mock("../../utils/sessionCleanup", () => ({ cleanupUserSession: vi.fn() }))
vi.mock("../../utils/csrf", () => ({
	ensureCSRFToken: vi.fn(async () => h.order.push("csrf")),
}))
vi.mock("../../utils/offline/workerClient", () => ({
	offlineWorker: { setCSRFToken: vi.fn() },
}))
vi.mock("@/utils/bootstrapSettings", () => {
	h.applyBootstrapSettings = vi.fn(async () => h.order.push("settings"))
	return { applyBootstrapSettings: h.applyBootstrapSettings }
})

import Login from "../Login.vue"

describe("signing in on the till's own page", () => {
	beforeEach(() => {
		h.session.user = null
		h.order.length = 0
		h.applyBootstrapSettings.mockClear()
	})

	const page = () =>
		mount(Login, {
			global: {
				mocks: { __: (s) => s },
				stubs: { Button: true, Input: true },
			},
		})

	it("loads the site's settings afresh, once the request token is set", async () => {
		const wrapper = page()
		await flushPromises()
		expect(h.applyBootstrapSettings).not.toHaveBeenCalled()

		h.session.user = "cashier@example.com"
		await flushPromises()
		expect(h.applyBootstrapSettings).toHaveBeenCalledTimes(1)
		expect(h.applyBootstrapSettings).toHaveBeenCalledWith({ reload: true })
		expect(h.order).toEqual(["csrf", "settings"])
		wrapper.unmount()
	})

	it("still opens the shift dialog when the settings cannot be loaded", async () => {
		h.applyBootstrapSettings.mockRejectedValueOnce(new Error("offline"))
		const wrapper = page()
		await flushPromises()
		h.session.user = "cashier@example.com"
		await flushPromises()
		const dialog = wrapper.findComponent({ name: "ShiftOpeningDialog" })
		expect(dialog.props("modelValue")).toBe(true)
		wrapper.unmount()
	})
})
