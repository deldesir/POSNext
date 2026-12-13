// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => ({
	session: { user: null },
	offline: { isOffline: false },
	preloaded: null,
	server: {},
	call: null,
}))

vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => h.call(...args) }))
vi.mock("@/data/session", () => ({ session: h.session }))
vi.mock("@/utils/offline/offlineState", () => ({ offlineState: h.offline }))
vi.mock("@/stores/bootstrap", () => ({
	useBootstrapStore: () => ({ getPreloadedLocale: () => h.preloaded }),
}))
vi.mock("@/utils/translation", () => ({ translationVersion: { value: 0 } }))

const API = "pos_next.api.localization."

/** A fresh copy of the module, as a page that has just loaded */
async function page() {
	vi.resetModules()
	const { useLocale } = await import("../useLocale")
	return useLocale()
}

function called(method) {
	return h.call.mock.calls.filter(([name]) => name === API + method)
}

describe("the till's language and the server", () => {
	beforeEach(() => {
		localStorage.clear()
		document.documentElement.removeAttribute("lang")
		h.session.user = null
		h.offline.isOffline = false
		h.preloaded = null
		h.server = {
			get_allowed_locales: () => ({ locales: ["ar", "en", "fr"] }),
			get_user_language: () => ({ locale: "fr" }),
			change_user_language: ({ locale }) => ({ success: true, locale }),
		}
		h.call = vi.fn(async (method, params) =>
			h.server[method.replace(API, "")](params),
		)
		window.$changeLanguage = vi.fn(async () => {})
	})

	it("asks for the user's language once someone is signed in, and shows it without saving it again", async () => {
		const till = await page()
		await till.initLocale()
		expect(h.call).not.toHaveBeenCalled()
		expect(till.locale.value).toBe("en")

		h.session.user = "cashier@example.com"
		await till.initLocale()
		expect(called("get_user_language")).toHaveLength(1)
		expect(called("change_user_language")).toHaveLength(0)
		expect(till.locale.value).toBe("fr")
		expect(document.documentElement.getAttribute("lang")).toBe("fr")
		expect(localStorage.getItem("pos_next_language")).toBe("fr")
		expect(window.$changeLanguage).toHaveBeenCalledWith("fr")
		expect(Object.keys(till.supportedLocales.value).sort()).toEqual([
			"ar",
			"en",
			"fr",
		])

		await till.initLocale()
		expect(called("get_user_language")).toHaveLength(1)
		expect(called("get_allowed_locales")).toHaveLength(1)
	})

	it("takes the first user's language from the bootstrap, and asks the server for a later one", async () => {
		h.preloaded = "fr"
		h.session.user = "first@example.com"
		const till = await page()
		await till.initLocale()
		expect(till.locale.value).toBe("fr")
		expect(called("get_user_language")).toHaveLength(0)

		h.session.user = "second@example.com"
		h.server.get_user_language = () => ({ locale: "ar" })
		await till.initLocale()
		expect(called("get_user_language")).toHaveLength(1)
		expect(till.locale.value).toBe("ar")
		expect(till.isRTL.value).toBe(true)
	})

	it("loads the user's translations at a sign-in, even when the device already shows their language", async () => {
		localStorage.setItem("pos_next_language", "fr")
		const till = await page()
		await till.initLocale()
		expect(till.locale.value).toBe("fr")
		expect(window.$changeLanguage).not.toHaveBeenCalled()

		h.session.user = "cashier@example.com"
		await till.initLocale()
		expect(window.$changeLanguage).toHaveBeenCalledTimes(1)
		expect(window.$changeLanguage).toHaveBeenCalledWith("fr")
	})

	it("loads nothing more when the page starts with the user signed in and their language", async () => {
		localStorage.setItem("pos_next_language", "fr")
		h.session.user = "cashier@example.com"
		const till = await page()
		await till.initLocale()
		expect(called("get_user_language")).toHaveLength(1)
		expect(window.$changeLanguage).not.toHaveBeenCalled()
	})

	it("asks once when several parts of the screen start together", async () => {
		h.session.user = "cashier@example.com"
		const till = await page()
		await Promise.all([till.initLocale(), till.initLocale(), till.initLocale()])
		expect(called("get_user_language")).toHaveLength(1)
		expect(called("get_allowed_locales")).toHaveLength(1)
	})

	it("asks again after a request that got no answer", async () => {
		h.session.user = "cashier@example.com"
		const answers = { ...h.server }
		h.server.get_user_language = () => {
			throw new TypeError("Failed to fetch")
		}
		h.server.get_allowed_locales = h.server.get_user_language
		const till = await page()
		await till.initLocale()
		expect(till.locale.value).toBe("en")

		Object.assign(h.server, answers)
		await till.initLocale()
		expect(till.locale.value).toBe("fr")
	})

	it("keeps a language the user picks while the server is still answering", async () => {
		h.session.user = "cashier@example.com"
		let answer
		h.server.get_user_language = () =>
			new Promise((resolve) => {
				answer = resolve
			})
		const till = await page()
		const start = till.initLocale()
		await vi.waitFor(() => expect(answer).toBeTypeOf("function"))
		await till.changeLocale("ar")
		answer({ locale: "fr" })
		await start
		expect(till.locale.value).toBe("ar")
		expect(localStorage.getItem("pos_next_language")).toBe("ar")
	})

	it("does not ask while the server is out of reach, and asks once it is back", async () => {
		h.session.user = "cashier@example.com"
		h.offline.isOffline = true
		const till = await page()
		await till.initLocale()
		expect(h.call).not.toHaveBeenCalled()

		h.offline.isOffline = false
		await till.initLocale()
		expect(till.locale.value).toBe("fr")
	})

	it("saves a language the user picks, then loads its translations", async () => {
		const till = await page()
		await till.changeLocale("ar")
		expect(called("change_user_language")).toEqual([
			[`${API}change_user_language`, { locale: "ar" }],
		])
		expect(till.locale.value).toBe("ar")
		expect(localStorage.getItem("pos_next_language")).toBe("ar")
		expect(window.$changeLanguage).toHaveBeenCalledWith("ar")
	})

	it("goes back to the language in use when the server refuses the change", async () => {
		const till = await page()
		await till.changeLocale("fr")
		window.$changeLanguage.mockClear()
		h.server.change_user_language = () => {
			throw Object.assign(new Error("Locale 'ar' is not supported"), {
				exc_type: "ValidationError",
			})
		}
		h.server.get_allowed_locales = () => ({ locales: ["en", "fr"] })

		await till.changeLocale("ar")
		expect(till.locale.value).toBe("fr")
		expect(till.isRTL.value).toBe(false)
		expect(document.documentElement.getAttribute("lang")).toBe("fr")
		expect(document.documentElement.classList.contains("rtl")).toBe(false)
		expect(localStorage.getItem("pos_next_language")).toBe("fr")
		expect(window.$changeLanguage).not.toHaveBeenCalled()
		expect(Object.keys(till.supportedLocales.value).sort()).toEqual([
			"en",
			"fr",
		])
		const { DEFAULT_LOCALE } = await import("../../utils/currency")
		expect(DEFAULT_LOCALE).toBe("fr-u-nu-latn")
	})

	it("goes back as well when the server answers with a status and no error type", async () => {
		const till = await page()
		h.server.change_user_language = () => {
			throw Object.assign(new Error("Forbidden"), { status: 403 })
		}
		await till.changeLocale("fr")
		expect(till.locale.value).toBe("en")
		expect(window.$changeLanguage).not.toHaveBeenCalled()
	})

	it("keeps the language the user picks when the server cannot be reached", async () => {
		const till = await page()
		h.server.change_user_language = () => {
			throw new TypeError("Failed to fetch")
		}
		await till.changeLocale("fr")
		expect(till.locale.value).toBe("fr")
		expect(localStorage.getItem("pos_next_language")).toBe("fr")
		expect(window.$changeLanguage).toHaveBeenCalledWith("fr")
		expect(called("get_allowed_locales")).toHaveLength(0)
	})
})
