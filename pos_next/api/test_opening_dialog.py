import unittest

import frappe

from pos_next.api import shifts

PROFILE = "Opening Dialog Test Profile"


class TestOpeningDialogMethods(unittest.TestCase):
	"""The opening dialog lists a till's payment methods in the order its profile sets."""

	def setUp(self):
		self.addCleanup(frappe.db.rollback)
		frappe.get_doc(
			{"doctype": "POS Profile", "name": PROFILE, "currency": "USD", "disabled": 0}
		).db_insert()
		self._row("POS Profile User", "applicable_for_users", 1, user=frappe.session.user)

	def _row(self, doctype, field, idx, **values):
		row = frappe.get_doc(
			{
				"doctype": doctype,
				"parent": PROFILE,
				"parenttype": "POS Profile",
				"parentfield": field,
				"idx": idx,
				**values,
			}
		)
		# The name decides the order the database reads the rows in when nothing else does.
		row.name = f"opening-test-{doctype}-{9 - idx}"
		row.db_insert()

	def test_methods_follow_the_profile(self):
		for idx, mode in enumerate(("Test Till Cash", "Test Till Mobile", "Test Till Card"), start=1):
			self._row("POS Payment Method", "payments", idx, mode_of_payment=mode)

		methods = [
			m.mode_of_payment
			for m in shifts.get_opening_dialog_data()["payments_method"]
			if m.parent == PROFILE
		]

		self.assertEqual(methods, ["Test Till Cash", "Test Till Mobile", "Test Till Card"])
