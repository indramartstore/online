INDRA MART — JIOMART GANDHIDHAM SCREENSHOT-BASED WEBSITE PACKAGE

This is an Indra MART-branded implementation of the supplied JioMart Gandhidham mobile category-page reference: yellow location area, rounded search, quick navigation, category rail, two-column mobile product cards, filter/brand/sort controls, and fixed bottom navigation. It is not an official JioMart site.

CATALOGUE
- 367 listed product/pack-size entries included.
- Product names, brands (where supplied), pack sizes, categories, and English/Hindi descriptions are populated.
- Product photos, image_url, selling price and MRP are blank by request. Product cards show a neutral placeholder until a verified photo is uploaded.
- Prices are NULL. The current storefront allows an item to be ordered after a valid price is entered.
- Stock is 0 in the database import; stock is not invented.

DATABASE
- INDRA_MART_CATALOGUE_367_PRICE_PHOTO_BLANK.sql is ADDITIVE and idempotent for matching name/category/pack-size; it does not delete orders, customers, settings, or existing products.
- Run it once in Supabase SQL Editor if the products table is empty/not yet populated.
- The SQL uses the existing public.products columns.

DEPLOY
- Extract both ZIP parts into the same folder. Upload the extracted project files (not the ZIPs) to the GitHub Pages repository root and publish.
- Database import is a separate Supabase step. This package has not been published to GitHub.
