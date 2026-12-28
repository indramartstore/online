
const $ = s => document.querySelector(s);

let cart = {};
let activeCategory = "All";
let currentLang = localStorage.getItem("indraLang") || "en";
let products = [];
let acceptingOrders = true;
let acceptingCOD = true;
let acceptingUPI = true;

const MIN_ORDER_VALUE = 0; // No minimum order, as requested.
const upiIds = ["indramartstore@okicici"];

const CUSTOMER_PROFILE_KEY = "indraCustomerProfileV1";

// Indra MART serves only Gandhidham and Adipur at present.
function getServiceArea(address) {
  const value = String(address || "").toLowerCase().replace(/[.,-]/g, " ").replace(/\s+/g, " ").trim();
  if (/\b(adipur|adipur town)\b/.test(value)) return "Adipur";
  if (/\b(gandhidham|gandhi dham)\b/.test(value)) return "Gandhidham";
  return "";
}
function isServiceableAddress(address) { return Boolean(getServiceArea(address)); }
function showServiceUnavailable() {
  alert("Service is not available in your area. Indra MART currently delivers only in Gandhidham and Adipur.");
}


let supabaseClient = null;

function money(n) {
  return "₹" + Number(n || 0).toLocaleString("en-IN");
}

// Storefront price is the verified printed MRP only. No sale/discount price is used.
function mrpMoney(n) {
  return "MRP " + money(n);
}

function productPriceText(p, amount = 0) {
  const value = amount && isMeasuredProduct(p) ? getMeasuredPrice(p, amount) : Number(p?.price);
  if (!Number.isFinite(value) || value <= 0) return tr("MRP पूछें", "MRP on request");
  // Loose weight/volume goods are sold by rate, not by a printed pack MRP.
  return isMeasuredProduct(p) ? money(value) : mrpMoney(value);
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>\"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '\"': "&quot;", "'": "&#39;"
  })[ch]);
}

function cleanStoreText(value) {
  return String(value ?? "")
    .replace(/\bd[\s-]*mart\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.])/g, "$1")
    .replace(/^\s*[-–—|:,]+\s*|\s*[-–—|:,]+\s*$/g, "")
    .trim();
}

function cleanDescription(value) {
  return cleanStoreText(value);
}

// Reject catalogue stock photos that were reused across unrelated branded SKUs.
// Keep uploaded/admin images and verified matching product images.
function resolveProductImage(name, dbImage, localImage, packSize = "") {
  const url = String(dbImage || localImage || "").trim();
  if (!url) return "";
  const productName = String(name || "");
  const pack = String(packSize || "").toLowerCase().replace(/\s+/g, "");
  // This catalog image is visibly the 10 kg Aashirvaad pack; never reuse it for 1/2/5 kg SKUs.
  if (/bbassets\.com/i.test(url) && /aashirvaad.*shudh.*chakki/i.test(productName)) {
    if (!/(^|[^0-9])10kg([^0-9]|$)/i.test(pack)) return "";
    return url;
  }
  // Do not use marketplace CDN photos as if they were verified product images.
  if (/bbassets\.com/i.test(url)) return "";
  // Generic stock photos are not reliable for branded/packaged SKUs.
  if (pack && /(unsplash\.com|loremflickr\.com)/i.test(url)) return "";
  return url;
}

function validPrice(value) {
  if (value === null || value === undefined || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function resolvedPrice(value, fallback) {
  return validPrice(value) ?? validPrice(fallback);
}

function cartUnitPrice(item) {
  const p = item.p;
  if (!p || p.price === null || p.price === undefined || p.price === "" || Number(p.price) <= 0) return null;
  let amount = item.grams ? getMeasuredPrice(p, item.grams) : Number(p.price);
  if (item.grams && productRule(p).isPotatoOnionTomato) {
    // Apply the bulk tier to the combined quantity of this same item,
    // even if the customer selected a mix of 1 KG and larger packs.
    const totalProductGrams = Object.entries(cart).reduce((sum, [key, qty]) => {
      const [cartProductId, cartGrams] = key.split("|");
      return cartProductId === String(p.id) ? sum + (Number(cartGrams) || 0) * qty : sum;
    }, 0);
    const undiscountedPackPrice = getPackPrice(p, item.grams, false);
    amount = undiscountedPackPrice * (1 - bulkDiscountRate(p, totalProductGrams));
    amount = Math.round((amount + Number.EPSILON) * 100) / 100;
  }
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function cartTotals(rows = cartEntries()) {
  const unitPrices = rows.map(item => cartUnitPrice(item));
  const pricesKnown = unitPrices.every(v => v !== null);
  const subtotal = pricesKnown ? rows.reduce((sum, item, i) => sum + unitPrices[i] * item.qty, 0) : null;
  const deliveryCharge = subtotal === null ? null : subtotal <= 99 ? 40 : subtotal <= 998 ? 35 : 0;
  const handlingCharge = subtotal === null ? null : subtotal <= 99 ? 10 : subtotal <= 299 ? 15 : 0;
  const smallCartCharge = subtotal === null ? null : subtotal <= 99 ? 15 : 0;
  const indiaHour = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  const nightCharge = (indiaHour >= 21 || indiaHour < 7) ? 30 : 0;
  const grandTotal = subtotal === null ? null : Math.round((subtotal + deliveryCharge + handlingCharge + smallCartCharge + nightCharge) * 100) / 100;
  return { pricesKnown, subtotal, deliveryCharge, handlingCharge, smallCartCharge, nightCharge, grandTotal };
}

function tr(hi, en) {
  return currentLang === "hi" ? hi : en;
}

/* SUPABASE CONNECTION */
function connectSupabase() {
  // config.js currently provides the Supabase publishable key.
  // Keep the legacy anon-key fallback for older deployments.
  const supabaseKey =
    window.INDRA_SUPABASE_PUBLISHABLE_KEY ||
    window.INDRA_SUPABASE_ANON_KEY;

  if (!window.supabase || !window.INDRA_SUPABASE_URL || !supabaseKey) {
    console.error(
      "Supabase configuration missing. Check config.js URL and publishable key."
    );
    return false;
  }

  if (!supabaseClient) {
    supabaseClient = window.supabase.createClient(
      window.INDRA_SUPABASE_URL,
      supabaseKey
    );
  }

  return true;
}


/* STORE ORDER STATUS */
async function loadStoreStatus() {
  if (!connectSupabase()) return;
  const { data, error } = await supabaseClient
    .from("store_controls")
    .select("accepting_orders, accepting_cod, accepting_upi")
    .eq("id", 1)
    .maybeSingle();
  if (error) { console.warn("Store status unavailable:", error.message); return; }
  applyStoreStatus(data?.accepting_orders !== false, data?.accepting_cod !== false, data?.accepting_upi !== false);
  supabaseClient
    .channel("store-order-status")
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "store_controls", filter: "id=eq.1" }, payload => {
      applyStoreStatus(payload.new?.accepting_orders !== false, payload.new?.accepting_cod !== false, payload.new?.accepting_upi !== false);
    })
    .subscribe();
}

function isWithinIndraStoreHours() {
  // Store schedule is fixed to India time, regardless of the customer's device timezone.
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date());
  const hour = Number(parts.find(part => part.type === "hour")?.value || 0);
  const minute = Number(parts.find(part => part.type === "minute")?.value || 0);
  const minutes = hour * 60 + minute;
  return minutes >= 360 || minutes < 60; // 06:00 AM to 01:00 AM
}

let indraManualAcceptingOrders = true;
function applyStoreStatus(isOpen, codEnabled = true, upiEnabled = true) {
  indraManualAcceptingOrders = isOpen;
  const withinStoreHours = isWithinIndraStoreHours();
  acceptingOrders = indraManualAcceptingOrders && withinStoreHours;
  acceptingCOD = codEnabled;
  acceptingUPI = upiEnabled;
  const notice = $("#storeNotice");
  if (notice) {
    notice.hidden = acceptingOrders;
    const heading = notice.querySelector("strong");
    const message = notice.querySelector("p");
    if (!withinStoreHours) {
      if (heading) heading.textContent = tr("🔒 Indra Mart अभी बंद है", "🔒 Indra Mart is currently closed");
      if (message) message.textContent = tr(
        "कृपया सुबह 6:00 बजे फिर से ऑर्डर करें। हम रोज़ सुबह 6:00 बजे से रात 1:00 बजे तक ऑर्डर लेते हैं। ❤️",
        "Please come back at 6:00 AM. We accept orders daily from 6:00 AM to 1:00 AM. ❤️"
      );
    } else {
      if (heading) heading.textContent = tr("🚚 हमारे सभी डिलीवरी पार्टनर अभी व्यस्त हैं!", "🚚 All our delivery partners are currently busy!");
      if (message) message.textContent = tr(
        "हम अभी नए ऑर्डर स्वीकार नहीं कर रहे हैं। कृपया कुछ समय बाद दोबारा ऑर्डर करें। असुविधा के लिए खेद है। ❤️",
        "We are temporarily not accepting new orders. Please try ordering again after some time. Sorry for the inconvenience. ❤️"
      );
    }
  }
  const orderButton = $("#placeOrder");
  if (orderButton) {
    orderButton.disabled = !acceptingOrders;
    orderButton.textContent = acceptingOrders
      ? tr("PLACE ORDER", "PLACE ORDER")
      : tr("अभी ऑर्डर बंद हैं", "Orders temporarily unavailable");
  }
  const payButton = $("#payWithUpi");
  if (payButton) payButton.disabled = !acceptingOrders || !acceptingUPI;

  const codOption = $("#codPaymentOption");
  const codRadio = document.querySelector('input[name="payment"][value="Cash on Delivery"]');
  const upiRadio = document.querySelector('input[name="payment"][value="UPI"]');
  const upiOption = upiRadio?.closest("label");
  if (codOption) codOption.hidden = !acceptingCOD;
  if (upiOption) upiOption.hidden = !acceptingUPI;
  if (upiRadio) {
    upiRadio.disabled = !acceptingUPI;
    if (!acceptingUPI && upiRadio.checked && codRadio && acceptingCOD) {
      codRadio.checked = true;
      $("#upiBox").hidden = true;
    }
  }
  if (codRadio) {
    codRadio.disabled = !acceptingCOD;
    if (!acceptingCOD && codRadio.checked && upiRadio) {
      upiRadio.checked = true;
      $("#upiBox").hidden = false;
    }
  }
  if (acceptingCOD && !acceptingUPI && codRadio) codRadio.checked = true;
  const paymentField = document.querySelector(".payment-field");
  if (paymentField) paymentField.hidden = !acceptingCOD && !acceptingUPI;
}

/* LOAD PRODUCTS FROM SUPABASE
 * IMPORTANT: sb_publishable_* keys are NOT JWTs. Send them only in the
 * apikey header. Do not send Authorization: Bearer <publishable key>.
 */
