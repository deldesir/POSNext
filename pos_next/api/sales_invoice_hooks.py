# Copyright (c) 2025, BrainWise and contributors
# For license information, please see license.txt

"""
Sales Invoice Hooks
Event handlers for Sales Invoice document events
"""

import frappe
from frappe import _
from frappe.utils import cint

from pos_next.utils import log_error_without_telemetry


def validate(doc, method=None):
	"""
	Validate hook for Sales Invoice.
	Apply tax inclusive settings based on POS Profile configuration.
	Auto-assign loyalty program to customer if enabled.
	Keep return invoices aligned with the original invoice's loyalty program.
	A linked POS return carries no due of its own: its credit sits on the original.

	Args:
		doc: Sales Invoice document
		method: Hook method name (unused)
	"""
	apply_tax_inclusive(doc)
	auto_assign_loyalty_program_on_invoice(doc)
	sync_return_loyalty_program(doc)
	allow_zero_valuation_for_pos(doc)
	stamp_pos_opening_shift(doc)
	zero_linked_return_outstanding(doc)
	blank_rule_tags_of_desk_copy(doc)


def stamp_pos_opening_shift(doc):
	"""Give a POS invoice submitted outside the POS app the submitter's open shift.

	The POS app writes ``posa_pos_opening_shift`` itself.  An invoice typed in
	the desk with "Include Payment (POS)" ticked carries the profile but no
	shift, so the closing shift never lists the sale and only meets its cash
	later, as an on-account receipt.  When the user submitting it is running
	a shift on that same profile, the sale belongs to that shift.

	An invoice that arrives carrying a shift which has since been closed (an
	offline queue synced after the cash-up) is moved to the submitter's open
	shift on that profile as well; left where it is, it would be counted in
	no closing at all.

	Only at submit: the closing's draft cleanup deletes unprinted drafts of a
	shift, so a half-typed desk invoice must not be claimed early.
	"""
	if doc.docstatus != 1 or not doc.get("is_pos") or doc.get("is_consolidated"):
		return
	if not doc.get("pos_profile"):
		return
	current = doc.get("posa_pos_opening_shift")
	if current and frappe.db.get_value("POS Opening Shift", current, "status") == "Open":
		return

	shift = frappe.db.get_value(
		"POS Opening Shift",
		{
			"user": frappe.session.user,
			"pos_profile": doc.pos_profile,
			"docstatus": 1,
			"status": "Open",
			"pos_closing_shift": ["is", "not set"],
		},
		"name",
		order_by="period_start_date desc",
	)
	if shift:
		doc.posa_pos_opening_shift = shift
	elif current:
		# A till whose shift was closed under it (the answer to the close never
		# arrived) must not keep selling into that shift: the sale would be
		# counted in no closing.  Opening a new shift re-homes the sale.
		frappe.throw(
			_("POS Opening Shift {0} is closed. Open a new shift before submitting this invoice.").format(
				current
			)
		)


def allow_zero_valuation_for_pos(doc):
	"""Let POS lines post without a valuation rate instead of blocking the sale.

	Retail catalogue items are often sold before any cost basis exists (never
	received / no valuation rate), which otherwise fails with "Valuation Rate
	Missing" at the till. Scoped to POS invoices so regular sales still enforce
	valuation.
	"""
	if not doc.get("pos_profile"):
		return
	for item in doc.get("items", []):
		item.allow_zero_valuation_rate = 1


def blank_rule_tags_of_desk_copy(doc):
	"""A Desk copy (Amend, Duplicate) of a POS sale keeps its prices, not its rule tags.

	A submitted POS sale's paid rows carry the rules the server confirmed (Ruling 137)
	next to ``ignore_pricing_rule=1``. ``frappe.copy_doc`` copies both, and on the
	copy's next save ERPNext's ``get_pricing_rule_for_item`` takes its
	ignore-pricing-rule branch for a stored row that lists rules and removes the
	discount (N-1). So on the copy's first save (insert: that branch needs a stored
	doc) the paid rows' tags are blanked, as pos_next saves its own drafts.

	Only for a POS invoice inserted outside the pos_next API (Ruling 140): pos_next's
	own saves (``flags.pos_next_api``) keep their tags, which its checks read. Free
	rows keep their gift rule. A return is ERPNext's (its mapping clears the tags).
	"""
	if doc.doctype != "Sales Invoice" or not (doc.flags.in_insert or doc.is_new()):
		return
	if doc.flags.pos_next_api or not cint(doc.get("is_pos")) or not cint(doc.get("ignore_pricing_rule")):
		return
	if cint(doc.get("is_return")):
		return
	for row in doc.get("items") or []:
		if row.get("pricing_rules") and not cint(row.get("is_free_item")):
			row.pricing_rules = ""


