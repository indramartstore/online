INDRA MART — FRESH WEBSITE STARTER
==================================

यह नया प्रोजेक्ट है। पुराने customer orders या पुराने order history को import नहीं किया गया है।

चलाने का तरीका:
1. ZIP extract करें।
2. index.html खोलें या किसी static hosting (Netlify / Vercel / GitHub Pages) पर upload करें।
3. Admin के लिए admin.html खोलें।
4. Admin में product का price डालें और “Show in store” tick करके Save करें। तभी वह product customer website पर दिखेगा।

Catalogue:
- 611 grocery catalogue entries शामिल हैं।
- Source catalogue में अभी किसी item की price नहीं थी और सभी inactive थे। इसलिए कोई product default रूप से खरीदने के लिए live नहीं है।
- Admin से price set करके activate करें।

IMPORTANT — LIVE BACKEND अभी connect नहीं है:
यह package working front-end/local preview है। Admin edits, cart और demo orders इसी browser के localStorage में रहते हैं; अलग mobile/browser या Admin device के बीच sync नहीं होंगे।
Phone OTP, secure customer accounts, server-side orders, payment verification, delivery status, shared admin panel और real deployment के लिए Supabase project + Auth Phone/SMS provider + database policies/configuration connect करना बाकी है।

Security:
कभी भी Supabase service_role/secret key को browser-side files में न डालें। केवल publishable/anon key का उपयोग RLS के साथ करें।

Design note:
JioMart-style grocery shopping layout से प्रेरित है; यह JioMart का official product या exact copied site नहीं है।


CATALOGUE UPDATE (30-12-2026)
Total products: 1583
Categories: 34
Existing 611 entries retained; new broad Indian retail categories and pack variants added. New entries have blank prices and remain inactive until Admin verifies details. This is an expanded Indra MART catalogue, not a complete copy of JioMart live catalogue; assortment varies by seller and location.
\nCatalogue update: 1631 entries across 34 categories. Categories and unpriced products are visible; Add is disabled until Admin sets a confirmed price.\n

CATALOGUE DISPLAY FIX
Merged existing 1631 catalogue entries with 988 additional category/pack-size entries. Total: 2619.
Products are intentionally visible even when price is blank; ADD remains disabled until Admin confirms a positive price and activates the item.


CUSTOMER DISPLAY RULE (PRICE / PHOTO)
All catalogue items remain visible even if price or photo is missing. Missing price is shown as 'Price coming soon' and ADD is disabled. Products with an image URL show the photo; missing/broken photos show 'Photo coming soon'. ADD is enabled only for active products with a confirmed positive price.
\nSTORE HOURS & PRODUCT DISPLAY UPDATE\n- Orders accepted 6:00 AM to 11:00 PM India time only.\n- Outside these hours Store Closed is shown and add/checkout is disabled.\n- All catalogue products remain visible even when photo or price is missing.\n- Add to Cart requires an active product with a confirmed price above zero; photo is optional.\n- Indra MART charges: delivery ₹40 up to ₹99, ₹35 for ₹100–₹998, free at ₹999+; handling ₹10 up to ₹99, ₹15 for ₹100–₹299; small cart ₹15 up to ₹99; night charge ₹30 from 9 PM to 7 AM IST.\n
BLINKIT ATTА/RICE/DAL PRICE UPDATE (30-12-2026)
- Matching catalogue products updated: 6.
- Prices are based on publicly visible Blinkit Atta/Rice/Dal collection listings, not a verified Gandhidham-specific live quote.
- Only matching product names and pack sizes were updated; unmatched catalogue products retain Price coming soon.
- Recheck prices before selling because Blinkit prices and availability can change by delivery location and time.

BLINKIT OIL, GHEE & MASALA PRICE REFERENCE UPDATE (30-12-2026)
- 8 matching Indra MART catalogue SKUs updated using visible Blinkit category listings.
- Prices are public listing reference rates; not verified Gandhidham live checkout prices.
- Only matching brand/product type/pack-size SKUs updated; other products remain unpriced.
- Blinkit prices and availability can vary by delivery location and time. Verify before publishing for sale.

BLINKIT DAIRY & BREAD PRICE REFERENCE UPDATE (30-12-2026)
- 5 exact category/pack-size matches updated with visible Blinkit prices.
- Rates are public Blinkit listing references and are not verified Gandhidham live checkout prices.
- Unmatched products remain without a price; no assumed pack-size or brand substitution was made.
