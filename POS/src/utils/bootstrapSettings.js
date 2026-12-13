/**
 * The settings the till takes from the server in its bootstrap call: precision
 * and number format, receipt options and the profile's print format.
 *
 * Applied at page load for a signed-in user and after a sign-in on the till's
 * own page, so both starts print amounts the same way.
 */
import { useBootstrapStore } from "@/stores/bootstrap"
import { logger } from "@/utils/logger"
import { initPrecision } from "./currency"
import { configureReceipt, rememberProfilePrintSettings } from "./printInvoice"

const log = logger.create("BootstrapSettings")

/**
 * Load the bootstrap data if it is not loaded yet and apply its settings.
 * Never rejects: a start without the server keeps the settings of the last one.
 * @returns {Promise<ReturnType<typeof useBootstrapStore>>} the bootstrap store
 */
export async function applyBootstrapSettings() {
	const bootstrapStore = useBootstrapStore()
	try {
		await bootstrapStore.loadInitialData()

		// A call that failed keeps the settings of the last online start
		if (bootstrapStore.hasBootstrapData()) {
			initPrecision(bootstrapStore.getPreloadedPrecision())
		}

		// Receipt options (UOM after quantity) and the profile's print format
		configureReceipt(bootstrapStore.getPreloadedPrintSettings())
		rememberProfilePrintSettings(bootstrapStore.getPreloadedPOSProfile())
	} catch (error) {
		log.debug("Bootstrap settings not applied", error)
	}
	return bootstrapStore
}
