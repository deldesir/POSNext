# Copyright (c) 2026, BrainWise and contributors
"""French covers the till: every text the POS shows, every server message and every text of the
desk's scripts has a row in pos_next/translations/fr.csv, and each row keeps the placeholders
and tags of its source."""

import ast
import csv
import re
import unittest
from collections import Counter
from pathlib import Path

from pos_next.test_ar_translations import COMMENTS, POS_SRC, STRING, used_keys

APP_ROOT = Path(__file__).resolve().parents[1]
SERVER = APP_ROOT / "pos_next"
FR_CSV = SERVER / "translations" / "fr.csv"
RECEIPT = "POS Receipt"

PLACEHOLDER = re.compile(r"\{[^{}\s]*\}|%\([^)]+\)s|%s")
TAG = re.compile(r"</?[a-zA-Z][^>]*>|&[a-zA-Z]+;|&#\d+;")
HOW_TO_FIX = '\nAdd a row for each to pos_next/translations/fr.csv: "source","French","context".\n'

# Files that translate through a helper of their own: {file: (helper, context)}
WRAPPERS = {
	"utils/printInvoice.js": ("t", RECEIPT),
	"utils/authorizationSummary.js": ("t", ""),
}

# Text chosen at run time, by the file that holds the strings. The test fails
# when a string leaves its file or has no row.
RUNTIME_KEYS = {
	"components/sale/BatchSerialDialog.vue": [
		"January",
		"February",
		"March",
		"April",
		"May",
		"June",
		"July",
		"August",
		"September",
		"October",
		"November",
		"December",
	],
	"components/sale/ReturnInvoiceDialog.vue": ["Cash Refund:", "Refund Amount:"],
	"components/sale/ExpenseDialog.vue": ["Expense Amount"],
}

# Values ERPNext gives that the POS shows translated: Sales Invoice statuses
ERPNEXT_VALUES = [
	"Draft",
	"Return",
	"Credit Note Issued",
	"Submitted",
	"Paid",
	"Partly Paid",
	"Unpaid",
	"Unpaid and Discounted",
	"Partly Paid and Discounted",
	"Overdue and Discounted",
	"Overdue",
	"Cancelled",
	"Internal Transfer",
]

# __() calls whose first argument is not a literal, by file. Each is either a
# record's own value (a status, a payment method, a unit, an account) or takes
# its strings from RUNTIME_KEYS or WRAPPERS. A new call of this kind fails the
# test until it is listed here and its strings have rows.
DYNAMIC_CALLS = {
	"components/ShiftClosingDialog.vue": {"payment.mode_of_payment", "receipt.mode_of_payment"},
	"components/ShiftOpeningDialog.vue": {"method.mode_of_payment"},
	"components/invoices/InvoiceDetailDialog.vue": {"invoiceData.status", "payment.mode_of_payment"},
	"components/invoices/InvoiceManagement.vue": {
		"invoice.status",
		"payment.mode_of_payment",
		"validPayments[0].mode_of_payment",
	},
	"components/partials/PartialPayments.vue": {"invoice.status"},
	"components/sale/BatchSerialDialog.vue": {"MONTHS[month - 1]"},
	"components/sale/CouponManagement.vue": {'coupon.status || "Active"'},
	"components/sale/InvoiceHistoryDialog.vue": {
		"invoice.status",
		"payment.mode_of_payment",
		"validPayments[0].mode_of_payment",
	},
	"components/sale/ItemsSelector.vue": {"option.label"},
	"components/sale/OfflineInvoicesDialog.vue": {"payment.mode_of_payment"},
	"components/sale/PaymentDialog.vue": {
		"acc.account_name || acc.name",
		"lastSelectedMethod.mode_of_payment",
		"method.mode_of_payment",
		"nextMethod.mode_of_payment",
	},
	"components/sale/PromotionManagement.vue": {'promotion.status || "Active"'},
	"components/sale/ReturnInvoiceDialog.vue": {
		"invoice.status",
		"method.mode_of_payment",
		"originalInvoice.status",
		"suggestion.status",
		"summaryRefundLabel",
	},
	"utils/authorizationSummary.js": {"t(context.amountLabel)", "t(text)"},
	"utils/printInvoice.js": {"item.uom", "msg", "p.mode_of_payment"},
}

