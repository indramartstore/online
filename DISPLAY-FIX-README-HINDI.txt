INDRA MART DISPLAY FIX – 19 DECEMBER 2026

Is release mein:
1. Storefront par 20–30 min ke purane text ko "30 मिनट के अंदर / within 30 min" kiya gaya hai.
2. Category photos ke paths sahi kiye gaye hain. Photos ZIP ke root mein maujood hain, isliye app ab ./category-name.webp se load karega.
3. Fruits/vegetables shared fallback photos ke paths bhi sahi kiye gaye hain.
4. Service worker cache version badla aur cache list ko actual maujood files tak simit kiya, taaki missing image paths ke karan cache install fail na ho.
5. CSS/JS cache-busting version update kiya.

UPLOAD:
- ZIP extract karein.
- online-main folder ke ANDAR ki saari files GitHub repository ke root mein upload/replace karein.
- Commit/publish karein.
- Phone par app ko band karke dobara kholein. Purana cached version ho to site refresh/reload karein.

NOTE:
30-minute text delivery target/estimate hai; actual timing location, order load aur rider availability par depend karegi.
