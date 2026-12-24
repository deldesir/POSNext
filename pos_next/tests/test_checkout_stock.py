# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

"""Stock at checkout, sold through the real endpoints and read back from the ledgers.

POS Next refuses a sale past the available stock when the till saves it, so nothing is posted
and no draft is left (``invoices._should_block``). With Stock Settings allowing negative stock,
a till sells past zero when its own POS Settings opted in, and an Item that allows negative
stock is sold past zero on every till.
"""

import json

import frappe
from erpnext.stock.stock_ledger import NegativeStockError
from frappe.utils import flt

from pos_next.api import invoices
from pos_next.tests.invoice_fixtures import build_invoice, fingerprint
from pos_next.tests.test_invoice_submit_performance import _SubmitPathBase


class TestCheckoutStock(_SubmitPathBase):
	def setUp(self):
		super().setUp()
		frappe.db.savepoint("checkout_stock_test")
		# the site's own setting must not decide the result
		frappe.db.set_single_value("Stock Settings", "allow_negative_stock", 0)

	def tearDown(self):
		frappe.db.rollback(save_point="checkout_stock_test")
		# ERPNext reads both through the document cache, which a rollback does not undo
		frappe.clear_document_cache("Stock Settings", "Stock Settings")
		frappe.clear_document_cache("Item", self.items[0].name)
		super().tearDown()

	def _stock(self, item_code):
		return flt(
			frappe.db.get_value(
				"Bin", {"item_code": item_code, "warehouse": self.profile.warehouse}, "actual_qty"
			)
		)

	def _cart(self, qty):
		cart = build_invoice(self.profile, self.items, 1)
		cart["items"][0]["qty"] = qty
		cart["payments"][0]["amount"] = qty * cart["items"][0]["rate"]
		return cart

	def _sell(self, qty):
		draft = invoices.update_invoice(json.dumps(self._cart(qty)))
		return invoices.submit_invoice(invoice=json.dumps(draft), data="{}")

	def _refused(self, qty):
		"""Try to sell ``qty``: refused before anything is saved."""
		drafts = frappe.db.count("Sales Invoice")
		with self.assertRaises(NegativeStockError):
			invoices.update_invoice(json.dumps(self._cart(qty)))
		self.assertEqual(frappe.db.count("Sales Invoice"), drafts)

	def test_a_sale_within_stock_posts_stock_and_balanced_accounts(self):
		item_code = self.items[0].name
		before = self._stock(item_code)

		result = self._sell(3)

		fp = fingerprint(result["name"])
		self.assertEqual(fp["docstatus"], 1)
		self.assertEqual(self._stock(item_code), before - 3)
		self.assertEqual([(row[0], row[2]) for row in fp["sle"]], [(item_code, -3)])
		self.assertAlmostEqual(sum(row[1] for row in fp["gl"]), sum(row[2] for row in fp["gl"]), places=2)

	def test_selling_more_than_the_stock_is_refused_and_saves_nothing(self):
		item_code = self.items[0].name
		before = self._stock(item_code)

		self._refused(before + 1)

		self.assertEqual(self._stock(item_code), before)

	def test_stock_sold_since_the_draft_was_saved_refuses_the_submit(self):
		item_code = self.items[0].name
		before = self._stock(item_code)
		draft = invoices.update_invoice(json.dumps(self._cart(before)))
		self._sell(1)

		frappe.db.savepoint("stock_test")
		with self.assertRaises(NegativeStockError):
			invoices.submit_invoice(invoice=json.dumps(draft, default=str), data="{}")
		frappe.db.rollback(save_point="stock_test")

		self.assertEqual(frappe.db.get_value("Sales Invoice", draft["name"], "docstatus"), 0)
		self.assertEqual(self._stock(item_code), before - 1)
		for ledger in ("Stock Ledger Entry", "GL Entry"):
			self.assertFalse(frappe.db.exists(ledger, {"voucher_no": draft["name"]}), ledger)

	def test_two_lines_of_one_item_are_refused_when_together_they_exceed_the_stock(self):
		item_code = self.items[0].name
		before = self._stock(item_code)
		cart = self._cart(before)
		cart["items"].append({**cart["items"][0], "qty": 1})
		cart["payments"][0]["amount"] = (before + 1) * cart["items"][0]["rate"]

		with self.assertRaises(NegativeStockError):
			invoices.update_invoice(json.dumps(cart))

		self.assertEqual(self._stock(item_code), before)

	def test_an_offline_sale_beyond_the_stock_is_refused_too(self):
		item_code = self.items[0].name
		before = self._stock(item_code)
		cart = {**self._cart(before + 1), "offline_id": "pos_offline_test-stock-1"}

		frappe.db.savepoint("stock_test")
		with self.assertRaises(NegativeStockError):
			invoices.submit_invoice(invoice=json.dumps(cart), data="{}")
		frappe.db.rollback(save_point="stock_test")

		self.assertEqual(self._stock(item_code), before)

	def test_the_profile_switch_alone_never_allowed_negative_stock(self):
		# posa_block_sale_beyond_available_qty = 0 counts only while the company allows
		# negative stock in Stock Settings.
		frappe.db.set_value("POS Profile", self.profile.name, "posa_block_sale_beyond_available_qty", 0)

		self._refused(self._stock(self.items[0].name) + 1)

	def test_stock_settings_allowing_negative_stock_lets_the_sale_through(self):
		item_code = self.items[0].name
		before = self._stock(item_code)
		frappe.db.set_single_value("Stock Settings", "allow_negative_stock", 1)
		# the company's permission reaches a till only when its POS Settings opted in;
		# TestTillOptIn covers the till that did not
		_opt_the_till_in(self.profile.name, 1)

		result = self._sell(before + 1)

		self.assertEqual(fingerprint(result["name"])["docstatus"], 1)
		self.assertEqual(self._stock(item_code), -1)

	def test_an_item_that_allows_negative_stock_lets_the_sale_through(self):
		item_code = self.items[0].name
		before = self._stock(item_code)
		frappe.db.set_value("Item", item_code, "allow_negative_stock", 1)
		frappe.clear_document_cache("Item", item_code)

		result = self._sell(before + 1)

		self.assertEqual(fingerprint(result["name"])["docstatus"], 1)
		self.assertEqual(self._stock(item_code), -1)


