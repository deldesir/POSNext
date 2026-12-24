import unittest

from pos_next.pos_next.report.sales_vs_shifts_report.sales_vs_shifts_report import _is_cash_payment_mode


class TestCashSplit(unittest.TestCase):
	def test_the_mode_type_decides_not_the_name(self):
		self.assertTrue(_is_cash_payment_mode("Espèces", "Cash"))
		for mode in ("Natcash", "Mon Cash"):
			self.assertFalse(_is_cash_payment_mode(mode, "Phone"), mode)
		self.assertFalse(_is_cash_payment_mode("Wire Transfer", "Bank"))
