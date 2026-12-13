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
	the site's language and the languages of its enabled desk users."""

	def allowed(self, site_language, user_languages=(), configured=(), session_user="cashier@example.com"):
		settings = [frappe_dict(name="POS-SET-1")] if configured else []
		doc = frappe_dict(allowed_locales=[frappe_dict(language=code) for code in configured])

		def get_all(doctype, **kwargs):
			if doctype == "User":
				self.user_query = kwargs
				return list(user_languages)
			return settings

		with (
			patch.object(localization.frappe, "get_all", side_effect=get_all),
			patch.object(localization.frappe, "get_doc", return_value=doc),
			patch.object(localization.frappe, "db", MagicMock()) as db,
			patch.object(localization.frappe, "session", frappe_dict(user=session_user)),
		):
			db.get_single_value.return_value = site_language
			result = localization.get_allowed_locales_from_settings()
			db.get_value.assert_not_called()
			return result

	def test_site_and_user_languages_join_the_default(self):
		self.assertEqual(self.allowed("fr"), {"ar", "en", "fr"})
		self.assertEqual(self.allowed("en", ["en", "pt-BR", None, ""]), {"ar", "en", "pt-br"})
		self.assertEqual(self.allowed("en", ["fr", "id"]), {"ar", "en", "fr", "id"})
		self.assertEqual(self.allowed(None), {"ar", "en"})

	def test_only_enabled_desk_users_count(self):
		self.allowed("en", ["fr"])
		self.assertEqual(self.user_query["filters"], {"enabled": 1, "user_type": "System User"})
		self.assertEqual(self.user_query["pluck"], "language")

	def test_the_list_is_the_same_whoever_asks(self):
		one = self.allowed("en", ["en", "fr"], session_user="one@example.com")
		other = self.allowed("en", ["en", "fr"], session_user="other@example.com")
		self.assertEqual(one, other)

	def test_a_language_without_a_translation_stays_out(self):
		self.assertEqual(self.allowed("es", ["de", "fr"]), {"ar", "en", "fr"})

	def test_configured_languages_are_the_whole_list(self):
		self.assertEqual(self.allowed("fr", ["fr"], configured=("en", "id")), {"en", "id"})

	def test_a_failing_lookup_leaves_the_plain_default(self):
		with (
			patch.object(localization.frappe, "get_all", return_value=[]),
			patch.object(localization.frappe, "db", MagicMock()) as db,
		):
			db.get_single_value.side_effect = RuntimeError("no database")
			self.assertEqual(localization.get_allowed_locales_from_settings(), {"ar", "en"})


def frappe_dict(**values):
	return localization.frappe._dict(values)
