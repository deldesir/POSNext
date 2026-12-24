// @vitest-environment jsdom
import { afterAll, describe, expect, it, vi } from "vitest"

vi.mock("@/utils/apiWrapper", () => ({ call: vi.fn() }))
vi.mock("frappe-ui", () => ({ createResource: vi.fn(), call: vi.fn() }))

import { SUPPORTED_LOCALES } from "../../composables/useLocale"
import {
	DEFAULT_LOCALE,
	formatDate,
	formatDateTime,
	formatTime,
	setLocale,
} from "../currency"

describe("French at the till", () => {
	afterAll(() => setLocale("en"))

	it("is one of the till's languages, written left to right", () => {
		expect(SUPPORTED_LOCALES.fr).toMatchObject({
			name: "French",
			nativeName: "Français",
			dir: "ltr",
		})
	})

	it("writes the date with the month's name and the time on 24 hours", () => {
		setLocale("fr")
		expect(DEFAULT_LOCALE).toBe("fr-u-nu-latn")
		expect(formatDate("2026-11-05")).toBe("5 nov. 2026")
		expect(formatTime("2026-11-05 21:15:00")).toBe("21:15")
		expect(formatTime("09:05:33.123")).toBe("09:05")
		expect(formatDateTime("2026-11-05 21:15:00")).toBe("5 nov. 2026, 21:15")
	})

	it("leaves the other languages on their 12-hour clock", () => {
		setLocale("en")
		expect(formatTime("21:15")).toBe("9:15 PM")
		setLocale("pt-br")
		expect(formatTime("21:15")).toBe("9:15 PM")
	})
})
