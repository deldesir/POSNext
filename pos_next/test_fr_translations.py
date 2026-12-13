# Copyright (c) 2026, BrainWise and contributors
"""French covers the till: every __() key of POS/src and every server message has a row in
pos_next/translations/fr.csv, and each row keeps the placeholders and tags of its source."""

import ast
import csv
import re
import unittest
from collections import Counter
from pathlib import Path

from pos_next.test_ar_translations import used_keys

APP_ROOT = Path(__file__).resolve().parents[1]
SERVER = APP_ROOT / "pos_next"
FR_CSV = SERVER / "translations" / "fr.csv"

PLACEHOLDER = re.compile(r"\{[^{}\s]*\}|%\([^)]+\)s|%s")
TAG = re.compile(r"</?[a-zA-Z][^>]*>|&[a-zA-Z]+;|&#\d+;")
HOW_TO_FIX = '\nAdd a row for each to pos_next/translations/fr.csv: "source","French","context".\n'


def rows():
	"""Return the (source, french, context) rows of fr.csv."""
	with FR_CSV.open(encoding="utf-8", newline="") as f:
		return [
			(r[0].replace("\\n", "\n"), r[1].replace("\\n", "\n"), r[2] if len(r) > 2 else "")
			for r in csv.reader(f)
			if len(r) >= 2
		]


def csv_keys():
	"""Return the {source} and {source:context} keys frappe builds from fr.csv."""
	return {source + (f":{context}" if context else "") for source, _french, context in rows()}


def server_messages():
	"""Return {(source, context): file} for every literal _() call in the server code."""
	messages = {}
	for path in SERVER.rglob("*.py"):
		if path.name.startswith("test_") or "tests" in path.parts:
			continue
		for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
			if not (isinstance(node, ast.Call) and node.args):
				continue
			if getattr(node.func, "id", getattr(node.func, "attr", None)) not in ("_", "_lt"):
				continue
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
			messages.setdefault((source.value, context), str(path.relative_to(APP_ROOT)))
	return messages


def missing_from(have, keys):
	return sorted(
		f"{file}: {source!r}" + (f" (context {context!r})" if context else "")
		for (source, context), file in keys.items()
		if source not in have and f"{source}:{context}" not in have
	)


class TestFrenchTranslationCoverage(unittest.TestCase):
	def test_every_pos_key_has_a_french_row(self):
		missing = missing_from(csv_keys(), used_keys())
		self.assertFalse(
			missing, f"{len(missing)} __() keys missing from fr.csv:{HOW_TO_FIX}" + "\n".join(missing)
		)

	def test_every_server_message_has_a_french_row(self):
		missing = missing_from(csv_keys(), server_messages())
		self.assertFalse(
			missing, f"{len(missing)} _() messages missing from fr.csv:{HOW_TO_FIX}" + "\n".join(missing)
		)

	def test_rows_keep_placeholders_and_tags(self):
		broken = [
			f"{source!r} -> {french!r}"
			for source, french, _context in rows()
			if Counter(PLACEHOLDER.findall(source)) != Counter(PLACEHOLDER.findall(french))
			or Counter(TAG.findall(source)) != Counter(TAG.findall(french))
		]
		self.assertFalse(
			broken, "Rows whose French drops or changes a placeholder or a tag:\n" + "\n".join(broken)
		)

	def test_rows_are_filled_and_unique(self):
		empty = [source for source, french, _context in rows() if not french.strip()]
		self.assertFalse(empty, "Rows without French:\n" + "\n".join(empty))
		seen = Counter((source, context) for source, _french, context in rows())
		repeated = sorted(
			f"{source!r} (context {context!r})" for (source, context), n in seen.items() if n > 1
		)
		self.assertFalse(repeated, "Rows given twice:\n" + "\n".join(repeated))
