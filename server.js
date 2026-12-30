require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");
const nodemailer = require("nodemailer");
const Stripe = require("stripe");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || "dev-only-change-this-secret";
const APP_URL = process.env.APP_URL || `http://localhost:${PORT}`;
const dbFile = path.resolve(process.env.DATABASE_FILE || "./data/stayease.sqlite");
fs.mkdirSync(path.dirname(dbFile), { recursive: true });
const db = new Database(dbFile);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS otps (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  city TEXT NOT NULL,
  address TEXT NOT NULL,
  description TEXT NOT NULL,
  price REAL NOT NULL,
  price_unit TEXT NOT NULL,
  rating REAL NOT NULL DEFAULT 4.6,
  image TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  listing_id INTEGER NOT NULL REFERENCES listings(id),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  guests INTEGER NOT NULL DEFAULT 1,
  total REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  payment_session TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);

const seed = db.prepare("SELECT COUNT(*) AS n FROM listings").get();
if (!seed.n) {
  const insert = db.prepare(`INSERT INTO listings
    (title,category,city,address,description,price,price_unit,rating,image) VALUES
    (@title,@category,@city,@address,@description,@price,@price_unit,@rating,@image)`);
  const data = [
    ["The Grand Pearl Hotel","Hotel","Karachi","Clifton, Karachi","A refined city stay with spacious rooms, breakfast and attentive service.",18500,"night",4.9,"https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1000&q=85"],
    ["Azure Bay Resort","Resort","Karachi","Hawksbay Road, Karachi","A relaxing coastal escape with poolside dining and family suites.",26500,"night",4.8,"https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1000&q=85"],
    ["The Urban Nest Hostel","Hostel","Lahore","Gulberg, Lahore","A social, comfortable hostel with clean shared spaces and private rooms.",4200,"night",4.7,"https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1000&q=85"],
    ["Serene Suites","Hotel","Islamabad","F-6, Islamabad","Quiet boutique suites close to the city's best dining and attractions.",22000,"night",4.9,"https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=1000&q=85"],
    ["Palm & Pine Retreat","Resort","Murree","Lower Topa, Murree","Mountain views, warm interiors and a peaceful weekend atmosphere.",19500,"night",4.8,"https://images.unsplash.com/photo-1445019980597-93fa8acb246c?auto=format&fit=crop&w=1000&q=85"],
    ["FreshNest Home Cleaning","Cleaning","Karachi","Available across Karachi","Professional home cleaning with trained teams and flexible scheduling.",3500,"hour",4.8,"https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=1000&q=85"],
    ["BrightSpace Deep Clean","Cleaning","Lahore","Available across Lahore","Detailed kitchen, bathroom and full-home deep cleaning service.",5500,"hour",4.7,"https://images.unsplash.com/photo-1527515637462-cff94eecc1ac?auto=format&fit=crop&w=1000&q=85"],
    ["Executive Stay Hostel","Hostel","Islamabad","G-9, Islamabad","Affordable private and shared accommodation for short stays.",5000,"night",4.6,"https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1000&q=85"],
    ["The Heritage House","Hotel","Lahore","Mall Road, Lahore","Classic hospitality with modern comfort in a central location.",16000,"night",4.7,"https://images.unsplash.com/photo-1564501049412-61c2a3083791?auto=format&fit=crop&w=1000&q=85"]
  ];
  const tx = db.transaction(rows => rows.forEach(r => insert.run({
    title:r[0],category:r[1],city:r[2],address:r[3],description:r[4],
    price:r[5],price_unit:r[6],rating:r[7],image:r[8]
  })));
  tx(data);
}

const adminEmail = (process.env.ADMIN_EMAIL || "").toLowerCase().trim();
if (adminEmail && process.env.ADMIN_PASSWORD) {
  const exists = db.prepare("SELECT id FROM users WHERE email=?").get(adminEmail);
  if (!exists) {
    const hash = bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12);
    db.prepare("INSERT INTO users(name,email,password_hash,role,verified) VALUES(?,?,?,?,1)")
      .run(process.env.ADMIN_NAME || "Administrator", adminEmail, hash, "admin");
  }
}

