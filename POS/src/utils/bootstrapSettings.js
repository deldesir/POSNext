/**
 * The settings the till takes from the server in its bootstrap call: precision
 * and number format, receipt options and the profile's print format.
 *
 * Applied at page load for a signed-in user and after a sign-in on the till's
 * own page, so both starts print amounts the same way.
 */
import { useBootstrapStore } from "@/stores/bootstrap"
import { initPrecision } from "./currency"
import { configureReceipt, rememberProfilePrintSettings } from "./printInvoice"

/**
 * Load the bootstrap data if it is not loaded yet and apply its settings.
 * @param {{reload?: boolean}} [options] reload: ask the server again, for a
 *   sign-in that follows another user's session in the same page
 * @returns {Promise<ReturnType<typeof useBootstrapStore>>} the bootstrap store
 */
export async function applyBootstrapSettings({ reload = false } = {}) {
	const bootstrapStore = useBootstrapStore()
	if (reload) bootstrapStore.reset()
	await bootstrapStore.loadInitialData()

	// A call that failed (offline start) keeps the settings of the last online one
	if (bootstrapStore.hasBootstrapData()) {
		initPrecision(bootstrapStore.getPreloadedPrecision())
	}

	// Receipt options (UOM after quantity) and the profile's print format
	configureReceipt(bootstrapStore.getPreloadedPrintSettings())
	rememberProfilePrintSettings(bootstrapStore.getPreloadedPOSProfile())

	return bootstrapStore
}