# _() calls of the server whose first argument is not a literal, by file. The
# report labels join a payment method's name and an English word (#56).
SERVER_DYNAMIC_CALLS = {
	"pos_next/authorization/gate.py": ["action.name", "action.name"],
	"pos_next/pos_next/report/payments_and_cash_control_report/payments_and_cash_control_report.py": [
		"f'{method} Closing'",
		"f'{method} Diff'",
		"f'{method} Expected'",
		"f'{method} Opening'",
	],
}

# What a call may pass besides a literal: anything but a quote. A template
# literal and a call through an object (this.__, window.__) count.
NOT_LITERAL = r"""\(\s*([^\s"')][^,)]*?)\s*[,)]"""
DYNAMIC = re.compile(r"(?<![\w$])__" + NOT_LITERAL)
DESK_CALL = re.compile(rf"(?<![\w$.])_?_\(\s*{STRING}")
# The till is opened and closed ("Ouvrir la caisse", "Clôture de caisse"). "Session" names the
# period only, because "ouvrir une session" also means signing in (docs/LOCALIZATION.md).
SESSION_AS_ACT = re.compile(
	r"\b(?:ouvr\w+|ferm\w+)\s+(?:d'abord\s+)?(?:une|la|votre|cette)\s+(?:nouvelle\s+)?session\b"
	r"|\b(?:ouverture|clôture)s?\s+de\s+(?:la\s+)?session\b"
	r"|\bsession\s+PDV\b",
	re.IGNORECASE,
)
PRINT_FORMAT = re.compile(r'_\(\\"((?:[^"\\]|\\[^"])+)\\"(, context=R)?\)')


def rows():
	"""Return the rows of fr.csv as frappe reads them, line breaks restored."""
	with FR_CSV.open(encoding="utf-8", newline="") as f:
		return [[cell.replace("\\n", "\n") for cell in row] for row in csv.reader(f) if row]


def translated():
	"""Return the {(source, context)} pairs that have a row."""
	return {(row[0], row[2] if len(row) > 2 else "") for row in rows()}


def pos_sources():
	"""Yield (relative name, code without comments) for each source file of the POS."""
	for path in sorted(POS_SRC.rglob("*")):
		if path.suffix in {".vue", ".js", ".ts"} and "__tests__" not in path.parts:
			yield path.relative_to(POS_SRC).as_posix(), COMMENTS.sub("", path.read_text(encoding="utf-8"))


def unescape(text):
	return re.sub(r"\\(.)", lambda e: "\n" if e.group(1) == "n" else e.group(1), text)


def wrapper_keys():
	"""Return {(source, context): file} for the literal calls of each file's own helper."""
	keys = {}
	for name, (helper, context) in WRAPPERS.items():
		code = COMMENTS.sub("", (POS_SRC / name).read_text(encoding="utf-8"))
		for m in re.finditer(rf"(?<![\w$.]){helper}\(\s*{STRING}", code):
			source = unescape(m.group(1) if m.group(1) is not None else m.group(2))
			keys.setdefault((source, context), name)
	return keys


def print_format_keys():
	"""Return {(source, context): file} for the literal _() calls of the print formats."""
	keys = {}
	for path in sorted((SERVER / "pos_next" / "print_format").rglob("*.json")):
		for m in PRINT_FORMAT.finditer(path.read_text(encoding="utf-8")):
			keys.setdefault((m.group(1), RECEIPT if m.group(2) else ""), path.name)
	return keys


