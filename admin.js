
(() => {
  const $ = (id) => document.getElementById(id);

  const url = window.INDRA_SUPABASE_URL;
  const key = window.INDRA_SUPABASE_PUBLISHABLE_KEY || window.INDRA_SUPABASE_ANON_KEY;

  const db = (url && key && window.supabase)
    ? window.supabase.createClient(url, key)
    : null;

  let products = [];
  let user = null;
  let adminOrdersChannel = null;

  const escapeHtml = (s) =>
    String(s ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));

  const money = (n) =>
    n == null || n === "" ? "0.00" : Number(n).toFixed(2);

  const productName = (p) =>
    p.name_hi || p.name_en || "Product";

  // LOGIN
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    if (!db) {
      $("loginMsg").textContent =
        "Supabase connection नहीं मिला। config.js या CDN जाँचें।";
      return;
    }

    const email = $("email").value.trim();
    const password = $("password").value;

    $("loginMsg").textContent = "Logging in...";

    try {
      const { data, error } = await db.auth.signInWithPassword({
        email,
        password
      });

      if (error) {
        $("loginMsg").textContent = "Login Error: " + error.message;
        return;
      }

      user = data.user;

      const { data: profile, error: profileError } = await db
        .from("profiles")
        .select("role, full_name")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) {
        $("loginMsg").textContent =
          "Profile Error: " + profileError.message;
        return;
      }

      const role = String(profile?.role || "")
        .trim()
        .toLowerCase();

      if (!profile || role !== "admin") {
        $("loginMsg").textContent =
          "Admin permission नहीं मिली। Role: " +
          (profile?.role || "No Profile");
        return;
      }

      $("loginBox").hidden = true;
      $("dashboard").hidden = false;

      $("welcome").textContent =
        "Welcome, " + (profile.full_name || user.email);

      $("loginMsg").textContent = "";

      await loadProducts();
      await loadOrders();
      await loadStoreControl();
      if (!adminOrdersChannel) {
        adminOrdersChannel = db.channel("indra-admin-orders")
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, () => loadOrders())
          .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders" }, () => loadOrders())
          .subscribe();
      }

    } catch (err) {
      $("loginMsg").textContent = "Error: " + err.message;
    }
  });

  // LOGOUT
  $("logoutBtn").addEventListener("click", async () => {
    if (db) await db.auth.signOut();
    location.reload();
  });

  // TABS
  document.querySelectorAll(".tab").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(b => {
        b.classList.toggle("active", b === btn);
      });

      $("productsTab").hidden =
        btn.dataset.tab !== "products";

      $("ordersTab").hidden =
        btn.dataset.tab !== "orders";
    });
  });

  // STORE ORDER CONTROL
  let acceptingOrders = true;
  let acceptingCOD = true;
  let acceptingUPI = true;

  async function loadStoreControl() {
    const { data, error } = await db
      .from("store_controls")
      .select("accepting_orders, accepting_cod, accepting_upi")
      .eq("id", 1)
      .maybeSingle();
    if (error) {
      $("storeControlMsg").textContent = "Store control error: " + error.message;
      return;
    }
    acceptingOrders = data?.accepting_orders !== false;
    acceptingCOD = data?.accepting_cod !== false;
    acceptingUPI = data?.accepting_upi !== false;
    renderStoreControl();
    renderCODControl();
    renderUPIControl();
  }

  function renderStoreControl() {
    $("storeStatusText").textContent = acceptingOrders
      ? "Orders ON हैं। ग्राहक order और price inquiry भेज सकते हैं।"
      : "Orders OFF हैं। ग्राहक products देख सकेंगे, लेकिन order, price inquiry और UPI payment नहीं कर पाएँगे।";
    $("toggleOrdersBtn").textContent = acceptingOrders ? "Turn OFF Orders" : "Turn ON Orders";
    $("toggleOrdersBtn").className = acceptingOrders ? "" : "secondary";
  }

  $("toggleOrdersBtn").addEventListener("click", async () => {
    const next = !acceptingOrders;
    $("toggleOrdersBtn").disabled = true;
    $("storeControlMsg").textContent = "Saving...";
    const { error } = await db
      .from("store_controls")
      .update({ accepting_orders: next, updated_at: new Date().toISOString() })
      .eq("id", 1);
    $("toggleOrdersBtn").disabled = false;
    if (error) {
      $("storeControlMsg").textContent = "Update failed: " + error.message;
      return;
    }
    acceptingOrders = next;
    renderStoreControl();
    $("storeControlMsg").textContent = "Store order status updated successfully.";
  });

  function renderCODControl() {
    $("codStatusText").textContent = acceptingCOD
      ? "COD is ON. Customers can choose Cash on Delivery or UPI."
      : "COD is OFF. Customers can choose UPI only.";
    $("toggleCodBtn").textContent = acceptingCOD ? "Turn OFF COD" : "Turn ON COD";
    $("toggleCodBtn").className = acceptingCOD ? "" : "secondary";
  }

  $("toggleCodBtn").addEventListener("click", async () => {
    if (!db) return;
    const next = !acceptingCOD;
    $("toggleCodBtn").disabled = true;
    $("codControlMsg").textContent = "Saving COD setting...";
    try {
      const { data, error } = await db
        .from("store_controls")
        .update({ accepting_cod: next, updated_at: new Date().toISOString() })
        .eq("id", 1)
        .select("accepting_cod")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Store control row not found or update permission denied.");
      acceptingCOD = data.accepting_cod !== false;
      renderCODControl();
      $("codControlMsg").textContent = "COD setting updated successfully.";
    } catch (err) {
      $("codControlMsg").textContent = "COD update failed: " + err.message;
    } finally {
      $("toggleCodBtn").disabled = false;
    }
  });


  function renderUPIControl() {
    $("upiStatusText").textContent = acceptingUPI
      ? "UPI is ON. Customers can choose UPI (if orders are open)."
      : "UPI is OFF. Customers cannot choose UPI.";
    $("toggleUpiBtn").textContent = acceptingUPI ? "Turn OFF UPI" : "Turn ON UPI";
    $("toggleUpiBtn").className = acceptingUPI ? "" : "secondary";
  }

  $("toggleUpiBtn").addEventListener("click", async () => {
    if (!db) return;
    const next = !acceptingUPI;
    $("toggleUpiBtn").disabled = true;
    $("upiControlMsg").textContent = "Saving UPI setting...";
    try {
      const { data, error } = await db
        .from("store_controls")
        .update({ accepting_upi: next, updated_at: new Date().toISOString() })
        .eq("id", 1)
        .select("accepting_upi")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Store control row not found or update permission denied.");
      acceptingUPI = data.accepting_upi !== false;
      renderUPIControl();
      $("upiControlMsg").textContent = "UPI setting updated successfully.";
    } catch (err) {
      $("upiControlMsg").textContent = "UPI update failed: " + err.message;
    } finally {
      $("toggleUpiBtn").disabled = false;
    }
  });

  // CREATE A FRESH PRODUCT. Each pack size is a separate row; price may stay NULL.
  $("newProductForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!db) return;
    const name_en = $("newNameEn").value.trim();
    const name_hi = $("newNameHi").value.trim() || null;
    const category = $("newCategory").value.trim();
    const brand = $("newBrand").value.trim() || null;
    const pack_size = $("newPackSize").value.trim() || null;
    const unit = $("newUnit").value;
    const selling_type = $("newSellingType").value;
    const base_unit_grams = Number($("newBaseGrams").value || 1000);
    const description = $("newDescription").value.trim();
    const photoFile = $("newProductPhoto").files?.[0];
    const rawPrice = $("newPrice").value.trim();
    const price = rawPrice === "" ? null : Number(rawPrice);
    if (!name_en || !category || !description || !photoFile || (price !== null && (!Number.isFinite(price) || price < 0))) {
      $("newProductMsg").textContent = "Product name, category, description और photo जरूरी हैं। Price खाली छोड़ सकते हैं।";
      return;
    }
    if (!photoFile.type.startsWith("image/") || photoFile.size > 5 * 1024 * 1024) {
      $("newProductMsg").textContent = "कृपया 5 MB से छोटी सही image चुनें।";
      return;
    }
    const btn = $("createProductBtn");
    btn.disabled = true; btn.textContent = "Uploading photo...";
    $("newProductMsg").textContent = "Photo upload हो रही है...";
    try {
      const ext = (photoFile.name.split(".").pop() || "jpg").toLowerCase();
      const photoPath = `new-products/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error: photoError } = await db.storage.from("product-images").upload(photoPath, photoFile, { upsert: false, contentType: photoFile.type });
      if (photoError) throw new Error("Photo upload failed: " + photoError.message + ". पहले SUPABASE_STORAGE_SETUP.sql चलाएँ।");
      const { data: photoData } = db.storage.from("product-images").getPublicUrl(photoPath);
      const row = { name_en, name_hi, category, brand, pack_size, unit, selling_type, base_unit_grams, description, description_en: description, image_url: photoData.publicUrl, price, stock: 0, is_active: true };
      const { error } = await db.from("products").insert(row);
      if (error) throw error;
      $("newProductForm").reset();
      $("newProductMsg").textContent = "Product, photo और description सफलतापूर्वक add हो गए।";
      await loadProducts();
    } catch (err) {
      $("newProductMsg").textContent = "Add Product Error: " + err.message;
    } finally {
      btn.disabled = false; btn.textContent = "Add New Product";
    }
  });

  // IMPORT THE EXACT WEBSITE CATALOGUE INTO SUPABASE.
  // Safe to retry: existing name + pack-size + category combinations are skipped.
  const importCatalogueBtn = $("importCatalogueBtn");
  const importCatalogueMsg = $("catalogImportMsg");
  const sourceCatalogue = Array.isArray(window.INDRA_PRODUCTS) ? window.INDRA_PRODUCTS : [];
  if ($("catalogImportCount")) {
    $("catalogImportCount").textContent = sourceCatalogue.length
      ? `${sourceCatalogue.length} catalogue listings ready. Prices/MRP are intentionally blank.`
      : "products.js catalogue नहीं मिली। GitHub root में products.js जाँचें।";
  }

  function catalogueBaseGrams(packSize, unit) {
    const value = String(packSize || "").toLowerCase().replace(/,/g, "");
    const match = value.match(/([0-9]+(?:\.[0-9]+)?)\s*(kg|g|gm|gram|grams|l|ml)?/i);
    if (!match) return unit === "PC" ? 1 : null;
    const amount = Number(match[1]);
    const suffix = (match[2] || "").toLowerCase();
    if (["kg", "l"].includes(suffix)) return amount * 1000;
    if (["ml"].includes(suffix)) return amount;
    if (["g", "gm", "gram", "grams"].includes(suffix)) return amount;
    return unit === "PC" ? 1 : amount;
  }

  if (importCatalogueBtn) importCatalogueBtn.addEventListener("click", async () => {
    if (!db || !user) {
      importCatalogueMsg.textContent = "पहले Admin login करें और Supabase connection जाँचें।";
      return;
    }
    if (!sourceCatalogue.length) {
      importCatalogueMsg.textContent = "products.js में कोई catalogue item नहीं मिला।";
      return;
    }
    const confirmed = window.confirm(`${sourceCatalogue.length} catalogue listings Supabase में import करने हैं? Existing matching products skip होंगे; Price/MRP blank रहेंगे।`);
    if (!confirmed) return;

    importCatalogueBtn.disabled = true;
    importCatalogueBtn.textContent = "Importing...";
    importCatalogueMsg.textContent = "Existing catalogue check हो रही है...";
    let inserted = 0;
    let skipped = 0;
    try {
      const existing = [];
      let from = 0;
      const pageSize = 500;
      while (true) {
        const { data, error } = await db.from("products")
          .select("name_en, pack_size, category")
          .range(from, from + pageSize - 1);
        if (error) throw error;
        const page = data || [];
        existing.push(...page);
        if (page.length < pageSize) break;
        from += pageSize;
      }
      const keyOf = (name, pack, category) => [name, pack, category]
        .map(v => String(v || "").trim().toLowerCase().replace(/\s+/g, " "))
        .join("|#|");
      const seen = new Set(existing.map(p => keyOf(p.name_en, p.pack_size, p.category)));
      const rows = [];
      for (const item of sourceCatalogue) {
        const name = String(item.name || item.nameEn || "").trim();
        const category = String(item.category || "Other").trim();
        const pack = String(item.packSize || item.pack_size || "").trim() || null;
        if (!name) { skipped++; continue; }
        const uniqueKey = keyOf(name, pack, category);
        if (seen.has(uniqueKey)) { skipped++; continue; }
        seen.add(uniqueKey);
        const unit = String(item.unit || "PC").toUpperCase();
        const imagePath = String(item.image || "").trim();
        rows.push({
          name_en: name,
          name_hi: String(item.nameHi || name).trim(),
          category,
          brand: item.brand || null,
          pack_size: pack,
          unit,
          selling_type: item.sellingType === "weight" ? "weight" : "piece",
          base_unit_grams: catalogueBaseGrams(pack, unit),
          description: item.description || item.descriptionEn || item.productDetails || "",
          description_en: item.descriptionEn || item.productDetails || item.description || "",
          image_url: imagePath ? new URL(imagePath, window.location.href).href : null,
          price: null,
          mrp: null,
          stock: 0,
          is_active: true
        });
      }
      for (let i = 0; i < rows.length; i += 100) {
        const batch = rows.slice(i, i + 100);
        const { error } = await db.from("products").insert(batch);
        if (error) throw new Error(`Batch ${Math.floor(i / 100) + 1}: ${error.message}`);
        inserted += batch.length;
        importCatalogueMsg.textContent = `${inserted}/${rows.length} products imported...`;
      }
      importCatalogueMsg.textContent = `पूरा हुआ: ${inserted} नए products add हुए, ${skipped} पहले से मौजूद/skip हुए। Price और MRP blank रखे गए हैं।`;
      await loadProducts();
    } catch (err) {
      importCatalogueMsg.textContent = `Import रुका: ${err.message}. दोबारा चलाने पर पहले से add हुए matching items skip होंगे।`;
      await loadProducts();
    } finally {
      importCatalogueBtn.disabled = false;
      importCatalogueBtn.textContent = "Import Website Catalogue";
    }
  });

  // LOAD ALL ACTIVE PRODUCTS IN PAGES.
  // Supabase commonly caps a single response at 1,000 rows; without range()
  // the Admin could show only the first page and hide newer catalogue items.
  async function loadProducts() {
    $("productList").textContent = "Loading all active products...";

    const pageSize = 500;
    const allProducts = [];
    let from = 0;

    while (true) {
      const to = from + pageSize - 1;
      const { data, error } = await db
        .from("products")
        .select("*")
        .eq("is_active", true)
        .order("category", { ascending: true })
        .order("name_en", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);

      if (error) {
        $("productList").textContent =
          "Products Error: " + error.message;
        return;
      }

      const page = data || [];
      allProducts.push(...page);
      if (page.length < pageSize) break;
      from += pageSize;
    }

    // Show every active catalogue category so the owner can control stock
    // and purchase availability for the complete grocery catalogue.
    products = allProducts;

    const cats = [
      ...new Set(products.map(p => p.category).filter(Boolean))
    ];

    $("categoryFilter").innerHTML =
      '<option value="">All categories</option>' +
      cats.map(c =>
        `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`
      ).join("");

    renderProducts();
    const countNote = document.createElement("p");
    countNote.className = "hint";
    countNote.textContent = `कुल ${products.length} active products लोड हुए हैं। Stock 0 = ग्राहक सामान देख सकेगा, लेकिन खरीद नहीं सकेगा। Stock 1 या अधिक = खरीदने योग्य।`;
    $("productList").prepend(countNote);
  }

  // DISPLAY PRODUCTS
  function renderProducts() {
    const q = $("search").value.trim().toLowerCase();
    const cat = $("categoryFilter").value;

    const rows = products.filter(p => {
      const searchableText = [
        p.name_hi || "",
        p.name_en || "",
        p.category || ""
      ].join(" ").toLowerCase();

      return (!cat || p.category === cat) &&
        searchableText.includes(q);
    });

    $("productList").innerHTML = rows.length
      ? rows.map(p => `
        <div class="product" data-id="${escapeHtml(p.id)}">

          <img
            src="${escapeHtml(
              p.image_url ||
              "https://placehold.co/100x100?text=Product"
            )}"
            alt="${escapeHtml(productName(p))}">

          <div>
            <h3>${escapeHtml(productName(p))}</h3>

            <small>${escapeHtml(p.name_en || "")}</small>
            <br>
            <small>${escapeHtml(p.brand || "")} ${escapeHtml(p.pack_size || "")}</small>
            <br>
            <small>${escapeHtml(p.category || "")} · Unit: ${escapeHtml(p.unit || "PC")}</small>
            <br>
            <small>${escapeHtml(p.description || "")}</small>
            <br>

            <label>Photo</label>
            <input class="photo" type="file" accept="image/*">
          </div>

          <div class="price">
            <label>${p.selling_type === "weight" ? "Rate (₹ / KG)" : "Price (₹ / " + escapeHtml(p.unit === "L" ? "Litre" : p.unit === "KG" ? "KG" : "PC") + ")"}</label>
            <input
              class="rate"
              type="number"
              min="0"
              step="0.01"
              value="${p.price ?? ""}"
              placeholder="Rate">
          </div>

          <div class="stock">
            <label>Stock (आपके पास कितने हैं)</label>
            <input
              class="qty"
              type="number"
              min="0"
              step="1"
              value="${p.stock ?? 0}">
            <small>Stock 0 = सिर्फ दिखेगा, खरीद नहीं सकेंगे। Stock 1+ = खरीद सकेंगे।</small>
            <label class="visibility-toggle">
              <input class="visible-on-site" type="checkbox" ${p.is_active !== false ? "checked" : ""}>
              वेबसाइट पर दिखाएँ
            </label>
          </div>

          <button type="button" class="save">Save</button>

        </div>
      `).join("")
      : '<div class="empty">No products found.</div>';

    document.querySelectorAll(".product .save")
      .forEach(b => b.addEventListener("click", saveProduct));

    document.querySelectorAll(".product .photo")
      .forEach(i => i.addEventListener("change", uploadPhoto));
  }

  // SAVE PRICE AND STOCK
  async function saveProduct(e) {
    const card = e.target.closest(".product");
    const id = card.dataset.id;

    const priceInput = card.querySelector(".rate").value;
    const stockInput = card.querySelector(".qty").value;

    const price = priceInput === "" ? null : Number(priceInput);
    const stock = Number(stockInput);
    const is_active = card.querySelector(".visible-on-site").checked;

    if (price !== null && (!Number.isFinite(price) || price < 0)) {
      alert("कृपया सही प्रति KG rate / price डालें।");
      return;
    }

    if (!Number.isInteger(stock) || stock < 0) {
      alert("कृपया सही Stock डालें।");
      return;
    }

    const patch = {
      price,
      stock,
      is_active
    };

    const button = card.querySelector(".save");
    button.disabled = true;
    button.textContent = "Saving...";

    const { error } = await db
      .from("products")
      .update(patch)
      .eq("id", id);

    button.disabled = false;
    button.textContent = "Save";

    if (error) {
      alert("Save Error: " + error.message);
      return;
    }

    const p = products.find(x => String(x.id) === String(id));
    if (p) Object.assign(p, patch);

    alert("Rate, Stock और Website Visibility Save हो गई! Stock 0 होने पर ग्राहक केवल सामान देख पाएँगे, खरीद नहीं पाएँगे।");
  }

  // UPLOAD PRODUCT PHOTO
  async function uploadPhoto(e) {
    const card = e.target.closest(".product");
    const id = card.dataset.id;
    const file = e.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert("कृपया Image File चुनें।");
      e.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Image 5 MB से छोटी होनी चाहिए।");
      e.target.value = "";
      return;
    }

    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${id}/${Date.now()}.${ext}`;

    e.target.disabled = true;

    const { error: uploadError } = await db.storage
      .from("product-images")
      .upload(path, file, {
        upsert: true,
        contentType: file.type
      });

    if (uploadError) {
      e.target.disabled = false;
      alert("Photo Upload Error: " + uploadError.message);
      return;
    }

    const { data } = db.storage
      .from("product-images")
      .getPublicUrl(path);

    const { error } = await db
      .from("products")
      .update({ image_url: data.publicUrl })
      .eq("id", id);

    e.target.disabled = false;

    if (error) {
      alert("Image Update Error: " + error.message);
      return;
    }

    const p = products.find(x => String(x.id) === String(id));
    if (p) p.image_url = data.publicUrl;

    card.querySelector("img").src = data.publicUrl;

    alert("Product Photo Update हो गई!");
  }

  // LOAD ORDERS
  async function loadOrders() {
    $("ordersList").textContent = "Loading orders...";

    const { data, error } = await db
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      $("ordersList").textContent =
        "Orders Error: " + error.message;
      return;
    }

    const orderRows = data || [];
    const orderCards = await Promise.all(orderRows.map(async o => {
        const status = o.status || "pending";
        const paymentStatus = o.payment_status || "pending_verification";
        const next = status === "pending" && paymentStatus === "verified"
          ? { value: "confirmed", label: "Confirm Order" }
          : status === "confirmed"
            ? { value: "packing", label: "Start Packing" }
            : status === "packing"
              ? { value: "out_for_delivery", label: "Out for Delivery" }
              : status === "out_for_delivery"
                ? { value: "delivered", label: "Mark as Delivered" }
                : null;
        const items = Array.isArray(o.items) ? o.items : [];
        let proofHtml = "<p><b>Payment Screenshot:</b> Not uploaded</p>";
        if (o.payment_proof_path) {
          const { data: proofData } = await db.storage.from("payment-proofs").createSignedUrl(o.payment_proof_path, 300);
          if (proofData?.signedUrl) proofHtml = `<p><b>Payment Screenshot:</b> <a href="${escapeHtml(proofData.signedUrl)}" target="_blank" rel="noopener">View screenshot (5 min link)</a></p>`;
        }
        const itemHtml = items.map(i => `<li>${escapeHtml(i.product_name_hi || i.name || i.product_name || "Item")} × ${escapeHtml(String(i.quantity || 1))} ${escapeHtml(i.unit || "")} — ₹${money(i.line_total || 0)}</li>`).join("");
        return `
          <article class="order">
            <div class="order-head">
              <strong>Order #${escapeHtml(String(o.id).slice(0, 8).toUpperCase())}</strong>
              <span>₹${money(o.total_amount ?? o.total ?? 0)}</span>
            </div>
            <p>${escapeHtml(o.customer_name || o.name || "Customer")} · ${escapeHtml(o.phone || "")}</p>
            <small>${escapeHtml(o.created_at || "")}</small>
            <p>${escapeHtml(o.address || o.delivery_address || "")}</p>
            <ul>${itemHtml || "<li>Order items details unavailable</li>"}</ul>
            <p><b>Current Status:</b> ${escapeHtml(status.replaceAll("_", " ").toUpperCase())}</p>
            <p><b>Payment:</b> ${escapeHtml(paymentStatus.replaceAll("_", " ").toUpperCase())} · UPI</p>
            ${proofHtml}
            ${status === "pending" && paymentStatus === "pending_verification" ? `<button type="button" class="order-action" data-id="${escapeHtml(o.id)}" data-payment="verified">Verify Payment</button><button type="button" class="order-action secondary" data-id="${escapeHtml(o.id)}" data-payment="rejected">Reject Payment</button>` : ""}
            ${next ? `<button type="button" class="order-action" data-id="${escapeHtml(o.id)}" data-next="${next.value}">${next.label}</button>` : (status === "delivered" ? '<strong class="order-done">✓ Delivered</strong>' : '<span>—</span>')}
          </article>`;
      }));
    $("ordersList").innerHTML = orderCards.length
      ? orderCards.join("")
      : '<div class="empty">अभी कोई Order नहीं है।</div>';

    document.querySelectorAll(".order-action").forEach(button => {
      button.addEventListener("click", async () => {
        const id = button.dataset.id;
        const nextStatus = button.dataset.next;
        const paymentDecision = button.dataset.payment;
        button.disabled = true;
        const patch = paymentDecision
          ? { payment_status: paymentDecision, payment_verified_at: paymentDecision === "verified" ? new Date().toISOString() : null, payment_verified_by: (await db.auth.getUser()).data?.user?.id || null, updated_at: new Date().toISOString() }
          : { status: nextStatus, updated_at: new Date().toISOString() };
        const { error } = await db.from("orders").update(patch).eq("id", id);
        button.disabled = false;
        if (error) {
          alert("Order Status Error: " + error.message);
          return;
        }
        await loadOrders();
      });
    });
  }

  // SEARCH
  $("search").addEventListener("input", renderProducts);

  $("categoryFilter").addEventListener(
    "change",
    renderProducts
  );

})();
                                  