def _opt_the_till_in(profile, value):
	"""The till's opt-in on its POS Settings row (created when the profile has none)."""
	name = frappe.db.get_value("POS Settings", {"pos_profile": profile})
	if not name:
		name = (
			frappe.get_doc({"doctype": "POS Settings", "pos_profile": profile, "enabled": 1})
			.insert(ignore_permissions=True)
			.name
		)
	frappe.db.set_value("POS Settings", name, {"enabled": 1, "allow_negative_stock": value})


class TestTillOptIn(_SubmitPathBase):
	"""When the company allows negative stock, only a till whose POS Settings opted in sells past zero;
	the others are refused before anything is saved."""

	def setUp(self):
		super().setUp()
		frappe.db.savepoint("till_opt_in_test")
		frappe.db.set_single_value("Stock Settings", "allow_negative_stock", 1)
		frappe.clear_document_cache("Stock Settings", "Stock Settings")
		frappe.db.set_value("POS Profile", self.profile.name, "posa_block_sale_beyond_available_qty", 1)

	def tearDown(self):
		frappe.db.rollback(save_point="till_opt_in_test")
		frappe.clear_document_cache("Stock Settings", "Stock Settings")
		super().tearDown()

	def _stock(self, item_code):
		return flt(
			frappe.db.get_value(
				"Bin", {"item_code": item_code, "warehouse": self.profile.warehouse}, "actual_qty"
			)
		)

	def _cart(self, qty):
		cart = build_invoice(self.profile, self.items, 1)
		cart["items"][0]["qty"] = qty
		cart["payments"][0]["amount"] = qty * cart["items"][0]["rate"]
		return cart

	def _sell(self, qty):
		draft = invoices.update_invoice(json.dumps(self._cart(qty)))
		return invoices.submit_invoice(invoice=json.dumps(draft), data="{}")

	def test_a_till_that_did_not_opt_in_is_refused_although_the_company_allows(self):
		item_code = self.items[0].name
		before = self._stock(item_code)
		_opt_the_till_in(self.profile.name, 0)

		frappe.db.savepoint("till_test")
		with self.assertRaises(NegativeStockError):
			self._sell(before + 1)
		frappe.db.rollback(save_point="till_test")

		self.assertEqual(self._stock(item_code), before)

	def test_a_till_that_opted_in_sells_past_zero(self):
		item_code = self.items[0].name
		before = self._stock(item_code)
		_opt_the_till_in(self.profile.name, 1)

		result = self._sell(before + 1)

		self.assertEqual(fingerprint(result["name"])["docstatus"], 1)
		self.assertEqual(self._stock(item_code), -1)

	def test_a_till_still_sells_within_its_stock_without_opting_in(self):
		item_code = self.items[0].name
		before = self._stock(item_code)
		_opt_the_till_in(self.profile.name, 0)

		result = self._sell(1)

		self.assertEqual(fingerprint(result["name"])["docstatus"], 1)
		self.assertEqual(self._stock(item_code), before - 1)