def dynamic_calls():
	"""Return {file: {first argument}} for the __() and helper calls that pass no literal."""
	calls = {}
	for name, code in pos_sources():
		found = {m.group(1) for m in DYNAMIC.finditer(code)}
		if name in WRAPPERS:
			helper = WRAPPERS[name][0]
			found |= {
				f"{helper}({m.group(1)})" for m in re.finditer(rf"(?<![\w$.]){helper}" + NOT_LITERAL, code)
			}
		if found:
			calls[name] = found
	return calls


def desk_keys():
	"""Return {(source, ""): file} for the literal __() and _() calls of the desk's scripts and templates."""
	keys = {}
	for path in sorted(SERVER.rglob("*")):
		if path.suffix not in {".js", ".html"} or {"public", "pos"} <= set(path.parts) or "www" in path.parts:
			continue
		code = COMMENTS.sub("", path.read_text(encoding="utf-8"))
		for m in DESK_CALL.finditer(code):
			source = unescape(m.group(1) if m.group(1) is not None else m.group(2))
			keys.setdefault((source, ""), str(path.relative_to(APP_ROOT)))
	return keys


def server_calls():
	"""Yield (file, call node) for every _() call in the server code."""
	for path in sorted(SERVER.rglob("*.py")):
		if path.name.startswith("test_") or "tests" in path.parts:
			continue
		for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
			if not (isinstance(node, ast.Call) and node.args):
				continue
			if getattr(node.func, "id", getattr(node.func, "attr", None)) in ("_", "_lt"):
				yield str(path.relative_to(APP_ROOT)), node


def action_names():
	"""Return {(name, ""): file} for the authorization actions, which the server translates by name."""
	names = {}
	for path in sorted((SERVER / "authorization" / "actions").glob("*.py")):
		for node in ast.parse(path.read_text(encoding="utf-8")).body:
			if not (isinstance(node, ast.Assign) and isinstance(node.value, ast.Constant)):
				continue
			if any(getattr(target, "id", "").startswith("ACTION_") for target in node.targets):
				names[(node.value.value, "")] = str(path.relative_to(APP_ROOT))
	return names


def server_messages():
	"""Return {(source, context): file} for every literal _() call in the server code."""
	messages = {}
	for file, node in server_calls():
		source = node.args[0]
		if not (isinstance(source, ast.Constant) and isinstance(source.value, str)):
			continue
		if not source.value.strip():
			continue
		context = next(
			(
				kw.value.value or ""
				for kw in node.keywords
				if kw.arg == "context" and isinstance(kw.value, ast.Constant)
			),
			"",
		)
		messages.setdefault((source.value, context), file)
	return messages


def missing_from(have, keys):
	"""Return the keys without a row. A key with a context may use the row without one."""
	return sorted(
		f"{file}: {source!r}" + (f" (context {context!r})" if context else "")
		for (source, context), file in keys.items()
		if (source, context) not in have and (source, "") not in have
	)


