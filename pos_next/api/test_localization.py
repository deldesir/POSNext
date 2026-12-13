# Copyright (c) 2026, BrainWise and contributors
"""pos_next's own translations win over other apps' in the POS dictionary."""

import unittest
from unittest.mock import MagicMock, patch

from pos_next.api import localization


class TestAppTranslationsPrecedence(unittest.TestCase):
	def test_pos_next_csv_overrides_other_apps(self):
		merged = {"Clear": "واضح", "Apply": "تقديم", "Save": "حفظ"}
		own = {"Clear": "مسح", "Apply": "تطبيق"}
		with (
			patch.object(localization.translate, "get_all_translations", return_value=merged),
			patch.object(localization.translate, "get_translations_from_apps", return_value=own) as own_apps,
			patch.object(localization.translate, "get_user_translations", return_value={"Save": "احفظ"}),
			patch.object(localization.frappe.local, "lang", "ar", create=True),
		):
			result = localization.get_app_translations()
		own_apps.assert_called_once_with("ar", ["pos_next"])
		self.assertEqual(result, {"Clear": "مسح", "Apply": "تطبيق", "Save": "احفظ"})
		self.assertEqual(merged["Clear"], "واضح")


class TestDefaultAllowedLocales(unittest.TestCase):
	"""With no Allowed Languages in POS Settings, the switcher offers English, Arabic,
	the site's language and the user's own."""

	def allowed(self, site_language, user_language, configured=()):
		settings = [frappe_dict(name="POS-SET-1")] if configured else []
		doc = frappe_dict(allowed_locales=[frappe_dict(language=code) for code in configured])
		with (
			patch.object(localization.frappe, "get_all", return_value=settings),
			patch.object(localization.frappe, "get_doc", return_value=doc),
			patch.object(localization.frappe, "db", MagicMock()) as db,
			patch.object(localization.frappe, "session", frappe_dict(user="cashier@example.com")),
		):
			db.get_single_value.return_value = site_language
			db.get_value.return_value = user_language
			return localization.get_allowed_locales_from_settings()

	def test_site_and_user_languages_join_the_default(self):
		self.assertEqual(self.allowed("fr", "fr"), {"ar", "en", "fr"})
		self.assertEqual(self.allowed("en", "pt-BR"), {"ar", "en", "pt-br"})
		self.assertEqual(self.allowed(None, None), {"ar", "en"})

	def test_configured_languages_are_the_whole_list(self):
		self.assertEqual(self.allowed("fr", "fr", configured=("en", "id")), {"en", "id"})

	def test_a_failing_lookup_leaves_the_plain_default(self):
		with (
			patch.object(localization.frappe, "get_all", return_value=[]),
			patch.object(localization.frappe, "db", MagicMock()) as db,
			patch.object(localization.frappe, "session", frappe_dict(user="cashier@example.com")),
		):
			db.get_single_value.side_effect = RuntimeError("no database")
			self.assertEqual(localization.get_allowed_locales_from_settings(), {"ar", "en"})


def frappe_dict(**values):
	return localization.frappe._dict(values)
