INDRA MART – FINAL ALL-IN-ONE WEBSITE UPDATE

Is ZIP mein ek hi baar upload karne ke liye saare ab tak ke website display updates jode gaye hain:
1. Website khulte hi app promotion popup (Blinkit-style overlay).
2. Download the app now button: browser ke PWA install prompt ko dikhata hai jab browser support karta hai; prompt na ho to Chrome menu se Install app / Add to Home screen ka nirdesh deta hai. Yeh abhi APK/Play Store download link nahi hai.
3. Continue on web aur close (X) se popup band hota hai.
4. Delivery text mein purana 20–30 minute label hata kar 30 minute ke andar wala wording.
5. Category tile aur fruit/vegetable image paths ko actual image locations ke saath align kiya gaya hai.
6. Service worker cache list ko maujood files ke saath align karke cache version update kiya gaya hai.

EK HI BAAR DEPLOY KAISE KAREIN
- ZIP extract karein.
- Extracted online-main folder ke ANDAR ki sabhi files/folders ko apni GitHub Pages website repository ke root mein upload karke existing files replace karein.
- Commit/Publish karein.
- Publish hone ke baad Chrome mein website ko force refresh karein; zarurat pade to site data clear karke dobara kholein.

IMPORTANT
- Yeh ZIP live website par khud se publish nahi hoti; GitHub par ek baar upload/publish karna zaroori hai.
- Popup ka install button PWA install prompt par depend karta hai. APK ya Play Store URL milne par isi button ko direct app download/store link se connect kiya ja sakta hai.
- 30 minute ka text delivery target batata hai, guaranteed ETA nahi.