class TestFrenchTranslationCoverage(unittest.TestCase):
	def assert_covered(self, keys, what):
		missing = missing_from(translated(), keys)
		self.assertFalse(
			missing, f"{len(missing)} {what} missing from fr.csv:{HOW_TO_FIX}" + "\n".join(missing)
		)

	def test_every_pos_key_has_a_french_row(self):
		self.assert_covered(used_keys(), "__() keys")

	def test_every_helper_key_has_a_french_row(self):
		keys = wrapper_keys()
		for name in WRAPPERS:
			self.assertIn(name, set(keys.values()), f"{name} no longer translates through its helper")
		self.assert_covered(keys, "helper keys")

	def test_receipt_text_has_receipt_rows(self):
		"""A receipt line is translated for the receipt, not by the row of another screen."""
		keys = {**wrapper_keys(), **print_format_keys()}
		have = translated()
		missing = sorted(
			f"{file}: {source!r}"
			for (source, context), file in keys.items()
			if context == RECEIPT and (source, RECEIPT) not in have
		)
		self.assertTrue(print_format_keys(), "No _() call found in the print formats")
		self.assertFalse(missing, f"Receipt text without a {RECEIPT!r} row:{HOW_TO_FIX}" + "\n".join(missing))

	def test_every_run_time_key_has_a_french_row(self):
		sources = dict(pos_sources())
		gone = sorted(
			f"{name}: {key!r}"
			for name, keys in RUNTIME_KEYS.items()
			for key in keys
			if f'"{key}"' not in sources[name] and f"'{key}'" not in sources[name]
		)
		self.assertFalse(gone, "RUNTIME_KEYS lists strings their file no longer holds:\n" + "\n".join(gone))
		keys = {(key, ""): name for name, listed in RUNTIME_KEYS.items() for key in listed}
		keys.update({(value, ""): "an ERPNext value" for value in ERPNEXT_VALUES})
		self.assert_covered(keys, "run-time keys")

	def test_calls_without_a_literal_are_known(self):
		self.assertEqual(
			dynamic_calls(),
			DYNAMIC_CALLS,
			"A __() call passes something other than a literal. List it in DYNAMIC_CALLS, and its "
			"strings in RUNTIME_KEYS, so their French rows are checked.",
		)

	def test_every_server_message_has_a_french_row(self):
		self.assert_covered(server_messages(), "_() messages")

	def test_every_action_name_has_a_french_row(self):
		names = action_names()
		self.assertTrue(names, "No authorization action found")
		self.assert_covered(names, "action names")

	def test_server_calls_without_a_literal_are_known(self):
		"""A message built inside _(), as an f-string is, never finds its row."""
		found = {}
		for file, node in server_calls():
			source = node.args[0]
			if not (isinstance(source, ast.Constant) and isinstance(source.value, str)):
				found.setdefault(file, []).append(ast.unparse(source))
		self.assertEqual(
			{file: sorted(calls) for file, calls in found.items()},
			SERVER_DYNAMIC_CALLS,
			'A _() call passes something other than a literal. Write _("... {0}").format(value) '
			"so the message has a row.",
		)

	def test_every_desk_script_key_has_a_french_row(self):
		keys = desk_keys()
		self.assertTrue(any(file.endswith(".html") for file in keys.values()), "No template was read")
		self.assertTrue(any(file.endswith(".js") for file in keys.values()), "No desk script was read")
		self.assert_covered(keys, "desk script keys")

	def test_rows_have_three_columns(self):
		odd = [repr(row) for row in rows() if len(row) != 3]
		self.assertFalse(odd, "Rows that are not source, French, context:\n" + "\n".join(odd))

	def test_rows_keep_placeholders_and_tags(self):
		broken = [
			f"{row[0]!r} -> {row[1]!r}"
			for row in rows()
			if Counter(PLACEHOLDER.findall(row[0])) != Counter(PLACEHOLDER.findall(row[1]))
			or Counter(TAG.findall(row[0])) != Counter(TAG.findall(row[1]))
		]
		self.assertFalse(
			broken, "Rows whose French drops or changes a placeholder or a tag:\n" + "\n".join(broken)
		)

	def test_the_till_is_opened_and_closed_not_a_session(self):
		wrong = [f"{row[0]!r} -> {row[1]!r}" for row in rows() if SESSION_AS_ACT.search(row[1])]
		self.assertFalse(
			wrong,
			'Rows that open or close a "session". The till is opened and closed ("la caisse"):\n'
			+ "\n".join(wrong),
		)

	def test_rows_are_filled_and_unique(self):
		empty = [row[0] for row in rows() if not row[1].strip()]
		self.assertFalse(empty, "Rows without French:\n" + "\n".join(empty))
		seen = Counter((row[0], row[2] if len(row) > 2 else "") for row in rows())
		repeated = sorted(
			f"{source!r} (context {context!r})" for (source, context), n in seen.items() if n > 1
		)
		self.assertFalse(repeated, "Rows given twice:\n" + "\n".join(repeated))