const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
let mailer = null;
if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
  mailer = nodemailer.createTransport({
    host:process.env.SMTP_HOST, port:Number(process.env.SMTP_PORT || 587),
    secure:String(process.env.SMTP_SECURE).toLowerCase()==="true",
    auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}
  });
}
async function sendMail(to, subject, text) {
  if (!mailer) return false;
  await mailer.sendMail({from:process.env.MAIL_FROM || process.env.SMTP_USER,to,subject,text});
  return true;
}
function tokenFor(user) {
  return jwt.sign({id:user.id,email:user.email,role:user.role},JWT_SECRET,{expiresIn:"7d"});
}
function auth(req,res,next) {
  const value=(req.headers.authorization || "").replace(/^Bearer\s+/i,"");
  try { req.user=jwt.verify(value,JWT_SECRET); next(); }
  catch { res.status(401).json({error:"Please sign in to continue."}); }
}
function admin(req,res,next) {
  if(req.user.role!=="admin") return res.status(403).json({error:"Admin access required."});
  next();
}
const limiter=rateLimit({windowMs:15*60*1000,limit:80,standardHeaders:true,legacyHeaders:false});
app.use(helmet({contentSecurityPolicy:false}));
app.use(limiter);
app.post("/api/payments/webhook",express.raw({type:"application/json"}),async(req,res)=>{
  if(!stripe || !process.env.STRIPE_WEBHOOK_SECRET) return res.status(503).send("Payments are not configured");
  let event;
  try { event=stripe.webhooks.constructEvent(req.body,req.headers["stripe-signature"],process.env.STRIPE_WEBHOOK_SECRET); }
  catch(e){ return res.status(400).send(`Webhook Error: ${e.message}`); }
  if(event.type==="checkout.session.completed"){
    const session=event.data.object;
    db.prepare("UPDATE bookings SET payment_status='paid',status='confirmed' WHERE payment_session=?").run(session.id);
  }
  res.json({received:true});
});
app.use(express.json({limit:"200kb"}));
app.use(express.static(path.join(__dirname,"public")));

app.get("/api/health",(req,res)=>res.json({ok:true,service:"StayEase API"}));
app.get("/api/listings",(req,res)=>{
  const {category,city,q}=req.query;
  let sql="SELECT id,title,category,city,address,description,price,price_unit,rating,image FROM listings WHERE active=1";
  const args=[];
  if(category && category!=="All"){sql+=" AND category=?";args.push(category);}
  if(city){sql+=" AND city LIKE ?";args.push(`%${city}%`);}
  if(q){sql+=" AND (title LIKE ? OR city LIKE ? OR description LIKE ?)";args.push(`%${q}%`,`%${q}%`,`%${q}%`);}
  res.json(db.prepare(sql+" ORDER BY rating DESC").all(...args));
});

app.post("/api/auth/register",async(req,res)=>{
  const {name,email,password}=req.body;
  if(!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length<8)
    return res.status(400).json({error:"Enter a name, valid email and password of at least 8 characters."});
  const normalized=email.toLowerCase().trim();
  if(db.prepare("SELECT id FROM users WHERE email=?").get(normalized)) return res.status(409).json({error:"An account with this email already exists."});
  const hash=await bcrypt.hash(password,12);
  const info=db.prepare("INSERT INTO users(name,email,password_hash) VALUES(?,?,?)").run(name.trim(),normalized,hash);
  const code=String(Math.floor(100000+Math.random()*900000));
  db.prepare("INSERT OR REPLACE INTO otps(email,code_hash,expires_at,attempts) VALUES(?,?,?,0)")
    .run(normalized,await bcrypt.hash(code,10),Date.now()+10*60*1000);
  let mailed=false;
  try { mailed=await sendMail(normalized,"Your StayEase verification code",`Your verification code is ${code}. It expires in 10 minutes.`); } catch(e){ console.error("Mail error:",e.message); }
  const payload={message:"Account created. Verify your email to activate it.",email:normalized};
  if(!mailed && process.env.NODE_ENV!=="production") payload.dev_otp=code;
  res.status(201).json(payload);
});
app.post("/api/auth/verify",async(req,res)=>{
  const email=String(req.body.email||"").toLowerCase().trim(), code=String(req.body.code||"").trim();
  const record=db.prepare("SELECT * FROM otps WHERE email=?").get(email);
  if(!record || record.expires_at<Date.now() || record.attempts>=5) return res.status(400).json({error:"Code expired or unavailable. Register again or request a new code."});
  if(!(await bcrypt.compare(code,record.code_hash))){
    db.prepare("UPDATE otps SET attempts=attempts+1 WHERE email=?").run(email);
    return res.status(400).json({error:"Incorrect verification code."});
  }
  db.prepare("UPDATE users SET verified=1 WHERE email=?").run(email);
  db.prepare("DELETE FROM otps WHERE email=?").run(email);
  const user=db.prepare("SELECT id,name,email,role FROM users WHERE email=?").get(email);
  res.json({token:tokenFor(user),user});
});
app.post("/api/auth/login",async(req,res)=>{
  const email=String(req.body.email||"").toLowerCase().trim();
  const user=db.prepare("SELECT * FROM users WHERE email=?").get(email);
  if(!user || !(await bcrypt.compare(String(req.body.password||""),user.password_hash))) return res.status(401).json({error:"Email or password is incorrect."});
  if(!user.verified) return res.status(403).json({error:"Please verify your email before signing in."});
  res.json({token:tokenFor(user),user:{id:user.id,name:user.name,email:user.email,role:user.role}});
});
app.get("/api/me",auth,(req,res)=>{
  const user=db.prepare("SELECT id,name,email,role,verified FROM users WHERE id=?").get(req.user.id);
  if(!user) return res.status(404).json({error:"Account not found."});
  res.json(user);
});

