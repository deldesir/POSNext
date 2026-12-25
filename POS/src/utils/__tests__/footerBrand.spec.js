// @vitest-environment jsdom
import { decodeBase64Text } from "@/utils/footerBrand";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick } from "vue";

const h = vi.hoisted(() => ({ call: null }));

vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => h.call(...args) }));

const encode = (text) => Buffer.from(text, "utf-8").toString("base64");
const SHOP = { _t: encode("Épicerie Chez Zoé"), _l: encode("POS"), _u: encode("https://shop.test"), _i: 1000 };

let app;

/** The strip as a cashier sees it, once the site's record has been asked for and `wait` ms have passed */
async function strip(answer, wait = 0) {
	vi.useFakeTimers();
	h.call = vi.fn(answer);
	const { default: POSFooter } = await import("@/components/common/POSFooter.vue");
	const root = document.body.appendChild(document.createElement("div"));
	app = createApp(POSFooter);
	app.mount(root);
	await vi.advanceTimersByTimeAsync(wait);
	await nextTick();
	const link = root.querySelector(".footer-link");
	return { text: root.querySelector(".footer-text").textContent, name: link.textContent.trim(), url: link.getAttribute("href") };
}

describe("the line at the bottom of the till", () => {
	afterEach(() => {
		app.unmount();
		document.body.innerHTML = "";
		vi.useRealTimers();
	});

	it("shows the shop's name with its accents, and keeps it", async () => {
		const shop = { text: "Épicerie Chez Zoé", name: "POS", url: "https://shop.test" };
		expect(await strip(async () => SHOP, 5000)).toEqual(shop);
	});

	it("shows a neutral name when the site's record cannot be read", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const offline = async () => {
			throw new Error("offline");
		};
		expect(await strip(offline, 30000)).toEqual({ text: "", name: "POS", url: window.location.origin });
	});

	it("reads an empty value as empty text", async () => {
		await strip(async () => SHOP);
		expect(decodeBase64Text("")).toBe("");
		expect(decodeBase64Text(undefined)).toBe("");
	});
});