// Category photos are managed from the Admin Panel in public.categories.image_url.
// Normalize names so labels such as "Atta Rice & Dal" match the storefront tile.
let remoteCategoryPhotos = new Map();
async function loadCategoryPhotos() {
  try {
    const baseUrl = String(window.INDRA_SUPABASE_URL || "").replace(/\/$/, "");
    const publicKey = window.INDRA_SUPABASE_PUBLISHABLE_KEY || window.INDRA_SUPABASE_ANON_KEY || "";
    if (!baseUrl || !publicKey) return;
    const response = await fetch(baseUrl + "/rest/v1/categories?select=name,image_url&is_active=eq.true", {
      method: "GET",
      headers: { apikey: publicKey, Accept: "application/json" },
      cache: "no-store"
    });
    if (!response.ok) throw new Error("Category photo request failed: " + response.status);
    const rows = await response.json();
    const normalize = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    remoteCategoryPhotos = new Map((Array.isArray(rows) ? rows : [])
      .filter(row => row && row.name && typeof row.image_url === "string" && /^https:\/\//i.test(row.image_url.trim()))
      .map(row => [normalize(row.name), row.image_url.trim()]));
    buildCategoryTiles();
  } catch (error) {
    console.warn("Indra MART category photos unavailable; using bundled photos:", error);
  }
}

async function loadProducts() {
  const grid = $("#productGrid");
  if (grid) grid.innerHTML = "<p>Loading products... सामान लोड हो रहा है...</p>";

  const localProducts = Array.isArray(window.INDRA_PRODUCTS) ? window.INDRA_PRODUCTS : [];
  const norm = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const localMap = new Map(localProducts.map(p => [norm(p.name), p]));
  const mrpMap = window.INDRA_MRP_PRICES || {};
  let allRows = null;
  let remoteError = null;
  let firstPageRendered = false;

  const mapDbRows = rows => rows.map(p => {
    const name = p.name_en || p.name_hi || "Product";
    const local = localMap.get(norm(name)) || {};
    const originalCategory = p.category || local.category || "Other";
    return {
      ...local,
      id: String(p.id),
      name: cleanStoreText(name),
      nameHi: cleanStoreText(p.name_hi || local.nameHi || name),
      originalCategory,
      category: canonicalCategory(originalCategory),
      price: resolvedPrice(p.price, mrpMap[norm(name)] ?? local.price),
      stock: Number(p.stock ?? local.stock ?? 0),
      image: resolveProductImage(name, p.image_url, local.image, p.pack_size || local.packSize || ""),
      sellingType: p.selling_type || local.sellingType || "piece",
      baseUnitGrams: Number(p.base_unit_grams ?? local.baseUnitGrams ?? 0),
      baseUnitMl: Number(p.base_unit_ml ?? local.baseUnitMl ?? 0),
      unit: p.unit || local.unit || "PC",
      description: cleanDescription(local.description || ""),
      descriptionEn: cleanDescription(p.description_en || local.descriptionEn || ""),
      brand: p.brand || local.brand || "",
      packSize: p.pack_size || local.packSize || "",
      productDetails: cleanDescription(p.description || local.productDetails || "")
    };
  });

  // Read only storefront fields. The first page is rendered immediately so
  // customers can see categories/products while the remaining pages load.
  try {
    const baseUrl = String(window.INDRA_SUPABASE_URL || "").replace(/\/$/, "");
    const publicKey = window.INDRA_SUPABASE_PUBLISHABLE_KEY || window.INDRA_SUPABASE_ANON_KEY || "";
    if (!baseUrl || !publicKey) throw new Error("Supabase URL or public key is missing in config.js");

    const pageSize = 500;
    const rows = [];
    let from = 0;
    const selectFields = [
      "id", "name_en", "name_hi", "category", "price", "stock", "image_url",
      "selling_type", "base_unit_grams", "unit",
      "description_en", "brand", "pack_size", "description"
    ].join(",");

    while (true) {
      const endpoint = baseUrl +
        "/rest/v1/products?select=" + encodeURIComponent(selectFields) +
        "&is_active=eq.true&order=name_en.asc,id.asc";
      const response = await fetch(endpoint, {
        method: "GET",
        headers: {
          apikey: publicKey,
          Accept: "application/json",
          Range: `${from}-${from + pageSize - 1}`
        },
        cache: "default"
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error("Supabase REST " + response.status + ": " + detail.slice(0, 300));
      }
      const page = await response.json();
      if (!Array.isArray(page)) throw new Error("Supabase REST returned an unexpected response");
      rows.push(...page);

      if (!firstPageRendered && rows.length) {
        products = mapDbRows(rows).map(p => {
          const defaults = produceUnitDefaults(p.name, p.nameHi, p.originalCategory || p.category);
          return defaults ? { ...p, ...defaults, image: p.image || defaults.fallbackImage } : p;
        });
        buildCategoryTiles();
        renderCategorySidebar();
        renderProducts();
        renderCart();
        firstPageRendered = true;
      }

      if (page.length < pageSize) break;
      from += pageSize;
    }
    allRows = rows;
    console.info("Indra MART: public products loaded:", rows.length);
  } catch (error) {
    remoteError = error;
    console.error("Indra MART public REST product read failed:", error);
  }

  // Keep the legacy local catalogue as a safe fallback if the public API
  // is temporarily unavailable. Never expose an empty blank product section.
  if (allRows !== null) {
    const dbProducts = mapDbRows(allRows);
    const dbNames = new Set(dbProducts.map(p => norm(p.name)));
    const missingLocal = localProducts
      .filter(p => !dbNames.has(norm(p.name)))
      .map(p => ({
        ...p,
        id: String(p.id),
        name: cleanStoreText(p.name),
        nameHi: cleanStoreText(p.nameHi || p.name),
        description: cleanDescription(p.description),
        descriptionEn: cleanDescription(p.descriptionEn),
        price: resolvedPrice(p.price, mrpMap[norm(p.name)]),
        originalCategory: p.category || "Other",
        category: canonicalCategory(p.category || "Other")
      }));
    products = [...dbProducts, ...missingLocal];
  } else if (!firstPageRendered) {
    products = localProducts.map(p => ({
      ...p,
      id: String(p.id),
      name: cleanStoreText(p.name),
      nameHi: cleanStoreText(p.nameHi || p.name),
      description: cleanDescription(p.description),
      descriptionEn: cleanDescription(p.descriptionEn),
      price: resolvedPrice(p.price, mrpMap[norm(p.name)]),
      originalCategory: p.category || "Other",
      category: canonicalCategory(p.category || "Other")
    }));
    if (!products.length && grid) {
      const message = remoteError?.message || "Could not connect to the product catalogue.";
      grid.innerHTML = `<p class="product-load-error">सामान लोड नहीं हो पाया। कृपया थोड़ी देर बाद फिर कोशिश करें।<br><small>${escapeHTML(message)}</small></p>`;
      const count = $("#resultCount");
      if (count) count.textContent = "0 " + tr("सामान", "items");
      return;
    }
  }

  // Apply the owner's special weight and image defaults to fruit/vegetable items.
  products = products.map(p => {
    const defaults = produceUnitDefaults(p.name, p.nameHi, p.originalCategory || p.category);
    return defaults ? { ...p, ...defaults, image: p.image || defaults.fallbackImage } : p;
  });
  buildCategoryTiles();
  renderCategorySidebar();
  renderProducts();
  renderHomeFeed();
  renderCart();
  console.log("Indra MART online grocery products ready:", products.length);
}

/* LANGUAGE */
function applyLanguage() {
  document.documentElement.lang = currentLang;

  document.querySelectorAll("[data-hi][data-en]").forEach(el => {
    el.innerHTML = el.dataset[currentLang];
  });

  document.querySelectorAll(
    "[data-placeholder-hi][data-placeholder-en]"
  ).forEach(el => {
    el.placeholder =
      el.dataset[
        "placeholder" + (currentLang === "hi" ? "Hi" : "En")
      ];
  });

  $("#langToggle").textContent =
    currentLang === "hi" ? "English" : "हिंदी";

  buildCategoryTiles();
  renderCategorySidebar();
  renderProducts();
  renderHomeFeed();
  renderCart();
}

const categoryHindi = {
  "All": "सभी सामान",
  "Vegetables": "सब्ज़ियाँ",
  "Flower Vegetables & Beans": "फूल वाली सब्ज़ियाँ, बीन्स और अन्य",
  "Fruits": "फल",
  "Tropical & Regional Fruits": "ट्रॉपिकल और क्षेत्रीय फल",
  "Berries & Dry Fruits": "बेरीज़ और ड्राई फ्रूट्स",
  "Dry Fruits": "ड्राई फ्रूट्स",
  "Grocery Items": "किराना सामान",
  "Daily Essentials & Grocery": "रोज़मर्रा का किराना",
  "Snacks & Beverages": "स्नैक्स और पेय पदार्थ",
  "Personal Care": "पर्सनल केयर",
  "Basic OTC & First Aid": "फर्स्ट एड और बेसिक OTC",
  "Home Care & Cleaning": "घर की सफाई",
  "Puja & Stationery": "पूजा और स्टेशनरी",
  "Small Electronics": "छोटे इलेक्ट्रॉनिक सामान",
  "Dairy & Bakery": "डेयरी और बेकरी",
  "Mobile Accessories – Charging & Power": "मोबाइल एक्सेसरीज़ – चार्जिंग और पावर",
  "Mobile Accessories – Protection & Grip": "मोबाइल एक्सेसरीज़ – सुरक्षा और ग्रिप",
  "Mobile Accessories – Audio": "मोबाइल एक्सेसरीज़ – ऑडियो",
  "Mobile Accessories – Camera, Stand & Storage": "मोबाइल एक्सेसरीज़ – कैमरा, स्टैंड और स्टोरेज",
  "Electrical – Switches, Sockets & Holders": "इलेक्ट्रिकल – स्विच, सॉकेट और होल्डर",
  "Electrical – Wiring, Conduit & Boxes": "इलेक्ट्रिकल – वायरिंग, कंड्यूट और बॉक्स",
  "Electrical – Protection & Connection Parts": "इलेक्ट्रिकल – सुरक्षा और कनेक्शन पार्ट्स",
  "Electrical – Basic Testing & Fitting Tools": "इलेक्ट्रिकल – टेस्टिंग और फिटिंग टूल्स",
  "Electrical": "इलेक्ट्रिकल सामान"
};

/* MAIN CATEGORY GROUPING: related subcategories are shown together */
const categoryGroups = [
  {key:"Fruits", label:"Fruits", hi:"फल", icon:"🍎", source:["Fruits","Tropical & Regional Fruits"]},
  {key:"Vegetables", label:"Vegetables", hi:"सब्ज़ियाँ", icon:"🥦", source:["Vegetables","Flower Vegetables & Beans"]},
  {key:"Grocery & Staples", label:"Grocery & Staples", hi:"किराना और राशन", icon:"🌾", source:["Grocery","Grocery Items","Daily Essentials & Grocery","Grocery & Staples","Staples"]},
  {key:"Dairy & Bakery", label:"Dairy & Bakery", hi:"डेयरी और बेकरी", icon:"🥛", source:["Dairy & Bakery","Dairy Products","Bakery","Milk","Cheese & Butter","Curd & Yogurt","Dairy Desserts","Ghee","Lassi & More","Paneer & Tofu"]},
  {key:"Snacks & Beverages", label:"Snacks & Beverages", hi:"स्नैक्स और पेय", icon:"🍪", source:["Snacks & Beverages","Beverages"]},
  {key:"Dry Fruits & Nuts", label:"Dry Fruits & Nuts", hi:"ड्राई फ्रूट्स और नट्स", icon:"🥜", source:["Dry Fruits","Berries & Dry Fruits","Dry Fruits & Nuts"]},
  {key:"Personal Care & Beauty", label:"Personal Care & Beauty", hi:"पर्सनल केयर और ब्यूटी", icon:"🧴", source:["Personal Care","Personal Care & Beauty","Beauty & Cosmetics","Cosmetics","Oral Care"]},
  {key:"Baby Care", label:"Baby Care", hi:"बेबी केयर", icon:"🍼", source:["Baby Care","Baby & Kids Care"]},
  {key:"Home & Kitchen", label:"Home & Kitchen", hi:"होम और किचन", icon:"🍳", source:["Home & Kitchen","Kitchen & Dining","Cookware","Storage & Organization"]},
  {key:"Home Care & Cleaning", label:"Home Care & Cleaning", hi:"होम केयर और सफ़ाई", icon:"🧹", source:["Home Care & Cleaning","Cleaning Supplies","Household Essentials"]},
  {key:"Pooja Essentials", label:"Pooja Essentials", hi:"पूजा सामग्री", icon:"🪔", source:["Puja & Stationery","Pooja Essentials"]},
  {key:"Electronics & Appliances", label:"Electronics & Appliances", hi:"इलेक्ट्रॉनिक्स और अप्लायंसेज़", icon:"📺", source:["Electronics & Appliances","Electronics","Large Appliances","Small Appliances"]},
  {key:"Mobiles & Accessories", label:"Mobiles & Accessories", hi:"मोबाइल और एक्सेसरीज़", icon:"📱", source:["Small Electronics","Mobile Accessories – Charging & Power","Mobile Accessories – Protection & Grip","Mobile Accessories – Audio","Mobile Accessories – Camera, Stand & Storage","Mobiles & Accessories"]},
  {key:"Fashion & Footwear", label:"Fashion & Footwear", hi:"फैशन और फुटवियर", icon:"👟", source:["Fashion & Lifestyle","Fashion","Men's Clothing","Women's Clothing","Kids Clothing","Footwear"]},
  {key:"Bags & Luggage", label:"Bags & Luggage", hi:"बैग और लगेज", icon:"🎒", source:["Bags & Luggage","Bags"]},
  {key:"Books & Stationery", label:"Books & Stationery", hi:"किताबें और स्टेशनरी", icon:"📚", source:["Books & Stationery","Stationery","Books"]},
  {key:"Furniture & Decor", label:"Furniture & Decor", hi:"फर्नीचर और डेकोर", icon:"🛋️", source:["Furniture & Decor","Furniture","Home Decor"]},
  {key:"Health & Wellness", label:"Health & Wellness", hi:"हेल्थ और वेलनेस", icon:"🩹", source:["Basic OTC & First Aid","Health & Wellness","Personal Hygiene"]},
  {key:"Pet Supplies", label:"Pet Supplies", hi:"पालतू जानवरों का सामान", icon:"🐾", source:["Pet Supplies","Pet Care"]},
  {key:"Electrical", label:"Electrical", hi:"इलेक्ट्रिकल सामान", icon:"💡", source:["Electrical","Electrical – Switches, Sockets & Holders","Electrical – Wiring, Conduit & Boxes","Electrical – Protection & Connection Parts","Electrical – Basic Testing & Fitting Tools"]}
];

function canonicalCategory(raw) {
  const found = categoryGroups.find(group => group.source.includes(raw));
  return found ? found.key : (raw || "Other");
}
function categoryGroupFor(key) {
  return categoryGroups.find(group => group.key === key);
}
function categoryImage(group) {
  const p = products.find(item => group.source.includes(item.originalCategory || item.category) && item.image);
  const categoryPhotos = {
    "Fruits & Vegetables":"https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=500&q=80",
    "Grocery & Staples":"https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=500&q=80",
    "Dairy & Bakery":"https://images.unsplash.com/photo-1550583724-b2692b85b150?auto=format&fit=crop&w=500&q=80",
    "Snacks & Beverages":"https://images.unsplash.com/photo-1621939514649-280e2aa2f3a0?auto=format&fit=crop&w=500&q=80",
    "Personal Care & Beauty":"https://images.unsplash.com/photo-1601049541289-9b1b7bbbfe19?auto=format&fit=crop&w=500&q=80",
    "Home & Kitchen":"https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&w=500&q=80",
    "Electronics & Appliances":"https://images.unsplash.com/photo-1498049794561-7780e7231661?auto=format&fit=crop&w=500&q=80",
    "Fashion & Footwear":"https://images.unsplash.com/photo-1483985988355-763728e1935b?auto=format&fit=crop&w=500&q=80"
  };
  return p ? p.image : (categoryPhotos[group.key] || "https://placehold.co/500x360/f2f6f1/28613d?text=" + encodeURIComponent(group.label));
}

function categoryLabel(cat) {
  const group = categoryGroupFor(cat);
  if (group) return currentLang === "hi" ? group.hi : group.label;
  return currentLang === "hi" ? (categoryHindi[cat] || cat) : cat;
}

/* Categories are grouped and ordered to match the owner's Blinkit reference.
 * Only existing product categories are shown; no products/categories are added here.
 */
let displayCategorySections = [];
const orderedCategorySections = [
  {
    title:"Fresh", hi:"ताज़ा सामान",
    tiles:[
      ["Fresh Vegetables","ताज़ी सब्ज़ियाँ",[],"🥦",["Fresh Vegetables"]],
      ["Fresh Fruits","ताज़े फल",[],"🍎",["Fresh Fruits"]],
      ["Cakes, Rusk & More","केक, रस्क और अन्य",[],"🍰",["Cakes, Rusk & More"]],
      ["Batter & Chutney","बैटर और चटनी",[],"🥣",["Batter & Chutney"]],
      ["Breads & Chapatis","ब्रेड और चपाती",[],"🍞",["Breads & Chapatis"]],
      ["Milk & Milk Products","दूध और दूध से बने उत्पाद",[],"🥛",["Milk & Milk Products"]],
      ["Cheese, Paneer & Tofu","चीज़, पनीर और टोफू",[],"🧀",["Cheese, Paneer & Tofu"]],
      ["Ice Cream & Frozen","आइसक्रीम और फ्रोजन",[],"🍦",["Ice Cream & Frozen"]]
    ]
  },
  {
    title:"Biscuits, Drinks & Packaged Foods", hi:"बिस्किट, ड्रिंक्स और पैकेज्ड फूड",
    tiles:[
      ["Chips & Namkeens","चिप्स और नमकीन",[],"🥨",["Chips & Namkeens"]],
      ["Biscuits & Cookies","बिस्किट और कुकीज़",[],"🍪",["Biscuits & Cookies"]],
      ["Chocolates & Candies","चॉकलेट और कैंडी",[],"🍫",["Chocolates & Candies"]],
      ["Indian Sweets","भारतीय मिठाइयाँ",[],"🍬",["Indian Sweets"]],
      ["Drinks & Juices","ड्रिंक्स और जूस",[],"🧃",["Drinks & Juices"]],
      ["Breakfast Cereals","ब्रेकफास्ट सीरियल्स",[],"🥣",["Breakfast Cereals"]],
      ["Noodles, Pasta & Vermicelli","नूडल्स, पास्ता और सेवई",[],"🍜",["Noodles, Pasta & Vermicelli"]],
      ["Ready To Cook & Eat","रेडी टू कुक और ईट",[],"🍱",["Ready To Cook & Eat"]]
    ]
  }
];
// The owner's 367-item catalogue category names are kept intact in the storefront.
const ownerCatalogueCategories = [
  "Atta, Flour & Sooji", "Baby Care", "Biscuits & Bakery", "Biscuits, Cookies & Bakery",
  "Breakfast & Cereals", "Dairy & Chilled", "Dairy & Refrigerated", "Dry Fruits & Nuts",
  "Home & Kitchen Essentials", "Home Cleaning", "Instant & Ready-to-Cook", "Instant Food",
  "Oil & Ghee", "Oil, Ghee & Vanaspati", "Papad, Fryums & Baking", "Personal Care",
  "Pooja & Daily Needs", "Pulses & Beans", "Pulses & Lentils", "Rice", "Rice & Rice Products",
  "Sauces & Spreads", "Sauces, Spreads & Pickles", "Snacks & Namkeen", "Spices & Masala",
  "Staples & Flour", "Sugar, Salt & Jaggery", "Sugar, Salt & Sweeteners", "Tea & Coffee",
  "Tea, Coffee & Drinks", "Vermicelli & Papad"
];
const ownerCategoryIcons = {
  "Atta, Flour & Sooji":"🌾", "Baby Care":"🍼", "Biscuits & Bakery":"🍪", "Biscuits, Cookies & Bakery":"🥐",
  "Breakfast & Cereals":"🥣", "Dairy & Chilled":"🥛", "Dairy & Refrigerated":"🧀", "Dry Fruits & Nuts":"🥜",
  "Home & Kitchen Essentials":"🏠", "Home Cleaning":"🧹", "Instant & Ready-to-Cook":"🍜", "Instant Food":"🍱",
  "Oil & Ghee":"🫙", "Oil, Ghee & Vanaspati":"🫗", "Papad, Fryums & Baking":"🥨", "Personal Care":"🧴",
  "Pooja & Daily Needs":"🪔", "Pulses & Beans":"🫘", "Pulses & Lentils":"🫘", "Rice":"🍚", "Rice & Rice Products":"🍚",
  "Sauces & Spreads":"🥫", "Sauces, Spreads & Pickles":"🥒", "Snacks & Namkeen":"🍿", "Spices & Masala":"🌶️",
  "Staples & Flour":"🌾", "Sugar, Salt & Jaggery":"🧂", "Sugar, Salt & Sweeteners":"🍯", "Tea & Coffee":"☕",
  "Tea, Coffee & Drinks":"🫖", "Vermicelli & Papad":"🍝"
};
orderedCategorySections.push({
  title:"Your Complete Grocery Catalogue", hi:"आपकी पूरी किराना कैटेगरी सूची",
  tiles: ownerCatalogueCategories.map(category => [category, category, [], ownerCategoryIcons[category] || "🛒", [category], true])
});
function rebuildDisplayCategorySections(){
  const available = new Set(products.map(p=>normalizeCategoryForTile(p.originalCategory||p.category)));
  displayCategorySections = orderedCategorySections.map(section=>({
    title:section.title,
    hi:section.hi,
    tiles:section.tiles.filter(tile=>tile[5] === true || tile[0] === "Oil, Ghee & Masala" || (tile[4]||[]).some(name=>available.has(normalizeCategoryForTile(name))))
  })).filter(section=>section.tiles.length);
}
let selectedDisplayTile = null;
let activeSubcategory = "All";
function normalizeCategoryForTile(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[–—-]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// Category tiles use exact category aliases, never partial word/name matches.
// This prevents "Fruits" from also matching "Dry Fruits".
function tileMatchesProduct(tile, product) {
  const allowed = (tile[4] || []).map(normalizeCategoryForTile);
  const candidates = [product.originalCategory, product.category]
    .map(normalizeCategoryForTile)
    .filter(Boolean);
  return candidates.some(category => allowed.includes(category));
}
const DISPLAY_CATEGORY_PHOTOS = {"Fruits & Vegetables":"./fruits-vegetables.webp", "Atta, Rice & Dal":"./atta-rice-dal.webp", "Oil, Ghee & Masala":"./oil-ghee-masala.webp", "Dairy":"./dairy.webp", "Bakery & Biscuits":"./bakery-biscuits.webp", "Dry Fruits & Cereals":"./dry-fruits-cereals.webp", "Chips & Namkeen":"./chips-namkeen.webp", "Sweets & Chocolates":"./sweets-chocolates.webp", "Drinks & Juices":"./drinks-juices.webp", "Tea, Coffee & Milk Drinks":"./tea-coffee-milk-drinks.webp", "Instant Food":"./instant-food.webp", "Sauces & Spreads":"./sauces-spreads.webp", "Ice Cream":"./ice-cream.webp", "Bath & Body":"./bath-body.webp", "Hair":"./hair.webp", "Skin & Face":"./skin-face.webp", "Feminine Hygiene":"./feminine-hygiene.webp", "Baby Care":"./baby-care.webp", "Sexual Wellness":"./sexual-wellness.webp", "Home & Lifestyle":"./home-lifestyle.webp", "Cleaners & Repellents":"./cleaners-repellents.webp", "Electronics":"./electronics.webp", "Stationery & Games":"./stationery-games.webp"};
function displayTileImage(tile) {
  const normalize = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const remotePhoto = remoteCategoryPhotos.get(normalize(tile[0]));
  return remotePhoto || DISPLAY_CATEGORY_PHOTOS[tile[0]] || "";
}
const SUBCATEGORY_PRESETS = {
  "Atta, Rice & Dal": [
    ["All","सभी",[".*"]], ["Atta","आटा",["atta","aashirvaad","chakki","flour"]],
    ["Rice","चावल",["rice","basmati","sona masoori"]], ["Dal","दाल",["dal","moong","masoor","toor","urad","chana dal"]],
    ["Besan, Sooji & Maida","बेसन, सूजी और मैदा",["besan","sooji","suji","maida"]],
    ["Rajma, Chhole & Others","राजमा, छोले और अन्य",["rajma","chole","chana","lobia"]],
    ["Millet & Other Flours","मिलेट और अन्य आटा",["millet","bajra","jowar","ragi","makki"]],
    ["Organic","ऑर्गेनिक",["organic"]], ["Poha & Daliya","पोहा और दलिया",["poha","daliya","broken wheat"]],
    ["Other Grains","अन्य अनाज",["grain","oats","quinoa","corn"]]
  ],
  "Oil, Ghee & Masala": [["All","सभी",[".*"]],["Oil","तेल",["oil","tel"]],["Desi Ghee","देसी घी",["ghee"]],["Cow Ghee","गाय का घी",["cow ghee"]],["Powdered Spices","पिसे मसाले",["powder","masala","spice"]],["Whole Spices","खड़े मसाले",["whole spice","jeera","cumin","pepper"]],["Salt, Sugar & Jaggery","नमक, चीनी और गुड़",["salt","sugar","jaggery"]]],
  "Dry Fruits & Cereals": [["All","सभी",[".*"]],["Dry Fruits Snacks","ड्राई फ्रूट्स",["almond","badam","cashew","kaju","pista","walnut","raisins","kishmish"]],["Corn Flakes & Kids Cereals","कॉर्न फ्लेक्स और सीरियल्स",["corn flakes","cereal"]],["Muesli & Granola","म्यूसली और ग्रेनोला",["muesli","granola"]],["Oats & Daliya","ओट्स और दलिया",["oats","daliya"]],["Dates","खजूर",["dates","khajur"]],["Seeds","बीज",["seeds","chia","flax"]],["Vermicelli & Poha","सेवई और पोहा",["vermicelli","sevai","poha"]]]
};
function subcategoryDefinitions(tile) {
  const title = tile?.[0] || "";
  if (SUBCATEGORY_PRESETS[title]) return SUBCATEGORY_PRESETS[title];
  const allowed = (tile?.[4] || []).map(normalizeCategoryForTile);
  const rows = products.filter(p => [p.originalCategory,p.category].some(c => allowed.includes(normalizeCategoryForTile(c))));
  const cats = [...new Set(rows.map(p => p.originalCategory || p.category).filter(Boolean))];
  return [["All","सभी",[".*"]], ...cats.map(c => [c,c, ["__category__:"+c]])];
}
function productMatchesSubcategory(product) {
  if (!activeSubcategory || activeSubcategory === "All") return true;
  const defs = selectedDisplayTile ? (() => { const [si,ti] = selectedDisplayTile.replace("display-","").split("-").map(Number); return subcategoryDefinitions(displayCategorySections[si]?.tiles[ti]); })() : [];
  const def = defs.find(x => x[0] === activeSubcategory);
  if (!def) return true;
  const terms = def[2] || [];
  if (terms.some(t => t.startsWith("__category__:"))) return normalizeCategoryForTile(product.originalCategory || product.category) === normalizeCategoryForTile(terms[0].slice(13));
  const text = normalizeSearch([product.name,product.nameHi,product.brand,product.description,product.originalCategory,product.category].filter(Boolean).join(" "));
  return terms.some(term => term === ".*" || text.includes(normalizeSearch(term)));
}
function renderCategorySidebar() {
  const host = document.getElementById("categorySidebar");
  if (!host) return;
  if (!selectedDisplayTile) { host.innerHTML = ""; host.hidden = true; return; }
  const [si,ti] = selectedDisplayTile.replace("display-","").split("-").map(Number);
  const tile = displayCategorySections[si]?.tiles[ti];
  if (!tile) { host.hidden = true; return; }
  host.hidden = false;
  const defs = subcategoryDefinitions(tile);
  host.innerHTML = defs.map((item,i) => `<button type="button" class="category-side-item ${activeSubcategory===item[0]?"active":""}" data-subcategory="${escapeHTML(item[0])}"><span class="category-side-photo">${i===0?"▦":"◉"}</span><span>${escapeHTML(currentLang==="hi"?(item[1]||item[0]):item[0])}</span></button>`).join("");
  host.querySelectorAll("[data-subcategory]").forEach(btn => btn.addEventListener("click",()=>{ activeSubcategory=btn.dataset.subcategory; renderCategorySidebar(); renderProducts(); }));
}

function buildCategoryTiles() {
  rebuildDisplayCategorySections();
  const host = $("#categoryGrid");
  host.innerHTML = `<button class="category-tile category-all ${activeCategory === "All" ? "active" : ""}" data-category="All"><span>🛍️</span><b>${tr("सभी सामान","All")}</b></button>` + displayCategorySections.map((section, si) => `
    <section class="category-display-section">
      <h3>${currentLang === "hi" ? section.hi : section.title}</h3>
      <div class="category-display-grid">${section.tiles.map((tile, ti) => {
        const key = `display-${si}-${ti}`, image = displayTileImage(tile);
        return `<button class="category-tile category-photo-tile ${selectedDisplayTile === key ? "active" : ""}" data-display-tile="${key}" data-category="${key}">
          <span class="category-display-image">${image ? `<img loading="lazy" src="${escapeHTML(image)}" alt="">` : tile[3]}</span>
          <b>${currentLang === "hi" ? tile[1] : tile[0]}</b>
        </button>`;
      }).join("")}</div>
    </section>`).join("");
  host.querySelectorAll(".category-tile").forEach(button => button.addEventListener("click", () => {
    const key = button.dataset.displayTile;
    selectedDisplayTile = key || null;
    activeCategory = key || "All";
    activeSubcategory = "All";
    buildCategoryTiles();
    renderCategorySidebar();
    renderProducts();
    if (key) document.querySelector(".products-section")?.scrollIntoView({behavior:"smooth"});
  }));
}

/* OWNER'S FRUIT & VEGETABLE UNIT RULES */
function produceUnitDefaults(nameEn, nameHi, category) {
  const categoryText = String(category || "").toLowerCase();
  const isProduce = /fruit|vegetable|फल|सब्ज/.test(categoryText);
  if (!isProduce) return null;

  const name = `${nameEn || ""} ${nameHi || ""}`.toLowerCase();
  const isKnownFruit = /apple|सेब|banana|केला|mango|आम|grape|अंगूर|orange|संतरा|papaya|पपीता|watermelon|तरबूज|pomegranate|अनार|guava|अमरूद|chikoo|sapota|चीकू|dates|खजूर|custard apple|सीताफल|pineapple|अनानास|pear|नाशपाती|kiwi|कीवी|coconut|नारियल/.test(name);
  const isFruitCategory = /fruit|फल/.test(categoryText) && !/vegetable|सब्ज/.test(categoryText);
  const fallbackImage = (isFruitCategory || isKnownFruit)
    ? "./fruits-shared.jpg"
    : "./vegetables-shared.jpg";
  const isCoconut = /(^|[^a-z])coconut([^a-z]|$)|नारियल|નાળિયેર/.test(name);

  // Coconut alone is sold per piece.
  if (isCoconut) {
    return {
      sellingType: "piece",
      baseUnitGrams: 1,
      unit: "PC",
      packSize: "",
      fallbackImage
    };
  }

  const isVegetable = /vegetable|सब्ज/.test(categoryText);
  const isPotatoOnionTomato = isVegetable &&
    /potato|aloo|आलू|બટાકા|onion|pyaz|प्याज|ડુંગળી|tomato|tamatar|टमाटर|ટામેટા/.test(name);
  const is250g =
    /ginger|adrak|अदरक|આદુ|lemon|nimbu|nimboo|limbu|नींबू|લીંબુ|garlic|lahsun|लहसुन|લસણ/.test(name);

  const baseUnitGrams = isPotatoOnionTomato ? 1000 : is250g ? 250 : 500;
  return {
    sellingType: "weight",
    baseUnitGrams,
    unit: baseUnitGrams >= 1000 ? "KG" : "GM",
    // Keep loose produce on the weight selector; don't let an old "PC"
    // pack_size hide the selected gram/kg unit in the product card.
    packSize: "",
    fallbackImage
  };
}

/* WEIGHT AND PRICE */
function isWeightProduct(p) {
  return p.sellingType === "weight";
}
function isVolumeProduct(p) {
  return p.sellingType === "volume";
}
function isMeasuredProduct(p) {
  return isWeightProduct(p) || isVolumeProduct(p);
}

function productRule(p) {
  const name = `${p.name || ""} ${p.nameHi || ""}`.toLowerCase();
  const isFruit = /fruit|फल|apple|banana|mango|grape|orange|papaya|watermelon|pomegranate|guava|अनार|सेब|केला|आम/.test(`${p.category || ""} ${name}`);
  const categoryText = `${p.originalCategory || ""} ${p.category || ""}`.toLowerCase();
  const isVegetable = /vegetable|सब्ज/.test(categoryText);
  const isPotatoOnionTomato = isVegetable &&
    /potato|aloo|आलू|બટાકા|onion|pyaz|प्याज|ડુંગળી|tomato|tamatar|टमाटर|ટામેટા/.test(name);
  const is250g = /ginger|adrak|अदरक|આદુ|lemon|nimbu|nimboo|limbu|नींबू|લીંબુ|garlic|lahsun|लहसुन|લસણ/.test(name);
  return { isFruit, isPotatoOnionTomato, is250g };
}
function packOptions(p) {
  const rule = productRule(p);
  if (rule.isPotatoOnionTomato) return [1000, 5000, 10000];
  if (rule.is250g) return [250, 500, 1000, 2000];
  return [500, 1000, 2000, 5000];
}
function minimumPackGrams(p) {
  const rule = productRule(p);
  return rule.isPotatoOnionTomato ? 1000 : rule.is250g ? 250 : 500;
}
function bulkDiscountRate(p, grams) {
  return productRule(p).isPotatoOnionTomato
    ? (grams >= 10000 ? 0.10 : grams >= 5000 ? 0.05 : 0)
    : 0;
}

function packLabel(g) {
  return g >= 1000 ? (g / 1000) + " kg" : g + " gm";
}
function volumeOptions() {
  return [500, 1000, 2000, 5000];
}
function volumeLabel(ml) {
  return ml >= 1000 ? (ml / 1000) + " L" : ml + " ml";
}
function getVolumePrice(p, ml) {
  const base = Number(p.price);
  if (!Number.isFinite(base) || base <= 0) return null;
  const baseMl = Number(p.baseUnitMl) || 1000;
  return Math.round((base * ml / baseMl + Number.EPSILON) * 100) / 100;
}
function getMeasuredPrice(p, amount) {
  return isVolumeProduct(p) ? getVolumePrice(p, amount) : getPackPrice(p, amount);
}
function measuredOptions(p) {
  return isVolumeProduct(p) ? volumeOptions() : packOptions(p);
}
function measuredLabel(p, amount) {
  return isVolumeProduct(p) ? volumeLabel(amount) : packLabel(amount);
}

function getPackPrice(p, grams, applyDiscount = true) {
  const base = Number(p.price);
  if (!Number.isFinite(base) || base <= 0) return null;
  const baseGrams = Number(p.baseUnitGrams) || 1000;
  let value = base * grams / baseGrams;
  if (applyDiscount) value *= (1 - bulkDiscountRate(p, grams));
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function productOrderReady(p, amount = 0) {
  // Store rule: a valid admin-entered price makes an item purchasable.
  // Product photos and stock counters do not block checkout; missing prices do.
  if (!p) return false;
  const price = isMeasuredProduct(p)
    ? getMeasuredPrice(p, amount || (isVolumeProduct(p) ? Number(p.baseUnitMl) || 1000 : minimumPackGrams(p)))
    : Number(p.price);
  return Number.isFinite(Number(price)) && Number(price) > 0;
}


/* JIOMART-STYLE HOME FEED: category-wise horizontal product rails */
function renderHomeFeed() {
  const host = document.getElementById("homeFeed");
  if (!host) return;
  const sections = [
    ["Fresh Vegetables", "ताज़ी सब्ज़ियाँ"],
    ["Fresh Fruits", "ताज़े फल"],
    ["Cakes, Rusk & More", "केक, रस्क और अन्य"],
    ["Batter & Chutney", "बैटर और चटनी"],
    ["Breads & Chapatis", "ब्रेड और चपाती"],
    ["Milk & Milk Products", "दूध और दूध से बने उत्पाद"],
    ["Cheese, Paneer & Tofu", "चीज़, पनीर और टोफू"],
    ["Ice Cream & Frozen", "आइसक्रीम और फ्रोजन"],
    ["Chips & Namkeens", "चिप्स और नमकीन"],
    ["Biscuits & Cookies", "बिस्किट और कुकीज़"],
    ["Chocolates & Candies", "चॉकलेट और कैंडी"],
    ["Indian Sweets", "भारतीय मिठाइयाँ"],
    ["Drinks & Juices", "ड्रिंक्स और जूस"],
    ["Breakfast Cereals", "ब्रेकफास्ट सीरियल्स"],
    ["Noodles, Pasta & Vermicelli", "नूडल्स, पास्ता और सेवई"],
    ["Ready To Cook & Eat", "रेडी टू कुक और ईट"]
  ];
  const norm = value => String(value || "").trim().toLocaleLowerCase("en");
  host.innerHTML = sections.map(([category, hindi], index) => {
    const items = products.filter(p => norm(p.originalCategory || p.category) === norm(category)).slice(0, 10);
    if (!items.length) return "";
    const heading = currentLang === "hi" ? `आपके लिए ${hindi}` : `Top Picks For ${category}`;
    const cards = items.map(p => {
      const name = currentLang === "hi" ? (p.nameHi || p.name) : p.name;
      const pack = p.packSize || p.unit || "";
      const ready = productOrderReady(p, 0);
      const img = p.image ? `<img loading="lazy" src="${escapeHTML(p.image)}" alt="${escapeHTML(name)}" onerror="this.remove()">` : `<span class="home-photo-placeholder">${/fruit/i.test(category) ? "🍎" : /vegetable/i.test(category) ? "🥦" : "🛒"}</span>`;
      return `<article class="home-pick-card">
        <div class="home-pick-image">${img}</div>
        <div class="home-pick-info">
          ${p.brand ? `<small class="home-pick-brand">${escapeHTML(p.brand)}</small>` : ""}
          <h3>${escapeHTML(name)}</h3>
          ${pack ? `<span class="home-pick-pack">${escapeHTML(pack)}</span>` : ""}
          <button class="home-pick-add" type="button" ${ready ? `onclick="addToCart('${String(p.id).replace(/'/g,"\'")}')"` : "disabled"}>${ready ? (currentLang === "hi" ? "जोड़ें" : "ADD") : (currentLang === "hi" ? "जल्द उपलब्ध" : "ADD")}</button>
        </div>
      </article>`;
    }).join("");
    return `<section class="home-pick-section" id="home-pick-${index}">
      <div class="home-pick-heading"><h2>${escapeHTML(heading)}</h2><button type="button" data-home-viewall="${escapeHTML(category)}">${currentLang === "hi" ? "सभी देखें" : "View all"} →</button></div>
      <div class="home-pick-rail">${cards}</div>
    </section>`;
  }).join("");
  host.querySelectorAll("[data-home-viewall]").forEach(button => button.addEventListener("click", () => {
    const category = button.dataset.homeViewall;
    activeCategory = category;
    selectedDisplayTile = null;
    activeSubcategory = "All";
    const search = document.getElementById("searchInput"); if (search) search.value = "";
    renderProducts();
    document.getElementById("products")?.scrollIntoView({behavior:"smooth"});
  }));
}

/* SHOW PRODUCTS */
function renderProducts() {
  if (!products.length) {
    $("#productHeading").textContent = tr("Popular Items", "Popular Items");
    $("#resultCount").textContent = "0 " + tr("सामान", "items");
    $("#productGrid").innerHTML =
      "<p>अभी कोई सामान उपलब्ध नहीं है।</p>";
    return;
  }

  const q = $("#searchInput").value.trim();
  const normalizeSearch = value => String(value || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  // Common Hindi/English and regional spellings. Aliases improve discovery;
  // they do not create or add products that are absent from the catalogue.
  const searchAliases = [
    // Vegetables: English, common Roman Hindi, Hindi and Gujarati names.
    ["potato", "aloo", "alu", "आलू", "બટાકા"],
    ["onion", "pyaz", "pyaaz", "kanda", "कांदा", "प्याज", "ડુંગળી"],
    ["tomato", "tamatar", "टमाटर", "ટામેટા"],
    ["lemon", "nimbu", "nimboo", "limbu", "limon", "नींबू", "નિંબુ", "લીંબુ"],
    ["ginger", "adrak", "अदरक", "આદુ"],
    ["garlic", "lahsun", "lehsun", "लहसुन", "લસણ"],
    ["coriander", "dhaniya", "dhania", "cilantro", "धनिया", "કોથમીર"],
    ["cucumber", "kheera", "khira", "kakdi", "खीरा", "કાકડી"],
    ["bottle", "lauki", "ghiya", "dudhi", "लौकी", "દૂધી"],
    ["bottle gourd", "lauki", "ghiya", "dudhi", "लौकी", "દૂધી"],
    ["brinjal", "baingan", "बैंगन", "રીંગણ"],
    ["okra", "bhindi", "bhendi", "lady finger", "भिंडी", "ભીંડા"],
    ["lady finger", "okra", "bhindi", "भिंडी", "ભીંડા"],
    ["chilli", "chili", "green chilli", "mirchi", "हरी मिर्च", "मिर्च", "મરચાં"],
    ["cauliflower", "phool gobhi", "gobhi", "फूलगोभी", "ફૂલકોબી"],
    ["cabbage", "patta gobhi", "पत्तागोभी", "કોબી"],
    ["spinach", "palak", "पालक", "પાલક"],
    ["fenugreek", "methi", "मेथी", "મેથી"],
    ["mint", "pudina", "पुदीना", "ફુદીનો"],
    ["carrot", "gajar", "गाजर", "ગાજર"],
    ["radish", "mooli", "मूली", "મૂળા"],
    ["beetroot", "chukandar", "चुकंदर", "બીટ"],
    ["capsicum", "shimla mirch", "शिमला मिर्च", "સિમલા મરચાં"],
    ["peas", "matar", "मटर", "વટાણા"],
    ["green peas", "hari matar", "हरी मटर", "લીલા વટાણા"],
    ["pumpkin", "kaddu", "कद्दू", "કોળું"],
    ["bitter gourd", "karela", "करेला", "કારેલા"],
    ["ridge gourd", "turai", "तुरई", "તુરીયા"],
    ["snake gourd", "padval", "पडवल", "પડવળ"],
    ["cluster beans", "gawar", "ग्वार", "ગુવાર"],
    ["french beans", "beans", "फ्रेंच बीन्स", "ફણસી"],
    ["sweet potato", "shakarkand", "शकरकंद", "શક્કરિયા"],
    ["yam", "suran", "जिमीकंद", "સુરણ"],
    ["drumstick", "sahjan", "सहजन", "સરગવો"],
    ["raw banana", "kachcha kela", "कच्चा केला", "કાચું કેળું"],
    ["sweet corn", " मकई", "मक्का", "મકાઈ"],

    // Fruits: English, common Roman Hindi, Hindi and Gujarati names.
    ["banana", "kela", "केला", "કેળા"],
    ["apple", "seb", "सेब", "સફરજન"],
    ["mango", "aam", "आम", "કેરી"],
    ["orange", "santra", "santara", "संतरा", "નારંગી"],
    ["sweet lime", "mosambi", "मौसंबी", "મોસંબી"],
    ["grapes", "angoor", "अंगूर", "દ્રાક્ષ"],
    ["pomegranate", "anar", "anaar", "अनार", "દાડમ"],
    ["watermelon", "tarbooz", "tarbuj", "तरबूज", "તરબૂચ"],
    ["muskmelon", "kharbuja", "खरबूजा", "ટેટી"],
    ["papaya", "papita", "पपीता", "પપૈયું"],
    ["guava", "amrood", "अमरूद", "જામફળ"],
    ["chikoo", "sapota", "चीकू", "ચીકુ"],
    ["custard apple", "sitaphal", "sita phal", "सीताफल", "શરીફો"],
    ["pineapple", "ananas", "अनानास", "અનાનસ"],
    ["coconut", "nariyal", "नारियल", "નાળિયેર"],
    ["dates", "khajoor", "khajur", "खजूर", "ખજૂર"],
    ["pear", "nashpati", "नाशपाती", "નાશપતી"],
    ["kiwi", "कीवी", "કિવી"],
    ["strawberry", " स्ट्रॉबेरी", "स्ट्रॉबेरी", "સ્ટ્રોબેરી"],
    ["dragon fruit", "ड्रैगन फ्रूट", "ડ્રેગન ફ્રૂટ"],
    ["plum", "aloo bukhara", "आलूबुखारा", "આલુબુખારા"],
    ["fig", "anjeer", "अंजीर", "અંજીર"],
    ["litchi", "lychee", "lichi", "लीची", "લીચી"],
    ["jackfruit", "kathal", "कटहल", "ફણસ"],
    ["amla", "आंवला", "આમળા"]
  ];
  const expandedSearchTokens = query => {
    let normalizedQuery = normalizeSearch(query);
    // Convert multi-word local names (e.g. "lady finger", "bottle gourd",
    // "shimla mirch") to their canonical search term before splitting.
    searchAliases.forEach(group => {
      const canonical = normalizeSearch(group[0]);
      group
        .map(normalizeSearch)
        .filter(alias => alias.includes(" "))
        .sort((a, b) => b.length - a.length)
        .forEach(alias => {
          normalizedQuery = normalizedQuery.split(alias).join(canonical);
        });
    });
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    return tokens.map(token => {
      const group = searchAliases.find(items =>
        items.some(alias => normalizeSearch(alias) === token)
      );
      return group ? group.map(normalizeSearch) : [token];
    });
  };
  const tokenGroups = expandedSearchTokens(q);

  const list = products.filter(p => {
    const categoryMatches = activeCategory === "All" ||
      (selectedDisplayTile ? (() => { const [si,ti] = selectedDisplayTile.replace("display-","").split("-").map(Number); const tile = displayCategorySections[si]?.tiles[ti]; return tile ? tileMatchesProduct(tile, p) : false; })() : p.category === activeCategory);
    const searchableText = normalizeSearch([
      p.name, p.nameHi, p.brand, p.packSize, p.unit,
      p.category, p.originalCategory, p.description,
      p.descriptionEn, p.productDetails, p.sellingType
    ].filter(Boolean).join(" "));
    const searchMatches = !tokenGroups.length || tokenGroups.every(group =>
      group.some(token => searchableText.includes(token))
    );
    return categoryMatches && productMatchesSubcategory(p) && searchMatches;
  });

  // In All Products, keep the storefront's existing category sequence:
  // Fruits & Vegetables first, then grocery staples and all remaining categories
  // in the exact order already shown in the category sections. Preserve
  // the original order of products within each category.
  const displayTileOrder = displayCategorySections.flatMap(section => section.tiles);
  const orderedList = activeCategory === "All"
    ? list.map((product, index) => ({
        product,
        index,
        rank: displayTileOrder.findIndex(tile => tileMatchesProduct(tile, product))
      })).sort((a, b) => {
        const rankA = a.rank < 0 ? displayTileOrder.length : a.rank;
        const rankB = b.rank < 0 ? displayTileOrder.length : b.rank;
        return rankA - rankB || a.index - b.index;
      }).map(item => item.product)
    : list;

  // Pin the two requested Amul milk lines to the top of the Dairy tile.
  const selectedTile = selectedDisplayTile
    ? (() => { const [si, ti] = selectedDisplayTile.replace("display-", "").split("-").map(Number); return displayCategorySections[si]?.tiles[ti]; })()
    : null;
  const isDairyTile = selectedTile && /^(dairy|dairy & bread|dairy & bakery)$/i.test(selectedTile[0]);
  if (isDairyTile) {
    const dairyPriority = product => {
      const name = String(product.name || "").toLowerCase();
      if (/^amul gold milk\b/.test(name)) return 0;
      if (/^amul taaza milk\b/.test(name)) return 1;
      return 2;
    };
    orderedList.sort((a, b) => dairyPriority(a) - dairyPriority(b));
  }

  $("#productHeading").textContent =
    activeCategory === "All" ? tr("All Products", "All Products") :
    (selectedDisplayTile ? (() => { const [si,ti] = selectedDisplayTile.replace("display-","").split("-").map(Number); const tile = displayCategorySections[si]?.tiles[ti]; return tile ? (currentLang === "hi" ? tile[1] : tile[0]) : tr("All Products","All Products"); })() : categoryLabel(activeCategory));

  $("#resultCount").textContent =
    list.length + " " + tr("सामान", "items");

  $("#productGrid").innerHTML = orderedList.map(p => {
    const packSku = Boolean(p.packSize);
    const measured = isMeasuredProduct(p) && !packSku;
    const defaultPack = measured
      ? (isVolumeProduct(p) ? Number(p.baseUnitMl || 1000) : minimumPackGrams(p))
      : 0;

    const image = p.image || "";

    return `
      <article class="product-card">
        <div class="product-image">
          ${image
            ? `<img loading="lazy" src="${escapeHTML(image)}" alt="${escapeHTML(p.name)}" onerror="this.style.display='none';this.nextElementSibling.hidden=false"><div class="photo-placeholder" hidden><span>🛍️</span><small>${tr("सही फोटो जल्द आएगी", "Correct photo coming soon")}</small></div>`
            : `<div class="photo-placeholder"><span>🛍️</span><small>${tr("सही फोटो जल्द आएगी", "Correct photo coming soon")}</small></div>`}
        </div>

        <div class="product-info">
          <div class="product-category">${escapeHTML(categoryLabel(p.category))}</div>
          ${p.brand ? `<div class="brand-name">${escapeHTML(p.brand)}</div>` : ""}

          <h3>${escapeHTML(currentLang === "hi" ? (p.nameHi || p.name) : p.name)}</h3>

          <p>${escapeHTML(cleanDescription(p.productDetails || (currentLang === "hi" ? p.description : p.descriptionEn)))}</p>
          ${productRule(p).isPotatoOnionTomato ? `<p class="bulk-offer">${tr("5 KG खरीदने पर 5% OFF • 10 KG खरीदने पर 10% OFF", "5 KG: 5% OFF • 10 KG: 10% OFF")}</p>` : ""}
          ${
            packSku
              ? `<div class="pack-size-badge">${escapeHTML(p.packSize)}</div>`
              : measured
              ? `<label class="pack-label">
                  ${isVolumeProduct(p) ? tr("मात्रा चुनें", "Choose volume") : tr("वजन चुनें", "Choose weight")}
                  <select class="pack-select" id="pack-${p.id}">
                    ${measuredOptions(p).map(g => `
                      <option value="${g}" ${g === defaultPack ? "selected" : ""}>
                        ${measuredLabel(p, g)}
                      </option>
                    `).join("")}
                  </select>
                </label>`
              : `<small class="unit-note">${tr("प्रति नग (PC)", "Per piece (PC)")}</small>`
          }

          <div class="product-bottom">
            <span class="price-tag ${productOrderReady(p, defaultPack) ? "" : "price-pending"}" id="price-${p.id}">
              ${productOrderReady(p, defaultPack) ? productPriceText(p, defaultPack) : ""}
            </span>
            ${productOrderReady(p, defaultPack)
              ? `<button class="add-btn" onclick="addToCart('${p.id}')">${tr("＋ Cart में जोड़ें", "＋ Add to Cart")}</button>`
              : `<button class="add-btn unavailable-btn" type="button" disabled aria-disabled="true" title="${tr("कीमत जोड़ने के बाद उपलब्ध होगा", "Available after price is entered")}">${tr("ADD", "ADD")}</button>`}
          </div>
        </div>
      </article>
    `;
  }).join("") || "<p>इस खोज में कोई सामान नहीं मिला।</p>";

  list.filter(isMeasuredProduct).forEach(p => {
    const el = $("#pack-" + p.id);
    if (el) {
      el.addEventListener("change", () => {
        const card = el.closest(".product-info");
        const button = card?.querySelector(".add-btn");
        const product = products.find(item => item.id === el.id.replace("pack-", ""));
        const amount = Number(el.value);
        const ready = productOrderReady(product, amount);
        const priceTag = card?.querySelector(".price-tag");
        if (priceTag && product) {
          priceTag.textContent = ready ? productPriceText(product, amount) : tr("अभी उपलब्ध नहीं", "Currently unavailable");
          priceTag.classList.toggle("price-pending", !ready);
        }
        if (button && product) {
          const canBuy = productOrderReady(product, amount);
          button.textContent = canBuy ? tr("＋ Cart में जोड़ें", "＋ Add to Cart") : tr("ADD", "ADD");
          button.disabled = !canBuy;
          button.setAttribute("aria-disabled", String(!canBuy));
          button.classList.toggle("unavailable-btn", !canBuy);
          button.onclick = canBuy ? (event) => { event.preventDefault(); event.stopPropagation(); addToCart(product.id); } : null;
        }
      });
    }
  });
}

/* CART */
function addToCart(id) {
  const p = products.find(x => String(x.id) === String(id));
  if (!p) return false;
  const amount = isMeasuredProduct(p)
    ? Number($("#pack-" + id)?.value || (isVolumeProduct(p) ? p.baseUnitMl : minimumPackGrams(p)))
    : 0;
  const key = id + (amount ? "|" + amount : "");
  cart[key] = (cart[key] || 0) + 1;
  // Update only the cart badge/total; never open checkout or scroll the page.
  renderCart();
  return false;
}
function changeQty(key, d) {
  cart[key] = (cart[key] || 0) + d;
  if (cart[key] <= 0) delete cart[key];
  renderCart();
}

function cartEntries() {
  return Object.entries(cart).map(([key, qty]) => {
    const [id, g] = key.split("|");

    return {
      p: products.find(x => x.id === id),
      qty,
      grams: Number(g) || 0,
      key
    };
  }).filter(x => x.p && productOrderReady(x.p, x.grams));
}

function renderJioMartHomePanels() {
  const cartHost = document.getElementById("jmCartPreview");
  const buyHost = document.getElementById("buyAgainContent");
  const countHost = document.getElementById("jmCartItemCount");
  const totalHost = document.getElementById("jmCartPreviewTotal");
  if (cartHost) {
    const rows = cartEntries();
    const totals = cartTotals(rows);
    const count = rows.reduce((sum, item) => sum + item.qty, 0);
    if (countHost) countHost.textContent = `${count} ${tr("सामान", "items")}`;
    if (totalHost) totalHost.textContent = count ? (totals.grandTotal == null ? tr("MRP बाकी", "MRP pending") : money(totals.grandTotal)) : "₹0";
    cartHost.innerHTML = rows.length ? rows.slice(0, 3).map(({p,qty,grams}) => `
      <div class="jm-mini-cart-row">
        <div class="jm-mini-cart-photo">${p.image ? `<img src="${escapeHTML(p.image)}" alt="" onerror="this.remove()">` : "🛍️"}</div>
        <div class="jm-mini-cart-name"><b>${escapeHTML(currentLang === "hi" ? (p.nameHi || p.name) : p.name)}</b><small>${grams ? measuredLabel(p,grams) : escapeHTML(p.packSize || "1 PC")} · Qty ${qty}</small></div>
        <strong>${cartUnitPrice({p,grams}) == null ? tr("MRP", "MRP") : money(cartUnitPrice({p,grams}) * qty)}</strong>
      </div>`).join("") + (rows.length > 3 ? `<small class="jm-more-items">+ ${rows.length-3} ${tr("और सामान", "more items")}</small>` : "") : `<div class="jm-panel-empty"><span>🛒</span><b>${tr("आपका Cart खाली है", "Your cart is empty")}</b><small>${tr("सामान जोड़ें, वह यहाँ दिखाई देगा।", "Add products and they will appear here.")}</small></div>`;
  }
  if (buyHost) {
    const seen = new Set();
    const orderItems = getTrackedOrders().flatMap(order => Array.isArray(order.items) ? order.items : []);
    const bought = [];
    for (const item of orderItems) {
      const product = products.find(p => String(p.id) === String(item.product_id)) || products.find(p => normalizeSearch(p.name) === normalizeSearch(item.product_name || item.name));
      if (!product || seen.has(String(product.id))) continue;
      seen.add(String(product.id));
      bought.push(product);
      if (bought.length >= 4) break;
    }
    buyHost.innerHTML = bought.length ? bought.map(p => {
      const name = currentLang === "hi" ? (p.nameHi || p.name) : p.name;
      return `<div class="jm-buyagain-row">
        <div class="jm-buyagain-photo">${p.image ? `<img src="${escapeHTML(p.image)}" alt="" onerror="this.remove()">` : "🛒"}</div>
        <div class="jm-buyagain-name"><b>${escapeHTML(name)}</b><small>${escapeHTML(p.packSize || p.unit || "")}</small><strong>${productOrderReady(p,0) ? productPriceText(p,0) : tr("MRP बाकी", "MRP pending")}</strong></div>
        <button type="button" class="jm-buyagain-add" data-buy-again-product="${escapeHTML(p.id)}" ${productOrderReady(p,0) ? "" : "disabled"}>ADD</button>
      </div>`;
    }).join("") : `<div class="jm-panel-empty"><span>↻</span><b>${tr("आपकी पिछली खरीदारी यहाँ दिखेगी", "Your past purchases will appear here")}</b><small>${tr("पहला ऑर्डर करने के बाद पसंदीदा सामान एक टैप में दोबारा मँगाएँ।", "After your first order, reorder favourites in one tap.")}</small></div>`;
    buyHost.querySelectorAll("[data-buy-again-product]").forEach(button => button.addEventListener("click", () => addToCart(button.dataset.buyAgainProduct)));
  }
}

function renderCart() {
  const rows = cartEntries();
  const count = rows.reduce((sum, item) => sum + item.qty, 0);

  $("#cartCount").textContent = count;
  $("#cartSubtitle").textContent = count + " " + tr("सामान", "items");
  const cartTotalBadge = $("#cartTotal");
  if (cartTotalBadge) {
    const pricedForHeader = rows;
    const totalsForHeader = cartTotals(pricedForHeader);
    cartTotalBadge.textContent = !count ? "₹0" :
      (pricedForHeader.length ? money(totalsForHeader.grandTotal) : tr("MRP", "MRP"));
  }

  const pricedRowsForDisplay = rows;
  $("#cartItems").innerHTML = rows.length
    ? (pricedRowsForDisplay.length ? `<h3 class="cart-section-title">${tr("Order करने के लिए तैयार सामान", "Ready to order")}</h3>` : "")
      + pricedRowsForDisplay.map(({p, qty, grams, key}) => `
        <div class="cart-row">
          ${p.image ? `<img src="${escapeHTML(p.image)}" alt="" onerror="this.style.display='none';this.nextElementSibling.hidden=false"><div class="cart-image-placeholder" hidden>🛍️</div>` : `<div class="cart-image-placeholder">🛍️</div>`}
          <div class="item-name">
            ${escapeHTML(currentLang === "hi" ? (p.nameHi || p.name) : p.name)}
            <small>${grams ? measuredLabel(p, grams) : (p.packSize || "1 PC")} · ${money(cartUnitPrice({p, grams}) * qty)}</small>
          </div>
          <div class="qty">
            <button onclick="changeQty('${key}',-1)" aria-label="Decrease quantity">−</button>
            <b>${qty}</b>
            <button onclick="changeQty('${key}',1)" aria-label="Increase quantity">+</button>
          </div>
        </div>
      `).join("")
    : `
      <div class="empty-cart">
        🛒
        <h3>${tr("आपका Cart खाली है", "Your cart is empty")}</h3>
        <p>${tr("अपनी पसंद का सामान जोड़ें।", "Add items you like to your cart.")}</p>
      </div>
    `;

  const pricedRows = rows;
  const totals = cartTotals(pricedRows);
  const summary = $("#billSummary");
  if (summary) {
    summary.innerHTML = pricedRows.length ? `
      <div class="summary-line"><span>${tr("कीमत वाले सामान", "Priced Products")}</span><b>${money(totals.subtotal)}</b></div>
      <div class="summary-line"><span>${tr("डिलीवरी चार्ज", "Delivery Charge")}</span><b>${money(totals.deliveryCharge)}</b></div>
      ${totals.handlingCharge ? `<div class="summary-line"><span>${tr("हैंडलिंग चार्ज", "Handling Charge")}</span><b>${money(totals.handlingCharge)}</b></div>` : ""}
      ${totals.smallCartCharge ? `<div class="summary-line"><span>${tr("स्मॉल कार्ट चार्ज", "Small Cart Charge")}</span><b>${money(totals.smallCartCharge)}</b></div>` : ""}
      ${totals.nightCharge ? `<div class="summary-line"><span>${tr("रात का अतिरिक्त चार्ज", "Night Charge")}</span><b>${money(totals.nightCharge)}</b></div>` : ""}
      <div class="summary-line total"><span>${tr("कुल रकम (कीमत वाले सामान)", "Total (priced items)")}</span><b>${money(totals.grandTotal)}</b></div>
      
    ` : `<p class="fee-note">${tr("आपका Cart खाली है। केवल उपलब्ध और कीमत वाले सामान ही खरीदे जा सकते हैं।", "Your cart is empty. Only available products with a listed price can be purchased.")}</p>`;
  }
  const nightNote = $("#nightChargeNote");
  if (nightNote) nightNote.textContent = totals.nightCharge ? tr("रात 9 बजे से सुबह 7 बजे तक ₹30 अतिरिक्त चार्ज लागू है।", "₹30 night charge applies from 9 PM to 7 AM.") : tr("सुबह 7 बजे से रात 9 बजे तक Night Charge नहीं है।", "No night charge from 7 AM to 9 PM.");
  const payButton = $("#payWithUpi");
  if (payButton) payButton.disabled = !acceptingOrders || !acceptingUPI || !pricedRows.length;
  const sendButton = $("#placeOrder");
  if (sendButton) {
    sendButton.disabled = !acceptingOrders || !pricedRows.length;
    sendButton.textContent = !acceptingOrders
      ? tr("अभी ऑर्डर बंद हैं", "Orders temporarily unavailable")
      : tr("PLACE ORDER", "PLACE ORDER");
  }
  renderJioMartHomePanels();
}

function openAccountDetails() {
  // Customer details are collected at checkout; this button opens that section.
  $("#cartDrawer").classList.add("open");
  $("#drawerBackdrop").classList.add("open");
  window.setTimeout(() => $("#customerName")?.focus(), 180);
}

function closeCart() {
  $("#cartDrawer").classList.remove("open");
  $("#drawerBackdrop").classList.remove("open");
}

/* CUSTOMER ORDER TRACKING */
const ORDER_TRACKING_STORAGE_KEY = "indraMartTrackedOrdersV1";
const orderTrackingChannels = new Map();

function getTrackedOrders() {
  try {
    const rows = JSON.parse(localStorage.getItem(ORDER_TRACKING_STORAGE_KEY) || "[]");
    return Array.isArray(rows) ? rows : [];
  } catch (_) { return []; }
}

function saveTrackedOrders(rows) {
  localStorage.setItem(ORDER_TRACKING_STORAGE_KEY, JSON.stringify(rows.slice(0, 12)));
}

function statusTitle(status) {
  return ({
    pending: "Order Placed / ऑर्डर मिल गया",
    confirmed: "Order Confirmed / ऑर्डर स्वीकार हुआ",
    packing: "Packing / सामान पैक हो रहा है",
    preparing: "Packing / सामान पैक हो रहा है",
    out_for_delivery: "Out for Delivery / डिलीवरी के लिए निकल गया",
    delivered: "Delivered / सामान पहुँचा दिया गया",
    cancelled: "Order Cancelled / ऑर्डर रद्द"
  })[status] || "Order Placed / ऑर्डर मिल गया";
}

function renderMyOrders() {
  const host = $("#myOrdersList");
  if (!host) return;
  const orders = getTrackedOrders();
  if (!orders.length) {
    host.innerHTML = '<p class="tracking-empty">अभी कोई ऑर्डर नहीं है। आपका अगला ऑर्डर यहाँ दिखाई देगा।</p>';
    return;
  }
  const steps = ["pending", "confirmed", "packing", "out_for_delivery", "delivered"];
  host.innerHTML = orders.map(o => {
    const status = o.status || "pending";
    const index = steps.indexOf(status === "preparing" ? "packing" : status);
    const safeIndex = status === "cancelled" ? -1 : Math.max(0, index);
    const itemLines = (o.items || []).map(i => `<li>${escapeHTML(i.name || i.product_name || "Item")} × ${Number(i.quantity || 1)} ${escapeHTML(i.unit || "")}</li>`).join("");
    const bars = steps.map((_, i) => `<span class="tracking-step ${safeIndex >= i ? "done" : ""}"></span>`).join("");
    return `<article class="tracking-order">
      <div class="tracking-order-head"><div><strong>Order #${escapeHTML(String(o.id || "").slice(0,8).toUpperCase())}</strong><br><small>${escapeHTML(new Date(o.created_at || Date.now()).toLocaleString("en-IN"))}</small></div><small>${escapeHTML(status.replaceAll("_"," ").toUpperCase())}</small></div>
      <div class="tracking-state">${escapeHTML(statusTitle(status))}</div>
      ${status === "cancelled" ? "" : `<div class="tracking-steps">${bars}</div><div class="tracking-step-labels"><span>Placed</span><span>Confirmed</span><span>Packing</span><span>Out for delivery</span><span>Delivered</span></div>`}
      <ul class="tracking-items">${itemLines}</ul>
      <div class="tracking-total">Total: ${money(o.total_amount || o.total || 0)}</div>
    </article>`;
  }).join("");
  renderJioMartHomePanels();
}

async function fetchTrackedOrder(record) {
  const base = window.INDRA_SUPABASE_URL;
  const key = window.INDRA_SUPABASE_PUBLISHABLE_KEY || window.INDRA_SUPABASE_ANON_KEY;
  if (!base || !key || !record?.tracking_token) return;
  try {
    const response = await fetch(`${base}/functions/v1/order-status?token=${encodeURIComponent(record.tracking_token)}`, {
      headers: { apikey: key }
    });
    if (!response.ok) return;
    const data = await response.json();
    const rows = getTrackedOrders();
    const row = rows.find(x => x.tracking_token === record.tracking_token);
    if (row) {
      row.status = data.status || row.status;
      row.items = Array.isArray(data.items) ? data.items : row.items;
      row.total_amount = data.total_amount ?? row.total_amount;
      row.updated_at = data.updated_at || row.updated_at;
      saveTrackedOrders(rows);
      renderMyOrders();
    }
  } catch (error) { console.warn("Order tracking refresh failed:", error); }
}

function subscribeToTrackedOrder(record) {
  if (!connectSupabase() || !record?.tracking_token || orderTrackingChannels.has(record.tracking_token)) return;
  const channel = supabaseClient.channel(`indra-order:${record.tracking_token}`)
    .on("broadcast", { event: "status_changed" }, payload => {
      const status = payload?.payload?.status || payload?.status;
      if (!status) return;
      const rows = getTrackedOrders();
      const row = rows.find(x => x.tracking_token === record.tracking_token);
      if (row) {
        row.status = status;
        row.updated_at = payload?.payload?.updated_at || new Date().toISOString();
        saveTrackedOrders(rows);
        renderMyOrders();
      }
    })
    .subscribe();
  orderTrackingChannels.set(record.tracking_token, channel);
}

let orderTrackingPollTimer = null;
let orderTrackingRefreshBusy = false;

async function refreshMyOrders() {
  if (orderTrackingRefreshBusy) return;
  orderTrackingRefreshBusy = true;
  try {
    const rows = getTrackedOrders();
    renderMyOrders();
    await Promise.all(rows.map(async record => {
      subscribeToTrackedOrder(record);
      await fetchTrackedOrder(record);
    }));
  } finally {
    orderTrackingRefreshBusy = false;
  }
}

function startOrderTrackingPolling() {
  if (orderTrackingPollTimer) return;
  // Re-check the authoritative order-status endpoint every 5 seconds.
  // This is a fallback if a customer's browser misses a realtime event.
  orderTrackingPollTimer = window.setInterval(() => {
    const modal = $("#trackingBackdrop");
    if (modal && !modal.hidden && document.visibilityState === "visible") {
      refreshMyOrders();
    }
  }, 5000);
}

function openMyOrders() {
  const modal = $("#trackingBackdrop");
  if (!modal) return;
  modal.hidden = false;
  startOrderTrackingPolling();
  refreshMyOrders();
}

function closeMyOrders() {
  const modal = $("#trackingBackdrop");
  if (modal) modal.hidden = true;
}

/* SAVE ORDER TO SUPABASE + CUSTOMER TRACKING */
async function placeOrder() {
  if (!isWithinIndraStoreHours()) {
    alert(tr("Indra Mart में नए ऑर्डर सुबह 6:00 बजे से रात 1:00 बजे तक ही लिए जाते हैं। कृपया सुबह 6 बजे के बाद ऑर्डर करें।", "Indra Mart accepts new orders only from 6:00 AM to 1:00 AM India time. Please order after 6:00 AM."));
    return;
  }
  if (!acceptingOrders) {
    alert(tr(
      "अभी सभी डिलीवरी पार्टनर व्यस्त हैं। कृपया कुछ समय बाद दोबारा ऑर्डर करें।",
      "All our delivery partners are currently busy. Please try again after some time."
    ));
    return;
  }
  const allRows = cartEntries();
  const rows = allRows.filter(item => cartUnitPrice(item) !== null);

  if (!allRows.length || !rows.length) {
    alert(tr("पहले ऐसा सामान जोड़ें जिसकी कीमत उपलब्ध है।", "Add at least one item with an available price to checkout."));
    return;
  }

  const totals = cartTotals(rows);

  const name = $("#customerName")?.value.trim() || "";
  const phone = $("#customerPhone")?.value.replace(/\D/g, "") || "";
  const address = $("#customerAddress")?.value.trim() || "";

  if (name.length < 2) {
    alert(tr("ऑर्डर करने के लिए अपना पूरा नाम भरें।", "Please enter your full name to place the order."));
    $("#customerName")?.focus();
    return;
  }

  if (!/^[6-9]\d{9}$/.test(phone)) {
    alert(tr("ऑर्डर करने के लिए सही 10 अंकों का मोबाइल नंबर भरें।", "Please enter a valid 10-digit Indian mobile number to place the order."));
    $("#customerPhone")?.focus();
    return;
  }

  if (address.length < 10) {
    alert(tr("ऑर्डर करने के लिए पूरा डिलीवरी पता भरें (कम से कम 10 अक्षर)।", "Please enter your complete delivery address (at least 10 characters)."));
    $("#customerAddress")?.focus();
    return;
  }

  if (!isServiceableAddress(address)) {
    showServiceUnavailable();
    $("#customerAddress")?.focus();
    return;
  }

  const payment = document.querySelector('input[name="payment"]:checked')?.value || "UPI";
  const paymentProof = $("#paymentProof")?.files?.[0] || null;
  if (payment !== "UPI") {
    alert("Indra Mart में अभी केवल UPI payment उपलब्ध है।");
    return;
  }
  if (paymentProof && (!/^image\/(jpeg|png|webp)$/.test(paymentProof.type) || paymentProof.size > 5 * 1024 * 1024)) {
    alert("कृपया JPG, PNG या WEBP screenshot चुनें (अधिकतम 5 MB)।");
    $("#paymentProof")?.focus();
    return;
  }
  saveCustomerProfile();
  renderCart();
  const lines = rows.map((item, index) => {
    const unit = item.grams ? measuredLabel(item.p, item.grams) : (item.p.packSize || "1 PC");
    const productName = currentLang === "hi" ? (item.p.nameHi || item.p.name) : item.p.name;
    const unitPrice = cartUnitPrice(item);
    return `${index + 1}. ${productName} (${unit}) × ${item.qty}${unitPrice === null ? " — MRP pending" : " — " + money(unitPrice * item.qty)}`;
  }).join("\n");
  const bill = totals.pricesKnown
    ? `\nProduct Total: ${money(totals.subtotal)}\nDelivery Charge: ${money(totals.deliveryCharge)}\nHandling Charge: ${money(totals.handlingCharge)}\nSmall Cart Charge: ${money(totals.smallCartCharge)}\nNight Charge: ${money(totals.nightCharge)}\n*Grand Total: ${money(totals.grandTotal)}*`
    : "\nSome product MRP values are pending; final total will be confirmed by the store.";

  if (!connectSupabase()) {
    alert("Order save नहीं हो पाया: Supabase connection उपलब्ध नहीं है। कृपया दोबारा कोशिश करें।");
    return;
  }

  const orderId = crypto.randomUUID();
  const trackingToken = crypto.randomUUID();
  const orderItems = rows.map(item => {
    const unit = item.grams ? measuredLabel(item.p, item.grams) : (item.p.packSize || "1 PC");
    const unitPrice = cartUnitPrice(item);
    const nameHi = item.p.nameHi || item.p.name || "Product";
    const nameEn = item.p.name || nameHi;
    return {
      product_id: item.p.id || null,
      name: currentLang === "hi" ? nameHi : nameEn,
      product_name: nameEn,
      product_name_hi: nameHi,
      quantity: Number(item.qty),
      unit,
      unit_price: Number(unitPrice || 0),
      line_total: Math.round(Number(unitPrice || 0) * Number(item.qty) * 100) / 100
    };
  });

  let proofPath = null;
  if (paymentProof) {
    proofPath = `${orderId}/${Date.now()}-${paymentProof.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const { error: proofError } = await supabaseClient.storage.from("payment-proofs").upload(proofPath, paymentProof, { contentType: paymentProof.type, upsert: false });
    if (proofError) {
      alert("Payment screenshot upload नहीं हुआ। चाहें तो इसे छोड़कर बिना screenshot के ऑर्डर कर सकते हैं। Error: " + proofError.message);
      return;
    }
  }

  const { error: saveError } = await supabaseClient.from("orders").insert({
    id: orderId,
    tracking_token: trackingToken,
    customer_name: name,
    name,
    phone,
    address,
    delivery_address: address,
    total_amount: totals.grandTotal,
    total: totals.grandTotal,
    status: "pending",
    payment_method: "UPI",
    payment_status: "pending_verification",
    payment_proof_path: proofPath,
    customer_user_id: (await supabaseClient.auth.getUser()).data?.user?.id || null,
    items: orderItems
  });

  if (saveError) {
    if (proofPath) await supabaseClient.storage.from("payment-proofs").remove([proofPath]);
    console.error("Order save error:", saveError);
    if (String(saveError.message || "").includes("STORE_CLOSED")) {
      alert(tr("Indra Mart अभी बंद है। नए ऑर्डर सुबह 6:00 बजे से रात 1:00 बजे तक ही लिए जाते हैं।", "Indra Mart is closed. New orders are accepted only from 6:00 AM to 1:00 AM India time."));
    } else {
      alert("आपका ऑर्डर सेव नहीं हुआ। कृपया फिर से कोशिश करें। Error: " + saveError.message);
    }
    return;
  }

  const trackingRecord = {
    id: orderId,
    tracking_token: trackingToken,
    status: "pending",
    payment_status: "pending_verification",
    created_at: new Date().toISOString(),
    total_amount: totals.grandTotal,
    items: orderItems
  };
  const savedOrders = getTrackedOrders();
  savedOrders.unshift(trackingRecord);
  saveTrackedOrders(savedOrders);
  subscribeToTrackedOrder(trackingRecord);
  renderMyOrders();

  if ($("#paymentProof")) $("#paymentProof").value = "";
  rows.forEach(item => { delete cart[item.key]; });
  renderCart();
  closeCart();
  openMyOrders();
  alert("आपका ऑर्डर दर्ज हो गया है। Payment Admin द्वारा verify होने के बाद ही order confirm होगा। My Orders में status देखें।");
}

/* EVENT LISTENERS */
$("#searchInput").addEventListener("input", () => {
  // A customer search should search the complete active catalogue, not remain
  // trapped inside whichever category tile was previously selected.
  activeCategory = "All";
  selectedDisplayTile = null;
  activeSubcategory = "All";
  renderCategorySidebar();
  document.querySelectorAll(".category-tile.active").forEach(node => node.classList.remove("active"));
  renderProducts();
});

$("#cartOpen").onclick = () => {
  $("#cartDrawer").classList.add("open");
  $("#drawerBackdrop").classList.add("open");
};

$("#cartClose").onclick = closeCart;
$("#drawerBackdrop").onclick = closeCart;
$("#placeOrder").onclick = placeOrder;
if ($("#myOrdersOpen")) $("#myOrdersOpen").onclick = openMyOrders;
if ($("#trackingClose")) $("#trackingClose").onclick = closeMyOrders;
if ($("#trackingBackdrop")) $("#trackingBackdrop").addEventListener("click", e => { if (e.target.id === "trackingBackdrop") closeMyOrders(); });


// UPI is the only checkout method; show its payment instructions immediately.
const initiallySelectedPayment = document.querySelector('input[name="payment"]:checked')?.value;
if ($("#upiBox")) $("#upiBox").hidden = initiallySelectedPayment !== "UPI";

document.querySelectorAll('input[name="payment"]').forEach(radio => {
  radio.addEventListener("change", () => {
    const upiBox = $("#upiBox");
    if (upiBox) upiBox.hidden = radio.value !== "UPI" || !radio.checked;
  });
});
if ($("#payWithUpi")) $("#payWithUpi").onclick = () => {
  if (!acceptingOrders || !acceptingUPI) { alert("अभी UPI payment उपलब्ध नहीं है।"); return; }
  const addressForPayment = $("#customerAddress")?.value.trim() || "";
  if (!isServiceableAddress(addressForPayment)) {
    showServiceUnavailable();
    $("#customerAddress")?.focus();
    return;
  }
  const rows = cartEntries().filter(item => cartUnitPrice(item) !== null);
  const totals = cartTotals(rows);
  if (!rows.length || totals.grandTotal === null || totals.grandTotal <= 0) { alert("पहले कीमत वाले products cart में जोड़ें।"); return; }
  const id = "indramartstore@okicici";
  const uri = `upi://pay?pa=${encodeURIComponent(id)}&pn=${encodeURIComponent("Indra Mart")}&am=${encodeURIComponent(totals.grandTotal.toFixed(2))}&cu=INR&tn=${encodeURIComponent("Indra Mart Order")}`;
  const qrHost = $("#dynamicUpiQr");
  const qrWrap = $("#dynamicUpiQrWrap");
  if (qrHost && qrWrap && window.QRCode) {
    qrHost.innerHTML = "";
    new QRCode(qrHost, { text: uri, width: 220, height: 220, correctLevel: QRCode.CorrectLevel.M });
    $("#dynamicUpiAmount").textContent = money(totals.grandTotal);
    qrWrap.hidden = false;
    $("#paymentProof")?.focus();
  } else { alert("QR सुविधा लोड नहीं हुई। कृपया UPI App बटन से भुगतान करें।"); }
  const open = $("#openUpiApp");
  if (open) open.onclick = () => { window.location.href = uri; };
};

$("#langToggle").onclick = () => {
  currentLang = currentLang === "hi" ? "en" : "hi";
  localStorage.setItem("indraLang", currentLang);
  applyLanguage();
};

const yearElement = $("#year");
if (yearElement) yearElement.textContent = new Date().getFullYear();

/* CUSTOMER DETAILS: remember on this device until the customer edits them. */
function restoreCustomerProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(CUSTOMER_PROFILE_KEY) || "{}");
    if (saved.name && $("#customerName")) $("#customerName").value = saved.name;
    if (saved.phone && $("#customerPhone")) $("#customerPhone").value = saved.phone;
    if (saved.address && $("#customerAddress")) $("#customerAddress").value = saved.address;
  } catch (_) {}
}
function saveCustomerProfile() {
  const profile = {
    name: $("#customerName")?.value.trim() || "",
    phone: $("#customerPhone")?.value.replace(/\D/g, "").slice(0,10) || "",
    address: $("#customerAddress")?.value.trim() || ""
  };
  localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify(profile));
}
["customerName", "customerPhone", "customerAddress"].forEach(id => $("#" + id)?.addEventListener("input", saveCustomerProfile));

/* ANDROID APP: mobile + delivery address are required before showing catalogue.
   Website visitors can browse/add to cart; service area is checked before payment. */
function startNativeServiceAreaGate() {
  const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
  if (!isNative) return false;
  const saved = (() => { try { return JSON.parse(localStorage.getItem(CUSTOMER_PROFILE_KEY) || "{}"); } catch (_) { return {}; } })();
  const gate = document.createElement("section");
  gate.id = "indraServiceAreaGate";
  gate.innerHTML = `
    <div class="indra-gate-card">
      <img class="indra-gate-logo" src="./pwa-512x512.png" alt="Indra MART logo">
      <h1>Welcome to Indra MART</h1>
      <p>Enter your mobile number and delivery address to continue.</p>
      <form id="indraGateForm">
        <label for="indraGatePhone">Mobile Number</label>
        <input id="indraGatePhone" type="tel" inputmode="numeric" maxlength="10" placeholder="10-digit mobile number" value="${escapeHTML(saved.phone || "")}" required>
        <label for="indraGateName">Your Name</label>
        <input id="indraGateName" type="text" placeholder="Full name" value="${escapeHTML(saved.name || "")}" required>
        <label for="indraGateAddress">Delivery Address</label>
        <textarea id="indraGateAddress" rows="3" placeholder="House, street, area and city (Gandhidham or Adipur)" required>${escapeHTML(saved.address || "")}</textarea>
        <p id="indraGateMessage" class="indra-gate-message">Delivery is available only in Gandhidham and Adipur.</p>
        <button type="submit">CONTINUE</button>
      </form>
      <small>Mobile number is not OTP-verified.</small>
    </div>`;
  const style = document.createElement("style");
  style.textContent = `
    #indraServiceAreaGate{position:fixed;inset:0;z-index:99999;background:#f5f7f5;display:flex;align-items:center;justify-content:center;padding:20px;overflow:auto}
    .indra-gate-card{width:min(100%,430px);background:#fff;border-radius:20px;padding:24px;box-shadow:0 8px 35px #0002;font-family:Arial,sans-serif}
    .indra-gate-logo{width:104px;height:104px;object-fit:contain;border-radius:18px;background:#fff;display:block;margin:0 auto 12px}
    .indra-gate-card h1{font-size:24px;margin:18px 0 6px;color:#18251a}.indra-gate-card p{color:#59665b;line-height:1.45}
    .indra-gate-card label{display:block;font-weight:700;margin:14px 0 6px;color:#263328}
    .indra-gate-card input,.indra-gate-card textarea{width:100%;box-sizing:border-box;border:1px solid #d4ddd5;border-radius:10px;padding:13px;font-size:16px;background:#fff;color:#172318}
    .indra-gate-card button{width:100%;border:0;border-radius:11px;background:#0c831f;color:#fff;padding:15px;font-weight:800;margin-top:16px}
    .indra-gate-message{font-size:13px!important;margin:12px 0 0}.indra-gate-card small{display:block;text-align:center;color:#718074;margin-top:12px}
  `;
  document.head.appendChild(style);
  document.body.appendChild(gate);
  document.getElementById("indraGateForm").addEventListener("submit", event => {
    event.preventDefault();
    const phone = document.getElementById("indraGatePhone").value.replace(/\D/g,"");
    const name = document.getElementById("indraGateName").value.trim();
    const address = document.getElementById("indraGateAddress").value.trim();
    const message = document.getElementById("indraGateMessage");
    if (!/^[6-9]\d{9}$/.test(phone)) { message.textContent = "Please enter a valid 10-digit mobile number."; return; }
    if (name.length < 2 || address.length < 10) { message.textContent = "Please enter your name and complete delivery address."; return; }
    if (!isServiceableAddress(address)) {
      message.textContent = "Service is not available in your area. Indra MART currently delivers only in Gandhidham and Adipur.";
      return;
    }
    localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify({name,phone,address}));
    if ($("#customerName")) $("#customerName").value = name;
    if ($("#customerPhone")) $("#customerPhone").value = phone;
    if ($("#customerAddress")) $("#customerAddress").value = address;
    gate.remove();
    loadProducts();
  });
  return true;
}

/* START STORE */
restoreCustomerProfile();
applyLanguage();
loadStoreStatus();
loadCategoryPhotos();
if (!startNativeServiceAreaGate()) loadProducts();

 

function copySelectedUpi() {
  const id = "indramartstore@okicici";
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(id).then(() => alert("UPI ID copied: " + id)).catch(() => alert("UPI ID: " + id));
  else alert("UPI ID: " + id);
}

if ($("#upiSelect")) {
  $("#upiSelect").addEventListener("change", () => {
    const label = $("#upiIdText");
    if (label) label.textContent = "indramartstore@okicici";
  });
}

// Refresh the store's scheduled open/closed state while the page remains open.
setInterval(() => {
  if (typeof acceptingOrders !== "undefined") {
    applyStoreStatus(indraManualAcceptingOrders, acceptingCOD, acceptingUPI);
  }
}, 30000);


// Payment-method bottom sheet: all choices use Indra MART's single UPI ID.
const paymentSheet = $("#paymentSheetBackdrop");
const openPaymentSheet = () => {
  const totalText = $("#cartTotal")?.textContent || "₹0";
  if ($("#paymentSheetTotal")) $("#paymentSheetTotal").textContent = totalText;
  if (paymentSheet) paymentSheet.hidden = false;
};
const closePaymentSheet = () => { if (paymentSheet) paymentSheet.hidden = true; };
if ($("#openPaymentMethods")) $("#openPaymentMethods").addEventListener("click", openPaymentSheet);
if ($("#closePaymentSheet")) $("#closePaymentSheet").addEventListener("click", closePaymentSheet);
if (paymentSheet) paymentSheet.addEventListener("click", event => {
  if (event.target === paymentSheet) closePaymentSheet();
});
document.querySelectorAll("[data-upi-app]").forEach(option => {
  option.addEventListener("click", () => {
    const appName = option.getAttribute("data-upi-app") || "UPI App";
    const radio = document.querySelector('input[name="payment"][value="UPI"]');
    if (radio) radio.checked = true;
    if ($("#selectedPaymentLabel")) $("#selectedPaymentLabel").textContent = appName + " UPI";
    if ($("#selectedPaymentHint")) $("#selectedPaymentHint").textContent = "Pay to indramartstore@okicici";
    closePaymentSheet();
    // Existing exact-amount UPI QR / intent handler builds the payment URI.
    if ($("#payWithUpi")) $("#payWithUpi").click();
  });
});
