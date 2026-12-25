// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => ({ call: null, cache: null }))

vi.mock("frappe-ui", () => ({ createResource: vi.fn() }))
vi.mock("../apiWrapper", () => ({ call: (...args) => h.call(...args) }))
vi.mock("../offline/translationCache", () => ({
	translationCache: {
		get: (...args) => h.cache.get(...args),
		getFresh: (...args) => h.cache.getFresh(...args),
		isStale: (timestamp) => !timestamp,
	},
}))

const API = "pos_next.api.localization.get_app_translations"

/** The page as it loads, in a browser set to the given language */
async function page(language) {
	vi.resetModules()
	vi.spyOn(window.navigator, "language", "get").mockReturnValue(language)
	const { default: plugin, translate } = await import("../translation")
	plugin({ config: { globalProperties: {} } })
	await vi.waitFor(() => expect(h.cache.get).toHaveBeenCalled())
	await new Promise((resolve) => setTimeout(resolve))
	return translate
}

describe("the words of the sign-in page", () => {
	beforeEach(() => {
		localStorage.clear()
		window.translatedMessages = undefined
		document.cookie = "user_id=Guest"
		h.call = vi.fn(async () => ({ "Sign in": "Se connecter" }))
		h.cache = {
			get: vi.fn(async () => null),
			getFresh: vi.fn(async (_locale, fetcher) => ({ messages: await fetcher() })),
		}
	})

	it("asks for the browser's language and keeps the answer out of the cache", async () => {
		const __ = await page("fr-FR")
		expect(h.call).toHaveBeenCalledWith(API, { lang: "fr" })
		expect(__("Sign in")).toBe("Se connecter")
		expect(h.cache.getFresh).not.toHaveBeenCalled()
	})

	it("follows the language last used on the device before the browser's", async () => {
		localStorage.setItem("pos_next_language", "pt-br")
		await page("en-US")
		expect(h.call).toHaveBeenCalledWith(API, { lang: "pt-br" })
	})

	it("shows a cached bundle, however old, and asks for nothing", async () => {
		h.cache.get = vi.fn(async () => ({ messages: { "Sign in": "Connexion" }, timestamp: 0 }))
		const __ = await page("fr-FR")
		expect(__("Sign in")).toBe("Connexion")
		expect(h.call).not.toHaveBeenCalled()
	})

	it("refreshes the cache once someone is signed in", async () => {
		document.cookie = "user_id=cashier%40example.com"
		await page("fr-FR")
		expect(h.cache.getFresh).toHaveBeenCalledWith("fr", expect.any(Function), { force: false })
	})
})
