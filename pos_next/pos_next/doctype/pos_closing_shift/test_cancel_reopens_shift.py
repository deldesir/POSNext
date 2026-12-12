"""Cancelling a closing opens its shift again: never beside another open shift.

Runs without a site: the database calls are mocked.
"""

import datetime
import unittest
from unittest.mock import MagicMock, patch

import frappe

from pos_next.pos_next.doctype.pos_closing_shift import pos_closing_shift as pcs

CLOSING = "POSA-CS-26-0000170"
OLD_SHIFT = "POSA-OS-26-0000171"
NEW_SHIFT = "POSA-OS-26-0000173"
CASHIER = "cashier@example.com"


def _raise(msg, exc=frappe.ValidationError, *args, **kwargs):
	raise exc(msg)


def _closing():
	doc = object.__new__(pcs.POSClosingShift)
	doc.__dict__.update(name=CLOSING, user=CASHIER, pos_opening_shift=OLD_SHIFT)
	return doc


class TestCancelWithAnotherShiftOpen(unittest.TestCase):
	def setUp(self):
		self.db = MagicMock()
		# the old shift is closed by this closing, so cancelling it reopens the shift
		self.db.get_value.return_value = CLOSING
		self.get_all = MagicMock(return_value=[])
		patches = [
			patch.object(pcs.frappe, "db", self.db),
			patch.object(pcs.frappe, "get_all", self.get_all),
			patch.object(pcs.frappe, "throw", side_effect=_raise),
			patch.object(pcs, "_", side_effect=lambda m: m),
			patch.object(pcs, "format_datetime", side_effect=lambda v: f"on {v:%d %B %H:%M}"),
		]
		for p in patches:
			p.start()
			self.addCleanup(p.stop)

	def test_refused_while_the_cashier_runs_a_newer_shift(self):
		self.get_all.return_value = [
			frappe._dict(name=NEW_SHIFT, period_start_date=datetime.datetime(2026, 12, 10, 7, 40))
		]
		with self.assertRaises(pcs.OtherShiftOpenError) as raised:
			_closing().before_cancel()
		message = str(raised.exception)
		self.assertIn(NEW_SHIFT, message)
		self.assertIn(OLD_SHIFT, message)
		self.assertIn("on 10 December 07:40", message)

	def test_the_open_shift_looked_for_is_any_other_of_the_same_cashier(self):
		_closing().before_cancel()
		self.assertEqual(self.get_all.call_args.args, ("POS Opening Shift",))
		self.assertEqual(
			self.get_all.call_args.kwargs["filters"],
			{"user": CASHIER, "docstatus": 1, "status": "Open", "name": ["!=", OLD_SHIFT]},
		)

	def test_allowed_when_no_other_shift_is_open(self):
		_closing().before_cancel()  # does not raise
		self.get_all.assert_called_once()

	def test_no_check_when_the_cancel_does_not_reopen_the_shift(self):
		# the shift points at another closing: on_cancel leaves it as it is
		self.db.get_value.return_value = "POSA-CS-26-0000172"
		self.get_all.return_value = [frappe._dict(name=NEW_SHIFT, period_start_date=None)]
		_closing().before_cancel()  # does not raise
		self.get_all.assert_not_called()

	def test_the_error_is_a_validation_error(self):
		# the desk shows it as a message and the cancel rolls back
		self.assertTrue(issubclass(pcs.OtherShiftOpenError, frappe.ValidationError))


class TestCancelReopensShift(unittest.TestCase):
	def setUp(self):
		self.opening = MagicMock()
		self.opening.name = OLD_SHIFT
		self.opening.pos_closing_shift = CLOSING
		self.db = MagicMock()
		self.db.exists.return_value = True
		patches = [
			patch.object(pcs.frappe, "db", self.db),
			patch.object(pcs.frappe, "get_doc", return_value=self.opening),
			patch.object(pcs.frappe, "msgprint"),
			patch.object(pcs, "_", side_effect=lambda m: m),
			patch.object(pcs.POSClosingShift, "_clear_closing_entry_invoices"),
		]
		self.mocks = [p.start() for p in patches]
		for p in patches:
			self.addCleanup(p.stop)
		self.msgprint = self.mocks[2]

	def test_the_shift_opens_again_and_the_user_is_told(self):
		_closing().on_cancel()
		self.assertEqual(self.opening.pos_closing_shift, "")
		self.opening.set_status.assert_called_once_with()
		self.opening.save.assert_called_once_with()
		self.msgprint.assert_called_once()
		self.assertIn(OLD_SHIFT, self.msgprint.call_args.args[0])

	def test_a_shift_closed_by_another_closing_is_left_alone(self):
		self.opening.pos_closing_shift = "POSA-CS-26-0000172"
		_closing().on_cancel()
		self.assertEqual(self.opening.pos_closing_shift, "POSA-CS-26-0000172")
		self.opening.save.assert_not_called()
		self.msgprint.assert_not_called()


if __name__ == "__main__":
	unittest.main()
