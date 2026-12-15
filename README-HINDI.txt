INDRA MART — GITHUB UPLOAD PACKAGE

1) ZIP extract karein. `stores-main` folder ke ANDAR ki sabhi website files existing GitHub Pages repository ke ROOT mein upload/replace karein.
2) Commit/publish karein. Official URL unchanged: https://indraprovisionstores.github.io/stores/
3) Product database reset alag step hai. Current backup ke baad zarurat ho to `SUPABASE_RESET_OLD_PRODUCTS_ONLY.sql` Supabase SQL Editor mein run karein. Isse sirf public.products rows delete hoti hain; orders, customer profiles, store controls, fees, UPI/COD aur policies modify nahi hote. FK error aaye to ruk jaayein.

PRICE RULE
- Packaged products ke liye customer-facing price verified printed MRP hi hoga. Blinkit ka discounted/sale price nahi dalna hai.
- Loose fruits/vegetables jaise measured items ke liye verified per-kg/per-unit rate show hoga; unhe printed MRP nahi kahenge.
- Exact MRP/rate verify na ho to price blank rakhein; customer WhatsApp par MRP/rate pooch sakta hai. Koi price ya photo guess nahi karni.

DELIVERY & SETTINGS
- Website label: Delivery in 30–40 Minutes (estimate only).
- Existing delivery/handling/small-cart/night charges, no-minimum-order rule, UPI/COD controls, admin login, Supabase settings aur policy text unchanged.

CATALOGUE KI SACHCHAI
Is ZIP mein complete live Blinkit Adipur/Gandhidham SKU feed nahi hai. Blinkit ka PIN-specific complete inventory publicly downloadable nahi hai. Isliye yeh fresh website starter hai; all-store product catalogue aur today's verified MRPs abhi populate nahi hue hain.

SQL WARNING
GitHub Pages ZIP upload se Supabase database automatically reset nahi hota. SQL file ko Supabase SQL Editor mein alag se run karna hota hai.
