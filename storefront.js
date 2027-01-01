const SUPABASE_URL="https://ioedaeyumixrarymhwjc.supabase.co";
const SUPABASE_KEY="sb_publishable_bYjLhw2JD7D3r9Kxb9HWtg_CXK-YStX";
let sb=null;try{sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY)}catch(e){console.error("Supabase initialization failed",e)}
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function restProducts(params){
  const url=new URL(SUPABASE_URL+"/rest/v1/products");
  Object.entries(params).forEach(([k,v])=>url.searchParams.set(k,v));
  const response=await fetch(url.toString(),{headers:{apikey:SUPABASE_KEY,Authorization:"Bearer "+SUPABASE_KEY}});
  if(!response.ok)throw new Error("Catalogue API "+response.status+": "+(await response.text()).slice(0,240));
  return await response.json();
}
const icons={"Atta, Rice & Dal":"🌾","Oil & Ghee":"🫙","Masala & Dry Fruits":"🌶️","Dairy & Bakery":"🥛","Snacks & Biscuits":"🍪","Beverages":"🧃","Breakfast & Cereals":"🥣","Instant Food":"🍜","Personal Care":"🧴","Bath & Body":"🧼","Hair Care":"🪮","Home Cleaning":"🧹","Kitchen & Household":"🧽","Baby Care":"🍼","Health & Wellness":"🩹","Pooja Needs":"🪔","Stationery":"✏️","Pet Supplies":"🐾","Packaged Foods":"🥫","Frozen & Ready to Cook":"❄️","Sweets & Chocolates":"🍫","Electronics & Accessories":"🔋","Tobacco-free Pan & Mouth Fresheners":"🌿"};
let searchTimer=null,lastRecordedSearch='',allProducts=[],products=[],cart=read("im_new_cart",[]),orders=read("im_real_orders_v2",[]),wishlist=read("im_wishlist_v1",[]),category="All items",search="",storeAccepting=true,visibleCount=60;
function read(k,d){try{return JSON.parse(localStorage.getItem(k)||"null")??d}catch{return d}}
function money(n){return "₹"+Number(n||0).toFixed(0)}
function subtotal(){return cart.reduce((s,x)=>s+(products.find(p=>p.id===x.id)?.price||0)*x.qty,0)}
function fees(s){return {delivery:35,handling:15,small:0,night:0}}
function total(){const s=subtotal(),f=fees(s);return s+f.delivery+f.handling}
function persist(){localStorage.setItem("im_new_cart",JSON.stringify(cart));renderCart()}\nfunction saveWishlist(){localStorage.setItem("im_wishlist_v1",JSON.stringify(wishlist))}\nfunction toggleWishlist(id){wishlist=wishlist.includes(id)?wishlist.filter(x=>x!==id):[...wishlist,id];saveWishlist();renderProducts()}
function showModal(html){let m=$("imExtraModal");if(!m){m=document.createElement("div");m.id="imExtraModal";m.className="modal";m.innerHTML='<div class="modalCard"><button class="close" id="imExtraClose">×</button><div id="imExtraContent"></div></div>';document.body.append(m);m.addEventListener("click",e=>{if(e.target===m)m.classList.add("hidden")});m.querySelector("#imExtraClose").onclick=()=>m.classList.add("hidden")}m.classList.remove("hidden");$("imExtraContent").innerHTML=html}
const categorySections=[
{title:"Grocery & Kitchen",items:[
["Vegetables & Fruits","fruits-vegetables.webp",/vegetable|fruit|produce|fresh produce/i],
["Atta, Rice & Dal","atta-rice-dal.webp",/atta|flour|rava|rice|dal|pulse|poha|grain|besan|maida|sooji/i],
["Oil, Ghee & Masala","oil-ghee-masala.webp",/oil|ghee|masala|spice|seasoning/i],
["Dairy & Bread","dairy.webp",/dairy|milk|bread|paneer|butter|cheese|curd/i],
["Bakery & Biscuits","bakery-biscuits.webp",/bakery|cake|biscuit|cookie|rusk|toast/i],
["Dry Fruits & Cereals","dry-fruits-cereals.webp",/dry.?fruit|cereal|breakfast|oat|muesli|corn flakes|nuts/i],
["Plant Based Meat","instant-food.webp",/plant.?based|vegan meat|soya chaap|soy protein/i],
["Kitchenware & Appliances","electronics.webp",/kitchenware|kitchen|household|appliance|cookware|utensil/i]
]},
{title:"Snacks & Drinks",items:[
["Chips & Namkeen","chips-namkeen.webp",/chip|namkeen|snack|wafer|popcorn/i],
["Sweets & Chocolates","sweets-chocolates.webp",/sweet|chocolate|candy|mithai|confectionery/i],
["Drinks & Juices","drinks-juices.webp",/drink|juice|beverage|soft drink|water/i],
["Tea, Coffee & Milk Drinks","tea-coffee-milk-drinks.webp",/tea|coffee|milk drink|health drink|energy drink/i],
["Instant Food","instant-food.webp",/instant food|noodle|ready to cook|frozen|pasta|soup|vermicelli/i],
["Sauces & Spreads","sauces-spreads.webp",/sauce|spread|jam|nutella|ketchup|mayonnaise|pickle/i],
["Paan Corner","sweets-chocolates.webp",/paan|mouth freshener|tobacco-free|mukhwas/i],
["Ice Creams & More","ice-cream.webp",/ice cream|frozen dessert|cassata|cone|kulfi/i]
]},
{title:"Beauty & Personal Care",items:[
["Bath & Body","bath-body.webp",/bath|body|soap|handwash|shower|lotion|talc/i],
["Hair","hair.webp",/hair|shampoo|conditioner|hair oil|serum/i],
["Skin & Face","skin-face.webp",/skin|face|moistur|sunscreen|cleanser/i],
["Beauty & Cosmetics","skin-face.webp",/beauty|cosmetic|makeup|lipstick|kajal|foundation|nail paint/i],
["Feminine Hygiene","feminine-hygiene.webp",/feminine|sanitary|menstrual|period|tampon|panty liner/i],
["Baby Care","baby-care.webp",/baby|diaper|wipes|feeding essentials/i],
["Health & Pharma","feminine-hygiene.webp",/health|pharma|vitamin|wound care|cough|pain relief|digestive|sanitizer|adult diaper/i],
["Sexual Wellness","sexual-wellness.webp",/sexual wellness|condom|lubricant|delay spray|pregnancy test/i]
]},
{title:"Household Essentials",items:[
["Home & Lifestyle","home-lifestyle.webp",/home|lifestyle|pooja|pet supplies|decor|furnishing/i],
["Cleaners & Repellents","cleaners-repellents.webp",/cleaner|repellent|detergent|dishwash|laundry|garbage bag|toilet cleaner|floor cleaner|disinfectant/i],
["Electronics","electronics.webp",/electronic|charger|cable|headset|speaker|smart watch|trimmer|mobile|computer|earphone/i],
["Stationery & Games","stationery-games.webp",/stationery|game|toy|book|office needs|notebook|pen|pencil|arts & crafts|school|bag|magazine|diary/i]
]}
];
let selectedCategoryRule=null;
function matchesCategory(raw,rule,selectedName){
 const s=String(raw||"").toLowerCase();
 if(!rule)return true;
 if(rule.test(s))return true;
 const name=String(selectedName||"").toLowerCase();
 const aliases={
 "vegetables & fruits":["fruit","vegetable","produce"],
 "atta, rice & dal":["atta","flour","rava","rice","dal","pulse","poha","grain"],
 "oil, ghee & masala":["oil","ghee","masala","spice"],
 "dairy & bread":["dairy","milk","bread","bakery"],
 "bakery & biscuits":["bakery","cake","biscuit","cookie"],
 "dry fruits & cereals":["dry fruit","cereal","breakfast"],
 "plant based meat":["plant based","vegan","soya","soy"],
 "kitchenware & appliances":["kitchen","household","appliance","cookware"],
 "chips & namkeen":["chip","namkeen","snack","biscuit","cookie"],
 "sweets & chocolates":["sweet","chocolate","candy"],
 "drinks & juices":["drink","juice","beverage"],
 "tea, coffee & milk drinks":["tea","coffee","milk drink"],
 "instant food":["instant","noodle","ready to cook","frozen"],
 "sauces & spreads":["sauce","spread","jam","pickle"],
 "paan corner":["paan","mouth freshener","mukhwas"],
 "ice creams & more":["ice cream","frozen dessert"],
 "bath & body":["bath","body","soap","handwash","shower","lotion","fragrance","talc"],
 "hair":["hair","shampoo","conditioner"],
 "skin & face":["skin","face","sunscreen","moisturiser"],
 "beauty & cosmetics":["beauty","cosmetic","makeup","lipstick","kajal","foundation"],
 "feminine hygiene":["feminine","sanitary","menstrual","period"],
 "baby care":["baby","diaper","wipes"],
 "health & pharma":["health","pharma","vitamin","wound","cough","pain","digestive","sanitizer"],
 "sexual wellness":["sexual wellness","condom","lubricant","pregnancy test"],
 "home & lifestyle":["home","lifestyle","pooja","pet"],
 "cleaners & repellents":["cleaner","repellent","detergent","dishwash","laundry","garbage","toilet"],
 "electronics":["electronic","charger","cable","headset","speaker","watch","trimmer","mobile","computer"],
 "stationery & games":["stationery","game","toy","book","office","notebook","pen","pencil","school"]
 };
 return (aliases[name]||[]).some(x=>s.includes(x));
}
function renderCategories(){const html=categorySections.map(section=>'<section class="categorySection"><h2>'+esc(section.title)+'</h2><div class="categoryTiles">'+section.items.map(([name,img,rule])=>'<button class="catTile" data-category="'+esc(name)+'"><span class="catTileImage"><img src="'+img+'" alt="'+esc(name)+'" loading="lazy" onerror="this.style.display=\'none\'"></span><b>'+esc(name)+'</b></button>').join("")+'</div></section>').join("");$("categories").innerHTML='<button class="catTile allProducts" data-category="All items"><span class="catTileImage"><img src="category-all-items.webp" alt="All products"></span><b>All Products</b></button>'+html;document.querySelectorAll(".catTile").forEach(b=>b.onclick=()=>{category=b.dataset.category;selectedCategoryRule=category==="All items"?null:categorySections.flatMap(s=>s.items).find(x=>x[0]===category)?.[2]||null;visibleCount=60;renderCategories();renderProducts();$("productsHeading").textContent=category==="All items"?"All supermarket products":category;$("shop").scrollIntoView({behavior:"smooth",block:"start"})})}
function renderProducts(){let list=products.filter(p=>(category==="All items"||matchesCategory(p.category,selectedCategoryRule,category))&&[p.name_en,p.name_hi,p.brand,p.category,p.description,p.pack_size].join(" ").toLowerCase().includes(search));const sort=$("sortSelect").value;const priced=p=>Number(p.price)>0;if(sort==="low")list.sort((a,b)=>(Number(priced(b))-Number(priced(a)))||(a.price-b.price));else if(sort==="high")list.sort((a,b)=>(Number(priced(b))-Number(priced(a)))||(b.price-a.price));else if(sort==="az")list.sort((a,b)=>(Number(priced(b))-Number(priced(a)))||a.name_en.localeCompare(b.name_en));else list.sort((a,b)=>(Number(priced(b))-Number(priced(a)))||((b.search_count||0)-(a.search_count||0))||a.name_en.localeCompare(b.name_en));$("resultCount").textContent=list.length+" products";$("emptyState").classList.toggle("hidden",list.length>0);$("productGrid").innerHTML=list.map(p=>{const qty=cart.find(x=>x.id===p.id)?.qty||0;const available=p.is_active&&Number(p.price)>0&&p.stock>0;return '<article class="product"><span class="tag">'+(available?'ESTIMATED PRICE':'PRICE PENDING')+'</span><div class="productPic">'+(p.image_url?'<img src="'+esc(p.image_url)+'" alt="'+esc(p.name_en||p.name_hi)+'" loading="lazy" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'block\'"><span style="display:none">'+(icons[p.category]||"🛍️")+'</span>':(icons[p.category]||"🛍️"))+'</div><h3>'+esc(p.name_en||p.name_hi)+'</h3><div class="desc">'+esc(p.description||"Everyday essential from Indra MART.")+'</div><div class="size">'+esc(p.pack_size||"Pack size on product")+'</div><div class="priceRow"><div><span class="price">'+(available?money(p.price):"Price unavailable")+'</span><small class="estimate">Indicative estimate</small></div>'+'<button class="add" type="button" data-fav="'+p.id+'">'+(wishlist.includes(p.id)?"♥ Saved":"♡ Save")+'</button><button class="add" type="button" data-detail="'+p.id+'">Details</button>'+(available?'<button class="add" data-id="'+p.id+'">'+(qty?"ADD MORE +":"ADD +")+'</button>':'<button class="add" disabled>Unavailable</button>')+'</div></article>'}).join("");const more=$("loadMoreProducts");if(more){more.classList.add("hidden");}document.querySelectorAll(".add[data-id]").forEach(b=>b.onclick=()=>add(b.dataset.id));document.querySelectorAll("[data-fav]").forEach(b=>b.onclick=()=>toggleWishlist(b.dataset.fav));document.querySelectorAll("[data-detail]").forEach(b=>b.onclick=()=>{const p=products.find(x=>x.id===b.dataset.detail);if(!p)return;showModal('<span class="eyebrow">PRODUCT DETAILS</span><h2>'+esc(p.name_en||p.name_hi)+'</h2><p>'+esc(p.description||"Everyday essential from Indra MART.")+'</p><p><b>Brand:</b> '+esc(p.brand||"—")+'<br><b>Pack:</b> '+esc(p.pack_size||"—")+'<br><b>Category:</b> '+esc(p.category||"—")+'<br><b>Price:</b> '+money(p.price)+'</p><button class="primary" id="detailAdd">Add to cart</button>');$("detailAdd").onclick=()=>{add(p.id);$("imExtraModal").classList.add("hidden")}})}
function add(id){const p=products.find(x=>x.id===id);if(!p||p.stock<=0)return;const x=cart.find(x=>x.id===id);if(x){if(x.qty>=p.stock)return;x.qty++}else cart.push({id,qty:1});persist();renderProducts()}
function renderCart(){const count=cart.reduce((n,x)=>n+x.qty,0);$("cartCount").textContent=count;$("cartTotal").textContent=money(total());const openNow=isStoreHours()&&storeAccepting;$("checkoutBtn").disabled=!count||!openNow;$("checkoutBtn").textContent=openNow?"Continue to order":"Store closed — ordering unavailable";$("storeStatus").textContent=openNow?"STORE OPEN · Orders accepted 6 AM–12 AM":"STORE CLOSED · Opens at 6:00 AM";$("storeStatus").classList.toggle("closed",!openNow);$("cartItems").innerHTML=cart.length?cart.map(x=>{const p=products.find(p=>p.id===x.id);if(!p)return "";return '<div class="cartLine"><div class="cartEmoji">'+(icons[p.category]||"🛍️")+'</div><div><b>'+esc(p.name_en)+'</b><small>'+esc(p.pack_size)+' · '+money(p.price)+'</small></div><div class="qty"><button data-id="'+x.id+'" data-d="-1">−</button><b>'+x.qty+'</b><button data-id="'+x.id+'" data-d="1">+</button></div></div>'}).join(""):'<div class="empty">Your cart is empty.</div>';document.querySelectorAll(".qty button").forEach(b=>b.onclick=()=>{const x=cart.find(z=>z.id===b.dataset.id);if(!x)return;x.qty+=Number(b.dataset.d);if(x.qty<=0)cart=cart.filter(z=>z.id!==x.id);persist();renderProducts()});}
function openCart(){$("cartDrawer").classList.add("open");$("cartBackdrop").classList.remove("hidden")}
function closeCart(){$("cartDrawer").classList.remove("open");$("cartBackdrop").classList.add("hidden")}
function isStoreHours(){const h=Number(new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",hourCycle:"h23"}).format(new Date()));return h>=6&&h<24}function checkout(){document.getElementById("imFeeSummary")?.remove();if(!isStoreHours()||!storeAccepting){alert("Indra MART is closed. Orders are accepted from 6:00 AM to 12:00 midnight.");return}const s=subtotal(),f=fees(s);$("checkoutModal").classList.remove("hidden");$("checkoutModal").querySelector(".modalCard").insertAdjacentHTML("afterbegin",'<div class="checkoutFees" id="imFeeSummary"><b>Order summary</b><p>Subtotal '+money(s)+' · Delivery '+money(f.delivery)+' · Handling '+money(f.handling)+' +'</p><b>Estimated total: '+money(total())+'</b></div>');}
async function placeOrder(e){e.preventDefault();const btn=$("orderForm").querySelector('button[type="submit"]');btn.disabled=true;btn.textContent="Submitting…";const fd=new FormData(e.target);const items=cart.map(x=>({product_id:x.id,qty:x.qty}));const {data,error}=await sb.rpc("place_indra_storefront_order",{p_customer_name:String(fd.get("name")).trim(),p_phone:String(fd.get("phone")).trim(),p_address:String(fd.get("address")).trim(),p_items:items});if(error){btn.disabled=false;btn.textContent="Place order";const msg=error.message||"";$("orderResult").classList.remove("hidden");$("orderResult").textContent=msg.includes("STORE_CLOSED")?"Store is closed. Orders are accepted 6 AM–12 midnight.":msg.includes("INSUFFICIENT_STOCK")?"Some items are no longer available in the requested quantity. Please update your cart.":"Order could not be submitted. Please check details and try again.";return}const row=Array.isArray(data)?data[0]:data;if(!row?.tracking_token){btn.disabled=false;btn.textContent="Try again";return}orders.unshift({token:row.tracking_token,order_number:row.order_number,created_at:row.created_at});localStorage.setItem("im_real_orders_v2",JSON.stringify(orders));cart=[];persist();$("checkoutModal").classList.add("hidden");$("orderResult").classList.add("hidden");showModal('<h2>Order received!</h2><p>Your order has been securely saved to Indra MART.</p><div class="cartLine"><div><b>Order #'+row.order_number+'</b><small>'+money(row.total_amount)+' · Pending Admin confirmation</small></div></div><p>Payment method: UPI only. Pay only after Admin confirms the final amount. Official Indra MART UPI IDs:<br><b>indramartstore@okhdfcbank</b><br><b>indramartstore@oksbi</b><br>Please verify the beneficiary name as Indra MART before paying, then upload your payment screenshot below.</p><label>UPI payment screenshot</label><input class="field" type="file" id="proofFile" accept="image/jpeg,image/png,image/webp"><button class="primary" id="uploadProof" type="button">Upload payment proof</button><p id="proofMessage" class="muted">JPG, PNG or WEBP · maximum 5 MB</p><button class="primary" id="imViewOrders" type="button">View my orders</button>');$("imViewOrders").onclick=showOrders;$("uploadProof").onclick=async()=>{const file=$("proofFile").files[0];if(!file){$("proofMessage").textContent="Please select your UPI payment screenshot.";return}if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024){$("proofMessage").textContent="Use JPG, PNG or WEBP image up to 5 MB.";return}const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";const path="order-proofs/"+row.tracking_token+"/"+crypto.randomUUID()+"."+ext;const button=$("uploadProof");button.disabled=true;button.textContent="Uploading…";const {data,error}=await sb.storage.from("payment-proofs").upload(path,file,{contentType:file.type,upsert:false});if(error){button.disabled=false;button.textContent="Try upload again";$("proofMessage").textContent="Upload failed: "+error.message;return}const {error:attachError}=await sb.rpc("attach_indra_payment_proof",{p_token:row.tracking_token,p_path:data.path});button.disabled=false;button.textContent="Upload payment proof";$("proofMessage").textContent=attachError?"File uploaded but could not attach to order. Contact Indra MART.":"Payment proof uploaded. Admin will verify it manually.";};renderProducts()}
async function showOrders(){showModal('<h2>My Orders</h2><p>Refreshing order status…</p>');if(!orders.length){$("imExtraContent").innerHTML="<h2>My Orders</h2><p>No orders saved on this device yet.</p>";return}const results=await Promise.all(orders.map(async o=>{const {data,error}=await sb.rpc("get_order_status_by_tracking_token",{p_token:o.token});return {o,row:error?null:(Array.isArray(data)?data[0]:data)}}));$("imExtraContent").innerHTML="<h2>My Orders</h2>"+results.map(({o,row})=>row?'<div class="cartLine"><div><b>Order #'+esc(row.order_number||o.order_number)+'</b><small>'+esc(String(row.status||"pending").replaceAll("_"," "))+' · '+money(row.total_amount)+'</small></div></div>':'<div class="cartLine"><div><b>Order #'+esc(o.order_number)+'</b><small>Unable to refresh status</small></div></div>').join("")}
function login(){showModal('<h2>Customer sign in</h2><p>Sign in using your Indian mobile number and OTP.</p><form id="otpForm"><label>Mobile number</label><input class="field" id="otpPhone" inputmode="numeric" maxlength="10" pattern="[0-9]{10}" placeholder="10-digit mobile number" required><button class="primary" type="submit">Send OTP</button></form><form id="verifyForm" class="hidden"><label>Enter OTP</label><input class="field" id="otpCode" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" placeholder="6-digit OTP" required><button class="primary" type="submit">Verify OTP</button></form><p id="otpMessage" class="muted">SMS OTP requires phone authentication and an SMS provider enabled in Supabase.</p>');$("otpForm").onsubmit=async e=>{e.preventDefault();const phone="+91"+$("otpPhone").value.trim();const {error}=await sb.auth.signInWithOtp({phone});$("otpMessage").textContent=error?("OTP could not be sent: "+error.message):"OTP sent. Check your phone.";if(!error)$("verifyForm").classList.remove("hidden")};$("verifyForm").onsubmit=async e=>{e.preventDefault();const phone="+91"+$("otpPhone").value.trim();const {data,error}=await sb.auth.verifyOtp({phone,token:$("otpCode").value.trim(),type:"sms"});$("otpMessage").textContent=error?("Verification failed: "+error.message):"Signed in successfully.";if(data?.session){$("accountOpen").textContent="Account ✓";setTimeout(()=>$("imExtraModal").classList.add("hidden"),900)}}}
async function loadActiveProducts(){
  const columns="id,name_en,name_hi,category,brand,pack_size,description,image_url,price,stock,is_active";
  const readRest=async()=>{
    const rows=[];let from=0;
    while(true){
      const batch=await restProducts({select:columns,is_active:"eq.true",order:"name_en.asc",limit:"500",offset:String(from)});
      rows.push(...(batch||[]));
      if(!batch||batch.length<500)break;
      from+=500;
    }
    return rows;
  };
  if(sb){
    try{
      const rows=[];let from=0;
      while(true){
        const result=await sb.from("products").select(columns).eq("is_active",true).order("name_en",{ascending:true}).range(from,from+499);
        if(result.error)throw result.error;
        const batch=result.data||[];rows.push(...batch);
        if(batch.length<500)break;
        from+=500;
      }
      if(rows.length)return rows;
      console.warn("Supabase client returned no products; trying REST fallback");
    }catch(error){console.error("Supabase client catalogue failed; trying REST fallback",error)}
  }
  return await readRest();
}
async function init(){
  renderCategories();
  $("productsHeading").textContent="Loading products…";
  $("emptyState").classList.add("hidden");
  try{
    allProducts=await loadActiveProducts();
    products=allProducts;
  }catch(error){
    console.error("Product catalogue load failed",error);
    $("productsHeading").textContent="Catalogue connection problem";
    $("emptyState").textContent="Products load nahi ho paaye: "+(error.message||String(error))+". Please refresh the page.";
    $("emptyState").classList.remove("hidden");
    $("resultCount").textContent="Catalogue unavailable";
    return;
  }
  if(!products.length){
    $("productsHeading").textContent="No active products";
    $("emptyState").textContent="Database se active products nahi mile. Admin se catalogue status check karein.";
    $("emptyState").classList.remove("hidden");
  }
  renderCategories();renderProducts();renderCart();
  if(sb){try{const controls=await sb.from("store_controls").select("accepting_orders").eq("id",1).maybeSingle();storeAccepting=controls.data?.accepting_orders!==false;}catch(error){console.warn("Store controls unavailable; keeping default order status",error)}}
  renderCart();setInterval(renderCart,30000);
  $("accountOpen").onclick=login;$("ordersOpen").onclick=showOrders;const favBtn=$("wishlistOpen");if(favBtn)favBtn.onclick=()=>{products=allProducts.filter(p=>wishlist.includes(p.id));category="All items";search="";$("searchInput").value="";$("productsHeading").textContent="Your saved items";renderProducts();$("shop").scrollIntoView({behavior:"smooth"})};
  $("loadMoreProducts").onclick=()=>{visibleCount+=60;renderProducts()};
  $("searchInput").oninput=e=>{
    search=e.target.value.trim().toLowerCase();category="All items";selectedCategoryRule=null;visibleCount=60;renderCategories();
    if(searchTimer)clearTimeout(searchTimer);
    if(!search){products=allProducts;$("productsHeading").textContent="Popular & recommended products";renderProducts();return}
    $("productsHeading").textContent="Searching products…";$("productGrid").innerHTML="";$("emptyState").classList.add("hidden");
    searchTimer=setTimeout(async()=>{
      const q=search.trim();if(!q)return;
      const fields=["name_en","name_hi","brand","category","description","pack_size"];
      const tokens=q.normalize("NFKC").split(/\\s+/).filter(Boolean);
      const localRows=allProducts.filter(p=>{
        const haystack=fields.map(field=>p[field]||"").join(" ").normalize("NFKC").toLocaleLowerCase("en-IN");
        return tokens.every(token=>haystack.includes(token));
      });
      let rows=localRows;
      if(!rows.length){
        const safe=q.replace(/[,*()]/g," ").trim();
        const clauses=fields.map(field=>field+".ilike.*"+safe+"*").join(",");
        try{rows=await restProducts({select:"id,name_en,name_hi,category,brand,pack_size,description,image_url,price,stock,is_active",is_active:"eq.true",or:"("+clauses+")",limit:"500"})}
        catch(error){console.error("Search query failed",error);rows=[];}
      }
      products=rows||[];
      $("productsHeading").textContent="Search results for “"+q+"”";
      renderProducts();
      if(q.length>=2&&q!==lastRecordedSearch){lastRecordedSearch=q;if(sb)await sb.rpc("record_indra_product_search",{p_query:q})}
    },350);
  };
  $("sortSelect").onchange=renderProducts;$("cartOpen").onclick=openCart;$("cartClose").onclick=closeCart;$("cartBackdrop").onclick=closeCart;$("checkoutBtn").onclick=checkout;$("modalClose").onclick=()=>$("checkoutModal").classList.add("hidden");$("orderForm").onsubmit=placeOrder;
  if(sb){const {data:session}=await sb.auth.getSession();if(session?.session)$("accountOpen").textContent="Account ✓";}
}
init();