def apply_tax_inclusive(doc):
	"""
	Mark taxes as inclusive based on POS Profile setting.

	This function reads the tax_inclusive setting from POS Settings
	and applies it to all taxes in the invoice (except Actual charge type).

	Args:
		doc: Sales Invoice document
	"""
	if not doc.pos_profile:
		return
	# A return keeps its original's taxes as they were (Ruling 147)
	if doc.get("is_return") and doc.get("return_against"):
		return

	try:
		# Get POS Settings for this profile
		pos_settings = frappe.db.get_value(
			"POS Settings", {"pos_profile": doc.pos_profile}, ["tax_inclusive"], as_dict=True
		)
		tax_inclusive = pos_settings.get("tax_inclusive", 0) if pos_settings else 0
	except Exception:
		tax_inclusive = 0

	has_changes = False
	for tax in doc.get("taxes", []):
		# Skip Actual charge type - these can't be inclusive
		if tax.charge_type == "Actual":
			if tax.included_in_print_rate:
				tax.included_in_print_rate = 0
				has_changes = True
			continue

		# Apply tax inclusive setting
		if tax_inclusive and not tax.included_in_print_rate:
			tax.included_in_print_rate = 1
			has_changes = True
		elif not tax_inclusive and tax.included_in_print_rate:
			tax.included_in_print_rate = 0
			has_changes = True

	# Recalculate if we made changes
	if has_changes:
		doc.calculate_taxes_and_totals()


def auto_assign_loyalty_program_on_invoice(doc):
	"""
	Auto-assign loyalty program to customer if loyalty is enabled in POS Settings
	but customer doesn't have a loyalty program yet.

	This ensures customers created before loyalty was enabled can still earn points.
	The invoice itself must also carry loyalty_program — ERPNext's on_submit
	checks the invoice field, not the customer.

	Args:
		doc: Sales Invoice document
	"""
	if doc.get("is_return"):
		return

	if not doc.is_pos or not doc.pos_profile or not doc.customer:
		return

	from pos_next.integrations.registry import is_external_loyalty_mode

	if is_external_loyalty_mode(doc.pos_profile):
		return

	# Check if customer already has a loyalty program
	customer_loyalty = frappe.db.get_value("Customer", doc.customer, "loyalty_program")
	if customer_loyalty:
		if not doc.loyalty_program:
			doc.loyalty_program = customer_loyalty
		return

	# Get POS Settings
	pos_settings = frappe.db.get_value(
		"POS Settings",
		{"pos_profile": doc.pos_profile},
		["enable_loyalty_program", "default_loyalty_program"],
		as_dict=True,
	)

	if not pos_settings:
		return

	if not cint(pos_settings.get("enable_loyalty_program")):
		return

	loyalty_program = pos_settings.get("default_loyalty_program")
	if not loyalty_program:
		return

	# Assign loyalty program to customer and this invoice
	frappe.db.set_value("Customer", doc.customer, "loyalty_program", loyalty_program, update_modified=False)
	if not doc.loyalty_program:
		doc.loyalty_program = loyalty_program


def sync_return_loyalty_program(doc):
	"""Keep credit notes on the original invoice's loyalty program.

	Sales Invoice.loyalty_program is no_copy and fetch_from customer.loyalty_program.
	If the customer was enrolled after the original invoice was submitted, the
	credit note would pick up that program and ERPNext would recalculate loyalty
	on an original invoice whose loyalty_program is empty — raising
	DoesNotExistError: Loyalty Program None not found.
	"""
	if not doc.get("is_return") or not doc.get("return_against"):
		return

	original_program = frappe.db.get_value("Sales Invoice", doc.return_against, "loyalty_program")
	doc.loyalty_program = original_program or None


