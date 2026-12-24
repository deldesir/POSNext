/**
 * Shift guards: pending offline expenses must not strand after close, and a
 * shift from an earlier day is not resumed without the cashier's choice.
 * @vitest-environment node
 */
import { describe, expect, it } from "vitest";
import {
	canCloseShiftWithPendingExpenses,
	shiftOpenedBeforeToday,
	shiftStartAction,
	tillReadyFor,
} from "@/utils/shiftGuards";

describe("canCloseShiftWithPendingExpenses", () => {
	it("allows close when there are no pending expenses", () => {
		expect(canCloseShiftWithPendingExpenses(0)).toBe(true);
		expect(canCloseShiftWithPendingExpenses(null)).toBe(true);
		expect(canCloseShiftWithPendingExpenses(undefined)).toBe(true);
	});

	it("refuses close when pending expenses exist", () => {
		expect(canCloseShiftWithPendingExpenses(1)).toBe(false);
		expect(canCloseShiftWithPendingExpenses(3)).toBe(false);
	});
});

describe("shiftOpenedBeforeToday", () => {
	it("is false for a shift opened earlier the same day", () => {
		expect(
			shiftOpenedBeforeToday("2026-12-11 07:27:12.123456", "2026-12-11 16:05:00.000001"),
		).toBe(false);
	});

	it("is true for a shift opened the day before", () => {
		expect(shiftOpenedBeforeToday("2026-12-10 21:00:00", "2026-12-11 07:30:00")).toBe(true);
	});

	it("is true for a shift opened three days before", () => {
		expect(
			shiftOpenedBeforeToday("2026-12-08 07:27:12.123456", "2026-12-11 07:30:41.250000"),
		).toBe(true);
	});

	it("reads ISO dates with a T as well", () => {
		expect(shiftOpenedBeforeToday("2026-12-10T21:00:00", "2026-12-11T07:30:00")).toBe(true);
		expect(shiftOpenedBeforeToday("2026-12-11T06:00:00", "2026-12-11T07:30:00")).toBe(false);
	});

	it("moves the server's clock on by the time since it answered", () => {
		// cached answer from 23:50, till started offline 20 minutes later
		const twentyMinutes = 20 * 60 * 1000;
		expect(shiftOpenedBeforeToday("2026-12-10 08:00:00", "2026-12-10 23:50:00", 0)).toBe(false);
		expect(
			shiftOpenedBeforeToday("2026-12-10 08:00:00", "2026-12-10 23:50:00", twentyMinutes),
		).toBe(true);
	});

	it("is false when a date is missing or unreadable", () => {
		expect(shiftOpenedBeforeToday(null, "2026-12-11 07:30:00")).toBe(false);
		expect(shiftOpenedBeforeToday("2026-12-08 07:27:12", undefined)).toBe(false);
		expect(shiftOpenedBeforeToday("yesterday", "2026-12-11 07:30:00")).toBe(false);
	});
});

describe("shiftStartAction", () => {
	const earlierDayShift = {
		hasShift: true,
		name: "POSA-OS-26-0000171",
		periodStartDate: "2026-12-08 07:27:12",
		serverNow: "2026-12-11 07:30:00",
		elapsedMs: 0,
	};

	it("opens a shift when there is none", () => {
		expect(shiftStartAction({ hasShift: false })).toBe("open");
		expect(shiftStartAction(null)).toBe("open");
	});

	it("does not resume a shift from an earlier day without the cashier's choice", () => {
		expect(shiftStartAction(earlierDayShift)).toBe("ask");
		expect(shiftStartAction(earlierDayShift, null)).toBe("ask");
	});

	it("resumes a shift from an earlier day once the cashier chose it", () => {
		expect(shiftStartAction(earlierDayShift, "POSA-OS-26-0000171")).toBe("resume");
	});

	it("still asks when the cashier resumed another shift", () => {
		expect(shiftStartAction(earlierDayShift, "POSA-OS-26-0000170")).toBe("ask");
	});

	it("keeps the cached shift on an offline start", () => {
		// closing or opening a shift needs the server
		expect(shiftStartAction({ ...earlierDayShift, fromCache: true })).toBe("resume");
	});

	it("resumes a shift opened today", () => {
		expect(
			shiftStartAction({ ...earlierDayShift, periodStartDate: "2026-12-11 07:10:00" }),
		).toBe("resume");
	});
});

describe("tillReadyFor", () => {
	it("is ready when the till was set up on the open shift", () => {
		expect(tillReadyFor(true, "POSA-OS-26-0000174", "POSA-OS-26-0000174")).toBe(true);
	});

	it("is not ready for a shift the till was not set up on", () => {
		// an earlier day's shift waiting for the cashier, or an older one back after a close
		expect(tillReadyFor(true, null, "POSA-OS-26-0000171")).toBe(false);
		expect(tillReadyFor(true, "POSA-OS-26-0000173", "POSA-OS-26-0000171")).toBe(false);
	});

	it("is not ready without an open shift", () => {
		expect(tillReadyFor(false, "POSA-OS-26-0000174", "POSA-OS-26-0000174")).toBe(false);
		expect(tillReadyFor(true, null, null)).toBe(false);
	});
});
