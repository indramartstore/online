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