USAGE_LOG_TITLE = "One-time offer usage"


def check_one_time_offers(doc, method=None):
	"""before_submit: a one-time offer this customer already used is refused on every
	origin, Desk included (``invoices.check_one_time_offers_on_submit``)."""
	from pos_next.api.invoices import check_one_time_offers_on_submit

	check_one_time_offers_on_submit(doc)


def record_one_time_offer_usage(doc, method=None):
	"""Record redemption of one-time-per-customer Pricing Rules on submit.

	The applied one-time rules are read from ``pos_applied_one_time_rules`` (a
	JSON list stamped by update_invoice before item.pricing_rules is cleared —
	the cleared field can't be read back here). Inserts a
	``One Time Customer Offer Usage`` row per (customer, rule); the doctype's
	composite name ({customer}:{pricing_rule}) makes a duplicate insert raise
	DuplicateEntryError, so it stays idempotent and race-safe.
	"""
	from pos_next.optional_apps import promotions_installed

	if promotions_installed():
		return

	import json

	if doc.get("is_return") or not doc.get("customer"):
		return

	raw = doc.get("pos_applied_one_time_rules")
	if not raw:
		return
	try:
		rule_names = json.loads(raw)
	except (ValueError, TypeError):
		return
	if not rule_names:
		return

	from frappe.utils import now

	for rule in rule_names:
		try:
			frappe.get_doc(
				{
					"doctype": "One Time Customer Offer Usage",
					"customer": doc.customer,
					"pricing_rule": rule,
					"sales_invoice": doc.name,
					"redemption_date": now(),
				}
			).insert(ignore_permissions=True, ignore_if_duplicate=True)
		except frappe.DuplicateEntryError:
			# Customer already recorded for this rule — one-time guard intact.
			pass
		except frappe.QueryTimeoutError:
			# Another sale holds the key: never fail this submit over the record (Ruling 113).
			log_error_without_telemetry(
				USAGE_LOG_TITLE,
				f"Invoice {doc.name}: usage of {rule} by {doc.customer} not recorded (lock wait timeout)",
			)


def release_one_time_offer_usage(doc, method=None):
	"""Release one-time redemptions on cancel so the customer can redeem again."""
	from pos_next.optional_apps import promotions_installed

	if promotions_installed():
		return

	frappe.db.delete("One Time Customer Offer Usage", {"sales_invoice": doc.name})


def before_cancel(doc, method=None):
	"""
	Before Cancel hook for Sales Invoice.
	Cancel any credit redemption journal entries.

	Args:
		doc: Sales Invoice document
		method: Hook method name (unused)
	"""
	try:
		from pos_next.api.credit_sales import cancel_credit_journal_entries

		cancel_credit_journal_entries(doc.name)
	except Exception as e:
		frappe.log_error(
			title="Credit Sale JE Cancellation Error",
			message=f"Invoice: {doc.name}, Error: {e!s}\n{frappe.get_traceback()}",
		)
		# Don't block invoice cancellation if JE cancellation fails
		frappe.msgprint(
			_("Warning: Some credit journal entries may not have been cancelled. Please check manually."),
			alert=True,
			indicator="orange",
		)


def zero_linked_return_outstanding(doc):
	"""A POS return posted against its original (update_outstanding_for_self = 0) holds no due.

	Its receivable entries carry the original as against-voucher, so the ledger reduces the
	original's outstanding and never posts anything against the return. ERPNext only skips
	the return's own outstanding for non-POS returns; a POS credit return (no refund rows)
	would otherwise store -grand_total as well, and every sum of invoice dues - Sales
	Register, list totals - would count the credit twice.
	"""
	if not (cint(doc.get("is_pos")) and cint(doc.get("is_return")) and doc.get("return_against")):
		return
	if cint(doc.get("update_outstanding_for_self")):
		return
	doc.outstanding_amount = 0
