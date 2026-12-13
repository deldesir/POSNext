# Language Settings

This guide explains how to configure languages in POS Next.

## Configuring Allowed Languages

You can control which languages are available in the POS language switcher through POS Settings.

### Steps to Configure

1. Navigate to **POS Settings** in ERPNext
2. Open your POS Settings record (or create one for your POS Profile)
3. Find the **Localization** section at the top
4. Click on **Allowed Languages** field
5. Select the languages you want to enable from the dropdown
6. Click **Save**

### Available Languages

POS Next supports the following languages out of the box:

| Language | Code | Direction |
|----------|------|-----------|
| English | en | Left-to-Right |
| Arabic | ar | Right-to-Left |
| French | fr | Left-to-Right |
| Indonesian | id | Left-to-Right |
| Portuguese (Brazil) | pt-br | Left-to-Right |

### Default Behavior

- If **no languages are selected**, English and Arabic are available, with the site's language (System Settings) and the languages of its enabled desk users when POS Next has a translation for them. The list is the same for every user
- If **one or more languages are selected**, only those languages will appear in the language switcher

## French

`pos_next/translations/fr.csv` has a row for every string the POS shows and every message the server sends. `pos_next/test_fr_translations.py` fails when a string has no row, or when a row loses a placeholder or a tag.

Conventions:

- "vous"; buttons in the infinitive ("Enregistrer"); sentence case; statuses in the masculine ("Fermé", "Actif").
- A no-break space before `: ; ! ?`. Rows with the context `POS Receipt` keep a plain space, for receipt printers.
- A cashier opens and closes the till: "Ouvrir la caisse", "Fermer la caisse", and the documents are "Ouverture de caisse" and "Clôture de caisse". "Session" names the period only ("cette session", "Historique des sessions", "session de caisse" where it is first named), because "ouvrir une session" also means signing in.
- Month names in lower case ("5 novembre 2026"). A value ERPNext gives, such as an invoice status, keeps ERPNext's French.
- Frappe merges the translations of all apps into one dictionary, so a row for a general word ("Checkout", "Closed", "Grand Total") is also read by the ERPNext desk and the web shop. Such a row keeps the wording those screens already use, unless the POS means something else ("Shift" is "Session").

Terms:

| English | French |
|---------|--------|
| POS, POS Profile | PDV, Profil PDV |
| Shift (the period) | Session, session de caisse |
| Open shift, Close shift | Ouvrir la caisse, Fermer la caisse |
| Shift opening, Shift closing (the documents) | Ouverture de caisse, Clôture de caisse |
| Cart, Checkout | Panier, Payer |
| Mode of Payment, Payment Method | Moyen de paiement |
| Cash, Change, Change Due | Espèces, Monnaie rendue, Monnaie à rendre |
| Balance Due, Outstanding Amount | Reste à payer, Montant dû |
| Pay on Account, Credit Sale | Vente à crédit |
| Expected, Difference, Cash Over, Cash Short | Attendu, Écart, Excédent, Manquant |
| Invoice, Return, Credit Note | Facture, Retour, Avoir |
| Submit, Hold | Valider, Mettre en attente |
| Customer, Item, Product | Client, Article, Article |
| Warehouse, UOM, Batch, Serial No | Entrepôt, Unité, Lot, N° de série |
| Discount, Offer, Coupon, Gift Card | Remise, Offre, Coupon, Carte-cadeau |
| Grand Total, Net Total | Total TTC, Total net |
| Expense (paid from the till), Expense Account | Dépense, Compte de charges |
| Write Off | Passer en perte |
| Offline, Sync | Hors ligne, Synchroniser |
| Company, Sales Person, Cashier | Société, Vendeur, Caissier |
| Failed to ..., Please ... | Impossible de ..., Veuillez ... |

## Using the Language Switcher

### Switching Languages

1. Look for the language button in the POS interface (shows current flag and language name)
2. Click to open the language dropdown
3. Select your preferred language
4. The interface will update immediately without page reload

### What Changes

When you switch languages:
- All interface text updates to the selected language
- For RTL languages (like Arabic), the entire layout mirrors
- Your preference is saved and remembered for next login

## Offline Support

Language settings work offline:
- Your language preference is saved locally
- Translations are cached for offline use
- The language switcher remembers available languages

## Troubleshooting

### Language not appearing in switcher

- Check that the language is added in POS Settings > Allowed Languages
- Refresh the POS page after saving POS Settings
- Clear browser cache if the language still doesn't appear

### Interface not translating

- Some text may not have translations yet
- Contact your administrator to add missing translations

### RTL layout looks incorrect

- Ensure you're using a supported browser (Chrome, Firefox, Safari, Edge)
- Try refreshing the page after switching to/from RTL language
