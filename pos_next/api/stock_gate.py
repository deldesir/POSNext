# Copyright (c) 2026, the fork's maintainer. Licensed as the application (see license.txt).

"""The till's stock rule at checkout.

Whether the company may hold negative stock is decided in Stock Settings, a Stock Manager's setting.
A POS profile's own "Allow Negative Stock" (on its POS Settings) is only the till's opt-in to that
permission: it never grants it. So with Stock Settings off every till refuses a sale past the stock
(ERPNext itself refuses it when the stock ledger is posted); with it on, only the tills that opted in
sell past zero, and the others keep the POS Profile's older "block sale beyond available quantity"
flag, which blocks unless it was cleared on purpose.

This module is that second half. It runs on the Sales Invoice ``validate`` event, for POS sales that
update stock, and refuses the lines whose quantity exceeds what the warehouse (or the batch) holds,
unless the till opted in or the item itself allows negative stock. Returns are never refused.
"""

from functools import lru_cache

import frappe
from erpnext.stock.doctype.batch.batch import get_batch_qty
from frappe import _
from frappe.utils import cint, flt

FIELD_ALLOW_NEGATIVE_STOCK = "allow_negative_stock"


class TillStockError(frappe.ValidationError):
	"""A POS sale past the available stock on a till that did not opt in to negative stock."""


def validate(doc, method=None):
	"""Sales Invoice validate hook: the till's rule, before ERPNext posts the stock ledger."""
	if doc.doctype != "Sales Invoice" or not doc.get("pos_profile") or not cint(doc.get("update_stock")):
		return
	if doc.get("is_return"):
		return
	# with the company not allowing negative stock, ERPNext itself refuses the sale when it posts the
	# stock ledger (NegativeStockError): this gate is the second half of the rule only
	if not company_allows_negative_stock():
		return
	if not should_block(doc.pos_profile):
		return
	errors = collect_stock_errors(stock_rows(doc))
	if errors:
		lines = [
			_("{0}: {1} asked, {2} available in {3}{4}").format(
				e["item_code"],
				flt(e["requested_qty"]),
				flt(e["available_qty"]),
				e["warehouse"],
				_(" (batch {0})").format(e["batch_no"]) if e.get("batch_no") else "",
			)
			for e in errors
		]
		frappe.throw(
			_("Not enough stock for this sale on this till:") + "<br>" + "<br>".join(lines),
			TillStockError,
			title=_("Not enough stock"),
		)


def stock_rows(doc) -> list[dict]:
	"""The rows of the invoice that move stock, with packed items; is_stock_item read from the Item
	master, since an unsaved row may not carry it."""
	rows = [d.as_dict() for d in doc.get("items") or []]
	codes = list({r.get("item_code") for r in rows if r.get("item_code")})
	stock_items = set(
		frappe.get_all("Item", filters={"name": ["in", codes], "is_stock_item": 1}, pluck="name")
	) if codes else set()
	out = [r for r in rows if r.get("item_code") in stock_items]
	out.extend(d.as_dict() for d in doc.get("packed_items") or [])
	return out


def company_allows_negative_stock() -> bool:
	"""Stock Settings' permission, a Stock Manager's decision."""
	return bool(cint(frappe.db.get_single_value("Stock Settings", FIELD_ALLOW_NEGATIVE_STOCK) or 0))


def should_block(pos_profile) -> bool:
	"""Decide whether a sale past available stock is refused on this till."""
	if not company_allows_negative_stock():
		return True

	if not pos_profile:
		return True

	till_opted_in = frappe.db.get_value(
		"POS Settings", {"pos_profile": pos_profile, "enabled": 1}, FIELD_ALLOW_NEGATIVE_STOCK
	)
	if cint(till_opted_in or 0):
		return False

	block_sale = frappe.db.get_value("POS Profile", pos_profile, "posa_block_sale_beyond_available_qty")
	return block_sale is None or bool(cint(block_sale))


def get_available_stock(item) -> float:
	"""Available quantity for an item row: the batch's when the row names one, else the bin's."""
	warehouse = item.get("warehouse")
	batch_no = item.get("batch_no")
	item_code = item.get("item_code")

	if not item_code or not warehouse:
		return 0

	if batch_no:
		return flt(get_batch_qty(batch_no, warehouse) or 0)

	bin_qty = frappe.db.get_value("Bin", {"item_code": item_code, "warehouse": warehouse}, "actual_qty")
	return flt(bin_qty) or 0


def collect_stock_errors(items) -> list[dict]:
	"""The rows whose quantity exceeds the available stock.

	Sums the quantity per (item_code, warehouse, batch_no), so that paid and free rows of one item
	(and one batch) are checked together, different items are never combined, and different batches
	of one item are each checked against their own quantity. Items that allow negative stock
	themselves are never refused.
	"""
	allowed_items = get_item_negative_stock_allow_set(items)
	requested_by_key = {}
	sample_by_key = {}
	for d in items:
		if flt(d.get("qty")) < 0:
			continue
		item_code = d.get("item_code")
		warehouse = d.get("warehouse")
		if not item_code or not warehouse:
			continue
		requested = flt(d.get("stock_qty") or (flt(d.get("qty")) * flt(d.get("conversion_factor") or 1)))
		batch_no = d.get("batch_no") or ""
		key = (item_code, warehouse, batch_no)
		requested_by_key[key] = requested_by_key.get(key, 0) + requested
		sample_by_key[key] = d

	errors = []
	for key, requested in requested_by_key.items():
		item_code, warehouse, batch_no = key
		if item_code in allowed_items:
			continue
		available = get_available_stock(sample_by_key[key])
		if requested > available:
			error = {
				"item_code": item_code,
				"warehouse": warehouse,
				"requested_qty": requested,
				"available_qty": available,
			}
			if batch_no:
				error["batch_no"] = batch_no
			errors.append(error)

	return errors


@lru_cache(maxsize=1)
def item_has_allow_negative_stock_field() -> bool:
	"""Whether the Item doctype carries an allow_negative_stock field."""
	try:
		return frappe.get_meta("Item").has_field(FIELD_ALLOW_NEGATIVE_STOCK)
	except Exception:
		return False


def get_item_negative_stock_allow_set(items) -> set:
	"""The item codes among these rows that allow negative stock at the Item level."""
	if not items or not item_has_allow_negative_stock_field():
		return set()

	item_codes = list({d.get("item_code") for d in items if d.get("item_code")})
	if not item_codes:
		return set()

	return set(
		frappe.get_all(
			"Item",
			filters={"name": ["in", item_codes], FIELD_ALLOW_NEGATIVE_STOCK: 1},
			pluck="name",
		)
	)
