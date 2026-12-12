/**
 * Shift close guards for POS Sale.
 * Pure predicates so they can be unit-tested without mounting Vue.
 */

/**
 * Refuse shift close while unsynced offline expenses remain.
 * @param {number} pendingExpensesCount
 * @returns {boolean}
 */
export function canCloseShiftWithPendingExpenses(pendingExpensesCount) {
	return !(Number(pendingExpensesCount) > 0)
}

const SERVER_DATETIME =
	/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/

/**
 * Read a datetime as the server wrote it ("2026-12-08 07:27:12.123456").
 * The fields are kept as they are (read as UTC), so the browser's own time
 * zone plays no part in the calendar day.
 * @param {string} value
 * @returns {number|null} milliseconds, or null when the value is not a date
 */
function serverFieldsAsUtc(value) {
	const match = SERVER_DATETIME.exec(String(value ?? "").trim())
	if (!match) return null
	const [, y, mo, d, h = "0", mi = "0", s = "0"] = match
	return Date.UTC(
		Number(y),
		Number(mo) - 1,
		Number(d),
		Number(h),
		Number(mi),
		Number(s),
	)
}

/**
 * True when a shift began on a calendar day before the server's today.
 *
 * Both dates are read in the server's time zone: the opening time and the
 * server's clock at the moment it answered, moved on by the time since then
 * (`elapsedMs`), so a till started offline from its cached answer counts the
 * days too. When either date is missing or unreadable the answer is false.
 * @param {string} periodStartDate - the shift's period_start_date
 * @param {string} serverNow - the server's clock when it answered
 * @param {number} [elapsedMs] - time since the server answered
 * @returns {boolean}
 */
export function shiftOpenedBeforeToday(
	periodStartDate,
	serverNow,
	elapsedMs = 0,
) {
	const opened = serverFieldsAsUtc(periodStartDate)
	const now = serverFieldsAsUtc(serverNow)
	if (opened === null || now === null) return false
	const day = (ms) => new Date(ms).toISOString().slice(0, 10)
	return day(opened) < day(now + Math.max(0, Number(elapsedMs) || 0))
}

/**
 * What the till does with the open shift it finds when it starts.
 *
 * - "open": no open shift, the cashier opens one;
 * - "ask": the shift began on an earlier day, the cashier chooses between
 *   closing it and resuming it before any sale;
 * - "resume": the shift began today, or the cashier just chose to resume it.
 * @param {object} shift
 * @param {boolean} shift.hasShift
 * @param {string} [shift.name] - the open shift's name
 * @param {string} [shift.periodStartDate]
 * @param {string} [shift.serverNow]
 * @param {number} [shift.elapsedMs]
 * @param {string|null} [resumedShift] - the shift the cashier chose to resume
 * @returns {"open"|"ask"|"resume"}
 */
export function shiftStartAction(shift, resumedShift = null) {
	if (!shift?.hasShift) return "open"
	if (resumedShift && resumedShift === shift.name) return "resume"
	return shiftOpenedBeforeToday(
		shift.periodStartDate,
		shift.serverNow,
		shift.elapsedMs,
	)
		? "ask"
		: "resume"
}
