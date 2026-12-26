(()=>{
'use strict';
const M=Math,FIN=Number.isFinite,O=Object,J=JSON,IM='imperial',CO='carry-on',CTL=/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;
// Data
const TZ={E:'America/New_York',C:'America/Chicago',M:'America/Denver',P:'America/Los_Angeles',AK:'America/Anchorage',HI:'Pacific/Honolulu',AZ:'America/Phoenix',BO:'America/Boise',IN:'America/Indiana/Indianapolis',DT:'America/Detroit',PR:'America/Puerto_Rico',VI:'America/St_Thomas',GU:'Pacific/Guam',CA_E:'America/Toronto',CA_P:'America/Vancouver',CA_M:'America/Edmonton',CA_C:'America/Winnipeg',CA_SK:'America/Regina',CA_A:'America/Halifax',CA_NL:'America/St_Johns',CA_YT:'America/Whitehorse',MX_C:'America/Mexico_City',MX_E:'America/Cancun',MX_P:'America/Tijuana',MX_M:'America/Mazatlan'};
const TX={SL:'State + local sales tax',S:'State sales tax',N:'No state sales tax',SC:'State sales tax (clothing exempt)',NL:'No state tax (local boroughs vary)'};
const RS=`AL|Alabama|C|32.81|-86.79|3,15,40,22,33,40|SL|Gulf storms; coastal tolls
AK|Alaska|AK|64.2|-152.49|-22,-10,35,8,19,40|NL|Remote roads; winter tires/chains|Aleutians: America/Adak
AZ|Arizona|AZ|34.05|-111.09|5,19,15,25,40,20|SL|No DST; desert heat; carry water|No DST
AR|Arkansas|C|34.75|-92.29|0,11,35,22,33,35|SL|Ozark grades; spring storms
CA|California|P|36.78|-119.42|6,17,35,16,31,5|SL|Sierra winter chains; electronic tolls
CO|Colorado|M|39.11|-105.36|-8,5,25,12,28,30|SL|I-70 traction/chain law Sept–May
CT|Connecticut|E|41.6|-72.7|-6,3,35,17,28,35|S|I-95 congestion; winter ice
DE|Delaware|E|38.91|-75.53|-2,7,35,19,30,35|N|I-95/Rt 1 tolls (E-ZPass)
DC|District of Columbia|E|38.9|-77.04|-1,8,35,21,31,35|DC sales tax|Strict parking; Metro often faster
FL|Florida|E|27.99|-81.76|12,23,25,24,33,55|SL|Cashless SunPass/E-ZPass; storms|West Panhandle: Central
GA|Georgia|E|32.16|-82.9|3,14,35,22,33,40|SL|Atlanta Peach Pass express lanes
HI|Hawaii|HI|20.8|-156.33|18,27,35,22,31,25|GET (~4–4.5%)|No DST; narrow coastal roads|No DST
ID|Idaho|BO|44.07|-114.74|-7,3,35,13,30,15|S|Mountain passes & winter chains|North panhandle: Pacific
IL|Illinois|C|40.63|-89.4|-7,2,35,18,29,35|SL|IL Tollway (I-PASS/E-ZPass); snow
IN|Indiana|IN|40.27|-86.13|-6,3,35,18,29,35|S|Indiana Toll Road (E-ZPass)|NW/SW corners: Central
IA|Iowa|C|41.88|-93.1|-10,0,30,18,29,35|SL|Highway crosswinds; winter snow
KS|Kansas|C|39.01|-98.48|-6,6,20,20,33,30|SL|Cashless KS Turnpike tolls|4 west counties: Mountain
KY|Kentucky|E|37.84|-84.27|-3,7,40,20,31,35|S|Louisville RiverLink tolls|West half: Central
LA|Louisiana|C|30.98|-91.96|6,17,40,24,33,50|SL|Bayou causeways; tropical rain
ME|Maine|E|45.25|-69.45|-12,-2,40,14,25,35|S|ME Turnpike tolls; moose at dusk
MD|Maryland|E|39.05|-76.64|-2,7,35,20,31,35|S|Cashless E-ZPass bridges/tunnels
MA|Massachusetts|E|42.41|-71.38|-6,3,40,17,28,35|SC|Cashless Mass Pike; tight Boston parking
MI|Michigan|DT|44.31|-85.6|-9,-1,45,15,27,35|S|Lake-effect snow; Mackinac toll|4 west UP counties: Central
MN|Minnesota|C|46.73|-94.69|-15,-5,35,16,27,35|SC|Extreme winter cold; MnPASS lanes
MS|Mississippi|C|32.35|-89.4|4,15,40,22,33,40|S|Spring storms; humid summers
MO|Missouri|C|37.96|-91.83|-5,5,30,20,32,35|SL|Long I-70 drives; spring storms
MT|Montana|M|46.88|-110.36|-11,0,30,11,28,20|N|Sparse rural fuel; winter chains
NE|Nebraska|C|41.49|-99.9|-9,3,25,18,31,30|SL|Long I-80 stretch; winter wind|West third: Mountain
NV|Nevada|P|38.8|-116.42|-1,11,15,19,36,10|SL|Sparse desert fuel; Sierra chains
NH|New Hampshire|E|43.19|-71.57|-10,0,40,15,27,35|N|E-ZPass tolls; White Mtns snow
NJ|New Jersey|E|40.06|-74.41|-3,5,35,19,30,35|SC|Turnpike/GSP tolls; full-serve gas
NM|New Mexico|M|34.52|-105.87|-3,11,15,16,32,25|Gross receipts tax|High desert swings; sparse fuel
NY|New York|E|42.95|-75.53|-7,2,40,17,28,35|SL|Cashless Thruway/NYC tolls & congestion
NC|North Carolina|E|35.76|-79.02|1,11,35,20,31,40|SL|Blue Ridge winter closures; tolls
ND|North Dakota|C|47.55|-101|-16,-6,30,14,28,30|SL|Winter blizzard road closures|SW corner: Mountain
OH|Ohio|E|40.42|-82.91|-6,3,40,18,29,35|SL|OH Turnpike (E-ZPass); Erie snow
OK|Oklahoma|C|35.47|-97.52|-1,11,25,22,34,30|SL|Cashless PlatePay turnpikes; storms
OR|Oregon|P|43.8|-120.55|1,9,55,12,27,15|N|Cascade pass chain laws Oct–Apr|Malheur Co: Mountain
PA|Pennsylvania|E|41.2|-77.19|-6,3,40,17,28,35|SC|Cashless PA Turnpike (E-ZPass)
RI|Rhode Island|E|41.58|-71.48|-4,4,40,18,28,35|SC|Newport Bridge toll (E-ZPass)
SC|South Carolina|E|33.84|-81.16|3,14,35,22,33,45|SL|Humid summers & coastal storms
SD|South Dakota|C|43.97|-99.9|-12,0,25,16,30,30|SL|Long plains; winter closures|West half: Mountain
TN|Tennessee|C|35.52|-86.58|0,10,40,21,32,40|SL|Smoky Mtn fog & curves|East TN: Eastern
TX|Texas|C|31.97|-99.9|4,16,25,24,36,25|SL|Cashless metro tolls; huge distances|El Paso: Mountain
UT|Utah|M|39.32|-111.09|-6,4,30,17,33,15|SL|Canyon winter traction laws; desert fuel
VT|Vermont|E|44.56|-72.58|-13,-2,45,14,26,35|SL|Winter tires advised; spring mud
VA|Virginia|E|37.43|-78.66|-1,9,35,20,31,40|SL|NoVA HOT lanes; radar detectors illegal
WA|Washington|P|47.75|-120.74|1,8,60,13,25,20|SL|Cascade chains; ferries & SR-520 tolls
WV|West Virginia|E|38.6|-80.45|-4,6,45,17,29,40|SL|WV Turnpike (E-ZPass); mountain curves
WI|Wisconsin|C|43.78|-88.79|-12,-2,35,15,27,35|SL|Winter snow; deer at dawn/dusk
WY|Wyoming|M|43.08|-107.29|-11,1,25,11,28,20|SL|I-80 wind closures; sparse rural fuel
PR|Puerto Rico (Territory)|PR|18.22|-66.59|21,29,35,24,32,50|IVU (~11.5%)|No DST; km signs, mph speeds; AutoExpreso|No DST|1
VI|US Virgin Islands (Territory)|VI|18.34|-64.9|22,29,30,25,32,40|N|No DST; drive on LEFT side|No DST|1
GU|Guam (Territory)|GU|13.44|144.79|24,30,45,25,31,65|N|No DST; UTC+10; tropical showers|No DST (UTC+10)|1
CAN|Canada (General)|CA_E|45.42|-75.70|-14,-5,40,15,26,35|GST 5% + PST/HST (varies)|Metric (km/h, L); winter tires; 6 time zones|Spans Pacific to Newfoundland|0|CA
CA-AB|Alberta, Canada (Calgary / Banff)|CA_M|51.05|-114.07|-14,-2,25,9,23,35|GST 5% (no PST)|Metric; Rockies winter chains/tires; wildlife|Mountain Time|0|CA
CA-BC|British Columbia, Canada (Vancouver / Victoria)|CA_P|49.28|-123.12|1,7,65,13,22,25|GST 5% + PST 7%|Metric; mountain pass winter tires Oct–Apr; ferries|East Kootenays: Mountain|0|CA
CA-MB|Manitoba, Canada (Winnipeg)|CA_C|49.90|-97.14|-21,-11,25,13,26,35|GST 5% + PST 7%|Metric; extreme winter cold; block heaters||0|CA
CA-NB|New Brunswick, Canada (Moncton / Saint John)|CA_A|45.96|-66.64|-14,-4,45,13,25,35|HST 15%|Metric; Atlantic Time; coastal fog & snow|Atlantic Time|0|CA
CA-NL|Newfoundland & Labrador, Canada (St. John's)|CA_NL|47.56|-52.71|-8,-1,60,11,20,40|HST 15%|Metric; UTC-3:30; moose on highways; fog|UTC-3:30 (30m offset)|0|CA
CA-NS|Nova Scotia, Canada (Halifax)|CA_A|44.65|-63.57|-9,0,50,14,23,35|HST 15%|Metric; Atlantic Time; coastal weather|Atlantic Time|0|CA
CA-ON|Ontario, Canada (Toronto / Ottawa)|CA_E|43.65|-79.38|-8,-1,40,16,27,35|HST 13%|Metric; Hwy 407 ETR electronic toll; winter snow|NW Ontario: Central|0|CA
CA-PE|Prince Edward Island, Canada (Charlottetown)|CA_A|46.24|-63.13|-12,-3,45,14,24,35|HST 15%|Metric; Confederation Bridge toll (outbound)|Atlantic Time|0|CA
CA-QC|Quebec, Canada (Montreal / Quebec City)|CA_E|45.50|-73.57|-13,-4,40,16,26,35|GST 5% + QST 9.975%|Metric; French road signs; winter tires mandatory Dec–Mar||0|CA
CA-SK|Saskatchewan, Canada (Regina / Saskatoon)|CA_SK|50.45|-104.62|-19,-8,25,12,26,30|GST 5% + PST 6%|Metric; no DST year-round; long prairie drives|No DST|0|CA
CA-YT|Yukon, Canada (Whitehorse)|CA_YT|60.72|-135.05|-22,-11,25,8,20,30|GST 5%|Metric; no DST (UTC-7); sparse fuel & wildlife|No DST|0|CA
MEX|Mexico (General)|MX_C|19.43|-99.13|7,22,10,13,25,55|IVA 16% (usually included)|Metric (km/h); Mexican liability insurance mandatory; toll casetas|4 time zones; no DST in most states|0|MX
MX-BCN|Baja California, Mexico (Tijuana / Ensenada)|MX_P|32.51|-117.04|8,19,25,17,26,5|IVA 8–16%|Metric; border wait times; toll highway (cuota) advised|Observes US DST|0|MX
MX-BCS|Baja California Sur, Mexico (Los Cabos / La Paz)|MX_M|23.06|-109.70|13,25,10,24,34,25|IVA 16%|Metric; Highway 1 desert stretches; livestock on road|No DST|0|MX
MX-CDMX|Mexico City, Mexico (CDMX)|MX_C|19.43|-99.13|6,22,10,12,24,60|IVA 16%|Metric; Hoy No Circula driving restrictions; metro/rideshare easier|No DST|0|MX
MX-JAL|Jalisco, Mexico (Guadalajara / Puerto Vallarta)|MX_C|20.66|-103.35|8,24,10,16,28,60|IVA 16%|Metric; cuota toll highways; coastal vs highland climate|No DST|0|MX
MX-NLE|Nuevo León, Mexico (Monterrey)|MX_C|25.69|-100.32|9,21,15,23,35,30|IVA 16%|Metric; cuota toll roads; Mexican insurance required|No DST|0|MX
MX-OAX|Oaxaca, Mexico (Oaxaca City / Coast)|MX_C|17.07|-96.73|8,25,10,14,28,60|IVA 16%|Metric; winding mountain roads; cash for local markets|No DST|0|MX
MX-QROO|Quintana Roo, Mexico (Cancún / Tulum)|MX_E|21.16|-86.85|20,28,30,25,33,50|IVA 16%|Metric; Eastern Time (no DST); cash/card for tolls & ferries|Eastern Time (No DST)|0|MX
MX-YUC|Yucatán, Mexico (Mérida / Chichén Itzá)|MX_C|20.97|-89.59|18,29,20,24,35,50|IVA 16%|Metric; quota highways; high heat & humidity|No DST|0|MX`;
const RF={
 states:O.freeze(RS.split('\n').map(l=>{const r=l.split('|'),c=r[5].split(',').map(Number),m=(a,b)=>M.round((a+b)/2),sp={lowC:m(c[0],c[3]),highC:m(c[1],c[4]),rainPct:m(c[2],c[5])},fa={lowC:sp.lowC+1,highC:sp.highC+1,rainPct:M.max(5,sp.rainPct-5)},cty=r[10]||'US';return O.freeze({code:r[0],name:r[1],tz:TZ[r[2]],lat:+r[3],lng:+r[4],climate:O.freeze({winter:{lowC:c[0],highC:c[1],rainPct:c[2]},spring:sp,summer:{lowC:c[3],highC:c[4],rainPct:c[5]},fall:fa}),tax:TX[r[6]]||r[6],drive:r[7],tzNote:r[8]||'',territory:!!(+r[9]),country:cty,intl:cty!=='US'})})),
 sm:O.create(null),vibes:['food','outdoors','culture','nightlife','adventure','family','business'],lodg:['hotel','rental','camping','friends-family','other'],
 paces:{relaxed:{l:'Relaxed',ms:3,mm:240},balanced:{l:'Balanced',ms:5,mm:420},packed:{l:'Packed',ms:7,mm:570}},
 blks:[{id:'morning',l:'Morning',s:480,e:720},{id:'afternoon',l:'Afternoon',s:720,e:1050},{id:'evening',l:'Evening',s:1050,e:1320}],
 sugs:{morning:[['Coffee & bakery',45,'07:00','14:00'],['Landmark (early)',90,'08:30','17:00',1,1],['Local market walk',60,'08:00','13:00',1]],afternoon:[['Local lunch',60,'11:30','15:00'],['Museum / gallery',120,'10:00','17:00',0,1],['Park / cafe break',45,'09:00','19:00',1]],evening:[['Sunset viewpoint',60,'06:00','21:00',1],['Dinner reservation',90,'17:00','22:00',0,1],['Show / live music',120,'19:00','23:00',0,1],['Next-day gear prep',30]]},
 lTpls:[['Tipping Norms (US)','Restaurants 18–20%; rideshare/taxis 10–15%; housekeeping $2–5/night.'],['Dress Codes & Venues','Smart-casual rules for dining/theaters; comfortable walking layers.'],['Parking & Local Transit','Hotel parking fee, street-sweeping, toll pass (E-ZPass/SunPass/FasTrak), transit card.']],
 modeTpls:{fly:[['Airport → Lodging','Primary route, travel time, late-arrival backup, check-in details.']],drive:[['Highway Tolls, Fuel & Parking','Check E-ZPass/SunPass/FasTrak/Casetas balance, overnight parking fees & rural fuel stops.']],train:[['Rail Station → Lodging','Primary transit from station, luggage storage & late-arrival check-in details.']]},
 intlTpls:{CA:[['Canada Entry & Customs','Carry Passport (or Passport Card/EDL for land). Declare food/alcohol/tobacco; ArriveCAN optional for air.'],['Canada Currency & Tipping','CAD (C$); pay in CAD on card (decline DCC). Tipping 15–20% restaurants/taxis; taxes (GST/HST/PST) added at register.']],MX:[['Mexico Entry (FMM) & Driving','Carry Passport Book (air) or Passport/Card (land). Driving past border zone requires TIP (Temporary Import Permit) & Mexican auto liability insurance.'],['Mexico Currency, Tipping & Safety','MXN (MX$); carry cash for markets, tolls (casetas) & tips (10–15%). Drink bottled/purified water; emergency number 911.']]},
 defChk:[['money','Review health, travel & rental coverage',-14,0],['docs','Refill prescriptions (+2 extra days)',-14,1],['local','Pause USPS mail & optional bank note',-7,0],['packing','Check forecast & finalize packing',-3,0],['local','Lock doors, windows & garage',0,1],['local','Set thermostat away & timers',0,0],['local','Empty trash & perishables',-1,0],['local','Share itinerary with trusted contact',-1,1],['money','Primary payment card ready',-7,1],['money','Backup card packed separately',-1,1],['money','Small-bill emergency cash',-2,0],['money','Optional bank travel alerts',-7,0],['tech','Phone + charger + cables',-1,1],['tech','Headphones / earbuds charged',-1,0],['offline','Offline maps downloaded',-1,1],['offline','Hotel & lodging confirmations offline',-1,1],['offline','Playlists, podcasts & reading offline',-1,0]],
 modeChk:{
  fly:[['docs','Verify ID expiry & REAL ID',-90,1],['timeline','Book lodging, flights & rental',-30,1],['tech','Online check-in & verify chargers',-1,1],['docs','Pack carry-on essentials (ID, meds, cards, cash, power bank)',0,1],['tech','Power bank in CARRY-ON only (FAA <=100Wh)',-1,1],['offline','Boarding passes saved offline',-1,1]],
  drive:[['docs',"Verify Driver's License & registration expiry",-90,1],['timeline','Book lodging & check highway tolls/parking',-30,1],['tech','Check car USB charger, mount & tire pressure',-1,1],['docs','Pack glovebox & cabin essentials (license, reg, meds, cards, cash)',0,1],['tech','Emergency power bank & 12V adapter packed',-1,1],['offline','Route & toll passes saved offline',-1,1]],
  train:[['docs','Verify ID expiry for rail travel',-90,1],['timeline','Book lodging & rail tickets',-30,1],['tech','Check station transfer & 120V seat charger',-1,1],['docs','Pack seat-side daypack (ID, meds, cards, cash, power bank)',0,1],['tech','Power bank & 120V adapter in seat-side bag',-1,1],['offline','Rail e-tickets / passes saved offline',-1,1]]
 }
};
for(const s of RF.states)RF.sm[s.code]=s;

// Dates
const DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],MONS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const p2=n=>String(n).padStart(2,'0'),fYMD=(y,m,d)=>`${String(y).padStart(4,'0')}-${p2(m)}-${p2(d)}`;
function pYMD(s){if(typeof s!=='string')return null;const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());if(!m)return null;const y=+m[1],mo=+m[2],d=+m[3];if(y<1900||y>2199||mo<1||mo>12||d<1||d>31)return null;const dt=new Date(Date.UTC(y,mo-1,d));return dt.getUTCFullYear()===y&&dt.getUTCMonth()===mo-1&&dt.getUTCDate()===d?{y,m:mo,d}:null}
const isYMD=s=>pYMD(s)!==null,toDay=s=>{const p=pYMD(s);return p?M.floor(Date.UTC(p.y,p.m-1,p.d)/864e5):NaN};
const fromDay=n=>{const d=new Date(n*864e5);return fYMD(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate())};
const aD=(s,d)=>{const n=toDay(s);return FIN(n)?fromDay(n+d):''},dD=(a,b)=>{const x=toDay(a),y=toDay(b);return FIN(x)&&FIN(y)?y-x:NaN};
const dow=s=>{const p=pYMD(s);return p?new Date(Date.UTC(p.y,p.m-1,p.d)).getUTCDay():-1};
const tdy=()=>{const d=new Date();return fYMD(d.getFullYear(),d.getMonth()+1,d.getDate())};
const sea=s=>{const m=(pYMD(s)||{m:6}).m;return m===12||m<=2?'winter':m<=5?'spring':m<=8?'summer':'fall'};
const fD=(s,u)=>{const p=pYMD(s);return!p?'—':u==='metric'?s:`${p2(p.m)}/${p2(p.d)}/${p.y}`};
const fDN=(s,u)=>{const p=pYMD(s);if(!p)return'—';const w=DAYS[dow(s)];return u==='metric'?`${w}, ${p.d} ${MONS[p.m-1]} ${p.y}`:`${w}, ${MONS[p.m-1]} ${p.d}, ${p.y}`};
const MONS_L=['January','February','March','April','May','June','July','August','September','October','November','December'];
const fDL=s=>{const p=pYMD(s);return!p?'—':`${MONS_L[p.m-1]} ${p.d}, ${p.y}`};
function pHM(s){if(typeof s!=='string')return null;const m=/^(\d{1,2}):(\d{2})$/.exec(s.trim());if(!m)return null;const h=+m[1],mi=+m[2];return h>=0&&h<=23&&mi>=0&&mi<=59?h*60+mi:null}
function fT(min,u){if(!FIN(min))return'—';const n=((M.round(min)%1440)+1440)%1440,h=M.floor(n/60),m=n%60;return u==='metric'?`${p2(h)}:${p2(m)}`:`${h%12||12}:${p2(m)} ${h>=12?'PM':'AM'}`}

// Units
const ML_OZ=29.5735295625,KM_MI=1.609344,L_GAL=3.785411784,MPG_KML=L_GAL/KM_MI,im=u=>u===IM;
const U={
 def(){try{const l=(navigator.language||'en-US').toLowerCase();return l==='en-us'||l.endsWith('-us')?IM:'metric'}catch(_){return IM}},
 tTo:(c,u)=>im(u)?c*9/5+32:c,tFrom:(v,u)=>im(u)?(v-32)*5/9:v,
 fmtT(c,u){return FIN(c)?`${M.round(this.tTo(c,u))}°${im(u)?'F':'C'}`:'—'},
 vTo:(ml,u)=>im(u)?ml/ML_OZ:ml,vFrom:(v,u)=>im(u)?v*ML_OZ:v,
 fmtV:(ml,u)=>!FIN(ml)||ml<=0?'0':im(u)?`${(ml/ML_OZ).toFixed(1)} fl oz`:`${M.round(ml)} ml`,
 dTo:(km,u)=>im(u)?km/KM_MI:km,dFrom:(v,u)=>im(u)?v*KM_MI:v,
 fD(km,u){if(!FIN(km))return'—';const v=this.dTo(km,u);return`${v>=100?M.round(v):v.toFixed(1)} ${im(u)?'mi':'km'}`},
 eTo:(k,u)=>!FIN(k)||k<=0?0:im(u)?k*MPG_KML:100/k,eFrom:(v,u)=>!FIN(v)||v<=0?10:im(u)?v/MPG_KML:100/v,
 pTo:(p,u)=>im(u)?p*L_GAL:p,pFrom:(v,u)=>im(u)?v/L_GAL:v,
 fmtF:(l,u)=>!FIN(l)?'—':im(u)?`${(l/L_GAL).toFixed(1)} gal`:`${l.toFixed(1)} L`,
 usd:n=>FIN(n)?'$'+M.round(n).toLocaleString('en-US'):'$0',usd2:n=>FIN(n)?'$'+n.toFixed(2):'$0.00'
};
// Security
const SKEY='rc_travel_v1',MAXB=2*1024*1024,MAX_IMG_B64=6*1024*1024,MAX_LOC_JSON=50*1024*1024,LOC_CATS=['landmark','food','lodging','nature','culture','transit','other'],BK_CATS=['lodging','flight','car','rail','activity','dining','other'],BK_CAT_L={lodging:'Lodging',flight:'Flight',car:'Car Rental',rail:'Rail / Transit',activity:'Activity',dining:'Dining',other:'Other'},TRAVEL_SITES=[
 {site:'Direct (Hotel / Airline)',bestFor:'Loyalty status, upgrades & direct support',fees:'Low — no OTA markup',cancel:'Flexible direct rate tiers',perks:'Points, free Wi-Fi, priority rebooking',notes:'Often matches OTA rates; easiest to modify or cancel directly.'},
 {site:'Booking.com',bestFor:'Hotels, apartments & wide global inventory',fees:'Taxes often shown at checkout',cancel:'Strong free-cancellation filter',perks:'Genius tier discounts (10–20%)',notes:'Check if resort/local fees are included before comparing total.'},
 {site:'Expedia',bestFor:'Flight + hotel bundles & package savings',fees:'Resort/bag fees vary by partner',cancel:'24h free cancel on most packages',perks:'One Key Cash across Expedia/Hotels/Vrbo',notes:'Bundles can undercut standalone prices; verify seat selection.'},
 {site:'Hotels.com',bestFor:'Frequent hotel stays & straightforward rewards',fees:'Taxes & resort fees at checkout',cancel:'Free cancellation on refundable rates',perks:'One Key Cash + VIP Access perks',notes:'Watch Member Price vs. non-refundable teaser rates.'},
 {site:'Airbnb',bestFor:'Multi-room stays, cabins & kitchens',fees:'Service + cleaning fees added before tax',cancel:'Host-set (Flexible / Moderate / Strict)',perks:'Long-stay weekly/monthly discounts',notes:'Always compare total with cleaning & service fees included.'},
 {site:'Google Travel',bestFor:'Fast price baseline & calendar tracking',fees:'Links out to airlines & OTAs',cancel:'Depends on selected booking partner',perks:'Price history & "typical price" gauge',notes:'Great starting benchmark before booking direct or via OTA.'},
 {site:'Kayak',bestFor:'Multi-site meta-search for flights & rental cars',fees:'Shows estimated carry-on/bag fees',cancel:'Depends on underlying provider',perks:'Hacker Fares & price drop alerts',notes:'Verify baggage & seat fees on low-cost carrier redirects.'},
 {site:'Priceline',bestFor:'Last-minute hotel & rental car deals',fees:'Taxes + Express Deal fees at checkout',cancel:'Standard rates flexible; Express non-refundable',perks:'VIP tiers & Express Deal discounts',notes:'Express Deals hide exact property/agency until paid.'},
 {site:'Tripadvisor',bestFor:'Tours, timed tickets & attraction reviews',fees:'Includes Viator partner fees',cancel:'Many tours free cancel up to 24h prior',perks:'Verified traveler photos & timing tips',notes:'Compare attraction tickets against venue direct box office.'}
],IMG_DATA_RE=/^data:image\/(png|jpeg|jpg|gif|webp|avif|bmp);base64,[A-Za-z0-9+/=]+$/i;
const cln=(v,m=160)=>typeof v==='string'?v.replace(CTL,'').trim().slice(0,m):'';
const sBody=(v,m=2000)=>typeof v==='string'?v.replace(CTL,'').slice(0,m):'';
const clamp=(v,lo,hi,fb)=>{const n=+v;return FIN(n)?M.min(hi,M.max(lo,n)):fb},rC=(v,lo,hi,fb)=>M.round(clamp(v,lo,hi,fb));
const pick=(v,a,fb)=>a.includes(v)?v:fb,sArr=(v,m,fn)=>Array.isArray(v)?v.slice(0,m).map(fn):[],cleanId=(v,m=48)=>cln(v,m).replace(/[^a-zA-Z0-9_-]/g,''),idO=(x,p)=>cleanId(x?.id,40)||uid(p);
function uid(p='id'){try{if(crypto?.getRandomValues){const b=new Uint8Array(6);crypto.getRandomValues(b);return p+'_'+Array.from(b,x=>x.toString(16).padStart(2,'0')).join('')}}catch(_){}return p+'_'+Date.now().toString(36)+'_'+M.random().toString(36).slice(2,8)}
const SC={
 parse(s){if(typeof s!=='string'||s.length>MAXB)throw Error('Invalid/oversized JSON');return J.parse(s,(k,v)=>k==='__proto__'||k==='constructor'||k==='prototype'?undefined:v)},
 parseLoc(s){if(typeof s!=='string'||s.length>MAX_LOC_JSON)throw Error('Invalid/oversized Locations JSON');return J.parse(s,(k,v)=>k==='__proto__'||k==='constructor'||k==='prototype'?undefined:v)},
 fname:(n,e)=>`${(String(n||'rc-travel').toLowerCase().replace(/[^a-z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48)||'rc-travel')}.${e}`,
 luhn(d){if(!/^\d{13,19}$/.test(d))return false;let s=0,a=false;for(let i=d.length-1;i>=0;i--){let n=d.charCodeAt(i)-48;if(a&&(n*=2)>9)n-=9;s+=n;a=!a}return s%10===0},
 pii(t){if(typeof t!=='string'||!t)return[];const o=[];if(/\b\d{3}-\d{2}-\d{4}\b/.test(t))o.push('Possible SSN');for(const c of(t.match(/(?:\d[\s-]?){13,19}/g)||[]))if(this.luhn(c.replace(/\D/g,''))){o.push('Possible payment card');break}if(/\b(?:passport|driver'?s?\s*licen[cs]e|dl|id|ssn|cvv|pin)\s*(?:#|no\.?|num(?:ber)?|:)[\s:]*[A-Z0-9-]{4,}/i.test(t))o.push('Possible ID/PIN number');return o},
 band:hi=>hi<=5?'cold':hi<=15?'cool':hi<=24?'mild':hi<=31?'warm':'hot',
 sStop(st){const s=st&&typeof st==='object'?st:{},la=s.lat===''||s.lat==null?null:clamp(s.lat,-90,90,null),ln=s.lng===''||s.lng==null?null:clamp(s.lng,-180,180,null),sm=typeof s.startMin==='boolean'||s.startMin===''||s.startMin==null||!FIN(+s.startMin)?null:rC(s.startMin,0,1410,0);return{id:idO(s,'st'),name:cln(s.name,120),block:pick(s.block,['morning','afternoon','evening'],'morning'),startMin:sm,minutes:rC(s.minutes,5,720,60),lat:FIN(la)?la:null,lng:FIN(ln)?ln:null,open:pHM(s.open)!==null?s.open.trim():'',close:pHM(s.close)!==null?s.close.trim():'',closedDates:cln(s.closedDates,120),booking:!!s.booking,outdoor:!!s.outdoor,dogFriendly:!!s.dogFriendly,transitMin:s.transitMin===''||s.transitMin==null?null:rC(s.transitMin,0,600,0),locationId:cleanId(s.locationId,48)||''}},
 sUrl(raw){
  const s=typeof raw==='string'?raw.trim().slice(0,600):'';
  if(!s)return'';
  const c=/^[a-z][a-z0-9+.-]*:/i.test(s)?s:`https://${s.replace(/^\/+/,'')}`;
  try{const u=new URL(c);return(u.protocol==='https:'||u.protocol==='http:')&&u.hostname?u.href:''}catch(_){return''}
 },
 sVideo(raw){
  if(typeof raw==='string')raw={url:raw};
  if(!raw||typeof raw!=='object')return null;
  const url=this.sUrl(raw.url||raw.link||raw.href);
  if(!url)return null;
  const tbRaw=typeof raw.thumbnail==='string'?raw.thumbnail.trim():typeof raw.thumb==='string'?raw.thumb.trim():typeof raw.dataUrl==='string'?raw.dataUrl.trim():'';
  const thumbnail=tbRaw&&tbRaw.length<=MAX_IMG_B64&&IMG_DATA_RE.test(tbRaw)?tbRaw:'';
  return{id:idO(raw,'vid'),title:cln(raw.title||raw.name||'',140),url,thumbnail,addedAt:cln(raw.addedAt,40)||new Date().toISOString()};
 },
 sVideos(val){
  if(Array.isArray(val))return sArr(val,30,x=>this.sVideo(x)).filter(Boolean);
  if(typeof val==='string'){const v=this.sVideo(val);return v?[v]:[]}
  return[];
 },
 sAsset(raw){
  if(!raw||typeof raw!=='object')return null;
  const type=pick(raw.type,['image','note','doc'],'note'),id=idO(raw,'ast'),addedAt=cln(raw.addedAt,40)||new Date().toISOString();
  if(type==='image'){
   const du=typeof raw.dataUrl==='string'?raw.dataUrl.trim():'';
   if(!du||du.length>MAX_IMG_B64||!IMG_DATA_RE.test(du))return null;
   const mm=(du.match(/^data:(image\/[a-z0-9+.-]+);base64,/i)||[])[1]?.toLowerCase()||'image/png';
   return{id,type:'image',name:cln(raw.name,120)||'Image',mime:mm,dataUrl:du,size:rC(raw.size,0,MAX_IMG_B64,M.round(du.length*0.75)),caption:sBody(raw.caption||'',400),addedAt};
  }
  const name=cln(raw.name,120),body=sBody(raw.body||'',4000);
  if(!name&&!body)return null;
  return{id,type,name:name||(type==='doc'?'Document Note':'Note'),body,addedAt};
 },
 sLoc(raw){
  const r=raw&&typeof raw==='object'?raw:{},la=r.lat===''||r.lat==null?null:clamp(r.lat,-90,90,null),ln=r.lng===''||r.lng==null?null:clamp(r.lng,-180,180,null),now=new Date().toISOString();
  const tags=Array.isArray(r.tags)?[...new Set(r.tags.map(t=>cln(t,40)).filter(Boolean))].slice(0,15):[];
  return{id:cleanId(r.id,48)||uid('loc'),name:cln(r.name,120)||'Unnamed Location',category:pick(r.category,LOC_CATS,'landmark'),stateCode:typeof r.stateCode==='string'&&RF.sm[r.stateCode]?r.stateCode:'',city:cln(r.city,120),lat:FIN(la)?la:null,lng:FIN(ln)?ln:null,open:pHM(r.open)!==null?r.open.trim():'',close:pHM(r.close)!==null?r.close.trim():'',closedDates:cln(r.closedDates,120),minutes:rC(r.minutes,5,720,60),booking:!!r.booking,outdoor:!!r.outdoor,dogFriendly:!!r.dogFriendly,tags,notes:sBody(r.notes||'',4000),assets:sArr(r.assets,60,x=>this.sAsset(x)).filter(Boolean),instagram:this.sVideos(r.instagram??r.Instagram),youtube:this.sVideos(r.youtube??r.youTube??r.YouTube),createdAt:cln(r.createdAt,40)||now,updatedAt:cln(r.updatedAt,40)||now};
 },
 syncDays(s,e,map){const sp=M.max(0,M.min(89,dD(s,e)||0)),o=[];for(let i=0;i<=sp;i++){const date=aD(s,i),p=map?.[date];o.push({date,bufferMin:rC(p?.bufferMin,0,480,60),lodging:cln(p?.lodging,120),lodgingAddr:cln(p?.lodgingAddr,200),lodgingLocId:cleanId(p?.lodgingLocId,48),stops:sArr(p?.stops,30,x=>this.sStop(x)).filter(x=>x.name)})}return o},
 sTrav(raw){const t=raw&&typeof raw==='object'?raw:{};return{idType:pick(t.idType,['drivers-license','state-id','passport','passport-card','military-dhs'],'drivers-license'),idExpiry:isYMD(t.idExpiry)?t.idExpiry:'',realId:!!t.realId,hasPassport:!!t.hasPassport,healthNote:sBody(t.healthNote||'',600),ins:{provider:cln(t.ins?.provider,100),plan:cln(t.ins?.plan,100),phone:cln(t.ins?.phone,40),notes:sBody(t.ins?.notes||'',600)},meds:sArr(t.meds,60,m=>({id:idO(m,'med'),name:cln(m?.name,100),note:cln(m?.note,160),carryOn:m?m.carryOn!==false:true})).filter(m=>m.name),cards:sArr(t.cards,20,c=>({id:idO(c,'crd'),label:cln(c?.label,80),role:pick(c?.role,['primary','backup','debit'],'primary')})).filter(c=>c.label)}},
 sBooking(raw){
  if(!raw||typeof raw!=='object')return null;
  const quotes=sArr(raw.quotes,20,q=>{
   if(!q||typeof q!=='object')return null;
   const site=cln(q.site,80);if(!site)return null;
   return{id:idO(q,'qt'),site,price:clamp(q.price,0,1e6,0),fees:clamp(q.fees,0,1e6,0),refundable:q.refundable!==false,perks:cln(q.perks,160)};
  }).filter(Boolean);
  return{id:idO(raw,'bk'),name:cln(raw.name,120)||'Unnamed Booking',category:pick(raw.category,BK_CATS,'lodging'),cost:clamp(raw.cost,0,1e6,0),address:cln(raw.address,200),date:isYMD(raw.date)?raw.date:'',time:pHM(raw.time)!==null?raw.time.trim():'',site:cln(raw.site,80)||'Direct',status:pick(raw.status,['confirmed','pending','cancelled'],'confirmed'),confCode:cln(raw.confCode,60),notes:sBody(raw.notes||'',600),quotes};
 },
 sTrip(raw){
  const r=raw&&typeof raw==='object'?raw:{},start=isYMD(r.start)?r.start:aD(tdy(),21);
  let end=isYMD(r.end)?r.end:aD(start,4);if(dD(start,end)<0)end=start;if(dD(start,end)>89)end=aD(start,89);
  const states=Array.isArray(r.states)?[...new Set(r.states.filter(s=>typeof s==='string'&&RF.sm[s]))].slice(0,15):['CA'];if(!states.length)states.push('CA');
  const dc=RF.sm[states[0]].climate[sea(start)],cm=r.climate||{},dr=r.drive||{},mo=r.money||{},lowC=clamp(cm.lowC,-50,55,dc.lowC),highC=M.max(lowC,clamp(cm.highC,-45,60,dc.highC)),dm=O.create(null);
  if(Array.isArray(r.days))for(const d of r.days.slice(0,90))if(d&&isYMD(d.date))dm[d.date]=d;
  return{id:cleanId(r.id,48)||uid('trp'),name:cln(r.name,100)||'Untitled Trip',status:pick(r.status,['active','archived','template'],'active'),states,cityNotes:cln(r.cityNotes,200),description:sBody(r.description||'',1000),start,end,transport:pick(r.transport,['fly','drive','train'],'fly'),party:rC(r.party,1,20,1),vibe:Array.isArray(r.vibe)?[...new Set(r.vibe.filter(v=>RF.vibes.includes(v)))]:['food','culture'],pace:pick(r.pace,['relaxed','balanced','packed'],'balanced'),laundry:!!r.laundry,lodging:pick(r.lodging,RF.lodg,'hotel'),climate:{band:pick(cm.band,['cold','cool','mild','warm','hot'],this.band(highC)),lowC,highC,rainPct:rC(cm.rainPct,0,100,dc.rainPct)},money:{dailyBudget:clamp(mo.dailyBudget,0,1e5,150),cashPct:rC(mo.cashPct,0,100,15),prepaidCost:clamp(mo.prepaidCost,0,5e5,0),healthInNetwork:mo.healthInNetwork!==false,rentalCar:!!mo.rentalCar,ownAutoCoversRental:!!mo.ownAutoCoversRental,cardHasCDW:!!mo.cardHasCDW},drive:{km:clamp(dr.km,0,5e4,400),kmPerL:clamp(dr.kmPerL,1,100,11.9),pricePerL:clamp(dr.pricePerL,0,20,.95)},needs:sArr(r.needs,80,n=>({id:idO(n,'nd'),type:cln(n?.type,60)||'Item',note:cln(n?.note,200),done:!!n?.done,status:pick(n?.status,['todo','doing','done'],n?.done?'done':'todo')})),docs:sArr(r.docs,80,d=>({id:idO(d,'dc'),name:cln(d?.name,100),digital:!!d?.digital,separate:!!d?.separate,carryOn:!!d?.carryOn})).filter(d=>d.name),checklist:sArr(r.checklist,200,c=>({id:idO(c,'ck'),category:pick(c?.category,['docs','money','packing','tech','offline','local','timeline'],'timeline'),title:cln(c?.title,160),dueOffsetDays:rC(c?.dueOffsetDays,-365,90,-1),done:!!c?.done,status:pick(c?.status,['todo','doing','done'],c?.done?'done':'todo'),critical:!!c?.critical})).filter(c=>c.title),packing:sArr(r.packing,300,p=>({id:idO(p,'pk'),name:cln(p?.name,100),qty:rC(p?.qty,1,99,1),category:pick(p?.category,['clothing','toiletries','tech','essentials','driving','organization','gear'],'essentials'),carryOnOnly:!!p?.carryOnOnly,bag:pick(p?.bag,[CO,'checked'],CO),ml:clamp(p?.ml,0,5000,0),packed:!!p?.packed,generated:!!p?.generated})).filter(p=>p.name),notes:sArr(r.notes,60,n=>({id:idO(n,'nt'),title:cln(n?.title,100)||'Note',body:sBody(n?.body,2000)})),closures:sArr(r.closures,60,c=>({id:idO(c,'cl'),date:isYMD(c?.date)?c.date:'',name:cln(c?.name,100)})).filter(c=>c.date&&c.name),bookings:sArr(r.bookings,100,x=>this.sBooking(x)).filter(Boolean),days:this.syncDays(start,end,dm)}
 },
 sState(raw){const s=raw&&typeof raw==='object'?raw:{},g=s.settings||{},trips=sArr(s.trips,100,t=>this.sTrip(t));let aid=cleanId(g.activeTripId,48);if(!trips.some(t=>t.id===aid))aid=(trips.find(t=>t.status==='active')||trips[0])?.id||'';return{schema:1,settings:{units:pick(g.units,['imperial','metric'],U.def()),theme:pick(g.theme,['dark','gartner'],'dark'),activeTripId:aid},traveler:this.sTrav(s.traveler),trips}}
};

// Rules
const F=(sev,t,why,tab)=>({sev,t,why,tab}),W=(sev,text)=>({sev,text});
const RL={
 TSA_ML:100.6,QT_ML:946,
 countries(t){const s=new Set((t?.states||[]).map(c=>RF.sm[c]?.country||'US'));return s.size?[...s]:['US']},
 isIntl(t){return(t?.states||[]).some(c=>RF.sm[c]?.intl)},
 nthWd(y,mo,wd,nth){if(nth>0)return fYMD(y,mo,1+((wd-new Date(Date.UTC(y,mo-1,1)).getUTCDay()+7)%7)+(nth-1)*7);const l=new Date(Date.UTC(y,mo,0)).getUTCDate();return fYMD(y,mo,l-((new Date(Date.UTC(y,mo-1,l)).getUTCDay()-wd+7)%7))},
 easter(y){const a=y%19,b=M.floor(y/100),c=y%100,d=M.floor(b/4),e=b%4,f=M.floor((b+8)/25),g=M.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=M.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=M.floor((a+11*h+22*l)/451),mo=M.floor((h+l-7*m+114)/31),dy=((h+l-7*m+114)%31)+1;return fYMD(y,mo,dy)},
 holidays(y,country='US'){
  const o=[],fx=(m,d,n,obs=true)=>{const dt=fYMD(y,m,d),w=dow(dt);o.push({date:dt,name:n,observed:false});if(obs&&(w===6||w===0))o.push({date:aD(dt,w===6?-1:1),name:n+' (Observed)',observed:true})};
  if(country==='CA'){
   fx(1,1,"New Year's Day (CA)");const es=this.easter(y);o.push({date:aD(es,-2),name:'Good Friday (CA)',observed:false});
   const may25=fYMD(y,5,25),w25=dow(may25);o.push({date:aD(may25,-((w25+6)%7||7)),name:'Victoria Day (CA)',observed:false});
   fx(7,1,'Canada Day');o.push({date:this.nthWd(y,8,1,1),name:'Civic Holiday (CA)',observed:false});o.push({date:this.nthWd(y,9,1,1),name:'Labour Day (CA)',observed:false});
   fx(9,30,'Truth & Reconciliation Day (CA)');o.push({date:this.nthWd(y,10,1,2),name:'Thanksgiving (CA)',observed:false});
   fx(11,11,'Remembrance Day (CA)');fx(12,25,'Christmas Day (CA)');fx(12,26,'Boxing Day (CA)');
   return o;
  }
  if(country==='MX'){
   fx(1,1,'Año Nuevo (MX)',false);o.push({date:this.nthWd(y,2,1,1),name:'Día de la Constitución (MX)',observed:false});
   o.push({date:this.nthWd(y,3,1,3),name:'Natalicio de Benito Juárez (MX)',observed:false});fx(5,1,'Día del Trabajo (MX)',false);
   fx(9,16,'Día de la Independencia (MX)',false);o.push({date:this.nthWd(y,11,1,3),name:'Día de la Revolución (MX)',observed:false});fx(12,25,'Navidad (MX)',false);
   return o;
  }
  fx(1,1,"New Year's Day");for(const[m,w,k,n]of[[1,1,3,'MLK Jr. Day'],[2,1,3,"Presidents' Day"],[5,1,-1,'Memorial Day'],[9,1,1,'Labor Day'],[10,1,2,'Columbus / Indigenous Peoples Day'],[11,4,4,'Thanksgiving Day']])o.push({date:this.nthWd(y,m,w,k),name:n,observed:false});
  fx(6,19,'Juneteenth');fx(7,4,'Independence Day');fx(11,11,'Veterans Day');fx(12,25,'Christmas Day');
  if(dow(fYMD(y+1,1,1))===6)o.push({date:fYMD(y,12,31),name:"New Year's Day (Observed)",observed:true});
  return o;
 },
 holOn(ymd,countries=['US']){const p=pYMD(ymd);if(!p)return[];const o=[],seen=new Set();for(const c of countries)for(const h of this.holidays(p.y,c))if(h.date===ymd&&!seen.has(h.name)){seen.add(h.name);o.push(h)}return o},
 tzOff(u,tz){try{const o={};for(const p of new Intl.DateTimeFormat('en-US',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(u))o[p.type]=+p.value;return M.round((Date.UTC(o.year,o.month-1,o.day,o.hour===24?0:o.hour,o.minute)-u.getTime())/6e4)}catch(_){return 0}},
 sun(lat,lng,ymd,tz){
  const p=pYMD(ymd);if(!p||!FIN(lat)||!FIN(lng))return null;
  const doy=M.floor((Date.UTC(p.y,p.m-1,p.d)-Date.UTC(p.y,0,1))/864e5)+1,r=M.PI/180,g=2*M.PI/365*(doy-1);
  const eq=229.18*(.000075+.001868*M.cos(g)-.032077*M.sin(g)-.014615*M.cos(2*g)-.040849*M.sin(2*g));
  const dc=.006918-.399912*M.cos(g)+.070257*M.sin(g)-.006758*M.cos(2*g)+.000907*M.sin(2*g)-.002697*M.cos(3*g)+.00148*M.sin(3*g);
  const cH=M.cos(90.833*r)/(M.cos(lat*r)*M.cos(dc))-M.tan(lat*r)*M.tan(dc);
  if(cH>1)return{polar:'night',sr:null,ss:null,len:0};if(cH<-1)return{polar:'day',sr:0,ss:1440,len:1440};
  const ha=M.acos(cH)/r,srU=720-4*(lng+ha)-eq,ssU=720-4*(lng-ha)-eq,srO=this.tzOff(new Date(Date.UTC(p.y,p.m-1,p.d,0,M.round(srU))),tz),ssO=this.tzOff(new Date(Date.UTC(p.y,p.m-1,p.d,0,M.round(ssU))),tz);
  return{polar:null,sr:((M.round(srU+srO)%1440)+1440)%1440,ss:((M.round(ssU+ssO)%1440)+1440)%1440,len:M.round(ssU-srU)};
 },
 tzShifts(codes,ymd){
  const p=pYMD(ymd)||pYMD(tdy()),noon=new Date(Date.UTC(p.y,p.m-1,p.d,12,0)),zones=codes.map(c=>RF.sm[c]).filter(Boolean).map(s=>{const off=this.tzOff(noon,s.tz),h=off/60;return{code:s.code,tz:s.tz,off,label:`UTC${h>=0?'+':''}${h}`}}),shifts=[];
  for(let i=1;i<zones.length;i++){const dh=(zones[i].off-zones[i-1].off)/60;if(dh)shifts.push(`${zones[i-1].code} (${zones[i-1].label}) → ${zones[i].code} (${zones[i].label}): ${dh>0?'+':''}${dh}h`)}
  return{zones,shifts};
 },
 hav(a1,o1,a2,o2){const r=M.PI/180,x=M.sin((a2-a1)*r/2)**2+M.cos(a1*r)*M.cos(a2*r)*M.sin((o2-o1)*r/2)**2;return 12742*M.atan2(M.sqrt(x),M.sqrt(1-x))},
 routeKm(st){let km=0,p=null;for(const s of st)if(FIN(s.lat)&&FIN(s.lng)){if(p)km+=this.hav(p.lat,p.lng,s.lat,s.lng);p=s}return km},
 optRoute(st){
  const wc=st.filter(s=>FIN(s.lat)&&FIN(s.lng)),nc=st.filter(s=>!(FIN(s.lat)&&FIN(s.lng)));
  if(wc.length<3)return{ordered:st.slice(),before:this.routeKm(st),after:this.routeKm(st),changed:false};
  const before=this.routeKm(wc),rem=wc.slice(1),ord=[wc[0]];
  while(rem.length){const c=ord[ord.length-1];let bi=0,bd=Infinity;for(let i=0;i<rem.length;i++){const d=this.hav(c.lat,c.lng,rem[i].lat,rem[i].lng);if(d<bd){bd=d;bi=i}}ord.push(rem.splice(bi,1)[0])}
  const fin=ord.concat(nc);return{ordered:fin,before,after:this.routeKm(ord),changed:fin.some((s,i)=>s.id!==st[i].id)};
 },
 evalID(tr,trip){
  const fl=[],pL=['passport','passport-card','military-dhs'].includes(tr.idType),intl=this.isIntl(trip),ctys=this.countries(trip),hasMX=ctys.includes('MX');
  if(!tr.idExpiry)fl.push(F('warn','ID expiration not entered',`Add expiry on Documents to verify against return ${trip.end}.`,'documents'));
  else{const dS=dD(trip.start,tr.idExpiry),dE=dD(trip.end,tr.idExpiry);if(dS<0)fl.push(F('danger','Primary ID expires before departure',`Expires ${tr.idExpiry}, before ${trip.start}.`,'documents'));else if(dE<0)fl.push(F('danger','Primary ID expires during trip',`Expires ${tr.idExpiry}, before return ${trip.end}.`,'documents'));else if(dE<=30)fl.push(F('warn','ID expires within 30 days of return',`Expires ${tr.idExpiry} (${dE}d after return).`,'documents'));else if(intl&&dE<=180)fl.push(F('warn','Passport expires within 6 months of return',`Expires ${tr.idExpiry} (${dE}d after return). Some airlines recommend 6+ months validity.`,'documents'))}
  if(intl){
   if(trip.transport==='fly'&&tr.idType!=='passport'&&!tr.hasPassport)fl.push(F('danger','Passport Book required for international flights','Flights to/from Canada or Mexico require a valid Passport Book (Passport Cards & REAL IDs are not valid for international air travel).','documents'));
   else if(trip.transport!=='fly'&&!['passport','passport-card'].includes(tr.idType)&&!tr.hasPassport)fl.push(F('danger','Passport or WHTI ID required for border crossing','Land/rail entry to Canada or Mexico requires a Passport Book, Passport Card, or Enhanced Driver\'s License / NEXUS / SENTRI.','documents'));
   if(hasMX&&trip.transport==='drive')fl.push(F('info','Mexico driving: FMM, TIP & Mexican liability insurance','Carry FMM tourist card, Temporary Import Permit (outside border free zone), and Mexican auto liability policy.','documents'));
  }else{
   if(trip.transport==='fly'&&!pL&&!tr.realId)fl.push(tr.hasPassport?F('warn','Not REAL ID — bring backup Passport','TSA requires REAL ID or accepted backup (Passport/Card) for domestic flights.','documents'):F('danger','REAL ID required for domestic flights','Not REAL ID-compliant and no backup Passport checked.','documents'));
  }
  if(trip.transport==='drive'&&tr.idType!=='drivers-license')fl.push(F('warn',"Confirm driver's license for driving trip","Primary ID isn't a driver's license.",'documents'));
  return fl;
 },
 genPack(t){
  const days=M.max(1,(dD(t.start,t.end)||0)+1),cd=M.min(days,t.laundry?5:days),{lowC,highC,rainPct}=t.climate,o=[];
  const a=(n,q,c,co=0,ml=0)=>o.push({id:uid('pk'),name:n,qty:q,category:c,carryOnOnly:!!co,bag:CO,ml,packed:false,generated:true}),add=(arr,c)=>{for(const n of arr)a(n,1,c)};
  const tr=t.transport||'fly';
  const idItem=tr==='drive'?"Driver's license":tr==='train'?'Government ID':'Government ID / REAL ID';
  const btlItem=tr==='fly'?'Reusable water bottle (empty TSA)':'Reusable water bottle (filled)';
  const pwrItem=tr==='fly'?'Power bank (carry-on only)':tr==='drive'?'Emergency power bank':'Power bank (seat-side)';
  for(const x of[[idItem,1,'essentials',1],['Health insurance card',1,'essentials',1],['Payment cards + backup cash',1,'essentials',1],[btlItem,1,'essentials',1],['Broken-in walking shoes',1,'clothing'],['Underwear',cd+1,'clothing'],['Socks (pairs)',cd+1,'clothing'],['Tops / T-shirts',cd,'clothing'],['Bottoms / Pants / Shorts',M.max(1,M.ceil(cd/2)),'clothing'],['Sleepwear',1,'clothing'],['Toothbrush & toothpaste',1,'toiletries',0,50],['Travel sunscreen',1,'toiletries',0,89],['Hand sanitizer',1,'toiletries',0,60],['Deodorant',1,'toiletries'],['Phone + charger + cable',1,'tech',1],[pwrItem,1,'tech',1],['Packing cubes',1,'organization']])a(...x);
  if(t.laundry)a('Laundry detergent sheets',1,'organization');
  if(lowC<=0)add(['Insulated winter coat','Thermal base layers','Warm hat, gloves & scarf'],'clothing');
  else if(lowC<=10)add(['Warm jacket / puffer','Sweater / fleece layer','Light beanie / gloves'],'clothing');
  else if(lowC<=18)a('Light jacket / cardigan',1,'clothing');
  if(highC>=26){a('Breathable warm-weather tops',M.min(cd,3),'clothing');a('Sunglasses & sun hat',1,'essentials')}
  if(rainPct>=30)add(['Packable rain jacket / umbrella','Water-resistant shoes / extra socks'],'clothing');
  if(t.vibe.includes('outdoors')||t.vibe.includes('adventure'))add(['Daypack','Compact first-aid kit','Headlamp / flashlight'],'gear');
  if(t.vibe.includes('nightlife')||t.vibe.includes('food'))a('Smart-casual evening outfit',1,'clothing');
  if(t.vibe.includes('business'))a('Business attire + laptop charger',1,'clothing');
  if(t.transport==='fly'){a('Clear 1-quart zip bag (TSA)',1,'organization',1);a('TSA-approved lock',1,'organization')}
  if(t.transport==='train'){a('Seat-side daypack',1,'organization',1);a('Luggage ID tags',1,'organization')}
  if(t.transport==='drive'){add(['Roadside emergency kit & jumper cables','Spare tire, jack & pressure check','Car USB charger & phone mount','Road snacks & extra water'],'driving');a('Vehicle registration & insurance proof',1,'essentials',1)}
  if(this.isIntl(t)){const ctys=this.countries(t);a('Passport (+ digital/paper copy)',1,'essentials',1);a('Unlocked phone / eSIM or roaming plan',1,'tech',1);if(ctys.includes('MX')){a('Small-denomination MXN cash + coin',1,'essentials',1);if(t.transport==='drive')a('Mexican auto insurance & TIP docs',1,'essentials',1);if(highC>=24||rainPct>=30)a('Insect repellent (DEET/picaridin)',1,'toiletries',0,89)}if(ctys.includes('CA')&&t.transport==='drive')a('Canada Non-Resident Insurance Card',1,'essentials',1)}
  return o;
 },
 liquids(pk,tr){const l=pk.filter(p=>+p.ml>0),co=l.filter(p=>p.bag!=='checked'),ck=l.filter(p=>p.bag==='checked'),over=co.filter(p=>p.ml>this.TSA_ML),coMl=co.reduce((s,p)=>s+p.ml*(p.qty||1),0),ckMl=ck.reduce((s,p)=>s+p.ml*(p.qty||1),0);return{co,ck,over,coMl,ckMl,overQt:coMl>this.QT_ML,enf:tr==='fly'}},
 coverage(t){
  const n=[],m=t.money,intl=this.isIntl(t),ctys=this.countries(t),hasMX=ctys.includes('MX'),hasCA=ctys.includes('CA');
  if(intl)n.push(F('warn','International medical & medevac coverage','Most US domestic health plans & Medicare do not cover care in Canada or Mexico — verify international coverage or add travel medical/evacuation insurance.'));
  else n.push(m.healthInNetwork?F('ok','Health plan in-network','Carry insurance card & confirm urgent-care co-pay.'):F('danger','Health plan may be out-of-network','Verify out-of-state ER/urgent care, deductibles & telehealth.'));
  if(m.prepaidCost>=1000||(t.transport==='fly'&&m.prepaidCost>=500))n.push(F('warn',`High prepaid cost (${U.usd(m.prepaidCost)})`,'Check card trip cancellation/delay perks or standalone trip protection.'));
  if(hasMX&&(m.rentalCar||t.transport==='drive'))n.push(F('danger','Mexican auto liability insurance required','US auto policies & credit card CDW do NOT satisfy mandatory Mexican third-party liability law — purchase Mexican liability insurance.'));
  else if(hasCA&&(m.rentalCar||t.transport==='drive'))n.push(F('info','Canada driving coverage note','US auto policies usually extend to Canada; carry a Canadian Non-Resident Inter-Province Insurance Card if driving your own car.'));
  else if(m.rentalCar)n.push(m.ownAutoCoversRental||m.cardHasCDW?F('ok','Rental car collision coverage noted',`Via ${[m.ownAutoCoversRental&&'personal auto',m.cardHasCDW&&'card CDW'].filter(Boolean).join(' + ')}. Verify primary/secondary & liability.`):F('warn','Rental car coverage unconfirmed','Check personal auto policy & card CDW before buying counter waivers.'));
  if(t.vibe.includes('adventure')||t.vibe.includes('outdoors'))n.push(F('info','Adventure / outdoor evacuation note','Backcountry rescue & medevac may be excluded — review riders if remote.'));
  return n;
 },
 moneySplit(m,d,p){const tot=M.max(0,m.dailyBudget*d*p),cash=tot*m.cashPct/100;return{tot,cash,card:tot-cash,cashDay:d?cash/d:0}},
 gas(d,p){const km=M.max(0,d.km||0),L=km/M.max(.5,d.kmPerL||11.9),cost=L*M.max(0,d.pricePerL||0);return{L,cost,perP:p?cost/p:cost,perKm:km?cost/km:0}},
 dayAn(day,t,s0){
  const w=[],hol=this.holOn(day.date,this.countries(t)),cls=(t.closures||[]).filter(c=>c.date===day.date),fc=day.stops.find(s=>FIN(s.lat)&&FIN(s.lng)),sun=this.sun(fc?fc.lat:s0.lat,fc?fc.lng:s0.lng,day.date,s0.tz),dw=DAYS[dow(day.date)].toLowerCase();
  let pMin=0,tMin=0,prev=null;
  for(const st of day.stops){
   pMin+=st.minutes||0;if(st.transitMin!=null&&FIN(st.transitMin))tMin+=st.transitMin;else if(prev&&FIN(st.lat)&&FIN(st.lng))tMin+=M.max(5,M.round(this.hav(prev.lat,prev.lng,st.lat,st.lng)/35*60));
   if(FIN(st.lat)&&FIN(st.lng))prev=st;
   const bk=RF.blks.find(b=>b.id===st.block)||RF.blks[0],oM=pHM(st.open),cM=pHM(st.close);
   if(oM!==null&&cM!==null){if(cM<=bk.s||oM>=bk.e)w.push(W('danger',`"${st.name}" (${st.open}–${st.close}) outside ${bk.l}.`));else if(cM-oM<st.minutes)w.push(W('warn',`"${st.name}" open window < ${st.minutes}m.`))}
   if(st.closedDates){const tk=st.closedDates.toLowerCase().split(/[,;\s]+/).filter(Boolean);if(tk.includes(day.date)||tk.some(x=>x.startsWith(dw)))w.push(W('danger',`"${st.name}" closed ${day.date} / ${DAYS[dow(day.date)]}.`))}
   if(hol.length&&(st.open||st.booking))w.push(W('warn',`${hol.map(h=>h.name).join(', ')} — verify "${st.name}" hours.`));
   if(st.outdoor&&sun){if(sun.polar==='night')w.push(W('warn',`"${st.name}" outdoor during polar night.`));else if(sun.polar!=='day'){if(st.block==='evening'&&sun.ss<1140)w.push(W('warn',`Outdoor "${st.name}" in Evening; sunset ${fT(sun.ss,'imperial')} (${fT(sun.ss,'metric')}).`));if(st.block==='morning'&&sun.sr>480)w.push(W('info',`Late sunrise (${fT(sun.sr,'imperial')}) for "${st.name}".`))}}
  }
  if(cls.length&&day.stops.length)w.push(W('warn',`Local closure: ${cls.map(c=>c.name).join(', ')}.`));
  const pc=RF.paces[t.pace]||RF.paces.balanced,ov=day.stops.length>pc.ms||(pMin+tMin)>pc.mm;
  if(ov)w.push(W('warn',`Exceeds ${pc.l} pace (${day.stops.length}/${pc.ms} stops, ${pMin+tMin}/${pc.mm}m).`));
  return{sun,hol,cls,pMin,tMin,ov,w};
 },
 overlaps(ts){const a=ts.filter(t=>t.status==='active').sort((x,y)=>x.start.localeCompare(y.start)),o=[];for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++)if(a[j].start<=a[i].end&&a[i].start<=a[j].end)o.push({a:a[i],b:a[j],start:a[i].start>a[j].start?a[i].start:a[j].start,end:a[i].end<a[j].end?a[i].end:a[j].end});return o},
 readiness(state,t){
  const td=tdy(),fl=[],cats=Object.create(null),ov=[];let wT=0,wD=0;
  for(const c of t.checklist){const w=c.critical?3:1;wT+=w;if(c.done)wD+=w;const k=c.category||'timeline';(cats[k]||(cats[k]={d:0,t:0})).t++;if(c.done)cats[k].d++;const due=aD(t.start,c.dueOffsetDays||0);if(!c.done&&dD(td,due)<0)ov.push({c,due})}
  if(t.packing.length){wT+=10;wD+=10*t.packing.filter(p=>p.packed).length/t.packing.length}
  for(const n of t.needs){wT++;if(n.done)wD++}
  const score=wT?M.round(wD/wT*100):0;fl.push(...this.evalID(state.traveler,t));
  const lq=this.liquids(t.packing,t.transport);
  if(lq.enf&&lq.over.length)fl.push(F('danger',`${lq.over.length} carry-on liquid(s) > TSA 3.4 oz / 100 ml`,`Over limit: ${lq.over.map(x=>x.name).join(', ')}.`,'packing'));
  if(lq.enf&&lq.overQt)fl.push(F('warn','Carry-on liquids exceed 1-quart bag',`Total ${U.fmtV(lq.coMl,state.settings.units)} > 32 fl oz / 946 ml.`,'packing'));
  if(ov.length)fl.push(F(ov.some(x=>x.c.critical)?'danger':'warn',`${ov.length} overdue pre-trip task(s)`,ov.slice(0,3).map(x=>`${x.c.title} (due ${x.due})`).join('; '),'timeline'));
  if(!t.money.healthInNetwork)fl.push(F('warn','Out-of-network health insurance flagged','Review coverage on Money tab.','money'));
  const s0=RF.sm[t.states[0]]||RF.states[0];let iD=0,iW=0;
  for(const d of t.days)for(const x of this.dayAn(d,t,s0).w){if(x.sev==='danger')iD++;else if(x.sev==='warn')iW++}
  if(iD||iW)fl.push(F(iD?'danger':'warn',`Itinerary: ${[iD&&`${iD} conflict(s)`,iW&&`${iW} warning(s)`].filter(Boolean).join(' & ')}`,'Hours, holiday, daylight, or pace warnings on Itinerary.','itinerary'));
  for(const o of this.overlaps(state.trips).filter(x=>x.a.id===t.id||x.b.id===t.id)){const ot=o.a.id===t.id?o.b:o.a;fl.push(F('warn',`Dates overlap "${ot.name}"`,`Active trips overlap ${o.start}–${o.end}.`,'trips'))}
  const rk={danger:0,warn:1,info:2,ok:3};fl.sort((a,b)=>(rk[a.sev]??9)-(rk[b.sev]??9));
  return{score,flags:fl,cats,ovCnt:ov.length};
 },
 icsEsc:t=>String(t||'').replace(/\r/g,'').replace(CTL,'').replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\n/g,'\\n'),
 icsFold(l){if(l.length<=75)return l;const o=[l.slice(0,75)];for(let i=75;i<l.length;i+=74)o.push(' '+l.slice(i,i+74));return o.join('\r\n')},
 buildICS(t){
  const c=s=>s.replace(/-/g,''),st=new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z',ls=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//RC Travel//Offline North America//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH'];
  const ev=(uid,f)=>{ls.push('BEGIN:VEVENT');for(const[k,v]of[['UID',this.icsEsc(uid)+'@rctravel.offline'],['DTSTAMP',st],...f])ls.push(this.icsFold(`${k}:${v}`));ls.push('END:VEVENT')};
  const loc=t.states.map(x=>RF.sm[x]?.name||x).join(', ')+(t.cityNotes?' — '+t.cityNotes:'');
  ev('trip-'+t.id,[['DTSTART;VALUE=DATE',c(t.start)],['DTEND;VALUE=DATE',c(aD(t.end,1))],['SUMMARY',this.icsEsc(t.name)],['LOCATION',this.icsEsc(loc)],['DESCRIPTION',this.icsEsc(`${t.transport}, party ${t.party}, pace ${t.pace}`)]]);
  for(const d of t.days)for(const s of d.stops){const bk=RF.blks.find(b=>b.id===s.block)||RF.blks[0],om=pHM(s.open),sM=FIN(s.startMin)?s.startMin:(om!==null&&om>=bk.s&&om<bk.e?om:bk.s+60),eM=M.min(1435,sM+(s.minutes||60)),hm=m=>p2(M.floor(m/60))+p2(m%60)+'00';ev(`st-${t.id}-${d.date}-${s.id}`,[['DTSTART',`${c(d.date)}T${hm(sM)}`],['DTEND',`${c(d.date)}T${hm(eM)}`],['SUMMARY',this.icsEsc(`${s.name} (${t.name})`)],['DESCRIPTION',this.icsEsc([bk.l,s.booking&&'Booking',s.outdoor&&'Outdoor',s.dogFriendly&&'Dog Friendly',s.open&&`${s.open}-${s.close}`].filter(Boolean).join(' | '))]])}
  for(const x of t.checklist.filter(i=>i.critical&&!i.done)){const due=aD(t.start,x.dueOffsetDays||0);ev(`ck-${t.id}-${x.id}`,[['DTSTART;VALUE=DATE',c(due)],['DTEND;VALUE=DATE',c(aD(due,1))],['SUMMARY',this.icsEsc(`[Prep] ${x.title} (${t.name})`)]])}
  ls.push('END:VCALENDAR');return ls.join('\r\n')+'\r\n';
 },
 buildCalData(trips,u='imperial'){
  const blkOrd=O.fromEntries(RF.blks.map((b,i)=>[b.id,i])),blkDef={morning:480,afternoon:720,evening:1050};
  const list=(trips||[]).slice().sort((a,b)=>a.start.localeCompare(b.start)).map(t=>{
   let totalStops=0,totalPlannedMin=0;
   const days=(t.days||[]).map((d,di)=>{
    const cur={morning:480,afternoon:720,evening:1050};
    const stops=(d.stops||[]).map((s,oi)=>{
     let sm;
     if(FIN(s.startMin))sm=s.startMin;
     else{const b=s.block in blkDef?s.block:'morning';sm=cur[b];cur[b]+=M.max(30,M.ceil((s.minutes||60)/30)*30)}
     const mins=rC(s.minutes,5,720,60),em=M.min(1439,sm+mins);
     totalStops++;totalPlannedMin+=mins;
     return{id:s.id,name:s.name,block:s.block,startMin:sm,endMin:em,startTime:fT(sm,u),endTime:fT(em,u),minutes:mins,open:s.open||'',close:s.close||'',booking:!!s.booking,outdoor:!!s.outdoor,dogFriendly:!!s.dogFriendly,transitMin:s.transitMin??null,closedDates:s.closedDates||'',oi};
    }).sort((a,b)=>a.startMin-b.startMin||(blkOrd[a.block]??9)-(blkOrd[b.block]??9)||a.oi-b.oi).map(({oi,...rest})=>rest);
    const plannedMin=stops.reduce((acc,s)=>acc+s.minutes,0);
    return{dayNumber:di+1,date:d.date,plannedMin,stops};
   });
   return{id:t.id,name:t.name,start:t.start,end:t.end,daysCount:(dD(t.start,t.end)||0)+1,transport:t.transport,address:t.cityNotes||'',destinations:(t.states||[]).slice(),totalStops,totalPlannedMin,days};
  });
  return{schema:1,exportedAt:new Date().toISOString(),tripCount:list.length,trips:list};
 },
 buildMultiICS(trips,u='imperial'){
  const data=this.buildCalData(trips,u),c=s=>s.replace(/-/g,''),st=new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z',hm=m=>p2(M.floor(m/60))+p2(m%60)+'00';
  const ls=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//RC Travel//Offline North America//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:RC Travel Trips'];
  const ev=(uid,f)=>{ls.push('BEGIN:VEVENT');for(const[k,v]of[['UID',this.icsEsc(uid)+'@rctravel.offline'],['DTSTAMP',st],...f])ls.push(this.icsFold(`${k}:${v}`));ls.push('END:VEVENT')};
  for(const t of data.trips){
   const loc=t.destinations.map(x=>RF.sm[x]?.name||x).join(', ')+(t.address?' — '+t.address:'');
   const bd=t.days.map(d=>{
    const stL=d.stops.length?d.stops.map(s=>`  • ${s.startTime}–${s.endTime} (${s.minutes}m) ${s.name} [${cap(s.block)}]${s.booking?' [Booking]':''}`).join('\n'):'  • Flexible day';
    return`Day ${d.dayNumber} (${d.date}, ${d.plannedMin}m):\n${stL}`;
   }).join('\n');
   ev('ov-trip-'+t.id,[['DTSTART;VALUE=DATE',c(t.start)],['DTEND;VALUE=DATE',c(aD(t.end,1))],['SUMMARY',this.icsEsc(`${t.name} (${t.daysCount}d · ${t.transport})`)],['LOCATION',this.icsEsc(loc)],['DESCRIPTION',this.icsEsc(`Itinerary (${t.totalStops} stops, ${t.totalPlannedMin}m total):\n${bd}`)]]);
   for(const d of t.days)for(const s of d.stops){
    const desc=[cap(s.block),`${s.minutes}m`,s.open&&s.close&&`Open ${s.open}-${s.close}`,s.booking&&'Booking',s.outdoor&&'Outdoor',s.dogFriendly&&'Dog Friendly',s.transitMin!=null&&`Transit +${s.transitMin}m`,s.closedDates&&`Closed ${s.closedDates}`].filter(Boolean).join(' | ');
    ev(`ov-st-${t.id}-${d.date}-${s.id}`,[['DTSTART',`${c(d.date)}T${hm(s.startMin)}`],['DTEND',`${c(d.date)}T${hm(s.endMin)}`],['SUMMARY',this.icsEsc(`${s.name} (${t.name})`)],['LOCATION',this.icsEsc(loc)],['DESCRIPTION',this.icsEsc(desc)]]);
   }
  }
  ls.push('END:VCALENDAR');return ls.join('\r\n')+'\r\n';
 }
};

// Store
let sErr='';
const defNeeds=tr=>({fly:[['Boarding passes','Save offline + screenshot'],['Rental car reservation',"Driver's license & card"]],drive:[['Vehicle registration & insurance','Current copy in glovebox'],['Toll transponder / pass','Check E-ZPass / regional balance']],train:[['Rail tickets / e-ticket PDF','Save offline'],['Station transfer plan','Check arrival & transit hours']]}[tr]||[]).map(([type,note])=>({id:uid('nd'),type,note,done:false}));
function mkT(o={}){
 const start=isYMD(o.start)?o.start:aD(tdy(),21),end=isYMD(o.end)&&dD(start,o.end)>=0?o.end:aD(start,4),states=Array.isArray(o.states)&&o.states.length?o.states:['CO'],st=RF.sm[states[0]]||RF.states[0],cl=st.climate[sea(start)],tr=o.transport||'fly';
 const ctys=[...new Set(states.map(c=>RF.sm[c]?.country||'US'))],intl=ctys.some(c=>c!=='US');
 const chk=[...RF.defChk,...(RF.modeChk[tr]||RF.modeChk.fly)].map(([category,title,dueOffsetDays,cr])=>({id:uid('ck'),category,title,dueOffsetDays,done:false,critical:!!cr}));
 if(intl){chk.push({id:uid('ck'),category:'docs',title:'Verify Passport validity (6+ mo beyond return recommended)',dueOffsetDays:-90,done:false,critical:true},{id:uid('ck'),category:'tech',title:'Confirm international roaming / eSIM plan (CA/MX)',dueOffsetDays:-7,done:false,critical:true},{id:uid('ck'),category:'money',title:'Verify no-FTF card & international medical/medevac coverage',dueOffsetDays:-14,done:false,critical:true});if(ctys.includes('MX')&&tr==='drive')chk.push({id:uid('ck'),category:'docs',title:'Arrange Mexican auto liability insurance & TIP/FMM',dueOffsetDays:-7,done:false,critical:true})}
 const notes=[...RF.lTpls,...(RF.modeTpls[tr]||RF.modeTpls.fly)].map(([title,body])=>({id:uid('nt'),title,body}));
 for(const c of ctys)for(const[title,body]of(RF.intlTpls[c]||[]))notes.push({id:uid('nt'),title,body});
 const baseIdDoc=tr==='drive'?"Driver's License, Registration & Insurance":tr==='train'?'Government ID & Rail Tickets':'Primary Government ID / REAL ID';
 const docs=(intl?['Valid Passport Book / Card','Health & Travel Medical Insurance','Lodging & Transport Confirmations']:[baseIdDoc,'Health Insurance Card','Lodging & Transport Confirmations']).map(name=>({name,carryOn:true}));
 const b=SC.sTrip({id:uid('trp'),name:o.name||`${st.name} Trip`,status:o.status||'active',states,cityNotes:o.cityNotes||'',description:o.description||'',start,end,transport:tr,party:o.party||2,vibe:o.vibe||['food','outdoors','culture'],pace:o.pace||'balanced',laundry:!!o.laundry,lodging:o.lodging||'hotel',climate:{band:SC.band(cl.highC),lowC:cl.lowC,highC:cl.highC,rainPct:cl.rainPct},money:o.money||{dailyBudget:160,cashPct:15,prepaidCost:850,healthInNetwork:!intl,rentalCar:tr==='fly',ownAutoCoversRental:false,cardHasCDW:false},drive:o.drive||{km:550,kmPerL:11.9,pricePerL:.95},needs:defNeeds(tr),docs,checklist:chk,notes,closures:[],bookings:o.bookings||[]});
 b.packing=RL.genPack(b);return b;
}
function smp(){
 const s=aD(tdy(),18),t=mkT({name:'Colorado Front Range & Rockies',states:['CO','UT'],cityNotes:'Denver, Boulder & Moab',description:'Four-day Front Range & Rockies trip covering Denver, Boulder trails, and Moab red rocks.',start:s,end:aD(s,3),transport:'fly',party:2});
 if(t.days[0])t.days[0].stops=[SC.sStop({name:'Union Station Coffee & Walk',block:'morning',minutes:60,lat:39.7531,lng:-105.0002,open:'07:00',close:'15:00'}),SC.sStop({name:'Denver Art Museum',block:'afternoon',minutes:120,lat:39.7372,lng:-104.9893,open:'10:00',close:'17:00',booking:1}),SC.sStop({name:'Red Rocks Sunset Overlook',block:'evening',minutes:75,lat:39.6654,lng:-105.2057,open:'06:00',close:'22:00',outdoor:1})];
 if(t.days[1])t.days[1].stops=[SC.sStop({name:'Chautauqua Trailhead Hike',block:'morning',minutes:150,lat:39.9988,lng:-105.2815,open:'06:00',close:'21:00',outdoor:1,dogFriendly:1}),SC.sStop({name:'Pearl Street Lunch & Shops',block:'afternoon',minutes:90,lat:40.018,lng:-105.2793,open:'11:00',close:'20:00',outdoor:1})];
 t.bookings=[
  SC.sBooking({name:'The Crawford Hotel — Union Station',category:'lodging',cost:642,address:'1701 Wynkoop St, Denver, CO 80202',date:s,time:'15:00',site:'Direct (Hotel / Airline)',status:'confirmed',confCode:'DEN-CRW-409',notes:'3 nights · check-in 3:00 PM',quotes:[
   {site:'Booking.com',price:589,fees:78,refundable:true,perks:'Genius 10% · Free cancel 48h prior'},
   {site:'Expedia',price:575,fees:82,refundable:true,perks:'One Key Cash +$12'},
   {site:'Hotels.com',price:610,fees:74,refundable:false,perks:'VIP property credit'}
  ]}),
  SC.sBooking({name:'Denver Art Museum (Timed Entry)',category:'activity',cost:44,address:'100 W 14th Ave Pkwy, Denver, CO 80204',date:s,time:'13:00',site:'Direct (Hotel / Airline)',status:'confirmed',confCode:'DAM-2218',notes:'2 adult general admission tickets',quotes:[
   {site:'Tripadvisor',price:48,fees:6,refundable:true,perks:'Free cancel up to 24h prior'},
   {site:'Expedia',price:46,fees:5,refundable:false,perks:'Mobile ticket bundle'}
  ]})
 ];
 return t;
}
let S;
const ST={
 load(){try{const r=localStorage.getItem(SKEY);S=SC.sState(r?SC.parse(r):{trips:[]});sErr=''}catch(_){sErr='Local storage unreadable; using in-memory session.';S=SC.sState({trips:[]})}return S},
 save(){try{localStorage.setItem(SKEY,J.stringify(S));sErr='';if(window.parent&&window.parent!==window){window.parent.postMessage({type:'carnsi:achievement-event',app:'rc-travel',event:'place-saved'},(!window.location.origin||window.location.origin==='null')?'*':window.location.origin);}}catch(_){sErr='Cannot write localStorage (private mode or full). Export JSON on Data tab.'}const b=$('storage-banner');b.textContent=sErr;b.hidden=!sErr},
 trip(){return S.trips.find(t=>t.id===S.settings.activeTripId)||null}
};

// Local Locations Database (IndexedDB + in-memory fallback)
const LDB_NAME='rc_travel_locations_v1',LDB_STORE='locations';
let LOCS=[],ldbReady=false,ldbMode='indexeddb',ldbErr='',_ldbP=null;
const LDB={
 open(){
  if(_ldbP)return _ldbP;
  _ldbP=new Promise((res,rej)=>{
   if(typeof indexedDB==='undefined')return rej(Error('No IndexedDB'));
   try{
    const req=indexedDB.open(LDB_NAME,1);
    req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(LDB_STORE))db.createObjectStore(LDB_STORE,{keyPath:'id'})};
    req.onsuccess=()=>res(req.result);
    req.onerror=()=>{_ldbP=null;rej(req.error||Error('IDB open failed'))};
   }catch(e){_ldbP=null;rej(e)}
  });
  return _ldbP;
 },
 _tx(mode,fn){
  return this.open().then(db=>new Promise((res,rej)=>{
   const tx=db.transaction(LDB_STORE,mode),st=tx.objectStore(LDB_STORE);
   let out;try{out=fn(st)}catch(e){return rej(e)}
   tx.oncomplete=()=>res(out?.result!==undefined?out.result:out);
   tx.onerror=()=>rej(tx.error||Error('IDB tx failed'));
  }));
 },
 async init(){
  try{
   const rows=await this._tx('readonly',st=>st.getAll());
   LOCS=(Array.isArray(rows)?rows:[]).map(x=>SC.sLoc(x)).sort((a,b)=>a.name.localeCompare(b.name));
   ldbMode='indexeddb';ldbErr='';
  }catch(_){
   ldbMode='memory';ldbErr='IndexedDB unavailable; locations stored in memory for this session.';
  }
  ldbReady=true;render();
 },
 all:()=>LOCS,
 get:id=>LOCS.find(x=>x.id===id)||null,
 async put(raw){
  const loc=SC.sLoc({...raw,updatedAt:new Date().toISOString()}),i=LOCS.findIndex(x=>x.id===loc.id);
  if(i>=0)LOCS[i]=loc;else LOCS.push(loc);
  LOCS.sort((a,b)=>a.name.localeCompare(b.name));
  if(ldbMode==='indexeddb'){try{await this._tx('readwrite',st=>st.put(loc))}catch(_){ldbMode='memory';ldbErr='IndexedDB write failed; using in-memory session.'}}
  return loc;
 },
 async del(id){
  LOCS=LOCS.filter(x=>x.id!==id);
  if(ldbMode==='indexeddb'){try{await this._tx('readwrite',st=>st.delete(id))}catch(_){}}
 },
 async clear(){
  LOCS=[];
  if(ldbMode==='indexeddb'){try{await this._tx('readwrite',st=>st.clear())}catch(_){}}
 },
 async merge(arr){
  let n=0;
  for(const r of arr){
   const loc=SC.sLoc(r);
   if(LOCS.some(x=>x.id===loc.id))loc.id=uid('loc');
   await this.put(loc);n++;
  }
  return n;
 },
 async replace(arr){
  await this.clear();
  for(const r of arr)await this.put(r);
  return LOCS.length;
 },
 stats(){
  let assets=0,images=0,bytes=0;
  for(const l of LOCS){
   assets+=l.assets.length;
   for(const a of l.assets){if(a.type==='image'){images++;bytes+=a.size||a.dataUrl.length*0.75}else bytes+=(a.body?.length||0)+(a.name?.length||0)}
   for(const v of[...(l.instagram||[]),...(l.youtube||[])])if(v.thumbnail)bytes+=v.thumbnail.length*0.75;
  }
  return{count:LOCS.length,assets,images,bytes:M.round(bytes)};
 }
};

function mkSamplePng(bg,fg,label){
 try{
  const c=document.createElement('canvas');c.width=240;c.height=150;const x=c.getContext('2d');
  if(!x)throw 0;
  x.fillStyle=bg;x.fillRect(0,0,240,150);
  x.fillStyle=fg;x.beginPath();x.moveTo(0,150);x.lineTo(75,55);x.lineTo(135,110);x.lineTo(185,40);x.lineTo(240,150);x.closePath();x.fill();
  x.fillStyle='#f2f2f2';x.font='bold 14px monospace';x.fillText(label,12,24);
  return c.toDataURL('image/png');
 }catch(_){return'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='}
}
function smpLocs(){
 return[
  SC.sLoc({name:'Red Rocks Amphitheatre',category:'nature',stateCode:'CO',city:'Morrison, CO',lat:39.6654,lng:-105.2057,open:'06:00',close:'22:00',minutes:90,outdoor:true,dogFriendly:true,tags:['sunset','amphitheatre','trails'],notes:'Arrive 45 min before sunset for Upper North Lot parking. Trading Post Trail is a scenic 1.4-mi loop.',assets:[
   {type:'image',name:'Red Rocks Sunset Overlook.png',caption:'View from upper plaza at dusk',dataUrl:mkSamplePng('#2d1638','#c084fc','RED ROCKS SUNSET')},
   {type:'image',name:'Trading Post Trail Map.png',caption:'Offline trail reference card',dataUrl:mkSamplePng('#14281d','#4ade80','TRAIL LOOP 1.4 MI')},
   {type:'note',name:'Parking & Access',body:'Upper North Lot is closest to Visitor Center & top steps; South Lot for Trading Post Trail.'}
  ]}),
  SC.sLoc({name:'Denver Art Museum',category:'culture',stateCode:'CO',city:'Denver, CO',lat:39.7372,lng:-104.9893,open:'10:00',close:'17:00',closedDates:'Mon',minutes:120,booking:true,tags:['museum','downtown','architecture'],notes:'Hamilton Building & Martin Building connected via skybridge. Lockers available near main entrance.',assets:[
   {type:'image',name:'Hamilton Building Facade.png',caption:'Titanium-clad Libeskind wing',dataUrl:mkSamplePng('#172554','#60a5fa','DENVER ART MUSEUM')},
   {type:'image',name:'Gallery Floor Plan.png',caption:'Level 2–4 highlights',dataUrl:mkSamplePng('#292524','#fbbf24','GALLERY LEVELS')}
  ]})
 ];
}
function readImgFile(file,compress=true){
 return new Promise((res,rej)=>{
  if(!file||!file.type||!file.type.startsWith('image/')||file.type.includes('svg'))return rej(Error('Unsupported image type (SVG not allowed).'));
  const r=new FileReader();
  r.onerror=()=>rej(Error('Failed to read image.'));
  r.onload=()=>{
   const raw=String(r.result||'');
   if(!IMG_DATA_RE.test(raw))return rej(Error('Invalid image data.'));
   if(!compress||file.size<=250*1024||file.type==='image/gif'){
    if(raw.length>MAX_IMG_B64)return rej(Error('Image exceeds 6 MB base64 limit.'));
    return res({name:cln(file.name,120)||'Image',mime:file.type,dataUrl:raw,size:file.size||M.round(raw.length*0.75)});
   }
   const img=new Image();
   img.onerror=()=>rej(Error('Image decode failed.'));
   img.onload=()=>{
    const maxD=1200;let w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
    if(w>maxD||h>maxD){if(w>=h){h=M.round(h*maxD/w);w=maxD}else{w=M.round(w*maxD/h);h=maxD}}
    const cv=document.createElement('canvas');cv.width=w;cv.height=h;
    const ctx=cv.getContext('2d');if(!ctx)return res({name:cln(file.name,120),mime:file.type,dataUrl:raw,size:file.size});
    ctx.drawImage(img,0,0,w,h);
    const out=cv.toDataURL('image/jpeg',0.84),use=out.length<raw.length?out:raw;
    if(use.length>MAX_IMG_B64)return rej(Error('Compressed image still exceeds 6 MB limit.'));
    res({name:cln(file.name,120)||'Image',mime:use===out?'image/jpeg':file.type,dataUrl:use,size:M.round(use.length*0.75)});
   };
   img.src=raw;
  };
  r.readAsDataURL(file);
 });
}

// DOM
const BLK=new Set(['innerhtml','outerhtml','srcdoc','insertadjacenthtml']);
const PROPS=new Set(['value','checked','disabled','selected','readOnly','required','draggable']);
const isPr=x=>x&&typeof x==='object'&&!(x instanceof Node)&&!Array.isArray(x);
function h(s,mp,...rest){
 const pts=s.split('.'),el=document.createElement(pts[0]),cls=pts.slice(1).join(' ');if(cls)el.className=cls;
 const pr=isPr(mp)?mp:null,kids=pr?rest:[mp,...rest];
 if(pr)for(const[k,v]of O.entries(pr)){
  if(v==null||v===false||BLK.has(k.toLowerCase())||(/^on/i.test(k)&&k!=='on'))continue;
  if(k==='on'){for(const[e,f]of O.entries(v))if(typeof f==='function')el.addEventListener(e,f)}
  else if(k==='className')el.className=cls?`${cls} ${v}`:String(v);
  else if(k==='style'&&typeof v==='object'){for(const[a,b]of O.entries(v))el.style[a]=String(b)}
  else if(PROPS.has(k))el[k]=v;
  else el.setAttribute(k,v===true?'':String(v));
 }
 const add=c=>{if(c==null||typeof c==='boolean')return;if(Array.isArray(c))c.forEach(add);else el.appendChild(c instanceof Node?c:document.createTextNode(String(c)))};
 kids.forEach(add);return el;
}
const clr=el=>{while(el.firstChild)el.removeChild(el.firstChild)},apn=(el,...k)=>el.append(...k.filter(c=>c!=null&&typeof c!=='boolean')),$=id=>document.getElementById(id),un=()=>S.settings.units,applyTheme=th=>{document.documentElement.dataset.ui=th==='gartner'?'gartner':'dark'},go=()=>{ST.save();const m=$('app-main'),y=window.scrollY,mt=m?m.scrollTop:0;render();window.scrollTo(0,y);const m2=$('app-main');if(m2)m2.scrollTop=mt};
const on=(el,e,f)=>el.addEventListener(e,f),rm=(a,id)=>a.filter(x=>x.id!==id),cap=s=>s[0].toUpperCase()+s.slice(1);
const dv=(c,...k)=>h('div.'+c,...k),str=(...k)=>h('strong',...k),btn=(l,fn,c='',x={})=>h('button',{type:'button',className:'btn '+c,on:{click:fn},...x},l);
const sb=l=>h('button.btn.bp.bsm',{type:'submit'},l),fld=(l,el)=>h('label.fld',l,el),bdg=(t,c='muted',st=null)=>h('span',{className:'bg bg-'+c,style:st},t);
const kpi=(l,v,s=null)=>dv('kb',dv('kl',l),dv('kv',v),s?dv('sm.mu',s):null);
const prog=(p,c='')=>dv('pt',h('div',{className:'pf '+c,style:{width:M.min(100,M.max(0,p))+'%'}}));
const fi=(s,...k)=>h('div',{className:'fi '+s},...k),cbx=c=>h('input',{type:'checkbox',checked:!!c}),di=(v,x={})=>h('input',{type:'date',value:v,...x}),pm=(...k)=>h('p.sm.mt1.m0',...k),pmu=t=>h('p.sm.mu',t);
const cb=(on,lbl,fn)=>h('input',{type:'checkbox',checked:!!on,'aria-label':lbl,on:{change:e=>fn(e.target.checked)}});
const chk=(on,l,fn)=>h('label.cki',h('input',{type:'checkbox',checked:!!on,on:{change:e=>fn(e.target.checked)}}),l);
const inp=(t,v,fn,x={})=>h('input',{type:t,value:String(v??''),on:{change:e=>fn(e.target.value)},...x});
const ti=(ph,v='',m=100,req=false)=>h('input',{type:'text',placeholder:ph,value:v,maxLength:String(m),required:req});
const ni=(v,min,max,step,ph)=>h('input',{type:'number',value:v==null?'':String(v),min:min==null?undefined:String(min),max:max==null?undefined:String(max),step:step==null?undefined:String(step),placeholder:ph});
const sel=(opts,v,fn,x={})=>h('select',{on:{change:e=>fn(e.target.value)},...x},...opts.map(([a,b])=>h('option',{value:a,selected:v===a},b)));
const frm=(cls,fn,...k)=>h('form.'+cls,{on:{submit:e=>{e.preventDefault();fn()}}},...k);
const crd=(...k)=>h('section.card.st',...k),sec=(t,...k)=>crd(h('h3',t),...k),sh=(t,sub,...a)=>dv('sh',h('div',h('h2',t),h('p.mu.sm',sub)),...a);
const g2=(...k)=>dv('g2',...k),g3=(...k)=>dv('g3',...k),g4=(...k)=>dv('g4',...k),rw=(...k)=>dv('row',...k),rb=(...k)=>dv('rb',...k);
const tbl=(hd,rows)=>dv('tw',h('table',h('thead',h('tr',...hd.map(x=>h('th',x)))),h('tbody',...rows)));
const chp=(items,cur,fn)=>dv('row.mb',...items.map(([id,l])=>h('button.ch',{type:'button','aria-pressed':String(cur===id),on:{click:()=>fn(id)}},l)));
const abr=(ph,fn,bt='+ Add')=>{const i=ti(ph,'',140);return frm('row',()=>{const v=cln(i.value,140);if(v)fn(v)},dv('f1',i),sb(bt))};
const xb=(fn,lbl)=>btn('×',fn,'bgh bsm',{'aria-label':'Delete '+lbl});

let tTm=null;
function tst(m){const b=$('toast-box');b.textContent=m;b.hidden=false;$('status-region').textContent=m;clearTimeout(tTm);tTm=setTimeout(()=>{b.hidden=true},3200)}
function dlg(t,nodes,acts,lg=false){const d=$('app-dialog');d.className='modal'+(lg?' modal-lg':'');clr(d);d.setAttribute('aria-labelledby','dlg-t');d.appendChild(dv('st',h('h3',{id:'dlg-t'},t),...nodes,h('div.row',{style:{justifyContent:'flex-end',marginTop:'.4rem'}},...acts.map(a=>btn(a.l,()=>{if(a.fn&&a.fn(d)===false)return;d.close()},a.c||'')))));d.showModal()}
const cf=(t,m,l,fn,dg=true)=>dlg(t,[h('p.mu',m)],[{l:'Cancel'},{l,c:dg?'bdg-btn':'bp',fn}]);
function pwB(arr){const hits=[];for(const t of arr)for(const x of SC.pii(t))if(!hits.includes(x))hits.push(x);return hits.length?h('div.bn.bn-d.bn0',{role:'alert'},str('Privacy Warning: '),`Detected ${hits.join('; ')}. Never store SSNs, ID/passport numbers, or payment card numbers in browser storage.`):null}
function tbg(t){if(t.status==='archived')return{t:'Archived',c:'muted',cd:'Archived'};if(t.status==='template')return{t:'Template',c:'accent',cd:'Template'};const td=tdy(),s=dD(td,t.start),e=dD(td,t.end),n=(dD(t.start,t.end)||0)+1;return s>0?{t:'Upcoming',c:'info',cd:s===1?'Tomorrow':`In ${s}d`}:e>=0?{t:'In Progress',c:'ok',cd:`Day ${M.abs(s)+1}/${n}`}:{t:'Past',c:'muted',cd:`${M.abs(e)}d ago`}}
function dl(data,name,mime){const u=URL.createObjectURL(new Blob([data],{type:mime})),a=h('a',{href:u,download:name});document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function loadSample(){const s=smp();S.trips.push(s);S.settings.activeTripId=s.id;ui.tab='dashboard';ui.newTrip=false;tst('Loaded sample trip: '+s.name);go()}
let _tripFileIn=null;
function pickTripsFile(){
 if(!_tripFileIn){
  _tripFileIn=h('input',{type:'file',accept:'.json,application/json',style:{display:'none'},on:{change:e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>MAXB){tst('Rejected: > 2 MB limit.');e.target.value='';return}const r=new FileReader();r.onload=()=>doImport(String(r.result||''));r.onerror=()=>tst('Read failed.');r.readAsText(f);e.target.value=''}}});
  document.body.appendChild(_tripFileIn);
 }
 _tripFileIn.value='';
 _tripFileIn.click();
}
function ndT(m){const t=ST.trip();if(t)return t;m.appendChild(dv('card.st',h('h2','No Active Trip Selected'),h('p.mu','Create a trip (US, Canada, or Mexico) or load trip(s) from a JSON file to start offline.'),rw(btn('+ Create New Trip',()=>{ui.tab='trips';render();openTripFormDlg(null,true)},'bp'),btn('Load Trip(s)',pickTripsFile))));return null}
const MC={
 fly:{l:'Fly (Air)',bag:'Carry-On',altBag:'Checked',bagNote:'Carry-on only (never check)',ess:'Carry-On Essentials',essDesc:'Never pack in checked bags: ID, meds, cards, cash, lithium power banks, confirmations.',packTitle:'Packing & TSA Liquids Check',packTip:'Tip: Packing cubes, daypack & TSA-approved locks.',techTitle:'FAA Lithium Battery Rule: ',techDesc:'Spare power banks must travel in carry-on baggage only (never checked), typically <= 100 Wh.',itinSub:'Daylight, bookings, hours & carry-on check.',itinEss:'All carry-on packed!',links:[['dashboard','Dashboard'],['documents','ID & REAL ID'],['money','Trip Protection'],['packing','TSA & Carry-On'],['tech','FAA Batteries'],['local','Airport Transit'],['itinerary','Schedule'],['timeline','Pre-Flight'],['data','Export & Print']]},
 drive:{l:'Drive (Road Trip)',bag:'Cabin',altBag:'Trunk',bagNote:'Keep in cabin / glovebox (not trunk)',ess:'Glovebox & Cabin Essentials',essDesc:'Keep in vehicle cabin or glovebox (not buried in trunk): license, registration, insurance, meds, cards, cash.',packTitle:'Packing & Vehicle Loadout',packTip:'Tip: Pack cabin essentials up front and heavy/emergency gear accessible in the trunk.',techTitle:'Vehicle Power & Offline Navigation: ',techDesc:'Keep phone mount, 12V/USB-C car charger & offline maps ready for dead zones; no FAA battery limits apply.',itinSub:'Daylight, bookings, route & cabin check.',itinEss:'All cabin items packed!',links:[['dashboard','Dashboard'],['documents','Documents'],['money','Gas & Auto Cover'],['packing','Cabin & Trunk'],['tech','Car Power & Maps'],['local','Parking & Tolls'],['itinerary','Route & Stops'],['timeline','Pre-Drive'],['data','Export & Print']]},
 train:{l:'Train (Rail)',bag:'Seat-Side',altBag:'Luggage Rack',bagNote:'Keep at your seat (not luggage rack)',ess:'Seat-Side Daypack Essentials',essDesc:'Keep at your seat: ID, rail e-tickets, meds, cards, cash, power bank.',packTitle:'Packing & Rail Luggage Check',packTip:'Tip: Keep valuables in a seat-side daypack and larger bags on the car luggage rack.',techTitle:'Rail Power & Offline Prep: ',techDesc:'120V outlets are available at most Amtrak/VIA seats; download offline maps, rail tickets & media for rural corridors.',itinSub:'Daylight, bookings, station & seat-side check.',itinEss:'All seat-side packed!',links:[['dashboard','Dashboard'],['documents','ID & Rail Pass'],['money','Rail & Coverage'],['packing','Seat-Side & Rack'],['tech','Seat Power & Media'],['local','Station Transit'],['itinerary','Rail Schedule'],['timeline','Pre-Rail'],['data','Export & Print']]}
};
const mc=t=>MC[t?.transport]||MC.fly;

// Nav
const TABS=[['dashboard','Dashboard'],['trips','Trips'],['plan','Planner'],['bookings','Bookings'],['locations','Locations'],['documents','Documents'],['atlas','Atlas']];
const PLAN_TABS=[['itinerary','Itinerary'],['packing','Packing'],['money','Money'],['timeline','Timeline'],['prep','Prep']];
const UI_THEMES=[
 {id:'dark',name:'Dark',category:'Brutalist / Mono',typography:'JetBrains Mono (uppercase headings)',palette:'Charcoal, Off-White, Purple',swatches:['#141414','#1f1f1f','#f2f2f2','#6b21a8'],description:'High-contrast dark monospace interface with sharp 0px corners, bold borders, and hard offset shadows.'},
 {id:'gartner',name:'Gartner Analyst Report',category:'Editorial / Light',typography:'Inter + IBM Plex Mono',palette:'Cool Gray, Navy, Cobalt',swatches:['#f5f7fa','#ffffff','#002856','#0072ce'],description:'Light executive research-report layout with navy header bar, top-accented cards, flat borders, and subtle 4px rounding.'}
];
const ui={tab:'trips',planTab:'itinerary',prevTab:'dashboard',navOff:0,tf:'active',tfSet:{active:true,template:false,archived:false},tfOpen:false,edId:null,newTrip:false,pf:'all',packCat:'all',tlf:'all',nbI:null,tests:false,locCat:'all',locReg:'all',locQ:'',locDay:'auto',edLocId:null,newLoc:false,hnTab:'meds',kbCat:'all',calWk:0,calTripId:'',calScroll:null,itinView:'hourly',itinDay:'all',itinScroll:null,ovYM:'',ovView:'month',ovDate:'',ovTodayHi:false,uiDdOpen:false,uiQ:'',bkEdId:null,bkNew:false,bkCat:'all',bkCmpId:'',bkSiteQ:''};
function tabIcon(id){
 switch(id){
  case 'dashboard':return pxSvg([[1,1,6,6],[9,1,6,6],[1,9,6,6],[9,9,6,6]],18);
  case 'trips':return pkIcon(18);
  case 'plan':return calIcon(18);
  case 'bookings':return pxSvg([[1,3,14,1],[1,12,14,1],[1,4,1,2],[14,4,1,2],[1,10,1,2],[14,10,1,2],[2,6,1,1],[13,6,1,1],[2,9,1,1],[13,9,1,1],[3,7,1,2],[12,7,1,2],[6,5,1,2],[6,9,1,2],[9,6,3,1],[9,9,3,1]],18);
  case 'locations':return pxSvg([[5,1,6,1],[4,2,8,1],[3,3,3,1],[10,3,3,1],[3,4,2,2],[11,4,2,2],[3,6,3,1],[10,6,3,1],[4,7,8,1],[5,8,6,2],[6,10,4,2],[7,12,2,2],[7,14,2,1]],18);
  case 'documents':return docIcon(18);
  case 'atlas':return pxSvg([[5,1,6,1],[5,14,6,1],[3,2,2,1],[11,2,2,1],[3,13,2,1],[11,13,2,1],[2,3,1,2],[13,3,1,2],[2,11,1,2],[13,11,1,2],[1,5,1,6],[14,5,1,6],[2,7,12,2],[7,2,2,12],[4,4,1,8],[11,4,1,8]],18);
  default:return docIcon(18);
 }
}
const navVisCount=()=>window.innerWidth<=520?4:5;
function syncNavView(ensureActive=false){
 const n=$('nav-tabs'),pv=$('nav-prev'),nx=$('nav-next');if(!n)return;
 if(window.innerWidth>760){n.style.removeProperty('--nav-vis');n.style.removeProperty('--nav-off');if(pv)pv.disabled=false;if(nx)nx.disabled=false;return}
 const vis=navVisCount(),maxOff=M.max(0,TABS.length-vis);
 if(ensureActive){const idx=TABS.findIndex(t=>t[0]===ui.tab);if(idx>=0){if(idx<ui.navOff)ui.navOff=idx;else if(idx>=ui.navOff+vis)ui.navOff=idx-vis+1}}
 ui.navOff=clamp(ui.navOff,0,maxOff);
 n.style.setProperty('--nav-vis',String(vis));
 n.style.setProperty('--nav-off',String(ui.navOff));
 if(pv)pv.disabled=ui.navOff<=0;
 if(nx)nx.disabled=ui.navOff>=maxOff;
}
function goTab(id){
 if(id==='itinerary'||id==='packing'||id==='money'||id==='timeline'){ui.tab='plan';ui.planTab=id;render();return}
 if(id==='tech'||id==='local'||id==='prep'){ui.tab='plan';ui.planTab='prep';render();return}
 if(id==='data'){if(ui.tab!=='data')ui.prevTab=ui.tab;ui.tab='data';render();return}
 if(TABS.some(t=>t[0]===id)){ui.tab=id;render()}
}
function buildTabs(){const n=$('nav-tabs');clr(n);for(const[id,l]of TABS)n.appendChild(h('button.ntab',{type:'button',role:'tab',id:'tab-'+id,'aria-selected':'false','aria-controls':'app-main','aria-label':l,title:l,on:{click:()=>goTab(id)}},h('span.ntab-ico',tabIcon(id)),h('span.ntab-lbl',{id:'tl-'+id},l),h('span.ncnt',{id:'tc-'+id,hidden:true})))}
function rHd(){
 const db=$('btn-data');if(db)db.setAttribute('aria-pressed',String(ui.tab==='data'));
 const s=$('hdr-trip-select');clr(s);const ts=S.trips.slice().sort((a,b)=>a.start.localeCompare(b.start));
 if(!ts.length){s.appendChild(h('option',{value:''},'No trips yet'));s.disabled=true}
 else{s.disabled=false;for(const[l,st]of[['Active Trips','active'],['Templates','template'],['Archived','archived']]){const g=ts.filter(t=>t.status===st);if(g.length)s.appendChild(h('optgroup',{label:l},...g.map(t=>h('option',{value:t.id,selected:t.id===S.settings.activeTripId},`${t.name} (${t.states.join('/')})`))))}}
 const act=ST.trip(),rdy=act?RL.readiness(S,act):null,dng=rdy?rdy.flags.filter(f=>f.sev==='danger').length:0,aCnt=S.trips.filter(x=>x.status==='active').length;
 for(const[id,defL]of TABS){const tb=$('tab-'+id);tb?.setAttribute('aria-selected',String(ui.tab===id));const tl=$('tl-'+id);if(tl)tl.textContent=defL;const c=$('tc-'+id);if(!c)continue;let v='',al=false;if(id==='trips'&&aCnt)v=String(aCnt);else if(id==='bookings'&&act?.bookings?.length)v=String(act.bookings.length);else if(id==='locations'&&LOCS.length)v=String(LOCS.length);else if(id==='dashboard'&&dng){v=String(dng);al=true}else if(id==='plan'&&rdy?.ovCnt){v=String(rdy.ovCnt);al=true}c.textContent=v;c.hidden=!v;c.className='ncnt'+(al?' al':'');tb?.setAttribute('aria-label',v?`${defL} (${v})`:defL)}
 syncNavView(true);
}

// Trips
function delTrip(t){cf('Delete Trip',`Delete "${t.name}" permanently?`,'Delete',()=>{const sx=window.scrollX,sy=window.scrollY;S.trips=rm(S.trips,t.id);if(S.settings.activeTripId===t.id)S.settings.activeTripId=(S.trips.find(x=>x.status==='active')||S.trips[0])?.id||'';tst('Deleted trip.');go();window.scrollTo({left:sx,top:sy,behavior:'instant'});requestAnimationFrame(()=>window.scrollTo({left:sx,top:sy,behavior:'instant'}))})}
function tripForm(trip,isNew,onClose=null){
 const u=un(),tl=im(u)?'°F':'°C',d={name:trip?.name||'',states:trip?trip.states.slice():['CA'],city:trip?.cityNotes||'',desc:trip?.description||'',start:trip?.start||aD(tdy(),21),end:trip?.end||aD(tdy(),25),tr:trip?.transport||'fly',party:trip?.party||2,lodg:trip?.lodging||'hotel',pace:trip?.pace||'balanced',laun:!!trip?.laundry,vibe:trip?trip.vibe.slice():['food','culture'],lo:trip?trip.climate.lowC:10,hi:trip?trip.climate.highC:22,rn:trip?trip.climate.rainPct:20,bnd:trip?.climate.band||'mild'};
 const nIn=h('input',{type:'text',placeholder:'Trip Name','aria-label':'Trip Name',value:d.name,maxLength:'100',required:true}),cIn=ti('Cities / regions',d.city,200),dIn=h('textarea',{value:d.desc,placeholder:'Trip overview, goals, or notes…',maxLength:'1000'}),sIn=di(d.start,{required:true}),eIn=di(d.end,{required:true});
 const trS=sel([['fly','Air'],['drive','Drive'],['train','Train']],d.tr,v=>{d.tr=v}),pIn=ni(d.party,1,20);
 const lS=sel(RF.lodg.map(x=>[x,x.replace('-',' & ').replace(/\b\w/g,c=>c.toUpperCase())]),d.lodg,v=>{d.lodg=v}),pcS=sel(O.entries(RF.paces).map(([k,v])=>[k,`${v.l} (<= ${v.ms} stops/day)`]),d.pace,v=>{d.pace=v});
 const lnC=cbx(d.laun),loI=ni(M.round(U.tTo(d.lo,u)),null,null,1),hiI=ni(M.round(U.tTo(d.hi,u)),null,null,1),rnI=ni(d.rn,0,100,5),bnS=sel(['cold','cool','mild','warm','hot'].map(b=>[b,cap(b)]),d.bnd,v=>{d.bnd=v});
 const sCh=rw(),sAd=h('select',{'aria-label':'Add destination'},h('option',{value:''},'+ Add destination…')),o1=h('optgroup',{label:'50 US States + DC'}),o2=h('optgroup',{label:'US Territories'}),o3=h('optgroup',{label:'Canada (International)'}),o4=h('optgroup',{label:'Mexico (International)'});
 for(const s of RF.states)(s.country==='CA'?o3:s.country==='MX'?o4:s.territory?o2:o1).appendChild(h('option',{value:s.code},`${s.code} — ${s.name}`));sAd.append(o1,o2,o3,o4);
 const drawS=()=>{clr(sCh);for(const c of d.states)sCh.appendChild(h('button.ch.on',{type:'button',on:{click:()=>{if(d.states.length<=1)return tst('Keep at least one destination.');d.states=d.states.filter(x=>x!==c);drawS()}}},`${c} · ${RF.sm[c]?.name||c} ×`))};
 drawS();on(sAd,'change',()=>{if(sAd.value&&!d.states.includes(sAd.value)&&d.states.length<15){d.states.push(sAd.value);drawS()}sAd.value=''});
 const vW=rw(),drawV=()=>{clr(vW);for(const v of RF.vibes)vW.appendChild(h('button.ch',{type:'button','aria-pressed':String(d.vibe.includes(v)),on:{click:()=>{d.vibe=d.vibe.includes(v)?d.vibe.filter(x=>x!==v):[...d.vibe,v];drawV()}}},cap(v)))};
 drawV();const cancel=()=>{ui.newTrip=false;ui.edId=null;if(onClose)onClose();else render()};
 return frm(onClose?'st':'card.st',()=>{
  const nm=cln(nIn.value,100);if(!nm){tst('Enter a trip name.');return nIn.focus()}
  const sY=sIn.value,eY=eIn.value;if(!isYMD(sY)||!isYMD(eY)||dD(sY,eY)<0)return tst('Return must be on/after depart.');if(dD(sY,eY)>89)return tst('Trips capped at 90 days.');
  const lowC=clamp(U.tFrom(+loI.value,u),-50,55,10),highC=M.max(lowC,clamp(U.tFrom(+hiI.value,u),-45,60,22)),climate={band:bnS.value||SC.band(highC),lowC,highC,rainPct:rC(rnI.value,0,100,20)};
  if(isNew){const nt=mkT({name:nm,states:d.states,cityNotes:cln(cIn.value,200),description:sBody(dIn.value,1000),start:sY,end:eY,transport:d.tr,party:rC(pIn.value,1,20,1),lodging:d.lodg,pace:d.pace,laundry:lnC.checked,vibe:d.vibe});nt.climate=climate;nt.packing=RL.genPack(nt);S.trips.push(nt);S.settings.activeTripId=nt.id;ui.newTrip=false;ui.tab='dashboard';tst('Created: '+nt.name)}
  else{const prevTr=trip.transport,dm=O.create(null);for(const x of trip.days)dm[x.date]=x;O.assign(trip,{name:nm,states:d.states.slice(),cityNotes:cln(cIn.value,200),description:sBody(dIn.value,1000),start:sY,end:eY,transport:d.tr,party:rC(pIn.value,1,20,1),lodging:d.lodg,pace:d.pace,laundry:lnC.checked,vibe:d.vibe.slice(),climate,days:SC.syncDays(sY,eY,dm)});if(prevTr!==d.tr){const cust=trip.packing.filter(p=>!p.generated);trip.packing=[...RL.genPack(trip),...cust]}ui.edId=null;tst('Saved trip setup.')}
  if(onClose)onClose();
  go();
 },
  rb(isNew?h('h3',{id:'trip-dlg-t'},'Create New Trip'):h('h3',{id:'trip-dlg-t',style:{fontWeight:'400'}},'Edit: ',h('strong',{style:{fontWeight:'700'}},trip.name)),rw(sb('Save'),btn('Cancel',cancel,'bsm'))),
  g2(h('div',{style:{alignSelf:'end'}},nIn),fld('Address',cIn),fld('Departure',sIn),fld('Return',eIn),fld('Transport',trS),fld('Party Size',pIn),fld('Lodging',lS),fld('Daily Pace',pcS)),
  fld('Description',dIn),
  dv('st',h('strong.sm.mu','Destinations:'),sCh,h('div',{style:{maxWidth:'300px'}},sAd)),
  dv('st',h('strong.sm.mu','Trip Vibe Tags'),vW),
  rw(h('label.cki',lnC,'Laundry access (caps clothing counts at 5 days)')),
  dv('sub.st',rb(h('strong.sm','Expected Weather / Climate (Editable)'),btn('Use Destination Seasonal Suggestion',()=>{const s=RF.sm[d.states[0]]||RF.states[0],sn=sea(sIn.value||d.start),c=s.climate[sn];loI.value=String(M.round(U.tTo(c.lowC,u)));hiI.value=String(M.round(U.tTo(c.highC,u)));rnI.value=String(c.rainPct);bnS.value=SC.band(c.highC);tst(`Applied ${s.name} ${sn} climate.`)},'bsm')),g4(fld(`Low (${tl})`,loI),fld(`High (${tl})`,hiI),fld('Rain (%)',rnI),fld('Band',bnS)))
 );
}
function openTripFormDlg(trip,isNew=false){
 const d=$('app-dialog');if(!d)return;
 d.className='modal modal-lg';clr(d);d.setAttribute('aria-labelledby','trip-dlg-t');
 const close=()=>{if(d.open)d.close();clr(d)};
 d.appendChild(tripForm(trip,isNew,close));
 if(!d.open)d.showModal();
}
function dupTrip(src,tpl=false){
 const c=SC.sTrip(J.parse(J.stringify(src)));c.id=uid('trp');c.name=`${src.name} (${tpl?'Template':'Copy'})`;c.status=tpl?'template':'active';
 c.checklist.forEach(x=>{x.id=uid('ck');x.done=false});c.packing.forEach(x=>{x.id=uid('pk');x.packed=false});c.needs.forEach(x=>{x.id=uid('nd');x.done=false});
 S.trips.push(c);if(!tpl)S.settings.activeTripId=c.id;tst(`${tpl?'Saved template':'Duplicated'} "${c.name}".`);go();
}
function closeMenus(except=null){document.querySelectorAll('.menu-pop:not([hidden])').forEach(p=>{if(p!==except){p.hidden=true;const tr=p.previousElementSibling;tr?.setAttribute('aria-expanded','false');if(p.classList.contains('tf-pop')){ui.tfOpen=false;if(tr)tr.textContent='Filter >'}}})}
function tripMenu(t){
 const pop=h('div.menu-pop',{role:'menu',hidden:true});
 const trg=btn('⋮',e=>{e.preventDefault();e.stopPropagation();const open=pop.hidden;closeMenus(open?pop:null);pop.hidden=!open;trg.setAttribute('aria-expanded',String(open))},'bgh bsm',{'aria-label':'Trip actions','aria-haspopup':'menu','aria-expanded':'false'});
 const keepScroll=fn=>e=>{e.preventDefault();e.stopPropagation();const sx=window.scrollX,sy=window.scrollY;closeMenus();fn();window.scrollTo({left:sx,top:sy,behavior:'instant'});requestAnimationFrame(()=>window.scrollTo({left:sx,top:sy,behavior:'instant'}))};
 pop.append(
  h('button.menu-item',{type:'button',role:'menuitem',on:{click:keepScroll(()=>{S.settings.activeTripId=t.id;tst(`Selected "${t.name}".`);go()})}},'Select'),
  h('button.menu-item',{type:'button',role:'menuitem',on:{click:keepScroll(()=>openTripFormDlg(t,false))}},'Edit'),
  h('button.menu-item',{type:'button',role:'menuitem',on:{click:keepScroll(()=>dupTrip(t,false))}},'Copy'),
  h('button.menu-item',{type:'button',role:'menuitem',on:{click:keepScroll(()=>dupTrip(t,true))}},'Add as Template'),
  h('button.menu-item',{type:'button',role:'menuitem',on:{click:keepScroll(()=>exportTripPresentation(t))}},'Export Presentation (.pdf)'),
  h('button.menu-item',{type:'button',role:'menuitem',on:{click:keepScroll(()=>{t.status=t.status==='archived'?'active':'archived';go()})}},t.status==='archived'?'Restore':'Archive'),
  h('button.menu-item',{type:'button',role:'menuitem',style:{color:'var(--dg)'},on:{click:keepScroll(()=>delTrip(t))}},'Delete')
 );
 return dv('menu-wrap',trg,pop);
}
function fmtMoCd(startYMD,now=new Date()){
 const p=pYMD(startYMD);if(!p)return'';
 const tgt=new Date(p.y,p.m-1,p.d,0,0,0,0);
 if(now>=tgt)return'';
 const sec=M.max(0,M.floor((tgt-now)/1000)),dd=M.min(999,M.floor(sec/86400)),hh=M.floor((sec%86400)/3600),mm=M.floor((sec%3600)/60),ss=sec%60;
 return `${dd>=100?dd:p2(dd)}d ${p2(hh)}h ${p2(mm)}m ${p2(ss)}s`;
}
function openExportCalDlg(act,u){
 const calObj=RL.buildCalData(act,u);
 const totalStops=calObj.trips.reduce((a,t)=>a+t.totalStops,0),totalMin=calObj.trips.reduce((a,t)=>a+t.totalPlannedMin,0);
 const fmtDur=m=>m>=60?`${M.floor(m/60)}h ${m%60}m`:`${m}m`;
 const list=dv('st',{style:{maxHeight:'380px',overflowY:'auto',gap:'.6rem',paddingRight:'2px'}},...calObj.trips.map(t=>
  crd({style:{marginBottom:0,padding:'.65rem .75rem'}},
   rb(
    rw(modeIcon(t.transport,14),str(t.name),bdg(`${fD(t.start,u)} → ${fD(t.end,u)}`,'accent')),
    rw(bdg(`${t.daysCount}d`,'muted'),bdg(`${t.totalStops} stop${t.totalStops===1?'':'s'} · ${fmtDur(t.totalPlannedMin)}`,'info'))
   ),
   t.address?dv('sm.mu',`Address: ${t.address}`):null,
   dv('st',{style:{gap:'.35rem'}},...t.days.map(d=>
    dv('sub.st',{style:{gap:'.25rem',padding:'.4rem .55rem'}},
     rb(h('strong.sm',`Day ${d.dayNumber} — ${fDN(d.date,u)}`),h('span.sm.mn.mu',`${d.stops.length} stop${d.stops.length===1?'':'s'} · ${fmtDur(d.plannedMin)}`)),
     ...(d.stops.length?d.stops.map(s=>
      rw(
       bdg(`${s.startTime}–${s.endTime}`,'accent'),
       str(s.name),
       bdg(`${s.minutes}m`,'muted'),
       bdg(cap(s.block),'muted'),
       s.open&&s.close?bdg(`Open ${s.open}–${s.close}`,'info'):null,
       s.booking?bdg('Booking','warn'):null,
       s.outdoor?bdg('Outdoor','ok'):null,
       s.dogFriendly?bdg('Dog','accent'):null,
       s.transitMin!=null?h('span.sm.mu',`(+${s.transitMin}m transit)`):null
      )
     ):[h('span.sm.mu','Flexible day — no scheduled stops.')])
    )
   ))
  )
 ));
 dlg('Export Calendar & Itinerary Breakdown',[
  dv('sm.mu',`${calObj.tripCount} trip(s) · ${totalStops} itinerary stop(s) · ${fmtDur(totalMin)} total planned time`),
  list
 ],[
  {l:'Close'},
  {l:'Export .json',fn:()=>{dl(J.stringify(calObj,null,2),SC.fname('rc-travel-calendar-'+tdy(),'json'),'application/json');tst('Exported calendar object (.json).');return false}},
  {l:'Export .ics',c:'bp',fn:()=>{dl(RL.buildMultiICS(act,u),SC.fname('rc-travel-trips-'+tdy(),'ics'),'text/calendar');tst('Exported calendar (.ics).');return false}}
 ],true);
}
function buildTripFilter(){
 const cnt={active:0,template:0,archived:0};
 for(const t of S.trips)if(t.status in cnt)cnt[t.status]++;
 const allOn=!!(ui.tfSet.active&&ui.tfSet.template&&ui.tfSet.archived);
 const pop=h('div.menu-pop.tf-pop',{role:'menu',hidden:!ui.tfOpen,style:{left:'0',right:'auto',minWidth:'175px',padding:'.35rem .45rem',gap:'.25rem'},on:{click:e=>e.stopPropagation()}});
 const trg=btn(ui.tfOpen?'Filter v':'Filter >',e=>{
  e.preventDefault();e.stopPropagation();
  const open=pop.hidden;
  closeMenus(open?pop:null);
  pop.hidden=!open;ui.tfOpen=open;
  trg.textContent=open?'Filter v':'Filter >';
  trg.setAttribute('aria-expanded',String(open));
 },'bsm',{'aria-haspopup':'menu','aria-expanded':String(ui.tfOpen)});
 const apply=()=>{
  const sx=window.scrollX,sy=window.scrollY;
  ui.tfOpen=true;render();
  window.scrollTo({left:sx,top:sy,behavior:'instant'});
  requestAnimationFrame(()=>window.scrollTo({left:sx,top:sy,behavior:'instant'}));
 };
 const row=(lbl,checked,fn)=>{
  const c=chk(checked,lbl,fn);
  c.style.padding='.18rem .2rem';c.style.width='100%';c.style.cursor='pointer';
  return c;
 };
 pop.append(
  row(`Active (${cnt.active})`,ui.tfSet.active,v=>{ui.tfSet.active=v;apply()}),
  row(`Templates (${cnt.template})`,ui.tfSet.template,v=>{ui.tfSet.template=v;apply()}),
  row(`Archived (${cnt.archived})`,ui.tfSet.archived,v=>{ui.tfSet.archived=v;apply()}),
  row(`All (${S.trips.length})`,allOn,v=>{ui.tfSet.active=v;ui.tfSet.template=v;ui.tfSet.archived=v;apply()})
 );
 return dv('menu-wrap',trg,pop);
}
function buildTripOvCal(act,ovs,u,filterMenu=null){
 const td=tdy(),view=['month','week','day'].includes(ui.ovView)?ui.ovView:'month';
 ui.ovView=view;
 let y,m;
 const pm=/^(\d{4})-(\d{2})$/.exec(ui.ovYM||'');
 if(pm){y=+pm[1];m=+pm[2]}
 else{
  const defT=act.find(t=>t.id===S.settings.activeTripId)||act.find(t=>dD(td,t.end)>=0)||act[0];
  const p=pYMD(defT?defT.start:td)||{y:new Date().getFullYear(),m:new Date().getMonth()+1};
  y=p.y;m=p.m;ui.ovYM=`${y}-${p2(m)}`;
 }
 let anchorDate=isYMD(ui.ovDate)?ui.ovDate:'';
 if(!anchorDate){
  const ym=`${y}-${p2(m)}`;
  if(td.startsWith(ym))anchorDate=td;
  else{
   const moT=act.find(t=>t.start<=fYMD(y,m,new Date(y,m,0).getDate())&&t.end>=fYMD(y,m,1));
   anchorDate=moT?(moT.start.startsWith(ym)?moT.start:fYMD(y,m,1)):fYMD(y,m,1);
  }
 }
 if(view!=='month'){const ap=pYMD(anchorDate);if(ap){y=ap.y;m=ap.m;ui.ovYM=`${y}-${p2(m)}`}}
 ui.ovDate=anchorDate;

 const cols=['#38bdf8','#4ade80','#facc15','#a78bfa','#fb923c','#f472b6'];
 const colMap=O.create(null);act.forEach((t,i)=>{colMap[t.id]=cols[i%cols.length]});
 let dragTr=null;
 const calIn=dv('ov-cal-in'+(view==='day'?' is-day':'')),calEl=dv('ov-cal',calIn);
 const clearHi=()=>calIn.querySelectorAll('.ov-cell.drag-over').forEach(el=>el.classList.remove('drag-over'));
 const hiRange=dropYmd=>{
  clearHi();if(!dragTr)return;
  const ns=aD(dropYmd,-dragTr.grabOff),ne=aD(ns,dragTr.span);
  calIn.querySelectorAll('.ov-cell').forEach(el=>{const dt=el.getAttribute('data-date');if(dt&&dt>=ns&&dt<=ne)el.classList.add('drag-over')});
 };
 const navStep=delta=>{
  const sx=window.scrollX,sy=window.scrollY;
  if(view==='month'){
   const tot=y*12+(m-1)+delta,ny=M.floor(tot/12),nm=(tot%12)+1;
   ui.ovYM=`${ny}-${p2(nm)}`;ui.ovDate=fYMD(ny,nm,1);
  }else{
   const nd=aD(anchorDate,view==='week'?delta*7:delta),np=pYMD(nd);
   ui.ovDate=nd;if(np)ui.ovYM=`${np.y}-${p2(np.m)}`;
  }
  ui.ovTodayHi=false;render();
  window.scrollTo({left:sx,top:sy,behavior:'instant'});
 };
 const cycleView=()=>{
  const sx=window.scrollX,sy=window.scrollY;
  const order=['month','week','day'];
  ui.ovView=order[(order.indexOf(view)+1)%order.length];
  if(ui.ovView!=='month'&&(!isYMD(ui.ovDate)||!ui.ovDate.startsWith(`${y}-${p2(m)}`))){
   const ym=`${y}-${p2(m)}`,moT=act.find(t=>t.start<=fYMD(y,m,new Date(y,m,0).getDate())&&t.end>=fYMD(y,m,1));
   ui.ovDate=td.startsWith(ym)?td:(moT?(moT.start.startsWith(ym)?moT.start:fYMD(y,m,1)):fYMD(y,m,1));
  }
  render();
  window.scrollTo({left:sx,top:sy,behavior:'instant'});
 };
 const goToday=()=>{
  const sx=window.scrollX,sy=window.scrollY;
  const p=pYMD(td)||{y:new Date().getFullYear(),m:new Date().getMonth()+1};
  ui.ovYM=`${p.y}-${p2(p.m)}`;ui.ovDate=td;ui.ovTodayHi=true;render();
  window.scrollTo({left:sx,top:sy,behavior:'instant'});
 };
 const moveTrip=(trip,newStart)=>{
  const span=M.max(0,dD(trip.start,trip.end)||0),newEnd=aD(newStart,span);
  if(newStart===trip.start)return;
  const sx=window.scrollX,sy=window.scrollY;
  const shifted=O.create(null);
  trip.days.forEach((d,i)=>{const nd=aD(newStart,i);shifted[nd]={...d,date:nd}});
  trip.start=newStart;trip.end=newEnd;trip.days=SC.syncDays(newStart,newEnd,shifted);
  tst(`Moved "${trip.name}" to ${fD(newStart,u)} → ${fD(newEnd,u)}.`);
  go();
  window.scrollTo({left:sx,top:sy,behavior:'instant'});
  requestAnimationFrame(()=>window.scrollTo({left:sx,top:sy,behavior:'instant'}));
 };
 const makeTripBar=(t,c0,c1,wkStart,span)=>{
  const isA=t.id===S.settings.activeTripId,ov=ovs.some(o=>o.a.id===t.id||o.b.id===t.id),cd=fmtMoCd(t.start)||tbg(t).cd;
  const bar=h('div',{
   role:'button',tabIndex:'0',draggable:'true',
   className:'ov-appt'+(isA?' sel':''),
   title:`${t.name} · ${fD(t.start,u)} → ${fD(t.end,u)}${cd?` · ${cd}`:''} — Drag to reschedule or click to select`,
   style:{gridColumn:`${c0+1} / ${c1+2}`,borderLeftColor:colMap[t.id]||'var(--d-accent)'},
   on:{
    click:e=>{e.stopPropagation();const sx=window.scrollX,sy=window.scrollY;S.settings.activeTripId=t.id;tst(`Selected "${t.name}".`);go();window.scrollTo({left:sx,top:sy,behavior:'instant'});requestAnimationFrame(()=>window.scrollTo({left:sx,top:sy,behavior:'instant'}))},
    keydown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();const sx=window.scrollX,sy=window.scrollY;S.settings.activeTripId=t.id;tst(`Selected "${t.name}".`);go();window.scrollTo({left:sx,top:sy,behavior:'instant'})}},
    dragstart:e=>{
     e.stopPropagation();
     const rect=bar.getBoundingClientRect(),visDays=c1-c0+1;
     const inOff=rect.width>0?M.max(0,M.min(visDays-1,M.floor(((e.clientX-rect.left)/rect.width)*visDays))):0;
     const grabOff=M.max(0,M.min(span,dD(t.start,aD(wkStart,c0))+inOff));
     dragTr={trip:t,span,grabOff};
     bar.classList.add('dragging');
     if(e.dataTransfer){e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',t.id)}catch(_){}}
     requestAnimationFrame(()=>calEl.classList.add('ov-dragging'));
    },
    dragend:()=>{dragTr=null;clearHi();calEl.classList.remove('ov-dragging');calIn.querySelectorAll('.ov-appt.dragging').forEach(x=>x.classList.remove('dragging'))}
   }
  },
   modeIcon(t.transport,12),
   h('span.ov-appt-lbl',t.name),
   ov&&c1-c0>=1?bdg('Overlap','warn',{fontSize:'.56rem',padding:'0 .22rem'}):null,
   h('button',{type:'button',className:'ov-appt-ed','aria-label':`Edit ${t.name}`,title:`Edit ${t.name}`,on:{click:e=>{e.preventDefault();e.stopPropagation();openTripFormDlg(t,false)}}},pencilIcon(12))
  );
  return bar;
 };

 let badgeLbl='';
 if(view==='month'){
  badgeLbl=`${MONS_L[m-1]} ${y}`;
  const firstMo=fYMD(y,m,1),daysInMo=new Date(y,m,0).getDate(),lastMo=fYMD(y,m,daysInMo);
  const gridStart=aD(firstMo,-dow(firstMo)),gridEnd=aD(lastMo,6-dow(lastMo));
  calIn.appendChild(dv('ov-dow-row',...DAYS.map(d=>dv('ov-dow',d))));
  const wkTotal=M.floor(dD(gridStart,gridEnd)/7)+1;
  for(let w=0;w<wkTotal;w++){
   const wkStart=aD(gridStart,w*7),wkEnd=aD(wkStart,6);
   const wkTrips=act.filter(t=>t.start<=wkEnd&&t.end>=wkStart).map(t=>{
    const c0=t.start<=wkStart?0:dD(wkStart,t.start),c1=t.end>=wkEnd?6:dD(wkStart,t.end);
    return{t,c0,c1,span:M.max(0,dD(t.start,t.end)||0)};
   }).sort((a,b)=>a.c0-b.c0||(b.c1-b.c0)-(a.c1-a.c0));
   const lanes=[],laneEnd=[];
   for(const item of wkTrips){
    let li=laneEnd.findIndex(e=>e<item.c0);
    if(li<0){li=lanes.length;lanes.push([]);laneEnd.push(-1)}
    lanes[li].push(item);laneEnd[li]=item.c1;
   }
   const minH=M.max(82,26+lanes.length*25);
   const bgRow=dv('ov-wk-bg');bgRow.style.minHeight=minH+'px';
   for(let d=0;d<7;d++){
    const ymd=aD(wkStart,d),p=pYMD(ymd),inMo=p&&p.y===y&&p.m===m,isTd=ymd===td;
    const lbl=p?(p.d===1?`${MONS[p.m-1]} 1`:String(p.d)):ymd;
    const cell=h('div',{className:'ov-cell'+(inMo?'':' out-mo')+(isTd?' is-today':'')+(isTd&&ui.ovTodayHi?' hi-today':''),'data-date':ymd,style:{minHeight:minH+'px'},on:{
     dragover:e=>{if(!dragTr)return;e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move';hiRange(ymd)},
     drop:e=>{e.preventDefault();clearHi();calEl.classList.remove('ov-dragging');if(dragTr){const ns=aD(ymd,-dragTr.grabOff);moveTrip(dragTr.trip,ns)}dragTr=null}
    }},dv('ov-day-num',lbl));
    bgRow.appendChild(cell);
   }
   const laneWrap=dv('ov-lanes');
   for(const lane of lanes){
    const laneEl=dv('ov-lane');
    for(const item of lane)laneEl.appendChild(makeTripBar(item.t,item.c0,item.c1,wkStart,item.span));
    laneWrap.appendChild(laneEl);
   }
   calIn.appendChild(dv('ov-wk',bgRow,laneWrap));
  }
 }else if(view==='week'){
  const wkStart=aD(anchorDate,-dow(anchorDate)),wkEnd=aD(wkStart,6);
  const ps=pYMD(wkStart),pe=pYMD(wkEnd);
  badgeLbl=ps&&pe?`${MONS[ps.m-1]} ${ps.d} – ${MONS[pe.m-1]} ${pe.d}, ${pe.y}`:`${wkStart} – ${wkEnd}`;
  const calData=RL.buildCalData(act,u).trips;
  calIn.appendChild(dv('ov-dow-row',...DAYS.map((d,i)=>{const dp=pYMD(aD(wkStart,i));return dv('ov-dow',dp?`${d} ${MONS[dp.m-1]} ${dp.d}`:d)})));
  const wkTrips=act.filter(t=>t.start<=wkEnd&&t.end>=wkStart).map(t=>{
   const c0=t.start<=wkStart?0:dD(wkStart,t.start),c1=t.end>=wkEnd?6:dD(wkStart,t.end);
   return{t,c0,c1,span:M.max(0,dD(t.start,t.end)||0)};
  }).sort((a,b)=>a.c0-b.c0||(b.c1-b.c0)-(a.c1-a.c0));
  const lanes=[],laneEnd=[];
  for(const item of wkTrips){
   let li=laneEnd.findIndex(e=>e<item.c0);
   if(li<0){li=lanes.length;lanes.push([]);laneEnd.push(-1)}
   lanes[li].push(item);laneEnd[li]=item.c1;
  }
  const minH=M.max(185,48+lanes.length*26);
  const bgRow=dv('ov-wk-bg');bgRow.style.minHeight=minH+'px';
  const laneOff=lanes.length?lanes.length*25+8:4;
  for(let d=0;d<7;d++){
   const ymd=aD(wkStart,d),p=pYMD(ymd),isTd=ymd===td;
   const lbl=p?`${MONS[p.m-1]} ${p.d}`:ymd;
   const dayStops=[];
   for(const ct of calData){
    const cd=ct.days.find(x=>x.date===ymd);
    if(cd)for(const st of cd.stops)dayStops.push({st,col:colMap[ct.id]||'var(--d-accent2)',tripName:ct.name});
   }
   dayStops.sort((a,b)=>a.st.startMin-b.st.startMin);
   const stopList=dayStops.length?h('div.ov-wk-stops',{style:{marginTop:laneOff+'px'}},...dayStops.slice(0,6).map(x=>h('div.ov-wk-stop',{style:{borderLeftColor:x.col},title:`${x.tripName}: ${x.st.startTime}–${x.st.endTime} ${x.st.name}`},`${x.st.startTime} ${x.st.name}`)),dayStops.length>6?h('div.sm.mu',{style:{fontSize:'.6rem'}},`+${dayStops.length-6} more`):null):null;
   const cell=h('div',{className:'ov-cell'+(isTd?' is-today':'')+(isTd&&ui.ovTodayHi?' hi-today':''),'data-date':ymd,style:{minHeight:minH+'px'},on:{
    dragover:e=>{if(!dragTr)return;e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move';hiRange(ymd)},
    drop:e=>{e.preventDefault();clearHi();calEl.classList.remove('ov-dragging');if(dragTr){const ns=aD(ymd,-dragTr.grabOff);moveTrip(dragTr.trip,ns)}dragTr=null}
   }},dv('ov-day-num',lbl),stopList);
   bgRow.appendChild(cell);
  }
  const laneWrap=dv('ov-lanes');
  for(const lane of lanes){
   const laneEl=dv('ov-lane');
   for(const item of lane)laneEl.appendChild(makeTripBar(item.t,item.c0,item.c1,wkStart,item.span));
   laneWrap.appendChild(laneEl);
  }
  calIn.appendChild(dv('ov-wk',bgRow,laneWrap));
 }else{
  const pa=pYMD(anchorDate),isTd=anchorDate===td;
  badgeLbl=pa?`${DAYS[dow(anchorDate)]}, ${MONS_L[pa.m-1]} ${pa.d}, ${pa.y}`:anchorDate;
  const calData=RL.buildCalData(act,u).trips;
  const dayTrips=act.filter(t=>t.start<=anchorDate&&t.end>=anchorDate);
  const dvWrap=h('div',{className:'ov-day-view'+(isTd?' is-today':'')+(isTd&&ui.ovTodayHi?' hi-today':'')});
  dvWrap.appendChild(rb(h('div.ov-day-num',{style:{fontSize:'.8rem'}},badgeLbl),isTd?bdg('Today','info'):null));
  if(!dayTrips.length){
   dvWrap.appendChild(pmu('No active trips scheduled on this date. Use ← / → or Today to browse other dates.'));
  }else{
   for(const t of dayTrips){
    const isA=t.id===S.settings.activeTripId,ov=ovs.some(o=>o.a.id===t.id||o.b.id===t.id);
    const ct=calData.find(x=>x.id===t.id),cd=ct?.days.find(x=>x.date===anchorDate);
    const hdrRow=rb(
     rw(modeIcon(t.transport,14),str(t.name),cd?bdg(`Day ${cd.dayNumber}/${ct.daysCount}`,'accent'):null,isA?bdg('Selected','ok'):null,ov?bdg('Overlap','warn'):null),
     rw(btn(isA?'Selected':'Select',()=>{const sx=window.scrollX,sy=window.scrollY;S.settings.activeTripId=t.id;tst(`Selected "${t.name}".`);go();window.scrollTo({left:sx,top:sy,behavior:'instant'})},'bsm'+(isA?' bok-btn':'')),btn('Edit',()=>openTripFormDlg(t,false),'bsm'))
    );
    const stops=cd?.stops||[];
    const stopNodes=stops.length?stops.map(s=>{
     const fl=[s.open&&s.close&&`Open ${s.open}–${s.close}`,s.booking&&'Booking',s.outdoor&&'Outdoor',s.dogFriendly&&'Dog Friendly'].filter(Boolean);
     return h('div.ov-day-stop',{style:{borderLeftColor:colMap[t.id]||'var(--d-accent2)'}},
      bdg(`${s.startTime}–${s.endTime}`,'accent'),
      str(s.name),
      bdg(`${s.minutes}m · ${cap(s.block)}`,'muted'),
      fl.length?h('span.sm.mu',fl.join(' · ')):null
     );
    }):[pmu('Flexible day — no timed activities scheduled.')];
    dvWrap.appendChild(dv('sub.st',{style:{borderLeft:`4px solid ${colMap[t.id]||'var(--d-accent)'}`}},hdrRow,...stopNodes));
   }
  }
  calIn.appendChild(dvWrap);
 }

 const viewLbl=view==='month'?'Month':view==='week'?'Week':'Day';
 const stepTitle=view==='month'?'month':view==='week'?'week':'day';
 const hintTxt=view==='day'?'Click Select to activate trip · Edit to open form · Click Day to cycle views':'Grab and drop any trip bar onto a date to adjust dates · Click a trip to select · Click pencil to edit';
 const ovCard=crd(
  dv('trips-sh',
   rw(calIcon(15),h('h3.m0','Trip Overview'),filterMenu),
   bdg(badgeLbl,'accent'),
   rw(btn('←',e=>{e.preventDefault();e.stopPropagation();navStep(-1)},'bsm',{title:`Previous ${stepTitle}`,'aria-label':`Previous ${stepTitle}`}),btn(viewLbl,e=>{e.preventDefault();e.stopPropagation();cycleView()},'bsm',{title:'Switch view (Month / Week / Day)'}),btn('Today',e=>{e.preventDefault();e.stopPropagation();goToday()},'bsm'+(ui.ovTodayHi?' bp':''),{title:'Jump to current date'}),btn('→',e=>{e.preventDefault();e.stopPropagation();navStep(1)},'bsm',{title:`Next ${stepTitle}`,'aria-label':`Next ${stepTitle}`}),btn('Export Calendar',e=>{e.preventDefault();e.stopPropagation();openExportCalDlg(act,u)},'bsm bp',{disabled:!act.length}))
  ),
  calEl,
  dv('sm.mu',{style:{fontSize:'.68rem'}},hintTxt)
 );
 ovCard.classList.add('trips-ov-cal');
 return ovCard;
}
function renderTrips(m){
 const u=un(),ovs=RL.overlaps(S.trips);
 m.appendChild(sh('My Trips','',rw(btn('+ New Trip',()=>openTripFormDlg(null,true),'bp'),btn('Load Trip(s)',pickTripsFile))));
 const act=S.trips.filter(t=>t.status==='active').sort((a,b)=>a.start.localeCompare(b.start));
 m.appendChild(buildTripOvCal(act,ovs,u,buildTripFilter()));
 const vis=S.trips.filter(t=>!!ui.tfSet[t.status]).sort((a,b)=>a.start.localeCompare(b.start));
 if(!vis.length)m.appendChild(sec('No matching trips',h('p.mu','Click "+ New Trip" or "Load Trip(s)" to begin.')));
 else{const listEl=g2(...vis.map(t=>{
  const isA=t.id===S.settings.activeTripId,r=RL.readiness(S,t),isLive=t.status==='active'&&dD(tdy(),t.end)>=0,stIcon=h('span',{title:isLive?'Future / Active trip':'Past or inactive trip','aria-label':isLive?'Future / Active trip':'Past or inactive trip',style:{display:'inline-block',width:'12px',height:'12px',flexShrink:'0',background:isLive?'var(--ok)':'var(--dg)',border:'2px solid var(--d-border)'}});
  const cn=(t.cityNotes||'').trim(),bm=cn.match(/(?:\b(?:Base|Address):\s*)(.+)$/i),addr=(bm?bm[1]:cn).split(/\s*(?:·|\||;|→|\n)\s*/)[0].trim();
  const s0=RF.sm[t.states[0]]||RF.states[0],city=t.name.split(',')[0].trim(),stCode=s0.code.includes('-')?s0.code.split('-')[1]:s0.code,ctyName=s0.country==='CA'?'Canada':s0.country==='MX'?'Mexico':'USA';
  const fullAddr=addr?[addr,city,stCode,ctyName].filter((x,i)=>x&&(i===0||!new RegExp('\\b'+x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','i').test(addr))).join(', '):'';
  return h('article.card.st'+(isA?'.is-active':''),
   rb(h('div',{style:{minWidth:'0',flex:'1'}},h('div',{style:{display:'flex',alignItems:'center',gap:'.25rem .5rem',flexWrap:'wrap',minWidth:'0'}},h('div',{style:{display:'flex',alignItems:'center',gap:'.35rem',minWidth:'0',maxWidth:'100%'}},modeIcon(t.transport,16),h('h3',{style:{margin:0,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},t.name)),h('span.sm.mn.mu',{style:{display:'inline-flex',alignItems:'center',whiteSpace:'nowrap',flexShrink:'0'}},`${fD(t.start,u)} → ${fD(t.end,u)}`)),fullAddr?h('div.sm.mu',{style:{display:'flex',alignItems:'center',gap:'.35rem',flexWrap:'wrap'}},h('span',fullAddr),h('button',{type:'button','aria-label':'Copy address',title:'Copy address',style:{border:'0',background:'transparent',boxShadow:'none',padding:'2px',minHeight:'0',color:'var(--d-text)',display:'inline-flex',alignItems:'center',justifyContent:'center',flexShrink:'0',cursor:'pointer'},on:{click:()=>copyTxt(fullAddr)}},copyIcon())):null),h('div.row',{style:{flexWrap:'nowrap',flexShrink:'0'}},isA?bdg('Selected','accent'):null,tripMenu(t),stIcon)),
   h('textarea',{value:t.description||'',placeholder:'Add a trip description…','aria-label':`Description for ${t.name}`,maxLength:'1000',style:{minHeight:'48px'},on:{change:e=>{t.description=sBody(e.target.value,1000);ST.save()}}}),
   h('div',{style:{display:'flex',alignItems:'flex-end',gap:'.5rem'}},
    h('div.st.f1',{style:{gap:'.18rem'}},dv('rb.sm',h('span.mu','Readiness'),h('strong.mn',r.score+'%')),prog(r.score,r.score>=80?'ok':r.score<45?'warn':'')),
    btn('→',()=>{S.settings.activeTripId=t.id;ST.save();goTab('dashboard')},'bsm'+(isA?' bp':''),{title:'Open trip','aria-label':`Open ${t.name}`})
   ),
   t.status==='template'?rw(btn('Use Template',()=>dupTrip(t,false),'bsm bp')):null
  );
 }));listEl.classList.add('trips-list');m.appendChild(listEl)}
}

// Dashboard
let dashTm=null,dashRaf=null,dashClean=null,EARTH_LAND=null,EARTH_TEX=null,EARTH_TEX_WAIT=[];
const EARTH_TEX_W=720,EARTH_TEX_H=360,EARTH_TEX_URL='data:image/png;base64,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';
const GLOBE_LAYERS=[["./maps/vancouver/van-r2-c0.png","Vancouver, BC — Grid R3C1",-123.275,49.2225,-123.23,49.26,0,6.39,0],["./maps/vancouver/van-r2-c1.png","Vancouver, BC — Grid R3C2",-123.23,49.2225,-123.185,49.26,0,6.39,0],["./maps/vancouver/van-r2-c2.png","Vancouver, BC — Grid R3C3",-123.185,49.2225,-123.14,49.26,0,6.39,0],["./maps/vancouver/van-r2-c3.png","Vancouver, BC — Grid R3C4",-123.14,49.2225,-123.095,49.26,0,6.39,0],["./maps/vancouver/van-r2-c4.png","Vancouver, BC — Grid R3C5",-123.095,49.2225,-123.05,49.26,0,6.39,0],["./maps/vancouver/van-r2-c5.png","Vancouver, BC — Grid R3C6",-123.05,49.2225,-123.005,49.26,0,6.39,0],["./maps/vancouver/van-r3-c0.png","Vancouver, BC — Grid R4C1",-123.275,49.185,-123.23,49.2225,0,6.39,0],["./maps/vancouver/van-r3-c1.png","Vancouver, BC — Grid R4C2",-123.23,49.185,-123.185,49.2225,0,6.39,0],["./maps/vancouver/van-r3-c2.png","Vancouver, BC — Grid R4C3",-123.185,49.185,-123.14,49.2225,0,6.39,0],["./maps/vancouver/van-r3-c3.png","Vancouver, BC — Grid R4C4",-123.14,49.185,-123.095,49.2225,0,6.39,0],["./maps/vancouver/van-r3-c4.png","Vancouver, BC — Grid R4C5",-123.095,49.185,-123.05,49.2225,0,6.39,0],["./maps/vancouver/van-r3-c5.png","Vancouver, BC — Grid R4C6",-123.05,49.185,-123.005,49.2225,0,6.39,0],["./maps/vancouver/van-r0-c0.png","Vancouver, BC — Grid R1C1",-123.275,49.2975,-123.23,49.335,0,6.38,0],["./maps/vancouver/van-r0-c1.png","Vancouver, BC — Grid R1C2",-123.23,49.2975,-123.185,49.335,0,6.38,0],["./maps/vancouver/van-r0-c2.png","Vancouver, BC — Grid R1C3",-123.185,49.2975,-123.14,49.335,0,6.38,0],["./maps/vancouver/van-r0-c3.png","Vancouver, BC — Grid R1C4",-123.14,49.2975,-123.095,49.335,0,6.38,0],["./maps/vancouver/van-r0-c4.png","Vancouver, BC — Grid R1C5",-123.095,49.2975,-123.05,49.335,0,6.38,0],["./maps/vancouver/van-r0-c5.png","Vancouver, BC — Grid R1C6",-123.05,49.2975,-123.005,49.335,0,6.38,0],["./maps/vancouver/van-r1-c0.png","Vancouver, BC — Grid R2C1",-123.275,49.26,-123.23,49.2975,0,6.38,0],["./maps/vancouver/van-r1-c1.png","Vancouver, BC — Grid R2C2",-123.23,49.26,-123.185,49.2975,0,6.38,0],["./maps/vancouver/van-r1-c2.png","Vancouver, BC — Grid R2C3",-123.185,49.26,-123.14,49.2975,0,6.38,0],["./maps/vancouver/van-r1-c3.png","Vancouver, BC — Grid R2C4",-123.14,49.26,-123.095,49.2975,0,6.38,0],["./maps/vancouver/van-r1-c4.png","Vancouver, BC — Grid R2C5",-123.095,49.26,-123.05,49.2975,0,6.38,0],["./maps/vancouver/van-r1-c5.png","Vancouver, BC — Grid R2C6",-123.05,49.26,-123.005,49.2975,0,6.38,0],["./maps/street/mx-oaxaca-centro.png","Oaxaca — Centro Histórico",-96.7676,17.0358,-96.7017,17.0988,1,18.3,1],["./maps/street/mx-cdmx-zocalo.png","Ciudad de México — Zócalo & Alameda",-99.1626,19.3941,-99.0967,19.4562,1,18.0,1],["./maps/street/mx-gdl-centro.png","Guadalajara — Centro Histórico",-103.3813,20.6533,-103.3154,20.715,1,17.9,1],["./maps/street/mx-cancun-hz.png","Cancún — Zona Hotelera",-86.792,21.105,-86.7261,21.1665,1,17.8,1],["./maps/street/mx-merida-centro.png","Mérida — Centro Histórico",-89.6484,20.9409,-89.5825,21.0025,1,17.8,1],["./maps/street/mx-cabo-marina.png","Cabo San Lucas — Marina & El Arco",-109.9292,22.8572,-109.8633,22.9179,1,17.6,1],["./maps/street/mx-mty-macro.png","Monterrey — Macroplaza & Fundidora",-100.3271,25.6415,-100.2612,25.7009,1,17.2,1],["./maps/street/mx-tijuana-centro.png","Tijuana — Zona Río & Border",-117.0483,32.5098,-116.9824,32.5653,1,16.1,1],["./maps/street/ca-toronto-dt.png","Toronto — Downtown & Harbourfront",-79.4092,43.6122,-79.3433,43.6599,1,13.8,1],["./maps/street/ca-halifax-dt.png","Halifax — Harbour & Citadel",-63.6108,44.6218,-63.5449,44.6687,1,13.6,1],["./maps/street/ca-montreal-old.png","Montréal — Old Port & Downtown",-73.6084,45.4755,-73.5425,45.5217,1,13.4,1],["./maps/street/ca-ottawa-hill.png","Ottawa — Parliament Hill & Rideau Canal",-75.7397,45.3984,-75.6738,45.4447,1,13.4,1],["./maps/street/ca-quebec-old.png","Québec City — Old Québec",-71.2354,46.785,-71.1694,46.8301,1,13.1,1],["./maps/street/ca-vancouver-dt.png","Vancouver — Downtown & Stanley Park",-123.1567,49.2678,-123.0908,49.3108,1,12.5,1],["./maps/street/ca-winnipeg-forks.png","Winnipeg — The Forks & Downtown",-97.1631,49.8663,-97.0972,49.9088,1,12.3,1],["./maps/street/ca-calgary-dt.png","Calgary — Downtown & Bow River",-114.104,51.0276,-114.0381,51.069,1,12.0,1],["./maps/street/us-sanjuan-old.png","San Juan — Old San Juan",-66.1157,18.4536,-66.0938,18.4744,1,6.0,1],["./maps/street/us-honolulu-waikiki.png","Honolulu — Waikiki Beach",-157.8406,21.2689,-157.8186,21.2894,1,5.9,1],["./maps/street/us-miami-beach.png","Miami Beach — South Beach",-80.1453,25.7702,-80.1233,25.79,1,5.7,1],["./maps/street/us-austin-dt.png","Austin — Downtown & Congress Ave",-97.7563,30.2591,-97.7344,30.278,1,5.5,1],["./maps/street/us-nola-fq.png","New Orleans — French Quarter",-90.0769,29.9502,-90.0549,29.9692,1,5.5,1],["./maps/street/us-la-downtown.png","Los Angeles — Downtown",-118.2568,34.0436,-118.2349,34.0618,1,5.3,1],["./maps/street/us-vegas-strip.png","Las Vegas — The Strip",-115.1862,36.1068,-115.1642,36.1246,1,5.1,1],["./maps/street/us-sf-downtown.png","San Francisco — Downtown & Embarcadero",-122.4097,37.7837,-122.3877,37.8011,1,5.0,1],["./maps/street/us-dc-mall.png","Washington, D.C. — National Mall & Capitol",-77.0471,38.8825,-77.0251,38.8996,1,5.0,1],["./maps/street/us-denver-dt.png","Denver — Downtown & LoDo",-105.0073,39.741,-104.9854,39.7579,1,4.9,1],["./maps/street/us-nyc-manhattan.png","New York City — Midtown & Central Park South",-73.9874,40.7514,-73.9655,40.7681,1,4.8,1],["./maps/street/us-chicago-loop.png","Chicago — The Loop & Millennium Park",-87.6324,41.8737,-87.6105,41.89,1,4.7,1],["./maps/street/us-boston-common.png","Boston — Common & Back Bay",-71.076,42.3464,-71.0541,42.3626,1,4.7,1],["./maps/street/us-seattle-dt.png","Seattle — Downtown & Waterfront",-122.3438,47.5988,-122.3218,47.6136,1,4.3,1],["./maps/street/us-anchorage-dt.png","Anchorage — Downtown",-149.9139,61.2121,-149.892,61.2227,1,3.1,1],["./maps/pnw/bc-vancouver-yvr.png","Vancouver, BC — YVR Airport & Richmond",-123.19432,49.18482,-123.16408,49.20458,0,2.86,2],["./maps/pnw/bc-vancouver-stanley.png","Vancouver, BC — Stanley Park & Lions Gate",-123.15601,49.29666,-123.13259,49.31194,0,2.21,2],["./maps/pnw/bc-vancouver-ubc.png","Vancouver, BC — UBC & Point Grey",-123.2577,49.25296,-123.2343,49.26824,0,2.21,2],["./maps/pnw/bc-vancouver-falsecreek.png","Vancouver, BC — Kitsilano & Granville Island",-123.14633,49.26456,-123.12567,49.27804,0,1.95,2],["./maps/pnw/bc-vancouver-downtown.png","Vancouver, BC — Downtown & Coal Harbour",-123.12992,49.27953,-123.11008,49.29247,0,1.88,2],["./maps/pnw/bc-burnaby-metrotown.png","Burnaby — Metrotown (2009 20cm Ortho)",-123.00794,49.22176,-122.99006,49.23344,0,1.69,2],["./maps/pnw/wa-vancouver-dt.png","Vancouver, WA — Downtown & Waterfront",-122.67883,45.62172,-122.66235,45.63325,1,1.67,2],["./maps/pnw/wa-tricities-kennewick.png","Tri-Cities — Kennewick & Columbia River",-119.14673,46.20645,-119.13025,46.21785,1,1.65,2],["./maps/pnw/wa-yakima-dt.png","Yakima — Downtown",-120.51453,46.59662,-120.49805,46.60794,1,1.64,2],["./maps/pnw/wa-olympia-capitol.png","Olympia — Downtown & Capitol Campus",-122.90955,47.03269,-122.89307,47.04393,1,1.63,2],["./maps/pnw/wa-tacoma-dt.png","Tacoma — Downtown & Foss Waterway",-122.45361,47.24568,-122.43713,47.25686,1,1.62,2],["./maps/pnw/wa-seattle-downtown.png","Seattle — Downtown & Waterfront",-122.33826,47.60246,-122.32178,47.61357,1,1.61,2],["./maps/pnw/wa-seattle-center.png","Seattle — Space Needle & Seattle Center",-122.36023,47.61357,-122.34375,47.62468,1,1.61,2],["./maps/pnw/wa-seattle-capitolhill.png","Seattle — Capitol Hill & Lake Union",-122.33276,47.62098,-122.31628,47.63208,1,1.61,2],["./maps/pnw/wa-seattle-stadiums.png","Seattle — Stadiums & Pioneer Square",-122.33826,47.59135,-122.32178,47.60246,1,1.61,2],["./maps/pnw/wa-bellevue-dt.png","Bellevue — Downtown",-122.20093,47.60987,-122.18445,47.62098,1,1.61,2],["./maps/pnw/wa-spokane-dt.png","Spokane — Downtown & Riverfront Park",-117.42737,47.65429,-117.41089,47.66539,1,1.61,2],["./maps/pnw/wa-redmond-dt.png","Redmond — Downtown & Sammamish River",-122.12952,47.66909,-122.11304,47.68018,1,1.61,2],["./maps/pnw/wa-everett-marina.png","Everett — Downtown & Marina",-122.21191,47.97521,-122.19543,47.98625,1,1.6,2],["./maps/pnw/wa-bellingham-dt.png","Bellingham — Downtown & Waterfront",-122.48657,48.74532,-122.47009,48.75619,1,1.57,2]];
const ROAD_LAYERS=[["./maps/overview/vancouver-full-roads.png","Vancouver, BC — Vision Roads (Full)",-123.275,49.185,-123.005,49.335,0,26.0,0],["./maps/vancouver-roads/van-road-downtown.png","Downtown & West End (Vision Roads)",-123.14209,49.27237,-123.10491,49.29663,0,5.27,1],["./maps/vancouver-roads/van-road-stanley.png","Stanley Park & Lions Gate (Vision Roads)",-123.16585,49.28858,-123.12315,49.31642,0,6.05,1],["./maps/vancouver-roads/van-road-gastown.png","Gastown, Chinatown & Strathcona (Vision Roads)",-123.11509,49.26937,-123.07791,49.29363,0,5.27,1],["./maps/vancouver-roads/van-road-yaletown.png","Yaletown & False Creek (Vision Roads)",-123.13509,49.26037,-123.09791,49.28463,0,5.27,1],["./maps/vancouver-roads/van-road-kits.png","Kitsilano & Granville Island (Vision Roads)",-123.17434,49.25558,-123.13166,49.28342,0,6.05,1],["./maps/vancouver-roads/van-road-ubc.png","UBC & Point Grey (Vision Roads)",-123.26509,49.24728,-123.21691,49.27872,0,6.84,1],["./maps/vancouver-roads/van-road-mtpleasant.png","Mount Pleasant & Commercial Dr (Vision Roads)",-123.10809,49.24928,-123.05991,49.28072,0,6.84,1],["./maps/vancouver-roads/van-road-qe-oakridge.png","Queen Elizabeth Park & Oakridge (Vision Roads)",-123.14058,49.22078,-123.09242,49.25222,0,6.84,1],["./maps/vancouver-roads/van-road-kerrisdale.png","Kerrisdale & Shaughnessy (Vision Roads)",-123.18258,49.22678,-123.13442,49.25822,0,6.84,1],["./maps/vancouver-roads/van-road-eastvan.png","Hastings-Sunrise & PNE (Vision Roads)",-123.0671,49.26578,-123.0189,49.29722,0,6.84,1],["./maps/vancouver-roads/van-road-marpole.png","South Vancouver & Marpole (Vision Roads)",-123.15894,49.19588,-123.10806,49.22912,0,7.23,1],["./maps/vancouver-roads/van-road-yvr.png","YVR Airport & Richmond (Vision Roads)",-123.20993,49.17429,-123.14807,49.21471,0,8.79,1]];
const _lCache=new Map();
function getGlobeLayer(o,cb){
 const k=o[0];
 if(_lCache.has(k))return _lCache.get(k);
 _lCache.set(k,null);
 const im=new Image();
 im.onload=()=>{_lCache.set(k,im);cb&&cb()};
 im.onerror=()=>_lCache.set(k,false);
 im.src=k;
 return null;
}
const _mercY=lat=>M.log(M.tan(M.PI/4+clamp(lat,-85,85,0)*M.PI/360));
function ensureEarthTex(cb){
 if(EARTH_TEX){cb&&cb();return EARTH_TEX}
 if(cb)EARTH_TEX_WAIT.push(cb);
 if(EARTH_TEX_WAIT.length>1)return null;
 const im=new Image();
 im.onload=()=>{
  const oc=document.createElement('canvas');oc.width=EARTH_TEX_W;oc.height=EARTH_TEX_H;
  const ox=oc.getContext('2d');ox.drawImage(im,0,0,EARTH_TEX_W,EARTH_TEX_H);
  EARTH_TEX=new Uint32Array(ox.getImageData(0,0,EARTH_TEX_W,EARTH_TEX_H).data.buffer);
  const wq=EARTH_TEX_WAIT;EARTH_TEX_WAIT=[];wq.forEach(fn=>fn());
 };
 im.src=EARTH_TEX_URL;
 return null;
}
function getLandMask(){
 if(EARTH_LAND)return EARTH_LAND;
 EARTH_LAND=new Uint8Array(360*180);
 const polys=[
  [[-168,66],[-162,70],[-140,70],[-125,71],[-110,73],[-95,74],[-82,70],[-78,63],[-64,60],[-55,52],[-60,46],[-67,45],[-70,42],[-75,38],[-81,31],[-80,25],[-83,29],[-89,30],[-97,26],[-96,19],[-90,21],[-87,21],[-88,16],[-83,15],[-83,10],[-78,8],[-80,9],[-85,11],[-92,14],[-105,20],[-110,24],[-114,31],[-117,32],[-122,38],[-124,48],[-132,54],[-140,59],[-152,60],[-162,55],[-166,60]],
  [[-52,60],[-42,60],[-32,68],[-20,74],[-20,81],[-40,83],[-65,78],[-56,70]],
  [[-78,9],[-72,12],[-62,10],[-50,1],[-35,-6],[-38,-13],[-41,-22],[-48,-26],[-54,-34],[-62,-40],[-67,-50],[-68,-55],[-74,-52],[-73,-42],[-71,-30],[-70,-18],[-77,-12],[-81,-5],[-79,2]],
  [[-6,50],[1,51],[1,53],[-2,58],[-6,57],[-5,53]],[[-10,51],[-6,52],[-6,55],[-10,54]],
  [[-9,37],[-9,43],[-2,43],[-4,48],[2,51],[8,54],[8,58],[5,61],[15,69],[28,71],[42,68],[60,68],[60,52],[46,45],[38,45],[29,41],[26,40],[23,37],[19,40],[16,38],[12,42],[9,44],[4,43],[0,39],[-5,36]],
  [[-17,15],[-13,28],[-6,36],[10,37],[12,33],[25,32],[32,31],[43,12],[51,12],[49,5],[41,-2],[40,-11],[35,-24],[28,-33],[18,-35],[14,-22],[12,-12],[9,4],[2,6],[-8,5],[-15,11]],
  [[44,-25],[47,-25],[50,-15],[49,-12],[44,-18]],
  [[27,41],[40,42],[52,41],[60,52],[60,68],[75,73],[105,77],[135,71],[170,66],[162,56],[142,54],[135,44],[129,35],[126,38],[122,37],[121,31],[114,22],[108,16],[104,2],[100,8],[96,16],[90,22],[80,10],[77,8],[72,20],[66,25],[56,26],[50,29],[45,13],[35,30],[36,36]],
  [[130,31],[136,34],[141,38],[145,44],[141,45],[139,39],[132,34]],
  [[95,5],[105,-6],[115,-8],[118,0],[115,6],[106,0],[98,4]],
  [[114,-22],[122,-17],[131,-12],[136,-12],[136,-15],[142,-11],[146,-18],[153,-28],[150,-37],[140,-38],[135,-34],[129,-32],[122,-34],[115,-34],[113,-26]],
  [[167,-46],[172,-43],[178,-37],[174,-35],[172,-41],[166,-45]]
 ];
 const pip=(x,y,p)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const xi=p[i][0],yi=p[i][1],xj=p[j][0],yj=p[j][1];if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi+1e-9)+xi))c=!c}return c};
 for(let y=0;y<180;y++){const lat=89.5-y;for(let x=0;x<360;x++){const lng=x-179.5;for(const p of polys)if(pip(lng,lat,p)){EARTH_LAND[y*360+x]=1;break}}}
 return EARTH_LAND;
}
function pixelEarthCard(t,tz,u,sideEl,hudEl,leftEl,onOpenCal,onOpenKb){
 const pins=[],seen=new Set();
 const addP=(name,lat,lng,kind,col,addr='',loc=null)=>{const k=`${lat.toFixed(3)},${lng.toFixed(3)}`;if(!FIN(lat)||!FIN(lng)||seen.has(k))return;seen.add(k);pins.push({name,lat,lng,kind,col,addr,loc})};
 const locAddr=loc=>{
  if(!loc)return'';
  const m=String(loc.notes||'').match(/\b(?:Address|Addr)\s*:\s*([^\n]+)/i);
  if(m)return m[1].trim();
  const c=String(loc.city||'').trim();
  if(c)return loc.stateCode&&!c.toLowerCase().includes(loc.stateCode.toLowerCase())?`${c}, ${loc.stateCode}`:c;
  return loc.stateCode&&RF.sm[loc.stateCode]?RF.sm[loc.stateCode].name:'';
 };
 for(const d of t.days)for(const s of d.stops){const loc=s.locationId?LDB.get(s.locationId):LOCS.find(l=>l.name.toLowerCase()===s.name.toLowerCase()),la=FIN(s.lat)?s.lat:loc?.lat,ln=FIN(s.lng)?s.lng:loc?.lng;if(FIN(la)&&FIN(ln))addP(s.name,la,ln,'Stop','#ef4444',locAddr(loc),loc||null)}
 for(const l of LOCS)if(FIN(l.lat)&&FIN(l.lng))addP(l.name,l.lat,l.lng,'Saved','#a855f7',locAddr(l),l);
 if(!pins.length)for(const c of t.states){const s=RF.sm[c];if(s)addP(s.name,s.lat,s.lng,'Region','#facc15',`${s.name}, ${s.country||'US'}`)}
 const defLat=pins.length?pins.reduce((a,p)=>a+p.lat,0)/pins.length:39,defLng=pins.length?pins.reduce((a,p)=>a+p.lng,0)/pins.length:-98;
 const MIN_ZOOM=0.7,MAX_ZOOM=30000,WALK_ZOOM=6000,R_BASE=88,R_EARTH_KM=6371;
 let camLat=clamp(defLat,-75,75,39),camLng=defLng,zoom=1,spin=false,roadMode=false,selIdx=pins.length?0:-1,hovIdx=-1,drag=null,lastSpinTs=0,customPin=null,customSel=false;
 const W=360,H=224,LAND=getLandMask();
 const cv=h('canvas',{width:String(W),height:String(H),title:'Double-click map to zoom to walking distance',style:{width:'100%',height:'100%',objectFit:'contain',imageRendering:'pixelated',background:'#0c0c0c',cursor:'grab',touchAction:'none',display:'block'}});
 const ov=dv('map-ov'),tip=dv('map-tip'),pinLbl=dv('map-pins',`(${pins.length} pin${pins.length===1?'':'s'})`),lyrLbl=dv('map-layer',''),scBar=dv('map-scale-bar'),scLbl=h('span','—'),scBox=dv('map-scale',scLbl,scBar),galEl=h('div.map-gal',{hidden:true,role:'region','aria-label':'Location pictures'}),leftStack=dv('map-left',leftEl||null,dv('map-tl',pinLbl,lyrLbl),galEl,tip),wrap=dv('map-wrap',cv,ov,leftStack,scBox);
 on(galEl,'pointerdown',e=>e.stopPropagation());
 on(galEl,'dblclick',e=>e.stopPropagation());
 on(galEl,'wheel',e=>e.stopPropagation());
 const closeGal=()=>{galEl.hidden=true};
 const openPinGallery=p=>{
  const loc=p.loc||LOCS.find(l=>l.name.toLowerCase()===p.name.toLowerCase());
  const imgs=(loc?.assets||[]).filter(a=>a.type==='image');
  clr(galEl);
  galEl.append(
   dv('map-gal-hdr',h('span.map-gal-title',{title:p.name},`${p.name} (${imgs.length})`),btn('×',closeGal,'bsm',{'aria-label':'Close pictures',title:'Close',style:{padding:'.1rem .35rem',minHeight:'20px',flexShrink:'0'}})),
   dv('map-gal-body',...(imgs.length?imgs.map(a=>h('button.map-gal-item',{type:'button',title:a.caption||a.name,on:{click:()=>openImgLightbox(loc,a.id)}},h('img',{src:a.dataUrl,alt:a.name,loading:'lazy'}),h('span.map-gal-cap',a.caption||a.name))):[h('p.sm.mu.m0',{style:{padding:'.4rem .2rem'}},'No pictures saved for this location.')]))
  );
  galEl.hidden=false;
 };
 lyrLbl.hidden=true;
 const cLbl=h('span.mpin-lbl','');cLbl.hidden=true;
 const cEl=h('button.mpin',{type:'button','aria-label':'Searched location',style:{background:'#38bdf8'},on:{
  pointerdown:e=>e.stopPropagation(),
  click:e=>{e.stopPropagation();if(customPin){customSel=true;selIdx=-1;zoomToWalk(customPin.lat,customPin.lng)}},
  dblclick:e=>e.stopPropagation()
 }},cLbl);
 cEl.hidden=true;ov.appendChild(cEl);
 const zLbl=h('span.sm.mn.mu',{style:{minWidth:'36px',textAlign:'center',fontSize:'.68rem',padding:'0 2px'}},'1.0×');
 const fmtZ=z=>z>=1000?(z/1000).toFixed(1)+'k×':z>=10?M.round(z)+'×':z.toFixed(1)+'×';
 const ctx=cv.getContext('2d'),img=ctx.createImageData(W,H),d32=new Uint32Array(img.data.buffer);
 const p3=(r,g,b)=>(255<<24)|(b<<16)|(g<<8)|r;
 const C_BG=p3(12,12,12),C_ST=p3(90,90,105),C_OC0=p3(22,78,138),C_OC1=p3(44,122,196),C_GR=p3(62,142,212),C_LN0=p3(46,125,68),C_LN1=p3(76,168,94),C_RIM=p3(125,185,235);
 const niceSteps=[0.05,0.1,0.2,0.5,1,2,5,10,20,50,100,200,500,1000,2000,5000];
 const updateScale=()=>{
  const cw=wrap.clientWidth||W,ch=wrap.clientHeight||H,sc=M.min(cw/W,ch/H),Rscr=M.max(12,R_BASE*zoom*sc);
  const kmPerPx=R_EARTH_KM/Rscr,targetKm=kmPerPx*84;
  const isImp=im(un());
  const rawU=isImp?targetKm/KM_MI:targetKm;
  let best=niceSteps[0];for(const v of niceSteps)if(v<=rawU)best=v;
  const barKm=isImp?best*KM_MI:best,pxW=M.max(24,M.min(110,M.round(barKm/kmPerPx)));
  scBar.style.width=pxW+'px';
  scLbl.textContent=isImp?(best<0.2?`${M.round(best*5280)} ft`:`${best} mi`):(best<1?`${M.round(best*1000)} m`:`${best} km`);
 };
 const zoomToWalk=(lat,lng)=>{
  setSpin(false);
  camLat=clamp(lat,-82,82,39);camLng=((lng+180)%360+360)%360-180;
  zoom=zoom>=WALK_ZOOM*0.9?M.min(MAX_ZOOM,zoom*2):WALK_ZOOM;
  draw();
 };
 const pinEls=pins.map((p,i)=>{
  const lbl=h('span.mpin-lbl',p.name);lbl.hidden=true;
  const el=h('button.mpin',{type:'button',title:`${p.name} — click to zoom in`,'aria-label':`${p.name} (${p.kind})`,style:{background:p.col},on:{
   pointerdown:e=>e.stopPropagation(),
   mouseenter:()=>{hovIdx=i;updatePins()},
   mouseleave:()=>{if(hovIdx===i){hovIdx=-1;updatePins()}},
   focus:()=>{hovIdx=i;updatePins()},
   blur:()=>{if(hovIdx===i){hovIdx=-1;updatePins()}},
   click:e=>{e.stopPropagation();customSel=false;setInfo(i);zoomToWalk(p.lat,p.lng);openPinGallery(p)},
   dblclick:e=>{e.stopPropagation()}
  }},lbl);
  el.hidden=true;
  ov.appendChild(el);
  return{el,lbl,x:0,y:0,vis:false};
 });
 const updateTip=()=>{
  const p=(customSel&&customPin&&hovIdx<0)?customPin:pins[hovIdx>=0?hovIdx:selIdx];
  if(!p){tip.hidden=true;return}
  const coords=p.kind==='Custom'?`${p.lat.toFixed(3)}, ${p.lng.toFixed(3)}`:`${p.lat.toFixed(2)}, ${p.lng.toFixed(2)}`;
  const copyVal=p.addr?((/^\d/.test(p.addr)||p.addr.toLowerCase().includes(p.name.toLowerCase()))?p.addr:`${p.name}, ${p.addr}`):(p.kind==='Custom'?`${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`:`${p.name} (${p.lat.toFixed(4)}, ${p.lng.toFixed(4)})`);
  const copyB=h('button',{type:'button',className:'btn bsm','aria-label':'Copy address',title:`Copy ${copyVal}`,style:{padding:'.1rem .22rem',minHeight:'18px',marginLeft:'.15rem',display:'inline-flex',alignItems:'center',justifyContent:'center',flexShrink:'0'},on:{pointerdown:e=>e.stopPropagation(),dblclick:e=>e.stopPropagation(),click:e=>{e.stopPropagation();copyTxt(copyVal)}}},copyIcon());
  clr(tip);
  tip.append(str(p.name),h('span.mu',p.kind),h('span',{style:{display:'inline-flex',alignItems:'center',gap:'.28rem',flexWrap:'wrap'}},h('span.mn',coords),p.addr?h('span.mu',`· ${p.addr}`):null,copyB));
  tip.hidden=false;
 };
 const setInfo=i=>{selIdx=i;if(i>=0)customSel=false;updateTip()};
 const updatePins=()=>{
  const cw=wrap.clientWidth,ch=wrap.clientHeight;
  const actIdx=hovIdx>=0?hovIdx:selIdx;
  const placed=[];
  const showAll=zoom>=2.5;
  const order=pinEls.map((_,i)=>i).sort((a,b)=>(a===actIdx?-1:b===actIdx?1:0));
  for(const i of order){
   const pe=pinEls[i];
   if(!pe.vis){pe.el.hidden=true;continue}
   pe.el.hidden=false;
   pe.el.style.left=pe.x.toFixed(1)+'px';
   pe.el.style.top=pe.y.toFixed(1)+'px';
   pe.el.classList.toggle('sel',i===selIdx||i===hovIdx);
   let showL=i===actIdx;
   if(!showL&&showAll){
    const lw=M.min(150,M.max(46,pins[i].name.length*6.2+10)),lh=18;
    const bx=pe.x-lw/2,by=pe.y-lh-10;
    if(bx>2&&bx+lw<cw-2&&by>2&&!placed.some(r=>bx<r.x+r.w+4&&bx+lw+4>r.x&&by<r.y+r.h+3&&by+lh+3>r.y)){
     showL=true;placed.push({x:bx,y:by,w:lw,h:lh});
    }
   }else if(showL){
    const lw=M.min(150,M.max(46,pins[i].name.length*6.2+10)),lh=18;
    placed.push({x:pe.x-lw/2,y:pe.y-lh-10,w:lw,h:lh});
   }
   pe.lbl.hidden=!showL;
  }
  updateTip();
 };
 const draw=()=>{
  zLbl.textContent=fmtZ(zoom);
  const cx=W/2,cy=H/2,R=R_BASE*zoom,cl=camLat*M.PI/180,sCl=M.sin(cl),cCl=M.cos(cl);
  const showGrid=zoom<80,gStep=zoom>=25?2:zoom>=10?5:zoom>=4?10:zoom>=2?15:30;
  let topLayer=null;
  const gW=M.max(0.08,1.1/zoom);
  for(let py=0;py<H;py++){
   const ny=-(py-cy)/R;
   for(let px=0;px<W;px++){
    const nx=(px-cx)/R,r2=nx*nx+ny*ny,idx=py*W+px;
    if(r2>1){d32[idx]=(((px*73856093^py*19349663)&255)===0)?C_ST:C_BG;continue}
    const nz=M.sqrt(1-r2),y1=ny*cCl+nz*sCl,z1=-ny*sCl+nz*cCl;
    const lat=M.asin(M.max(-1,M.min(1,y1)))*180/M.PI;
    let lng=camLng+M.atan2(nx,z1)*180/M.PI;
    lng=((lng+180)%360+360)%360-180;
    const lit=nx*-0.35+ny*0.45+nz*0.82;
    if(r2>0.96&&zoom<3.5){d32[idx]=C_RIM;continue}
    const grid=showGrid&&(((lat+90)%gStep)<gW||gStep-((lat+90)%gStep)<gW||((lng+180)%gStep)<gW||gStep-((lng+180)%gStep)<gW);
    if(EARTH_TEX){
     const ty=M.max(0,M.min(EARTH_TEX_H-1,((90-lat)/180*EARTH_TEX_H)|0));
     const tx=M.max(0,M.min(EARTH_TEX_W-1,((lng+180)/360*EARTH_TEX_W)|0));
     let c=EARTH_TEX[ty*EARTH_TEX_W+tx];
     const sh=lit>0.18?1.08:0.86;
     let r=M.min(255,((c&255)*sh)|0),g=M.min(255,(((c>>8)&255)*sh)|0),b=M.min(255,(((c>>16)&255)*sh)|0);
     if(grid){r=M.min(255,r+24);g=M.min(255,g+38);b=M.min(255,b+52)}
     d32[idx]=(255<<24)|(b<<16)|(g<<8)|r;
    }else{
     const ly=M.max(0,M.min(179,(90-lat)|0)),lx=M.max(0,M.min(359,(lng+180)|0));
     d32[idx]=LAND[ly*360+lx]?(lit>0.18?C_LN1:C_LN0):(grid?C_GR:(lit>0.18?C_OC1:C_OC0));
    }
   }
  }
  ctx.putImageData(img,0,0);
  if(zoom>=25){
   ctx.save();
   ctx.beginPath();ctx.arc(cx,cy,R,0,M.PI*2);ctx.clip();
   ctx.imageSmoothingEnabled=false;
   const proj=(la,ln)=>{
    const lr=la*M.PI/180,dl=(ln-camLng)*M.PI/180,cLa=M.cos(lr);
    const x1=cLa*M.sin(dl),y1=M.sin(lr),z1=cLa*M.cos(dl);
    const y2=y1*cCl-z1*sCl,z2=y1*sCl+z1*cCl;
    return z2>0?[cx+x1*R,cy-y2*R]:null;
   };
   const LSET=roadMode?ROAD_LAYERS:GLOBE_LAYERS;
   for(let i=0;i<LSET.length;i++){
    const o=LSET[i];
    const p0=proj(o[5],o[2]),p1=proj(o[3],o[4]);
    if(!p0||!p1)continue;
    const dx=p0[0],dy=p0[1],dw=p1[0]-p0[0],dh=p1[1]-p0[1];
    if(dw<3||dh<3||dx+dw<0||dx>W||dy+dh<0||dy>H)continue;
    const im=getGlobeLayer(o,draw);
    if(!im)continue;
    ctx.drawImage(im,dx,dy,dw,dh);
    const mx=cx,my=cy;
    if(mx>=dx&&mx<=dx+dw&&my>=dy&&my<=dy+dh){if(!topLayer||o[8]>=topLayer[8])topLayer=o}
    else if(!topLayer)topLayer=o;
   }
   ctx.restore();
  }
  lyrLbl.hidden=!topLayer;
  if(topLayer)lyrLbl.textContent=`${topLayer[1]} (~${topLayer[7]} m/px)`;
  const cw=wrap.clientWidth,ch=wrap.clientHeight;
  const sc=cw&&ch?M.min(cw/W,ch/H):1,ox=cw&&ch?(cw-W*sc)/2:0,oy=cw&&ch?(ch-H*sc)/2:0;
  pins.forEach((p,i)=>{
   const la=p.lat*M.PI/180,dl=(p.lng-camLng)*M.PI/180,cLa=M.cos(la);
   const x1=cLa*M.sin(dl),y1=M.sin(la),z1=cLa*M.cos(dl);
   const y2=y1*cCl-z1*sCl,z2=y1*sCl+z1*cCl;
   const pe=pinEls[i];
   if(z2<=0.05){pe.vis=false;return}
   const px=ox+(cx+x1*R)*sc,py=oy+(cy-y2*R)*sc;
   if(cw&&ch&&(px<-12||px>cw+12||py<-12||py>ch+12)){pe.vis=false;return}
   pe.vis=true;pe.x=px;pe.y=py;
  });
  if(customPin){
   const la=customPin.lat*M.PI/180,dl=(customPin.lng-camLng)*M.PI/180,cLa=M.cos(la);
   const x1=cLa*M.sin(dl),y1=M.sin(la),z1=cLa*M.cos(dl);
   const y2=y1*cCl-z1*sCl,z2=y1*sCl+z1*cCl;
   const px=ox+(cx+x1*R)*sc,py=oy+(cy-y2*R)*sc;
   if(z2>0.05&&(!cw||!ch||(px>=-12&&px<=cw+12&&py>=-12&&py<=ch+12))){
    cEl.hidden=false;cEl.style.left=px.toFixed(1)+'px';cEl.style.top=py.toFixed(1)+'px';
    cEl.style.background=customPin.col;cEl.classList.toggle('sel',customSel);
    cLbl.textContent=customPin.name;cLbl.hidden=!customSel;
   }else cEl.hidden=true;
  }else cEl.hidden=true;
  updatePins();
  updateScale();
 };
 const stopSpinRaf=()=>{if(dashRaf){cancelAnimationFrame(dashRaf);dashRaf=null}};
 const startSpinRaf=()=>{if(spin&&!document.hidden&&!dashRaf){lastSpinTs=0;dashRaf=requestAnimationFrame(tick)}};
 const setSpin=v=>{spin=!!v;spinB.className='btn bsm'+(spin?' bp':'');if(spin)startSpinRaf();else stopSpinRaf()};
 const tick=now=>{
  dashRaf=null;
  if(!spin||document.hidden)return;
  if(!drag&&(lastSpinTs===0||now-lastSpinTs>=33)){
   lastSpinTs=now;
   camLng=((camLng+0.45+180)%360)-180;
   draw();
  }
  dashRaf=requestAnimationFrame(tick);
 };
 const ptrs=new Map();
 let pinch=null;
 const startPinch=()=>{
  const a=Array.from(ptrs.values());
  if(a.length>=2){
   drag=null;
   const dist=M.hypot(a[1].x-a[0].x,a[1].y-a[0].y);
   pinch={dist:M.max(10,dist),zoom};
  }
 };
 on(cv,'pointerdown',e=>{
  cv.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(ptrs.size>=2){startPinch();return}
  drag={x:e.clientX,y:e.clientY,la:camLat,ln:camLng};
  cv.style.cursor='grabbing';
 });
 on(cv,'pointermove',e=>{
  if(ptrs.has(e.pointerId))ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&ptrs.size>=2){
   const a=Array.from(ptrs.values());
   const dist=M.hypot(a[1].x-a[0].x,a[1].y-a[0].y);
   if(dist>10){zoom=clamp(pinch.zoom*(dist/pinch.dist),MIN_ZOOM,MAX_ZOOM,1);draw()}
   return;
  }
  if(!drag)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  const cw=wrap.clientWidth||W,ch=wrap.clientHeight||H,sc=M.min(cw/W,ch/H);
  const Rscr=M.max(12,R_BASE*zoom*sc),cosL=M.max(0.2,M.cos(drag.la*M.PI/180));
  const dlng=(-(dx/Rscr)/cosL)*180/M.PI,dlat=(dy/Rscr)*180/M.PI;
  camLng=((drag.ln+dlng+180)%360+360)%360-180;
  camLat=clamp(drag.la+dlat,-82,82,39);
  draw();
 });
 const endPtr=e=>{
  ptrs.delete(e.pointerId);
  if(ptrs.size<2)pinch=null;
  if(ptrs.size===1){
   const rem=ptrs.values().next().value;
   drag={x:rem.x,y:rem.y,la:camLat,ln:camLng};
  }else if(ptrs.size===0){
   drag=null;
   cv.style.cursor='grab';
  }
 };
 on(cv,'pointerup',endPtr);
 on(cv,'pointercancel',endPtr);
 on(cv,'wheel',e=>{e.preventDefault();zoom=clamp(zoom*(e.deltaY<0?1.3:0.77),MIN_ZOOM,MAX_ZOOM,1);draw()},{passive:false});
 on(cv,'dblclick',e=>{
  const rect=wrap.getBoundingClientRect(),cw=wrap.clientWidth||W,ch=wrap.clientHeight||H;
  const sc=M.min(cw/W,ch/H),ox=(cw-W*sc)/2,oy=(ch-H*sc)/2;
  const px=(e.clientX-rect.left-ox)/sc,py=(e.clientY-rect.top-oy)/sc;
  const R=R_BASE*zoom,nx=(px-W/2)/R,ny=-(py-H/2)/R,r2=nx*nx+ny*ny;
  if(r2>1)return;
  const cl=camLat*M.PI/180,sCl=M.sin(cl),cCl=M.cos(cl),nz=M.sqrt(1-r2);
  const y1=ny*cCl+nz*sCl,z1=-ny*sCl+nz*cCl;
  const lat=M.asin(M.max(-1,M.min(1,y1)))*180/M.PI;
  const lng=(((camLng+M.atan2(nx,z1)*180/M.PI)+180)%360+360)%360-180;
  zoomToWalk(lat,lng);
 });
 const searchB=h('button',{type:'button',className:'btn bsm','aria-label':'Search location','aria-haspopup':'dialog','aria-expanded':'false',title:'Search location',style:{display:'inline-flex',alignItems:'center',justifyContent:'center',padding:'.1rem .28rem'}},searchIcon());
 const spinB=h('button',{type:'button',className:'btn bsm','aria-label':'Toggle globe spin',title:'Toggle globe spin',style:{display:'inline-flex',alignItems:'center',justifyContent:'center',padding:'.1rem .28rem'},on:{click:()=>{setSpin(!spin);draw()}}},spinIcon());
 const roadB=h('button',{type:'button',className:'btn bsm','aria-label':'Toggle road maps',title:'Toggle 5-color Vision Road pixel maps (low data)',style:{display:'inline-flex',alignItems:'center',justifyContent:'center',padding:'.1rem .28rem'},on:{click:()=>{roadMode=!roadMode;roadB.className='btn bsm'+(roadMode?' bp':'');draw()}}},roadIcon());
 const zCtrls=dv('map-ctrls',searchB,roadB,spinB,zLbl,btn('+',()=>{zoom=M.min(MAX_ZOOM,zoom*1.4);draw()},'bsm',{title:'Zoom in','aria-label':'Zoom in'}),btn('−',()=>{zoom=M.max(MIN_ZOOM,zoom/1.4);draw()},'bsm',{title:'Zoom out','aria-label':'Zoom out'}),btn('Reset',()=>{camLat=clamp(defLat,-75,75,39);camLng=defLng;zoom=1;setSpin(false);customPin=null;customSel=false;setInfo(pins.length?0:-1);draw()},'bsm',{title:'Reset view'}));
 wrap.appendChild(zCtrls);
 if(hudEl)wrap.appendChild(hudEl);
 const ddItems=[],ddSeen=new Set();
 pins.forEach((p,idx)=>{ddSeen.add(p.name.toLowerCase());ddItems.push({idx,name:p.name,kind:p.kind,addr:p.addr||''})});
 for(const c of t.states){const s=RF.sm[c];if(s&&!ddSeen.has(s.name.toLowerCase())){ddSeen.add(s.name.toLowerCase());ddItems.push({idx:-1,st:s,name:s.name,kind:'Region',addr:s.country||'US'})}}
 const jIn=h('input',{type:'text',autocomplete:'off',role:'combobox','aria-autocomplete':'list','aria-expanded':'false',placeholder:'Search location...','aria-label':'Jump to location on map',maxLength:'120',style:{minWidth:'0'}});
 const dd=h('div.map-dd',{role:'listbox',hidden:true});
 const closeSearchDlg=()=>{const sDlg=$('map-search-dialog');if(sDlg&&sDlg.open)sDlg.close()};
 let ddMatches=[],ddAct=-1,ddPicked=false;
 const closeDD=()=>{dd.hidden=true;ddAct=-1;jIn.setAttribute('aria-expanded','false')};
 const syncDDAct=()=>{
  const btns=dd.querySelectorAll('.map-dd-item');
  btns.forEach((b,i)=>b.classList.toggle('act',i===ddAct));
  if(ddAct>=0&&btns[ddAct])btns[ddAct].scrollIntoView({block:'nearest'});
 };
 const pickDD=it=>{
  jIn.value=it.name;ddPicked=true;closeDD();
  if(it.idx>=0){customSel=false;setInfo(it.idx);zoomToWalk(pins[it.idx].lat,pins[it.idx].lng);closeSearchDlg();return}
  if(it.st){
   customPin={name:it.st.name,lat:it.st.lat,lng:it.st.lng,kind:'Region',col:'#facc15',addr:`${it.st.name}, ${it.st.country||'US'}`};
   customSel=true;selIdx=-1;setSpin(false);
   camLat=clamp(it.st.lat,-82,82,39);camLng=it.st.lng;zoom=M.max(zoom,5);draw();
   closeSearchDlg();
   tst(`Centered on ${it.st.name}`);
  }
 };
 const renderDD=(open=true)=>{
  const q=jIn.value.trim().toLowerCase();
  if(/^-?\d+(?:\.\d+)?(?:\s*[,;\s/]\s*-?\d*(?:\.\d*)?)?$/.test(q)){closeDD();return}
  ddMatches=q?ddItems.filter(it=>it.name.toLowerCase().includes(q)||it.kind.toLowerCase().includes(q)||it.addr.toLowerCase().includes(q)):ddItems;
  clr(dd);ddAct=-1;
  if(!open){closeDD();return}
  if(!ddMatches.length){
   dd.appendChild(dv('map-dd-empty','No matching locations.'));
  }else{
   ddMatches.forEach(it=>{
    const opt=h('button.map-dd-item',{type:'button',role:'option',on:{mousedown:e=>{e.preventDefault();pickDD(it)}}},
     h('span',{style:{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},it.name),
     h('span.map-dd-sub',it.kind)
    );
    dd.appendChild(opt);
   });
  }
  dd.hidden=false;jIn.setAttribute('aria-expanded','true');
 };
 const openDD=()=>{if(ddPicked){jIn.value='';ddPicked=false}renderDD(true)};
 on(jIn,'focus',openDD);
 on(jIn,'click',openDD);
 on(jIn,'input',()=>{ddPicked=false;renderDD(true)});
 on(jIn,'blur',()=>closeDD());
 on(jIn,'keydown',e=>{
  if(dd.hidden&&(e.key==='ArrowDown'||e.key==='ArrowUp')){openDD();e.preventDefault();return}
  if(dd.hidden)return;
  if(e.key==='ArrowDown'){e.preventDefault();if(ddMatches.length){ddAct=(ddAct+1)%ddMatches.length;syncDDAct()}}
  else if(e.key==='ArrowUp'){e.preventDefault();if(ddMatches.length){ddAct=(ddAct<=0?ddMatches.length:ddAct)-1;syncDDAct()}}
  else if(e.key==='Enter'&&ddAct>=0&&ddMatches[ddAct]){e.preventDefault();pickDD(ddMatches[ddAct])}
  else if(e.key==='Escape'){e.preventDefault();closeDD()}
 });
 const jumpLoc=()=>{
  const q=jIn.value.trim();if(!q)return;
  const cm=q.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s/]\s*(-?\d+(?:\.\d+)?)$/);
  if(cm){
   const la=+cm[1],ln=+cm[2];
   if(FIN(la)&&FIN(ln)&&la>=-90&&la<=90&&ln>=-180&&ln<=180){
    customPin={name:`${la.toFixed(3)}, ${ln.toFixed(3)}`,lat:la,lng:ln,kind:'Custom',col:'#38bdf8',addr:''};
    customSel=true;selIdx=-1;zoomToWalk(la,ln);
    closeSearchDlg();
    tst(`Centered on ${la.toFixed(3)}, ${ln.toFixed(3)}`);return;
   }
  }
  const ql=q.toLowerCase();
  let idx=pins.findIndex(p=>p.name.toLowerCase()===ql);
  if(idx<0)idx=pins.findIndex(p=>p.name.toLowerCase().includes(ql)||p.kind.toLowerCase()===ql);
  if(idx>=0){customSel=false;setInfo(idx);zoomToWalk(pins[idx].lat,pins[idx].lng);closeSearchDlg();return}
  const st=RF.states.find(s=>s.code.toLowerCase()===ql||s.name.toLowerCase()===ql)||RF.states.find(s=>s.name.toLowerCase().includes(ql));
  if(st){
   customPin={name:st.name,lat:st.lat,lng:st.lng,kind:'Region',col:'#facc15',addr:`${st.name}, ${st.country||'US'}`};
   customSel=true;selIdx=-1;setSpin(false);
   camLat=clamp(st.lat,-82,82,39);camLng=st.lng;zoom=M.max(zoom,5);draw();
   closeSearchDlg();
   tst(`Centered on ${st.name}`);return;
  }
  tst('No matching location — try a pin name or lat, lng.');
 };
 const jWrap=dv('map-jump',jIn,dd);
 const jFrm=frm('row',()=>{closeDD();jumpLoc()},jWrap,h('button.btn.bp.bsm',{type:'submit'},'Go'));
 const openSearchDlg=()=>{
  const sDlg=$('map-search-dialog');if(!sDlg)return;
  clr(sDlg);sDlg.setAttribute('aria-labelledby','map-search-dlg-t');
  sDlg.appendChild(dv('st',
   h('div.sh',{style:{marginBottom:'.35rem',paddingBottom:'.4rem'}},
    h('h3',{id:'map-search-dlg-t',style:{margin:0}},'Search Location'),
    btn('Close',()=>sDlg.close(),'bsm',{'aria-label':'Close search dialog'})
   ),
   jFrm
  ));
  sDlg.onclick=e=>{if(e.target===sDlg)sDlg.close()};
  sDlg.addEventListener('close',()=>{closeDD();searchB.setAttribute('aria-expanded','false')},{once:true});
  searchB.setAttribute('aria-expanded','true');
  sDlg.showModal();
  requestAnimationFrame(()=>jIn.focus());
 };
 on(searchB,'click',openSearchDlg);
 const onVis=()=>{if(document.hidden)stopSpinRaf();else if(spin)startSpinRaf()};
 document.addEventListener('visibilitychange',onVis);
 let ro=null;
 const onWinResize=()=>{if(wrap.isConnected)draw()};
 if(typeof ResizeObserver==='function'){
  ro=new ResizeObserver(()=>{if(wrap.isConnected)draw()});
  ro.observe(wrap);
 }else{
  window.addEventListener('resize',onWinResize);
  requestAnimationFrame(onWinResize);
 }
 if(dashClean){dashClean();dashClean=null}
 dashClean=()=>{
  stopSpinRaf();
  document.removeEventListener('visibilitychange',onVis);
  if(ro)ro.disconnect();else window.removeEventListener('resize',onWinResize);
 };
 ensureEarthTex(draw);draw();
 const mapCol=dv('map-col',wrap);
 const globeSvg=(sz=28)=>{
  const NS='http://www.w3.org/2000/svg',s=document.createElementNS(NS,'svg');
  s.setAttribute('viewBox','0 0 24 24');s.setAttribute('width',String(sz));s.setAttribute('height',String(sz));
  s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','2');
  s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');s.setAttribute('aria-hidden','true');
  [['circle',{cx:'12',cy:'12',r:'10'}],['path',{d:'M2 12h20'}],['path',{d:'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'}]].forEach(([tag,attrs])=>{
   const el=document.createElementNS(NS,tag);for(const[k,v]of O.entries(attrs))el.setAttribute(k,v);s.appendChild(el);
  });
  return s;
 };
 const openGlobeDlg=()=>{
  const origParent=mapCol.parentNode,origNext=mapCol.nextSibling;
  const d=$('app-dialog');
  const restore=()=>{if(origParent&&mapCol.parentNode!==origParent){if(origNext&&origNext.parentNode===origParent)origParent.insertBefore(mapCol,origNext);else origParent.appendChild(mapCol);requestAnimationFrame(draw)}};
  dlg('Globe',[mapCol],[{l:'Close',c:'bp'}],true);
  d.addEventListener('close',restore,{once:true});
  requestAnimationFrame(draw);
 };
 const mobGlobeBtn=h('button.map-mob-btn',{type:'button','aria-label':'Open globe',title:'Open globe',on:{click:openGlobeDlg}},globeSvg(28));
 const mobCalBtn=onOpenCal?h('button.map-mob-btn',{type:'button','aria-label':'Open weekly calendar',title:'Open weekly calendar',on:{click:onOpenCal}},calIcon(28)):null;
 const mobKbBtn=onOpenKb?h('button.map-mob-btn',{type:'button','aria-label':'Open trip items board',title:'Open trip items board',on:{click:onOpenKb}},kanbanIcon(28)):null;
 return crd(
  (mobCalBtn||mobKbBtn)?dv('map-mob-row',mobCalBtn,mobGlobeBtn,mobKbBtn):mobGlobeBtn,
  sideEl?dv('map-split',mapCol,sideEl):mapCol,
  tz.shifts.length?dv('bn.bn-i',{style:{marginTop:'.55rem'}},str('Time-Zone Shift: '),tz.shifts.join(' · ')):null
 );
}
function pxSvg(px,sz=40){
 const NS='http://www.w3.org/2000/svg',s=document.createElementNS(NS,'svg');
 s.setAttribute('viewBox','0 0 16 16');s.setAttribute('width',String(sz));s.setAttribute('height',String(sz));
 s.setAttribute('shape-rendering','crispEdges');s.setAttribute('aria-hidden','true');
 s.style.flexShrink='0';
 for(const[x,y,w,h]of px){const r=document.createElementNS(NS,'rect');r.setAttribute('x',x);r.setAttribute('y',y);r.setAttribute('width',w);r.setAttribute('height',h);r.setAttribute('fill','currentColor');s.appendChild(r)}
 return s;
}
function wxIcon(cl){
 const cld=[[4,3,5,1],[3,4,7,1],[2,5,11,1],[1,6,13,3],[2,9,11,1]];
 const px=cl.lowC<=1&&cl.rainPct>=30?[...cld,[3,11,1,1],[2,12,3,1],[3,13,1,1],[8,12,1,1],[7,13,3,1],[8,14,1,1],[12,11,1,1],[11,12,3,1],[12,13,1,1]]
  :cl.rainPct>=45?[...cld,[3,11,1,2],[2,13,1,2],[7,11,1,2],[6,13,1,2],[11,11,1,2],[10,13,1,2]]
  :cl.rainPct>=20?[[10,2,2,1],[9,3,4,2],[10,5,2,1],[14,3,1,2],[4,6,5,1],[2,7,9,1],[1,8,11,3],[2,11,9,1]]
  :(cl.band==='cold'||cl.band==='cool')?[[7,2,2,12],[2,7,12,2],[4,4,1,1],[5,5,1,1],[11,4,1,1],[10,5,1,1],[4,11,1,1],[5,10,1,1],[11,11,1,1],[10,10,1,1],[6,3,1,1],[9,3,1,1],[6,12,1,1],[9,12,1,1],[3,6,1,1],[3,9,1,1],[12,6,1,1],[12,9,1,1]]
  :[[6,5,4,1],[5,6,6,4],[6,10,4,1],[7,2,2,2],[7,12,2,2],[2,7,2,2],[12,7,2,2],[4,4,1,1],[11,4,1,1],[4,11,1,1],[11,11,1,1]];
 return pxSvg(px);
}
const pkIcon=(sz=40)=>pxSvg([[6,2,4,1],[5,3,1,1],[10,3,1,1],[2,4,12,1],[2,13,12,1],[2,5,1,8],[13,5,1,8],[5,5,1,8],[10,5,1,8],[7,7,2,2]],sz);
const carIcon=(sz=40)=>pxSvg([[5,4,6,1],[4,5,1,2],[7,5,2,2],[11,5,1,2],[2,7,12,1],[1,8,14,2],[1,10,1,1],[6,10,4,1],[14,10,1,1],[3,10,2,2],[11,10,2,2]],sz);
const planeIcon=(sz=16)=>pxSvg([[7,1,2,2],[6,3,4,2],[4,5,8,1],[1,6,14,2],[6,8,4,1],[7,9,2,3],[4,12,8,2],[7,14,2,1]],sz);
const trainIcon=(sz=16)=>pxSvg([[5,1,6,1],[3,2,10,1],[3,3,2,4],[7,3,2,4],[11,3,2,4],[3,7,10,3],[3,10,2,1],[7,10,2,1],[11,10,2,1],[3,11,10,1],[4,12,2,1],[10,12,2,1],[2,13,3,2],[11,13,3,2]],sz);
const modeIcon=(tr,sz=16)=>tr==='drive'?carIcon(sz):tr==='train'?trainIcon(sz):planeIcon(sz);
const calIcon=(sz=14)=>pxSvg([[4,1,2,2],[10,1,2,2],[2,3,12,2],[2,5,1,9],[13,5,1,9],[2,14,12,1],[4,7,2,2],[7,7,2,2],[10,7,2,2],[4,10,2,2],[7,10,2,2]],sz);
const kanbanIcon=(sz=16)=>pxSvg([[1,2,4,12],[6,2,4,8],[11,2,4,10]],sz);
const cloudIcon=(sz=16)=>pxSvg([[4,4,5,1],[3,5,7,1],[2,6,11,1],[1,7,13,3],[2,10,11,1]],sz);
const pillIcon=(sz=16)=>pxSvg([[6,2,4,1],[5,3,6,5],[5,8,1,5],[10,8,1,5],[6,13,4,1]],sz);
const dollarIcon=(sz=16)=>pxSvg([[7,1,2,2],[5,3,6,2],[4,5,2,2],[5,7,6,2],[10,9,2,2],[5,11,6,2],[7,13,2,2]],sz);
const docIcon=(sz=16)=>pxSvg([[3,1,7,1],[10,2,1,3],[11,3,1,1],[10,4,3,1],[3,2,1,12],[3,14,10,1],[12,4,1,10],[5,6,5,1],[5,9,6,1],[5,11,4,1]],sz);
const pencilIcon=(sz=14)=>pxSvg([[11,2,2,1],[10,3,4,1],[9,4,4,1],[8,5,3,1],[7,6,3,1],[6,7,3,1],[5,8,3,1],[4,9,3,1],[3,10,3,1],[2,11,3,1],[2,12,2,1],[2,13,1,1]],sz);
const copyIcon=()=>pxSvg([[3,1,7,1],[10,2,1,3],[11,3,1,1],[10,4,3,1],[3,2,1,12],[3,14,10,1],[12,4,1,10],[5,5,4,1],[5,8,5,1],[5,11,5,1]],14);
const searchIcon=()=>pxSvg([[4,1,5,2],[2,3,2,2],[9,3,2,2],[1,5,2,4],[11,5,2,4],[2,9,2,2],[9,9,2,2],[4,11,5,2],[10,11,2,2],[11,12,2,2],[12,13,2,2],[13,14,2,1]],14);
const spinIcon=()=>pxSvg([[7,1,2,4],[4,5,3,1],[9,5,3,1],[2,6,2,1],[12,6,2,1],[1,7,1,2],[14,7,1,1],[2,9,2,1],[4,10,7,1],[10,8,3,1],[11,9,2,1],[12,9,1,3],[7,12,2,3]],14);
const roadIcon=()=>pxSvg([[4,1,2,3],[3,4,2,4],[2,8,2,4],[1,12,2,3],[10,1,2,3],[11,4,2,4],[12,8,2,4],[13,12,2,3],[7,1,2,2],[7,5,2,3],[7,10,2,5]],14);
const igIcon=(sz=16)=>pxSvg([[3,1,10,1],[3,14,10,1],[1,3,1,10],[14,3,1,10],[2,2,1,1],[13,2,1,1],[2,13,1,1],[13,13,1,1],[11,4,2,2],[6,5,4,1],[6,10,4,1],[5,6,1,4],[10,6,1,4]],sz);
const ytIcon=(sz=16)=>pxSvg([[2,3,12,1],[2,12,12,1],[1,4,1,8],[14,4,1,8],[6,5,1,6],[7,6,1,4],[8,6,1,4],[9,7,1,2],[10,7,1,2]],sz);
function countryFlag(cty){
 const NS='http://www.w3.org/2000/svg',s=document.createElementNS(NS,'svg');
 const add=(tag,attrs)=>{const el=document.createElementNS(NS,tag);for(const[k,v]of O.entries(attrs))el.setAttribute(k,String(v));s.appendChild(el)};
 s.setAttribute('viewBox','0 0 19 10');s.setAttribute('width','20');s.setAttribute('height','11');
 s.setAttribute('preserveAspectRatio','none');s.setAttribute('role','img');
 s.setAttribute('style','vertical-align:middle;margin-left:.45rem;display:inline-block;border:1px solid var(--d-border)');
 if(cty==='CA'){
  s.setAttribute('aria-label','Canada');s.setAttribute('title','Canada');
  add('rect',{width:19,height:10,fill:'#fff'});
  add('rect',{width:4.75,height:10,fill:'#d80621'});
  add('rect',{x:14.25,width:4.75,height:10,fill:'#d80621'});
  add('polygon',{points:'9.5,1.8 10.2,3.4 11.7,3.1 10.9,4.7 12.2,5.3 10.7,6.1 11.1,7.1 9.8,6.7 9.8,8.4 9.2,8.4 9.2,6.7 7.9,7.1 8.3,6.1 6.8,5.3 8.1,4.7 7.3,3.1 8.8,3.4',fill:'#d80621'});
 }else if(cty==='MX'){
  s.setAttribute('aria-label','Mexico');s.setAttribute('title','Mexico');
  add('rect',{width:6.33,height:10,fill:'#006847'});
  add('rect',{x:6.33,width:6.34,height:10,fill:'#fff'});
  add('rect',{x:12.67,width:6.33,height:10,fill:'#ce1126'});
  add('circle',{cx:9.5,cy:5,r:1.35,fill:'#8a6d3b'});
 }else{
  s.setAttribute('aria-label','United States');s.setAttribute('title','United States');
  add('rect',{width:19,height:10,fill:'#fff'});
  for(let i=0;i<7;i++)add('rect',{y:(i*1.538).toFixed(2),width:19,height:'0.77',fill:'#b22234'});
  add('rect',{width:'7.6',height:'5.38',fill:'#3c3b6e'});
 }
 return s;
}
function copyTxt(txt){
 const fb=()=>{const ta=h('textarea',{value:txt,style:{position:'fixed',left:'-9999px'}});document.body.appendChild(ta);ta.select();try{document.execCommand('copy');tst('Copied address.')}catch(_){tst('Copy failed.')}ta.remove()};
 if(navigator.clipboard?.writeText)navigator.clipboard.writeText(txt).then(()=>tst('Copied address.'),fb);else fb();
}
const blkForMin=m=>m<720?'morning':m<1050?'afternoon':'evening';
const minToHM=m=>FIN(m)?`${p2(M.floor(m/60))}:${p2(m%60)}`:'';
function buildWeekCal(t,u,s0,td,opts){
 const inDlg=!!(opts&&opts.inDlg),onRefresh=opts&&opts.onRefresh,onClose=opts&&opts.onClose;
 if(ui.calTripId!==t.id){ui.calTripId=t.id;ui.calWk=0;ui.calScroll=null}
 const CAL_START=360,CAL_END=1380,SLOT_MIN=30,SLOT_H=22,SLOTS=(CAL_END-CAL_START)/SLOT_MIN;
 const firstSun=aD(t.start,-dow(t.start)),lastSun=aD(t.end,-dow(t.end));
 const totalWeeks=M.max(1,M.floor(dD(firstSun,lastSun)/7)+1);
 const weekSun=aD(firstSun,ui.calWk*7),weekEnd=aD(weekSun,6);
 const dayMap=O.create(null);t.days.forEach((d,i)=>{dayMap[d.date]={day:d,idx:i}});
 const blkOrd=O.fromEntries(RF.blks.map((b,i)=>[b.id,i]));
 const blkDef={morning:480,afternoon:720,evening:1050};
 const resolveDayEvs=day=>{
  const cur={morning:480,afternoon:720,evening:1050};
  const list=day.stops.map((s,oi)=>{
   let start;
   if(FIN(s.startMin))start=s.startMin;
   else{const b=s.block in blkDef?s.block:'morning';start=cur[b];cur[b]+=M.max(30,M.ceil((s.minutes||60)/30)*30)}
   const dur=M.max(30,s.minutes||60);
   return{s,oi,start,end:start+dur};
  }).sort((a,b)=>a.start-b.start||(b.end-b.start)-(a.end-a.start)||a.oi-b.oi);
  for(let i=0;i<list.length;){
   let j=i+1,maxE=list[i].end;
   while(j<list.length&&list[j].start<maxE){maxE=M.max(maxE,list[j].end);j++}
   const cols=[];
   for(let k=i;k<j;k++){
    let placed=-1;
    for(let c=0;c<cols.length;c++)if(cols[c]<=list[k].start){placed=c;cols[c]=list[k].end;break}
    if(placed<0){placed=cols.length;cols.push(list[k].end)}
    list[k].colIdx=placed;
   }
   for(let k=i;k<j;k++)list[k].colTotal=cols.length;
   i=j;
  }
  return list;
 };
 let dragEv=null,vscroll=null;
 const grid=dv('wk-grid');
 const navWk=nextWk=>{
  if(vscroll)ui.calScroll=vscroll.scrollTop;
  ui.calWk=nextWk;
  if(inDlg&&onRefresh){onRefresh();return}
  const sx=window.scrollX,sy=window.scrollY;
  render();
  window.scrollTo({left:sx,top:sy,behavior:'instant'});
 };
 const moveEv=(stop,fromDay,toDay,targetMin)=>{
  if(vscroll)ui.calScroll=vscroll.scrollTop;
  if(fromDay!==toDay){fromDay.stops=rm(fromDay.stops,stop.id);toDay.stops.push(stop)}
  stop.startMin=targetMin;stop.block=blkForMin(targetMin);
  toDay.stops.sort((a,b)=>(FIN(a.startMin)?a.startMin:blkDef[a.block]??9999)-(FIN(b.startMin)?b.startMin:blkDef[b.block]??9999)||(blkOrd[a.block]??9)-(blkOrd[b.block]??9));
  if(inDlg&&onRefresh){go();onRefresh();return}
  const sx=window.scrollX,sy=window.scrollY;
  go();
  window.scrollTo({left:sx,top:sy,behavior:'instant'});
 };
 grid.appendChild(dv('wk-hdr-cell.wk-hdr-corner','30m'));
 const colsInfo=[];
 for(let i=0;i<7;i++){
  const ymd=aD(weekSun,i),p=pYMD(ymd),entry=dayMap[ymd],inTrip=!!entry,isToday=ymd===td;
  const dtLbl=p?`${MONS[p.m-1]} ${p.d}`:ymd;
  const an=inTrip?RL.dayAn(entry.day,t,s0):null;
  const warns=inTrip?[...an.hol.map(x=>x.name),...an.cls.map(x=>'Closed: '+x.name)].join(' · '):'';
  colsInfo.push({i,ymd,entry,inTrip,isToday,an});
  grid.appendChild(h('div',{className:'wk-hdr-cell '+(inTrip?'in-trip':'out-trip'),title:warns||(inTrip&&an.sun&&!an.sun.polar?`Sun ${fT(an.sun.sr,u)}–${fT(an.sun.ss,u)}`:'')},
   h('div',dv('wk-dow',DAYS[i]),dv('wk-dt',dtLbl)),
   inTrip?rw(bdg(`D${entry.idx+1}`,'muted'),isToday?bdg('Today','ok'):null,btn('+',e=>{e.preventDefault();e.stopPropagation();stopDlg(t,entry.day,null)},'bgh bsm',{title:`Add stop on Day ${entry.idx+1}`,'aria-label':`Add stop on ${ymd}`,style:{padding:'.04rem .26rem',minHeight:'18px',fontSize:'.72rem'}})):(isToday?bdg('Today','ok'):null)
  ));
 }
 const timeCol=dv('wk-time-col');
 for(let si=0;si<SLOTS;si++){
  const min=CAL_START+si*SLOT_MIN,isHalf=min%60!==0;
  timeCol.appendChild(dv('wk-time-lbl'+(isHalf?'.half':''),isHalf?':30':fT(min,u).replace(':00','')));
 }
 grid.appendChild(timeCol);
 for(const info of colsInfo){
  const col=h('div',{className:'wk-col '+(info.inTrip?'in-trip':'out-trip')});
  for(let si=0;si<SLOTS;si++){
   const min=CAL_START+si*SLOT_MIN,isHalf=min%60!==0,tLbl=fT(min,u);
   const slot=h('div',{className:'wk-slot'+(isHalf?' half':''),'data-t':tLbl,title:info.inTrip?`Click to add at ${tLbl}`:'Outside trip dates',on:info.inTrip?{
    dragover:e=>{if(!dragEv)return;e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move';slot.classList.add('drag-over')},
    dragleave:()=>slot.classList.remove('drag-over'),
    drop:e=>{e.preventDefault();slot.classList.remove('drag-over');grid.classList.remove('wk-dragging');if(dragEv)moveEv(dragEv.stop,dragEv.fromDay,info.entry.day,min);dragEv=null},
    click:()=>{if(vscroll)ui.calScroll=vscroll.scrollTop;stopDlg(t,info.entry.day,null,blkForMin(min),min)}
   }:{
    dragover:e=>{if(dragEv)e.preventDefault()},
    drop:e=>{e.preventDefault();grid.classList.remove('wk-dragging');dragEv=null;tst('Drop on a highlighted trip day.')}
   }});
   col.appendChild(slot);
  }
  if(info.inTrip){
   const layer=dv('wk-ev-layer'),day=info.entry.day,evs=resolveDayEvs(day);
   for(const ev of evs){
    const s=ev.s,dispS=M.max(CAL_START,M.min(CAL_END-SLOT_MIN,ev.start));
    const topPx=((dispS-CAL_START)/SLOT_MIN)*SLOT_H;
    const hPx=M.max(SLOT_H,((ev.end-ev.start)/SLOT_MIN)*SLOT_H)-2;
    const wPct=100/ev.colTotal,lPct=ev.colIdx*wPct;
    const tags=[];
    if(hPx>=42){
     if(s.booking)tags.push(bdg('Booking','warn'));
     if(s.outdoor)tags.push(bdg('Outdoor','ok'));
     if(s.dogFriendly)tags.push(bdg('Dog','accent'));
     if(s.transitMin!=null)tags.push(bdg(`+${s.transitMin}m`,'muted'));
    }
    const evBtn=h('button',{
     type:'button',
     draggable:'true',
     className:'wk-ev-abs blk-'+s.block,
     title:`${s.name} · ${fT(ev.start,u)}–${fT(ev.end,u)} (${s.minutes}m)${s.open&&s.close?` · Open ${s.open}–${s.close}`:''}${s.closedDates?` · Closed: ${s.closedDates}`:''} — Drag to move or click to edit`,
     style:{top:topPx+'px',height:hPx+'px',left:lPct+'%',width:`calc(${wPct}% - 2px)`},
     on:{
      click:e=>{e.stopPropagation();if(vscroll)ui.calScroll=vscroll.scrollTop;stopDlg(t,day,s)},
      dragstart:e=>{
       e.stopPropagation();dragEv={stop:s,fromDay:day};evBtn.classList.add('dragging');
       if(e.dataTransfer){e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',s.id)}catch(_){}}
       requestAnimationFrame(()=>grid.classList.add('wk-dragging'));
      },
      dragend:()=>{
       dragEv=null;evBtn.classList.remove('dragging');grid.classList.remove('wk-dragging');
       grid.querySelectorAll('.wk-slot.drag-over').forEach(x=>x.classList.remove('drag-over'));
      }
     }
    },
     dv('wk-ev-top',h('span',`${fT(ev.start,u)} (${s.minutes}m)`),s.open&&s.close?h('span',`${s.open}–${s.close}`):null),
     dv('wk-ev-name',s.name),
     tags.length?dv('wk-ev-tags',...tags):null
    );
    layer.appendChild(evBtn);
   }
   col.appendChild(layer);
  }
  grid.appendChild(col);
 }
 vscroll=dv('wk-vscroll',grid);
 on(vscroll,'scroll',()=>{ui.calScroll=vscroll.scrollTop});
 requestAnimationFrame(()=>{vscroll.scrollTop=ui.calScroll!=null?ui.calScroll:((450-CAL_START)/SLOT_MIN)*SLOT_H});
 const hdrBar=rb(
  rw(inDlg?null:calIcon(15),inDlg?null:h('h3.m0','Weekly Calendar'),h('span.sm.mn.mu',`${fD(weekSun,u)} – ${fD(weekEnd,u)}`),totalWeeks>1&&ui.calWk>=0&&ui.calWk<totalWeeks?bdg(`Week ${ui.calWk+1} of ${totalWeeks}`,'accent'):null),
  rw(btn('←',e=>{e.preventDefault();e.stopPropagation();navWk(ui.calWk-1)},'bsm',{title:'Previous week','aria-label':'Previous week'}),ui.calWk!==0?btn('Trip Start',e=>{e.preventDefault();e.stopPropagation();navWk(0)},'bsm'):null,btn('→',e=>{e.preventDefault();e.stopPropagation();navWk(ui.calWk+1)},'bsm',{title:'Next week','aria-label':'Next week'}),btn('Planner →',()=>{if(onClose)onClose();goTab('itinerary')},'bsm'))
 );
 const hint=dv('sm.mu',{style:{fontSize:'.68rem'}},'Drag activities across dates & 30-minute time slots · Click any 30-min slot to add · Click an activity to edit');
 if(inDlg)return dv('st',hdrBar,vscroll,hint);
 const card=crd(hdrBar,vscroll,hint);
 card.classList.add('wk-cal-inline');
 return card;
}
function renderDash(m){
 const t=ndT(m);if(!t)return;
 const u=un(),r=RL.readiness(S,t),b=tbg(t),s0=RF.sm[t.states[0]]||RF.states[0],tz=RL.tzShifts(t.states,t.start),pkD=t.packing.filter(p=>p.packed).length,col=r.score>=80?'var(--ok)':r.score>=45?'var(--ac)':'var(--wn)',gs=RL.gas(t.drive,t.party);
 const isUp=t.status==='active'&&dD(tdy(),t.start)>0,p=isUp?pYMD(t.start):null,tgt=p?new Date(p.y,p.m-1,p.d,0,0,0,0).getTime():0;
 const pad2=n=>String(n).padStart(2,'0'),fmtCd=()=>{const sec=M.floor(M.max(0,tgt-Date.now())/1000);return `${pad2(M.floor(sec/86400))}d:${pad2(M.floor((sec%86400)/3600))}:${pad2(M.floor((sec%3600)/60))}:${pad2(sec%60)}`};
 const cdTxt=isUp?fmtCd():b.cd,cdBdg=h('span.btn.bsm.mn',{style:{cursor:'default',pointerEvents:'none'}},cdTxt);
 if(isUp)dashTm=setInterval(()=>{cdBdg.textContent=fmtCd()},1000);
 const cn=(t.cityNotes||'').trim(),bm=cn.match(/^(.*?)(?:\b(?:Base|Address):\s*)(.+)$/i),rawAddr=(bm?bm[2]:cn).split(/\s*(?:·|\||;|→|\n)\s*/)[0].trim(),addrShort=rawAddr?rawAddr.split(',')[0].trim():'';
 let addrCopy=rawAddr;
 if(addrShort){
  const srcs=[...LOCS.map(l=>l.notes||''),...t.notes.map(n=>n.body||'')];
  for(const s of srcs)for(const ln of String(s).split(/\r?\n/)){
   const cl=ln.replace(/^\s*(?:Base|Address|Addr)\s*:\s*/i,'').trim();
   if(cl.toLowerCase().includes(addrShort.toLowerCase())&&cl.length>addrCopy.length)addrCopy=cl;
  }
  const city=t.name.split(',')[0].trim(),stCode=s0.code.includes('-')?s0.code.split('-')[1]:s0.code;
  const hasW=w=>!w||new RegExp('\\b'+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','i').test(addrCopy);
  const extra=[!hasW(city)?city:'',!hasW(stCode)?stCode:''].filter(Boolean);
  if(extra.length)addrCopy=`${addrCopy}, ${extra.join(', ')}`;
 }
 const modeLbl=t.transport==='drive'?'Road Trip':t.transport==='train'?'Train':'Flight';
 const dashTitle=[`${modeLbl} to ${t.name}`,countryFlag(s0.country)];
 const openDateEdit=()=>{
  const sIn=di(t.start),eIn=di(t.end);
  dlg('Edit Trip Dates',[g2(fld('Start Date',sIn),fld('End Date',eIn))],[{l:'Cancel'},{l:'Save Dates',c:'bp',fn:()=>{
   const sY=sIn.value,eY=eIn.value;
   if(!isYMD(sY)||!isYMD(eY)){tst('Enter valid start and end dates.');return false}
   const sp=dD(sY,eY);
   if(sp<0){tst('End date must be on or after start date.');return false}
   if(sp>89){tst('Max trip span is 90 days.');return false}
   const dm=O.create(null);for(const x of t.days)dm[x.date]=x;
   t.start=sY;t.end=eY;t.days=SC.syncDays(sY,eY,dm);
   tst('Updated trip dates.');go();
  }}]);
 };
 const dashSub=[
  h('span',{style:{display:'block'}},`${fDL(t.start)} → ${fDL(t.end)}`,h('button',{type:'button','aria-label':'Edit trip dates',title:'Edit trip dates',style:{border:'0',background:'transparent',boxShadow:'none',padding:'2px',minHeight:'0',color:'var(--d-text)',marginLeft:'.35rem',verticalAlign:'middle',display:'inline-flex',alignItems:'center',justifyContent:'center',cursor:'pointer'},on:{click:openDateEdit}},pencilIcon())),
  addrShort?h('span',{style:{display:'block'}},`Address: ${addrShort}`,h('button',{type:'button','aria-label':'Copy address',title:`Copy ${addrCopy}`,style:{border:'0',background:'transparent',boxShadow:'none',padding:'2px',minHeight:'0',color:'var(--d-text)',marginLeft:'.35rem',verticalAlign:'middle',display:'inline-flex',alignItems:'center',justifyContent:'center',cursor:'pointer'},on:{click:()=>copyTxt(addrCopy)}},copyIcon())):null
 ];
 const priceLbl=im(u)?`${U.usd2(U.pTo(t.drive.pricePerL,u))}/gal`:`${U.usd2(U.pTo(t.drive.pricePerL,u))}/L`;
 const taxPctStr=(str)=>{const s=String(str||'');if(/\bno\b.*tax/i.test(s))return'0%';const rng=s.match(/(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*%/);if(rng)return`${rng[1]}–${rng[2]}%`;const ms=[...s.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map(m=>+m[1]);if(!ms.length)return'Varies';const sum=ms.reduce((a,b)=>a+b,0);return`${+sum.toFixed(3)}%`};
 const taxCard=dv('kb',dv('kv',taxPctStr(s0.tax)),dv('kl','TAX'));
 const tz0=tz.zones.find(x=>x.code===s0.code)||tz.zones[0],utcLbl=tz0?tz0.label:(()=>{const h=RL.tzOff(new Date(),s0.tz)/60;return`UTC${h>=0?'+':''}${h}`})(),utcCity=s0.tz.split('/').pop().replace(/_/g,' ');
 const utcCard=dv('kb',dv('kv',utcLbl),dv('kl',utcCity));
 const mapHud=dv('map-hud',utcCard,taxCard);
 const prepRing=h('div.ring',{style:{background:`conic-gradient(${col} ${r.score*3.6}deg, var(--s2) 0deg)`},role:'img','aria-label':`Prepared ${r.score} of 100`},dv('ring-in',String(r.score),h('span','PREPARED')));
 const lpBody=dv('map-lbody');
 const lpData=[
  {l:'Weather',ico:cloudIcon(16),nodes:[dv('lval',`${U.fmtT(t.climate.lowC,u)}–${U.fmtT(t.climate.highC,u)}`),dv('lsub',`${t.climate.rainPct}% rain`),dv('lsub',cap(t.climate.band))]},
  {l:'Packed',ico:pkIcon(16),nodes:[dv('lval',`Packed ${pkD}/${t.packing.length}`)]},
  {l:'Fuel',ico:carIcon(16),nodes:[dv('lval',`${U.usd2(gs.cost)}`),dv('lsub',`(${priceLbl} * ${U.fD(t.drive.km,u)})`)]}
 ];
 let lpIdx=0;
 const lpBtns=lpData.map((tab,i)=>h('button',{type:'button',className:'map-ltab'+(i===0?' act':''),'aria-label':tab.l,title:tab.l,'aria-selected':String(i===0),on:{click:()=>{lpIdx=i;showLP()}}},tab.ico));
 function showLP(){lpBtns.forEach((b,i)=>{b.classList.toggle('act',i===lpIdx);b.setAttribute('aria-selected',String(i===lpIdx))});clr(lpBody);lpBody.append(...lpData[lpIdx].nodes)}
 showLP();
 const leftPanel=dv('map-lpanel',h('div.map-ltabs',{role:'tablist','aria-label':'Trip metrics'},...lpBtns),lpBody);
 on(leftPanel,'pointerdown',e=>e.stopPropagation());
 on(leftPanel,'dblclick',e=>e.stopPropagation());
 on(leftPanel,'wheel',e=>e.stopPropagation());
  const areas=S.settings.theme==='gartner'?[['docs','Documents','#002856'],['money','Money','#0072ce'],['packing','Packing Prep','#15803d'],['tech','Tech Gear','#b45309'],['offline','Offline Downloads','#475569'],['local','Home & Local','#0284c7'],['timeline','Timeline','#64748b']]:[['docs','Documents','#38bdf8'],['money','Money','#4ade80'],['packing','Packing Prep','#facc15'],['tech','Tech Gear','#a78bfa'],['offline','Offline Downloads','#fb923c'],['local','Home & Local','#f472b6'],['timeline','Timeline','#2dd4bf']];
 const areaLbl=O.fromEntries(areas);
 const NS='http://www.w3.org/2000/svg',pieSvg=document.createElementNS(NS,'svg');
 pieSvg.setAttribute('viewBox','0 0 180 180');pieSvg.setAttribute('width','108');pieSvg.setAttribute('height','108');
 pieSvg.setAttribute('role','img');pieSvg.setAttribute('aria-label','Progress by Area pie chart');
 const mkSvg=(tag,attrs)=>{const el=document.createElementNS(NS,tag);for(const[ak,av]of O.entries(attrs))el.setAttribute(ak,String(av));return el};
 const pt=(rad,ang)=>[90+rad*M.cos(ang),90+rad*M.sin(ang)];
 const step=(2*M.PI)/areas.length;
 areas.forEach(([k,l,colHex],idx)=>{
  const c=r.cats[k]||{d:0,t:0},pc=c.t?M.round(c.d/c.t*100):100,a0=-M.PI/2+idx*step,a1=a0+step;
  const g=mkSvg('g',{style:'cursor:pointer'});
  const tt=document.createElementNS(NS,'title');tt.textContent=`${l}: ${c.d}/${c.t} (${pc}%)`;g.appendChild(tt);
  const[x0,y0]=pt(80,a0),[x1,y1]=pt(80,a1);
  g.appendChild(mkSvg('path',{d:`M 90 90 L ${x0.toFixed(2)} ${y0.toFixed(2)} A 80 80 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`,fill:colHex,'fill-opacity':'0.16',stroke:'var(--d-border)','stroke-width':'1.5'}));
  const[rx0,ry0]=pt(78,a0),[rx1,ry1]=pt(78,a1);
  g.appendChild(mkSvg('path',{d:`M ${rx0.toFixed(2)} ${ry0.toFixed(2)} A 78 78 0 0 1 ${rx1.toFixed(2)} ${ry1.toFixed(2)}`,fill:'none',stroke:colHex,'stroke-width':'4'}));
  if(pc>0){
   const fr=M.max(6,76*(pc/100)),[fx0,fy0]=pt(fr,a0),[fx1,fy1]=pt(fr,a1);
   g.appendChild(mkSvg('path',{d:`M 90 90 L ${fx0.toFixed(2)} ${fy0.toFixed(2)} A ${fr.toFixed(2)} ${fr.toFixed(2)} 0 0 1 ${fx1.toFixed(2)} ${fy1.toFixed(2)} Z`,fill:colHex,'fill-opacity':'0.88'}));
  }
  on(g,'click',()=>{ui.kbCat=ui.kbCat===k?'all':k;render()});
  pieSvg.appendChild(g);
 });
 const progressPanel=dv('map-side',
  dv('kb.st',{style:{gap:'.35rem',padding:'.5rem .65rem',justifyContent:'center'}},
   h('h3.m0',{style:{fontSize:'.84rem',textAlign:'center'}},'Progress by Area'),
   dv('pie-row',
    dv('pie-wrap',pieSvg),
    dv('pie-leg',...areas.map(([k,l,colHex])=>{
     const c=r.cats[k]||{d:0,t:0},pc=c.t?M.round(c.d/c.t*100):100;
     return h('div.pie-leg-it',{title:`${l}: ${c.d}/${c.t} (${pc}%)`,style:ui.kbCat===k?{background:'var(--d-surface2)',outline:'1px solid var(--d-accent)'}:null,on:{click:()=>{ui.kbCat=ui.kbCat===k?'all':k;render()}}},
      h('span.pie-sw',{style:{background:colHex}}),
      h('span',{style:{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',flex:'1'}},l),
      h('span.mn.mu',`${pc}%`)
     );
    }))
   )
  ),
  dv('kb.st',{style:{gap:'.35rem',padding:'.5rem .65rem'}},
   h('h3.m0',{style:{fontSize:'.84rem',textAlign:'center'}},'Data todo')
  )
 );
 const td=tdy();
 const kbItems=[
  ...t.checklist.map(c=>{const due=aD(t.start,c.dueOffsetDays||0),ov=!c.done&&dD(td,due)<0;return{src:c,kind:'Task',id:'c:'+c.id,title:c.title,cat:c.category||'timeline',due,ov,crit:!!c.critical,st:c.done?'done':(c.status==='doing'?'doing':'todo')}}),
  ...t.needs.map(n=>({src:n,kind:'Doc',id:'n:'+n.id,title:n.type,note:n.note||'',cat:'docs',due:'',ov:false,crit:false,st:n.done?'done':(n.status==='doing'?'doing':'todo')}))
 ];
 const kbVis=kbItems.filter(it=>ui.kbCat==='all'||it.cat===ui.kbCat);
 let dragKB=null;
 const moveKB=(it,target)=>{
  const sx=window.scrollX,sy=window.scrollY,colScrolls=[...document.querySelectorAll('.kb-list')].map(el=>el.scrollTop);
  it.src.status=target;it.src.done=(target==='done');go();
  [...document.querySelectorAll('.kb-list')].forEach((el,i)=>{if(colScrolls[i]!=null)el.scrollTop=colScrolls[i]});
  window.scrollTo({left:sx,top:sy,behavior:'instant'});
 };
 const mkKBCard=(it,stKey,afterMove)=>{
  const card=h('div',{className:'kb-card'+(it.ov?' ov':''),draggable:afterMove?undefined:'true',on:afterMove?undefined:{
   dragstart:e=>{dragKB=it;card.classList.add('dragging');if(e.dataTransfer){e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',it.id)}catch(_){}}},
   dragend:()=>{dragKB=null;card.classList.remove('dragging');document.querySelectorAll('.kb-col.drag-over').forEach(c=>c.classList.remove('drag-over'))}
  }},
   dv('kb-card-meta',rw(bdg(areaLbl[it.cat]||cap(it.cat),'muted'),it.crit?bdg('Critical','warn'):null,it.ov?bdg('Overdue','danger'):null),rw(
    stKey!=='todo'?btn('←',e=>{e.preventDefault();e.stopPropagation();const tgt=stKey==='done'?'doing':'todo';moveKB(it,tgt);it.st=tgt;if(afterMove)afterMove()},'bsm',{title:'Move back','aria-label':'Move back',style:{padding:'.1rem .32rem',minHeight:'20px'}}):null,
    stKey!=='done'?btn('→',e=>{e.preventDefault();e.stopPropagation();const tgt=stKey==='todo'?'doing':'done';moveKB(it,tgt);it.st=tgt;if(afterMove)afterMove()},'bsm',{title:'Move forward','aria-label':'Move forward',style:{padding:'.1rem .32rem',minHeight:'20px'}}):null
   )),
   h('strong',{style:{fontSize:'.78rem'}},it.title),
   it.note?dv('sm.mu',it.note):null,
   it.due?dv('sm.mn.mu',`Due ${fD(it.due,u)}`):null
  );
  return card;
 };
 const kbCols=[['todo','To Do'],['doing','In Progress'],['done','Done']].map(([stKey,stLbl])=>{
  const colItems=kbVis.filter(it=>it.st===stKey);
  const colEl=h('div.kb-col',{
   on:{
    dragover:e=>{e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move';colEl.classList.add('drag-over')},
    dragleave:e=>{if(!colEl.contains(e.relatedTarget))colEl.classList.remove('drag-over')},
    drop:e=>{e.preventDefault();colEl.classList.remove('drag-over');if(dragKB&&dragKB.st!==stKey)moveKB(dragKB,stKey);dragKB=null}
   }
  },
   dv('kb-col-hdr',h('span',stLbl),bdg(String(colItems.length),stKey==='done'?'ok':stKey==='doing'?'info':'muted')),
   dv('kb-list',...(colItems.length?colItems.map(it=>mkKBCard(it,stKey)):[h('p.sm.mu.m0',{style:{padding:'.35rem .2rem'}},'No items.')]))
  );
  return colEl;
 });
 const openKBDlg=(stKey,stLbl)=>{
  const listWrap=dv('kb-dlg-list');
  const drawDlg=()=>{
   clr(listWrap);
   const items=kbVis.filter(it=>it.st===stKey);
   const ttl=$('dlg-t');if(ttl)ttl.textContent=`${stLbl} (${items.length})`;
   if(items.length){items.forEach(it=>listWrap.appendChild(mkKBCard(it,stKey,drawDlg)))}
   else{listWrap.appendChild(h('p.sm.mu.m0',{style:{padding:'.35rem .2rem'}},'No items.'))}
  };
  const initCount=kbVis.filter(it=>it.st===stKey).length;
  drawDlg();
  dlg(`${stLbl} (${initCount})`,[listWrap],[{l:'Close',c:'bp'}]);
 };
 const kbMobBtns=dv('kb-mob',...[['todo','To do'],['doing','In Process'],['done','Done']].map(([stKey,stLbl])=>{
  const cnt=kbVis.filter(it=>it.st===stKey).length;
  return h('button.kb-mob-btn',{type:'button','aria-label':`${stLbl} ${cnt}`,on:{click:()=>openKBDlg(stKey,stLbl)}},
   h('span',stLbl),' ',
   bdg(String(cnt),stKey==='done'?'ok':stKey==='doing'?'info':'muted')
  );
 }));
 const openCalDlg=()=>{
  const body=dv('st');
  const drawCalDlg=()=>{
   clr(body);
   body.appendChild(buildWeekCal(t,u,s0,td,{inDlg:true,onRefresh:drawCalDlg,onClose:()=>$('app-dialog').close()}));
  };
  drawCalDlg();
  dlg('Weekly Calendar',[body],[{l:'Close',c:'bp'}],true);
 };
 const openKbBoardDlg=()=>{
  let activeCol='todo';
  const cols=[['todo','To Do'],['doing','In Progress'],['done','Done']];
  const colLbl=O.fromEntries(cols);
  const body=dv('st');
  const bindKbDrag=(card,it,tabRow)=>{
   let timer=null,dragging=false,ghost=null,hoverCol=null,startX=0,startY=0,offX=0,offY=0,pid=null;
   const tabs=()=>[...tabRow.querySelectorAll('.hn-tab')];
   const clearHover=()=>tabs().forEach(el=>el.classList.remove('drag-over'));
   const hitTab=(cx,cy)=>{
    hoverCol=null;clearHover();
    for(const el of tabs()){
     const r=el.getBoundingClientRect();
     if(cx>=r.left&&cx<=r.right&&cy>=r.top&&cy<=r.bottom){
      el.classList.add('drag-over');hoverCol=el.getAttribute('data-col');return;
     }
    }
   };
   const beginDrag=()=>{
    if(dragging)return;
    dragging=true;
    const r=card.getBoundingClientRect();
    offX=startX-r.left;offY=startY-r.top;
    ghost=card.cloneNode(true);
    ghost.classList.add('kb-drag-ghost');
    ghost.style.width=r.width+'px';
    ghost.style.left=r.left+'px';
    ghost.style.top=r.top+'px';
    document.body.appendChild(ghost);
    card.style.opacity='.35';
    if(navigator.vibrate)try{navigator.vibrate(15)}catch(_){}
   };
   const onTouchMove=e=>{if(dragging&&e.cancelable)e.preventDefault()};
   const onMove=e=>{
    if(pid!==null&&e.pointerId!==pid)return;
    const dx=e.clientX-startX,dy=e.clientY-startY;
    if(!dragging){
     if(e.pointerType==='mouse'){if(M.hypot(dx,dy)>5)beginDrag();else return}
     else{if(M.hypot(dx,dy)>8){clearTimeout(timer);timer=null;cleanup()}return}
    }
    if(ghost){ghost.style.left=(e.clientX-offX)+'px';ghost.style.top=(e.clientY-offY)+'px'}
    hitTab(e.clientX,e.clientY);
   };
   const cleanup=()=>{
    clearTimeout(timer);timer=null;
    window.removeEventListener('pointermove',onMove);
    window.removeEventListener('pointerup',onUp);
    window.removeEventListener('pointercancel',onCancel);
    window.removeEventListener('touchmove',onTouchMove);
    clearHover();
    if(ghost){ghost.remove();ghost=null}
    card.style.opacity='';
    pid=null;
   };
   const onCancel=()=>{dragging=false;hoverCol=null;cleanup()};
   const onUp=e=>{
    if(pid!==null&&e.pointerId!==pid)return;
    const droppedCol=dragging?hoverCol:null;
    const wasDrag=dragging;
    dragging=false;hoverCol=null;
    cleanup();
    if(wasDrag&&droppedCol&&droppedCol!==it.st){
     moveKB(it,droppedCol);
     it.st=droppedCol;
     tst(`Moved to ${colLbl[droppedCol]}`);
     drawKbDlg();
    }
   };
   on(card,'pointerdown',e=>{
    if(e.target.closest('button'))return;
    if(e.pointerType==='mouse'&&e.button!==0)return;
    startX=e.clientX;startY=e.clientY;pid=e.pointerId;dragging=false;hoverCol=null;
    window.addEventListener('pointermove',onMove);
    window.addEventListener('pointerup',onUp);
    window.addEventListener('pointercancel',onCancel);
    window.addEventListener('touchmove',onTouchMove,{passive:false});
    if(e.pointerType!=='mouse')timer=setTimeout(beginDrag,200);
   });
  };
  const drawKbDlg=()=>{
   clr(body);
   const tabRow=h('div.hn-tabs',{role:'tablist','aria-label':'Board columns'},...cols.map(([k,lbl])=>{
    const cnt=kbItems.filter(it=>it.st===k).length;
    return h('button',{type:'button',role:'tab','data-col':k,className:'hn-tab'+(activeCol===k?' act':''),'aria-selected':String(activeCol===k),on:{click:()=>{activeCol=k;drawKbDlg()}}},`${lbl} (${cnt})`);
   }));
   const items=kbItems.filter(it=>it.st===activeCol);
   const listEl=dv('kb-dlg-list',...(items.length?items.map(it=>{const c=mkKBCard(it,activeCol,drawKbDlg);bindKbDrag(c,it,tabRow);return c}):[h('p.sm.mu.m0',{style:{padding:'.35rem .2rem'}},'No items.')]));
   body.append(tabRow,listEl,dv('sm.mu',{style:{fontSize:'.68rem'}},'Hold & drag a card onto To Do, In Progress, or Done · Or use ← / →'));
  };
  drawKbDlg();
  dlg('Trip Items Board',[body],[{l:'Close',c:'bp'}],true);
 };
 const kbSec=sec('Trip Items Board',chp([['all',`All (${kbItems.length})`],...areas.map(([k,l])=>[k,`${l} (${kbItems.filter(it=>it.cat===k).length})`])],ui.kbCat,c=>{ui.kbCat=c;render()}),dv('kb-board',...kbCols),kbMobBtns);
 kbSec.classList.add('kb-inline');
 apn(m,
  h('div.card.dash-hdr',
   dv('dash-info',h('h2',dashTitle),h('p.mu.sm.m0',dashSub)),
   dv('dash-mid',h('span',{className:'btn bsm'+(b.t==='Upcoming'?' bok-btn':''),style:{cursor:'default',pointerEvents:'none'}},b.t),cdBdg,btn('.pdf',()=>{dl(buildPdf(t),SC.fname(t.name,'pdf'),'application/pdf');tst('Exported .pdf')},'bsm'),btn('.pptx',()=>{dl(buildPptx(t),SC.fname(t.name,'pptx'),'application/vnd.openxmlformats-officedocument.presentationml.presentation');tst('Exported .pptx')},'bsm',{title:'Export trip PowerPoint (.pptx)'})),
   dv('dash-right',prepRing)
  ),
  pwB([t.name,t.cityNotes]),
  pixelEarthCard(t,tz,u,progressPanel,mapHud,leftPanel,openCalDlg,openKbBoardDlg),
  buildWeekCal(t,u,s0,td),
  kbSec
 );
}

// Locations DB
function fmtBytes(b){return b>=1048576?(b/1048576).toFixed(2)+' MB':b>=1024?(b/1024).toFixed(1)+' KB':b+' B'}
function openImgLightbox(loc,assetId){
 const imgs=(loc?.assets||[]).filter(a=>a.type==='image');
 if(!imgs.length)return;
 let idx=M.max(0,imgs.findIndex(a=>a.id===assetId));
 const wrap=dv('st'),draw=()=>{
  clr(wrap);const a=imgs[idx];
  wrap.append(
   rb(h('span.sm.mn.mu',`${idx+1} / ${imgs.length} · ${a.mime||'image'} · ${fmtBytes(a.size||0)}`),rw(
    imgs.length>1?btn('← Prev',()=>{idx=(idx-1+imgs.length)%imgs.length;draw()},'bsm'):null,
    imgs.length>1?btn('Next →',()=>{idx=(idx+1)%imgs.length;draw()},'bsm'):null,
    btn('Download',()=>{const ext=(a.mime||'image/png').split('/')[1]||'png';const link=h('a',{href:a.dataUrl,download:SC.fname(a.name,ext)});document.body.appendChild(link);link.click();link.remove()},'bsm')
   )),
   h('img.loc-lb-img',{src:a.dataUrl,alt:a.name}),
   dv('st',{style:{gap:'.2rem'}},str(a.name),a.caption?h('p.sm.mu.m0',a.caption):null)
  );
 };
 draw();
 dlg(`${loc.name} — Image Asset`,[wrap],[{l:'Close',c:'bp'}],true);
}
function openLocVideosDlg(loc,platform){
 if(!loc)return;
 const isIg=platform==='instagram',label=isIg?'Instagram':'YouTube',list=loc[platform]||[];
 if(!list.length)return;
 dlg(`${loc.name} — ${label} (${list.length})`,[
  dv('loc-vid-list',...list.map(v=>h('a.loc-vid-item',{href:v.url,target:'_blank',rel:'noopener noreferrer'},
   v.thumbnail?h('img.loc-vid-thumb',{src:v.thumbnail,alt:v.title||label}):dv('loc-vid-thumb',isIg?igIcon(22):ytIcon(22)),
   dv('loc-vid-meta',str(v.title||v.url),v.title?dv('loc-vid-url',v.url):null)
  )))
 ],[{l:'Edit',fn:()=>{openLocFormDlg(loc,false)}},{l:'Close',c:'bp'}]);
}
function locVidBtns(loc,showAtt=true){
 const attCnt=(loc.assets||[]).filter(a=>a.type!=='image').length,hasAtt=attCnt>0;
 return dv('loc-vid-col',
  ...[['instagram','Instagram',igIcon],['youtube','YouTube',ytIcon]].map(([key,lbl,ico])=>{
   const list=loc[key]||[],has=list.length>0;
   return h('button',{type:'button',className:'btn bsm loc-vid-btn'+(has?'':' is-empty'),disabled:!has,'aria-label':has?`View ${lbl} videos (${list.length})`:`No ${lbl} videos`,title:has?`${lbl} (${list.length} video${list.length===1?'':'s'})`:`No ${lbl} videos`,on:has?{click:()=>openLocVideosDlg(loc,key)}:{}},ico(15),has?h('span.loc-att-cnt',String(list.length)):null);
  }),
  showAtt?h('button',{type:'button',className:'btn bsm loc-vid-btn'+(hasAtt?'':' is-empty'),disabled:!hasAtt,'aria-label':hasAtt?`${attCnt} attachment${attCnt===1?'':'s'}`:'No attachments',title:hasAtt?`${attCnt} attachment${attCnt===1?'':'s'}`:'No attachments',on:hasAtt?{click:()=>openLocAssetsDlg(loc)}:{}},docIcon(15),hasAtt?h('span.loc-att-cnt',String(attCnt)):null):null
 );
}
function openLocAssetsDlg(loc){
 if(!loc)return;
 const imgs=loc.assets.filter(a=>a.type==='image'),notes=loc.assets.filter(a=>a.type!=='image'),tags=loc.tags||[],cnt=loc.assets.length+(tags.length?1:0);
 const vBtns=locVidBtns(loc,false);vBtns.style.alignSelf='start';vBtns.style.justifySelf='start';
 dlg(`${loc.name} — Assets (${cnt})`,[
  rw(bdg(loc.minutes+'m'),loc.open&&loc.close?bdg(`${loc.open}–${loc.close}`,'info'):null,loc.outdoor?bdg('Outdoor','ok'):null,loc.dogFriendly?bdg('Dog Friendly','accent'):null,loc.booking?bdg('Booking','warn'):null,FIN(loc.lat)?h('span.sm.mn.mu',`${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`):null),
  (loc.notes||notes.length)?dv('sub.st',{style:{gap:'.45rem'}},
   str('Description'),
   loc.notes?h('p.sm.m0',loc.notes):null,
   ...notes.map((n,i)=>dv('st',{style:{gap:'.2rem',paddingTop:(loc.notes||i>0)?'.45rem':'0',borderTop:(loc.notes||i>0)?'1px solid var(--d-border)':'none'}},rb(str(n.name),bdg(n.type,'info')),h('p.sm.m0',n.body)))
  ):null,
  imgs.length?dv('loc-grid',...imgs.map(a=>dv('loc-thumb',h('img',{src:a.dataUrl,alt:a.name,on:{click:()=>openImgLightbox(loc,a.id)}}),dv('sm',{style:{padding:'.3rem .4rem'}},dv('ct',{style:{fontSize:'.76rem'}},a.name),a.caption?dv('sm.mu',a.caption):null))),vBtns):rb(pmu('No image assets.'),vBtns),
  tags.length?dv('sub.st',{style:{gap:'.25rem'}},rb(str('Tags'),bdg('tags','info')),rw(...tags.map(t=>bdg('#'+t,'muted')))):null
 ],[{l:'Edit',fn:()=>{openLocFormDlg(loc,false)}},{l:'Close',c:'bp'}],true);
}
function addLocToItinDlg(loc){
 const t=ST.trip();
 if(!t||!t.days.length)return tst('Select or create an active trip with days first.');
 const u=un(),dayS=sel(t.days.map((d,i)=>[String(i),`Day ${i+1}: ${fD(d.date,u)}`]),'0',()=>{}),tmIn=h('input',{type:'time',value:loc.open||'09:00'});
 dlg(`Add "${loc.name}" to ${t.name}`,[
  g2(fld('Day',dayS),fld('Time',tmIn)),
  h('p.sm.mu','Copies hours, coordinates, duration, flags, and links this location\'s assets.')
 ],[{l:'Cancel'},{l:'Add Stop',c:'bp',fn:()=>{
  const d=t.days[+dayS.value]||t.days[0],sm=pHM(tmIn.value);
  d.stops.push(SC.sStop({name:loc.name,block:sm!==null?blkForMin(sm):'morning',startMin:sm,minutes:loc.minutes,lat:loc.lat,lng:loc.lng,open:loc.open,close:loc.close,closedDates:loc.closedDates,booking:loc.booking,outdoor:loc.outdoor,dogFriendly:loc.dogFriendly,locationId:loc.id}));
  tst(`Added "${loc.name}" to Day ${(+dayS.value)+1}${sm!==null?` at ${fT(sm,u)}`:''}.`);go();
 }}]);
}
function doImportLocs(txt){
 let p;try{p=SC.parseLoc(txt)}catch(_){return tst('Import failed: invalid or oversized JSON (50 MB max).')}
 const raw=Array.isArray(p)?p:Array.isArray(p?.locations)?p.locations:Array.isArray(p?.data?.locations)?p.data.locations:null;
 if(!raw)return tst('Import failed: expected locations array.');
 const slice=raw.slice(0,500);
 const locs=slice.map(x=>SC.sLoc(x));
 const imgCnt=locs.reduce((s,l)=>s+l.assets.filter(a=>a.type==='image').length,0);
 const vidCnt=locs.reduce((s,l)=>s+l.instagram.length+l.youtube.length,0);
 const legacyCnt=slice.filter(x=>x&&typeof x==='object'&&!('instagram' in x)&&!('Instagram' in x)&&!('youtube' in x)&&!('youTube' in x)&&!('YouTube' in x)).length;
 dlg('Import Locations DB',[
  h('p',`Validated ${locs.length} location(s) with ${imgCnt} base64 image(s)${vidCnt?` and ${vidCnt} video link(s)`:''}.`),
  legacyCnt?h('p.sm.mu',`${legacyCnt} historic location record(s) without Instagram/YouTube fields will be migrated automatically.`):null,
  h('p.sm.mu','Merge with existing locations or replace the local database.')
 ],[
  {l:'Cancel'},
  {l:'Merge',fn:async()=>{const n=await LDB.merge(locs);tst(`Merged ${n} location(s).`);render()}},
  {l:'Replace All',c:'bdg-btn',fn:async()=>{const n=await LDB.replace(locs);tst(`Restored ${n} location(s).`);render()}}
 ]);
}
function locForm(loc,isNew,onClose=null){
 const d=loc?SC.sLoc(loc):SC.sLoc({name:'',category:'landmark',minutes:60,assets:[]});
 const assets=d.assets.slice(),igVids=d.instagram.slice(),ytVids=d.youtube.slice();
 const nm=ti('e.g. Red Rocks Amphitheatre',d.name,120,true),ct=sel(LOC_CATS.map(c=>[c,cap(c)]),d.category,()=>{}),stS=h('select',h('option',{value:''},'None / Unassigned'),...RF.states.map(s=>h('option',{value:s.code,selected:d.stateCode===s.code},`${s.code} — ${s.name}`)));
 const cy=ti('City / Area',d.city,120),mn=ni(d.minutes,5,720,5),op=h('input',{type:'time',value:d.open}),cl=h('input',{type:'time',value:d.close}),cd=ti('Mon, 2026-12-25',d.closedDates,120);
 const la=ni(FIN(d.lat)?d.lat:'',-90,90,.0001,'39.6654'),ln=ni(FIN(d.lng)?d.lng:'',-180,180,.0001,'-105.2057'),tg=ti('sunset, trail, parking',d.tags.join(', '),200);
 const bo=cbx(d.booking),ou=cbx(d.outdoor),df=cbx(d.dogFriendly),nt=h('textarea',{value:d.notes,placeholder:'Address, parking tips, offline notes…',maxLength:'4000'});
 const optC=cbx(true),aGrid=dv('st');
 const drawAssets=()=>{
  clr(aGrid);
  const imgs=assets.filter(a=>a.type==='image'),docs=assets.filter(a=>a.type!=='image');
  if(!assets.length){aGrid.appendChild(pmu('No assets yet. Upload multiple images, paste a base64 image, or add a text/doc asset.'));return}
  if(imgs.length){
   aGrid.appendChild(dv('loc-grid',...imgs.map(a=>{
    const gi=assets.indexOf(a),ii=imgs.indexOf(a);
    return dv('loc-thumb',
     h('img',{src:a.dataUrl,alt:a.name,title:'Click to preview',on:{click:()=>openImgLightbox({name:cln(nm.value,120)||d.name||'Preview',assets},a.id)}}),
     dv('st',{style:{padding:'.32rem',gap:'.25rem'}},
      dv('rb',h('span.sm',{style:{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:'.72rem'}},a.name),bdg(fmtBytes(a.size||0),'muted',{fontSize:'.62rem'})),
      h('input',{type:'text',value:a.caption||'',placeholder:'Caption…',maxLength:'400',style:{minHeight:'26px',fontSize:'.72rem',padding:'.15rem .3rem'},on:{change:e=>{a.caption=sBody(e.target.value,400)}}}),
      rw(
       ii>0?btn('←',()=>{const pi=assets.indexOf(imgs[ii-1]);[assets[pi],assets[gi]]=[assets[gi],assets[pi]];drawAssets()},'bgh bsm',{'aria-label':'Move left'}):null,
       ii<imgs.length-1?btn('→',()=>{const ni2=assets.indexOf(imgs[ii+1]);[assets[ni2],assets[gi]]=[assets[gi],assets[ni2]];drawAssets()},'bgh bsm',{'aria-label':'Move right'}):null,
       btn('×',()=>{assets.splice(gi,1);drawAssets()},'bgh bsm',{'aria-label':'Remove '+a.name})
      )
     )
    );
   })));
  }
  for(const a of docs){
   const gi=assets.indexOf(a);
   aGrid.appendChild(dv('sub.rb',dv('f1',rw(str(a.name),bdg(a.type,'info')),h('p.sm.mu.m0',a.body)),xb(()=>{assets.splice(gi,1);drawAssets()},a.name)));
  }
 };
 drawAssets();
 const addFiles=async files=>{
  const list=Array.from(files||[]).filter(f=>f.type?.startsWith('image/'));
  if(!list.length)return tst('Select valid image files (PNG, JPEG, WebP, GIF).');
  let added=0,errs=0;
  for(const f of list){
   if(assets.length>=60){tst('Reached 60-asset limit per location.');break}
   try{
    const img=await readImgFile(f,optC.checked);
    const s=SC.sAsset({type:'image',...img});
    if(s){assets.push(s);added++}else errs++;
   }catch(_){errs++}
  }
  drawAssets();
  if(added)tst(`Added ${added} base64 image(s)${errs?` (${errs} skipped)`:''}.`);else if(errs)tst('Could not add selected image(s).');
 };
 const fIn=h('input',{type:'file',accept:'image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp',multiple:true,style:{display:'none'},on:{change:e=>{addFiles(e.target.files);e.target.value=''}}});
 const drop=dv('loc-drop',h('strong.sm','+ Drop multiple images here or click to browse'),h('div.sm.mu','Stored offline as Base64 data URLs in IndexedDB'),fIn);
 on(drop,'click',e=>{if(e.target!==fIn)fIn.click()});
 on(drop,'dragover',e=>{e.preventDefault();drop.classList.add('over')});
 on(drop,'dragleave',()=>drop.classList.remove('over'));
 on(drop,'drop',e=>{e.preventDefault();drop.classList.remove('over');addFiles(e.dataTransfer?.files)});
 const nNm=ti('Asset title (e.g. Parking info)','',120),nTp=sel([['note','Note'],['doc','Document']],'note',()=>{}),nBd=h('textarea',{placeholder:'Asset text / reference details…',maxLength:'4000',style:{minHeight:'48px'}});
 const vList=dv('st');
 let pendingThumb='';
 const vPl=sel([['instagram','Instagram'],['youtube','YouTube']],'instagram',()=>{});
 const vUrl=ti('https://www.instagram.com/reel/... or https://youtube.com/...','',600);
 const vTt=ti('Optional video title','',140);
 const vThStat=h('span.sm.mu','No thumbnail selected');
 const vThIn=h('input',{type:'file',accept:'image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp',style:{display:'none'},on:{change:async e=>{
  const f=e.target.files?.[0];e.target.value='';if(!f)return;
  try{const img=await readImgFile(f,true);pendingThumb=img.dataUrl;vThStat.textContent=`Thumbnail ready (${fmtBytes(img.size)})`}catch(_){tst('Could not read thumbnail image.')}
 }}});
 const pickVidThumb=(vid)=>{
  const ti2=h('input',{type:'file',accept:'image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp',style:{display:'none'},on:{change:async e=>{
   const f=e.target.files?.[0];ti2.remove();if(!f)return;
   try{const img=await readImgFile(f,true);vid.thumbnail=img.dataUrl;drawVideos();tst('Updated video thumbnail.')}catch(_){tst('Could not read thumbnail image.')}
  }}});
  document.body.appendChild(ti2);ti2.click();
 };
 const drawVideos=()=>{
  clr(vList);
  const all=[...igVids.map((v,i)=>({p:'instagram',lbl:'Instagram',ico:igIcon,arr:igVids,i,v})),...ytVids.map((v,i)=>({p:'youtube',lbl:'YouTube',ico:ytIcon,arr:ytVids,i,v}))];
  if(!all.length){vList.appendChild(pmu('No Instagram or YouTube videos linked yet.'));return}
  for(const item of all){
   const v=item.v;
   vList.appendChild(dv('sub.rb',
    rw(
     v.thumbnail?h('img',{src:v.thumbnail,alt:v.title||item.lbl,style:{width:'48px',height:'32px',objectFit:'cover',border:'1px solid var(--d-border)',flexShrink:'0'}}):dv('',{style:{width:'48px',height:'32px',border:'1px solid var(--d-border)',display:'flex',alignItems:'center',justifyContent:'center',color:'var(--d-muted)',flexShrink:'0'}},item.ico(16)),
     dv('f1',{style:{minWidth:'0'}},rw(item.ico(13),bdg(item.lbl,'info'),str(v.title||v.url)),v.title?dv('loc-vid-url',v.url):null)
    ),
    rw(
     btn('Thumb',()=>pickVidThumb(v),'bsm'),
     xb(()=>{item.arr.splice(item.i,1);drawVideos()},v.title||item.lbl)
    )
   ));
  }
 };
 drawVideos();
 const cancel=()=>{ui.newLoc=false;ui.edLocId=null;if(onClose)onClose();else render()};
 return frm(onClose?'st':'card.st',async()=>{
  const name=cln(nm.value,120);if(!name){tst('Enter a location name.');return nm.focus()}
  const saved=await LDB.put({id:isNew?uid('loc'):d.id,name,category:ct.value,stateCode:stS.value,city:cln(cy.value,120),minutes:+mn.value,open:op.value,close:cl.value,closedDates:cd.value,lat:la.value===''?null:+la.value,lng:ln.value===''?null:+ln.value,tags:tg.value.split(',').map(x=>cln(x,40)).filter(Boolean),booking:bo.checked,outdoor:ou.checked,dogFriendly:df.checked,notes:nt.value,assets,instagram:igVids,youtube:ytVids,createdAt:d.createdAt});
  ui.newLoc=false;ui.edLocId=null;if(onClose)onClose();tst(`Saved "${saved.name}" (${saved.assets.filter(a=>a.type==='image').length} image(s)).`);
  const sx=window.scrollX,sy=window.scrollY;render();window.scrollTo({left:sx,top:sy,behavior:'instant'});
 },
  rb(h('h3',isNew?'New Location & Assets':`Edit Location — ${d.name}`),btn('Cancel',cancel,'bsm')),
  g3(fld('Location Name',nm),fld('Category',ct),fld('Region / State',stS),fld('City / Area',cy),fld('Duration (min)',mn),fld('Tags (comma-separated)',tg)),
  g4(fld('Opens',op),fld('Closes',cl),fld('Lat',la),fld('Lng',ln)),
  g2(fld('Closed Weekdays / Dates',cd),fld('Notes',nt)),
  rw(h('label.cki',bo,'Booking required'),h('label.cki',ou,'Outdoor'),h('label.cki',df,'Dog friendly')),
  dv('sub.st',
   rb(h('h4.m0','Location Assets (Multiple Base64 Images & Notes)'),rw(
    h('label.cki',optC,'Optimize >250 KB photos'),
    btn('+ Paste Base64 Image',()=>{
     const pNm=ti('Image name','',120),pDu=h('textarea',{placeholder:'data:image/png;base64,...',style:{minHeight:'72px'}}),pCp=ti('Optional caption','',400);
     dlg('Paste Base64 Image',[fld('Name',pNm),fld('Base64 Data URL',pDu),fld('Caption',pCp)],[{l:'Cancel'},{l:'Add Image',c:'bp',fn:()=>{
      const a=SC.sAsset({type:'image',name:pNm.value||'Pasted Image',dataUrl:pDu.value,caption:pCp.value});
      if(!a){tst('Invalid base64 image data URL (PNG/JPEG/WebP/GIF/AVIF/BMP, <= 6 MB).');return false}
      assets.push(a);drawAssets();tst('Added base64 image.');
     }}]);
    },'bsm')
   )),
   drop,
   aGrid,
   dv('st',{style:{borderTop:'1.5px solid var(--d-border)',paddingTop:'.5rem'}},
    h('span.kl.mu','Add Text / Reference Asset'),
    rw(dv('f1',nNm),h('div',{style:{width:'120px'}},nTp),btn('+ Add Asset',()=>{const a=SC.sAsset({type:nTp.value,name:nNm.value,body:nBd.value});if(!a)return tst('Enter asset title or text.');assets.push(a);nNm.value='';nBd.value='';drawAssets()},'bsm')),
    nBd
   )
  ),
  dv('sub.st',
   rb(h('h4.m0','Social Videos (Instagram & YouTube)'),h('span.sm.mu','Thumbnails stored as Base64 in JSON')),
   g2(fld('Platform',vPl),fld('Video Title (optional)',vTt)),
   fld('Video URL',vUrl),
   rw(
    vThIn,
    btn('Upload Thumbnail',()=>vThIn.click(),'bsm'),
    btn('Paste Base64 Thumb',()=>{
     const pDu=h('textarea',{placeholder:'data:image/png;base64,...',style:{minHeight:'72px'}});
     dlg('Paste Base64 Thumbnail',[fld('Base64 Data URL',pDu)],[{l:'Cancel'},{l:'Set Thumbnail',c:'bp',fn:()=>{
      const du=pDu.value.trim();
      if(!du||du.length>MAX_IMG_B64||!IMG_DATA_RE.test(du)){tst('Invalid base64 image data URL.');return false}
      pendingThumb=du;vThStat.textContent='Base64 thumbnail ready';
     }}]);
    },'bsm'),
    vThStat,
    btn('+ Add Video',async()=>{
     const plat=vPl.value==='youtube'?'youtube':'instagram',targetArr=plat==='youtube'?ytVids:igVids;
     if(targetArr.length>=30)return tst(`Reached 30-video limit for ${plat}.`);
     const url=SC.sUrl(vUrl.value);
     if(!url)return tst('Enter a valid http(s) video URL.');
     let thumb=pendingThumb;
     const vid=SC.sVideo({title:vTt.value,url,thumbnail:thumb});
     if(!vid)return tst('Invalid video link.');
     targetArr.push(vid);vUrl.value='';vTt.value='';pendingThumb='';vThStat.textContent='No thumbnail selected';drawVideos();
    },'bsm bp')
   ),
   vList
  ),
  rw(h('button.btn.bp',{type:'submit'},isNew?'Save Location':'Save Changes'),btn('Cancel',cancel))
 );
}
function openLocFormDlg(loc,isNew=false){
 const d=$('loc-dialog');if(!d)return;
 clr(d);
 const close=()=>{if(d.open)d.close();clr(d)};
 d.appendChild(locForm(loc,isNew,close));
 if(!d.open)d.showModal();
}
// Hotel for a given trip day + distance/direction from it
function hotelForDay(t,date){
 if(!t||!date)return null;
 const nrm=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const findLoc=(name,addr,locId)=>{
  const bn=nrm(name),ba=nrm(addr).split(' ').slice(0,3).join(' ');
  let hit=locId?LDB.get(locId):null;
  if(hit&&(!FIN(hit.lat)||!FIN(hit.lng)))hit=null;
  if(!hit&&bn)hit=LOCS.find(l=>FIN(l.lat)&&FIN(l.lng)&&l.category==='lodging'&&(nrm(l.name).includes(bn)||bn.includes(nrm(l.name))));
  if(!hit&&(bn||ba))hit=LOCS.find(l=>FIN(l.lat)&&FIN(l.lng)&&(nrm(l.name)===bn||(nrm(l.name).length>=5&&(bn.includes(nrm(l.name))||nrm(l.name).includes(bn)))||(ba.length>=5&&nrm(l.city).includes(ba))));
  if(!hit&&bn){
   for(const d of(t.days||[])){
    hit=(d.stops||[]).find(s=>FIN(s.lat)&&FIN(s.lng)&&(nrm(s.name).includes(bn)||bn.includes(nrm(s.name))));
    if(hit)break;
   }
  }
  return hit;
 };
 const day=(t.days||[]).find(d=>d.date===date);
 if(day?.lodging){
  const hit=findLoc(day.lodging,day.lodgingAddr,day.lodgingLocId);
  return{name:day.lodging,address:day.lodgingAddr||hit?.city||'',locId:hit?.id||day.lodgingLocId||'',lat:hit?.lat,lng:hit?.lng,ok:!!hit,source:'day'};
 }
 const all=(t.bookings||[]).filter(b=>b.category==='lodging');
 const bk=all.filter(b=>b.date).sort((a,b)=>a.date.localeCompare(b.date));
 let cur=null;
 for(let i=0;i<bk.length;i++){
  const b=bk[i],nx=bk[i+1],nn=(String(b.notes||'').match(/(\d+)\s*night/i)||[])[1];
  if(nx){
   let end=nx.date;
   if(nn&&aD(b.date,+nn)<end)end=aD(b.date,+nn);
   if(b.date<=date&&date<end){cur=b;break}
  }else{
   const end=nn?aD(b.date,+nn):t.end;
   if(b.date<=date&&date<=end){cur=b;break}
  }
 }
 if(!cur)cur=all.find(b=>!b.date)||null;
 if(!cur)return null;
 const hit=findLoc(cur.name,cur.address,'');
 return{name:cur.name,address:cur.address||hit?.city||'',locId:hit?.id||'',lat:hit?.lat,lng:hit?.lng,ok:!!hit,source:'booking'};
}
function dayLodging(t,day){
 if(!t||!day)return null;
 if(day.lodging){
  const loc=day.lodgingLocId?LDB.get(day.lodgingLocId):LOCS.find(l=>l.name.toLowerCase()===day.lodging.toLowerCase());
  return{name:day.lodging,address:day.lodgingAddr||loc?.city||'',locationId:day.lodgingLocId||loc?.id||'',source:'day'};
 }
 const h=hotelForDay(t,day.date);
 return h?{name:h.name,address:h.address||'',locationId:h.locId||'',source:'booking'}:null;
}
function locDayFor(t,loc){
 if(!t||!loc)return null;
 const nm=String(loc.name||'').toLowerCase();
 for(let i=0;i<(t.days||[]).length;i++){
  const d=t.days[i];
  if((d.stops||[]).some(s=>s.locationId===loc.id||(nm&&String(s.name||'').toLowerCase()===nm)))return{dayIndex:i,date:d.date};
 }
 return null;
}
function distDir(h,l,u){
 if(!h||!h.ok||!FIN(l.lat)||!FIN(l.lng))return '';
 const km=RL.hav(h.lat,h.lng,l.lat,l.lng),r=M.PI/180,y=M.sin((l.lng-h.lng)*r)*M.cos(l.lat*r),x=M.cos(h.lat*r)*M.sin(l.lat*r)-M.sin(h.lat*r)*M.cos(l.lat*r)*M.cos((l.lng-h.lng)*r),b=(M.atan2(y,x)/r+360)%360;
 const idx=M.round(b/45)%8,dirs=['N','NE','E','SE','S','SW','W','NW'],arrows=['↑','↗','→','↘','↓','↙','←','↖'];
 if(km<0.05)return `Booked hotel (${h.name})`;
 const d=im(u)?(km/KM_MI):km,unit=im(u)?'mi':'km';
 return `${arrows[idx]} ${d<10?d.toFixed(1):M.round(d)} ${unit} ${dirs[idx]} of ${h.name}`;
}
function renderLocs(m){
 const st=LDB.stats();
 const fIn=h('input',{type:'file',accept:'.json,application/json',style:{display:'none'},on:{change:e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>MAX_LOC_JSON){tst('Rejected: > 50 MB limit.');e.target.value='';return}const r=new FileReader();r.onload=()=>doImportLocs(String(r.result||''));r.onerror=()=>tst('Read failed.');r.readAsText(f);e.target.value=''}}});
 const lPop=h('div.menu-pop',{role:'menu',hidden:true});
 const lTrg=btn('⋮',e=>{e.stopPropagation();const open=lPop.hidden;closeMenus(open?lPop:null);lPop.hidden=!open;lTrg.setAttribute('aria-expanded',String(open))},'bsm',{'aria-label':'Locations actions','aria-haspopup':'menu','aria-expanded':'false'});
 lPop.append(
  h('button.menu-item',{type:'button',role:'menuitem',on:{click:async()=>{closeMenus();const n=await LDB.merge(smpLocs());tst(`Added ${n} sample location(s) with base64 images.`);render()}}},'Load Samples'),
  h('button.menu-item',{type:'button',role:'menuitem',disabled:!LOCS.length,on:{click:()=>{closeMenus();dl(J.stringify({schema:1,locations:LOCS},null,2),SC.fname('rc-travel-locations-'+tdy(),'json'),'application/json');tst('Exported locations DB.')}}},'Export JSON'),
  h('button.menu-item',{type:'button',role:'menuitem',on:{click:()=>{closeMenus();fIn.click()}}},'Import JSON')
 );
 m.appendChild(sh('Locations Database',`${st.count} locations · ${st.images} base64 images · ${fmtBytes(st.bytes)}.`,rw(
  btn('+ New Location',()=>{openLocFormDlg(null,true)},'bp'),
  dv('menu-wrap',lTrg,lPop),
  fIn
 )));
 if(ldbErr)m.appendChild(h('div.bn.bn-w.bn0',{role:'alert'},ldbErr));
 if(!ldbReady){m.appendChild(sec('Loading Local Database…',pmu('Opening IndexedDB…')));return}
 const qIn=ti('Search name, city, tags, notes…',ui.locQ,100);
 const regs=[...new Set(LOCS.map(l=>l.stateCode).filter(Boolean))].sort();
 const lt=ST.trip(),uu0=un();
 if(lt&&ui.locDay!=='auto'&&ui.locDay!==''&&!(lt.days||[]).some(d=>d.date===ui.locDay))ui.locDay='auto';
 const dSel=lt?sel([['auto','Stay day: Auto (by schedule / Day 1)'],['','Stay day: Off'],...(lt.days||[]).map((d,i)=>{const dh=hotelForDay(lt,d.date);return[d.date,`Day ${i+1} (${fD(d.date,uu0)})${dh?' — '+dh.name:''}`]})],ui.locDay,v=>{ui.locDay=v;drawList()}):null;
 const rSel=sel([['all','All Regions'],...regs.map(c=>[c,`${c} — ${RF.sm[c]?.name||c}`])],ui.locReg,v=>{ui.locReg=v;drawList()});
 m.appendChild(dv('card.st',rw(dv('f1',qIn),h('div',{style:{width:'220px'}},rSel),dSel?h('div',{style:{width:'220px'}},dSel):null),chp([['all',`All (${LOCS.length})`],...LOC_CATS.map(c=>[c,`${cap(c)} (${LOCS.filter(l=>l.category===c).length})`])],ui.locCat,c=>{ui.locCat=c;render()})));
 const listWrap=dv('st');m.appendChild(listWrap);
 const drawList=()=>{
  clr(listWrap);
  const q=ui.locQ.trim().toLowerCase();
  const vis=LOCS.filter(l=>(ui.locCat==='all'||l.category===ui.locCat)&&(ui.locReg==='all'||l.stateCode===ui.locReg)&&(!q||[l.name,l.city,l.notes,l.stateCode,...l.tags,...(l.instagram||[]).map(v=>v.title),...(l.youtube||[]).map(v=>v.title)].join(' ').toLowerCase().includes(q)));
  if(!vis.length){
   listWrap.appendChild(sec(LOCS.length?'No matching locations':'Locations Database is Empty',h('p.mu',LOCS.length?'Try clearing your search or category filter.':'Add saved places with multiple base64 photos, trail maps, hours, and offline notes — then insert them into any trip itinerary.'),!LOCS.length?rw(btn('+ New Location',()=>{openLocFormDlg(null,true)},'bp'),btn('Load Sample Locations',async()=>{await LDB.merge(smpLocs());tst('Loaded sample locations.');render()})):null));
   return;
  }
  const isAuto=ui.locDay==='auto',hot=lt&&ui.locDay?(isAuto?hotelForDay(lt,lt.days?.[0]?.date||lt.start):hotelForDay(lt,ui.locDay)):null,uu=un();
  if(lt&&ui.locDay){
   if(!isAuto&&!hot)listWrap.appendChild(h('div.bn.bn-w.bn0',{role:'status'},'No lodging booking covers that day. Add one under Bookings.'));
   else if(hot&&!hot.ok)listWrap.appendChild(h('div.bn.bn-w.bn0',{role:'status'},`Can't place "${hot.name}" on the map: add it as a Locations entry (category Lodging) with coordinates.`));
  }
  listWrap.appendChild(g2(...vis.map(l=>{
   const imgs=l.assets.filter(a=>a.type==='image'),addr=[l.city,l.stateCode&&RF.sm[l.stateCode]?.name].filter(Boolean).join(' · '),addrCopy=[l.city,l.stateCode&&RF.sm[l.stateCode]?.name].filter(Boolean).join(', ');
   const sched=lt&&isAuto?locDayFor(lt,l):null,hotL=isAuto?(sched?hotelForDay(lt,sched.date):hot):hot,dd=distDir(hotL,l,uu),lbl=dd?(sched?`Day ${sched.dayIndex+1} · ${dd}`:dd):'';
   return h('article.card.st',
    rb(h('div',h('h3',l.name),addr?h('div.sm.mu',{style:{display:'flex',alignItems:'center',gap:'.35rem',flexWrap:'wrap'}},h('span',addr),h('button',{type:'button','aria-label':'Copy address',title:`Copy ${addrCopy}`,style:{border:'0',background:'transparent',boxShadow:'none',padding:'2px',minHeight:'0',color:'var(--d-text)',display:'inline-flex',alignItems:'center',justifyContent:'center',flexShrink:'0',cursor:'pointer'},on:{click:()=>copyTxt(addrCopy)}},copyIcon())):dv('sm.mu','No region set')),rw(bdg(cap(l.category),'accent'),bdg(`${imgs.length} img${imgs.length===1?'':'s'}`,imgs.length?'ok':'muted'))),
    dv('loc-body',
     imgs.length?dv('loc-strip',...imgs.slice(0,5).map(a=>h('img',{src:a.dataUrl,alt:a.name,title:a.name,on:{click:()=>openImgLightbox(l,a.id)}})),imgs.length>5?bdg(`+${imgs.length-5} more`,'info'):null):null,
     locVidBtns(l),
     lbl?h('div.sm.mn',{style:{fontWeight:'700'}},lbl):null,
     l.notes?h('p.sm.loc-desc',l.notes.length>180?l.notes.slice(0,180)+'…':l.notes):null
    ),
    pwB([l.name,l.notes,...l.assets.map(a=>(a.name||'')+' '+(a.caption||a.body||''))]),
    rw(
     btn('View',()=>openLocAssetsDlg(l),'bsm'),
     btn('Edit',()=>{openLocFormDlg(l,false)},'bsm bp'),
     ST.trip()?btn('+ To Plan',()=>addLocToItinDlg(l),'bsm'):null,
     btn('Delete',()=>cf('Delete Location',`Delete "${l.name}" and its ${l.assets.length} asset(s)?`,'Delete',async()=>{await LDB.del(l.id);tst('Deleted location.');render()}),'bsm bdg-btn')
    )
   );
  })));
 };
 on(qIn,'input',()=>{ui.locQ=qIn.value;drawList()});
 drawList();
}

// Documents
function renderDocs(m){
 const t=ndT(m);if(!t)return;
 const tr=S.traveler,mcCfg=mc(t),idF=RL.evalID(tr,t);
 tr.ins=tr.ins||{provider:'',plan:'',phone:'',notes:''};
 const pw=pwB([tr.healthNote,tr.ins.provider,tr.ins.plan,tr.ins.notes,...tr.meds.map(x=>x.name+' '+x.note),...t.needs.map(x=>x.type+' '+x.note),...t.docs.map(x=>x.name)]);
 const nT=ti('Permit / reservation','',60),nN=ti('Note','',200),mN=ti('Medication','',100),mD=ti('Supply Note','',160);
 const insP=ti('Provider / Carrier',tr.ins.provider,100),insPl=ti('Plan / Group',tr.ins.plan,100),insPh=ti('Member Services Phone',tr.ins.phone,40);
 const insN=h('textarea',{value:tr.ins.notes,placeholder:'Policy notes, urgent care, out-of-network info…',on:{change:e=>{tr.ins.notes=sBody(e.target.value,600);go()}}});
 const hN=h('textarea',{value:tr.healthNote,placeholder:'Allergies, vaccines, pharmacy…',on:{change:e=>{tr.healthNote=sBody(e.target.value,600);go()}}});
 const coAll=[...t.docs.filter(d=>d.carryOn).map(d=>d.name),...tr.meds.filter(x=>x.carryOn).map(x=>'Med: '+x.name),...t.packing.filter(p=>p.carryOnOnly).map(p=>p.name)];
 const addTripDoc=(type,note)=>{
  const ttl=cln(type,100),nt=cln(note,200),body=sBody(note||'',2000);
  if(!ttl)return;
  t.needs.push({id:uid('nd'),type:cln(type,60),note:nt,done:false});
  const ex=t.notes.find(x=>x.title===ttl);
  if(ex)ex.body=body;else t.notes.push({id:uid('nt'),title:ttl,body});
  tst('Added to trip documentation.');go();
 };
 const hnTabs=[
  ['meds','Medication',pillIcon(16)],
  ['ins','Insurance Notes',dollarIcon(16)],
  ['notes','Health Notes',docIcon(16)]
 ];
 const hnBody=dv('st');
 if(ui.hnTab==='ins'){
  on(insP,'change',e=>{tr.ins.provider=cln(e.target.value,100);go()});
  on(insPl,'change',e=>{tr.ins.plan=cln(e.target.value,100);go()});
  on(insPh,'change',e=>{tr.ins.phone=cln(e.target.value,40);go()});
  hnBody.append(
   str('Insurance Notes'),
   g2(fld('Provider / Carrier',insP),fld('Plan / Group',insPl)),
   fld('Member Services Phone',insPh),
   fld('Insurance Notes',insN),
   rw(btn('+ Add to Trip Docs',()=>{
    const parts=[tr.ins.provider&&`Provider: ${tr.ins.provider}`,tr.ins.plan&&`Plan: ${tr.ins.plan}`,tr.ins.phone&&`Phone: ${tr.ins.phone}`,tr.ins.notes].filter(Boolean);
    if(!parts.length)return tst('Enter insurance details first.');
    addTripDoc('Health Insurance',parts.join(' · '));
   },'bp bsm'))
  );
 }else if(ui.hnTab==='notes'){
  hnBody.append(
   fld('Health Notes',hN),
   rw(btn('+ Add to Trip Docs',()=>{
    if(!tr.healthNote.trim())return tst('Enter health notes first.');
    addTripDoc('Health Notes',tr.healthNote);
   },'bp bsm'))
  );
 }else{
  hnBody.append(
   frm('row',()=>{const v=cln(mN.value,100);if(v){tr.meds.push({id:uid('med'),name:v,note:cln(mD.value,160),carryOn:true});go()}},dv('f1',mN),dv('f1',mD),sb('+ Add')),
   h('p.sm.mu.m0','Keep prescriptions in labeled containers'),
   ...(tr.meds.map(x=>dv('ci',dv('f1',rw(str(x.name),x.carryOn?bdg(mcCfg.bag,'accent'):null),x.note?dv('sm.mu',x.note):null),btn('+ Trip Doc',()=>addTripDoc('Medication: '+x.name,x.note||'Keep in labeled container'),'bsm'),xb(()=>{tr.meds=rm(tr.meds,x.id);go()},x.name))))
  );
 }
 apn(m,pw,
  crd(rb(h('h3','ID Documents'),bdg('Metadata Only — No ID Numbers','info')),
   g2(fld('Primary ID Type',sel([['drivers-license',"US Driver's License"],['state-id','US State ID'],['passport','Passport Book'],['passport-card','Passport Card'],['military-dhs','Military / DHS ID']],tr.idType,v=>{tr.idType=v;go()})),fld('ID Expiry Date',inp('date',tr.idExpiry,v=>{tr.idExpiry=isYMD(v)?v:'';go()}))),
   rw(t.transport==='fly'?chk(tr.realId,'REAL ID compliant (star-marked)',v=>{tr.realId=v;go()}):null,chk(tr.hasPassport,'Carrying valid Passport Book',v=>{tr.hasPassport=v;go()})),
   ...(idF.length?idF.map(f=>fi(f.sev,str(f.t),pm(f.why))):[dv('fi.ok',str('ID check passed'),pm(`Valid through ${t.end} for ${mcCfg.l}.`))])),
  sec('Trip Document Requirements',frm('row',()=>{const v=cln(nT.value,60);if(v){t.needs.push({id:uid('nd'),type:v,note:cln(nN.value,200),done:false});go()}},dv('f1',nT),dv('f1',nN),sb('+ Add')),
   ...t.needs.map(n=>h('div',{className:'ci'+(n.done?' done':'')},cb(n.done,n.type,v=>{n.done=v;go()}),dv('f1',dv('ct',n.type),n.note?dv('sm.mu',n.note):null),xb(()=>{t.needs=rm(t.needs,n.id);go()},n.type)))),
  g2(
   sec('Health Notes',h('div.hn-tabs',{role:'tablist','aria-label':'Health Notes Sections'},...hnTabs.map(([id,lbl,ico])=>h('button',{type:'button',role:'tab',className:'hn-tab'+(ui.hnTab===id?' act':''),'aria-label':lbl,title:lbl,'aria-selected':String(ui.hnTab===id),on:{click:()=>{ui.hnTab=id;render()}}},ico))),hnBody),
   sec(`${mcCfg.ess} (${coAll.length})`,h('p.sm.mu',mcCfg.essDesc),rw(...coAll.map(x=>bdg(x,'info'))),rw(btn(`Manage in Packing →`,()=>goTab('packing'),'bsm'),btn(`Check Coverage in Money →`,()=>goTab('money'),'bsm')))
  )
 );
}

// Money
function ckr(t,c,dueF=false){
 const td=tdy(),due=aD(t.start,c.dueOffsetDays||0),ov=!c.done&&dD(td,due)<0,u=un();
 return h('div',{className:`ci${c.done?' done':''}${ov?' ov':c.critical?' cr':''}`},cb(c.done,c.title,v=>{c.done=v;go()}),dv('f1',dv('ct',c.title),dv('row.sm.mt1',c.critical?bdg('Critical','warn'):null,dueF?h('span.mn.mu',`Due ${fD(due,u)} (T${c.dueOffsetDays>=0?'+':''}${c.dueOffsetDays}d)`):null,ov?bdg(`${dD(due,td)}d overdue`,'danger'):null)),xb(()=>{t.checklist=rm(t.checklist,c.id);go()},c.title));
}
function renderMoney(m){
 const t=ndT(m);if(!t)return;
 const u=un(),mCfg=mc(t),days=M.max(1,(dD(t.start,t.end)||0)+1),sp=RL.moneySplit(t.money,days,t.party),cov=RL.coverage(t),gs=RL.gas(t.drive,t.party),cIn=ti('Card nickname (NO numbers)','',80),cRl=sel([['primary','Primary'],['backup','Backup'],['debit','Debit']],'primary',()=>{}),ctys=RL.countries(t),intl=RL.isIntl(t);
 const itinKm=t.days.reduce((sum,d)=>sum+RL.routeKm(d.stops),0);
 apn(m,sh('Money, Coverage & Driving Cost',`Budget cash/card calculator, ${mCfg.l} coverage advisor & gas estimator.`),pwB(S.traveler.cards.map(c=>c.label)),
  intl?dv('bn.bn-i.bn0',str('International Currency Note: '),[ctys.includes('CA')&&'Canada uses CAD (C$)',ctys.includes('MX')&&'Mexico uses MXN (MX$ — carry small cash for markets & tolls)'].filter(Boolean).join(' · ')+'. Use a no-FTF card and always pay in local currency (decline Dynamic Currency Conversion).'):null,
  g2(
   sec('Cash / Card Split (USD)',g3(fld('Daily/Person ($)',inp('number',t.money.dailyBudget,v=>{t.money.dailyBudget=clamp(v,0,1e5,0);go()},{min:'0',step:'10'})),fld('Cash (%)',inp('number',t.money.cashPct,v=>{t.money.cashPct=rC(v,0,100,15);go()},{min:'0',max:'100',step:'5'})),fld('Prepaid ($)',inp('number',t.money.prepaidCost,v=>{t.money.prepaidCost=clamp(v,0,5e5,0);go()},{min:'0',step:'50'}))),
    g4(kpi(`Total (${days}d×${t.party})`,U.usd(sp.tot)),kpi(`Card (${100-t.money.cashPct}%)`,U.usd(sp.card)),kpi(`Cash (${t.money.cashPct}%)`,U.usd(sp.cash)),kpi('Cash/Day',U.usd(sp.cashDay)))),
   sec('Rule-Based Coverage Advisor',chk(t.money.healthInNetwork,'Health plan in-network at destination',v=>{t.money.healthInNetwork=v;go()}),chk(t.money.rentalCar,'Renting a car on this trip',v=>{t.money.rentalCar=v;go()}),
    t.money.rentalCar?h('div.row',{style:{paddingLeft:'1.3rem'}},chk(t.money.ownAutoCoversRental,'Own auto covers rentals',v=>{t.money.ownAutoCoversRental=v;go()}),chk(t.money.cardHasCDW,'Card includes CDW',v=>{t.money.cardHasCDW=v;go()})):null,
    ...cov.map(n=>fi(n.sev,str(n.t),pm(n.why))))
  ),
  g2(
   crd(rb(h('h3',t.transport==='drive'?'Driving Gas-Cost Estimator (Primary Mode)':'Rental / Local Driving Gas Estimator'),rw(itinKm>0?btn('Sync From Itinerary',()=>{t.drive.km=M.round(itinKm);tst('Synced '+U.fD(t.drive.km,u)+' from Itinerary');go()},'bsm'):null,t.states.length>=2?btn('Estimate From Destinations',()=>{let km=0;for(let i=1;i<t.states.length;i++){const a=RF.sm[t.states[i-1]],b=RF.sm[t.states[i]];if(a&&b)km+=RL.hav(a.lat,a.lng,b.lat,b.lng)*1.22}t.drive.km=M.round(km);tst('Estimated '+U.fD(t.drive.km,u));go()},'bsm'):null)),
    g3(fld(`Distance (${im(u)?'mi':'km'})`,inp('number',M.round(U.dTo(t.drive.km,u)),v=>{t.drive.km=clamp(U.dFrom(+v,u),0,5e4,0);go()},{min:'0',step:'10'})),fld(`Economy (${im(u)?'mpg':'L/100km'})`,inp('number',U.eTo(t.drive.kmPerL,u).toFixed(1),v=>{t.drive.kmPerL=clamp(U.eFrom(+v,u),1,100,11.9);go()},{min:'1',step:'0.5'})),fld(`Price ($/${im(u)?'gal':'L'})`,inp('number',U.pTo(t.drive.pricePerL,u).toFixed(2),v=>{t.drive.pricePerL=clamp(U.pFrom(+v,u),0,20,.95);go()},{min:'0',step:'0.05'}))),
    g4(kpi('Fuel',U.fmtF(gs.L,u)),kpi('Gas Cost',U.usd2(gs.cost)),kpi('Per Person',U.usd2(gs.perP)),kpi(`Per ${im(u)?'Mi':'km'}`,U.usd2(im(u)?gs.perKm*KM_MI:gs.perKm)))),
   sec('Payment Prep & Card Nicknames',...t.checklist.filter(c=>c.category==='money').map(c=>ckr(t,c)),
    frm('row',()=>{const l=cln(cIn.value,80);if(l){S.traveler.cards.push({id:uid('crd'),label:l,role:cRl.value});go()}},dv('f1',cIn),h('div',{style:{width:'105px'}},cRl),sb('+ Card')),
    ...S.traveler.cards.map(c=>dv('rb.sub',h('span',str(c.label),' ',bdg(c.role)),xb(()=>{S.traveler.cards=rm(S.traveler.cards,c.id);go()},c.label))))
  )
 );
}

// Packing
function renderPack(m){
 const t=ndT(m);if(!t)return;
 const u=un(),mCfg=mc(t),lq=RL.liquids(t.packing,t.transport),dn=t.packing.filter(p=>p.packed).length,pct=t.packing.length?M.round(dn/t.packing.length*100):0;
 const regen=rst=>{const gen=RL.genPack(t);if(rst){t.packing=gen;tst(`Generated ${gen.length} items.`)}else{const ex=new Set(t.packing.map(p=>p.name.toLowerCase()));let n=0;for(const g of gen)if(!ex.has(g.name.toLowerCase())){t.packing.push(g);n++}tst(n?`Added ${n} item(s).`:'Suggestions already present.')}go()};
 const pNm=ti('Item name','',100,true),pQt=ni(1,1,99),pCt=sel(['clothing','toiletries','tech','essentials','driving','organization','gear'].map(c=>[c,cap(c)]),'essentials',()=>{}),pBg=sel([[CO,mCfg.bag],['checked',mCfg.altBag]],CO,()=>{}),pVl=ni('',0,null,im(u)?.1:5,'0'),pCo=cbx(0);
 const pCats=['clothing','toiletries','essentials','tech','driving','gear','organization'];
 const statusFlts=[['all',`All (${t.packing.length})`],['unpacked','Unpacked'],['liquids','Liquids'],[CO,mCfg.bag]];
 const catSel=sel([['all','All Categories'],...pCats.map(c=>[c,`${cap(c)} (${t.packing.filter(p=>p.category===c).length})`])],ui.packCat,v=>{ui.packCat=v;render()},{'aria-label':'Filter by category',style:{width:'auto',minWidth:'170px'}});
 const list=t.packing.filter(p=>(ui.pf==='all'?true:ui.pf==='unpacked'?!p.packed:ui.pf==='liquids'?p.ml>0:ui.pf===CO?(p.bag!=='checked'||p.carryOnOnly):true)&&(ui.packCat==='all'||p.category===ui.packCat));
 const bgCard=t.transport==='fly'
  ?crd(rb(h('h3','TSA 3-1-1 Carry-On Liquids'),bdg(lq.over.length||lq.overQt?'Violation':'TSA OK',lq.over.length||lq.overQt?'danger':'ok')),rb(h('span.sm',`${mCfg.bag}: ${U.fmtV(lq.coMl,u)} / ${im(u)?'32.0 fl oz':'946 ml'}`),h('span.sm.mu',`${mCfg.altBag}: ${U.fmtV(lq.ckMl,u)}`)),prog(M.round(lq.coMl/RL.QT_ML*100),lq.overQt?'danger':lq.over.length?'warn':'ok'),lq.over.length?h('div.sm',{style:{color:'var(--dg)',fontWeight:'600'}},`Over ${im(u)?'3.4 fl oz':'100 ml'}: ${lq.over.map(x=>`${x.name} (${U.fmtV(x.ml,u)})`).join(', ')}.`):dv('sm.mu',`Limit: ${im(u)?'3.4 fl oz (100 ml)':'100 ml (3.4 fl oz)'} per item in 1-quart clear bag.`))
  :crd(rb(h('h3',`${mCfg.bag} & ${mCfg.altBag} Loadout`),bdg(t.transport==='drive'?'No TSA Limits':'Rail Luggage', 'info')),rb(h('span.sm',`${mCfg.bag}: ${t.packing.filter(p=>p.bag!=='checked'||p.carryOnOnly).length} items`),h('span.sm.mu',`${mCfg.altBag}: ${t.packing.filter(p=>p.bag==='checked'&&!p.carryOnOnly).length} items`)),dv('sm.mu',`${mCfg.essDesc} Liquids (${U.fmtV(lq.coMl+lq.ckMl,u)}) have no TSA 3-1-1 restriction when ${t.transport==='drive'?'driving':'traveling by rail'}.`),rw(btn('Documents Essentials →',()=>goTab('documents'),'bsm'),btn('Tech Gear →',()=>goTab('tech'),'bsm')));
 m.append(
  sh(mCfg.packTitle,`${U.fmtT(t.climate.lowC,u)}–${U.fmtT(t.climate.highC,u)}, ${t.climate.rainPct}% rain, ${t.laundry?'laundry (5d cap)':'no laundry'}, ${mCfg.l}.`,rw(btn('Merge Suggestions',()=>regen(false),'bp bsm'),btn('Reset List',()=>cf('Reset Packing List','Replace with freshly generated items?','Reset',()=>regen(true)),'bsm'))),
  g2(
   crd(rb(h('h3','Packing Progress'),h('strong.mn',`${dn}/${t.packing.length} (${pct}%)`)),prog(pct,pct===100?'ok':''),dv('sm.mu',mCfg.packTip)),
   bgCard
  ),
  frm('card.st',()=>{const nm=cln(pNm.value,100);if(!nm)return;const v=+pVl.value||0;t.packing.push({id:uid('pk'),name:nm,qty:rC(pQt.value,1,99,1),category:pCt.value,carryOnOnly:pCo.checked,bag:pCo.checked?CO:pBg.value,ml:v>0?clamp(U.vFrom(v,u),0,5000,0):0,packed:false,generated:false});go()},
   h('h3','Add Custom Item / Liquid'),g4(fld('Name',pNm),fld('Category',pCt),fld(`Liquid (${im(u)?'fl oz':'ml'})`,pVl),fld('Qty & Bag',h('div.row',{style:{flexWrap:'nowrap'}},h('div',{style:{width:'62px'}},pQt),dv('f1',pBg)))),rb(h('label.cki',pCo,mCfg.bagNote),sb('+ Add Item'))),
  dv('rb.mb',chp(statusFlts,ui.pf,f=>{ui.pf=f;render()}),catSel),
  crd(...(list.length?list.map(p=>{const ov=t.transport==='fly'&&p.ml>RL.TSA_ML&&p.bag!=='checked',bLbl=p.bag==='checked'?mCfg.altBag:mCfg.bag;return h('div',{className:`ci${p.packed?' done':''}${ov?' ov':''}`},cb(p.packed,p.name,v=>{p.packed=v;go()}),dv('f1',rw(h('span.ct',`${p.name}${p.qty>1?` ×${p.qty}`:''}`),bdg(p.category),p.carryOnOnly?bdg(mCfg.bag,'info'):null,p.ml>0?bdg(`${U.fmtV(p.ml,u)} · ${bLbl}`,ov?'danger':'ok'):null)),p.ml>0&&!p.carryOnOnly?btn(p.bag==='checked'?`→ ${mCfg.bag}`:`→ ${mCfg.altBag}`,()=>{p.bag=p.bag==='checked'?CO:'checked';go()},'bsm'):null,xb(()=>{t.packing=rm(t.packing,p.id);go()},p.name))}):[pmu('No items match.')]))
 );
}

// Tech
function renderTech(m){
 const t=ndT(m);if(!t)return;
 const mCfg=mc(t),gr=t.checklist.filter(c=>c.category==='tech'),of=t.checklist.filter(c=>c.category==='offline'),od=of.filter(c=>c.done).length,pct=of.length?M.round(od/of.length*100):100;
 const add=(cat,v)=>{t.checklist.push({id:uid('ck'),category:cat,title:v,dueOffsetDays:-1,done:false,critical:false});go()};
 m.append(sh('Tech & Offline Readiness','US, Canada & Mexico use 120V Type A/B outlets (note: older Mexico outlets may be 2-prong ungrounded). Prepare offline maps, roaming/eSIM & batteries.'),
  dv('bn.bn-i.bn0',str(mCfg.techTitle),mCfg.techDesc),
  g2(crd(rb(h('h3','Offline-Prep Checklist'),h('strong.mn',`${od}/${of.length} (${pct}%)`)),prog(pct,pct===100?'ok':''),abr('Add offline download',v=>add('offline',v)),...of.map(c=>ckr(t,c))),sec('Chargers, Power & Gear',abr('Add tech item',v=>add('tech',v)),...gr.map(c=>ckr(t,c)))));
}

// Local
function renderLocal(m){
 const t=ndT(m);if(!t)return;
 const mCfg=mc(t),stRows=t.states.map(c=>RF.sm[c]).filter(Boolean);
 apn(m,sh('Local Logistics & Home Prep',`Starter cards & pre-departure home security checks for ${mCfg.l}.`,btn('Insert Starter Templates',()=>{const s=new Set(t.notes.map(n=>n.title.toLowerCase())),tpls=[...RF.lTpls,...(RF.modeTpls[t.transport]||RF.modeTpls.fly)];for(const c of RL.countries(t))for(const x of(RF.intlTpls[c]||[]))tpls.push(x);let n=0;for(const[title,body]of tpls)if(!s.has(title.toLowerCase())){t.notes.push({id:uid('nt'),title,body});n++}tst(n?`Inserted ${n} template(s).`:'Templates already present.');go()},'bsm')),
  t.transport==='drive'?crd(rb(h('h3','Destination Driving Advisories'),btn('Gas Estimator →',()=>goTab('money'),'bsm')),...stRows.map(s=>dv('sub.rb',h('span.sm',str(`${s.name}: `),s.drive),bdg(s.tax)))):null,
  pwB(t.notes.map(n=>n.title+' '+n.body)));
 const nt=ti('Note title'),nb=h('textarea',{placeholder:'Local details…',maxLength:'2000'});
 m.appendChild(g2(
  h('section.st',frm('card.st',()=>{const v=cln(nt.value,100);if(v){t.notes.push({id:uid('nt'),title:v,body:sBody(nb.value,2000)});go()}},h('h3','Add Logistics Card'),nt,nb,rw(sb('+ Add Card'))),...t.notes.map(n=>h('article.card.st',rb(h('h4',n.title),btn('Delete',()=>{t.notes=rm(t.notes,n.id);go()},'bgh bsm')),h('textarea',{value:n.body,on:{change:e=>{n.body=sBody(e.target.value,2000);go()}}})))),
  crd({style:{alignSelf:'start'}},h('h3','Home Prep Checklist'),abr('Add home-prep task',v=>{t.checklist.push({id:uid('ck'),category:'local',title:v,dueOffsetDays:0,done:false,critical:false});go()}),...t.checklist.filter(c=>c.category==='local').map(c=>ckr(t,c,true)))
 ));
}

// Itinerary
function stopDlg(t,day,st,defBlock='morning',defStartMin=null){
 const ed=!!st,s=st||{name:'',block:defBlock,startMin:defStartMin,minutes:60,lat:'',lng:'',open:'',close:'',closedDates:'',booking:false,outdoor:false,dogFriendly:false,transitMin:'',locationId:''};
 let locId=s.locationId||'';
 const initHM=FIN(s.startMin)?minToHM(s.startMin):(FIN(defStartMin)?minToHM(defStartMin):'');
 const nm=ti('Stop name',s.name,120,true),bk=sel(RF.blks.map(b=>[b.id,b.l]),s.block,()=>{}),stT=h('input',{type:'time',step:'1800',value:initHM}),mn=ni(s.minutes||60,5,720,5),tr=ni(s.transitMin??'',0,600,null,'Auto'),op=h('input',{type:'time',value:s.open||''}),cl=h('input',{type:'time',value:s.close||''}),cd=ti('Mon, Tue, 2026-12-25',s.closedDates||'',120),la=ni(FIN(s.lat)?s.lat:'',-90,90,.0001,'39.7392'),ln=ni(FIN(s.lng)?s.lng:'',-180,180,.0001,'-104.9903'),bo=cbx(s.booking),ou=cbx(s.outdoor),df=cbx(s.dogFriendly);
 const locPick=(()=>{
  if(!LOCS.length)return null;
  const initL=locId?LDB.get(locId):null;
  const lIn=h('input',{type:'text',autocomplete:'off',role:'combobox','aria-autocomplete':'list','aria-expanded':'false',placeholder:'Search for location...',value:initL?`${initL.name}${initL.city?' ('+initL.city+')':''}`:'',maxLength:'120'});
  const lDd=h('div.map-dd',{role:'listbox',hidden:true});
  let picked=!!initL,act=-1,matches=[];
  const close=()=>{lDd.hidden=true;act=-1;lIn.setAttribute('aria-expanded','false')};
  const syncAct=()=>{const bs=lDd.querySelectorAll('.map-dd-item');bs.forEach((b,i)=>b.classList.toggle('act',i===act));if(act>=0&&bs[act])bs[act].scrollIntoView({block:'nearest'})};
  const applyLoc=l=>{
   if(!l){locId='';lIn.value='';picked=false;close();return}
   locId=l.id;lIn.value=`${l.name}${l.city?' ('+l.city+')':''}`;picked=true;close();
   nm.value=l.name;mn.value=String(l.minutes||60);op.value=l.open||'';cl.value=l.close||'';cd.value=l.closedDates||'';
   la.value=FIN(l.lat)?String(l.lat):'';ln.value=FIN(l.lng)?String(l.lng):'';
   bo.checked=!!l.booking;ou.checked=!!l.outdoor;df.checked=!!l.dogFriendly;
  };
  const drawDD=()=>{
   const q=lIn.value.trim().toLowerCase();
   matches=(q?LOCS.filter(l=>[l.name,l.city,l.stateCode,...l.tags].join(' ').toLowerCase().includes(q)):LOCS).slice(0,40);
   clr(lDd);act=-1;
   if(!q)lDd.appendChild(h('button.map-dd-item',{type:'button',role:'option',on:{mousedown:e=>{e.preventDefault();applyLoc(null)}}},h('span','— Custom / Manual —')));
   if(!matches.length){lDd.appendChild(dv('map-dd-empty','No matching locations.'))}
   else matches.forEach(l=>lDd.appendChild(h('button.map-dd-item',{type:'button',role:'option',on:{mousedown:e=>{e.preventDefault();applyLoc(l)}}},h('span',{style:{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}},l.name),l.city?h('span.map-dd-sub',l.city):null)));
   lDd.hidden=false;lIn.setAttribute('aria-expanded','true');
  };
  const open=()=>{if(picked){lIn.value='';picked=false}drawDD()};
  on(lIn,'click',open);
  on(lIn,'input',()=>{picked=false;if(!lIn.value.trim())locId='';drawDD()});
  on(lIn,'blur',()=>setTimeout(close,120));
  on(lIn,'keydown',e=>{
   const bs=lDd.querySelectorAll('.map-dd-item');
   if(e.key==='ArrowDown'){e.preventDefault();if(lDd.hidden)drawDD();else if(bs.length){act=(act+1)%bs.length;syncAct()}}
   else if(e.key==='ArrowUp'){e.preventDefault();if(!lDd.hidden&&bs.length){act=(act-1+bs.length)%bs.length;syncAct()}}
   else if(e.key==='Enter'&&!lDd.hidden&&act>=0&&bs[act]){e.preventDefault();bs[act].dispatchEvent(new MouseEvent('mousedown'))}
   else if(e.key==='Escape'&&!lDd.hidden){e.preventDefault();e.stopPropagation();close()}
  });
  return fld('Search for location...',dv('map-jump',lIn,lDd));
 })();
 dlg(`${ed?'Edit':'Add'} Stop — ${day.date}`,[locPick,g2(fld('Name',nm),fld('Block',bk),fld('Start Time',stT),fld('Duration (m)',mn),fld('Transit (m)',tr),fld('Opens',op),fld('Closes',cl),fld('Lat',la),fld('Lng',ln)),fld('Closed Weekdays / Dates',cd),rw(h('label.cki',bo,'Booking required'),h('label.cki',ou,'Outdoor (daylight check)'),h('label.cki',df,'Dog friendly'))],[{l:'Cancel'},{l:ed?'Save':'Add',c:'bp',fn:()=>{const name=cln(nm.value,120);if(!name){tst('Enter stop name.');return false}const sm=pHM(stT.value);const c=SC.sStop({id:ed?st.id:uid('st'),name,block:sm!==null?blkForMin(sm):bk.value,startMin:sm,minutes:+mn.value,transitMin:tr.value===''?null:+tr.value,open:op.value,close:cl.value,closedDates:cd.value,lat:la.value===''?null:+la.value,lng:ln.value===''?null:+ln.value,booking:bo.checked,outdoor:ou.checked,dogFriendly:df.checked,locationId:locId});if(ed){const i=day.stops.findIndex(x=>x.id===st.id);if(i>=0)day.stops[i]=c}else day.stops.push(c);go()}}]);
}
function lodgingDlg(t,day,di){
 const u=un(),opts=[['','— Custom / Select saved lodging —']],cands=[];
 const seen=new Set();
 for(const b of(t.bookings||[])){
  if(b.category!=='lodging'||!b.name)continue;
  const k=b.name.toLowerCase();if(seen.has(k))continue;seen.add(k);
  const idx=cands.length;cands.push({name:b.name,address:b.address||'',locId:''});
  opts.push([String(idx),`Booking: ${b.name}${b.address?' ('+b.address+')':''}`]);
 }
 for(const l of LOCS){
  if(l.category!=='lodging')continue;
  const k=l.name.toLowerCase();if(seen.has(k))continue;seen.add(k);
  const idx=cands.length;cands.push({name:l.name,address:l.city||'',locId:l.id});
  opts.push([String(idx),`Location: ${l.name}${l.city?' ('+l.city+')':''}`]);
 }
 for(const d of(t.days||[])){
  if(!d.lodging)continue;
  const k=d.lodging.toLowerCase();if(seen.has(k))continue;seen.add(k);
  const idx=cands.length;cands.push({name:d.lodging,address:d.lodgingAddr||'',locId:d.lodgingLocId||''});
  opts.push([String(idx),`Trip stay: ${d.lodging}${d.lodgingAddr?' ('+d.lodgingAddr+')':''}`]);
 }
 let locId=day.lodgingLocId||'';
 const cur=dayLodging(t,day);
 const nm=ti('e.g. Pinnacle Hotel at the Pier',day.lodging||cur?.name||'',120),ad=ti('Street address or neighborhood',day.lodgingAddr||cur?.address||'',200),allC=cbx(false);
 const pickS=opts.length>1?fld('Quick Pick (Bookings / Saved Lodging)',sel(opts,'',v=>{
  if(v==='')return;
  const c=cands[+v];if(!c)return;
  nm.value=c.name;ad.value=c.address;locId=c.locId||'';
 })):null;
 dlg(`Night ${di+1} Lodging — ${fD(day.date,u)}`,[
  pickS,
  fld('Hotel / Lodging Name',nm),
  fld('Address / Area',ad),
  rw(h('label.cki',allC,'Apply to all nights of this trip'))
 ],[
  {l:'Cancel'},
  ...(day.lodging?[{l:'Clear',c:'bdg-btn',fn:()=>{day.lodging='';day.lodgingAddr='';day.lodgingLocId='';tst(`Cleared Day ${di+1} lodging override.`);go()}}]:[]),
  {l:'Save Lodging',c:'bp',fn:()=>{
   const name=cln(nm.value,120);if(!name){tst('Enter a lodging name.');return false}
   const addr=cln(ad.value,200);
   const list=allC.checked?(t.days||[]):[day];
   for(const d of list){d.lodging=name;d.lodgingAddr=addr;d.lodgingLocId=locId}
   tst(allC.checked?`Saved "${name}" for all ${list.length} nights.`:`Saved lodging for Night ${di+1}.`);
   go();
  }}
 ]);
}
function buildPlannerHourlyGrid(t,u,s0,td){
 if(!t.days.length)return crd(pmu('No days in this trip.'));
 if(ui.itinDay!=='all'&&!t.days[+ui.itinDay])ui.itinDay='all';
 const CAL_START=360,CAL_END=1380,SLOT_MIN=30,SLOT_H=22,SLOTS=(CAL_END-CAL_START)/SLOT_MIN;
 const blkOrd=O.fromEntries(RF.blks.map((b,i)=>[b.id,i]));
 const blkDef={morning:480,afternoon:720,evening:1050};
 const resolveDayEvs=day=>{
  const cur={morning:480,afternoon:720,evening:1050};
  const list=day.stops.map((s,oi)=>{
   let start;
   if(FIN(s.startMin))start=s.startMin;
   else{const b=s.block in blkDef?s.block:'morning';start=cur[b];cur[b]+=M.max(30,M.ceil((s.minutes||60)/30)*30)}
   const dur=M.max(30,s.minutes||60);
   return{s,oi,start,end:start+dur};
  }).sort((a,b)=>a.start-b.start||(b.end-b.start)-(a.end-a.start)||a.oi-b.oi);
  for(let i=0;i<list.length;){
   let j=i+1,maxE=list[i].end;
   while(j<list.length&&list[j].start<maxE){maxE=M.max(maxE,list[j].end);j++}
   const cols=[];
   for(let k=i;k<j;k++){
    let placed=-1;
    for(let c=0;c<cols.length;c++)if(cols[c]<=list[k].start){placed=c;cols[c]=list[k].end;break}
    if(placed<0){placed=cols.length;cols.push(list[k].end)}
    list[k].colIdx=placed;
   }
   for(let k=i;k<j;k++)list[k].colTotal=cols.length;
   i=j;
  }
  return list;
 };
 const entries=ui.itinDay==='all'?t.days.map((day,di)=>({day,di})):[{day:t.days[+ui.itinDay],di:+ui.itinDay}];
 let dragEv=null,vscroll=null;
 const grid=dv('wk-grid');
 const colMinW=entries.length===1?320:185;
 grid.style.gridTemplateColumns=`56px repeat(${entries.length},minmax(${colMinW}px,1fr))`;
 grid.style.minWidth=`${56+entries.length*colMinW}px`;
 const moveEv=(stop,fromDay,toDay,targetMin)=>{
  if(vscroll)ui.itinScroll=vscroll.scrollTop;
  if(fromDay!==toDay){fromDay.stops=rm(fromDay.stops,stop.id);toDay.stops.push(stop)}
  stop.startMin=targetMin;stop.block=blkForMin(targetMin);
  toDay.stops.sort((a,b)=>(FIN(a.startMin)?a.startMin:blkDef[a.block]??9999)-(FIN(b.startMin)?b.startMin:blkDef[b.block]??9999)||(blkOrd[a.block]??9)-(blkOrd[b.block]??9));
  go();
 };
 grid.appendChild(dv('wk-hdr-cell.wk-hdr-corner','30m'));
 const warns=[];
 const colsInfo=entries.map(({day,di})=>{
  const p=pYMD(day.date),dw=dow(day.date),dowLbl=dw>=0?DAYS[dw]:'',dtLbl=p?`${MONS[p.m-1]} ${p.d}`:day.date;
  const an=RL.dayAn(day,t,s0),km=RL.routeKm(day.stops),cc=day.stops.filter(s=>FIN(s.lat)&&FIN(s.lng)).length,isToday=day.date===td;
  for(const w of an.w)warns.push({di,w});
  const tip=[an.sun&&!an.sun.polar?`Sun ${fT(an.sun.sr,u)}–${fT(an.sun.ss,u)}`:null,...an.hol.map(x=>x.name),...an.cls.map(x=>'Closed: '+x.name)].filter(Boolean).join(' · ');
  grid.appendChild(h('div',{className:'wk-hdr-cell in-trip',title:tip},
   h('div',{style:{minWidth:'0'}},
    dv('wk-dow',`Day ${di+1}${dowLbl?' · '+dowLbl:''}`),
    dv('wk-dt',dtLbl),
    dv('sm.mu',{style:{fontSize:'.62rem',lineHeight:'1.15',marginTop:'1px'}},`${day.stops.length} · ${an.pMin}m${km>0?' · '+U.fD(km,u):''}`)
   ),
   rw(
    isToday?bdg('Today','ok'):null,
    an.hol.length?bdg('Hol','warn'):null,
    an.cls.length?bdg('Cls','danger'):null,
    cc>=3?btn('⚡',e=>{e.preventDefault();e.stopPropagation();if(vscroll)ui.itinScroll=vscroll.scrollTop;const r=RL.optRoute(day.stops);day.stops=r.ordered;tst(r.changed?`Saved ~${U.fD(M.max(0,r.before-r.after),u)}`:'Already optimal.');go()},'bgh bsm',{title:`Optimize Day ${di+1} route`,'aria-label':`Optimize Day ${di+1} route`,style:{padding:'.04rem .26rem',minHeight:'18px',fontSize:'.7rem'}}):null,
    btn('+',e=>{e.preventDefault();e.stopPropagation();if(vscroll)ui.itinScroll=vscroll.scrollTop;stopDlg(t,day,null)},'bgh bsm',{title:`Add stop on Day ${di+1}`,'aria-label':`Add stop on ${day.date}`,style:{padding:'.04rem .26rem',minHeight:'18px',fontSize:'.72rem'}})
   )
  ));
  return{day,di,an};
 });
 grid.appendChild(h('div',{className:'wk-stay-row',style:{position:'sticky',left:'0',zIndex:'10',justifyContent:'center',fontFamily:'var(--d-font-mono)',fontSize:'.56rem',fontWeight:'700',textTransform:'uppercase',color:'var(--d-muted)'}},'Stay'));
 for(const info of colsInfo){
  const dl=dayLodging(t,info.day);
  grid.appendChild(dv('wk-stay-row',
   h('button',{type:'button',className:'wk-stay-btn'+(dl?'':' empty'),title:dl?`${dl.name}${dl.address?' · '+dl.address:''} (${dl.source==='booking'?'from Bookings':'night stay'}) — Click to change`:`Set lodging for Night ${info.di+1}`,on:{click:e=>{e.preventDefault();e.stopPropagation();if(vscroll)ui.itinScroll=vscroll.scrollTop;lodgingDlg(t,info.day,info.di)}}},dl?`🏨 ${dl.name}`:'+ Set lodging')
  ));
 }
 const timeCol=dv('wk-time-col');
 for(let si=0;si<SLOTS;si++){
  const min=CAL_START+si*SLOT_MIN,isHalf=min%60!==0;
  timeCol.appendChild(dv('wk-time-lbl'+(isHalf?'.half':''),isHalf?':30':fT(min,u).replace(':00','')));
 }
 grid.appendChild(timeCol);
 for(const info of colsInfo){
  const col=dv('wk-col.in-trip'),day=info.day;
  for(let si=0;si<SLOTS;si++){
   const min=CAL_START+si*SLOT_MIN,isHalf=min%60!==0,isBlk=min===720||min===1050,tLbl=fT(min,u);
   const slot=h('div',{className:'wk-slot'+(isHalf?' half':'')+(isBlk?' blk-sep':''),'data-t':tLbl,title:`Click to add at ${tLbl} on Day ${info.di+1}`,on:{
    dragover:e=>{if(!dragEv)return;e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move';slot.classList.add('drag-over')},
    dragleave:()=>slot.classList.remove('drag-over'),
    drop:e=>{e.preventDefault();slot.classList.remove('drag-over');grid.classList.remove('wk-dragging');if(dragEv)moveEv(dragEv.stop,dragEv.fromDay,day,min);dragEv=null},
    click:()=>{if(vscroll)ui.itinScroll=vscroll.scrollTop;stopDlg(t,day,null,blkForMin(min),min)}
   }});
   col.appendChild(slot);
  }
  const layer=dv('wk-ev-layer'),evs=resolveDayEvs(day);
  for(const ev of evs){
   const s=ev.s,dispS=M.max(CAL_START,M.min(CAL_END-SLOT_MIN,ev.start));
   const topPx=((dispS-CAL_START)/SLOT_MIN)*SLOT_H;
   const hPx=M.max(SLOT_H,((ev.end-ev.start)/SLOT_MIN)*SLOT_H)-2;
   const isShort=(ev.end-ev.start)<=30;
   const wPct=100/ev.colTotal,lPct=ev.colIdx*wPct;
   const loc=s.locationId?LDB.get(s.locationId):LOCS.find(l=>l.name.toLowerCase()===s.name.toLowerCase());
   const tags=[];
   if(hPx>=42){
    if(s.booking)tags.push(bdg('Booking','warn'));
    if(s.outdoor)tags.push(bdg('Outdoor','ok'));
    if(s.dogFriendly)tags.push(bdg('Dog','accent'));
    if(s.transitMin!=null)tags.push(bdg(`+${s.transitMin}m`,'muted'));
    if(loc&&loc.assets.length)tags.push(bdg(`Assets (${loc.assets.length})`,'info'));
   }
   const delBtn=h('button',{type:'button',className:'wk-ev-del',title:`Remove ${s.name}`,'aria-label':`Remove ${s.name}`,on:{click:e=>{e.stopPropagation();if(vscroll)ui.itinScroll=vscroll.scrollTop;day.stops=rm(day.stops,s.id);go()}}},'×');
   const evCard=h('div',{
    role:'button',
    tabindex:'0',
    draggable:'true',
    className:'wk-ev-abs blk-'+s.block+(isShort?' is-short':''),
    title:`${s.name} · ${fT(ev.start,u)}–${fT(ev.end,u)} (${s.minutes}m)${s.open&&s.close?` · Open ${s.open}–${s.close}`:''}${s.closedDates?` · Closed: ${s.closedDates}`:''} — Drag to move or click to edit`,
    style:{top:topPx+'px',height:hPx+'px',left:lPct+'%',width:`calc(${wPct}% - 2px)`},
    on:{
     click:e=>{e.stopPropagation();if(vscroll)ui.itinScroll=vscroll.scrollTop;stopDlg(t,day,s)},
     keydown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();if(vscroll)ui.itinScroll=vscroll.scrollTop;stopDlg(t,day,s)}},
     dragstart:e=>{
      e.stopPropagation();dragEv={stop:s,fromDay:day};evCard.classList.add('dragging');
      if(e.dataTransfer){e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',s.id)}catch(_){}}
      requestAnimationFrame(()=>grid.classList.add('wk-dragging'));
     },
     dragend:()=>{
      dragEv=null;evCard.classList.remove('dragging');grid.classList.remove('wk-dragging');
      grid.querySelectorAll('.wk-slot.drag-over').forEach(x=>x.classList.remove('drag-over'));
     }
    }
   },
    ...(isShort
     ?[dv('wk-ev-name',s.name),delBtn]
     :[dv('wk-ev-top',h('span',`${fT(ev.start,u)}–${fT(ev.end,u)} (${s.minutes}m)`),delBtn),dv('wk-ev-name',s.name+(s.open&&s.close?` · ${s.open}–${s.close}`:'')),tags.length?dv('wk-ev-tags',...tags):null])
   );
   layer.appendChild(evCard);
  }
  col.appendChild(layer);
  grid.appendChild(col);
 }
 vscroll=dv('wk-vscroll.itin-vscroll',grid);
 on(vscroll,'scroll',()=>{ui.itinScroll=vscroll.scrollTop});
 requestAnimationFrame(()=>{vscroll.scrollTop=ui.itinScroll!=null?ui.itinScroll:((450-CAL_START)/SLOT_MIN)*SLOT_H});
 const dayChips=chp([['all',`All Days (${t.days.length})`],...t.days.map((d,i)=>[String(i),`Day ${i+1} (${fD(d.date,u)})`])],ui.itinDay,v=>{if(vscroll)ui.itinScroll=vscroll.scrollTop;ui.itinDay=v;render()});
 return crd(
  rb(h('div',h('h3.m0','Day-by-Day Hourly Schedule'),h('span.sm.mu','30-minute time slots · Morning / Afternoon / Evening color-coded')),dayChips),
  warns.length?dv('st',{style:{gap:'.28rem'}},...warns.slice(0,6).map(x=>h('div',{className:'fi '+x.w.sev,style:{padding:'.32rem .55rem',fontSize:'.78rem'}},`Day ${x.di+1}: ${x.w.text}`))):null,
  vscroll,
  dv('sm.mu',{style:{fontSize:'.68rem'}},'Hour-by-hour schedule (30-min slots) · Drag stops across days & times · Click any slot to add · Click a stop to edit')
 );
}
function renderItin(m){
 const t=ndT(m);if(!t)return;
 const u=un(),mCfg=mc(t),s0=RF.sm[t.states[0]]||RF.states[0],tz=RL.tzShifts(t.states,t.start),pc=RF.paces[t.pace]||RF.paces.balanced;
 const viewSeg=h('div.seg',{role:'group','aria-label':'Itinerary view mode'},
  h('button',{type:'button','aria-pressed':String(ui.itinView!=='blocks'),on:{click:()=>{if(ui.itinView==='blocks'){ui.itinView='hourly';render()}}}},'Hourly'),
  h('button',{type:'button','aria-pressed':String(ui.itinView==='blocks'),on:{click:()=>{if(ui.itinView!=='blocks'){ui.itinView='blocks';render()}}}},'Blocks')
 );
 apn(m,sh('Itinerary Planner',`Pace: ${pc.l} (<= ${pc.ms} stops/${pc.mm}m) · Mode: ${mCfg.l} · Sun & public holidays offline for ${s0.name}.`,rw(viewSeg,btn('Export .ics',()=>{dl(RL.buildICS(t),SC.fname(t.name,'ics'),'text/calendar');tst('Exported .ics')},'bsm'))),tz.shifts.length?dv('bn.bn-i.bn0',str('Time-Zone Shift: '),tz.shifts.join(' · ')):null);
 if(t.days.length){
  const tm=aD(tdy(),1);let di=t.days.findIndex(d=>d.date===tm);if(di<0)di=0;
  const idx=ui.nbI!=null&&t.days[ui.nbI]?ui.nbI:di,day=t.days[idx],an=RL.dayAn(day,t,s0),bks=day.stops.filter(s=>s.booking),co=t.packing.filter(p=>p.carryOnOnly&&!p.packed);
  m.appendChild(crd({style:{borderColor:'var(--ac)'}},rb(h('div',h('h3','Night-Before Briefing'),h('span.sm.mu',mCfg.itinSub)),sel(t.days.map((d,i)=>[String(i),`Day ${i+1}: ${fD(d.date,u)}`]),String(idx),v=>{ui.nbI=+v;render()},{'aria-label':'Night-before day',style:{width:'auto',minWidth:'165px'}})),
   g3(dv('sub',dv('kl','Daylight & Weather'),dv('sm',an.sun&&!an.sun.polar?`Sun ${fT(an.sun.sr,u)}–${fT(an.sun.ss,u)}`:`Polar: ${an.sun?.polar||'—'}`),dv('sm.mu',`${U.fmtT(t.climate.lowC,u)}–${U.fmtT(t.climate.highC,u)}, ${t.climate.rainPct}% rain`)),dv('sub',dv('kl',`Bookings (${day.stops.length} stops)`),dv('sm',bks.length?bks.map(b=>`${b.name}${b.open?` (${b.open}–${b.close})`:''}`).join(' · '):'None required.'),an.hol.length?bdg('Holiday: '+an.hol.map(x=>x.name).join(', '),'warn',{marginTop:'.2rem'}):null),dv('sub',dv('kl',mCfg.bag),h('div.sm',{style:{color:co.length?'var(--wn)':'var(--ok)'}},co.length?`Unpacked: ${co.slice(0,4).map(x=>x.name).join(', ')}`:mCfg.itinEss))),
   an.w.length?h('div.sm',{style:{color:'var(--wn)'}},str('Heads-up: '),an.w.map(x=>x.text).join(' · ')):null));
 }
 const cD=di(t.start,{min:t.start,max:t.end}),cN=ti('Local closure/event');
 m.appendChild(sec('Local Closures',frm('row',()=>{const nm=cln(cN.value,100);if(nm&&isYMD(cD.value)){t.closures.push({id:uid('cl'),date:cD.value,name:nm});go()}},h('div',{style:{width:'155px'}},cD),dv('f1',cN),sb('+ Closure')),t.closures.length?rw(...t.closures.map(c=>h('span.ch',`${fD(c.date,u)}: ${c.name}`,xb(()=>{t.closures=rm(t.closures,c.id);go()},c.name)))):h('span.sm.mu','Public holidays auto-flagged; add local closures here.')));
 if(ui.itinView!=='blocks'){
  m.appendChild(buildPlannerHourlyGrid(t,u,s0,tdy()));
  return;
 }
 t.days.forEach((day,di)=>{
  const an=RL.dayAn(day,t,s0),km=RL.routeKm(day.stops),cc=day.stops.filter(s=>FIN(s.lat)&&FIN(s.lng)).length,body=dv('db');
  if(an.w.length)body.appendChild(h('div.st.mb',{style:{gap:'.28rem'}},...an.w.map(x=>h('div',{className:'fi '+x.sev,style:{padding:'.35rem .58rem',fontSize:'.8rem'}},x.text))));
  for(const blk of RF.blks){
   const sts=day.stops.filter(s=>s.block===blk.id);
   body.appendChild(dv('bb',dv('bt',h('span',`${blk.l} (${fT(blk.s,u)}–${fT(blk.e,u)})`),btn('+ Add',()=>stopDlg(t,day,null,blk.id),'bgh bsm',{style:{fontSize:'.71rem',minHeight:'24px',padding:'.1rem .4rem'}})),
    ...(sts.length?sts.map(s=>{const gi=day.stops.indexOf(s),loc=s.locationId?LDB.get(s.locationId):LOCS.find(l=>l.name.toLowerCase()===s.name.toLowerCase());return dv('srw',dv('f1',rw(str(s.name),FIN(s.startMin)?bdg(fT(s.startMin,u),'accent'):null,bdg(s.minutes+'m'),s.open&&s.close?bdg(`${s.open}–${s.close}`,'info'):null,s.booking?bdg('Booking','warn'):null,s.outdoor?bdg('Outdoor','ok'):null,s.dogFriendly?bdg('Dog Friendly','accent'):null,loc&&loc.assets.length?btn(`Assets (${loc.assets.length})`,()=>openLocAssetsDlg(loc),'bsm'):null,s.transitMin!=null?h('span.sm.mu',`(${s.transitMin}m)`):null),s.closedDates||FIN(s.lat)?dv('sm.mu',[s.closedDates&&`Closed: ${s.closedDates}`,FIN(s.lat)&&`${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}`].filter(Boolean).join(' · ')):null),rw(gi>0?btn('↑',()=>{[day.stops[gi-1],day.stops[gi]]=[day.stops[gi],day.stops[gi-1]];go()},'bgh bsm',{'aria-label':'Move up'}):null,gi<day.stops.length-1?btn('↓',()=>{[day.stops[gi+1],day.stops[gi]]=[day.stops[gi],day.stops[gi+1]];go()},'bgh bsm',{'aria-label':'Move down'}):null,btn('Edit',()=>stopDlg(t,day,s),'bsm'),xb(()=>{day.stops=rm(day.stops,s.id);go()},s.name)))}):[dv('sm.mu','Open block.')])));
  }
  const dl=dayLodging(t,day);
  body.appendChild(dv('bb',
   dv('bt',h('span','Night Lodging'),btn(dl?'Change':'+ Set Lodging',()=>lodgingDlg(t,day,di),'bgh bsm',{style:{fontSize:'.71rem',minHeight:'24px',padding:'.1rem .4rem'}})),
   dl?dv('srw',dv('f1',rw(str(dl.name),dl.source==='booking'?bdg('From Booking','info'):bdg('Night Stay','accent')),dl.address?dv('sm.mu',dl.address):null)):dv('sm.mu','No lodging set for this night.')
  ));
  m.appendChild(h('article.dc',dv('dh',h('div',str(`Day ${di+1} — ${fDN(day.date,u)}`),dv('row.sm',an.sun&&!an.sun.polar?h('span.mu',`Sun ${fT(an.sun.sr,u)}–${fT(an.sun.ss,u)} (${M.floor(an.sun.len/60)}h ${an.sun.len%60}m)`):null,...an.hol.map(x=>bdg(x.name,'warn')),...an.cls.map(x=>bdg('Closed: '+x.name,'danger')))),
   dv('row.sm',bdg(`${day.stops.length} stops · ${an.pMin}m${an.tMin?`+${an.tMin}m`:''}`,an.ov?'warn':'muted'),km>0?bdg(U.fD(km,u),'info'):null,h('label.row.sm.mu','Flex(m):',inp('number',day.bufferMin||0,v=>{day.bufferMin=rC(v,0,480,60);go()},{min:'0',max:'480',step:'15','aria-label':`Flex Day ${di+1}`,style:{width:'66px',minHeight:'28px',padding:'.12rem .3rem'}})),cc>=3?btn('Optimize Route',()=>{const r=RL.optRoute(day.stops);day.stops=r.ordered;tst(r.changed?`Saved ~${U.fD(M.max(0,r.before-r.after),u)}`:'Already optimal.');go()},'bsm'):null,btn('+ Stop',()=>stopDlg(t,day,null),'bsm bp'))),body));
 });
}

// Timeline
function renderTL(m){
 const t=ndT(m);if(!t)return;
 const td=tdy(),u=un(),mCfg=mc(t),tI=ti('Add milestone task','',160,true),oI=ni(-7,-365,30),cS=sel(['timeline','docs','money','packing','tech','offline','local'].map(x=>[x,cap(x)]),'timeline',()=>{}),cr=cbx(0);
 const list=t.checklist.slice().sort((a,b)=>a.dueOffsetDays-b.dueOffsetDays||(+b.critical-+a.critical)).filter(c=>{const ov=!c.done&&dD(td,aD(t.start,c.dueOffsetDays||0))<0;return ui.tlf==='pending'?!c.done:ui.tlf==='overdue'?ov:ui.tlf==='critical'?c.critical:true});
 m.append(sh('Pre-Trip Timeline',`Auto-dated relative to ${fD(t.start,u)} (${mCfg.l}). Overdue items highlighted.`),
  frm('card.st',()=>{const v=cln(tI.value,160);if(v){t.checklist.push({id:uid('ck'),category:cS.value,title:v,dueOffsetDays:rC(oI.value,-365,30,-7),done:false,critical:cr.checked});go()}},h('h3','Add Timeline Task'),g3(fld('Task',tI),fld('Offset Days (-14 = T-14)',oI),fld('Category',cS)),rb(h('label.cki',cr,'Critical (3× weight)'),sb('+ Task'))),
  chp(['all','pending','overdue','critical'].map(f=>[f,cap(f)]),ui.tlf,f=>{ui.tlf=f;render()}),
  crd(...(list.length?list.map(c=>ckr(t,c,true)):[pmu('No tasks match.')])));
}

// Data tab
function doImport(txt){
 let p;try{p=SC.parse(txt)}catch(_){return tst('Import failed: invalid or oversized JSON.')}
 if(!p||typeof p!=='object')return tst('Import failed: expected JSON object.');
 if(p.singleTrip&&p.trip&&typeof p.trip==='object'){const t=SC.sTrip(p.trip);return dlg('Import Single Trip',[h('p',`Import "${t.name}" (${t.states.join(', ')}, ${t.start}–${t.end})?`),h('p.sm.mu','Schema-validated and sanitized.')],[{l:'Cancel'},{l:'Add Trip',c:'bp',fn:()=>{t.id=uid('trp');S.trips.push(t);S.settings.activeTripId=t.id;ui.tab='dashboard';tst(`Imported "${t.name}".`);go()}}])}
 if(!Array.isArray(p.trips))return tst('Import failed: missing trips array.');
 const cl=SC.sState(p);
 dlg('Import Backup JSON',[h('p',`Validated schema v${cl.schema} backup (${cl.trips.length} trip(s)).`),h('p.sm.mu','Merge alongside existing trips or replace all local data.')],[{l:'Cancel'},{l:'Merge',fn:()=>{for(const t of cl.trips){if(S.trips.some(x=>x.id===t.id))t.id=uid('trp');S.trips.push(t)}if(!S.settings.activeTripId&&S.trips[0])S.settings.activeTripId=S.trips[0].id;tst(`Merged ${cl.trips.length} trip(s).`);go()}},{l:'Replace All',c:'bdg-btn',fn:()=>{S=cl;tst(`Restored ${cl.trips.length} trip(s).`);go()}}]);
}
function renderData(m){
 const t=ST.trip(),mCfg=t?mc(t):null,kb=(J.stringify(S).length/1024).toFixed(1),ls=LDB.stats(),pa=h('textarea',{placeholder:'Or paste exported JSON here…'});
 const u=un(),curThemeId=S.settings.theme==='gartner'?'gartner':'dark',curTheme=UI_THEMES.find(x=>x.id===curThemeId)||UI_THEMES[0];
 const swRow=sws=>h('span.ui-sw-row',...sws.map(c=>h('span.ui-sw',{style:{background:c},title:c,'aria-hidden':'true'})));
 const unitSeg=h('div.seg',{role:'group','aria-label':'Measurement units'},
  h('button',{type:'button',id:'unit-imperial','aria-pressed':String(im(u)),title:'Fahrenheit, fl oz, miles, mpg',on:{click:()=>{if(un()!=='imperial'){S.settings.units='imperial';tst('Imperial (°F, fl oz, mi, mpg)');go()}}}},'Imperial'),
  h('button',{type:'button',id:'unit-metric','aria-pressed':String(u==='metric'),title:'Celsius, ml, km, L/100km',on:{click:()=>{if(un()!=='metric'){S.settings.units='metric';tst('Metric (°C, ml, km, L/100km)');go()}}}},'Metric')
 );
 const unitRow=rw(unitSeg,h('span.sm.mu',im(u)?'°F · fl oz · mi · mpg':'°C · ml · km · L/100km'));
 const uiCaret=h('span.sm.mu',ui.uiDdOpen?'▲':'▼');
 const uiBtn=h('button',{type:'button',id:'ui-style-trigger',className:'btn ui-dd-btn','aria-expanded':String(ui.uiDdOpen),'aria-controls':'ui-style-panel'},
  rw(swRow(curTheme.swatches),str(curTheme.name),bdg(curTheme.category,'info')),
  rw(h('span.sm.mu',curTheme.palette),uiCaret)
 );
 const uiSearch=h('input',{type:'search',value:ui.uiQ,placeholder:'Search UI styles by name, category, typography, palette, or description…','aria-label':'Search UI styles'});
 const uiCnt=h('span.sm.mu');
 const uiTbody=h('tbody');
 const uiPanel=h('div',{id:'ui-style-panel',className:'ui-dd-panel',hidden:!ui.uiDdOpen},
  dv('ui-dd-bar',dv('f1',uiSearch),uiCnt),
  dv('tw',h('table',h('thead',h('tr',h('th','UI Style'),h('th','Category'),h('th','Typography & Palette'),h('th','Description'),h('th','Action'))),uiTbody))
 );
 const setUiTheme=item=>{S.settings.theme=item.id;applyTheme(item.id);ui.uiDdOpen=false;tst('UI style: '+item.name);go()};
 const drawUiRows=()=>{
  const q=ui.uiQ.trim().toLowerCase();
  const list=q?UI_THEMES.filter(x=>`${x.name} ${x.category} ${x.typography} ${x.palette} ${x.description}`.toLowerCase().includes(q)):UI_THEMES;
  uiCnt.textContent=`Showing ${list.length} of ${UI_THEMES.length}`;
  clr(uiTbody);
  if(!list.length){uiTbody.appendChild(h('tr',h('td',{colspan:'5',className:'sm mu'},`No UI styles match "${ui.uiQ}".`)));return}
  for(const item of list){
   const isSel=item.id===curThemeId;
   uiTbody.appendChild(h('tr',{className:'ui-row'+(isSel?' is-sel':''),on:{click:e=>{if(!e.target.closest('button'))setUiTheme(item)}}},
    h('td',rw(swRow(item.swatches),str(item.name),isSel?bdg('Active','ok'):null)),
    h('td',bdg(item.category,isSel?'accent':'muted')),
    h('td',h('div.sm',item.typography),h('div.sm.mu',item.palette)),
    h('td',h('span.sm',item.description)),
    h('td',btn(isSel?'Active':'Select',()=>setUiTheme(item),isSel?'bsm bok-btn':'bsm bp',{'aria-pressed':String(isSel)}))
   ));
  }
 };
 drawUiRows();
 on(uiBtn,'click',()=>{ui.uiDdOpen=!ui.uiDdOpen;uiPanel.hidden=!ui.uiDdOpen;uiBtn.setAttribute('aria-expanded',String(ui.uiDdOpen));uiCaret.textContent=ui.uiDdOpen?'▲':'▼';if(ui.uiDdOpen)uiSearch.focus()});
 on(uiSearch,'input',e=>{ui.uiQ=e.target.value;drawUiRows()});
 on(uiPanel,'keydown',e=>{if(e.key==='Escape'){e.stopPropagation();ui.uiDdOpen=false;uiPanel.hidden=true;uiBtn.setAttribute('aria-expanded','false');uiCaret.textContent='▼';uiBtn.focus()}});
 const uiDdWrap=dv('ui-dd-wrap',uiBtn,uiPanel);
 const fIn=h('input',{type:'file',accept:'.json,application/json',on:{change:e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>MAXB){tst('Rejected: > 2 MB limit.');e.target.value='';return}const r=new FileReader();r.onload=()=>doImport(String(r.result||''));r.onerror=()=>tst('Read failed.');r.readAsText(f);e.target.value=''}}});
 const bkIn=h('input',{type:'file',accept:'.json,application/json',disabled:!t,on:{change:e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>MAXB){tst('Rejected: > 2 MB limit.');e.target.value='';return}const r=new FileReader();r.onload=()=>doImportBookings(String(r.result||''),t);r.onerror=()=>tst('Read failed.');r.readAsText(f);e.target.value=''}}});
 const lfIn=h('input',{type:'file',accept:'.json,application/json',on:{change:e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>MAX_LOC_JSON){tst('Rejected: > 50 MB limit.');e.target.value='';return}const r=new FileReader();r.onload=()=>doImportLocs(String(r.result||''));r.onerror=()=>tst('Read failed.');r.readAsText(f);e.target.value=''}}});
 m.append(
  sh('Settings and Privacy',`localStorage: ${kb} KB · Locations IndexedDB: ${ls.count} loc(s), ${ls.images} image(s) (${fmtBytes(ls.bytes)})${t?` · Active: ${t.name} (${mCfg.l})`:''}. Zero network requests.`),
  sec('Preferences',fld('Measurement Units',unitRow),dv('st',{style:{gap:'.22rem'}},h('label.fld',{for:'ui-style-trigger'},'UI Style Directory'),uiDdWrap)),
  crd({style:{borderLeft:'4px solid var(--ac)'}},h('h3','Privacy, Security & Disclaimer'),h('p.sm',str('Never store ID numbers, SSNs, or card numbers. '),'Trip data is saved in localStorage and location assets (base64 images) in IndexedDB. Store only expiry dates, nicknames & notes.'),h('p.sm.mu.m0','Disclaimer: TSA/border rules, REAL ID & passport checks, public holidays, sun times & driving notes are guidance only — verify with official sources.')),
  g2(
   sec('Export & Print',rw(btn('Export All Trips (JSON)',()=>{dl(J.stringify(S,null,2),SC.fname('rc-travel-'+tdy(),'json'),'application/json');tst('Exported backup.')},'bp'),btn('Export Locations DB (JSON)',()=>{dl(J.stringify({schema:1,locations:LOCS},null,2),SC.fname('rc-travel-locations-'+tdy(),'json'),'application/json');tst('Exported locations DB.')},'',{disabled:!LOCS.length}),btn('Export Active Trip',()=>{if(t){dl(J.stringify({schema:1,singleTrip:true,trip:t},null,2),SC.fname(t.name,'json'),'application/json');tst('Exported trip.')}},'',{disabled:!t}),btn('Export Bookings (JSON)',()=>{if(t)exportBookingsJson(t)},'',{disabled:!t||!(t.bookings&&t.bookings.length)}),btn('Export Calendar (.ics)',()=>{if(t){dl(RL.buildICS(t),SC.fname(t.name,'ics'),'text/calendar');tst('Exported .ics')}},'',{disabled:!t}),btn('Print Trip Dossier',()=>{if(t){rPr(t);window.print()}},'',{disabled:!t}))),
   sec('Import JSON Backups',fld('Trips Backup JSON (max 2 MB)',fIn),fld('Paste Trips JSON',pa),rw(btn('Validate & Import Pasted',()=>pa.value.trim()?doImport(pa.value):tst('Paste JSON first.'),'bp bsm')),fld('Bookings JSON (max 2 MB)',bkIn),fld('Locations DB JSON (max 50 MB)',lfIn))
  ),
  crd({style:{borderColor:'var(--dg)'}},h('h3',{style:{color:'var(--dg)'}},'Danger Zone'),rw(t?btn(`Delete "${t.name}"`,()=>delTrip(t),'bdg-btn'):null,LOCS.length?btn('Delete Location .db',()=>cf('Wipe Locations DB',`Remove ALL ${LOCS.length} location(s) and their image assets from IndexedDB?`,'Wipe Locations',async()=>{await LDB.clear();tst('Locations DB wiped.');render()}),'bdg-btn'):null,btn('Delete Trip .db',()=>cf('Wipe All Data','Remove ALL trips, templates, traveler metadata & settings from this browser?','Wipe All',()=>{try{localStorage.removeItem(SKEY)}catch(_){}S=SC.sState({trips:[]});ui.tab='trips';tst('All trip data wiped.');go()}),'bdg-btn'))),
  testOkTitle?h('div',{style:{display:'flex',justifyContent:'flex-end'}},h('img',{id:'test-badge',className:'tbdg',src:TEST_OK_ICON,width:'24',height:'24',alt:testOkTitle,title:testOkTitle})):null
 );
}

function buildPdf(t){
 const u=un(),mCfg=mc(t),r=RL.readiness(S,t),s0=RF.sm[t.states[0]]||RF.states[0];
 const clean=s=>String(s??'').replace(/→/g,'->').replace(/[–—]/g,'-').replace(/·/g,'|').replace(/✓/g,'[x]').replace(/°/g,' deg ').replace(/[^\x20-\x7E]/g,' ');
 const esc=s=>clean(s).replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
 const wrap=(txt,max)=>{const ws=clean(txt).split(/\s+/).filter(Boolean),ls=[];let cur='';for(const w of ws){if(cur&&(cur.length+1+w.length)>max){ls.push(cur);cur=w}else cur=cur?cur+' '+w:w}if(cur)ls.push(cur);return ls.length?ls:['']};
 const lines=[];
 const add=(txt,f='F1',sz=10,ld=14,max=88)=>{for(const l of wrap(txt,max))lines.push({l,f,sz,ld})};
 const gap=(n=6)=>lines.push({l:'',f:'F1',sz:10,ld:n});
 add(`RC Travel Dossier - ${t.name}`,'F2',15,20,62);
 add(`${fDN(t.start,u)} to ${fDN(t.end,u)} | ${t.states.join(', ')} | ${mCfg.l} | Party ${t.party} | Readiness ${r.score}/100`,'F1',9.5,14,92);
 gap(8);
 if(r.flags.length){add('RISK FLAGS','F2',11,16,80);for(const f of r.flags)add(`[${f.sev.toUpperCase()}] ${f.t}: ${f.why}`);gap(8)}
 add('ITINERARY','F2',11,16,80);
 t.days.forEach((d,i)=>{const an=RL.dayAn(d,t,s0),dl=dayLodging(t,d);add(`Day ${i+1}: ${fDN(d.date,u)}${an.sun&&!an.sun.polar?` (Sun ${fT(an.sun.sr,u)}-${fT(an.sun.ss,u)})`:''}`,'F2',10,14,86);if(d.stops.length)for(const s of d.stops){const n=[s.open&&s.close&&`${s.open}-${s.close}`,s.booking&&'Booking',s.outdoor&&'Outdoor',s.dogFriendly&&'Dog Friendly'].filter(Boolean).join(' | ');add(`  - [${s.block}] ${s.name} (${s.minutes}m)${n?' - '+n:''}`)}else add('  Flexible day.');add(`  Night Lodging: ${dl?dl.name+(dl.address?' ('+dl.address+')':''):'Not set'}`);gap(4)});
 gap(6);add('PACKING LIST','F2',11,16,80);
 for(const p of t.packing)add(`${p.packed?'[x]':'[ ]'} ${p.name}${p.qty>1?` x${p.qty}`:''}${p.ml>0?` (${U.fmtV(p.ml,u)}, ${p.bag==='checked'?mCfg.altBag:mCfg.bag})`:''}`);
 gap(8);add('CHECKLIST & NOTES','F2',11,16,80);
 for(const c of t.checklist)add(`${c.done?'[x]':'[ ]'} [${fD(aD(t.start,c.dueOffsetDays||0),u)}] ${c.title}`);
 for(const n of t.notes)add(`${n.title}: ${n.body}`);
 const pages=[];let cur=[],y=748;
 const PG='0.933 0.953 0.918 rg 0 0 612 792 re f 0.693 0.611 0.147 rg 0 780 612 12 re f 0.573 0.790 0.370 rg 0 777 612 3 re f';
 for(const it of lines){if(y-it.ld<46){pages.push(cur);cur=[];y=748}if(it.l)cur.push(`${it.f==='F2'&&it.sz===11?'0.693 0.611 0.147':'0.122 0.165 0.110'} rg BT /${it.f} ${it.sz} Tf 48 ${y} Td (${esc(it.l)}) Tj ET`);y-=it.ld}
 if(cur.length||!pages.length)pages.push(cur);
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold >>'],kids=[];
 for(const pg of pages){const st=PG+'\n'+pg.join('\n'),sid=objs.length+1,pid=sid+1;objs.push(`<< /Length ${st.length} >>\nstream\n${st}\nendstream`);objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${sid} 0 R >>`);kids.push(`${pid} 0 R`)}
 objs[1]=`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
 let pdf='%PDF-1.4\n';const offs=[0];
 objs.forEach((o,i)=>{offs.push(pdf.length);pdf+=`${i+1} 0 obj\n${o}\nendobj\n`});
 const xref=pdf.length;pdf+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`;
 for(let i=1;i<offs.length;i++)pdf+=String(offs[i]).padStart(10,'0')+' 00000 n \n';
 return pdf+`trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}

// Trip Presentation PDF (6-slide 16:9 deck)
function buildPresData(t){
 const u=un(),mCfg=mc(t),s0=RF.sm[t.states[0]]||RF.states[0],days=M.max(1,(dD(t.start,t.end)||0)+1),party=M.max(1,t.party||1);
 const cn=(t.cityNotes||'').trim(),bm=cn.match(/(?:\b(?:Base|Address):\s*)(.+)$/i),addr=(bm?bm[1]:cn).split(/\s*(?:·|\||;|→|\n)\s*/)[0].trim();
 const cityName=(t.name.split(',')[0]||s0.name).trim(),stCode=s0.code.includes('-')?s0.code.split('-')[1]:s0.code,ctyName=s0.country==='CA'?'Canada':s0.country==='MX'?'Mexico':'USA';
 const fullAddr=addr?[addr,cityName,stCode,ctyName].filter((x,i)=>x&&(i===0||!new RegExp('\\b'+x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','i').test(addr))).join(', '):'';
 const regionLabel=(t.states||[]).map(c=>RF.sm[c]?.name||c).join(' | ');
 const lodgingType=cap(String(t.lodging||'hotel').replace(/-/g,' & '));

 // Gather stops and matching Locations DB records
 const tripLocs=[],locSeen=new Set(),stopEntries=[];
 const addLoc=l=>{if(!l)return;const k=l.name.toLowerCase();if(!locSeen.has(k)){locSeen.add(k);tripLocs.push(l)}};
 (t.days||[]).forEach((d,di)=>{
  for(const s of(d.stops||[])){
   const loc=s.locationId?LDB.get(s.locationId):LOCS.find(l=>l.name.toLowerCase()===s.name.toLowerCase());
   if(loc)addLoc(loc);
   stopEntries.push({dayNum:di+1,date:d.date,stop:s,loc:loc||null});
  }
 });
 const stSet=new Set(t.states||[]),cityLow=cityName.toLowerCase(),cnLow=cn.toLowerCase();
 for(const l of LOCS){
  const lc=(l.city||'').toLowerCase(),lcBase=lc.split(',')[0].trim();
  if(stSet.has(l.stateCode)||(lc&&((cityLow&&lc.includes(cityLow))||(lcBase&&cnLow&&cnLow.includes(lcBase)))))addLoc(l);
 }

 const lodgLoc=tripLocs.find(l=>l.category==='lodging')||LOCS.find(l=>l.category==='lodging'&&stSet.has(l.stateCode));
 const stayName=lodgLoc?lodgLoc.name:(addr?addr:`${t.name} (${lodgingType})`);

 // Collect distinct saved images prioritizing city/scenic categories
 const catRank={landmark:0,nature:1,culture:2,lodging:3,food:4,transit:5,other:6};
 const imgPool=[],imgSeen=new Set();
 const rankedLocs=tripLocs.slice().sort((a,b)=>(catRank[a.category]??9)-(catRank[b.category]??9));
 for(const l of rankedLocs){
  for(const a of(l.assets||[])){
   if(a.type==='image'&&a.dataUrl&&!imgSeen.has(a.dataUrl)){
    imgSeen.add(a.dataUrl);
    imgPool.push({dataUrl:a.dataUrl,caption:a.caption||`${l.name}${l.city?' - '+l.city:''}`,locName:l.name});
   }
  }
 }
 const pic1=imgPool[0]||null,pic2=imgPool[1]||null;

 const vibes=(t.vibe&&t.vibe.length?t.vibe:['culture','food']).map(v=>cap(v));
 const paceInfo=RF.paces[t.pace]||RF.paces.balanced;
 const weather=`${U.fmtT(t.climate.lowC,u)} to ${U.fmtT(t.climate.highC,u)} | ${t.climate.rainPct}% rain (${cap(t.climate.band)})`;
 const dates=`${fDN(t.start,u)} to ${fDN(t.end,u)} (${days} day${days===1?'':'s'})`;

 // Slide 2 description & highlights
 const locCats=[...new Set(tripLocs.filter(l=>l.category!=='lodging').map(l=>cap(l.category)))];
 const descParts=[
  `${cityName} (${regionLabel}) sets the backdrop for this ${days}-day ${mCfg.l.toLowerCase()} trip for ${party} traveler${party===1?'':'s'} at a ${paceInfo.l.toLowerCase()} pace, focused on ${vibes.join(', ')}.`,
  `Seasonal conditions are expected around ${U.fmtT(t.climate.lowC,u)} to ${U.fmtT(t.climate.highC,u)} with ${t.climate.rainPct}% rain probability.`,
  tripLocs.length?`Includes ${tripLocs.length} curated local spot${tripLocs.length===1?'':'s'} spanning ${locCats.length?locCats.join(', '):'regional highlights'}.`:(cn?`Local base & notes: ${cn}.`:`Regional guidance: ${s0.drive}.`)
 ];
 if(t.notes&&t.notes.length&&t.notes[0].body)descParts.push(`${t.notes[0].title}: ${t.notes[0].body.slice(0,180)}`);

 const vibeActs={
  food:'Sample neighborhood bakeries, local lunch spots, and evening dining.',
  outdoors:'Explore scenic trails, city parks, and golden-hour viewpoints.',
  culture:'Visit landmark museums, historic districts, and local architecture.',
  nightlife:'Catch live music, evening districts, and late-night cafes.',
  adventure:'Plan active day excursions, overlooks, and regional routes.',
  family:'Include interactive parks, casual markets, and flexible blocks.',
  business:'Balance walkable dining and transit-friendly meeting hubs.'
 };
 const highlights=[];
 for(const l of tripLocs){
  if(highlights.length>=4)break;
  if(l.category==='lodging'&&tripLocs.length>2)continue;
  const noteSnip=l.notes?l.notes.split(/[.!?]/)[0].trim().slice(0,85):'';
  highlights.push(`${l.name} (${cap(l.category)})${noteSnip?': '+noteSnip:''}`);
 }
 for(const v of (t.vibe||['food','culture','outdoors'])){
  if(highlights.length>=5)break;
  if(vibeActs[v])highlights.push(`${cap(v)}: ${vibeActs[v]}`);
 }
 if(highlights.length<4)highlights.push(`Local pace: up to ${paceInfo.ms} planned stops/day (${M.round(paceInfo.mm/60)}h active).`);

 // Slides 3-5 activities across the city
 const activities=[],actSeen=new Set();
 const pushAct=it=>{const k=it.name.toLowerCase();if(!actSeen.has(k)){actSeen.add(k);activities.push(it)}};
 for(const e of stopEntries){
  const s=e.stop,l=e.loc,img=l?.assets?.find(a=>a.type==='image')?.dataUrl||'';
  const flags=[s.open&&s.close&&`Open ${s.open}-${s.close}`,s.booking&&'Booking',s.outdoor&&'Outdoor',s.dogFriendly&&'Dog Friendly'].filter(Boolean);
  const desc=l?.notes?l.notes.slice(0,175):(l?.city?`Located in ${l.city}.`:`${cap(s.block)} itinerary stop in ${cityName}.`);
  pushAct({name:s.name,meta:`Day ${e.dayNum} | ${cap(s.block)} | ${s.minutes}m`,badges:flags,desc,imgDataUrl:img});
 }
 for(const l of tripLocs){
  if(activities.length>=12)break;
  if(l.category==='lodging'&&tripLocs.length>3)continue;
  const img=l.assets?.find(a=>a.type==='image')?.dataUrl||'';
  const flags=[l.open&&l.close&&`Open ${l.open}-${l.close}`,l.booking&&'Booking',l.outdoor&&'Outdoor',l.dogFriendly&&'Dog Friendly'].filter(Boolean);
  const desc=l.notes?l.notes.slice(0,175):(l.tags?.length?`Highlights: ${l.tags.slice(0,4).join(', ')}.`:`Saved ${l.category} spot near ${l.city||cityName}.`);
  pushAct({name:l.name,meta:`${cap(l.category)}${l.city?' | '+l.city:''} | ~${l.minutes||60}m`,badges:flags,desc,imgDataUrl:img});
 }
 const sugsList=[
  [`${cityName} Morning Coffee & Bakery Walk`,'Morning | ~45m',['Food','Walkable'],`Start the day at a local roastery and bakery near ${stayName}.`],
  [`${cityName} Historic & Cultural Landmarks`,'Morning | ~90m',['Culture','Outdoor'],`Tour key historic blocks, plazas, and architectural highlights in ${cityName}.`],
  [`Local Market & Regional Lunch`,'Afternoon | ~60m',['Food','Local'],`Browse neighborhood market stalls and sample regional specialties.`],
  [`Featured Museum or Gallery District`,'Afternoon | ~120m',['Culture','Indoor'],`Explore top galleries and regional exhibits during peak afternoon hours.`],
  [`Scenic Park & Sunset Overlook`,'Evening | ~60m',['Outdoor','Scenic'],`Unwind along trails, waterfronts, or elevated viewpoints before dusk.`],
  [`Evening Dining & Live Arts`,'Evening | ~90m',['Dining','Nightlife'],`Reserve dinner in a lively district followed by local music or theater.`]
 ];
 for(const[nm,mt,bd,ds]of sugsList){
  if(activities.length>=6)break;
  pushAct({name:nm,meta:mt,badges:bd,desc:ds,imgDataUrl:''});
 }
 const capped=activities.slice(0,12),perSlide=M.max(2,M.ceil(capped.length/3)),slides3to5=[];
 for(let i=0;i<3;i++){
  const startIdx=i*perSlide,chunk=capped.slice(startIdx,startIdx+perSlide);
  const items=chunk.length?chunk:capped.slice(M.max(0,capped.length-2));
  slides3to5.push({title:`Around ${cityName}: Locations & Activities`,subtitle:`Part ${i+1} of 3 | Curated itinerary stops & local picks`,items});
 }

 // Slide 6 cost summary
 const sp=RL.moneySplit(t.money,days,party),gs=RL.gas(t.drive,party);
 const prepaid=M.max(0,t.money.prepaidCost||0),dailyTotal=sp.tot,fuelIncluded=(t.transport==='drive'||t.money.rentalCar)?gs.cost:0;
 const grandTotal=prepaid+dailyTotal+fuelIncluded,perPerson=grandTotal/party,perDay=grandTotal/days;
 const cashPct=t.money.cashPct??15,cardPct=100-cashPct;
 const rows=[
  {label:'Prepaid Lodging & Transit',detail:`${lodgingType} & ${mCfg.l} reservations`,amt:prepaid},
  {label:`Daily Spending (${days}d x ${party} @ ${U.usd(t.money.dailyBudget)}/day)`,detail:`Card ${U.usd(sp.card)} (${cardPct}%) | Cash ${U.usd(sp.cash)} (${cashPct}%)`,amt:dailyTotal},
  {label:fuelIncluded>0?'Estimated Driving / Fuel':'Fuel (Excluded - No Car/Rental)',detail:fuelIncluded>0?`${U.fD(t.drive.km,u)} (${U.fmtF(gs.L,u)})`:`Optional estimate: ${U.usd2(gs.cost)}`,amt:fuelIncluded}
 ];
 const totalForPct=grandTotal>0?grandTotal:1;
 const shares=[
  {label:'Prepaid',amt:prepaid,pct:M.round(prepaid/totalForPct*100),rgb:'0.15 0.39 0.92'},
  {label:'Daily Budget',amt:dailyTotal,pct:M.round(dailyTotal/totalForPct*100),rgb:'0.06 0.46 0.43'},
  {label:'Fuel',amt:fuelIncluded,pct:M.max(0,100-M.round(prepaid/totalForPct*100)-M.round(dailyTotal/totalForPct*100)),rgb:'0.85 0.47 0.02'}
 ];
 const cov=RL.coverage(t).slice(0,3).map(c=>`[${c.sev.toUpperCase()}] ${c.t}`);
 const ctys=RL.countries(t);
 const currencyNote=[s0.tax,ctys.includes('CA')&&'Canada: CAD (C$)',ctys.includes('MX')&&'Mexico: MXN (MX$)'].filter(Boolean).join(' | ');

 return{
  tripName:t.name,cityName,regionLabel,dates,days,party,s0,
  slide1:{stayName,tripName:t.name,lodgingType,fullAddr:fullAddr||lodgLoc?.city||regionLabel,cityName,regionLabel,dates,days,transport:mCfg.l,party,weather,picDataUrl:pic1?.dataUrl||'',picCaption:pic1?.caption||`${cityName} - Destination Overview`},
  slide2:{cityName,regionLabel,picDataUrl:pic2?.dataUrl||'',picCaption:pic2?.caption||`${cityName} - Local Map & Highlights`,description:descParts.join(' '),highlights,facts:[`Dates: ${dates}`,`Transport: ${mCfg.l} | Lodging: ${lodgingType}`,`Weather: ${weather}`,`Tax / Advisory: ${s0.tax}`]},
  slides3to5,
  slide6:{days,party,prepaid,dailyTotal,fuelIncluded,grandTotal,perPerson,perDay,cashPct,cardPct,cashAmt:sp.cash,cardAmt:sp.card,rows,shares,cov,currencyNote}
 };
}

function b64ToBytes(b64){
 const bin=atob(b64),out=new Uint8Array(bin.length);
 for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);
 return out;
}
function canvasToJpeg(cv){
 const du=cv.toDataURL('image/jpeg',0.86),b64=du.split(',')[1]||'';
 return{bytes:b64ToBytes(b64),w:cv.width,h:cv.height};
}
function dataUrlToJpeg(dataUrl,tw,th){
 return new Promise(res=>{
  if(!dataUrl)return res(null);
  const img=new Image();
  img.onerror=()=>res(null);
  img.onload=()=>{
   try{
    const iw=img.naturalWidth||img.width||tw,ih=img.naturalHeight||img.height||th;
    const cv=document.createElement('canvas');cv.width=tw;cv.height=th;
    const ctx=cv.getContext('2d');if(!ctx)return res(null);
    ctx.fillStyle='#0f172a';ctx.fillRect(0,0,tw,th);
    const sc=M.max(tw/iw,th/ih),dw=iw*sc,dh=ih*sc;
    ctx.drawImage(img,(tw-dw)/2,(th-dh)/2,dw,dh);
    res(canvasToJpeg(cv));
   }catch(_){res(null)}
  };
  img.src=dataUrl;
 });
}
function renderCitySkylineJpeg(cityName,regionLabel,climate,tw=920,th=740){
 try{
  const cv=document.createElement('canvas');cv.width=tw;cv.height=th;
  const ctx=cv.getContext('2d');if(!ctx)return null;
  let h=2166136261;for(let i=0;i<cityName.length;i++){h^=cityName.charCodeAt(i);h=M.imul(h,16777619)}
  const rnd=()=>{h^=h<<13;h^=h>>>17;h^=h<<5;return(h>>>0)/4294967296};
  const warm=climate?.band==='hot'||climate?.band==='warm';
  const g=ctx.createLinearGradient(0,0,0,th);
  g.addColorStop(0,'#090d16');g.addColorStop(0.55,warm?'#1e293b':'#13203b');g.addColorStop(1,warm?'#7c2d12':'#1d4ed8');
  ctx.fillStyle=g;ctx.fillRect(0,0,tw,th);
  // Stars & atmospheric sun/moon glow
  for(let i=0;i<55;i++){ctx.fillStyle=`rgba(255,255,255,${0.25+rnd()*0.65})`;ctx.fillRect(rnd()*tw,rnd()*th*0.48,2,2)}
  const sx=tw*(0.65+rnd()*0.2),sy=th*0.28,rg=ctx.createRadialGradient(sx,sy,12,sx,sy,160);
  rg.addColorStop(0,warm?'rgba(251,191,36,0.9)':'rgba(191,219,254,0.85)');rg.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=rg;ctx.beginPath();ctx.arc(sx,sy,160,0,M.PI*2);ctx.fill();
  // Distant mountain ridges
  ctx.fillStyle='#172033';ctx.beginPath();ctx.moveTo(0,th*0.64);
  for(let x=0;x<=tw;x+=80)ctx.lineTo(x,th*(0.52+rnd()*0.1));
  ctx.lineTo(tw,th);ctx.lineTo(0,th);ctx.closePath();ctx.fill();
  // City skyline silhouette + lit windows
  const base=th*0.76;let bx=18;
  while(bx<tw-20){
   const bw=38+M.floor(rnd()*46),bh=90+M.floor(rnd()*210),by=base-bh;
   ctx.fillStyle='#0b1220';ctx.fillRect(bx,by,bw,bh);
   ctx.fillStyle='rgba(253,224,71,0.55)';
   for(let wy=by+12;wy<base-16;wy+=16)for(let wx=bx+8;wx<bx+bw-10;wx+=12)if(rnd()>0.42)ctx.fillRect(wx,wy,5,7);
   bx+=bw+6;
  }
  // Foreground waterfront & label strip
  const fg=ctx.createLinearGradient(0,base,0,th);
  fg.addColorStop(0,'#0f172a');fg.addColorStop(1,'#020617');
  ctx.fillStyle=fg;ctx.fillRect(0,base,tw,th-base);
  ctx.fillStyle='rgba(255,255,255,0.08)';ctx.fillRect(0,base,tw,2);
  ctx.fillStyle='rgba(2,6,23,0.78)';ctx.fillRect(0,th-92,tw,92);
  ctx.fillStyle='#f8fafc';ctx.font='bold 30px sans-serif';ctx.fillText(cityName.slice(0,32),28,th-48);
  ctx.fillStyle='#94a3b8';ctx.font='16px monospace';ctx.fillText(regionLabel.slice(0,48),28,th-22);
  return canvasToJpeg(cv);
 }catch(_){return null}
}
function renderCityMapJpeg(data,tripLocs,tw=800,th=640){
 try{
  const cv=document.createElement('canvas');cv.width=tw;cv.height=th;
  const ctx=cv.getContext('2d');if(!ctx)return null;
  const s0=data.s0;
  ctx.fillStyle='#0f172a';ctx.fillRect(0,0,tw,th);
  // Subtle map grid
  ctx.strokeStyle='rgba(148,163,184,0.14)';ctx.lineWidth=1;
  for(let x=40;x<tw;x+=56){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,th);ctx.stroke()}
  for(let y=40;y<th;y+=56){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(tw,y);ctx.stroke()}
  // Stylized river & arterial avenues
  ctx.strokeStyle='rgba(56,189,248,0.28)';ctx.lineWidth=18;ctx.beginPath();
  ctx.moveTo(0,th*0.72);ctx.bezierCurveTo(tw*0.32,th*0.48,tw*0.62,th*0.82,tw,th*0.36);ctx.stroke();
  ctx.strokeStyle='rgba(248,250,252,0.16)';ctx.lineWidth=2.5;
  for(const[x1,y1,x2,y2]of[[0,th*0.34,tw,th*0.42],[tw*0.26,0,tw*0.36,th],[tw*0.68,0,tw*0.58,th]]){
   ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
  }
  // Center city marker
  const cx=tw/2,cy=th/2-18;
  const rg=ctx.createRadialGradient(cx,cy,6,cx,cy,130);
  rg.addColorStop(0,'rgba(59,130,246,0.45)');rg.addColorStop(1,'rgba(59,130,246,0)');
  ctx.fillStyle=rg;ctx.beginPath();ctx.arc(cx,cy,130,0,M.PI*2);ctx.fill();
  ctx.fillStyle='#3b82f6';ctx.strokeStyle='#f8fafc';ctx.lineWidth=3;
  ctx.beginPath();ctx.arc(cx,cy,10,0,M.PI*2);ctx.fill();ctx.stroke();
  // Location pins
  const pins=(tripLocs||[]).slice(0,6);
  pins.forEach((l,i)=>{
   const ang=i*(M.PI*2/M.max(1,pins.length))-0.4,px=FIN(l.lng)?M.max(60,M.min(tw-60,cx+(l.lng-s0.lng)*180)):cx+M.cos(ang)*140;
   const py=FIN(l.lat)?M.max(60,M.min(th-100,cy-(l.lat-s0.lat)*180)):cy+M.sin(ang)*95;
   ctx.fillStyle='#f59e0b';ctx.beginPath();ctx.arc(px,py,6,0,M.PI*2);ctx.fill();
   ctx.fillStyle='#e2e8f0';ctx.font='bold 12px sans-serif';ctx.fillText(l.name.slice(0,22),px+10,py+4);
  });
  // Compass & coordinate footer
  ctx.strokeStyle='rgba(248,250,252,0.5)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(tw-52,52,20,0,M.PI*2);ctx.stroke();
  ctx.fillStyle='#f8fafc';ctx.font='bold 13px monospace';ctx.fillText('N',tw-57,46);
  ctx.fillStyle='rgba(2,6,23,0.84)';ctx.fillRect(0,th-76,tw,76);
  ctx.fillStyle='#f8fafc';ctx.font='bold 22px sans-serif';ctx.fillText(`${data.cityName} Area Map`,24,th-42);
  ctx.fillStyle='#94a3b8';ctx.font='14px monospace';ctx.fillText(`${s0.lat.toFixed(2)}, ${s0.lng.toFixed(2)} | ${s0.name}`,24,th-18);
  return canvasToJpeg(cv);
 }catch(_){return null}
}

function assemblePresPdf(data,imgs={}){
 const W=960,H=540,enc=new TextEncoder();
 const clean=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/→/g,'->').replace(/[–—]/g,'-').replace(/[·•]/g,'|').replace(/×/g,'x').replace(/✓/g,'[x]').replace(/°/g,' deg ').replace(/[^\x20-\x7E]/g,' ').replace(/\s+/g,' ').trim();
 const esc=s=>clean(s).replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
 const wrap=(txt,max,maxL=99)=>{
  const ws=clean(txt).split(' ').filter(Boolean),ls=[];let cur='';
  for(const w of ws){if(cur&&(cur.length+1+w.length)>max){ls.push(cur);cur=w}else cur=cur?cur+' '+w:w}
  if(cur)ls.push(cur);
  if(ls.length>maxL){ls.length=maxL;ls[maxL-1]=ls[maxL-1].slice(0,M.max(1,max-3))+'...'}
  return ls.length?ls:[''];
 };

 // Binary PDF object builder preserving exact byte offsets for xref
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>'];
 const imgMap=new Map(),imgEntries=[];
 const regImg=img=>{
  if(!img||!img.bytes||!img.bytes.length)return null;
  if(imgMap.has(img))return imgMap.get(img);
  const alias='Im'+(imgEntries.length+1),id=objs.length+1;
  const head=enc.encode(`<< /Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>\nstream\n`);
  const tail=enc.encode('\nendstream');
  const full=new Uint8Array(head.length+img.bytes.length+tail.length);
  full.set(head,0);full.set(img.bytes,head.length);full.set(tail,head.length+img.bytes.length);
  objs.push(full);
  const info={alias,id};imgMap.set(img,info);imgEntries.push(info);
  return info;
 };

 const pages=[];
 const mkPage=()=>{
  const ops=[],usedImgs=new Set();
  const rect=(x,y,w,h,fill,stroke,lw=1)=>{
   const py=H-y-h;let s='';
   if(fill)s+=`${fill} rg `;
   if(stroke)s+=`${stroke} RG ${lw} w `;
   s+=`${x} ${py} ${w} ${h} re ${fill&&stroke?'B':fill?'f':'S'}`;
   ops.push(s);
  };
  const txt=(str,x,y,font='F1',sz=12,rgb='0.06 0.09 0.16')=>{
   if(!str)return;
   ops.push(`BT /${font} ${sz} Tf ${rgb} rg 1 0 0 1 ${x} ${H-y} Tm (${esc(str)}) Tj ET`);
  };
  const txtBlock=(str,x,y,maxC,ld=16,font='F1',sz=11,rgb='0.2 0.25 0.33',maxL=6)=>{
   const ls=wrap(str,maxC,maxL);
   ls.forEach((l,i)=>txt(l,x,y+i*ld,font,sz,rgb));
   return ls.length;
  };
  const drawImg=(img,x,y,w,h)=>{
   const info=regImg(img);if(!info)return false;
   usedImgs.add(info);
   ops.push(`q ${w} 0 0 ${h} ${x} ${H-y-h} cm /${info.alias} Do Q`);
   return true;
  };
  const header=(title,sub,num)=>{
   rect(0,0,W,74,'0.06 0.09 0.16');
   rect(0,74,W,3,'0.15 0.39 0.92');
   txt(title,42,34,'F2',20,'0.97 0.98 0.99');
   txt(sub,42,56,'F1',11,'0.58 0.64 0.72');
   txt(`SLIDE ${num} / 6`,W-118,46,'F2',10,'0.38 0.65 0.98');
  };
  const footer=(num)=>{
   rect(42,H-30,W-84,0.8,'0.8 0.84 0.88');
   txt(`${data.tripName}  |  ${data.dates}`,42,H-14,'F1',9,'0.39 0.45 0.55');
   txt(`${num} / 6`,W-68,H-14,'F2',9,'0.39 0.45 0.55');
  };
  return{ops,usedImgs,rect,txt,txtBlock,drawImg,header,footer};
 };

 // Slide 1: Place Staying + City Picture 1
 {
  const p=mkPage(),s1=data.slide1;
  p.rect(0,0,W,H,'0.06 0.09 0.16');
  p.rect(42,46,72,4,'0.23 0.51 0.96');
  p.txt('TRIP PRESENTATION  |  ACCOMMODATION & DESTINATION',42,74,'F2',10,'0.58 0.76 0.99');
  const titleLines=p.txtBlock(s1.stayName,42,126,24,36,'F2',29,'0.98 0.98 0.99',3);
  const afterTitle=126+titleLines*36+8;
  p.txt(`${s1.cityName}  (${s1.regionLabel})`,42,afterTitle,'F2',14,'0.38 0.65 0.98');
  p.txtBlock(`Staying: ${s1.lodgingType} - ${s1.fullAddr}`,42,afterTitle+28,46,16,'F1',11,'0.8 0.84 0.89',2);
  p.rect(42,350,410,126,'0.11 0.16 0.25','0.2 0.27 0.38',1);
  p.txt('TRIP SNAPSHOT',60,374,'F2',10,'0.58 0.76 0.99');
  p.txt(`Trip: ${clean(s1.tripName).slice(0,44)}`,60,398,'F2',11,'0.95 0.96 0.98');
  p.txt(`Dates: ${s1.dates}`,60,418,'F1',10.5,'0.82 0.86 0.92');
  p.txt(`Mode: ${s1.transport}  |  Party: ${s1.party}`,60,438,'F1',10.5,'0.82 0.86 0.92');
  p.txt(`Climate: ${s1.weather}`,60,458,'F1',10.5,'0.82 0.86 0.92');

  p.rect(476,46,442,430,'0.12 0.17 0.26','0.25 0.34 0.48',1.5);
  if(!p.drawImg(imgs.slide1,484,54,426,380)){
   p.rect(484,54,426,380,'0.15 0.22 0.34');
   p.txt(s1.cityName,520,240,'F2',24,'0.95 0.97 0.99');
  }
  p.rect(484,434,426,34,'0.08 0.11 0.18');
  p.txt(clean(s1.picCaption).slice(0,56),496,455,'F3',10,'0.8 0.85 0.9');
  p.txt('1 / 6',W-68,H-16,'F2',9,'0.58 0.64 0.72');
  pages.push(p);
 }

 // Slide 2: Second City Picture + What to Do Description
 {
  const p=mkPage(),s2=data.slide2;
  p.rect(0,0,W,H,'0.97 0.98 0.99');
  p.header(`Discover ${s2.cityName}`,`${s2.regionLabel}  |  City Guide & What to Do`,2);
  p.rect(42,98,396,356,'1 1 1','0.84 0.88 0.92',1);
  if(!p.drawImg(imgs.slide2,50,106,380,308)){
   p.rect(50,106,380,308,'0.12 0.18 0.28');
   p.txt(s2.cityName,150,260,'F2',20,'0.95 0.97 0.99');
  }
  p.txt(clean(s2.picCaption).slice(0,52),54,436,'F3',10,'0.35 0.42 0.52');

  p.rect(458,98,460,136,'1 1 1','0.84 0.88 0.92',1);
  p.txt('CITY OVERVIEW',476,120,'F2',10,'0.15 0.39 0.92');
  p.txtBlock(s2.description,476,140,62,15,'F1',10.5,'0.15 0.2 0.28',6);

  p.rect(458,248,460,206,'1 1 1','0.84 0.88 0.92',1);
  p.txt(`WHAT TO DO IN ${clean(s2.cityName).toUpperCase().slice(0,26)}`,476,270,'F2',10,'0.15 0.39 0.92');
  let hy=292;
  for(const hl of s2.highlights.slice(0,5)){
   p.rect(476,hy-7,6,6,'0.15 0.39 0.92');
   const n=p.txtBlock(hl,490,hy,60,14,'F1',10,'0.15 0.2 0.28',2);
   hy+=n*14+8;
   if(hy>442)break;
  }
  p.rect(42,468,876,30,'0.93 0.95 0.98','0.84 0.88 0.92',0.8);
  p.txt(s2.facts.slice(0,3).join('   |   ').slice(0,118),54,487,'F1',9.5,'0.25 0.32 0.42');
  p.footer(2);
  pages.push(p);
 }

 // Slides 3-5: Locations & Activities Around the City
 data.slides3to5.forEach((sl,idx)=>{
  const p=mkPage(),slideNum=3+idx;
  p.rect(0,0,W,H,'0.97 0.98 0.99');
  p.header(sl.title,sl.subtitle,slideNum);
  const items=sl.items.slice(0,4),count=items.length,topY=96,gap=14,availH=H-44-topY,cardH=M.floor((availH-gap*(count-1))/count);
  items.forEach((it,ci)=>{
   const cy=topY+ci*(cardH+gap);
   p.rect(42,cy,W-84,cardH,'1 1 1','0.82 0.86 0.91',1);
   p.rect(42,cy,6,cardH,ci%2===0?'0.15 0.39 0.92':'0.06 0.46 0.43');
   const thumb=it.imgDataUrl?imgs.thumbs?.[it.imgDataUrl]:null;
   const hasThumb=thumb&&cardH>=82;
   const textX=hasThumb?196:64,textMax=hasThumb?98:116;
   if(hasThumb){
    const tw=118,th=M.min(cardH-18,86);
    p.drawImg(thumb,62,cy+M.floor((cardH-th)/2),tw,th);
   }
   p.txt(clean(it.name).slice(0,56),textX,cy+24,'F2',13.5,'0.06 0.09 0.16');
   p.txt(clean([it.meta,it.badges?.join(' | ')].filter(Boolean).join('  -  ')).slice(0,95),textX,cy+42,'F2',9.5,'0.15 0.39 0.92');
   const maxDescL=cardH>=110?3:2;
   p.txtBlock(it.desc,textX,cy+60,textMax,14,'F1',10,'0.24 0.3 0.39',maxDescL);
  });
  p.footer(slideNum);
  pages.push(p);
 });

 // Slide 6: Summary of Trip Cost Based on Estimates
 {
  const p=mkPage(),s6=data.slide6;
  p.rect(0,0,W,H,'0.97 0.98 0.99');
  p.header('Trip Cost Estimate Summary',`${data.cityName}  |  ${s6.days} day${s6.days===1?'':'s'} for ${s6.party} traveler${s6.party===1?'':'s'} (USD Estimates)`,6);

  // 4 KPI Cards
  const kpis=[
   ['ESTIMATED GRAND TOTAL',U.usd2(s6.grandTotal),`${s6.days}d x ${s6.party} traveler${s6.party===1?'':'s'}`,'0.15 0.39 0.92'],
   ['PER TRAVELER',U.usd2(s6.perPerson),'Total / party size','0.06 0.46 0.43'],
   ['AVERAGE PER DAY',U.usd2(s6.perDay),'Grand total / trip days','0.39 0.4 0.95'],
   ['CARD / CASH SPLIT',`${s6.cardPct}% / ${s6.cashPct}%`,`${U.usd(s6.cardAmt)} card | ${U.usd(s6.cashAmt)} cash`,'0.85 0.47 0.02']
  ];
  kpis.forEach((k,i)=>{
   const kx=42+i*222;
   p.rect(kx,96,210,82,'1 1 1','0.82 0.86 0.91',1);
   p.rect(kx,96,210,4,k[3]);
   p.txt(k[0],kx+14,118,'F2',9,'0.39 0.45 0.55');
   p.txt(k[1],kx+14,146,'F2',19,'0.06 0.09 0.16');
   p.txt(k[2],kx+14,166,'F1',9.5,'0.35 0.42 0.52');
  });

  // Left: Itemized Estimate Breakdown
  p.rect(42,196,544,234,'1 1 1','0.82 0.86 0.91',1);
  p.txt('ESTIMATED COST BREAKDOWN',60,220,'F2',10.5,'0.15 0.39 0.92');
  p.rect(60,232,508,24,'0.93 0.95 0.98');
  p.txt('CATEGORY',68,248,'F2',9,'0.25 0.32 0.42');
  p.txt('ESTIMATE',492,248,'F2',9,'0.25 0.32 0.42');
  s6.rows.forEach((r,i)=>{
   const ry=262+i*42;
   p.txt(clean(r.label).slice(0,56),68,ry+14,'F2',10.5,'0.08 0.12 0.2');
   p.txt(clean(r.detail).slice(0,60),68,ry+29,'F1',9,'0.39 0.45 0.55');
   p.txt(U.usd2(r.amt),492,ry+18,'F2',11,'0.08 0.12 0.2');
   p.rect(60,ry+38,508,0.6,'0.88 0.91 0.94');
  });
  p.rect(60,392,508,28,'0.06 0.09 0.16');
  p.txt('TOTAL ESTIMATED TRIP COST',70,410,'F2',10.5,'0.97 0.98 0.99');
  p.txt(U.usd2(s6.grandTotal),486,410,'F2',12,'0.38 0.65 0.98');

  // Right: Share Allocation Bar + Coverage & Currency Notes
  p.rect(604,196,314,234,'1 1 1','0.82 0.86 0.91',1);
  p.txt('COST ALLOCATION & NOTES',622,220,'F2',10.5,'0.15 0.39 0.92');
  let bx=622;const barW=278;
  s6.shares.forEach((sh,i)=>{
   const sw=i===s6.shares.length-1?M.max(0,622+barW-bx):M.round(barW*sh.pct/100);
   if(sw>0){p.rect(bx,236,sw,18,sh.rgb);bx+=sw}
  });
  let sy=274;
  for(const sh of s6.shares){
   p.rect(622,sy-8,8,8,sh.rgb);
   p.txt(`${sh.label}: ${sh.pct}% (${U.usd(sh.amt)})`,636,sy,'F1',9.5,'0.15 0.2 0.28');
   sy+=16;
  }
  p.rect(622,326,278,0.8,'0.88 0.91 0.94');
  p.txt('COVERAGE & LOCAL TAX NOTES',622,344,'F2',9,'0.39 0.45 0.55');
  let ny=360;
  for(const c of s6.cov){
   const n=p.txtBlock(c,622,ny,42,12,'F1',8.5,'0.25 0.32 0.42',2);
   ny+=n*12+4;if(ny>415)break;
  }
  p.rect(42,442,876,54,'0.93 0.95 0.98','0.82 0.86 0.91',0.8);
  p.txtBlock(`Tax & Currency Guidance: ${s6.currencyNote||'Verify local taxes, lodging resort fees, and payment card foreign transaction terms.'}`,56,462,122,14,'F1',9.5,'0.2 0.25 0.33',2);
  p.footer(6);
  pages.push(p);
 }

 const kids=[];
 for(const pg of pages){
  const st=pg.ops.join('\n'),sid=objs.length+1,pid=sid+1;
  objs.push(`<< /Length ${st.length} >>\nstream\n${st}\nendstream`);
  const xDict=pg.usedImgs.size?` /XObject << ${[...pg.usedImgs].map(i=>`/${i.alias} ${i.id} 0 R`).join(' ')} >>`:'';
  objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >>${xDict} >> /Contents ${sid} 0 R >>`);
  kids.push(`${pid} 0 R`);
 }
 objs[1]=`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;

 const chunks=[new Uint8Array([0x25,0x50,0x44,0x46,0x2D,0x31,0x2E,0x34,0x0A,0x25,0xE2,0xE3,0xCF,0xD3,0x0A])],offs=[0];
 let totalLen=chunks[0].length;
 const pushStr=s=>{const b=enc.encode(s);chunks.push(b);totalLen+=b.length};
 objs.forEach((o,i)=>{
  offs.push(totalLen);
  pushStr(`${i+1} 0 obj\n`);
  if(o instanceof Uint8Array){chunks.push(o);totalLen+=o.length;pushStr('\nendobj\n')}
  else pushStr(`${o}\nendobj\n`);
 });
 const xref=totalLen;
 let tail=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`;
 for(let i=1;i<offs.length;i++)tail+=String(offs[i]).padStart(10,'0')+' 00000 n \n';
 tail+=`trailer\n<< /Size ${objs.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 pushStr(tail);

 const out=new Uint8Array(totalLen);let pos=0;
 for(const c of chunks){out.set(c,pos);pos+=c.length}
 return out;
}

async function exportTripPresentation(t){
 try{
  tst('Generating presentation .pdf…');
  const data=buildPresData(t);
  const s1Img=await dataUrlToJpeg(data.slide1.picDataUrl,920,740)||renderCitySkylineJpeg(data.cityName,data.regionLabel,t.climate);
  const s2Img=await dataUrlToJpeg(data.slide2.picDataUrl,800,640)||renderCityMapJpeg(data,LOCS.filter(l=>(t.states||[]).includes(l.stateCode)||(l.city||'').toLowerCase().includes(data.cityName.toLowerCase())));
  const thumbs=O.create(null);
  const thumbUrls=[...new Set(data.slides3to5.flatMap(sl=>sl.items.map(it=>it.imgDataUrl)).filter(Boolean))];
  for(const du of thumbUrls){const jp=await dataUrlToJpeg(du,320,240);if(jp)thumbs[du]=jp}
  const pdfBytes=assemblePresPdf(data,{slide1:s1Img,slide2:s2Img,thumbs});
  dl(pdfBytes,SC.fname(`${t.name}-presentation`,'pdf'),'application/pdf');
  tst('Exported presentation .pdf');
 }catch(e){
  tst('Failed to export presentation .pdf');
 }
}

// New Urbanism style (new-urbanism-SKILL.md) palette/fonts for .pptx
const XP={'002856':'1F2A1C','001D40':'2E3D2A','0072CE':'B19C25','60A5FA':'92C95E','B45309':'B19C25','1E4976':'4A6044','0F172A':'1F2A1C','1E293B':'1F2A1C','334155':'1F2A1C','475569':'667561','94A3B8':'A9B8A3','CBD5E1':'C9D4C3','E2E8F0':'C9D4C3','EEF2F7':'EEF3EA','F5F7FA':'EEF3EA','F8FAFC':'FAFCF7','FFFFFF':'FAFCF7'},xc=c=>XP[c]||c;
const xf=sz=>sz>=1600?'Playfair Display':'Inter';
// Trip PowerPoint (.pptx) Export
let _crcTbl=null;
function crc32(u8){
 if(!_crcTbl){_crcTbl=new Uint32Array(256);for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);_crcTbl[i]=c>>>0}}
 let crc=0xFFFFFFFF;
 for(let i=0;i<u8.length;i++)crc=_crcTbl[(crc^u8[i])&0xFF]^(crc>>>8);
 return (crc^0xFFFFFFFF)>>>0;
}
function buildZip(entries){
 const enc=new TextEncoder(),lfhs=[],cds=[];
 let off=0,cdSize=0;
 const now=new Date(),dosTime=((now.getHours()&31)<<11)|((now.getMinutes()&63)<<5)|((now.getSeconds()>>1)&31);
 const dosDate=(((M.max(1980,now.getFullYear())-1980)&127)<<9)|(((now.getMonth()+1)&15)<<5)|(now.getDate()&31);
 const w16=(dv,p,v)=>dv.setUint16(p,v,true),w32=(dv,p,v)=>dv.setUint32(p,v>>>0,true);
 for(const e of entries){
  const nm=enc.encode(e.name),dt=typeof e.data==='string'?enc.encode(e.data):e.data,cr=crc32(dt),sz=dt.length;
  const lh=new Uint8Array(30+nm.length),ldv=new DataView(lh.buffer);
  w32(ldv,0,0x04034B50);w16(ldv,4,20);w16(ldv,6,0x0800);w16(ldv,8,0);w16(ldv,10,dosTime);w16(ldv,12,dosDate);
  w32(ldv,14,cr);w32(ldv,18,sz);w32(ldv,22,sz);w16(ldv,26,nm.length);w16(ldv,28,0);lh.set(nm,30);
  lfhs.push(lh,dt);
  const cd=new Uint8Array(46+nm.length),cdv=new DataView(cd.buffer);
  w32(cdv,0,0x02014B50);w16(cdv,4,20);w16(cdv,6,20);w16(cdv,8,0x0800);w16(cdv,10,0);w16(cdv,12,dosTime);w16(cdv,14,dosDate);
  w32(cdv,16,cr);w32(cdv,20,sz);w32(cdv,24,sz);w16(cdv,28,nm.length);w16(cdv,30,0);w16(cdv,32,0);w16(cdv,34,0);w16(cdv,36,0);w32(cdv,38,0);w32(cdv,42,off);
  cd.set(nm,46);cds.push(cd);off+=lh.length+sz;cdSize+=cd.length;
 }
 const eocd=new Uint8Array(22),edv=new DataView(eocd.buffer);
 w32(edv,0,0x06054B50);w16(edv,4,0);w16(edv,6,0);w16(edv,8,entries.length);w16(edv,10,entries.length);w32(edv,12,cdSize);w32(edv,16,off);w16(edv,20,0);
 const out=new Uint8Array(off+cdSize+22);let p=0;
 for(const b of lfhs){out.set(b,p);p+=b.length}
 for(const b of cds){out.set(b,p);p+=b.length}
 out.set(eocd,p);
 return out;
}
function buildPptx(t){
 const u=un(),pd=buildPresData(t),cal=RL.buildCalData([t],u).trips[0],mCfg=mc(t);
 const xmlEsc=s=>String(s??'').replace(CTL,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
 const rectSp=(id,nm,x,y,cx,cy,fill,line=null,lw=12700,rnd=0)=>{
  const geom=rnd?'roundRect':'rect',av=rnd?`<a:avLst><a:gd name="adj" fmla="val ${rnd}"/></a:avLst>`:'<a:avLst/>';
  const fl=fill?`<a:solidFill><a:srgbClr val="${xc(fill)}"/></a:solidFill>`:'<a:noFill/>';
  const ln=line?`<a:ln w="${lw}"><a:solidFill><a:srgbClr val="${xc(line)}"/></a:solidFill></a:ln>`:'<a:ln><a:noFill/></a:ln>';
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${xmlEsc(nm)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="${geom}">${av}</a:prstGeom>${fl}${ln}</p:spPr></p:sp>`;
 };
 const txtSp=(id,nm,x,y,cx,cy,paras,opts={})=>{
  const anchor=opts.anchor||'t',lI=opts.lIns??72000,rI=opts.rIns??72000,tI=opts.tIns??45000,bI=opts.bIns??45000;
  const body=paras.map(p=>{
   const sz=p.size||1200,al=p.align||'l',sa=p.spaceAfter??80,col=p.color||'0F172A',bld=p.bold?' b="1"':'',it=p.italic?' i="1"':'';
   const runs=Array.isArray(p.runs)?p.runs:[{text:p.text??'',size:sz,color:col,bold:p.bold,italic:p.italic}];
   const rXml=runs.map(r=>{
    const rSz=r.size||sz,rCol=r.color||col,rB=r.bold?' b="1"':'',rI2=r.italic?' i="1"':'';
    return `<a:r><a:rPr lang="en-US" sz="${rSz}"${rB}${rI2} dirty="0"><a:solidFill><a:srgbClr val="${xc(rCol)}"/></a:solidFill><a:latin typeface="${xf(rSz)}"/><a:ea typeface="${xf(rSz)}"/><a:cs typeface="${xf(rSz)}"/></a:rPr><a:t>${xmlEsc(r.text)}</a:t></a:r>`;
   }).join('');
   return `<a:p><a:pPr algn="${al}"><a:spcAft><a:spcPts val="${sa*10}"/></a:spcAft><a:buNone/></a:pPr>${rXml}<a:endParaRPr lang="en-US" sz="${sz}"${bld}${it}/></a:p>`;
  }).join('');
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${xmlEsc(nm)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="${lI}" tIns="${tI}" rIns="${rI}" bIns="${bI}" anchor="${anchor}"/><a:lstStyle/>${body}</p:txBody></p:sp>`;
 };
 const media=[],mediaMap=new Map(),usedExts=new Map();
 const mimeMap={jpeg:'jpg',jpg:'jpg',png:'png',gif:'gif',webp:'webp',bmp:'bmp'};
 const mimeTypeMap={jpg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',bmp:'image/bmp'};
 const addImg=du=>{
  if(!du||typeof du!=='string')return null;
  if(mediaMap.has(du))return mediaMap.get(du);
  const m=du.match(/^data:image\/(jpeg|jpg|png|gif|webp|bmp);base64,([A-Za-z0-9+/=\s]+)$/i);
  if(!m)return null;
  const ext=mimeMap[m[1].toLowerCase()];
  if(!ext)return null;
  try{
   const raw=atob(m[2].replace(/\s+/g,'')),bytes=new Uint8Array(raw.length);
   for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
   const file=`image${media.length+1}.${ext}`;
   media.push({file,bytes});
   mediaMap.set(du,file);
   usedExts.set(ext,mimeTypeMap[ext]);
   return file;
  }catch(_){return null}
 };
 const picSp=(id,nm,x,y,cx,cy,rId)=>`<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${xmlEsc(nm)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 6000"/></a:avLst></a:prstGeom><a:ln w="12700"><a:solidFill><a:srgbClr val="${xc('CBD5E1')}"/></a:solidFill></a:ln></p:spPr></p:pic>`;
 const wrapSld=(bg,sps)=>`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${xc(bg)}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${sps.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;

 const slides=[];
 // Slide 1: Title of Location
 {
  const sps=[];let id=2;
  const tSz=t.name.length>38?2800:(t.name.length>28?3200:4000);
  sps.push(rectSp(id++,'AccentBar',0,0,12192000,150000,'0072CE'));
  sps.push(rectSp(id++,'BottomBar',0,6680000,12192000,178000,'001D40'));
  sps.push(txtSp(id++,'Eyebrow',762000,820000,10668000,380000,[{text:'RC TRAVEL  ·  TRIP PRESENTATION',size:1200,bold:true,color:'60A5FA',spaceAfter:0}]));
  sps.push(txtSp(id++,'LocationTitle',762000,1300000,10668000,1750000,[
   {text:t.name,size:tSz,bold:true,color:'FFFFFF',spaceAfter:120},
   {text:pd.regionLabel,size:2000,bold:false,color:'CBD5E1',spaceAfter:0}
  ]));
  sps.push(rectSp(id++,'Divider',762000,3220000,2400000,55000,'0072CE'));
  sps.push(rectSp(id++,'SummaryCard',762000,3550000,10668000,2650000,'001D40','1E4976',12700,25000));
  const partyLbl=`${pd.party} traveler${pd.party===1?'':'s'}`,nightStays=[],seenSt=new Set();
  for(const d of(t.days||[])){const dl=dayLodging(t,d);if(dl&&!seenSt.has(dl.name.toLowerCase())){seenSt.add(dl.name.toLowerCase());nightStays.push(dl)}}
  const stayDisp=nightStays.length?(nightStays.length===1?`${nightStays[0].name}${nightStays[0].address?' ('+nightStays[0].address+')':''}`:nightStays.map(x=>x.name).join(' · ')):`${pd.slide1.stayName} (${pd.slide1.fullAddr})`;
  sps.push(txtSp(id++,'SummaryText',980000,3700000,10232000,2350000,[
   {runs:[{text:'Dates:  ',size:1300,bold:true,color:'60A5FA'},{text:pd.dates,size:1300,color:'F8FAFC'}],spaceAfter:95},
   {runs:[{text:'Base / Lodging:  ',size:1300,bold:true,color:'60A5FA'},{text:stayDisp,size:1300,color:'F8FAFC'}],spaceAfter:95},
   {runs:[{text:'Travel Mode & Party:  ',size:1300,bold:true,color:'60A5FA'},{text:`${mCfg.l}  ·  ${partyLbl}  ·  ${pd.slide1.lodgingType}`,size:1300,color:'F8FAFC'}],spaceAfter:95},
   {runs:[{text:'Expected Weather:  ',size:1300,bold:true,color:'60A5FA'},{text:pd.slide1.weather,size:1300,color:'F8FAFC'}],spaceAfter:0}
  ],{anchor:'ctr'}));
  sps.push(txtSp(id++,'Footer',762000,6680000,10668000,178000,[{text:`Offline North America Trip Planner  ·  Slide 1`,size:950,color:'94A3B8',spaceAfter:0}],{anchor:'ctr',tIns:0,bIns:0}));
  slides.push({xml:wrapSld('002856',sps),rels:[]});
 }

 // Slide 2: Description of Location & Description of Area
 {
  const sps=[];let id=2;
  sps.push(rectSp(id++,'HeaderBar',0,0,12192000,960000,'002856'));
  sps.push(rectSp(id++,'HeaderLine',0,960000,12192000,55000,'0072CE'));
  sps.push(txtSp(id++,'HeaderTitle',550000,140000,11092000,720000,[
   {text:'Location & Area Overview',size:2400,bold:true,color:'FFFFFF',spaceAfter:30},
   {text:`${pd.cityName}  ·  ${pd.regionLabel}  ·  ${pd.dates}`,size:1200,color:'CBD5E1',spaceAfter:0}
  ],{anchor:'ctr',tIns:0,bIns:0}));

  // Left card: Description of the location
  sps.push(rectSp(id++,'LocCard',550000,1260000,5396000,4980000,'FFFFFF','CBD5E1',12700,20000));
  sps.push(rectSp(id++,'LocCardTop',550000,1260000,5396000,75000,'002856'));
  const locParas=[
   {text:`About ${pd.cityName}`,size:1600,bold:true,color:'002856',spaceAfter:90},
   {text:pd.slide2.description,size:1150,color:'1E293B',spaceAfter:120},
   {text:'Location Highlights',size:1300,bold:true,color:'0072CE',spaceAfter:60}
  ];
  for(const hl of pd.slide2.highlights.slice(0,5))locParas.push({text:`•  ${hl}`,size:1050,color:'334155',spaceAfter:55});
  sps.push(txtSp(id++,'LocBody',730000,1450000,5036000,4620000,locParas));

  // Right card: Description of the area
  const stObjs=(t.states||[]).map(c=>RF.sm[c]).filter(Boolean);
  const stList=stObjs.length?stObjs:[pd.s0];
  const tzLines=[...new Set(stList.map(s=>`${s.name}: ${s.tz}${s.tzNote?' ('+s.tzNote+')':''}`))];
  const driveLines=[...new Set(stList.map(s=>stList.length>1?`${s.name}: ${s.drive}`:s.drive))];
  const taxLines=[...new Set(stList.map(s=>stList.length>1?`${s.name}: ${s.tax}`:s.tax))];
  const ctys=[...new Set(stList.map(s=>s.country==='CA'?'Canada':s.country==='MX'?'Mexico':'United States'))];
  const areaLocs=LOCS.filter(l=>(t.states||[]).includes(l.stateCode)||(l.city||'').toLowerCase().includes(pd.cityName.toLowerCase())).slice(0,4);
  const areaSummary=`${pd.regionLabel} (${ctys.join(', ')}) spans ${stList.length} destination region${stList.length===1?'':'s'}. Seasonal profile is ${cap(t.climate.band)} (${U.fmtT(t.climate.lowC,u)} to ${U.fmtT(t.climate.highC,u)}, ${t.climate.rainPct}% rain chance).`;

  sps.push(rectSp(id++,'AreaCard',6246000,1260000,5396000,4980000,'FFFFFF','CBD5E1',12700,20000));
  sps.push(rectSp(id++,'AreaCardTop',6246000,1260000,5396000,75000,'0072CE'));
  const areaParas=[
   {text:`About the Area (${pd.regionLabel})`,size:1600,bold:true,color:'002856',spaceAfter:90},
   {text:areaSummary,size:1150,color:'1E293B',spaceAfter:110},
   {runs:[{text:'Driving & Transit:  ',size:1100,bold:true,color:'002856'},{text:driveLines.join(' · '),size:1100,color:'334155'}],spaceAfter:75},
   {runs:[{text:'Time Zone & DST:  ',size:1100,bold:true,color:'002856'},{text:tzLines.join(' · '),size:1100,color:'334155'}],spaceAfter:75},
   {runs:[{text:'Local Tax / Norms:  ',size:1100,bold:true,color:'002856'},{text:taxLines.join(' · '),size:1100,color:'334155'}],spaceAfter:95}
  ];
  if(areaLocs.length){
   areaParas.push({text:'Saved Area Spots',size:1200,bold:true,color:'0072CE',spaceAfter:55});
   for(const l of areaLocs)areaParas.push({text:`•  ${l.name} (${cap(l.category)}${l.city?', '+l.city:''})`,size:1050,color:'334155',spaceAfter:45});
  }
  sps.push(txtSp(id++,'AreaBody',6426000,1450000,5036000,4620000,areaParas));
  sps.push(txtSp(id++,'Footer2',550000,6360000,11092000,320000,[{text:`${t.name}  ·  Location & Area Overview  ·  Slide 2`,size:950,color:'475569',spaceAfter:0}]));
  slides.push({xml:wrapSld('F5F7FA',sps),rels:[]});
 }

 // Slides 3+: One or more slides per day with timing schedule, each activity & stop photos
 const blkCols={morning:'B45309',afternoon:'0072CE',evening:'002856'};
 const s0=pd.s0,topY=1490000,availH=4770000,gap=100000,PHOTO_MIN_H=1220000,TEXT_MIN_H=820000;
 (cal?.days||[]).forEach((d,di)=>{
  const rawDay=t.days?.[di]||{date:d.date,stops:[]};
  const an=RL.dayAn(rawDay,t,s0);
  const sunStr=an.sun&&!an.sun.polar?`Sun ${fT(an.sun.sr,u)}–${fT(an.sun.ss,u)}`:(an.sun?.polar==='day'?'24h Daylight':'Polar Night');
  const stops=d.stops||[];
  const items=stops.map(s=>{
   const rawStop=(rawDay.stops||[]).find(x=>x.id===s.id)||s;
   const loc=rawStop.locationId?LDB.get(rawStop.locationId):LOCS.find(l=>l.name.toLowerCase()===s.name.toLowerCase());
   const imgAsset=(loc?.assets||[]).find(a=>a.type==='image'&&a.dataUrl);
   const mediaFile=imgAsset?addImg(imgAsset.dataUrl):null;
   return{s,loc,mediaFile,needH:mediaFile?PHOTO_MIN_H:TEXT_MIN_H};
  });
  const chunks=[];
  if(!items.length)chunks.push([]);
  else{
   let cur=[],usedH=0;
   for(const it of items){
    const addH=(cur.length?gap:0)+it.needH;
    if(cur.length&&usedH+addH>availH){chunks.push(cur);cur=[it];usedH=it.needH}
    else{usedH+=addH;cur.push(it)}
   }
   if(cur.length)chunks.push(cur);
  }

  chunks.forEach((chunk,ci)=>{
   const sps=[],slideRels=[];let id=2,relId=2;
   const slideNum=slides.length+1;
   const cont=chunks.length>1?` (Part ${ci+1}/${chunks.length})`:'';
   sps.push(rectSp(id++,'DayHeader',0,0,12192000,960000,'002856'));
   sps.push(rectSp(id++,'DayLine',0,960000,12192000,55000,'0072CE'));
   sps.push(txtSp(id++,'DayTitle',550000,130000,7200000,720000,[
    {text:`Day ${d.dayNumber} — ${fDN(d.date,u)}${cont}`,size:2300,bold:true,color:'FFFFFF',spaceAfter:30},
    {text:`${t.name}  ·  ${pd.regionLabel}`,size:1150,color:'CBD5E1',spaceAfter:0}
   ],{anchor:'ctr',tIns:0,bIns:0}));
   sps.push(txtSp(id++,'DayMeta',7750000,130000,3892000,720000,[
    {text:`${stops.length} activit${stops.length===1?'y':'ies'}  ·  ${d.plannedMin}m planned`,size:1300,bold:true,color:'60A5FA',align:'r',spaceAfter:30},
    {text:sunStr,size:1150,color:'E2E8F0',align:'r',spaceAfter:0}
   ],{anchor:'ctr',tIns:0,bIns:0}));

   const dl=dayLodging(t,rawDay);
   sps.push(rectSp(id++,'LodgBar',550000,1070000,11092000,330000,'FFFFFF','CBD5E1',12700,14000));
   sps.push(rectSp(id++,'LodgAccent',550000,1070000,105000,330000,'0072CE'));
   sps.push(txtSp(id++,'LodgTxt',720000,1070000,10800000,330000,[{runs:[{text:'Night Lodging:  ',size:1100,bold:true,color:'0072CE'},{text:dl?`${dl.name}${dl.address?'  ·  '+dl.address:''}`:'Not set',size:1100,bold:!!dl,color:dl?'0F172A':'475569'}],spaceAfter:0}],{anchor:'ctr',tIns:0,bIns:0}));

   if(!chunk.length){
    sps.push(rectSp(id++,'OpenCard',550000,1520000,11092000,4420000,'FFFFFF','CBD5E1',12700,20000));
    sps.push(rectSp(id++,'OpenAccent',550000,1520000,110000,4420000,'0072CE'));
    sps.push(txtSp(id++,'OpenTxt',860000,1800000,10400000,3720000,[
     {text:`Day ${d.dayNumber} — ${fDN(d.date,u)}`,size:1250,bold:true,color:'0072CE',spaceAfter:50},
     {text:'Flexible / Open Day',size:2200,bold:true,color:'002856',spaceAfter:100},
     {text:`No fixed activities are scheduled for Day ${d.dayNumber} (${fDN(d.date,u)}).`,size:1350,color:'334155',spaceAfter:90},
     {text:`Timing: Open schedule  ·  Daylight ${sunStr}  ·  Trip pace: ${(RF.paces[t.pace]||RF.paces.balanced).l}  ·  Weather: ${pd.slide1.weather}`,size:1200,color:'475569',spaceAfter:0}
    ]));
   }else{
    const n=chunk.length,baseTot=chunk.reduce((a,x)=>a+x.needH,0)+gap*(n-1),extra=M.max(0,availH-baseTot),pad=M.floor(extra/n);
    const tSz=n>=5?1150:1280,subSz=n>=5?950:1040;
    let ry=topY;
    chunk.forEach((it,idx)=>{
     const s=it.s,loc=it.loc,col=blkCols[s.block]||'0072CE';
     const maxH=it.mediaFile?1450000:960000,rowH=M.min(maxH,it.needH+pad);
     const flags=[s.open&&s.close&&`Open ${s.open}–${s.close}`,s.booking&&'Booking req.',s.outdoor&&'Outdoor',s.dogFriendly&&'Dog friendly',s.transitMin!=null&&`Transit +${s.transitMin}m`,s.closedDates&&`Closed ${s.closedDates}`].filter(Boolean);
     const details=[loc?.category&&cap(loc.category),...flags].filter(Boolean);
     const noteSnip=loc?.notes?loc.notes.replace(CTL,' ').trim().slice(0,it.mediaFile?140:115):'';
     const fallbackDesc=!details.length&&!noteSnip?`${cap(s.block)} activity (${s.minutes}m)`:'';
     const showNotes=Boolean(noteSnip&&(n<=5||it.mediaFile));

     sps.push(rectSp(id++,'RowBg'+idx,550000,ry,11092000,rowH,'FFFFFF','CBD5E1',12700,14000));
     sps.push(rectSp(id++,'RowAccent'+idx,550000,ry,105000,rowH,col));
     sps.push(rectSp(id++,'TimeBox'+idx,655000,ry,2650000,rowH,'EEF2F7','CBD5E1',10000));
     sps.push(txtSp(id++,'TimeTxt'+idx,715000,ry+25000,2530000,rowH-50000,[
      {text:`Day ${d.dayNumber} · ${fDN(d.date,u)}`,size:subSz-50,bold:true,color:'475569',spaceAfter:25},
      {text:`${s.startTime} – ${s.endTime}`,size:tSz,bold:true,color:'002856',spaceAfter:25},
      {text:`${s.minutes}m  ·  ${cap(s.block)}`,size:subSz,bold:true,color:col,spaceAfter:0}
     ],{anchor:'ctr',lIns:35000,rIns:35000,tIns:20000,bIns:20000}));

     let actW=8120000;
     if(it.mediaFile){
      const rId='rId'+(relId++);
      slideRels.push({rId,target:'../media/'+it.mediaFile});
      const picH=rowH-140000,picW=M.min(2200000,M.round(picH*1.48)),picX=11642000-picW-90000,picY=ry+70000;
      sps.push(picSp(id++,'StopPic'+idx,picX,picY,picW,picH,rId));
      actW=picX-3400000-100000;
     }

     const actParas=[{text:s.name,size:tSz+50,bold:true,color:'0F172A',spaceAfter:details.length||fallbackDesc||showNotes?35:0}];
     if(details.length)actParas.push({text:details.join('  ·  '),size:subSz,bold:true,color:'0072CE',spaceAfter:showNotes?25:0});
     else if(fallbackDesc)actParas.push({text:fallbackDesc,size:subSz,color:'475569',spaceAfter:0});
     if(showNotes)actParas.push({text:noteSnip,size:subSz-50,color:'475569',spaceAfter:0});
     sps.push(txtSp(id++,'ActTxt'+idx,3400000,ry+25000,actW,rowH-50000,actParas,{anchor:'ctr',lIns:60000,rIns:60000,tIns:20000,bIns:20000}));
     ry+=rowH+gap;
    });
   }
   sps.push(txtSp(id++,'Footer'+slideNum,550000,6380000,11092000,300000,[{text:`${t.name}  ·  Day ${d.dayNumber} Schedule${cont}  ·  Slide ${slideNum}`,size:950,color:'475569',spaceAfter:0}]));
   slides.push({xml:wrapSld('F5F7FA',sps),rels:slideRels});
  });
 });

 // Final Slide: What to Wear & Clothing Guide
 {
  const sps=[];let id=2;
  const slideNum=slides.length+1;
  sps.push(rectSp(id++,'HeaderBar',0,0,12192000,960000,'002856'));
  sps.push(rectSp(id++,'HeaderLine',0,960000,12192000,55000,'0072CE'));
  sps.push(txtSp(id++,'HeaderTitle',550000,140000,11092000,720000,[
   {text:'What to Wear & Clothing Guide',size:2400,bold:true,color:'FFFFFF',spaceAfter:30},
   {text:`${pd.cityName}  ·  ${pd.slide1.weather}  ·  ${pd.dates}`,size:1200,color:'CBD5E1',spaceAfter:0}
  ],{anchor:'ctr',tIns:0,bIns:0}));

  const rawCloth=(t.packing||[]).filter(p=>p.category==='clothing');
  const clothList=rawCloth.length?rawCloth:RL.genPack(t).filter(p=>p.category==='clothing');
  const maxShow=13,shownCloth=clothList.slice(0,maxShow),extraCloth=clothList.length-shownCloth.length;
  const cSz=shownCloth.length>9?1000:1100,cGap=shownCloth.length>9?35:55;

  sps.push(rectSp(id++,'WearListCard',550000,1260000,5396000,4980000,'FFFFFF','CBD5E1',12700,20000));
  sps.push(rectSp(id++,'WearListTop',550000,1260000,5396000,75000,'002856'));
  const clothParas=[
   {text:`Clothing to Pack (${clothList.length} item${clothList.length===1?'':'s'})`,size:1550,bold:true,color:'002856',spaceAfter:80}
  ];
  for(const p of shownCloth){
   clothParas.push({text:`•  ${p.name}${p.qty>1?'  ×'+p.qty:''}`,size:cSz,color:'1E293B',spaceAfter:cGap});
  }
  if(extraCloth>0){
   clothParas.push({text:`+ ${extraCloth} more clothing item${extraCloth===1?'':'s'} in Packing list`,size:1000,italic:true,color:'475569',spaceAfter:0});
  }
  sps.push(txtSp(id++,'WearListBody',730000,1450000,5036000,4620000,clothParas));

  const {lowC,highC,rainPct,band}=t.climate||{lowC:10,highC:22,rainPct:20,band:'mild'};
  const vibes=new Set(t.vibe||[]);
  const outdoorStops=(t.days||[]).reduce((acc,d)=>acc+(d.stops||[]).filter(s=>s.outdoor).length,0);
  const recs=[];
  if(lowC<=0)recs.push('Freezing lows: pack an insulated winter coat, thermal base layers, warm hat, gloves & scarf.');
  else if(lowC<=10)recs.push('Chilly lows: bring a warm jacket or puffer plus sweater/fleece mid-layers and light gloves/beanie.');
  else if(lowC<=18)recs.push('Cool mornings/evenings: pack a light jacket, cardigan, or packable layer.');
  else recs.push('Mild-to-warm lows: lightweight breathable layers are comfortable day and night.');
  if(highC>=26)recs.push('Warm daytime highs: include breathable warm-weather tops, sunglasses & a sun hat.');
  if(rainPct>=30)recs.push(`Wet weather (${rainPct}% rain): pack a rain jacket or umbrella and water-resistant shoes with extra socks.`);
  recs.push(outdoorStops>0?`Footwear: broken-in walking/trail shoes for ${outdoorStops} outdoor stop${outdoorStops===1?'':'s'}.`:'Footwear: broken-in walking shoes and comfortable socks for daily exploring.');
  if(vibes.has('nightlife')||vibes.has('food'))recs.push('Dining & evening dress: pack at least one smart-casual outfit for restaurants or venues.');
  if(vibes.has('business'))recs.push('Work / meetings: include business attire appropriate for scheduled meetings.');
  if(vibes.has('outdoors')||vibes.has('adventure'))recs.push('Active stops: wear moisture-wicking layers suited for walking, trails & changing conditions.');

  sps.push(rectSp(id++,'WearGuideCard',6246000,1260000,5396000,4980000,'FFFFFF','CBD5E1',12700,20000));
  sps.push(rectSp(id++,'WearGuideTop',6246000,1260000,5396000,75000,'0072CE'));
  const guideParas=[
   {text:'Weather & Layering Guidance',size:1550,bold:true,color:'002856',spaceAfter:80},
   {text:`Expected: ${U.fmtT(lowC,u)} to ${U.fmtT(highC,u)} (${cap(band)}) · ${rainPct}% rain chance${t.laundry?' · Laundry access (5-day cap)':''}.`,size:1100,bold:true,color:'0072CE',spaceAfter:100}
  ];
  for(const rec of recs)guideParas.push({text:`•  ${rec}`,size:1050,color:'334155',spaceAfter:65});
  sps.push(txtSp(id++,'WearGuideBody',6426000,1450000,5036000,4620000,guideParas));
  sps.push(txtSp(id++,'Footer'+slideNum,550000,6380000,11092000,300000,[{text:`${t.name}  ·  What to Wear & Clothing Guide  ·  Slide ${slideNum}`,size:950,color:'475569',spaceAfter:0}]));
  slides.push({xml:wrapSld('F5F7FA',sps),rels:[]});
 }

 const ovSlides=slides.map((_,i)=>`<Override PartName="/ppt/slides/slide${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('\n ');
 const extDefaults=[...usedExts.entries()].map(([ext,mime])=>`<Default Extension="${ext}" ContentType="${mime}"/>`).join('\n ');
 const sldRelEntries=slides.map((_,i)=>`<Relationship Id="rId${i+3}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i+1}.xml"/>`).join('\n ');
 const sldIds=slides.map((_,i)=>`<p:sldId id="${256+i}" r:id="rId${i+3}"/>`).join('');

 const files=[
  {name:'[Content_Types].xml',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n <Default Extension="xml" ContentType="application/xml"/>${extDefaults?'\n '+extDefaults:''}\n <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>\n <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>\n <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>\n <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>\n <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>\n <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>\n ${ovSlides}\n</Types>`},
  {name:'_rels/.rels',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>\n <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>\n <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>\n</Relationships>`},
  {name:'docProps/core.xml',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n <dc:title>${xmlEsc(t.name)}</dc:title>\n <dc:creator>RC Travel</dc:creator>\n</cp:coreProperties>`},
  {name:'docProps/app.xml',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">\n <Application>RC Travel</Application>\n <Slides>${slides.length}</Slides>\n</Properties>`},
  {name:'ppt/presentation.xml',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">\n <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>\n <p:sldIdLst>${sldIds}</p:sldIdLst>\n <p:sldSz cx="12192000" cy="6858000"/>\n <p:notesSz cx="6858000" cy="9144000"/>\n</p:presentation>`},
  {name:'ppt/_rels/presentation.xml.rels',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>\n <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>\n ${sldRelEntries}\n</Relationships>`},
  {name:'ppt/theme/theme1.xml',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="New Urbanism Theme"><a:themeElements><a:clrScheme name="New Urbanism"><a:dk1><a:srgbClr val="1F2A1C"/></a:dk1><a:lt1><a:srgbClr val="FAFCF7"/></a:lt1><a:dk2><a:srgbClr val="2E3D2A"/></a:dk2><a:lt2><a:srgbClr val="EEF3EA"/></a:lt2><a:accent1><a:srgbClr val="B19C25"/></a:accent1><a:accent2><a:srgbClr val="92C95E"/></a:accent2><a:accent3><a:srgbClr val="4A6044"/></a:accent3><a:accent4><a:srgbClr val="667561"/></a:accent4><a:accent5><a:srgbClr val="92C95E"/></a:accent5><a:accent6><a:srgbClr val="C9D4C3"/></a:accent6><a:hlink><a:srgbClr val="B19C25"/></a:hlink><a:folHlink><a:srgbClr val="1F2A1C"/></a:folHlink></a:clrScheme><a:fontScheme name="New Urbanism Fonts"><a:majorFont><a:latin typeface="Playfair Display"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="RC Travel Format"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`},
  {name:'ppt/slideMasters/slideMaster1.xml',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`},
  {name:'ppt/slideMasters/_rels/slideMaster1.xml.rels',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>\n <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>\n</Relationships>`},
  {name:'ppt/slideLayouts/slideLayout1.xml',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`},
  {name:'ppt/slideLayouts/_rels/slideLayout1.xml.rels',data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>\n</Relationships>`}
 ];
 slides.forEach((sObj,i)=>{
  const n=i+1;
  files.push({name:`ppt/slides/slide${n}.xml`,data:sObj.xml});
  const imgRels=sObj.rels.map(r=>`\n <Relationship Id="${r.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${r.target}"/>`).join('');
  files.push({name:`ppt/slides/_rels/slide${n}.xml.rels`,data:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>${imgRels}\n</Relationships>`});
 });
 for(const m of media)files.push({name:`ppt/media/${m.file}`,data:m.bytes});
 return buildZip(files);
}
// Print
function rPr(t){
 const b=$('print-dossier');clr(b);if(!t)return;
 const u=un(),mCfg=mc(t),r=RL.readiness(S,t),s0=RF.sm[t.states[0]]||RF.states[0];
 apn(b,h('h1',{style:{margin:'0 0 4pt'}},`RC Travel Dossier — ${t.name}`),h('p',{style:{margin:'0 0 8pt'}},`${fDN(t.start,u)} to ${fDN(t.end,u)} · ${t.states.join(', ')} · ${mCfg.l} · Party ${t.party} · Readiness ${r.score}/100`),
  r.flags.length?dv('pr-s',h('h2','Risk Flags'),...r.flags.map(f=>h('p',str(`[${f.sev.toUpperCase()}] ${f.t}: `),f.why))):null,
  dv('pr-s',h('h2','Itinerary'),...t.days.map((d,i)=>{const an=RL.dayAn(d,t,s0);return h('div',{style:{marginBottom:'5pt'}},h('h3',`Day ${i+1}: ${fDN(d.date,u)}${an.sun&&!an.sun.polar?` (Sun ${fT(an.sun.sr,u)}–${fT(an.sun.ss,u)})`:''}`),d.stops.length?tbl(['Block','Stop','Min','Notes'],d.stops.map(s=>h('tr',h('td',s.block),h('td',s.name),h('td',s.minutes+'m'),h('td',[s.open&&s.close&&`${s.open}-${s.close}`,s.booking&&'Booking',s.outdoor&&'Outdoor',s.dogFriendly&&'Dog Friendly'].filter(Boolean).join(' · '))))):h('p','Flexible day.'))})),
  dv('pr-s',h('h2','Packing List'),h('div',{style:{columns:'2',columnGap:'14pt'}},...t.packing.map(p=>h('div',{style:{breakInside:'avoid'}},h('span.pr-b',p.packed?'✓':''),`${p.name}${p.qty>1?` ×${p.qty}`:''}${p.ml>0?` (${U.fmtV(p.ml,u)}, ${p.bag==='checked'?mCfg.altBag:mCfg.bag})`:''}`)))),
  dv('pr-s',h('h2','Checklist & Notes'),...t.checklist.map(c=>h('div',h('span.pr-b',c.done?'✓':''),`[${fD(aD(t.start,c.dueOffsetDays||0),u)}] ${c.title}`)),...t.notes.map(n=>h('p',{style:{marginTop:'4pt'}},str(n.title+': '),n.body)))
 );
}

// Tests
function runTests(){
 const out=[],ok=(c,m)=>{if(!c)throw Error(m||'Fail')},ap=(a,b,e,m)=>{if(M.abs(a-b)>e)throw Error(`${m}: ${a}!=${b}`)},t=(n,fn)=>{try{fn();out.push({n,p:1,d:'OK'})}catch(e){out.push({n,p:0,d:e?.message||String(e)})}};
 t('Date parsing & leap day validation',()=>{ok(isYMD('2024-02-29')&&isYMD('2028-02-29')&&!isYMD('2025-02-29')&&!isYMD('2027-02-30')&&!isYMD('x'),'Leap');ok(aD('2024-02-28',1)==='2024-02-29'&&aD('2024-02-29',1)==='2024-03-01','Cross')});
 t('DST-safe calendar arithmetic',()=>{ok(dD('2026-03-07','2026-03-09')===2&&dD('2026-10-31','2026-11-02')===2&&aD('2026-03-07',2)==='2026-03-09'&&aD('2026-10-31',2)==='2026-11-02','DST')});
 t('Federal holidays & weekend observed dates',()=>{const h26=RL.holidays(2026),h27=RL.holidays(2027);ok(h26.some(x=>x.date==='2026-11-26'&&x.name.includes('Thanksgiving'))&&h26.some(x=>x.date==='2026-05-25'&&x.name.includes('Memorial'))&&h26.some(x=>x.date==='2026-07-03'&&x.observed)&&h27.some(x=>x.date==='2027-07-05'&&x.observed)&&h27.some(x=>x.date==='2027-12-31'&&x.observed),'Hol')});
 t('ID expiry boundaries & REAL ID rules',()=>{const tr=mkT({start:'2027-01-01',end:'2027-01-10',transport:'fly'}),f1=RL.evalID({idType:'drivers-license',idExpiry:'2027-01-05',realId:false,hasPassport:false},tr),f2=RL.evalID({idType:'drivers-license',idExpiry:'2027-01-10',realId:true,hasPassport:false},tr);ok(f1.some(x=>x.sev==='danger'&&x.t.includes('during'))&&f1.some(x=>x.sev==='danger'&&x.t.includes('REAL ID'))&&!f2.some(x=>x.sev==='danger')&&f2.some(x=>x.sev==='warn')&&!RL.evalID({idType:'drivers-license',idExpiry:'2029-05-01',realId:false,hasPassport:true},tr).some(x=>x.sev==='danger'),'ID')});
 t('TSA liquids 3.4 oz / 100 ml & quart bag',()=>{const r1=RL.liquids([{name:'100ml',ml:100,qty:1,bag:CO},{name:'3.4oz',ml:U.vFrom(3.4,'imperial'),qty:1,bag:CO},{name:'Chk',ml:500,qty:1,bag:'checked'}],'fly'),r2=RL.liquids([{name:'101ml',ml:101,qty:1,bag:CO},{name:'3.5oz',ml:U.vFrom(3.5,'imperial'),qty:1,bag:CO},{name:'B',ml:90,qty:10,bag:CO}],'fly');ok(!r1.over.length&&!r1.overQt&&r1.ckMl===500&&r2.over.length===2&&r2.overQt,'TSA')});
 t('NOAA sun-time accuracy & polar edge',()=>{const s=RL.sun(40.71,-74.01,'2026-06-21','America/New_York'),w=RL.sun(40.71,-74.01,'2026-12-21','America/New_York');ap(s.sr,325,10,'SR');ap(s.ss,1230,10,'SS');ok(w.len<s.len-300&&RL.sun(71.29,-156.79,'2026-06-21','America/Anchorage').polar==='day','Sun')});
 t('Unit round-trips & toggle immutability',()=>{for(const[f,g,v,m]of[[U.tTo,U.tFrom,21.5,IM],[U.vTo,U.vFrom,100,IM],[U.dTo,U.dFrom,482.8,IM],[U.eTo,U.eFrom,12.75,IM],[U.eTo,U.eFrom,12.75,'metric'],[U.pTo,U.pFrom,1.05,IM]])ap(g(f(v,m),m),v,1e-9,'U');const tr=mkT({start:'2026-08-01',end:'2026-08-05'}),sn=J.stringify({c:tr.climate,d:tr.drive,p:tr.packing});for(let i=0;i<6;i++){const u=i%2?IM:'metric';U.fmtT(tr.climate.highC,u);U.fD(tr.drive.km,u)}ok(J.stringify({c:tr.climate,d:tr.drive,p:tr.packing})===sn,'Imm')});
 t('Packing laundry cap & driving kit',()=>{const a=mkT({start:'2026-09-01',end:'2026-09-10',laundry:false,transport:'drive'}),b=mkT({start:'2026-09-01',end:'2026-09-10',laundry:true,transport:'fly'});ok(a.packing.find(p=>p.name.includes('Tops')).qty===10&&b.packing.find(p=>p.name.includes('Tops')).qty===5&&a.packing.some(p=>p.category==='driving')&&!b.packing.some(p=>p.category==='driving'),'Pack');ok(!a.packing.some(p=>/carry-on|TSA/i.test(p.name))&&!a.checklist.some(c=>/carry-on|TSA|boarding/i.test(c.title)),'DriveMode')});
 t('Multi-trip isolation & overlap warning',()=>{const a=mkT({name:'A',start:'2026-07-10',end:'2026-07-15'}),b=mkT({name:'B',start:'2026-07-14',end:'2026-07-18'}),ov=RL.overlaps([a,b]);a.packing[0].packed=true;ok(ov.length===1&&ov[0].start==='2026-07-14'&&ov[0].end==='2026-07-15'&&!b.packing[0].packed,'Iso')});
 t('Nearest-neighbor route optimization',()=>{const r=RL.optRoute([SC.sStop({name:'SF',lat:37.77,lng:-122.42}),SC.sStop({name:'LA',lat:34.05,lng:-118.24}),SC.sStop({name:'SJ',lat:37.34,lng:-121.89})]);ok(r.changed&&r.after<r.before&&r.ordered[1].name==='SJ','Route')});
 t('JSON export/import round-trip',()=>{const st=SC.sState({trips:[smp()]}),rt=SC.sState(SC.parse(J.stringify(st)));ok(rt.trips.length===1&&rt.trips[0].name===st.trips[0].name&&rt.trips[0].description===st.trips[0].description&&rt.trips[0].description.length>0&&rt.trips[0].days.length===st.trips[0].days.length&&rt.trips[0].days[1].stops[0].dogFriendly===true&&rt.trips[0].days[1].stops[1].dogFriendly===false,'RT')});
 t('Stop dog-friendly flag & ICS export',()=>{const d1=SC.sStop({name:'Trail',dogFriendly:true}),d2=SC.sStop({name:'Cafe'}),tr=mkT({start:'2026-06-01',end:'2026-06-02'});tr.days[0].stops=[d1,d2];const ics=RL.buildICS(tr);ok(d1.dogFriendly===true&&d2.dogFriendly===false&&ics.includes('Dog Friendly'),'Dog')});
 t('Security: Prototype pollution, XSS & bad JSON',()=>{const bad='{"schema":1,"__proto__":{"polluted":true},"constructor":{"prototype":{"pwn":1}},"trips":[{"name":"<script>alert(1)<\\/script>","start":"2026-06-01","end":"2026-06-03","states":["ZZ","CA"],"party":999}]}',cl=SC.sState(SC.parse(bad)),el=h('div',{onclick:'alert(1)',innerHTML:'<img src=x onerror=alert(1)>'},cl.trips[0].name);let th=0;try{SC.parse('{bad')}catch(_){th=1}ok(({}).polluted===undefined&&({}).pwn===undefined&&cl.trips[0].states.join()==='CA'&&cl.trips[0].party===20&&!el.querySelector('script,img')&&!el.hasAttribute('onclick')&&th,'Sec')});
 t('Security: PII detection & ICS injection escaping',()=>{const rawT=mkT({name:'Trip\r\nSUMMARY:Injected;Evil,Name',start:'2026-06-01',end:'2026-06-02'});rawT.id='bad\r\nSUMMARY:UidInjected';const ics=RL.buildICS(rawT),sBad=SC.sTrip({id:'bad\r\nSUMMARY:UidInjected',name:'Trip',start:'2026-06-01',end:'2026-06-02'});ok(SC.pii('SSN 123-45-6789').length&&SC.pii('Card 4111 1111 1111 1111').length&&SC.pii('Passport #: AB123456').length&&!SC.pii('Visa Travel').length&&!ics.includes('\r\nSUMMARY:Injected')&&!ics.includes('\r\nSUMMARY:UidInjected')&&ics.includes('Injected\\;Evil\\,Name')&&!/[\r\n]/.test(sBad.id),'PII/ICS')});
 t('Security: DOM helper PROPS/BLK case-insensitive guard',()=>{const el=h('div',{INNERHTML:'<svg>',SrcDoc:'<b>x</b>',ed:'attr'});ok(!el.innerHTML&&!el.hasAttribute('INNERHTML')&&!el.hasAttribute('SrcDoc')&&el.getAttribute('ed')==='attr'&&h('button',{disabled:true}).disabled===true,'PROPS/BLK')});
 t('International: Canada & Mexico destinations, ID, holidays & coverage',()=>{const ca=mkT({states:['CAN','CA-BC'],start:'2026-07-01',end:'2026-07-05',transport:'fly'}),mx=mkT({states:['MEX','MX-QROO'],start:'2026-09-16',end:'2026-09-20',transport:'drive'});ok(RF.sm['CAN'].country==='CA'&&RF.sm['CA-BC'].intl&&RF.sm['MEX'].country==='MX'&&RF.sm['MX-QROO'].intl&&!RF.sm['CA'].intl,'Dest');const fAir=RL.evalID({idType:'passport-card',idExpiry:'2028-01-01',realId:true,hasPassport:false},ca),fOk=RL.evalID({idType:'passport',idExpiry:'2028-01-01',realId:true,hasPassport:true},ca),fLand=RL.evalID({idType:'passport-card',idExpiry:'2028-01-01',realId:false,hasPassport:false},mx);ok(fAir.some(x=>x.sev==='danger'&&x.t.includes('Passport Book'))&&!fOk.some(x=>x.sev==='danger')&&!fLand.some(x=>x.sev==='danger'),'IntlID');ok(RL.holOn('2026-07-01',['CA']).some(h=>h.name.includes('Canada Day'))&&RL.holOn('2026-09-16',['MX']).some(h=>h.name.includes('Independencia')),'IntlHol');ok(ca.packing.some(p=>p.name.includes('Passport'))&&RL.coverage(mx).some(x=>x.sev==='danger'&&x.t.includes('Mexican auto liability')),'IntlCov')});
 t('Locations DB: multi-image base64 assets, videos, validation & security',()=>{
  const p1='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',p2='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
  const badSvg=SC.sAsset({type:'image',name:'evil.svg',dataUrl:'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+'});
  const badJs=SC.sAsset({type:'image',name:'js',dataUrl:'javascript:alert(1)'});
  const loc=SC.sLoc({name:'Test Peak',category:'nature',stateCode:'CO',lat:120,lng:-200,tags:['hike','hike','views'],assets:[{type:'image',name:'A.png',dataUrl:p1,caption:'Cap 1'},{type:'image',name:'B.jpg',dataUrl:p2},{type:'note',name:'Parking',body:'Lot B'},{type:'image',name:'bad.svg',dataUrl:'data:image/svg+xml;base64,AA=='}],instagram:[{title:'Reel',url:'https://instagram.com/reel/abc',thumbnail:p1},{url:'javascript:alert(1)'}],youtube:[{title:'Trail',url:'youtu.be/dQw4w9WgXcQ',thumbnail:'data:image/svg+xml;base64,AA=='}]});
  const legacy=SC.sLoc({name:'Historic Spot',category:'landmark',assets:[]});
  const rt=SC.sLoc(SC.parseLoc(J.stringify(loc)));
  ok(!badSvg&&!badJs&&loc.lat===90&&loc.lng===-180&&loc.tags.length===2&&loc.assets.length===3,'LocSan');
  ok(rt.assets.filter(a=>a.type==='image').length===2&&rt.assets[0].dataUrl===p1&&rt.assets[1].dataUrl===p2&&rt.assets[2].type==='note','LocImgRT');
  ok(rt.instagram.length===1&&rt.instagram[0].thumbnail===p1&&rt.youtube.length===1&&rt.youtube[0].url==='https://youtu.be/dQw4w9WgXcQ'&&rt.youtube[0].thumbnail===''&&legacy.instagram.length===0&&legacy.youtube.length===0,'LocVidRT');
 });
 t('UI theme state sanitization',()=>{const g=SC.sState({settings:{theme:'gartner'}}),d=SC.sState({settings:{theme:'auto'}}),bad=SC.sState({settings:{theme:'neon'}});ok(g.settings.theme==='gartner'&&d.settings.theme==='dark'&&bad.settings.theme==='dark','Theme')});
 t('Trip presentation PDF (6 slides & cost summary)',()=>{
  const tr=smp(),minTr=mkT({name:'Empty Stop City',start:'2026-06-01',end:'2026-06-03',transport:'drive'});
  const pd=buildPresData(tr),mp=buildPresData(minTr);
  const dummyJpg={bytes:new Uint8Array([0xFF,0xD8,0xFF,0xE0,0x00,0x10,0x4A,0x46,0x49,0x46,0x00,0x01,0xFF,0xD9]),w:16,h:12};
  const pdf=assemblePresPdf(pd,{slide1:dummyJpg,slide2:dummyJpg,thumbs:{}});
  const txt=new TextDecoder('latin1').decode(pdf);
  const days=(dD(tr.start,tr.end)||0)+1,sp=RL.moneySplit(tr.money,days,tr.party),gs=RL.gas(tr.drive,tr.party);
  const expTot=(tr.money.prepaidCost||0)+sp.tot+((tr.transport==='drive'||tr.money.rentalCar)?gs.cost:0);
  ok(pd.slides3to5.length===3&&pd.slides3to5.every(s=>s.items.length>=2)&&mp.slides3to5.length===3&&mp.slides3to5.every(s=>s.items.length>=2),'PresSlides');
  ap(pd.slide6.grandTotal,expTot,0.01,'PresCost');
  ok(txt.startsWith('%PDF-1.4')&&txt.trimEnd().endsWith('%%EOF')&&txt.includes('/Count 6')&&(txt.match(/\/Type \/Page\b/g)||[]).length===6&&txt.includes('/MediaBox [0 0 960 540]')&&txt.includes('/Subtype /Image')&&txt.includes('/DCTDecode')&&txt.includes('xref')&&txt.includes('startxref'),'PresPdf');
 });
 t('Trip PowerPoint (.pptx) export',()=>{
  const tr=smp(),pptx=buildPptx(tr),dec=new TextDecoder('utf-8').decode(pptx);
  ok(pptx instanceof Uint8Array&&pptx[0]===0x50&&pptx[1]===0x4B&&pptx[2]===0x03&&pptx[3]===0x04,'ZipSig');
  ok(dec.includes('[Content_Types].xml')&&dec.includes('ppt/presentation.xml')&&dec.includes(`ppt/slides/slide${2+tr.days.length}.xml`),'PptxParts');
  ok(dec.includes(tr.name.replace(/&/g,'&amp;'))&&dec.includes('Location &amp; Area Overview')&&dec.includes('Union Station Coffee &amp; Walk'),'PptxContent');
  ok(dec.includes('Day 1 · ')&&dec.includes('–'),'PptxPieceMeta');
  ok(dec.includes(`ppt/slides/slide${3+tr.days.length}.xml`)&&dec.includes('What to Wear &amp; Clothing Guide')&&dec.includes('Broken-in walking shoes'),'PptxWear');
 });
 t('Bookings schema, sanitization & site quote comparison',()=>{
  const b=SC.sBooking({name:'Test Hotel',category:'lodging',cost:320.5,address:'123 Main St',date:'2026-07-01',time:'15:00',site:'Booking.com',status:'confirmed',quotes:[{site:'Expedia',price:280,fees:25,refundable:true,perks:'Cashback'},{site:'',price:100}]});
  const tr=mkT({bookings:[b]}),rt=SC.sTrip(SC.parse(J.stringify(tr)));
  const ex=parseBookingsJson(J.stringify({schema:1,bookings:[b]})),arr=parseBookingsJson(J.stringify([b]));
  ok(b.cost===320.5&&b.quotes.length===1&&b.quotes[0].site==='Expedia'&&rt.bookings.length===1&&rt.bookings[0].address==='123 Main St'&&rt.bookings[0].time==='15:00','BkRT');
  ok(ex&&ex.length===1&&ex[0].name==='Test Hotel'&&arr&&arr.length===1&&arr[0].quotes.length===1,'BkJSON');
 });
 t('Locations: hotel distance & compass direction',()=>{
  const prevLocs=LOCS;
  try{
   LOCS=[
    SC.sLoc({id:'h1',name:'Alpha Hotel',category:'lodging',city:'100 Main St',lat:49.0,lng:-123.0}),
    SC.sLoc({id:'h2',name:'Beta Hotel',category:'lodging',city:'200 Oak St',lat:49.05,lng:-123.0})
   ];
   const tr=mkT({start:'2026-08-01',end:'2026-08-04',bookings:[
    SC.sBooking({name:'Alpha Hotel',category:'lodging',date:'2026-08-01',notes:'2 nights'}),
    SC.sBooking({name:'Beta Hotel',category:'lodging',date:'2026-08-03',notes:'1 night'})
   ]});
   const d1=hotelForDay(tr,'2026-08-01'),d3=hotelForDay(tr,'2026-08-03'),d4=hotelForDay(tr,'2026-08-04');
   ok(d1?.ok&&d1.name==='Alpha Hotel'&&d3?.ok&&d3.name==='Beta Hotel'&&d4?.ok&&d4.name==='Beta Hotel','HotelDay');
   const nLoc=SC.sLoc({name:'North',lat:49.09,lng:-123.0}),eLoc=SC.sLoc({name:'East',lat:49.0,lng:-122.9}),same=SC.sLoc({name:'Same',lat:49.0,lng:-123.0});
   const sN=distDir(d1,nLoc,'metric'),sE=distDir(d1,eLoc,'imperial'),sSame=distDir(d1,same,'metric');
   ok(sN.includes(' km N of Alpha Hotel')&&sE.includes(' mi E of Alpha Hotel')&&sSame==='Booked hotel (Alpha Hotel)','DistDir');
  }finally{LOCS=prevLocs}
 });
 t('Nightly lodging: planner persistence, PDF & PPTX export',()=>{
  const tr=mkT({name:'Lodging Deck Test',start:'2026-09-01',end:'2026-09-02'});
  tr.days[0].lodging='Cedar Inn';tr.days[0].lodgingAddr='10 Pine St';
  tr.days[1].lodging='Harbor Lodge';tr.days[1].lodgingAddr='20 Bay Rd';
  const rt=SC.sTrip(SC.parse(J.stringify(tr)));
  const dl0=dayLodging(rt,rt.days[0]),dl1=dayLodging(rt,rt.days[1]);
  const pdf=buildPdf(rt),pptx=new TextDecoder('utf-8').decode(buildPptx(rt));
  ok(dl0?.name==='Cedar Inn'&&dl1?.name==='Harbor Lodge','DayLodgRT');
  ok(pdf.includes('Night Lodging: Cedar Inn \\(10 Pine St\\)')&&pdf.includes('Night Lodging: Harbor Lodge \\(20 Bay Rd\\)'),'PdfLodg');
  ok(pptx.includes('Night Lodging:')&&pptx.includes('Cedar Inn')&&pptx.includes('Harbor Lodge'),'PptxLodg');
 });
 t('Trip PowerPoint (.pptx): stop photos & slide overflow',()=>{
  const prevLocs=LOCS;
  try{
   const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
   LOCS=[1,2,3,4,5].map(i=>SC.sLoc({id:`p${i}`,name:`Photo Spot ${i}`,category:'landmark',lat:49+i*.01,lng:-123,assets:[{type:'image',name:`spot${i}.png`,dataUrl:png}]}));
   const tr=mkT({name:'Photo Overflow Trip With A Longer Descriptive Title',start:'2026-10-01',end:'2026-10-01'});
   tr.days[0].stops=[1,2,3,4,5].map(i=>SC.sStop({name:`Photo Spot ${i}`,block:'morning',minutes:60,locationId:`p${i}`}));
   const dec=new TextDecoder('utf-8').decode(buildPptx(tr));
   ok(dec.includes('ppt/media/image1.png')&&dec.includes('Extension="png"')&&dec.includes('<p:pic>')&&dec.includes('relationships/image'),'PptxPics');
   ok(dec.includes('ppt/slides/slide4.xml')&&dec.includes('(Part 2/2)'),'PptxOverflow');
  }finally{LOCS=prevLocs}
 });
 return out;
}
const TEST_OK_ICON='data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cmVjdCB4PSIxIiB5PSIxIiB3aWR0aD0iMjIiIGhlaWdodD0iMjIiIGZpbGw9IiMxMTJiMWEiIHN0cm9rZT0iIzRhZGU4MCIgc3Ryb2tlLXdpZHRoPSIyIi8+PHBvbHlsaW5lIHBvaW50cz0iNiAxMi41IDEwLjIgMTYuNyAxOCA3LjgiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzRhZGU4MCIgc3Ryb2tlLXdpZHRoPSIyLjgiIHN0cm9rZS1saW5lY2FwPSJzcXVhcmUiIHN0cm9rZS1saW5lam9pbj0ibWl0ZXIiLz48L3N2Zz4=';
let testOkTitle='';
function rTs(){
 const r=runTests(),ok=r.filter(x=>x.p).length;
 testOkTitle=(r.length&&ok===r.length)?`All ${r.length} self-tests passed`:'';
 const b=$('test-badge');if(!b)return;
 if(testOkTitle){b.src=TEST_OK_ICON;b.alt=testOkTitle;b.title=testOkTitle;b.hidden=false}
 else{b.hidden=true;b.removeAttribute('src')}
}

// Plan (merged sub-tabs)
function renderPrep(m){const t=ndT(m);if(!t)return;renderTech(m);m.appendChild(h('div',{style:{marginTop:'1rem'}}));renderLocal(m)}
function renderPlan(m){
 const act=ST.trip(),ovCnt=act?RL.readiness(S,act).ovCnt:0;
 const bar=h('div.subnav',{role:'tablist','aria-label':'Plan sections'});
 for(const[id,l]of PLAN_TABS){
  bar.appendChild(h('button.stab',{type:'button',role:'tab',id:'ptab-'+id,'aria-selected':String(ui.planTab===id),on:{click:()=>{ui.planTab=id;render()}}},l,id==='timeline'&&ovCnt?h('span.ncnt.al',String(ovCnt)):null));
 }
 on(bar,'keydown',e=>{
  if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;
  const i=PLAN_TABS.findIndex(x=>x[0]===ui.planTab),n=e.key==='ArrowRight'?(i+1)%PLAN_TABS.length:e.key==='ArrowLeft'?(i-1+PLAN_TABS.length)%PLAN_TABS.length:e.key==='Home'?0:PLAN_TABS.length-1;
  e.preventDefault();ui.planTab=PLAN_TABS[n][0];render();$('ptab-'+PLAN_TABS[n][0])?.focus();
 });
 m.appendChild(bar);
 const PR={itinerary:renderItin,packing:renderPack,money:renderMoney,timeline:renderTL,prep:renderPrep};
 (PR[ui.planTab]||renderItin)(m);
}

// Bookings
function exportBookingsJson(t){
 if(!t)return;
 const list=Array.isArray(t.bookings)?t.bookings:[];
 dl(J.stringify({schema:1,tripName:t.name,exportedAt:new Date().toISOString(),bookings:list},null,2),SC.fname(`${t.name}-bookings`,'json'),'application/json');
 tst(`Exported ${list.length} booking(s) (.json).`);
}
function parseBookingsJson(txt){
 let p;try{p=SC.parse(txt)}catch(_){return null}
 const raw=Array.isArray(p)?p:(p&&typeof p==='object'&&Array.isArray(p.bookings)?p.bookings:(p&&typeof p==='object'&&typeof p.name==='string'?[p]:null));
 if(!raw)return null;
 return raw.slice(0,100).map(x=>SC.sBooking(x)).filter(Boolean);
}
function doImportBookings(txt,t){
 if(!t)return tst('Select an active trip first.');
 const list=parseBookingsJson(txt);
 if(!list)return tst('Import failed: expected bookings JSON array or {bookings:[…]}.');
 if(!list.length)return tst('No valid bookings found in JSON.');
 if(!Array.isArray(t.bookings))t.bookings=[];
 dlg('Import Bookings JSON',[h('p',`Validated ${list.length} booking(s) for "${t.name}".`),h('p.sm.mu','Merge alongside existing bookings or replace all bookings for this trip.')],[
  {l:'Cancel'},
  {l:'Merge',fn:()=>{
   for(const b of list){if(t.bookings.some(x=>x.id===b.id))b.id=uid('bk');t.bookings.push(b)}
   ui.bkCmpId=list[0].id;tst(`Merged ${list.length} booking(s).`);go();
  }},
  {l:'Replace All',c:'bdg-btn',fn:()=>{
   t.bookings=list;ui.bkEdId=null;ui.bkNew=false;ui.bkCmpId=list[0].id;tst(`Replaced with ${list.length} booking(s).`);go();
  }}
 ]);
}
let _bkFileIn=null,_bkTarget=null;
function pickBookingsFile(t){
 _bkTarget=t;
 if(!_bkFileIn){
  _bkFileIn=h('input',{type:'file',accept:'.json,application/json',style:{display:'none'},on:{change:e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>MAXB){tst('Rejected: > 2 MB limit.');e.target.value='';return}const r=new FileReader();r.onload=()=>doImportBookings(String(r.result||''),_bkTarget||ST.trip());r.onerror=()=>tst('Read failed.');r.readAsText(f);e.target.value=''}}});
  document.body.appendChild(_bkFileIn);
 }
 _bkFileIn.value='';
 _bkFileIn.click();
}
function renderBookings(m){
 const t=ndT(m);if(!t)return;
 if(!Array.isArray(t.bookings))t.bookings=[];
 const u=un(),bks=t.bookings;
 const existingKeys=new Set(bks.map(b=>`${b.name.toLowerCase()}|${b.date}`));
 const stopCands=[];
 for(const d of(t.days||[])){
  for(const s of(d.stops||[])){
   if(!s.booking)continue;
   const k=`${s.name.toLowerCase()}|${d.date}`;
   if(!existingKeys.has(k)){existingKeys.add(k);stopCands.push({day:d,stop:s})}
  }
 }
 const importBookedStops=()=>{
  for(const c of stopCands){
   const loc=c.stop.locationId?LDB.get(c.stop.locationId):LOCS.find(l=>l.name.toLowerCase()===c.stop.name.toLowerCase());
   const hm=FIN(c.stop.startMin)?minToHM(c.stop.startMin):(c.stop.open||'');
   t.bookings.push(SC.sBooking({name:c.stop.name,category:loc?.category==='lodging'?'lodging':loc?.category==='food'?'dining':'activity',cost:0,address:loc?.city||t.cityNotes||'',date:c.day.date,time:hm,site:'Direct (Hotel / Airline)',status:'confirmed',notes:c.stop.open&&c.stop.close?`Hours ${c.stop.open}–${c.stop.close}`:''}));
  }
  tst(`Imported ${stopCands.length} booked stop(s).`);go();
 };

 m.appendChild(sh('Bookings',`${t.name} · ${bks.length} place${bks.length===1?'':'s'} tracked with cost, address, date/time & travel-site comparison.`,rw(
  stopCands.length?btn(`Import Booked Stops (${stopCands.length})`,importBookedStops,'bsm'):null,
  btn('Export .json',()=>exportBookingsJson(t),'bsm',{disabled:!bks.length,title:'Export bookings as JSON'}),
  btn('Import .json',()=>pickBookingsFile(t),'bsm',{title:'Import bookings from JSON'}),
  btn(ui.bkNew?'Close Form':'+ Add Booking',()=>{ui.bkNew=!ui.bkNew;ui.bkEdId=null;render()},'bp bsm')
 )));
 const pw=pwB(bks.flatMap(b=>[b.name,b.confCode,b.notes]));if(pw)m.appendChild(pw);

 const liveBks=bks.filter(b=>b.status!=='cancelled');
 const totalCost=liveBks.reduce((s,b)=>s+(b.cost||0),0);
 const perPerson=totalCost/M.max(1,t.party||1);
 let quoteSav=0,withQuotes=0;
 for(const b of liveBks){
  if(b.quotes?.length){
   withQuotes++;
   const bestQ=M.min(...b.quotes.map(q=>(q.price||0)+(q.fees||0)));
   if(b.cost>bestQ)quoteSav+=(b.cost-bestQ);
  }
 }
 m.appendChild(g4(
  kpi('Booked Places',String(liveBks.length),`${bks.filter(b=>b.status==='confirmed').length} confirmed`),
  kpi('Total Cost',U.usd2(totalCost),`${bks.filter(b=>b.status==='pending').length} pending`),
  kpi('Per Traveler',U.usd2(perPerson),`Party of ${t.party||1}`),
  kpi('Site Quote Savings',quoteSav>0?U.usd2(quoteSav):`${withQuotes} compared`,quoteSav>0?'Lower quotes found':'Add quotes below')
 ));

 const edB=!ui.bkNew&&ui.bkEdId?bks.find(x=>x.id===ui.bkEdId):null;
 if(ui.bkNew||edB){
  const cur=edB||{name:'',category:'lodging',cost:'',address:'',date:t.start,time:'15:00',site:'Direct (Hotel / Airline)',status:'confirmed',confCode:'',notes:'',quotes:[]};
  const dlId='bk-site-dl';
  const siteDl=h('datalist',{id:dlId},...TRAVEL_SITES.map(s=>h('option',{value:s.site})));
  const nmIn=ti('Place or reservation name',cur.name,120,true);
  const catS=sel(BK_CATS.map(c=>[c,BK_CAT_L[c]]),cur.category,()=>{});
  const costIn=ni(cur.cost===''?'':cur.cost,0,1e6,.01,'0.00');
  const addrIn=ti('Street address, city, terminal or station',cur.address,200);
  const dtIn=di(cur.date||t.start);
  const tmIn=h('input',{type:'time',value:cur.time||''});
  const siteIn=h('input',{type:'text',list:dlId,value:cur.site||'Direct (Hotel / Airline)',placeholder:'Booking.com, Expedia, Direct…',maxLength:'80'});
  const stS=sel([['confirmed','Confirmed'],['pending','Pending'],['cancelled','Cancelled']],cur.status||'confirmed',()=>{});
  const refIn=ti('Confirmation code (optional, no card/ID #s)',cur.confCode||'',60);
  const ntIn=h('textarea',{placeholder:'Check-in details, cancellation deadline, notes…',value:cur.notes||'',maxLength:'600'});
  m.appendChild(frm('card.st',()=>{
   const nm=cln(nmIn.value,120);if(!nm)return tst('Enter a place name.');
   const entry=SC.sBooking({id:edB?.id,name:nm,category:catS.value,cost:+costIn.value||0,address:addrIn.value,date:dtIn.value,time:tmIn.value,site:siteIn.value||'Direct',status:stS.value,confCode:refIn.value,notes:ntIn.value,quotes:edB?.quotes||[]});
   if(edB){const idx=t.bookings.indexOf(edB);if(idx>=0)t.bookings[idx]=entry}
   else t.bookings.push(entry);
   ui.bkNew=false;ui.bkEdId=null;ui.bkCmpId=entry.id;
   tst(`${edB?'Updated':'Added'} booking "${entry.name}".`);go();
  },
   rb(h('h3',edB?`Edit Booking: ${edB.name}`:'Add Booking'),btn('Cancel',()=>{ui.bkNew=false;ui.bkEdId=null;render()},'bgh bsm')),
   siteDl,
   g3(fld('Place Name *',nmIn),fld('Category',catS),fld('Total Cost ($)',costIn)),
   g3(fld('Booking Date',dtIn),fld('Booking Time',tmIn),fld('Travel Site',siteIn)),
   g2(fld('Address',addrIn),g2(fld('Status',stS),fld('Confirmation Ref',refIn))),
   fld('Notes',ntIn),
   rw(sb(edB?'Save Changes':'Add Booking'))
  ));
 }

 // Booked Places Table
 const vis=bks.filter(b=>ui.bkCat==='all'||b.category===ui.bkCat).slice().sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||(a.time||'99:99').localeCompare(b.time||'99:99')||a.name.localeCompare(b.name));
 const bkChips=chp([['all',`All (${bks.length})`],...BK_CATS.map(c=>[c,`${BK_CAT_L[c]} (${bks.filter(b=>b.category===c).length})`])],ui.bkCat,c=>{ui.bkCat=c;render()});
 const bkRows=vis.map(b=>{
  const tmMin=pHM(b.time),dtStr=[b.date?fD(b.date,u):'—',tmMin!==null?fT(tmMin,u):''].filter(Boolean).join(' · ');
  const stC=b.status==='confirmed'?'ok':b.status==='pending'?'warn':'muted';
  const bestQ=b.quotes?.length?M.min(...b.quotes.map(q=>(q.price||0)+(q.fees||0))):null;
  const diff=bestQ!==null?b.cost-bestQ:0;
  return h('tr',
   h('td',rw(str(b.name),bdg(BK_CAT_L[b.category]||cap(b.category),'muted'),bdg(cap(b.status),stC)),b.confCode?dv('sm.mn.mu',`Ref: ${b.confCode}`):null,b.notes?dv('sm.mu',b.notes):null),
   h('td.mn',{style:{whiteSpace:'nowrap'}},dtStr),
   h('td',b.address?rw(h('span.sm',b.address),btn(copyIcon(),()=>copyTxt(b.address),'bgh bsm',{title:'Copy address','aria-label':`Copy ${b.name} address`,style:{padding:'2px',minHeight:'22px'}})):h('span.sm.mu','—')),
   h('td',h('div.sm',b.site||'Direct'),b.quotes?.length?dv('sm.mu',`${b.quotes.length} quote${b.quotes.length===1?'':'s'}`):null),
   h('td.mn',{style:{whiteSpace:'nowrap'}},str(U.usd2(b.cost)),bestQ!==null?(diff>0.01?dv('',bdg(`-${U.usd2(diff)} avail`,'ok')):dv('',bdg('Best rate','accent'))):null),
   h('td',rw(btn('Compare',()=>{ui.bkCmpId=b.id;render()},'bsm'+(ui.bkCmpId===b.id?' bp':'')),btn('Edit',()=>{ui.bkEdId=b.id;ui.bkNew=false;render()},'bsm'),xb(()=>{t.bookings=rm(t.bookings,b.id);if(ui.bkCmpId===b.id)ui.bkCmpId='';tst(`Removed "${b.name}".`);go()},b.name)))
  );
 });
 m.appendChild(sec('Booked Places',bkChips,vis.length?tbl(['Place','Date & Time','Address','Travel Site','Cost','Actions'],bkRows):pmu(bks.length?'No bookings in this category.':'No bookings yet — click "+ Add Booking" or import booked itinerary stops.')));

 // Travel Site Comparison (Per-Booking Quotes + Site Comparison Guide)
 const cmpChildren=[];
 if(bks.length){
  const cmpTarget=bks.find(b=>b.id===ui.bkCmpId)||bks[0];
  ui.bkCmpId=cmpTarget.id;
  const cmpSel=sel(bks.map(b=>[b.id,`${b.name} (${U.usd2(b.cost)} · ${b.site})`]),cmpTarget.id,v=>{ui.bkCmpId=v;render()},{'aria-label':'Select booking to compare'});
  const qDlId='bk-qsite-dl';
  const qDl=h('datalist',{id:qDlId},...TRAVEL_SITES.map(s=>h('option',{value:s.site})));
  const qSiteIn=h('input',{type:'text',list:qDlId,placeholder:'Travel site (e.g. Booking.com)',maxLength:'80',required:true});
  const qPriceIn=ni('',0,1e6,.01,'Base $');
  const qFeeIn=ni('',0,1e6,.01,'Fees/Tax $');
  const qRefCb=cbx(true);
  const qPerksIn=ti('Perks / notes (e.g. Free breakfast, 10% off)', '',160);
  const qForm=frm('sub.st',()=>{
   const st=cln(qSiteIn.value,80);if(!st)return tst('Enter a travel site name.');
   cmpTarget.quotes.push({id:uid('qt'),site:st,price:clamp(qPriceIn.value,0,1e6,0),fees:clamp(qFeeIn.value,0,1e6,0),refundable:!!qRefCb.checked,perks:cln(qPerksIn.value,160)});
   tst(`Added ${st} quote for "${cmpTarget.name}".`);go();
  },
   qDl,
   rw(str('Add Quote to Compare'),h('span.sm.mu',`${cmpTarget.name} · Currently ${U.usd2(cmpTarget.cost)} on ${cmpTarget.site}`)),
   g4(fld('Travel Site *',qSiteIn),fld('Base Price ($)',qPriceIn),fld('Taxes & Fees ($)',qFeeIn),fld('Perks / Terms',qPerksIn)),
   rw(h('label.cki',qRefCb,'Free cancellation'),sb('+ Add Quote'))
  );

  const entries=[
   {isBooked:true,site:cmpTarget.site||'Direct',price:cmpTarget.cost,fees:0,total:cmpTarget.cost,refundable:true,perks:cmpTarget.notes||'Current booked rate',id:'booked'},
   ...(cmpTarget.quotes||[]).map(q=>({isBooked:false,id:q.id,site:q.site,price:q.price,fees:q.fees,total:(q.price||0)+(q.fees||0),refundable:q.refundable,perks:q.perks}))
  ].sort((a,b)=>a.total-b.total);
  const minTotal=entries[0]?.total??0;
  const cmpRows=entries.map(e=>{
   const delta=e.total-cmpTarget.cost,isBest=M.abs(e.total-minTotal)<0.005;
   const deltaStr=e.isBooked?'Booked':(delta<-0.005?`Save ${U.usd2(M.abs(delta))}`:delta>0.005?`+${U.usd2(delta)}`:'Same');
   const deltaCls=e.isBooked?'accent':(delta<-0.005?'ok':delta>0.005?'warn':'muted');
   return h('tr',
    h('td',rw(str(e.site),e.isBooked?bdg('Current','accent'):null,isBest?bdg('Best Price','ok'):null)),
    h('td.mn',U.usd2(e.price)),
    h('td.mn',U.usd2(e.fees)),
    h('td.mn',str(U.usd2(e.total))),
    h('td',bdg(deltaStr,deltaCls)),
    h('td',bdg(e.refundable?'Free Cancel':'Non-Ref',e.refundable?'ok':'warn')),
    h('td',h('span.sm',e.perks||'—')),
    h('td',e.isBooked?h('span.sm.mu','Active'):rw(btn('Switch to Site',()=>{cmpTarget.site=e.site;cmpTarget.cost=e.total;tst(`Switched "${cmpTarget.name}" to ${e.site} (${U.usd2(e.total)}).`);go()},'bsm bp'),xb(()=>{cmpTarget.quotes=rm(cmpTarget.quotes,e.id);tst('Removed quote.');go()},e.site)))
   );
  });
  cmpChildren.push(
   fld('Compare Quotes For',cmpSel),
   tbl(['Travel Site','Base Price','Taxes & Fees','Total','vs. Booked','Cancellation','Perks','Action'],cmpRows),
   qForm
  );
 }else{
  cmpChildren.push(pmu('Add a booking above to compare side-by-side price quotes across travel sites.'));
 }

 const siteSearch=h('input',{type:'search',value:ui.bkSiteQ,placeholder:'Search travel sites by name, best for, fees, cancellation, or perks…','aria-label':'Search travel sites'});
 const siteCnt=h('span.sm.mu');
 const siteTbody=h('tbody');
 const drawSites=()=>{
  const q=ui.bkSiteQ.trim().toLowerCase();
  const list=q?TRAVEL_SITES.filter(s=>`${s.site} ${s.bestFor} ${s.fees} ${s.cancel} ${s.perks} ${s.notes}`.toLowerCase().includes(q)):TRAVEL_SITES;
  siteCnt.textContent=`Showing ${list.length} of ${TRAVEL_SITES.length} sites`;
  clr(siteTbody);
  if(!list.length){siteTbody.appendChild(h('tr',h('td',{colspan:'6',className:'sm mu'},`No travel sites match "${ui.bkSiteQ}".`)));return}
  for(const s of list){
   siteTbody.appendChild(h('tr',
    h('td',str(s.site)),
    h('td',h('span.sm',s.bestFor)),
    h('td',h('span.sm',s.fees)),
    h('td',h('span.sm',s.cancel)),
    h('td',h('span.sm',s.perks)),
    h('td',h('span.sm.mu',s.notes))
   ));
  }
 };
 drawSites();
 on(siteSearch,'input',e=>{ui.bkSiteQ=e.target.value;drawSites()});
 cmpChildren.push(
  h('div',{style:{marginTop:'.4rem'}},
   rb(h('h4.m0','Travel Sites Comparison Guide'),siteCnt),
   dv('mb',{style:{marginTop:'.35rem'}},siteSearch),
   dv('tw',h('table',h('thead',h('tr',h('th','Travel Site'),h('th','Best For'),h('th','Fee Transparency'),h('th','Cancellation'),h('th','Loyalty & Perks'),h('th','Notes / Watchouts'))),siteTbody))
  )
 );
 m.appendChild(sec('Compare Travel Sites',cmpChildren));
}

// Atlas
function renderAtlas(m){
 const src=window.location.protocol==='file:'?'./maps/index.html':'./maps/';
 apn(m,
  sh('Pixel Map Atlas','Offline North America pixel maps — regions, streets & vision roads.',rw(h('a.btn.bsm',{href:src,target:'_blank',rel:'noopener',style:{textDecoration:'none'}},'Open Full Page ↗'))),
  h('iframe.atlas-frame',{src,title:'North America Pixel Map Atlas',style:{width:'100%',height:'calc(100vh - 210px)',minHeight:'540px',display:'block'}})
 );
}

// Init
const R={trips:renderTrips,dashboard:renderDash,bookings:renderBookings,locations:renderLocs,documents:renderDocs,plan:renderPlan,atlas:renderAtlas,data:renderData};
function render(){if(dashTm){clearInterval(dashTm);dashTm=null}if(dashRaf){cancelAnimationFrame(dashRaf);dashRaf=null}if(dashClean){dashClean();dashClean=null}rHd();const m=$('app-main');clr(m);(R[ui.tab]||renderTrips)(m)}
function init(){
 ST.load();applyTheme(S.settings.theme);const ldbP=LDB.init();buildTabs();if(S.trips.length)ui.tab='dashboard';
 on($('hdr-trip-select'),'change',e=>{S.settings.activeTripId=e.target.value;ui.nbI=null;go()});
 on($('btn-data'),'click',()=>{if(ui.tab==='data'){ui.tab=ui.prevTab&&ui.prevTab!=='data'?ui.prevTab:(S.trips.length?'dashboard':'trips');render()}else goTab('data')});
 on($('nav-prev'),'click',()=>{ui.navOff--;syncNavView(false)});
 on($('nav-next'),'click',()=>{ui.navOff++;syncNavView(false)});
 on(window,'resize',()=>syncNavView(false));
 on($('nav-tabs'),'keydown',e=>{if(!['ArrowRight','ArrowLeft','Home','End'].includes(e.key))return;const i=TABS.findIndex(t=>t[0]===ui.tab),n=e.key==='ArrowRight'?(i+1)%TABS.length:e.key==='ArrowLeft'?(i-1+TABS.length)%TABS.length:e.key==='Home'?0:TABS.length-1;e.preventDefault();goTab(TABS[n][0]);$('tab-'+TABS[n][0])?.focus()});
 on(document,'click',e=>{if(!e.target.closest('.menu-wrap'))closeMenus()});
 on(document,'keydown',e=>{if(e.key==='Escape')closeMenus()});
 on(window,'beforeprint',()=>{const t=ST.trip();if(t)rPr(t)});
 render();rTs();
  const isMobileView=Boolean(window.matchMedia&&window.matchMedia('(max-width: 640px)').matches);
  if(isMobileView){
   const ld=$('app-loader');
   if(ld){ld.hidden=true;ld.remove();}
  }else{
   const hideLoader=()=>{
    const ld=$('app-loader');
    if(!ld||ld.dataset.closing)return;
    ld.dataset.closing='1';
    setTimeout(()=>{
     ld.classList.add('is-done');
     setTimeout(()=>{ld.hidden=true;ld.remove()},260);
    },1500);
   };
   Promise.race([Promise.resolve(ldbP).catch(()=>{}),new Promise(r=>setTimeout(r,4000))]).then(hideLoader,hideLoader);
  }
}
init();
})();