app.post("/api/bookings",auth,(req,res)=>{
  const {listing_id,start_date,end_date,guests=1}=req.body;
  const listing=db.prepare("SELECT * FROM listings WHERE id=? AND active=1").get(Number(listing_id));
  if(!listing) return res.status(404).json({error:"Listing not found."});
  if(!start_date || !end_date || new Date(end_date)<new Date(start_date)) return res.status(400).json({error:"Choose valid booking dates."});
  const start=new Date(start_date),end=new Date(end_date);
  let units=listing.price_unit==="hour"?Math.max(1,Math.ceil((end-start)/3600000)):Math.max(1,Math.ceil((end-start)/86400000));
  const total=Math.round(listing.price*units*100)/100;
  const info=db.prepare("INSERT INTO bookings(user_id,listing_id,start_date,end_date,guests,total) VALUES(?,?,?,?,?,?)")
    .run(req.user.id,listing.id,start_date,end_date,Math.max(1,Number(guests)),total);
  res.status(201).json({id:info.lastInsertRowid,total,price_unit:listing.price_unit,status:"pending",message:"Booking request created."});
});
app.get("/api/bookings",auth,(req,res)=>{
  const rows=db.prepare(`SELECT b.*,l.title,l.city,l.image,l.category FROM bookings b JOIN listings l ON l.id=b.listing_id
    WHERE b.user_id=? ORDER BY b.created_at DESC`).all(req.user.id);
  res.json(rows);
});
app.post("/api/bookings/:id/cancel",auth,(req,res)=>{
  const b=db.prepare("SELECT * FROM bookings WHERE id=? AND user_id=?").get(Number(req.params.id),req.user.id);
  if(!b) return res.status(404).json({error:"Booking not found."});
  if(b.payment_status==="paid") return res.status(400).json({error:"Paid bookings must be refunded by support before cancellation."});
  db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(b.id);
  res.json({message:"Booking cancelled."});
});
app.post("/api/payments/checkout",auth,async(req,res)=>{
  if(!stripe) return res.status(503).json({error:"Card checkout is not configured yet. Add STRIPE_SECRET_KEY to the server environment. No card details are stored by StayEase."});
  const b=db.prepare(`SELECT b.*,l.title FROM bookings b JOIN listings l ON l.id=b.listing_id WHERE b.id=? AND b.user_id=?`).get(Number(req.body.booking_id),req.user.id);
  if(!b) return res.status(404).json({error:"Booking not found."});
  const session=await stripe.checkout.sessions.create({
    mode:"payment",payment_method_types:["card"],
    customer_email:req.user.email,
    line_items:[{price_data:{currency:"pkr",product_data:{name:`StayEase booking: ${b.title}`},unit_amount:Math.round(b.total*100)},quantity:1}],
    success_url:`${APP_URL}/?payment=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url:`${APP_URL}/?payment=cancelled`
  });
  db.prepare("UPDATE bookings SET payment_session=? WHERE id=?").run(session.id,b.id);
  res.json({url:session.url});
});

app.get("/api/admin/overview",auth,admin,(req,res)=>{
  const stats={
    users:db.prepare("SELECT COUNT(*) n FROM users WHERE role='user'").get().n,
    bookings:db.prepare("SELECT COUNT(*) n FROM bookings").get().n,
    revenue:db.prepare("SELECT COALESCE(SUM(total),0) n FROM bookings WHERE payment_status='paid'").get().n,
    pending:db.prepare("SELECT COUNT(*) n FROM bookings WHERE status='pending'").get().n
  };
  const bookings=db.prepare(`SELECT b.*,u.name AS customer,u.email,l.title FROM bookings b
    JOIN users u ON u.id=b.user_id JOIN listings l ON l.id=b.listing_id ORDER BY b.created_at DESC LIMIT 100`).all();
  res.json({stats,bookings});
});
app.post("/api/admin/listings",auth,admin,(req,res)=>{
  const x=req.body;
  if(!x.title || !x.category || !x.city || !x.price || !x.image) return res.status(400).json({error:"Title, category, city, price and image are required."});
  const info=db.prepare(`INSERT INTO listings(title,category,city,address,description,price,price_unit,rating,image)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(x.title,x.category,x.city,x.address||x.city,x.description||"",Number(x.price),x.price_unit||"night",Number(x.rating||4.5),x.image);
  res.status(201).json({id:info.lastInsertRowid});
});
app.patch("/api/admin/bookings/:id",auth,admin,(req,res)=>{
  const status=String(req.body.status||"");
  if(!["pending","confirmed","cancelled","completed"].includes(status)) return res.status(400).json({error:"Invalid status."});
  db.prepare("UPDATE bookings SET status=? WHERE id=?").run(status,Number(req.params.id));
  res.json({message:"Booking updated."});
});

app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.listen(PORT,()=>console.log(`StayEase running at ${APP_URL}`));
