const $=s=>document.querySelector(s);
let token=localStorage.getItem("stayease_token")||"";
let currentUser=null, listings=[];
const money=n=>"PKR "+Number(n).toLocaleString("en-PK");
const api=async(url,opts={})=>{
  const headers={"Content-Type":"application/json",...(opts.headers||{})};
  if(token) headers.Authorization="Bearer "+token;
  const r=await fetch(url,{...opts,headers});
  const data=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(data.error||"Something went wrong.");
  return data;
};
function toast(msg){const el=$("#toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),3200)}
function openModal(html){$("#modalContent").innerHTML=html;$("#modalBackdrop").classList.remove("hidden")}
function closeModal(){$("#modalBackdrop").classList.add("hidden")}
$("#closeModal").onclick=closeModal;$("#modalBackdrop").onclick=e=>{if(e.target.id==="modalBackdrop")closeModal()};
function listingCard(x){return `<article class="listing-card"><div class="card-image"><img src="${x.image}" alt="${x.title}" loading="lazy"><span class="tag">${x.category}</span><span class="rating">★ ${Number(x.rating).toFixed(1)}</span></div><div class="card-body"><div class="card-meta">${x.city} · VERIFIED LISTING</div><h3>${x.title}</h3><div class="card-location">⌖ ${x.address}</div><div class="card-bottom"><div class="price">${money(x.price)} <small>/ ${x.price_unit}</small></div><button data-detail="${x.id}">View details →</button></div></div></article>`}
async function loadListings(){
  const category=$("#categoryInput").value,city=$("#cityInput").value.trim();
  $("#listingGrid").innerHTML='<div class="loading">Finding lovely places for you…</div>';
  try{listings=await api(`/api/listings?category=${encodeURIComponent(category)}&city=${encodeURIComponent(city)}`);renderListings()}
  catch(e){$("#listingGrid").innerHTML='<div class="loading">Could not load listings. Please refresh the page.</div>';toast(e.message)}
}
function renderListings(){ $("#listingGrid").innerHTML=listings.length?listings.map(listingCard).join(""):'<div class="loading">No listings found. Try another category or city.</div>'; }
$("#searchBtn").onclick=loadListings;$("#showAllBtn").onclick=()=>{ $("#categoryInput").value="All";$("#cityInput").value="";loadListings()};
$("#quickFilters").onclick=e=>{const b=e.target.closest("[data-cat]");if(!b)return;$("#quickFilters").querySelectorAll("button").forEach(x=>x.classList.remove("active"));b.classList.add("active");$("#categoryInput").value=b.dataset.cat;loadListings()};
$("#cleaningLink").onclick=()=>{ $("#categoryInput").value="Cleaning";loadListings()};
$("#listingGrid").onclick=e=>{const b=e.target.closest("[data-detail]");if(b)showDetail(Number(b.dataset.detail))};
async function showDetail(id){
  const x=listings.find(v=>v.id===id);if(!x)return;
  openModal(`<div class="eyebrow dark-eye">${x.category} · ${x.city}</div><h2>${x.title}</h2><img class="detail-image" src="${x.image}"><p>${x.description}</p><p>⌖ ${x.address} &nbsp; · &nbsp; ★ ${x.rating}</p><div class="detail-price">${money(x.price)} <small>/ ${x.price_unit}</small></div><button class="btn btn-primary" id="bookNow">Continue to booking →</button>`);
  $("#bookNow").onclick=()=>bookingForm(x);
}
function bookingForm(x){
  if(!token){toast("Please log in or create an account to book.");authModal("login");return}
  const today=new Date().toISOString().slice(0,10);
  const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
  openModal(`<div class="eyebrow dark-eye">YOUR RESERVATION</div><h2>Book ${x.title}</h2><p>Choose your dates and details. Your total will be calculated before payment.</p><form class="form" id="bookingForm"><label>Start date<input type="date" name="start_date" min="${today}" value="${today}" required></label><label>${x.price_unit==="hour"?"End date & time":"Check-out date"}<input type="${x.price_unit==="hour"?"datetime-local":"date"}" name="end_date" min="${tomorrow}" value="${x.price_unit==="hour"?new Date(Date.now()+3600000).toISOString().slice(0,16):tomorrow}" required></label><label>Guests / people<input type="number" name="guests" min="1" max="20" value="1"></label><button class="btn btn-primary">Create booking request →</button></form>`);
  $("#bookingForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{const b=await api("/api/bookings",{method:"POST",body:JSON.stringify({listing_id:x.id,start_date:f.get("start_date"),end_date:f.get("end_date"),guests:f.get("guests")})});openModal(`<div class="eyebrow dark-eye">REQUEST CREATED</div><h2>You're one step closer.</h2><p>Your booking request #${b.id} has been created. Total: <b>${money(b.total)}</b>. Continue to secure card checkout, or view your bookings.</p><div class="form"><button class="btn btn-primary" id="payNow">Pay by card →</button><button class="btn btn-outline" id="bookingsAfter">View my bookings</button></div>`);$("#payNow").onclick=async()=>{try{const p=await api("/api/payments/checkout",{method:"POST",body:JSON.stringify({booking_id:b.id})});location.href=p.url}catch(err){toast(err.message)}};$("#bookingsAfter").onclick=showBookings}catch(err){toast(err.message)}};
}
function authModal(mode="login"){
  const isLogin=mode==="login";
  openModal(`<div class="eyebrow dark-eye">WELCOME TO STAYEASE</div><h2>${isLogin?"Welcome back.":"Create your account."}</h2><p>${isLogin?"Sign in to manage your reservations.":"A few details and you're ready to discover more."}</p><form class="form" id="authForm">${isLogin?"":'<label>Your name<input name="name" required autocomplete="name"></label>'}<label>Email address<input type="email" name="email" required autocomplete="email"></label><label>Password<input type="password" name="password" minlength="8" required autocomplete="${isLogin?"current-password":"new-password"}"></label><button class="btn btn-primary">${isLogin?"Log in →":"Create account →"}</button></form><p class="switch-line">${isLogin?"New to StayEase?":"Already have an account?"} <a id="switchAuth">${isLogin?"Create an account":"Log in"}</a></p>`);
  $("#switchAuth").onclick=()=>authModal(isLogin?"register":"login");
  $("#authForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),body=Object.fromEntries(f.entries());try{if(isLogin){const r=await api("/api/auth/login",{method:"POST",body:JSON.stringify(body)});setSession(r);closeModal();toast("Welcome back, "+r.user.name)}else{const r=await api("/api/auth/register",{method:"POST",body:JSON.stringify(body)});verifyModal(r.email,r.dev_otp)}}catch(err){toast(err.message)}};
}
function verifyModal(email,devOtp){
  openModal(`<div class="eyebrow dark-eye">ONE QUICK CHECK</div><h2>Verify your email.</h2><p>Enter the six-digit code sent to <b>${email}</b>. ${devOtp?`<br><br><b>Development test code: ${devOtp}</b>`:"Check your inbox for the code."}</p><form class="form" id="verifyForm"><label>Verification code<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label><button class="btn btn-primary">Verify email →</button></form>`);
  $("#verifyForm").onsubmit=async e=>{e.preventDefault();try{const r=await api("/api/auth/verify",{method:"POST",body:JSON.stringify({email,code:new FormData(e.target).get("code")})});setSession(r);closeModal();toast("Email verified. Welcome to StayEase!")}catch(err){toast(err.message)}};
}
function setSession(r){token=r.token;currentUser=r.user;localStorage.setItem("stayease_token",token);$("#authBtn").textContent=r.user.name.split(" ")[0];}
async function showBookings(){
  if(!token){authModal("login");return}
  try{const rows=await api("/api/bookings");openModal(`<div class="eyebrow dark-eye">YOUR STAYEASE ACCOUNT</div><h2>My bookings</h2><p>Review your reservations and payment status.</p>${rows.length?rows.map(b=>`<div class="booking-row"><div><b>${b.title}</b><br>${b.start_date} → ${b.end_date}<br><span class="status">${b.status} · ${b.payment_status}</span></div><div><b>${money(b.total)}</b>${b.status==="pending"&&b.payment_status!=="paid"?`<br><a href="#" data-cancel="${b.id}">Cancel</a>`:""}</div></div>`).join(""):'<p>You have no bookings yet. Explore a place to get started.</p>'}<div class="form"><button class="btn btn-outline" id="logoutBtn">Log out</button></div>`);$("#logoutBtn").onclick=()=>{token="";currentUser=null;localStorage.removeItem("stayease_token");$("#authBtn").textContent="Log in";closeModal();toast("You have logged out.")}}catch(e){toast(e.message)}
}
$("#modalContent").onclick=async e=>{const a=e.target.closest("[data-cancel]");if(a){e.preventDefault();try{await api(`/api/bookings/${a.dataset.cancel}/cancel`,{method:"POST"});toast("Booking cancelled.");showBookings()}catch(err){toast(err.message)}}};
async function adminPanel(){
  try{const r=await api("/api/admin/overview");openModal(`<div class="eyebrow dark-eye">STAYEASE CONTROL CENTRE</div><h2>Admin dashboard</h2><div class="admin-stats"><div class="stat"><b>${r.stats.users}</b><span>Registered users</span></div><div class="stat"><b>${r.stats.bookings}</b><span>Total bookings</span></div><div class="stat"><b>${money(r.stats.revenue)}</b><span>Paid revenue</span></div><div class="stat"><b>${r.stats.pending}</b><span>Pending requests</span></div></div><h3>Recent bookings</h3>${r.bookings.map(b=>`<div class="booking-row"><div><b>${b.title}</b><br>${b.customer} · ${b.start_date}<br><span class="status">${b.status} · ${b.payment_status}</span></div><div>${money(b.total)}<br><select data-status="${b.id}"><option ${b.status==="pending"?"selected":""}>pending</option><option ${b.status==="confirmed"?"selected":""}>confirmed</option><option ${b.status==="completed"?"selected":""}>completed</option><option ${b.status==="cancelled"?"selected":""}>cancelled</option></select></div></div>`).join("")}<h3 style="margin-top:22px">Add a listing</h3><form class="form" id="addListing"><label>Title<input name="title" required></label><label>Category<select name="category"><option>Hotel</option><option>Resort</option><option>Hostel</option><option>Cleaning</option></select></label><label>City<input name="city" required></label><label>Address<input name="address"></label><label>Description<input name="description"></label><label>Price (PKR)<input name="price" type="number" min="1" required></label><label>Price unit<select name="price_unit"><option>night</option><option>hour</option></select></label><label>Image URL<input name="image" type="url" required></label><button class="btn btn-primary">Add listing</button></form>`);$("#modalContent").querySelectorAll("[data-status]").forEach(s=>s.onchange=async()=>{try{await api(`/api/admin/bookings/${s.dataset.status}`,{method:"PATCH",body:JSON.stringify({status:s.value})});toast("Booking status updated.")}catch(e){toast(e.message)}});$("#addListing").onsubmit=async e=>{e.preventDefault();try{await api("/api/admin/listings",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target).entries()))});toast("Listing added.");loadListings();adminPanel()}catch(err){toast(err.message)}}}catch(e){toast(e.message)}
}
$("#authBtn").onclick=()=>token? (currentUser?.role==="admin"?adminPanel():showBookings()):authModal("login");
$("#myBookingsBtn").onclick=showBookings;
$("#menuBtn").onclick=()=>toast("Use the search and section links to explore StayEase.");
$("#year").textContent=new Date().getFullYear();
const today=new Date().toISOString().slice(0,10);$("#startDate").min=today;$("#startDate").value=today;$("#endDate").min=today;$("#endDate").value=new Date(Date.now()+86400000).toISOString().slice(0,10);
(async()=>{try{const u=await api("/api/me");currentUser=u;$("#authBtn").textContent=u.name.split(" ")[0]}catch{token="";localStorage.removeItem("stayease_token")}loadListings();})();
const params=new URLSearchParams(location.search);
if(params.get("payment")==="success")toast("Payment submitted. Booking confirmation will update after secure gateway verification.");
if(params.get("payment")==="cancelled")toast("Payment was cancelled. Your booking request is still available.");
