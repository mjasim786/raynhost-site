const SESSION_SECONDS=604800, CUSTOMER_IDLE_SECONDS=1800, VERIFY_SECONDS=86400, RESET_SECONDS=3600, PBKDF2_ITERATIONS=100000;
const PRICE_BOOK={
 INR:{starter:24900,business:49900,managed:99900},
 USD:{starter:700,business:1500,managed:2900},
 EUR:{starter:750,business:1499,managed:2799},
 GBP:{starter:650,business:1299,managed:2799},
 AUD:{starter:1000,business:2200,managed:4200},
 CAD:{starter:1000,business:2100,managed:4000},
 SGD:{starter:1000,business:2000,managed:3900},
 JPY:{starter:1100,business:2200,managed:4400},
 CHF:{starter:700,business:1400,managed:2700},
 NZD:{starter:1200,business:2400,managed:4700}
};
const CURRENCY_NAMES={INR:"Indian Rupee",USD:"US Dollar",EUR:"Euro",GBP:"British Pound",AUD:"Australian Dollar",CAD:"Canadian Dollar",SGD:"Singapore Dollar",JPY:"Japanese Yen",CHF:"Swiss Franc",NZD:"New Zealand Dollar"};
const currencyScale=code=>code==="JPY"?1:100;
const minorToMajor=(amount,code)=>Number(amount)/currencyScale(code||"USD");
const enc=new TextEncoder();
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
const jsonWithCookies=(data,status,cookies)=>{const headers=new Headers({"content-type":"application/json; charset=utf-8","cache-control":"no-store"});for(const value of cookies)headers.append("set-cookie",value);return new Response(JSON.stringify(data),{status,headers});};
const bytes=n=>{const a=new Uint8Array(n);crypto.getRandomValues(a);return a;};
const hex=a=>[...new Uint8Array(a)].map(x=>x.toString(16).padStart(2,"0")).join("");
const token=()=>hex(bytes(32));
const hash=async s=>hex(await crypto.subtle.digest("SHA-256",enc.encode(s)));
async function passwordHash(password,salt=hex(bytes(16))){const key=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveBits"]);const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:Uint8Array.from(salt.match(/../g),x=>parseInt(x,16)),iterations:PBKDF2_ITERATIONS},key,256);return "pbkdf2_sha256$"+PBKDF2_ITERATIONS+"$"+salt+"$"+hex(bits);}
async function verifyPassword(password,stored){const [scheme,it,salt]=String(stored).split("$");if(scheme!=="pbkdf2_sha256"||Number(it)!==PBKDF2_ITERATIONS||!salt)return false;return (await passwordHash(password,salt))===stored;}
const cookie=(v,age)=>"rh_session="+v+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+age;
const clearCookie=()=>"rh_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
function getCookie(req){const v=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("rh_session="));return v?v.slice(11):"";}
const email=s=>String(s||"").trim().toLowerCase();
const validEmail=s=>s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const validPassword=s=>typeof s==="string"&&s.length>=12&&s.length<=128;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function readBody(req,maxBytes=12000){
 const type=String(req.headers.get("Content-Type")||"").split(";")[0].trim().toLowerCase();
 if(type!=="application/json")throw Error("JSON content type required");
 const declared=req.headers.get("Content-Length");
 if(declared!==null&&(!/^[0-9]+$/.test(declared)||Number(declared)>maxBytes))throw Error("Request body too large or invalid");
 if(!req.body)return {};
 const reader=req.body.getReader(),chunks=[];let total=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>maxBytes){await reader.cancel();throw Error("Request body too large");}chunks.push(value);}
 }finally{reader.releaseLock();}
 const joined=new Uint8Array(total);let offset=0;for(const chunk of chunks){joined.set(chunk,offset);offset+=chunk.byteLength;}
 const parsed=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(joined));
 if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw Error("JSON object required");
 return parsed;
}
async function enforceCustomerRateLimit(env,action,scopes,now){
 await env.DB.prepare("DELETE FROM customer_rate_limits WHERE id IN (SELECT id FROM customer_rate_limits WHERE attempted_at<=? ORDER BY attempted_at ASC LIMIT 100)").bind(now-86400).run();
 for(const scope of scopes){
  const scopeHash=await hash("raynhost-rate:"+action+":"+scope.type+":"+scope.value);
  const inserted=await env.DB.prepare("INSERT INTO customer_rate_limits(id,action,scope_hash,attempted_at) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM customer_rate_limits WHERE action=? AND scope_hash=? AND attempted_at>?)<? RETURNING id").bind(crypto.randomUUID(),action,scopeHash,now,action,scopeHash,now-scope.windowSeconds,scope.maxAttempts).first();
  if(!inserted)return false;
 }
 return true;
}
const requestIp=req=>String(req.headers.get("CF-Connecting-IP")||"unknown").slice(0,128);
async function sendEmail(env,to,subject,html,idempotencyKey){if(!env.RESEND_API_KEY||!env.MAIL_FROM)throw Error("Email not configured");const headers={authorization:"Bearer "+env.RESEND_API_KEY,"content-type":"application/json"};if(idempotencyKey)headers["Idempotency-Key"]=idempotencyKey;const r=await fetch("https://api.resend.com/emails",{method:"POST",headers,body:JSON.stringify({from:env.MAIL_FROM,to:[to],subject,html})});if(!r.ok)throw Error("Email delivery failed");}
async function emailToken(db,cid,purpose,ttl){const t=token(),now=Math.floor(Date.now()/1000);await db.prepare("INSERT INTO email_tokens(id,customer_id,token_hash,purpose,created_at,expires_at) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),cid,await hash(t),purpose,now,now+ttl).run();return t;}
async function session(db,cid,expectedPasswordHash){const t=token(),now=Math.floor(Date.now()/1000),tokenHash=await hash(t);const inserted=await db.prepare("INSERT INTO sessions(id,customer_id,token_hash,created_at,expires_at,last_seen_at) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM customers WHERE id=? AND password_hash=? AND status='active' AND email_verified_at IS NOT NULL) RETURNING id").bind(crypto.randomUUID(),cid,tokenHash,now,now+SESSION_SECONDS,now,cid,expectedPasswordHash).first();return inserted?t:null;}
async function me(req,env){const t=getCookie(req);if(!t)return null;const now=Math.floor(Date.now()/1000),tokenHash=await hash(t);const s=await env.DB.prepare("SELECT s.id AS session_id,s.last_seen_at,s.expires_at,c.id,c.email,c.full_name,c.avatar_data_url FROM sessions s JOIN customers c ON c.id=s.customer_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND c.status='active' AND c.email_verified_at IS NOT NULL").bind(tokenHash).first();if(!s)return null;if(s.expires_at<=now||s.last_seen_at<=now-CUSTOMER_IDLE_SECONDS){await env.DB.prepare("UPDATE sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL").bind(now,s.session_id).run();return null;}const touched=await env.DB.prepare("UPDATE sessions SET last_seen_at=? WHERE id=? AND token_hash=? AND revoked_at IS NULL AND expires_at>? AND last_seen_at>? AND EXISTS (SELECT 1 FROM customers c WHERE c.id=sessions.customer_id AND c.status='active' AND c.email_verified_at IS NOT NULL)").bind(now,s.session_id,tokenHash,now,now-CUSTOMER_IDLE_SECONDS).run();if(Number(touched.meta?.changes||0)!==1)return null;return {id:s.id,email:s.email,full_name:s.full_name,avatar_data_url:s.avatar_data_url||null,session_id:s.session_id};}
async function authorizeAdminDashboard(req,env){const t=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("rh_admin_session="))?.slice(17)||"";if(!t)return null;const now=Math.floor(Date.now()/1000),idleCutoff=now-1800,tokenHash=await hash(t);const a=await env.DB.prepare("SELECT s.id AS session_id,a.id FROM admin_sessions s JOIN admin_users a ON a.id=s.admin_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND s.last_seen_at>? AND a.status='active'").bind(tokenHash,now,idleCutoff).first();if(!a)return null;const touched=await env.DB.prepare("UPDATE admin_sessions SET last_seen_at=? WHERE id=? AND token_hash=? AND revoked_at IS NULL AND expires_at>? AND last_seen_at>?").bind(now,a.session_id,tokenHash,now,idleCutoff).run();if(Number(touched.meta?.changes||0)!==1)return null;return {id:a.id};}
function pdfSafe(value){return String(value??"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^\x20-\x7E]/g,"?").replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)");}
function invoicePdf(invoice){
 const lines=[
  ["RAYNHOST",34,790,20],["INVOICE",420,790,18],
  ["Invoice number: "+invoice.invoice_number,40,748,11],
  ["Status: "+String(invoice.status||"issued").toUpperCase(),40,728,10],
  ["Issue date: "+new Date(invoice.issued_at*1000).toISOString().slice(0,10),40,710,10],
  ["BILL TO",40,666,12],[invoice.billing_name,40,644,11],
  [invoice.billing_email,40,626,10],[invoice.country_code,40,608,10]
 ];
 let y=590;
 for(const value of [invoice.address_line1,invoice.address_line2,invoice.city,invoice.state_region,invoice.postal_code].filter(Boolean)){lines.push([value,40,y,10]);y-=16;}
 if(invoice.tax_id_type&&invoice.tax_id)lines.push([String(invoice.tax_id_type).toUpperCase()+": "+invoice.tax_id,40,y-2,10]);
 lines.push(["DESCRIPTION",40,492,10],["WordPress Hosting - "+invoice.plan_name_snapshot,40,468,11],["Billing cycle: "+invoice.billing_cycle,40,448,10],["TOTAL",400,400,11],[(invoice.currency||"USD")+" "+minorToMajor(invoice.amount_minor,invoice.currency||"USD").toFixed(invoice.currency==="JPY"?0:2),400,378,16],["Thank you for choosing RaynHost.",40,90,10],["This invoice was generated electronically by RaynHost.",40,72,8]);
 const stream=lines.map(([t,x,y,size])=>"BT /F1 "+size+" Tf 1 0 0 1 "+x+" "+y+" Tm ("+pdfSafe(t)+") Tj ET").join("\n");
 const objects=[
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  "<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream"
 ];
 let pdf="%PDF-1.4\n",offsets=[0];
 for(let i=0;i<objects.length;i++){offsets.push(pdf.length);pdf+=(i+1)+" 0 obj\n"+objects[i]+"\nendobj\n";}
 const xref=pdf.length;pdf+="xref\n0 "+(objects.length+1)+"\n0000000000 65535 f \n";
 for(let i=1;i<offsets.length;i++)pdf+=String(offsets[i]).padStart(10,"0")+" 00000 n \n";
 pdf+="trailer\n<< /Size "+(objects.length+1)+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF";
 return new TextEncoder().encode(pdf);
}

async function handleCashfreeWebhook(req,env){
 if(!env.DB)return json({error:"Webhook database unavailable."},503);
 if(!env.CASHFREE_WEBHOOK_SECRET)return json({error:"Cashfree webhook verification is not configured."},503);
 const signature=req.headers.get("x-webhook-signature")||"";
 const timestamp=req.headers.get("x-webhook-timestamp")||"";
 if(!signature||!timestamp||timestamp.length>64)return json({error:"Missing webhook signature headers."},400);
 const declared=req.headers.get("Content-Length");
 if(declared!==null&&(!/^[0-9]+$/.test(declared)||Number(declared)>65536))return json({error:"Webhook payload too large."},413);
 const raw=await req.text();
 if(enc.encode(raw).byteLength>65536)return json({error:"Webhook payload too large."},413);
 let expected;
 try{
  const key=await crypto.subtle.importKey("raw",enc.encode(env.CASHFREE_WEBHOOK_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const signed=await crypto.subtle.sign("HMAC",key,enc.encode(timestamp+raw));
  expected=btoa(String.fromCharCode(...new Uint8Array(signed)));
 }catch(error){
  console.error("Cashfree webhook signature calculation failed",{errorName:error?.name||"Error"});
  return json({error:"Webhook verification unavailable."},503);
 }
 let mismatch=expected.length^signature.length;
 for(let i=0;i<Math.max(expected.length,signature.length);i++)mismatch|=(expected.charCodeAt(i)||0)^(signature.charCodeAt(i)||0);
 if(mismatch!==0)return json({error:"Invalid webhook signature."},401);
 let event;
 try{event=JSON.parse(raw)}catch{return json({error:"Invalid webhook JSON."},400)}
 if(!event||typeof event!=="object"||Array.isArray(event))return json({error:"Invalid webhook payload."},400);
 const eventType=String(event.type||"").slice(0,100);
 const data=event.data&&typeof event.data==="object"?event.data:{};
 const subscriptionId=String(data.subscription_id||data.subscription_details?.subscription_id||"").slice(0,200);
 const authorizationStatus=String(data.authorization_details?.authorization_status||"").toUpperCase().slice(0,40);
 const paymentStatus=String(data.payment_status||"").toUpperCase().slice(0,40);
 const paymentType=String(data.payment_type||"").toUpperCase().slice(0,40);
 const merchantPaymentId=String(data.payment_id||"").slice(0,200);
 const providerPaymentId=String(data.cf_payment_id||data.payment_gateway_details?.gateway_payment_id||merchantPaymentId).slice(0,200);
 const paymentCurrencyFromEvent=String(data.payment_currency||"").toUpperCase().slice(0,3);
 const paymentAmount=Number(data.payment_amount);
 const failureReason=String(data.failure_details?.failure_reason||data.failureDetails?.failureReason||"").replace(/[^A-Za-z0-9 _.,:;()/-]/g,"").slice(0,200)||null;
 const retryAttempts=Math.max(0,Math.min(100,Number(data.retry_attempts)||0));
 const scheduleDate=String(data.payment_schedule_date||"").slice(0,64)||null;
 const eventTime=String(event.event_time||"").slice(0,64)||null;
 const eventKey=await hash(timestamp+"\\n"+raw);
 const now=Math.floor(Date.now()/1000);
 const summary=JSON.stringify({subscription_id:subscriptionId||null,authorization_status:authorizationStatus||null,payment_status:paymentStatus||null,payment_type:paymentType||null,provider_payment_id:providerPaymentId||null,payment_amount:Number.isFinite(paymentAmount)?paymentAmount:null,payment_currency:paymentCurrencyFromEvent||null});
 const inserted=await env.DB.prepare("INSERT OR IGNORE INTO payment_webhook_events(id,provider,provider_event_id,event_type,signature_verified,processing_status,payload_summary,received_at) VALUES(?,'cashfree',?,?,1,'received',?,?)").bind(crypto.randomUUID(),eventKey,eventType||"UNKNOWN",summary,now).run();
 if(Number(inserted.meta?.changes||0)!==1){
  const prior=await env.DB.prepare("SELECT processing_status FROM payment_webhook_events WHERE provider='cashfree' AND provider_event_id=?").bind(eventKey).first();
  if(!prior)return json({error:"Webhook event could not be recorded."},503);
  if(["processed","ignored"].includes(prior.processing_status))return json({received:true,duplicate:true});
  // A prior delivery may have stopped after recording the event. Retry processing
  // received/failed rows instead of acknowledging and permanently losing the event.
 }
 let outcome="ignored";
 if(eventType==="SUBSCRIPTION_AUTH_STATUS"&&subscriptionId&&authorizationStatus==="ACTIVE"){
  const enrollment=await env.DB.prepare("SELECT id,billing_cycle,authorization_expires_at FROM trial_enrollments WHERE provider='cashfree' AND provider_subscription_ref=? AND status='pending_authorization' AND trial_starts_at IS NULL").bind(subscriptionId).first();
  if(enrollment&&Number(enrollment.authorization_expires_at)>now){
   const trialEnd=now+1209600;
   const authRef=String(data.payment_id||data.cf_payment_id||"").slice(0,200)||null;
   const statements=[
    env.DB.prepare("UPDATE trial_enrollments SET provider_authorization_ref=COALESCE(?,provider_authorization_ref),status='trialing',trial_starts_at=?,trial_ends_at=?,first_charge_at=?,first_charge_notice_sent_at=NULL,first_charge_notice_status='pending',next_billing_at=?,authorization_expires_at=NULL,updated_at=? WHERE id=? AND provider='cashfree' AND provider_subscription_ref=? AND status='pending_authorization' AND trial_starts_at IS NULL").bind(authRef,now,trialEnd,trialEnd,trialEnd,now,enrollment.id,subscriptionId),
    env.DB.prepare("INSERT OR IGNORE INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) SELECT ?,NULL,'system','cashfree.subscription_authorized','trial_enrollment',?,?,? WHERE EXISTS (SELECT 1 FROM trial_enrollments WHERE id=? AND status='trialing' AND trial_starts_at=?)").bind(eventKey,enrollment.id,JSON.stringify({provider:"cashfree",authorization_status:authorizationStatus,trial_starts_at:now,trial_ends_at:trialEnd,first_charge_at:trialEnd}),now,enrollment.id,now)
   ];
   const results=await env.DB.batch(statements);
   if(Number(results?.[0]?.meta?.changes||0)===1)outcome="processed";
   else outcome="ignored";
  }
 }else if(eventType==="SUBSCRIPTION_AUTH_STATUS"&&authorizationStatus==="FAILURE"&&subscriptionId){
  const enrollment=await env.DB.prepare("SELECT id,customer_id,slot_number,authorization_expires_at FROM trial_enrollments WHERE provider='cashfree' AND provider_subscription_ref=? AND status='pending_authorization' AND trial_starts_at IS NULL").bind(subscriptionId).first();
  if(enrollment){
   const failedStatus=Number(enrollment.authorization_expires_at)>now?"payment_failed":"expired";
   const changed=await env.DB.prepare("UPDATE trial_enrollments SET status=?,authorization_expires_at=NULL,provider_session_ref=NULL,provider_session_expires_at=NULL,updated_at=? WHERE id=? AND status='pending_authorization' AND trial_starts_at IS NULL").bind(failedStatus,now,enrollment.id).run();
   if(Number(changed.meta?.changes||0)===1){
    await env.DB.batch([
     env.DB.prepare("UPDATE trial_offer_slots SET claimed_by_customer_id=NULL,claimed_at=NULL WHERE slot_number=? AND claimed_by_customer_id=?").bind(enrollment.slot_number,enrollment.customer_id),
     env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'system','cashfree.subscription_authorization_failed','trial_enrollment',?,?,?)").bind(crypto.randomUUID(),enrollment.id,JSON.stringify({provider:"cashfree",authorization_status:authorizationStatus,reservation_status:failedStatus}),now)
    ]);
    outcome="processed";
   }
  }
 }else if(["SUBSCRIPTION_PAYMENT_SUCCESS","SUBSCRIPTION_PAYMENT_FAILED","SUBSCRIPTION_PAYMENT_CANCELLED"].includes(eventType)){
  const expectedStatus=eventType==="SUBSCRIPTION_PAYMENT_SUCCESS"?"SUCCESS":eventType==="SUBSCRIPTION_PAYMENT_FAILED"?"FAILED":"CANCELLED";
  if(subscriptionId&&providerPaymentId&&paymentType==="CHARGE"&&paymentStatus===expectedStatus&&Number.isFinite(paymentAmount)&&paymentAmount>0){
   const enrollment=await env.DB.prepare("SELECT id,amount_minor,currency,status,first_charge_at FROM trial_enrollments WHERE provider='cashfree' AND provider_subscription_ref=? AND status IN ('trialing','trial_expired','active')").bind(subscriptionId).first();
   // Cashfree subscription payment entities may omit payment_currency. In that case,
   // use the currency fixed on the matched enrollment; never infer it from the browser.
   const paymentCurrency=paymentCurrencyFromEvent||String(enrollment?.currency||"").toUpperCase().slice(0,3);
   const amountMinor=paymentCurrency.length===3?Math.round(paymentAmount*currencyScale(paymentCurrency)):0;
   if(enrollment&&amountMinor>0&&Number(enrollment.amount_minor)===amountMinor&&String(enrollment.currency).toUpperCase()===paymentCurrency){
    const paymentOutcome=expectedStatus==="SUCCESS"?"success":expectedStatus==="FAILED"?"failed":"cancelled";
    const saved=await env.DB.prepare("INSERT OR IGNORE INTO trial_subscription_payments(id,enrollment_id,provider,provider_payment_id,merchant_payment_id,event_type,payment_type,status,amount_minor,currency,schedule_date,event_time,retry_attempts,failure_reason,received_at,created_at) VALUES(?,?,'cashfree',?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),enrollment.id,providerPaymentId,merchantPaymentId||null,eventType,paymentType,paymentOutcome,amountMinor,paymentCurrency,scheduleDate,eventTime,retryAttempts,failureReason,now,now).run();
    if(Number(saved.meta?.changes||0)===1){
     let subscriptionActivated=false;
     if(paymentOutcome==="success"){
      const activated=await env.DB.prepare("UPDATE trial_enrollments SET status='active',updated_at=? WHERE id=? AND provider='cashfree' AND status IN ('trialing','trial_expired','active') AND (status='active' OR (first_charge_at IS NOT NULL AND first_charge_at<=?))").bind(now,enrollment.id,now).run();
      subscriptionActivated=Number(activated.meta?.changes||0)===1&&enrollment.status!=="active";
     }
     const auditType=paymentOutcome==="success"?"cashfree.subscription_payment_succeeded":paymentOutcome==="failed"?"cashfree.subscription_payment_failed":"cashfree.subscription_payment_cancelled";
     await env.DB.prepare("INSERT OR IGNORE INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'system',?,'trial_enrollment',?,?,?)").bind(eventKey,auditType,enrollment.id,JSON.stringify({provider:"cashfree",provider_payment_id:providerPaymentId,payment_type:paymentType,payment_status:paymentStatus,amount_minor:amountMinor,currency:paymentCurrency,retry_attempts:retryAttempts,schedule_date:scheduleDate,failure_reason:failureReason,subscription_activated:subscriptionActivated}),now).run();
     outcome="processed";
    }
   }
  }
 }
 await env.DB.prepare("UPDATE payment_webhook_events SET processing_status=?,processed_at=? WHERE provider='cashfree' AND provider_event_id=? AND processing_status IN ('received','failed')").bind(outcome,now,eventKey).run();
 return json({received:true,processed:outcome==="processed"});
}

async function reconcileCashfreeTrial(env,subscriptionId,source){
 if(!env.CASHFREE_CLIENT_ID||!env.CASHFREE_CLIENT_SECRET)return {ok:false,reason:"credentials_unavailable"};
 let response,data={};
 try{response=await fetch("https://sandbox.cashfree.com/pg/subscriptions/"+encodeURIComponent(subscriptionId),{method:"GET",headers:{"accept":"application/json","x-api-version":"2025-01-01","x-client-id":env.CASHFREE_CLIENT_ID,"x-client-secret":env.CASHFREE_CLIENT_SECRET}});data=await response.json().catch(()=>({}));}
 catch(error){console.error("Cashfree subscription verification request failed",{errorName:error?.name||"Error",source});return {ok:false,reason:"provider_unavailable"};}
 if(!response.ok)return {ok:false,reason:"provider_rejected",http_status:response.status};
 if(String(data.subscription_id||"")!==subscriptionId)return {ok:false,reason:"subscription_mismatch"};
 const authorizationStatus=String(data.authorization_details?.authorization_status||"PENDING").toUpperCase();
 const enrollment=await env.DB.prepare("SELECT id,customer_id,slot_number,status,trial_starts_at,authorization_expires_at FROM trial_enrollments WHERE provider='cashfree' AND provider_subscription_ref=?").bind(subscriptionId).first();
 if(!enrollment)return {ok:true,matched:false,authorization_status:authorizationStatus};
 if(authorizationStatus==="FAILURE"&&enrollment.status==="pending_authorization"&&enrollment.trial_starts_at===null){
  const now=Math.floor(Date.now()/1000),failedStatus=Number(enrollment.authorization_expires_at)>now?"payment_failed":"expired";
  const changed=await env.DB.prepare("UPDATE trial_enrollments SET status=?,authorization_expires_at=NULL,provider_session_ref=NULL,provider_session_expires_at=NULL,updated_at=? WHERE id=? AND status='pending_authorization' AND trial_starts_at IS NULL").bind(failedStatus,now,enrollment.id).run();
  if(Number(changed.meta?.changes||0)===1){
   await env.DB.batch([
    env.DB.prepare("UPDATE trial_offer_slots SET claimed_by_customer_id=NULL,claimed_at=NULL WHERE slot_number=? AND claimed_by_customer_id=?").bind(enrollment.slot_number,enrollment.customer_id),
    env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'system','cashfree.subscription_authorization_failed','trial_enrollment',?,?,?)").bind(crypto.randomUUID(),enrollment.id,JSON.stringify({provider:"cashfree",authorization_status:authorizationStatus,reservation_status:failedStatus,verification_source:source}),now)
   ]);
   return {ok:true,matched:true,authorization_status:authorizationStatus,trial_status:failedStatus,trial_activated:false};
  }
 }
 if(authorizationStatus==="ACTIVE"&&enrollment.status==="pending_authorization"&&enrollment.trial_starts_at===null&&Number(enrollment.authorization_expires_at)>Math.floor(Date.now()/1000)){
  const now=Math.floor(Date.now()/1000),trialEnd=now+1209600,authRef=String(data.authorization_details?.payment_id||data.authorization_details?.authorization_reference||"").slice(0,200)||null;
  const updated=await env.DB.prepare("UPDATE trial_enrollments SET provider_authorization_ref=COALESCE(?,provider_authorization_ref),status='trialing',trial_starts_at=?,trial_ends_at=?,first_charge_at=?,first_charge_notice_sent_at=NULL,first_charge_notice_status='pending',next_billing_at=?,authorization_expires_at=NULL,updated_at=? WHERE id=? AND provider='cashfree' AND provider_subscription_ref=? AND status='pending_authorization' AND trial_starts_at IS NULL").bind(authRef,now,trialEnd,trialEnd,trialEnd,now,enrollment.id,subscriptionId).run();
  if(Number(updated.meta?.changes||0)===1){await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'system','cashfree.subscription_authorization_verified','trial_enrollment',?,?,?)").bind(crypto.randomUUID(),enrollment.id,JSON.stringify({provider:"cashfree",verification_source:source,authorization_status:authorizationStatus,trial_starts_at:now,trial_ends_at:trialEnd}),now).run();return {ok:true,matched:true,authorization_status:authorizationStatus,trial_status:"trialing",trial_activated:true};}
 }
 const current=await env.DB.prepare("SELECT status FROM trial_enrollments WHERE id=?").bind(enrollment.id).first();
 return {ok:true,matched:true,authorization_status:authorizationStatus,trial_status:current?.status||enrollment.status,trial_activated:false};
}

async function api(req,env,ctx){const u=new URL(req.url),p=u.pathname,m=req.method;if(m==="GET"&&p==="/api/health")return json({ok:true,service:"raynhost-portal"});if(m==="OPTIONS")return new Response(null,{status:204,headers:{allow:"GET, POST, OPTIONS"}});if(m!=="GET"&&m!=="POST")return json({error:"Method not allowed"},405);if(m==="POST"&&p==="/api/webhooks/cashfree")return handleCashfreeWebhook(req,env);if(m==="POST"&&p==="/api/trials/cashfree-return"){
  let form;try{form=await req.formData()}catch{return Response.redirect(env.APP_ORIGIN+"/portal.html?cashfree_return=invalid",303)}
  const subscriptionId=String(form.get("subscriptionId")||"").slice(0,200);
  if(!subscriptionId)return Response.redirect(env.APP_ORIGIN+"/portal.html?cashfree_return=unmatched",303);
  const known=await env.DB.prepare("SELECT id FROM trial_enrollments WHERE provider='cashfree' AND provider_subscription_ref=?").bind(subscriptionId).first();
  if(!known)return Response.redirect(env.APP_ORIGIN+"/portal.html?cashfree_return=unmatched",303);
  const verified=await reconcileCashfreeTrial(env,subscriptionId,"customer_return");
  if(!verified.ok)return Response.redirect(env.APP_ORIGIN+"/portal.html?cashfree_return=verification_pending",303);
  if(verified.authorization_status==="ACTIVE"&&verified.trial_status==="trialing")return Response.redirect(env.APP_ORIGIN+"/portal.html?cashfree_return=success",303);
  if(verified.authorization_status==="FAILURE")return Response.redirect(env.APP_ORIGIN+"/portal.html?cashfree_return=failed",303);
  return Response.redirect(env.APP_ORIGIN+"/portal.html?cashfree_return=pending",303);
 }
 if(m==="POST"&&(!req.headers.get("Origin")||req.headers.get("Origin")!==env.APP_ORIGIN))return json({error:"Origin rejected"},403);if(!env.DB)return json({error:"Database unavailable"},503);
if(m==="POST"&&p==="/api/register"){let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}const now=Math.floor(Date.now()/1000),ip=requestIp(req);if(!await enforceCustomerRateLimit(env,"register",[{type:"ip",value:ip,windowSeconds:900,maxAttempts:5}],now))return json({error:"Too many registration attempts. Please try again in 15 minutes."},429);const cleanNamePart=value=>String(value||"").normalize("NFC").trim().replace(/\s+/g," "),firstName=cleanNamePart(d.first_name),lastName=cleanNamePart(d.last_name),validNamePart=value=>value.length>=1&&value.length<=50&&/^[\p{L}][\p{L}\p{M}.'-]*(?:\s+[\p{L}][\p{L}\p{M}.'-]*)*$/u.test(value)&&!value.includes("@")&&!/\b(?:https?:|www\.)/i.test(value),name=firstName+" "+lastName,em=email(d.email),pw=d.password;if(!validNamePart(firstName)||!validNamePart(lastName)||name.length>100||!validEmail(em)||!validPassword(pw))return json({error:"Enter a valid first name, last name, email, and password of at least 12 characters. Email addresses and usernames are not accepted as names."},400);if(!await enforceCustomerRateLimit(env,"register",[{type:"email",value:em,windowSeconds:3600,maxAttempts:3}],now))return json({message:"If this address can be registered, a verification email will be sent."},202);const id=crypto.randomUUID();try{await env.DB.prepare("INSERT INTO customers(id,email,password_hash,full_name,status,created_at,updated_at) VALUES(?,?,?,?, 'pending',?,?)").bind(id,em,await passwordHash(pw),name,now,now).run()}catch(error){console.error("RaynHost registration database insert failed",{errorName:error?.name||"Error",errorMessage:String(error?.message||"Unknown database error").slice(0,300)});return json({message:"If this address can be registered, a verification email will be sent."},202)}const t=await emailToken(env.DB,id,"verify_email",VERIFY_SECONDS);const link=env.APP_ORIGIN+"/verify-email.html?token="+encodeURIComponent(t);try{await sendEmail(env,em,"Verify your RaynHost account","<p>Hello "+esc(name)+",</p><p><a href='"+link+"'>Verify your email address</a></p><p>This link expires in 24 hours.</p>")}catch{await env.DB.prepare("DELETE FROM customers WHERE id=?").bind(id).run();return json({error:"Verification email could not be sent. Please try later."},503)}return json({message:"If this address can be registered, a verification email will be sent."},202);}
if(m==="POST"&&p==="/api/verify-email"){const verifyNow=Math.floor(Date.now()/1000);if(!await enforceCustomerRateLimit(env,"verify_email",[{type:"ip",value:requestIp(req),windowSeconds:900,maxAttempts:20}],verifyNow))return json({error:"Too many verification attempts. Please wait 15 minutes before trying again."},429);let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}const t=String(d.token||"");if(!/^[a-f0-9]{64}$/.test(t))return json({error:"Invalid or expired link"},400);const now=Math.floor(Date.now()/1000),r=await env.DB.prepare("UPDATE email_tokens SET consumed_at=? WHERE token_hash=? AND purpose='verify_email' AND consumed_at IS NULL AND expires_at>? RETURNING id,customer_id").bind(now,await hash(t),now).first();if(!r)return json({error:"Invalid or expired link"},400);await env.DB.prepare("UPDATE customers SET email_verified_at=?,status='active',updated_at=? WHERE id=? AND status='pending'").bind(now,now,r.customer_id).run();return json({message:"Email verified. You can now sign in."});}
if(m==="POST"&&p==="/api/login"){let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}const em=email(d.email),pw=String(d.password||""),now=Math.floor(Date.now()/1000),loginScopes=[{type:"ip",value:requestIp(req),windowSeconds:900,maxAttempts:20}];if(validEmail(em))loginScopes.push({type:"email",value:em,windowSeconds:900,maxAttempts:10});if(!await enforceCustomerRateLimit(env,"login",loginScopes,now))return json({error:"Too many sign-in attempts. Please wait 15 minutes before trying again."},429);if(!validEmail(em)||pw.length>128)return json({error:"Invalid credentials or email not verified"},401);const c=await env.DB.prepare("SELECT id,email,password_hash,status,email_verified_at FROM customers WHERE email=?").bind(em).first();if(!c||c.status!=="active"||!c.email_verified_at||!(await verifyPassword(pw,c.password_hash)))return json({error:"Invalid credentials or email not verified"},401);const t=await session(env.DB,c.id,c.password_hash);if(!t)return json({error:"Invalid credentials or email not verified"},401);await env.DB.prepare("UPDATE customers SET last_login_at=?,updated_at=? WHERE id=? AND password_hash=? AND status='active' AND email_verified_at IS NOT NULL").bind(now,now,c.id,c.password_hash).run();return json({customer:{email:c.email}},200,{"set-cookie":cookie(t,SESSION_SECONDS)});}
if(m==="POST"&&p==="/api/logout"){const t=getCookie(req);if(t)await env.DB.prepare("UPDATE sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL").bind(Math.floor(Date.now()/1000),await hash(t)).run();return json({message:"Signed out"},200,{"set-cookie":clearCookie()});}
if(m==="GET"&&p==="/api/me"){const c=await me(req,env);return c?json({customer:{id:c.id,name:c.full_name,email:c.email,avatar:c.avatar_data_url||null}}):json({error:"Not signed in"},401,getCookie(req)?{"set-cookie":clearCookie()}:{});}
if(m==="POST"&&p==="/api/profile/avatar"){
 const customer=await me(req,env);
 if(!customer)return json({error:"Please sign in to update your profile photo."},401,getCookie(req)?{"set-cookie":clearCookie()}:{}); 
 let d;try{d=await readBody(req,400000)}catch{return json({error:"Invalid image upload."},400)}
 const data=String(d.data_url||"");
 const match=data.match(/^data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/);
 if(!match||data.length>300000)return json({error:"Choose a JPG, PNG or WebP photo smaller than 220 KB after processing."},400);
 const bytes=atob(match[2]);
 if(bytes.length>220000)return json({error:"Profile photo must be 220 KB or smaller."},400);
 const now=Math.floor(Date.now()/1000);
 if(!await enforceCustomerRateLimit(env,"register",[{type:"profile_avatar",value:customer.id,windowSeconds:3600,maxAttempts:5}],now))return json({error:"Too many profile updates. Please try again later."},429);
 const updated=await env.DB.prepare("UPDATE customers SET avatar_data_url=?,updated_at=? WHERE id=? AND status='active' AND email_verified_at IS NOT NULL RETURNING id").bind(data,now,customer.id).first();
 if(!updated)return json({error:"Your profile photo could not be saved. Please sign in again."},401);
 await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,?,'customer','customer.profile_photo_updated','customer',?,?,?)").bind(crypto.randomUUID(),customer.id,customer.id,JSON.stringify({format:match[1],bytes:bytes.length}),now).run();
 return json({message:"Your profile photo has been updated.",customer:{avatar:data}});
}
if(m==="POST"&&p==="/api/profile/name"){
 const customer=await me(req,env);
 if(!customer)return json({error:"Please sign in to update your profile."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});
 let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
 const cleanNamePart=value=>String(value||"").normalize("NFC").trim().replace(/\s+/g," ");
 const firstName=cleanNamePart(d.first_name),lastName=cleanNamePart(d.last_name);
 const validNamePart=value=>value.length>=1&&value.length<=50&&/^[\p{L}][\p{L}\p{M}.'-]*(?:\s+[\p{L}][\p{L}\p{M}.'-]*)*$/u.test(value)&&!value.includes("@")&&!/\b(?:https?:|www\.)/i.test(value);
 const name=firstName+" "+lastName;
 if(!validNamePart(firstName)||!validNamePart(lastName)||name.length>100)return json({error:"Enter a valid first name and last name using letters, spaces, apostrophes, periods, or hyphens. Email addresses and usernames are not accepted."},400);
 const now=Math.floor(Date.now()/1000);
 if(!await enforceCustomerRateLimit(env,"register",[{type:"profile_name",value:customer.id,windowSeconds:3600,maxAttempts:5}],now))return json({error:"Too many profile updates. Please try again later."},429);
 const updated=await env.DB.prepare("UPDATE customers SET full_name=?,updated_at=? WHERE id=? AND status='active' AND email_verified_at IS NOT NULL RETURNING full_name").bind(name,now,customer.id).first();
 if(!updated)return json({error:"Your profile could not be updated. Please sign in again."},401);
 await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,?,'customer','customer.profile_name_updated','customer',?,?,?)").bind(crypto.randomUUID(),customer.id,customer.id,JSON.stringify({field:"full_name"}),now).run();
 return json({message:"Your profile name has been updated.",customer:{name:updated.full_name}});
}
if(m==="GET"&&p==="/api/session/status"){const t=getCookie(req);if(!t)return json({error:"Not signed in"},401);const now=Math.floor(Date.now()/1000),tokenHash=await hash(t);const s=await env.DB.prepare("SELECT s.id,s.last_seen_at,s.expires_at FROM sessions s JOIN customers c ON c.id=s.customer_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND c.status='active' AND c.email_verified_at IS NOT NULL").bind(tokenHash).first();if(!s||s.expires_at<=now||s.last_seen_at<=now-CUSTOMER_IDLE_SECONDS){if(s)await env.DB.prepare("UPDATE sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL").bind(now,s.id).run();return json({error:"Your session is no longer active. Please sign in again."},401,{"set-cookie":clearCookie()});}return json({active:true});}if(m==="POST"&&p==="/api/password/change"){const customer=await me(req,env);if(!customer)return json({error:"Please sign in again to change your password."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}const current=typeof d.current_password==="string"?d.current_password:"",next=d.new_password;if(current.length>128||!validPassword(next))return json({error:"Your new password must be 12–128 characters."},400);if(current===next)return json({error:"Choose a new password different from your current password."},400);const account=await env.DB.prepare("SELECT password_hash FROM customers WHERE id=? AND status='active'").bind(customer.id).first();if(!account||!(await verifyPassword(current,account.password_hash)))return json({error:"Current password is incorrect."},400);const now=Math.floor(Date.now()/1000),newHash=await passwordHash(next);await env.DB.batch([env.DB.prepare("UPDATE customers SET password_hash=?,updated_at=? WHERE id=? AND status='active'").bind(newHash,now,customer.id),env.DB.prepare("UPDATE sessions SET revoked_at=? WHERE customer_id=? AND revoked_at IS NULL").bind(now,customer.id)]);return json({message:"Password changed successfully. Please sign in again."},200,{"set-cookie":clearCookie()});}
if(m==="POST"&&p==="/api/trials/enroll"){
 const customer=await me(req,env);if(!customer)return json({error:"Please sign in to request the launch trial."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});
 let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
 const cycle=String(d.billing_cycle||"");if(!["monthly","annual"].includes(cycle)||d.plan_id!=="starter"||d.consent!==true)return json({error:"Choose Starter Local, select monthly or annual billing, and accept the trial terms."},400);
 const currency=String(d.currency||"USD").toUpperCase(),priceSet=PRICE_BOOK[currency];if(!priceSet)return json({error:"Choose a supported billing currency."},400);const now=Math.floor(Date.now()/1000),amount=priceSet.starter*(cycle==="monthly"?1:10),consentVersion="starter-trial-v3";
 const consentText="I request a 14-day Starter Local WordPress hosting trial for the first 25 eligible clients. I understand that payment details and recurring-payment authorization must be completed with the payment provider before the trial can begin. The selected plan price is "+minorToMajor(amount,currency)+" "+currency+" "+(cycle==="monthly"?"monthly":"annually")+", but no automatic post-trial hosting charge is enabled in the current RaynHost preview workflow. The end of the trial does not by itself authorize a charge. Before any paid conversion, RaynHost will disclose the amount, schedule and renewal terms, explain how to cancel, obtain any required customer authorization, and provide any required pre-debit notice. The existing 30-day refund policy applies from the first successful paid charge.";
 const consentHash=await hash(consentText);
 const existing=await env.DB.prepare("SELECT id,status,slot_number,trial_starts_at FROM trial_enrollments WHERE customer_id=?").bind(customer.id).first();
 if(existing && (!["expired","cancelled","payment_failed"].includes(existing.status) || existing.trial_starts_at!==null)){
  return json({error:"A launch-trial request already exists for this account. Check its status before requesting another place.",enrollment:existing},409);
 }
 let slot=await env.DB.prepare("SELECT slot_number FROM trial_offer_slots WHERE claimed_by_customer_id=?").bind(customer.id).first();
 if(!slot){
  try{
   slot=await env.DB.prepare("UPDATE trial_offer_slots SET claimed_by_customer_id=?,claimed_at=? WHERE slot_number=(SELECT slot_number FROM trial_offer_slots WHERE claimed_by_customer_id IS NULL ORDER BY slot_number LIMIT 1) AND claimed_by_customer_id IS NULL RETURNING slot_number").bind(customer.id,now).first();
  }catch(error){
   slot=await env.DB.prepare("SELECT slot_number FROM trial_offer_slots WHERE claimed_by_customer_id=?").bind(customer.id).first();
   if(!slot)throw error;
  }
 }
 if(!slot)return json({error:"All 25 launch-trial places have been reserved. The offer is no longer available."},409);
 const id=existing?.id||crypto.randomUUID(),expires=now+1800;
 try{
  if(existing){
   await env.DB.prepare("UPDATE trial_enrollments SET slot_number=?,billing_cycle=?,amount_minor=?,currency=?,provider='cashfree',status='pending_authorization',consent_version=?,consent_text_hash=?,consented_at=?,authorization_expires_at=?,trial_starts_at=NULL,trial_ends_at=NULL,next_billing_at=NULL,cancelled_at=NULL,provider_subscription_ref=NULL,provider_authorization_ref=NULL,provider_session_ref=NULL,provider_session_expires_at=NULL,updated_at=? WHERE customer_id=? AND status IN ('expired','cancelled','payment_failed') AND trial_starts_at IS NULL").bind(slot.slot_number,cycle,amount,currency,consentVersion,consentHash,now,expires,now,customer.id).run();
  }else{
   await env.DB.prepare("INSERT INTO trial_enrollments(id,customer_id,slot_number,plan_id,billing_cycle,amount_minor,currency,provider,status,consent_version,consent_text_hash,consented_at,authorization_expires_at,created_at,updated_at) VALUES(?,?,?,'starter',?,?,?,'cashfree','pending_authorization',?,?,?,?,?,?)").bind(id,customer.id,slot.slot_number,cycle,amount,currency,consentVersion,consentHash,now,expires,now,now).run();
  }
 }catch(error){await env.DB.prepare("UPDATE trial_offer_slots SET claimed_by_customer_id=NULL,claimed_at=NULL WHERE slot_number=? AND claimed_by_customer_id=?").bind(slot.slot_number,customer.id).run();console.error("Trial enrollment save failed",error);return json({error:"Trial enrollment could not be saved. Please try again."},500)}
 await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,?,'customer','trial_enrollment_requested','trial_enrollment',?,?,?)").bind(crypto.randomUUID(),customer.id,id,JSON.stringify({slot_number:slot.slot_number,billing_cycle:cycle,amount_minor:amount,currency,retry:!!existing}),now).run();
 return json({message:"Your launch-trial place is temporarily reserved for 30 minutes. Complete payment authorization when the secure provider checkout is available. Your 14-day trial has not started and no payment has been taken.",enrollment:{id,slot_number:slot.slot_number,billing_cycle:cycle,amount_minor:amount,currency,status:"pending_authorization",authorization_expires_at:expires}},201);
}
if(m==="POST"&&p==="/api/trials/cashfree-checkout"){
 const customer=await me(req,env);if(!customer)return json({error:"Please sign in to continue."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});
 if(!env.CASHFREE_CLIENT_ID||!env.CASHFREE_CLIENT_SECRET)return json({error:"Cashfree Test credentials are not configured."},503);
 const now=Math.floor(Date.now()/1000);
 const enrollment=await env.DB.prepare("SELECT t.id,t.status,t.currency,t.amount_minor,t.billing_cycle,t.customer_phone,t.provider_subscription_ref,t.provider_session_ref,t.provider_session_expires_at,t.authorization_expires_at,c.email,c.full_name FROM trial_enrollments t JOIN customers c ON c.id=t.customer_id WHERE t.customer_id=? ORDER BY t.created_at DESC LIMIT 1").bind(customer.id).first();
 if(!enrollment||enrollment.status!=="pending_authorization"||!enrollment.authorization_expires_at||enrollment.authorization_expires_at<=now)return json({error:"Your trial reservation has expired. Please reserve a new place before authorizing."},409);
 if(enrollment.currency!=="INR")return json({error:"Cashfree eNACH authorization is currently available only for INR trial reservations."},400);
 const customerName=String(enrollment.full_name||"").normalize("NFC").trim().replace(/\s+/g," ");
 if(!/^[\p{L}][\p{L}\p{M}.'-]*(?:\s+[\p{L}][\p{L}\p{M}.'-]*)+$/u.test(customerName))return json({error:"Add your real first and last name in Profile details before continuing to Cashfree authorization."},400);
 const phone=String(enrollment.customer_phone||"");
 if(!/^[6-9][0-9]{9}$/.test(phone))return json({error:"Save a valid Indian mobile number before continuing."},400);
 if(enrollment.provider_session_ref&&enrollment.provider_session_expires_at>now)return json({subscription_session_id:enrollment.provider_session_ref,environment:"sandbox",reused:true});
 const amount=minorToMajor(enrollment.amount_minor,"INR");
 const refreshAttempt=!!enrollment.provider_subscription_ref;
 const subscriptionId="rh_"+enrollment.id.replace(/-/g,"")+"_"+crypto.randomUUID().replace(/-/g,"").slice(0,12);
 const expiry=new Date(enrollment.authorization_expires_at*1000).toISOString();
 const payload={
  subscription_id:subscriptionId,
  customer_details:{customer_name:customerName.slice(0,100),customer_email:enrollment.email,customer_phone:phone},
  plan_details:{plan_name:"RaynHost Starter Local "+enrollment.billing_cycle,plan_type:"ON_DEMAND",plan_amount:amount,plan_max_amount:amount,plan_max_cycles:0,plan_currency:"INR",plan_note:"RaynHost 14-day Starter Local trial; first charge requires separate merchant initiation."},
  authorization_details:{authorization_amount:1,authorization_amount_refund:false,payment_methods:["enach"]},
  subscription_meta:{return_url:env.APP_ORIGIN+"/api/trials/cashfree-return",notification_channel:["EMAIL","SMS"],session_id_expiry:expiry}
 };
 let response,providerData;
 try{
  response=await fetch("https://sandbox.cashfree.com/pg/subscriptions",{method:"POST",headers:{"content-type":"application/json","accept":"application/json","x-api-version":"2025-01-01","x-client-id":env.CASHFREE_CLIENT_ID,"x-client-secret":env.CASHFREE_CLIENT_SECRET},body:JSON.stringify(payload)});
  providerData=await response.json();
 }catch(error){
  console.error("Cashfree subscription creation request failed",{errorName:error?.name||"Error"});
  return json({error:"Cashfree Test could not be reached. No trial has started."},502);
 }
 if(!response.ok||!providerData?.subscription_session_id||!providerData?.subscription_id){
  const providerCode=String(providerData?.code||"").slice(0,80);
  const providerMessage=String(providerData?.message||"").slice(0,220);
  const requestId=String(response.headers.get("x-request-id")||"").slice(0,120);
  console.error("Cashfree subscription creation rejected",{httpStatus:response.status,providerCode,requestId:requestId||undefined});
  return json({error:"Cashfree did not create the authorization session. No payment or trial was started.",provider_code:providerCode||undefined,provider_message:providerMessage||undefined,request_id:requestId||undefined},502);
 }
 const providerRef=String(providerData.subscription_id).slice(0,200);
 const sessionRef=String(providerData.subscription_session_id).slice(0,1000);
 const sessionExpiry=Math.min(enrollment.authorization_expires_at,now+1800);
 const saved=await env.DB.prepare("UPDATE trial_enrollments SET provider_subscription_ref=?,provider_session_ref=?,provider_session_expires_at=?,updated_at=? WHERE id=? AND customer_id=? AND status='pending_authorization' AND provider_subscription_ref IS ? AND (provider_session_expires_at IS NULL OR provider_session_expires_at<=?) AND authorization_expires_at>?").bind(providerRef,sessionRef,sessionExpiry,now,enrollment.id,customer.id,enrollment.provider_subscription_ref||null,now,now).run();
 if(Number(saved.meta?.changes||0)!==1){
  console.error("Cashfree subscription created but enrollment could not be linked",{enrollmentId:enrollment.id,providerRef});
  return json({error:"Cashfree created a session but RaynHost could not safely link it. Do not retry; contact support."},503);
 }
 await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,?,'customer','cashfree.subscription_session_created','trial_enrollment',?,?,?)").bind(crypto.randomUUID(),customer.id,enrollment.id,JSON.stringify({provider:"cashfree",environment:"sandbox",payment_method:"enach",authorization_amount_parameter:1,expected_customer_authorization_charge:0,currency:"INR",session_refresh:refreshAttempt}),now).run();
 return json({subscription_session_id:sessionRef,environment:"sandbox",reused:false});
}
if(m==="GET"&&p==="/api/trials/cashfree-status"){
  const customer=await me(req,env);if(!customer)return json({error:"Please sign in to check authorization."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});
  const enrollment=await env.DB.prepare("SELECT id,provider_subscription_ref,status FROM trial_enrollments WHERE customer_id=? ORDER BY created_at DESC LIMIT 1").bind(customer.id).first();
  if(!enrollment?.provider_subscription_ref)return json({status:"not_started",trial_status:enrollment?.status||null});
  const verified=await reconcileCashfreeTrial(env,enrollment.provider_subscription_ref,"customer_status_check");
  if(!verified.ok)return json({error:"Cashfree authorization could not be verified yet. Your trial has not been activated by this status check.",reason:verified.reason},502);
  return json({status:verified.authorization_status,trial_status:verified.trial_status||enrollment.status,verified_by:"cashfree_api",trial_activation:"verified_active_only",trial_activated:!!verified.trial_activated});
 }
 if(m==="POST"&&p==="/api/trials/cancel"){
  if(env.APP_ORIGIN!=="https://raynhost-portal-preview.mjcareer786.workers.dev")return json({error:"Trial cancellation is available only in the RaynHost preview environment."},404);
  const customer=await me(req,env);if(!customer)return json({error:"Please sign in to cancel your trial."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});
  const enrollment=await env.DB.prepare("SELECT id,slot_number,status,trial_starts_at,authorization_expires_at,provider,provider_subscription_ref FROM trial_enrollments WHERE customer_id=? ORDER BY created_at DESC LIMIT 1").bind(customer.id).first();
  if(!enrollment||!["pending_authorization","trialing"].includes(enrollment.status))return json({error:"There is no cancellable trial reservation or active trial on this account."},409);
  const now=Math.floor(Date.now()/1000);
  if(enrollment.status==="pending_authorization"&&enrollment.trial_starts_at===null&&Number(enrollment.authorization_expires_at)<=now){
   const eventId="trial-auth-link-expired-"+enrollment.id;
   const results=await env.DB.batch([
    env.DB.prepare("UPDATE trial_enrollments SET status='expired',authorization_expires_at=NULL,provider_session_ref=NULL,provider_session_expires_at=NULL,updated_at=? WHERE id=? AND customer_id=? AND status='pending_authorization' AND trial_starts_at IS NULL AND authorization_expires_at IS NOT NULL AND authorization_expires_at<=?").bind(now,enrollment.id,customer.id,now),
    env.DB.prepare("UPDATE trial_offer_slots SET claimed_by_customer_id=NULL,claimed_at=NULL WHERE slot_number=? AND claimed_by_customer_id=? AND EXISTS (SELECT 1 FROM trial_enrollments WHERE id=? AND customer_id=? AND status='expired' AND trial_starts_at IS NULL)").bind(enrollment.slot_number,customer.id,enrollment.id,customer.id),
    env.DB.prepare("INSERT OR IGNORE INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) SELECT ?,? ,'system','trial.authorization_link_expired','trial_enrollment',?,?,? WHERE EXISTS (SELECT 1 FROM trial_enrollments WHERE id=? AND customer_id=? AND status='expired' AND trial_starts_at IS NULL)").bind(eventId,customer.id,enrollment.id,JSON.stringify({provider:enrollment.provider,provider_subscription_ref:enrollment.provider_subscription_ref,reason:"authorization_window_elapsed",trial_started:false,payment_taken:false}),now,enrollment.id,customer.id)
   ]);
   if(Number(results?.[0]?.meta?.changes||0)===1)return json({cancelled:true,expired:true,provider_cancelled:false,trial_had_started:false,message:"Your Cashfree authorization link expired before the trial started. The reservation is now closed and its launch slot has been released. No trial or payment was started."});
   return json({error:"The reservation changed while it was being closed. Refresh the page to check its current status."},409);
  }
  const providerRef=String(enrollment.provider_subscription_ref||"");let providerCancelled=false;
  if(providerRef){
   if(enrollment.provider!=="cashfree")return json({error:"This payment provider cancellation flow is not configured. Your trial remains unchanged."},409);
   if(!env.CASHFREE_CLIENT_ID||!env.CASHFREE_CLIENT_SECRET)return json({error:"Cashfree cancellation verification is not configured. Your trial remains unchanged."},503);
   const headers={"accept":"application/json","content-type":"application/json","x-api-version":"2025-01-01","x-client-id":env.CASHFREE_CLIENT_ID,"x-client-secret":env.CASHFREE_CLIENT_SECRET};
   let providerResponse,providerData={};
   try{providerResponse=await fetch("https://sandbox.cashfree.com/pg/subscriptions/"+encodeURIComponent(providerRef),{method:"GET",headers});providerData=await providerResponse.json().catch(()=>({}));}
   catch(error){console.error("Cashfree cancellation status lookup failed",{errorName:error?.name||"Error"});return json({error:"Cashfree could not be reached to verify cancellation. Your trial remains unchanged."},502);}
   if(!providerResponse.ok||String(providerData.subscription_id||"")!==providerRef)return json({error:"Cashfree subscription could not be verified. Your trial remains unchanged."},502);
   let providerStatus=String(providerData.subscription_status||"").toUpperCase();
   if(providerStatus!=="CANCELLED"){
    try{providerResponse=await fetch("https://sandbox.cashfree.com/pg/subscriptions/"+encodeURIComponent(providerRef)+"/manage",{method:"POST",headers,body:JSON.stringify({subscription_id:providerRef,action:"CANCEL"})});providerData=await providerResponse.json().catch(()=>({}));}
    catch(error){console.error("Cashfree subscription cancellation request failed",{errorName:error?.name||"Error"});return json({error:"Cashfree cancellation could not be confirmed. Your trial remains unchanged; please retry or contact support."},502);}
    if(!providerResponse.ok||String(providerData.subscription_id||providerRef)!==providerRef){console.error("Cashfree subscription cancellation rejected",{httpStatus:providerResponse.status,providerCode:String(providerData.code||"").slice(0,80)});return json({error:"Cashfree did not confirm subscription cancellation. Your trial remains unchanged."},502);}
    try{providerResponse=await fetch("https://sandbox.cashfree.com/pg/subscriptions/"+encodeURIComponent(providerRef),{method:"GET",headers});providerData=await providerResponse.json().catch(()=>({}));}
    catch(error){console.error("Cashfree post-cancellation verification failed",{errorName:error?.name||"Error"});return json({error:"Cashfree received the cancellation request, but final status could not be verified. Refresh your trial status or contact support before retrying."},502);}
    if(!providerResponse.ok||String(providerData.subscription_id||"")!==providerRef)return json({error:"Cashfree cancellation was requested, but its final status could not be verified. Contact support before retrying."},502);
    providerStatus=String(providerData.subscription_status||"").toUpperCase();
   }
   if(providerStatus!=="CANCELLED")return json({error:"Cashfree has not confirmed CANCELLED status yet. Your RaynHost trial remains unchanged; check again shortly."},409);
   providerCancelled=true;
  }
  const priorStatus=enrollment.status,trialHadStarted=enrollment.trial_starts_at!==null,auditId=crypto.randomUUID();
  const results=await env.DB.batch([
   env.DB.prepare("UPDATE trial_enrollments SET status='cancelled',cancelled_at=?,authorization_expires_at=NULL,provider_session_ref=NULL,provider_session_expires_at=NULL,updated_at=? WHERE id=? AND customer_id=? AND status=? AND provider_subscription_ref IS ?").bind(now,now,enrollment.id,customer.id,priorStatus,providerRef||null),
   env.DB.prepare("UPDATE trial_offer_slots SET claimed_by_customer_id=NULL,claimed_at=NULL WHERE slot_number=? AND claimed_by_customer_id=? AND EXISTS (SELECT 1 FROM trial_enrollments WHERE id=? AND customer_id=? AND status='cancelled' AND cancelled_at=?)").bind(enrollment.slot_number,customer.id,enrollment.id,customer.id,now),
   env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) SELECT ?,?,'customer','trial.cancelled_by_customer','trial_enrollment',?,?,? WHERE EXISTS (SELECT 1 FROM trial_enrollments WHERE id=? AND customer_id=? AND status='cancelled' AND cancelled_at=?)").bind(auditId,customer.id,enrollment.id,JSON.stringify({previous_status:priorStatus,trial_had_started:trialHadStarted,provider:enrollment.provider,provider_cancelled:providerCancelled}),now,enrollment.id,customer.id,now)
  ]);
  if(Number(results?.[0]?.meta?.changes||0)!==1)return json({error:"Your trial changed while cancellation was processing. Refresh the page to check its current status."},409);
  return json({cancelled:true,trial_had_started:trialHadStarted,provider_cancelled:providerCancelled,message:trialHadStarted?(providerCancelled?"Your trial has been cancelled and Cashfree confirmed subscription cancellation. No further RaynHost charges will be initiated.":"Your preview trial has been cancelled. No Cashfree subscription was linked and no further RaynHost charges will be initiated."):"Your launch-trial reservation has been cancelled. No trial or payment was started."});
 }
 if(m==="POST"&&p==="/api/trials/contact"){
 const customer=await me(req,env);if(!customer)return json({error:"Please sign in to update your trial contact details."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});
 let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
 const phone=String(d.phone||"").replace(/[\s()+-]/g,"");
 if(!/^[6-9][0-9]{9}$/.test(phone))return json({error:"Enter a valid 10-digit Indian mobile number."},400);
 const now=Math.floor(Date.now()/1000);
 const enrollment=await env.DB.prepare("SELECT id,slot_number FROM trial_enrollments WHERE customer_id=? AND status='pending_authorization' AND authorization_expires_at>? AND provider_subscription_ref IS NULL").bind(customer.id,now).first();
 if(!enrollment)return json({error:"No active pending trial reservation is available for payment setup. Refresh your trial status."},409);
 await env.DB.prepare("UPDATE trial_enrollments SET customer_phone=?,updated_at=? WHERE id=? AND customer_id=? AND status='pending_authorization' AND provider_subscription_ref IS NULL").bind(phone,now,enrollment.id,customer.id).run();
 await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,?,'customer','trial_contact_updated','trial_enrollment',?,?,?)").bind(crypto.randomUUID(),customer.id,enrollment.id,JSON.stringify({phone_country_code:"+91"}),now).run();
 return json({saved:true,message:"Mobile number saved for your Cashfree mandate setup. No subscription or payment has been created."});
}
if(m==="GET"&&p==="/api/trials/me"){
 const customer=await me(req,env);if(!customer)return json({error:"Please sign in to view your trial."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});
 const now=Math.floor(Date.now()/1000);
 await env.DB.prepare("UPDATE trial_enrollments SET status='expired',updated_at=? WHERE customer_id=? AND status='pending_authorization' AND authorization_expires_at<=?").bind(now,customer.id,now).run();
 await env.DB.prepare("UPDATE trial_offer_slots SET claimed_by_customer_id=NULL,claimed_at=NULL WHERE claimed_by_customer_id=? AND EXISTS (SELECT 1 FROM trial_enrollments t WHERE t.customer_id=? AND t.slot_number=trial_offer_slots.slot_number AND t.status IN ('expired','cancelled','payment_failed'))").bind(customer.id,customer.id).run();
 const enrollment=await env.DB.prepare("SELECT id,slot_number,plan_id,billing_cycle,amount_minor,currency,status,customer_phone,authorization_expires_at,trial_starts_at,trial_ends_at,next_billing_at,cancelled_at FROM trial_enrollments WHERE customer_id=? ORDER BY created_at DESC LIMIT 1").bind(customer.id).first();
 return json({enrollment:enrollment||null});
}
if(m==="GET"&&p==="/api/plans"){const requested=(new URL(req.url).searchParams.get("currency")||"USD").toUpperCase(),currency=PRICE_BOOK[requested]?requested:"USD",prices=PRICE_BOOK[currency];return json({currency,currencies:Object.keys(PRICE_BOOK).map(code=>({code,name:CURRENCY_NAMES[code]})),plans:[
{id:"starter",name:"Starter Local",description:"For a single local business website.",monthly_amount:prices.starter,currency,features:["1 WordPress website","10 GB NVMe SSD storage","Up to ~15,000 monthly visits","Free auto-renewing SSL","Daily off-site backups (7-day retention)","Cloudflare DNS and DDoS setup"]},
{id:"business",name:"Business WordPress",description:"For growing businesses, blogs, bookings, and WooCommerce catalogs.",monthly_amount:prices.business,currency,featured:true,features:["Up to 3 WordPress websites","25 GB NVMe SSD storage","Up to ~50,000 monthly visits","Free SSL and page caching","Daily off-site backups (14-day retention)","1 free website migration"]},
{id:"managed",name:"Managed Care + Hosting",description:"Hosting plus routine WordPress care.",monthly_amount:prices.managed,currency,features:["Up to 5 WordPress websites","50 GB NVMe SSD storage","Up to ~120,000 monthly visits","Weekly WordPress core and plugin updates","Daily off-site backups (30-day retention)","Up to 2 free migrations and uptime alerts"]}]});}
if(m==="GET"&&p==="/api/orders"){const customer=await me(req,env);if(!customer)return json({error:"Please sign in to view your orders."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});const rows=await env.DB.prepare("SELECT o.id,o.plan_id,o.plan_name_snapshot,o.billing_cycle,o.amount_minor,o.currency,o.domain_name,o.migration_required,o.status,o.created_at FROM hosting_orders o JOIN customers c ON c.id=o.customer_id WHERE o.customer_id=? AND c.status='active' AND c.email_verified_at IS NOT NULL ORDER BY o.created_at DESC LIMIT 50").bind(customer.id).all();return json({orders:rows.results||[]});}
if(m==="POST"&&p==="/api/orders"){const customer=await me(req,env);if(!customer)return json({error:"Please sign in to place an order."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}const currency=String(d.currency||"USD").toUpperCase(),prices=PRICE_BOOK[currency],plans=prices?{starter:{name:"Starter Local",monthly:prices.starter},business:{name:"Business WordPress",monthly:prices.business},managed:{name:"Managed Care + Hosting",monthly:prices.managed}}:{},plan=plans[String(d.plan_id||"")],cycle=String(d.billing_cycle||""),domain=String(d.domain_name||"").trim().toLowerCase(),notes=String(d.customer_notes||"").trim(),migration=d.migration_required===true||d.migration_required===1;if(!plan||!["monthly","annual"].includes(cycle)||domain.length>253|| (domain&&!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain))||notes.length>1000)return json({error:"Please check your plan and order details."},400);const amount=plan.monthly*(cycle==="annual"?10:1),now=Math.floor(Date.now()/1000),id=crypto.randomUUID(),sessionTokenHash=await hash(getCookie(req));const results=await env.DB.batch([env.DB.prepare("INSERT INTO hosting_orders(id,customer_id,service_type,plan_id,plan_name_snapshot,billing_cycle,amount_minor,currency,domain_name,migration_required,status,customer_notes,created_at,updated_at) SELECT ?,?,'wordpress_hosting',?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM sessions s JOIN customers c ON c.id=s.customer_id WHERE s.id=? AND s.token_hash=? AND s.customer_id=? AND s.revoked_at IS NULL AND s.expires_at>? AND s.last_seen_at>? AND c.status='active' AND c.email_verified_at IS NOT NULL)").bind(id,customer.id,String(d.plan_id),plan.name,cycle,amount,currency,domain||null,migration?1:0,"pending",notes||null,now,now,customer.session_id,sessionTokenHash,customer.id,now,now-CUSTOMER_IDLE_SECONDS),env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) SELECT ?,?,'customer','hosting_order.created','hosting_order',?,?,? WHERE EXISTS (SELECT 1 FROM hosting_orders WHERE id=? AND customer_id=?)").bind(crypto.randomUUID(),customer.id,id,JSON.stringify({plan_id:d.plan_id,billing_cycle:cycle}),now,id,customer.id)]);if(Number(results?.[0]?.meta?.changes||0)!==1)return json({error:"Your session expired. Please sign in again."},401,{"set-cookie":clearCookie()});return json({message:"Your WordPress Hosting order has been received. Our team will review it and contact you with the next steps.",order:{id,plan_id:d.plan_id,plan_name:plan.name,billing_cycle:cycle,amount_minor:amount,currency,status:"pending",created_at:now}},201);}


if(m==="GET"&&p==="/api/subscription-payments"){
 const customer=await me(req,env);
 if(!customer)return json({error:"Please sign in to view recurring payments."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});
 const rows=await env.DB.prepare("SELECT p.id,p.event_type,p.status,p.amount_minor,p.currency,p.schedule_date,p.retry_attempts,p.failure_reason,p.received_at,t.plan_id,t.billing_cycle FROM trial_subscription_payments p JOIN trial_enrollments t ON t.id=p.enrollment_id JOIN customers c ON c.id=t.customer_id WHERE t.customer_id=? AND c.status='active' AND c.email_verified_at IS NOT NULL ORDER BY p.received_at DESC,p.created_at DESC LIMIT 100").bind(customer.id).all();
 return json({payments:rows.results||[],limit:100});
}
if(m==="GET"&&p.startsWith("/api/invoices/")&&p.endsWith("/pdf")){
 const customer=await me(req,env);
 if(!customer)return json({error:"Please sign in to download invoices."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});
 const invoiceId=p.split("/")[3];
 const invoice=await env.DB.prepare("SELECT i.id,i.invoice_number,i.amount_minor,i.currency,i.status,i.issued_at,i.customer_id,d.billing_name,d.billing_email,d.country_code,d.address_line1,d.address_line2,d.city,d.state_region,d.postal_code,d.tax_id_type,d.tax_id,o.plan_name_snapshot,o.billing_cycle FROM invoices i JOIN invoice_billing_details d ON d.invoice_id=i.id JOIN hosting_orders o ON o.id=i.order_id WHERE i.id=? AND i.customer_id=?").bind(invoiceId,customer.id).first();
 if(!invoice)return json({error:"Invoice not found."},404);
 const body=invoicePdf(invoice),filename="RaynHost-"+String(invoice.invoice_number).replace(/[^A-Za-z0-9-]/g,"")+".pdf";
 return new Response(body,{status:200,headers:{"content-type":"application/pdf","content-disposition":"attachment; filename="+JSON.stringify(filename),"content-length":String(body.byteLength),"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
}
if(m==="GET"&&p==="/api/invoices"){
 const customer=await me(req,env);
 if(!customer)return json({error:"Please sign in to view invoices."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});
 const rows=await env.DB.prepare("SELECT i.id,i.order_id,i.invoice_number,i.amount_minor,i.currency,i.status,i.issued_at,d.billing_name,d.billing_email,d.country_code,d.address_line1,d.address_line2,d.city,d.state_region,d.postal_code,d.tax_id_type,d.tax_id FROM invoices i JOIN invoice_billing_details d ON d.invoice_id=i.id WHERE i.customer_id=? ORDER BY i.issued_at DESC LIMIT 50").bind(customer.id).all();
 return json({invoices:rows.results||[]});
}
if(m==="POST"&&p==="/api/invoices"){
 const customer=await me(req,env);
 if(!customer)return json({error:"Please sign in to create an invoice."},401,getCookie(req)?{"set-cookie":clearCookie()}:{});
 let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
 const orderId=String(d.order_id||"").trim();
 const billingName=String(d.billing_name||"").trim();
 const billingEmail=email(d.billing_email);
 const country=String(d.country_code||"").trim().toUpperCase();
 const address1=String(d.address_line1||"").trim();
 const address2=String(d.address_line2||"").trim();
 const city=String(d.city||"").trim();
 const state=String(d.state_region||"").trim();
 const postal=String(d.postal_code||"").trim();
 const taxTypeValue=String(d.tax_id_type??"").trim();
 const taxIdValue=String(d.tax_id??"").trim();
 const taxType=taxTypeValue||null;
 const taxId=taxIdValue||null;
 if(!/^[0-9a-f-]{36}$/i.test(orderId)||billingName.length<2||billingName.length>120||!validEmail(billingEmail)||! /^[A-Z]{2}$/.test(country)||address1.length>180||address2.length>180||city.length>100||state.length>100||postal.length>24||!([null,"gstin","vat","other"].includes(taxType))||(taxType===null)!==(taxId===null)|| (taxId!==null&&(taxId.length<1||taxId.length>64)))return json({error:"Please check the billing name, email, country, address, and tax ID details."},400);
 const now=Math.floor(Date.now()/1000),invoiceId=crypto.randomUUID(),invoiceNumber="RH-"+new Date(now*1000).toISOString().slice(0,10).replaceAll("-","")+"-"+hex(bytes(4)).toUpperCase(),sessionTokenHash=await hash(getCookie(req));
 const statements=[
  env.DB.prepare("INSERT OR IGNORE INTO invoices(id,order_id,customer_id,invoice_number,amount_minor,currency,status,issued_at,due_at,paid_at,created_at) SELECT ?,o.id,o.customer_id,?,o.amount_minor,o.currency,'issued',?,NULL,NULL,? FROM hosting_orders o JOIN customers c ON c.id=o.customer_id WHERE o.id=? AND o.customer_id=? AND o.status='awaiting_payment' AND o.amount_minor>0 AND c.status='active' AND c.email_verified_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.order_id=o.id) AND EXISTS (SELECT 1 FROM sessions s WHERE s.id=? AND s.token_hash=? AND s.customer_id=o.customer_id AND s.revoked_at IS NULL AND s.expires_at>? AND s.last_seen_at>?)").bind(invoiceId,invoiceNumber,now,now,orderId,customer.id,customer.session_id,sessionTokenHash,now,now-CUSTOMER_IDLE_SECONDS),
  env.DB.prepare("INSERT INTO invoice_billing_details(invoice_id,billing_name,billing_email,country_code,address_line1,address_line2,city,state_region,postal_code,tax_id_type,tax_id,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM invoices WHERE id=? AND order_id=? AND customer_id=?)").bind(invoiceId,billingName,billingEmail,country,address1||null,address2||null,city||null,state||null,postal||null,taxType,taxId,now,invoiceId,orderId,customer.id),
  env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) SELECT ?,?,'customer','invoice.issued','invoice',?,?,? WHERE EXISTS (SELECT 1 FROM invoices WHERE id=? AND order_id=? AND customer_id=?)").bind(crypto.randomUUID(),customer.id,invoiceId,JSON.stringify({order_id:orderId,invoice_number:invoiceNumber}),now,invoiceId,orderId,customer.id)
 ];
 const results=await env.DB.batch(statements);
 if(Number(results?.[0]?.meta?.changes||0)!==1){
  const existing=await env.DB.prepare("SELECT id,invoice_number,amount_minor,currency,status,issued_at FROM invoices WHERE order_id=? AND customer_id=?").bind(orderId,customer.id).first();
  if(existing)return json({error:"An invoice already exists for this order.",invoice:existing},409);
  return json({error:"This order is not ready for invoicing. It must be marked awaiting payment by RaynHost first."},409);
 }
 if(Number(results?.[1]?.meta?.changes||0)!==1)return json({error:"Invoice billing details could not be saved."},500);
 const invoice=await env.DB.prepare("SELECT id,order_id,invoice_number,amount_minor,currency,status,issued_at FROM invoices WHERE id=? AND customer_id=?").bind(invoiceId,customer.id).first();
 if(!invoice)return json({error:"Invoice was created but could not be retrieved. Please contact support."},500);
 return json({message:"Invoice created. Payment has not been taken.",invoice},201);
}

function base32Encode(data){const chars="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";let bits=0,value=0,out="";for(const b of data){value=(value<<8)|b;bits+=8;while(bits>=5){out+=chars[(value>>>(bits-5))&31];bits-=5;}}if(bits)out+=chars[(value<<(5-bits))&31];return out;}
function base32Decode(input){const chars="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";let bits=0,value=0,out=[];for(const c of input.replace(/=+$/,"").toUpperCase()){const n=chars.indexOf(c);if(n<0)throw Error("Invalid authenticator secret");value=(value<<5)|n;bits+=5;if(bits>=8){out.push((value>>>(bits-8))&255);bits-=8;}}return new Uint8Array(out);}
function base64Bytes(s){const raw=atob(s);return Uint8Array.from(raw,c=>c.charCodeAt(0));}
async function mfaAesKey(env){if(!env.ADMIN_MFA_ENCRYPTION_KEY)throw Error("Admin MFA encryption key is not configured");const raw=base64Bytes(env.ADMIN_MFA_ENCRYPTION_KEY);if(raw.length!==32)throw Error("Admin MFA encryption key must be 32 bytes");return crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]);}
async function encryptMfaSecret(env,secret){const key=await mfaAesKey(env),iv=bytes(12),data=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,enc.encode(secret));return hex(iv)+"."+btoa(String.fromCharCode(...new Uint8Array(data)));}
async function decryptMfaSecret(env,value){const [ivHex,cipher]=String(value||"").split(".");const iv=Uint8Array.from(ivHex.match(/../g)||[],x=>parseInt(x,16));const key=await mfaAesKey(env);const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv},key,base64Bytes(cipher));return new TextDecoder().decode(plain);}
async function totp(secret,at=Date.now()){const counter=Math.floor(at/30000),buf=new ArrayBuffer(8),view=new DataView(buf);view.setUint32(4,counter);const key=await crypto.subtle.importKey("raw",base32Decode(secret),{name:"HMAC",hash:"SHA-1"},false,["sign"]);const mac=new Uint8Array(await crypto.subtle.sign("HMAC",key,buf)),offset=mac[mac.length-1]&15;const n=((mac[offset]&127)<<24)|(mac[offset+1]<<16)|(mac[offset+2]<<8)|mac[offset+3];return String(n%1000000).padStart(6,"0");}
async function verifyTotp(secret,code){if(!/^\d{6}$/.test(String(code||"")))return false;const now=Date.now();for(const drift of [-30000,0,30000])if(await totp(secret,now+drift)===String(code))return true;return false;}
async function verifyAdminFactor(env,adminId,encryptedSecret,data,now){if(typeof data.code==="string"&&await verifyTotp(await decryptMfaSecret(env,encryptedSecret),data.code))return true;if(typeof data.recovery_code==="string"){const codeHash=await hash(data.recovery_code.trim().toUpperCase()),row=await env.DB.prepare("SELECT id FROM admin_recovery_codes WHERE admin_id=? AND code_hash=? AND used_at IS NULL").bind(adminId,codeHash).first();if(row){const used=await env.DB.prepare("UPDATE admin_recovery_codes SET used_at=? WHERE id=? AND used_at IS NULL").bind(now,row.id).run();return Number(used.meta?.changes||0)===1;}}return false;}
const adminChallengeCookie=(v,age)=>"rh_admin_mfa_challenge="+v+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+age;
const clearAdminChallengeCookie=()=>"rh_admin_mfa_challenge=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
async function cleanupAdminMfaChallenges(env,now){return env.DB.prepare("DELETE FROM admin_mfa_challenges WHERE id IN (SELECT id FROM admin_mfa_challenges WHERE consumed_at IS NOT NULL OR expires_at<=? ORDER BY CASE WHEN consumed_at IS NOT NULL THEN 0 ELSE 1 END,created_at ASC LIMIT 100)").bind(now).run();}
async function cleanupAdminLoginAttempts(env,now){return env.DB.prepare("DELETE FROM admin_login_attempts WHERE id IN (SELECT id FROM admin_login_attempts WHERE attempted_at<=? ORDER BY attempted_at ASC LIMIT 100)").bind(now-86400).run();}
function getAdminChallenge(req){return (req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("rh_admin_mfa_challenge="))?.slice(23)||"";}
async function adminMe(req,env){const t=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("rh_admin_session="))?.slice(17)||"";if(!t)return null;const now=Math.floor(Date.now()/1000),idleCutoff=now-1800,tokenHash=await hash(t);const a=await env.DB.prepare("SELECT s.id AS session_id,s.last_seen_at,a.id,a.email,a.full_name,a.role,a.mfa_enabled_at FROM admin_sessions s JOIN admin_users a ON a.id=s.admin_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND s.last_seen_at>? AND a.status='active'").bind(tokenHash,now,idleCutoff).first();if(!a)return null;const touched=await env.DB.prepare("UPDATE admin_sessions SET last_seen_at=? WHERE id=? AND token_hash=? AND revoked_at IS NULL AND expires_at>? AND last_seen_at>?").bind(now,a.session_id,tokenHash,now,idleCutoff).run();if(Number(touched.meta?.changes||0)!==1)return null;return {id:a.id,email:a.email,full_name:a.full_name,role:a.role,mfa_enabled_at:a.mfa_enabled_at};}
const adminCookie=(v,age)=>"rh_admin_session="+v+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+age;
const clearAdminCookie=()=>"rh_admin_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
 if(p.startsWith("/api/admin/"))return await adminApi(req,env,p,m);
async function adminApi(req,env,p,m){
 if(!env.DB)return json({error:"Database unavailable"},503);
 if(m==="POST"&&(!req.headers.get("Origin")||req.headers.get("Origin")!==env.APP_ORIGIN))return json({error:"Origin rejected"},403);
 if(m==="POST"&&p==="/api/admin/bootstrap"){
  let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
  if(!env.ADMIN_BOOTSTRAP_TOKEN||typeof d.bootstrap_token!=="string"||await hash(d.bootstrap_token)!==await hash(env.ADMIN_BOOTSTRAP_TOKEN))return json({error:"Bootstrap authorization failed"},403);
  if(await env.DB.prepare("SELECT value FROM admin_settings WHERE key='first_admin_created'").first())return json({error:"Initial administrator setup has already been completed."},409);
  const name=String(d.name||"").trim().slice(0,100),em=email(d.email),pw=d.password;
  if(name.length<2||!validEmail(em)||!validPassword(pw))return json({error:"Enter a valid name, email, and password of at least 12 characters."},400);
  const now=Math.floor(Date.now()/1000),id=crypto.randomUUID();
  try{await env.DB.batch([
   env.DB.prepare("INSERT INTO admin_users(id,email,password_hash,full_name,role,status,created_at,updated_at) VALUES(?,?,?,?,'owner','active',?,?)").bind(id,em,await passwordHash(pw),name,now,now),
   env.DB.prepare("INSERT INTO admin_settings(key,value,updated_at) VALUES('first_admin_created',?,?)").bind(id,now),
   env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','admin.bootstrap','admin_user',?,?,?)").bind(crypto.randomUUID(),id,JSON.stringify({email:em}),now)
  ])}catch{return json({error:"Administrator could not be created. The email may already exist."},409)}
  return json({message:"Initial administrator created. You can now sign in."},201);
 }
 if(m==="POST"&&p==="/api/admin/login"){
  let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
  const em=email(d.email),pw=String(d.password||""),ip=await hash("admin-login:"+String(req.headers.get("CF-Connecting-IP")||"unknown")),now=Math.floor(Date.now()/1000);
  await cleanupAdminLoginAttempts(env,now);
  const recent=await env.DB.prepare("SELECT COUNT(*) AS n FROM admin_login_attempts WHERE ip_email_hash=? AND attempted_at>?").bind(ip,now-300).first();
  if(Number(recent?.n||0)>=5)return json({error:"Too many sign-in attempts. Try again in 5 minutes."},429);
  const a=await env.DB.prepare("SELECT id,email,password_hash,full_name,role,status,mfa_secret_enc,mfa_enabled_at FROM admin_users WHERE email=?").bind(em).first();
  if(!a||a.status!=="active"||pw.length>128||!(await verifyPassword(pw,a.password_hash))){await env.DB.prepare("INSERT INTO admin_login_attempts(id,ip_email_hash,attempted_at) VALUES(?,?,?)").bind(crypto.randomUUID(),ip,now).run();return json({error:"Invalid administrator credentials."},401);}
  await env.DB.prepare("DELETE FROM admin_login_attempts WHERE ip_email_hash=?").bind(ip).run();
  const previousSession=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("rh_admin_session="))?.slice(17)||"";
  const previousChallenge=getAdminChallenge(req);
  if(previousSession)await env.DB.prepare("UPDATE admin_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL").bind(now,await hash(previousSession)).run();
  if(previousChallenge)await env.DB.prepare("UPDATE admin_mfa_challenges SET consumed_at=? WHERE token_hash=? AND consumed_at IS NULL").bind(now,await hash(previousChallenge)).run();
  await cleanupAdminMfaChallenges(env,now);
  if(a.mfa_enabled_at){const challenge=token();await env.DB.prepare("INSERT INTO admin_mfa_challenges(id,admin_id,token_hash,created_at,expires_at) VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),a.id,await hash(challenge),now,now+300).run();return jsonWithCookies({requires_mfa:true,message:"Enter your authenticator code or a recovery code."},200,[clearAdminCookie(),adminChallengeCookie(challenge,300)]);}
  const t=token(),expires=now+28800;
  await env.DB.batch([
   env.DB.prepare("INSERT INTO admin_sessions(id,admin_id,token_hash,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),a.id,await hash(t),now,expires,now),
   env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','admin.login','admin_user',?,?,?)").bind(crypto.randomUUID(),a.id,JSON.stringify({role:a.role,mfa:false}),now)
  ]);
  return jsonWithCookies({admin:{email:a.email,name:a.full_name,role:a.role}},200,[adminCookie(t,28800),clearAdminChallengeCookie()]);
 }
 if(m==="POST"&&p==="/api/admin/logout"){
  const t=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("rh_admin_session="))?.slice(17)||"";
  const now=Math.floor(Date.now()/1000),challenge=getAdminChallenge(req);
  if(t)await env.DB.prepare("UPDATE admin_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL").bind(now,await hash(t)).run();
  if(challenge)await env.DB.prepare("UPDATE admin_mfa_challenges SET consumed_at=? WHERE token_hash=? AND consumed_at IS NULL").bind(now,await hash(challenge)).run();
  await cleanupAdminMfaChallenges(env,now);
  return jsonWithCookies({message:"Signed out"},200,[clearAdminCookie(),clearAdminChallengeCookie()]);
 }
 if(m==="POST"&&p==="/api/admin/mfa/verify"){
  let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
  const challenge=getAdminChallenge(req),now=Math.floor(Date.now()/1000),ip=await hash("admin-mfa:"+String(req.headers.get("CF-Connecting-IP")||"unknown"));await cleanupAdminMfaChallenges(env,now);await cleanupAdminLoginAttempts(env,now);if(!challenge)return json({error:"MFA challenge expired. Sign in again."},401);const attempts=await env.DB.prepare("SELECT COUNT(*) AS n FROM admin_login_attempts WHERE ip_email_hash=? AND attempted_at>?").bind(ip,now-300).first();if(Number(attempts?.n||0)>=5)return json({error:"Too many verification attempts. Try again in 5 minutes."},429);
  const ch=await env.DB.prepare("SELECT c.id,c.admin_id,a.email,a.full_name,a.role,a.mfa_secret_enc FROM admin_mfa_challenges c JOIN admin_users a ON a.id=c.admin_id WHERE c.token_hash=? AND c.consumed_at IS NULL AND c.expires_at>? AND a.status='active' AND a.mfa_enabled_at IS NOT NULL").bind(await hash(challenge),now).first();
  if(!ch)return json({error:"MFA challenge expired. Sign in again."},401);
  let valid=false,usedRecovery=false;
  if(typeof d.code==="string"&&/^\d{6}$/.test(d.code)){valid=await verifyTotp(await decryptMfaSecret(env,ch.mfa_secret_enc),d.code);}
  if(!valid&&typeof d.recovery_code==="string"){const rh=await hash(d.recovery_code.trim().toUpperCase());const rec=await env.DB.prepare("SELECT id FROM admin_recovery_codes WHERE admin_id=? AND code_hash=? AND used_at IS NULL").bind(ch.admin_id,rh).first();if(rec){const upd=await env.DB.prepare("UPDATE admin_recovery_codes SET used_at=? WHERE id=? AND used_at IS NULL").bind(now,rec.id).run();valid=Number(upd.meta?.changes||0)===1;usedRecovery=valid;}}
  if(!valid){await env.DB.prepare("INSERT INTO admin_login_attempts(id,ip_email_hash,attempted_at) VALUES(?,?,?)").bind(crypto.randomUUID(),ip,now).run();return json({error:"Invalid authenticator or recovery code."},401);}
  const consumed=await env.DB.prepare("UPDATE admin_mfa_challenges SET consumed_at=? WHERE id=? AND consumed_at IS NULL").bind(now,ch.id).run();if(Number(consumed.meta?.changes||0)!==1)return json({error:"MFA challenge has already been used. Sign in again."},401);
  await env.DB.prepare("DELETE FROM admin_login_attempts WHERE ip_email_hash=?").bind(ip).run();
  const t=token();await env.DB.batch([
   env.DB.prepare("INSERT INTO admin_sessions(id,admin_id,token_hash,created_at,expires_at,last_seen_at) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),ch.admin_id,await hash(t),now,now+28800,now),
   env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin',?,'admin_user',?,?,?)").bind(crypto.randomUUID(),usedRecovery?"admin.login.recovery_code":"admin.login.mfa",ch.admin_id,JSON.stringify({mfa:true}),now)
  ]);
  return jsonWithCookies({message:"MFA verified.",admin:{email:ch.email,name:ch.full_name,role:ch.role}},200,[adminCookie(t,28800),clearAdminChallengeCookie()]);
 }
 const a=await adminMe(req,env);if(!a)return json({error:"Administrator sign-in required."},401);
 if(m==="POST"&&p==="/api/admin/cashfree/test-plan"){
  if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to run Cashfree sandbox tests."},403);
  if(!env.CASHFREE_CLIENT_ID||!env.CASHFREE_CLIENT_SECRET)return json({configured:false,created:false,message:"Cashfree sandbox credentials are not configured in this Worker."},503);
  const plan={
   plan_id:"raynhost-sandbox-plan-check-v1",
   plan_name:"RaynHost Sandbox Connectivity Check",
   plan_type:"PERIODIC",
   plan_currency:"INR",
   plan_recurring_amount:1,
   plan_max_amount:1,
   plan_max_cycles:1,
   plan_intervals:1,
   plan_interval_type:"MONTH",
   plan_note:"Internal RaynHost sandbox API verification only. No customer subscription or payment."
  };
  let response,providerData={};
  try{
   response=await fetch("https://sandbox.cashfree.com/pg/plans",{
    method:"POST",
    headers:{
     "x-client-id":env.CASHFREE_CLIENT_ID,
     "x-client-secret":env.CASHFREE_CLIENT_SECRET,
     "x-api-version":"2026-01-01",
     "accept":"application/json",
     "content-type":"application/json",
     "x-request-id":crypto.randomUUID()
    },
    body:JSON.stringify(plan)
   });
   providerData=await response.json().catch(()=>({}));
  }catch(error){
   console.error("Cashfree sandbox plan creation request failed",{errorName:error?.name||"Error"});
   return json({configured:true,created:false,result:"network_error",message:"Cashfree sandbox could not be reached. No provider response or credentials were logged."},502);
  }
  if(response.ok){
   const now=Math.floor(Date.now()/1000);
   await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','cashfree.sandbox_plan_created','cashfree_plan',?,?,?)").bind(crypto.randomUUID(),plan.plan_id,JSON.stringify({environment:"sandbox",currency:"INR",recurring_amount:1,interval:"1 MONTH",test_only:true}),now).run();
   return json({configured:true,created:true,result:"plan_created",http_status:response.status,plan:{plan_id:providerData.plan_id||plan.plan_id,plan_name:providerData.plan_name||plan.plan_name,plan_type:providerData.plan_type||plan.plan_type,plan_currency:providerData.plan_currency||plan.plan_currency,plan_recurring_amount:providerData.plan_recurring_amount??plan.plan_recurring_amount},message:"Sandbox test plan created. It is limited to one ₹1 monthly cycle. No customer subscription, mandate, or payment was created."});
  }
  const providerCode=String(providerData.code||providerData.type||"").slice(0,100);
  const providerMessage=String(providerData.message||providerData.error_description||"").slice(0,300);
  return json({configured:true,created:false,result:response.status===401||response.status===403?"authentication_failed":response.status===409?"already_exists":"provider_rejected",http_status:response.status,provider_code:providerCode||undefined,message:response.status===409?"The fixed sandbox test plan ID already exists. No duplicate plan was created.":providerMessage||"Cashfree rejected the sandbox plan request. Review the HTTP status and provider code; no subscription or payment was created."},response.status===401||response.status===403?502:400);
 }
 if(m==="POST"&&p==="/api/admin/cashfree/test-subscription"){
  if(env.APP_ORIGIN!=="https://raynhost-portal-preview.mjcareer786.workers.dev")return json({error:"Cashfree subscription test is disabled outside the RaynHost preview environment."},404);
  if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to run Cashfree sandbox tests."},403);
  if(!env.CASHFREE_CLIENT_ID||!env.CASHFREE_CLIENT_SECRET)return json({configured:false,created:false,message:"Cashfree sandbox credentials are not configured in this Worker."},503);
  const planId="raynhost-sandbox-plan-check-v1";
  const subscriptionId="raynhost-sandbox-subscription-check-v1";
  const headers={
   "x-client-id":env.CASHFREE_CLIENT_ID,
   "x-client-secret":env.CASHFREE_CLIENT_SECRET,
   "x-api-version":"2026-01-01",
   "accept":"application/json",
   "content-type":"application/json",
   "x-request-id":crypto.randomUUID()
  };
  let planResponse,planData={};
  try{
   planResponse=await fetch("https://sandbox.cashfree.com/pg/plans/"+encodeURIComponent(planId),{method:"GET",headers});
   planData=await planResponse.json().catch(()=>({}));
  }catch(error){
   console.error("Cashfree sandbox plan verification failed",{errorName:error?.name||"Error"});
   return json({configured:true,created:false,result:"network_error",message:"Cashfree sandbox could not be reached while verifying the test plan."},502);
  }
  if(!planResponse.ok)return json({configured:true,created:false,result:"plan_verification_failed",http_status:planResponse.status,provider_code:String(planData.code||planData.type||"").slice(0,100)||undefined,message:String(planData.message||"Cashfree could not verify the existing sandbox plan.").slice(0,300)},planResponse.status===401||planResponse.status===403?502:400);
  if(planData.plan_status&&String(planData.plan_status).toUpperCase()!=="ACTIVE")return json({configured:true,created:false,result:"plan_inactive",message:"The existing Cashfree sandbox test plan is not active. No subscription was created."},409);
  let existingResponse,existingData={};
  try{
   existingResponse=await fetch("https://sandbox.cashfree.com/pg/subscriptions/"+encodeURIComponent(subscriptionId),{method:"GET",headers});
   existingData=await existingResponse.json().catch(()=>({}));
  }catch(error){
   console.error("Cashfree sandbox subscription lookup failed",{errorName:error?.name||"Error"});
   return json({configured:true,created:false,result:"network_error",message:"Cashfree sandbox could not be reached while checking for an existing test subscription. No create request was sent."},502);
  }
  if(existingResponse.ok){
   const existingPlan=existingData.plan_details||{};
   if(existingPlan.plan_id&&existingPlan.plan_id!==planId)return json({configured:true,created:false,result:"subscription_id_conflict",message:"The fixed test subscription ID already exists but is linked to a different plan. No new subscription was created."},409);
   return json({configured:true,created:false,already_exists:true,result:"subscription_already_exists",subscription:{subscription_id:existingData.subscription_id||subscriptionId,cf_subscription_id:existingData.cf_subscription_id||null,subscription_status:existingData.subscription_status||"unknown",plan_id:existingPlan.plan_id||planId,plan_currency:existingPlan.plan_currency||planData.plan_currency||"INR",plan_recurring_amount:existingPlan.plan_recurring_amount??planData.plan_recurring_amount??1},message:"The RaynHost sandbox test subscription already exists. No duplicate was created and checkout was not opened."});
  }
  const lookupCode=String(existingData.code||existingData.type||"").trim().toLowerCase();
  const lookupMessage=String(existingData.message||existingData.error_description||"").trim().toLowerCase();
  const subscriptionConfirmedMissing=existingResponse.status===404||
   lookupCode==="subscription_does_not_exist"||
   lookupCode==="subscription_not_found"||
   lookupMessage.includes("subscription does not exist for given subreferenceid")||
   lookupMessage.includes("subscription does not exist for the given subreferenceid");
  if(!subscriptionConfirmedMissing)return json({configured:true,created:false,result:"subscription_lookup_failed",http_status:existingResponse.status,provider_code:String(existingData.code||existingData.type||"").slice(0,100)||undefined,message:String(existingData.message||"Cashfree could not confirm whether the test subscription already exists. No create request was sent.").slice(0,300)},existingResponse.status===401||existingResponse.status===403?502:400);
  const payload={
   subscription_id:subscriptionId,
   customer_details:{customer_name:"RaynHost Sandbox Test",customer_email:"john@dummy.com",customer_phone:"9908730221"},
   plan_details:{plan_id:planId},
   subscription_meta:{return_url:env.APP_ORIGIN+"/admin-dashboard.html?cashfree_subscription_test=returned"},
   subscription_note:"Internal RaynHost sandbox connectivity test only. Do not authorize.",
   subscription_tags:{environment:"sandbox",purpose:"raynhost_connectivity_test"}
  };
  let response,providerData={};
  try{
   response=await fetch("https://sandbox.cashfree.com/pg/subscriptions",{
    method:"POST",
    headers:{...headers,"x-idempotency-key":"5d1d8a50-42a2-4d7e-9b20-12a0e3c4f5b6"},
    body:JSON.stringify(payload)
   });
   providerData=await response.json().catch(()=>({}));
  }catch(error){
   console.error("Cashfree sandbox subscription creation request failed",{errorName:error?.name||"Error"});
   return json({configured:true,created:false,result:"network_error",message:"Cashfree sandbox could not be reached. Check the fixed test subscription ID in Cashfree before retrying; no checkout was opened."},502);
  }
  if(!response.ok){
   const providerCode=String(providerData.code||providerData.type||"").slice(0,100);
   const providerMessage=String(providerData.message||providerData.error_description||"").slice(0,300);
   if(response.status===409||providerData.type==="idempotency_error"){
    return json({configured:true,created:false,result:"possibly_already_exists",http_status:response.status,provider_code:providerCode||undefined,message:"Cashfree reports that this test subscription may already exist. No checkout was opened. Refresh the test panel to check its status."},409);
   }
   return json({configured:true,created:false,result:response.status===401||response.status===403?"authentication_failed":"provider_rejected",http_status:response.status,provider_code:providerCode||undefined,message:providerMessage||"Cashfree rejected the sandbox subscription request. No checkout was opened."},response.status===401||response.status===403?502:400);
  }
  const returnedPlan=providerData.plan_details||{};
  if(!providerData.subscription_id||!providerData.subscription_session_id||returnedPlan.plan_id!==planId){
   console.error("Cashfree sandbox subscription response did not match the expected test identifiers",{hasSubscriptionId:!!providerData.subscription_id,hasSessionId:!!providerData.subscription_session_id,returnedPlanId:String(returnedPlan.plan_id||"").slice(0,80)});
   return json({configured:true,created:false,result:"response_mismatch",message:"Cashfree responded, but the subscription response did not match the expected test plan. Do not retry; inspect the Cashfree sandbox Subscriptions list."},502);
  }
  const now=Math.floor(Date.now()/1000);
  await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','cashfree.sandbox_subscription_created','cashfree_subscription',?,?,?)").bind(crypto.randomUUID(),subscriptionId,JSON.stringify({environment:"sandbox",plan_id:planId,cf_subscription_id:providerData.cf_subscription_id||null,subscription_status:providerData.subscription_status||"INITIALIZED",customer_email:"john@dummy.com",session_id_created:true,checkout_opened:false,mandate_authorized:false,payment_taken:false}),now).run();
  return json({configured:true,created:true,result:"subscription_created",subscription:{subscription_id:providerData.subscription_id,cf_subscription_id:providerData.cf_subscription_id||null,subscription_status:providerData.subscription_status||"INITIALIZED",plan_id:returnedPlan.plan_id,plan_currency:returnedPlan.plan_currency||"INR",plan_recurring_amount:returnedPlan.plan_recurring_amount??1},message:"Cashfree sandbox subscription created and linked to the existing ₹1/month plan. The checkout session was not opened; no mandate was authorized and no payment was taken."},201);
 }
 if(m==="POST"&&p==="/api/admin/cashfree/test-checkout-redirect"){
  if(env.APP_ORIGIN!=="https://raynhost-portal-preview.mjcareer786.workers.dev")return json({error:"Cashfree redirect test is disabled outside the RaynHost preview environment."},404);
  if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to run Cashfree sandbox tests."},403);
  if(!env.CASHFREE_CLIENT_ID||!env.CASHFREE_CLIENT_SECRET)return json({configured:false,message:"Cashfree sandbox credentials are not configured in this Worker."},503);
  const planId="raynhost-sandbox-plan-check-v1";
  const subscriptionId="raynhost-sandbox-redirect-check-v1";
  const headers={"x-client-id":env.CASHFREE_CLIENT_ID,"x-client-secret":env.CASHFREE_CLIENT_SECRET,"x-api-version":"2025-01-01","accept":"application/json","content-type":"application/json","x-request-id":crypto.randomUUID()};
  let planResponse,planData={};
  try{
   planResponse=await fetch("https://sandbox.cashfree.com/pg/plans/"+encodeURIComponent(planId),{method:"GET",headers});
   planData=await planResponse.json().catch(()=>({}));
  }catch(error){
   console.error("Cashfree redirect test plan lookup failed",{errorName:error?.name||"Error"});
   return json({result:"network_error",message:"Cashfree sandbox could not be reached while verifying the ₹1/month plan."},502);
  }
  if(!planResponse.ok)return json({result:"plan_verification_failed",http_status:planResponse.status,provider_code:String(planData.code||planData.type||"").slice(0,100)||undefined,message:String(planData.message||"Cashfree could not verify the existing sandbox plan.").slice(0,300)},planResponse.status===401||planResponse.status===403?502:400);
  if(planData.plan_status&&String(planData.plan_status).toUpperCase()!=="ACTIVE")return json({result:"plan_inactive",message:"The ₹1/month sandbox plan is not active. No redirect test subscription was created."},409);
  let existingResponse,existingData={};
  try{
   existingResponse=await fetch("https://sandbox.cashfree.com/pg/subscriptions/"+encodeURIComponent(subscriptionId),{method:"GET",headers});
   existingData=await existingResponse.json().catch(()=>({}));
  }catch(error){
   console.error("Cashfree redirect test subscription lookup failed",{errorName:error?.name||"Error"});
   return json({result:"network_error",message:"Cashfree could not confirm whether the dedicated redirect test subscription already exists. No create request was sent."},502);
  }
  if(existingResponse.ok)return json({result:"already_exists",subscription_id:subscriptionId,message:"The dedicated redirect test subscription already exists. Cashfree does not return its original session ID from Fetch Subscription, so RaynHost will not create a duplicate. No checkout was opened."},409);
  const lookupCode=String(existingData.code||existingData.type||"").trim().toLowerCase();
  const lookupMessage=String(existingData.message||existingData.error_description||"").trim().toLowerCase();
  const confirmedMissing=existingResponse.status===404||lookupCode==="subscription_does_not_exist"||lookupCode==="subscription_not_found"||lookupMessage.includes("subscription does not exist for given subreferenceid")||lookupMessage.includes("subscription does not exist for the given subreferenceid");
  if(!confirmedMissing)return json({result:"subscription_lookup_failed",http_status:existingResponse.status,provider_code:String(existingData.code||existingData.type||"").slice(0,100)||undefined,message:String(existingData.message||"Cashfree could not confirm whether the dedicated redirect test subscription exists. No create request was sent.").slice(0,300)},existingResponse.status===401||existingResponse.status===403?502:400);
  const payload={
   subscription_id:subscriptionId,
   customer_details:{customer_name:"RaynHost Sandbox Redirect Test",customer_email:"john@dummy.com",customer_phone:"9908730221"},
   plan_details:{plan_id:planId},
   subscription_meta:{return_url:env.APP_ORIGIN+"/admin-dashboard.html?cashfree_redirect_test=returned"},
   subscription_note:"Internal RaynHost sandbox hosted checkout redirect test only. Do not authorize or complete mandate setup.",
   subscription_tags:{environment:"sandbox",purpose:"hosted_checkout_redirect_test"}
  };
  let response,providerData={};
  try{
   response=await fetch("https://sandbox.cashfree.com/pg/subscriptions",{method:"POST",headers:{...headers,"x-idempotency-key":"8a4d1c92-53c7-4df6-a9d2-61e5b9c7a314"},body:JSON.stringify(payload)});
   providerData=await response.json().catch(()=>({}));
  }catch(error){
   console.error("Cashfree redirect test subscription creation failed",{errorName:error?.name||"Error"});
   return json({result:"network_error",message:"Cashfree could not be reached. Check the Cashfree Sandbox Subscriptions list before retrying; no checkout was opened."},502);
  }
  if(!response.ok){
   const code=String(providerData.code||providerData.type||"").slice(0,100);
   const message=String(providerData.message||providerData.error_description||"").slice(0,300);
   return json({result:"provider_rejected",http_status:response.status,provider_code:code||undefined,message:message||"Cashfree rejected the redirect test subscription request. No checkout was opened."},response.status===401||response.status===403?502:400);
  }
  const returnedPlan=providerData.plan_details||{};
  const sessionId=String(providerData.subscription_session_id||"");
  if(providerData.subscription_id!==subscriptionId||!sessionId||(returnedPlan.plan_id&&returnedPlan.plan_id!==planId)){
   console.error("Cashfree redirect test response mismatch",{hasSubscriptionId:!!providerData.subscription_id,hasSessionId:!!sessionId,returnedPlanId:String(returnedPlan.plan_id||"").slice(0,80)});
   return json({result:"response_mismatch",message:"Cashfree returned unexpected subscription/session details. Do not retry; inspect the Cashfree Sandbox Subscriptions list."},502);
  }
  const now=Math.floor(Date.now()/1000);
  await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','cashfree.checkout_redirect_session_issued','cashfree_subscription',?,?,?)").bind(crypto.randomUUID(),subscriptionId,JSON.stringify({environment:"sandbox",plan_id:planId,session_id_returned_to_authenticated_admin:true,session_id_logged:false,checkout_open_requested_by_client:false,mandate_authorized:false,payment_taken:false}),now).run();
  return json({result:"session_ready",subscription_id:subscriptionId,subscription_session_id:sessionId,subscription_status:providerData.subscription_status||"INITIALIZED",message:"Cashfree generated a one-time sandbox subscription checkout session. It is being handed directly to the authenticated admin page for the explicit redirect action. No mandate has been authorized and no payment has been taken."},201);
 }

 if(m==="POST"&&p==="/api/admin/cashfree/test-charge"){
  if(env.APP_ORIGIN!=="https://raynhost-portal-preview.mjcareer786.workers.dev")return json({error:"Cashfree charge testing is disabled outside the RaynHost preview environment."},404);
  if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to run Cashfree sandbox charge tests."},403);
  if(!env.CASHFREE_CLIENT_ID||!env.CASHFREE_CLIENT_SECRET)return json({configured:false,message:"Cashfree sandbox credentials are not configured in this Worker."},503);
  let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
  const subscriptionId=String(d.subscription_id||"").trim();
  if(!/^(?:raynhost-sandbox-[A-Za-z0-9_-]{3,60}|rh_[A-Za-z0-9_-]{10,70})$/.test(subscriptionId))return json({error:"Enter a valid RaynHost sandbox subscription ID."},400);
  const headers={"x-client-id":env.CASHFREE_CLIENT_ID,"x-client-secret":env.CASHFREE_CLIENT_SECRET,"x-api-version":"2025-01-01","accept":"application/json","content-type":"application/json","x-request-id":crypto.randomUUID()};
  let subResponse,subData={};
  try{subResponse=await fetch("https://sandbox.cashfree.com/pg/subscriptions/"+encodeURIComponent(subscriptionId),{method:"GET",headers});subData=await subResponse.json().catch(()=>({}));}
  catch(error){console.error("Cashfree test charge subscription lookup failed",{errorName:error?.name||"Error"});return json({error:"Cashfree sandbox could not be reached. No charge request was sent."},502);}
  if(!subResponse.ok)return json({error:String(subData.message||"Cashfree could not verify this sandbox subscription.").slice(0,250),provider_code:String(subData.code||"").slice(0,80)||undefined},subResponse.status===401||subResponse.status===403?502:400);
  if(String(subData.subscription_id||"")!==subscriptionId)return json({error:"Cashfree returned a different subscription ID. No charge was created."},409);
  if(String(subData.subscription_status||"").toUpperCase()!=="ACTIVE"||String(subData.authorization_details?.authorization_status||"").toUpperCase()!=="ACTIVE")return json({error:"This sandbox subscription is not ACTIVE with a confirmed authorization. Cashfree requires an authorized mandate before raising an On Demand charge.",subscription_status:subData.subscription_status||"unknown",authorization_status:subData.authorization_details?.authorization_status||"unknown"},409);
  const plan=subData.plan_details||{};
  if(String(plan.plan_type||"").toUpperCase()!=="ON_DEMAND")return json({error:"Only an ACTIVE ON_DEMAND sandbox subscription can be used for this test."},409);
  const maxAmount=Number(plan.plan_max_amount??subData.plan_max_amount??0);
  if(!Number.isFinite(maxAmount)||maxAmount<1)return json({error:"The subscription maximum charge amount is below ₹1 or unavailable. No charge was created."},409);
  const paymentId="rh_test_charge_"+Date.now()+"_"+crypto.randomUUID().slice(0,8);
  const payload={subscription_id:subscriptionId,payment_id:paymentId,payment_amount:1,payment_remarks:"RaynHost sandbox ₹1 charge simulation test",payment_type:"CHARGE",payment_tags:{raynhost_test:"true",environment:"sandbox"}};
  let chargeResponse,chargeData={};
  try{chargeResponse=await fetch("https://sandbox.cashfree.com/pg/subscriptions/pay",{method:"POST",headers:{...headers,"x-idempotency-key":crypto.randomUUID()},body:JSON.stringify(payload)});chargeData=await chargeResponse.json().catch(()=>({}));}
  catch(error){console.error("Cashfree sandbox test charge request failed",{errorName:error?.name||"Error"});return json({error:"Cashfree sandbox could not be reached while raising the charge. Check Cashfree before retrying to avoid a duplicate."},502);}
  if(!chargeResponse.ok)return json({error:String(chargeData.message||"Cashfree rejected the sandbox charge request.").slice(0,250),provider_code:String(chargeData.code||"").slice(0,80)||undefined,http_status:chargeResponse.status},chargeResponse.status===401||chargeResponse.status===403?502:400);
  if(String(chargeData.subscription_id||"")!==subscriptionId||String(chargeData.payment_id||"")!==paymentId||String(chargeData.payment_type||"").toUpperCase()!=="CHARGE"||Number(chargeData.payment_amount)!==1)return json({error:"Cashfree returned an unexpected charge response. Do not retry; inspect the Cashfree sandbox subscription payment history."},502);
  const now=Math.floor(Date.now()/1000);
  await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','cashfree.test_charge_created','cashfree_subscription',?,?,?)").bind(crypto.randomUUID(),subscriptionId,JSON.stringify({environment:"sandbox",payment_id:paymentId,payment_amount:1,currency:"INR",payment_type:"CHARGE",payment_status:chargeData.payment_status||"unknown"}),now).run();
  return json({created:true,subscription_id:subscriptionId,payment_id:paymentId,payment_amount:1,currency:"INR",payment_status:chargeData.payment_status||"unknown",message:"Cashfree created the ₹1 sandbox On Demand charge request. No live payment was taken. Before simulation, Cashfree must show this payment as PENDING."},201);
 }
 if(m==="POST"&&p==="/api/admin/cashfree/test-charge-simulate"){
  if(env.APP_ORIGIN!=="https://raynhost-portal-preview.mjcareer786.workers.dev")return json({error:"Cashfree payment simulation is disabled outside the RaynHost preview environment."},404);
  if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to simulate Cashfree sandbox payments."},403);
  if(!env.CASHFREE_CLIENT_ID||!env.CASHFREE_CLIENT_SECRET)return json({configured:false,message:"Cashfree sandbox credentials are not configured in this Worker."},503);
  let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
  const subscriptionId=String(d.subscription_id||"").trim(),paymentId=String(d.payment_id||"").trim(),outcome=String(d.outcome||"").toLowerCase();
  if(!/^(?:raynhost-sandbox-[A-Za-z0-9_-]{3,60}|rh_[A-Za-z0-9_-]{10,70})$/.test(subscriptionId)||!/^rh_test_charge_[0-9]{10,14}_[a-f0-9]{8}$/.test(paymentId)||!["success","failed"].includes(outcome))return json({error:"Enter the subscription and payment IDs generated by the RaynHost sandbox charge test, and choose SUCCESS or FAILED."},400);
  const headers={"x-client-id":env.CASHFREE_CLIENT_ID,"x-client-secret":env.CASHFREE_CLIENT_SECRET,"x-api-version":"2025-01-01","accept":"application/json","content-type":"application/json","x-request-id":crypto.randomUUID()};
  let paymentResponse,paymentData={};
  try{paymentResponse=await fetch("https://sandbox.cashfree.com/pg/subscriptions/"+encodeURIComponent(subscriptionId)+"/payments/"+encodeURIComponent(paymentId),{method:"GET",headers});paymentData=await paymentResponse.json().catch(()=>({}));}
  catch(error){console.error("Cashfree sandbox payment status lookup failed",{errorName:error?.name||"Error"});return json({error:"Cashfree sandbox could not be reached while verifying the payment. No simulation was sent."},502);}
  if(!paymentResponse.ok)return json({error:String(paymentData.message||"Cashfree could not verify this subscription payment.").slice(0,250),provider_code:String(paymentData.code||"").slice(0,80)||undefined},paymentResponse.status===401||paymentResponse.status===403?502:400);
  if(String(paymentData.subscription_id||"")!==subscriptionId||String(paymentData.payment_id||"")!==paymentId||String(paymentData.payment_type||"").toUpperCase()!=="CHARGE"||Number(paymentData.payment_amount)!==1||String(paymentData.payment_currency||"INR").toUpperCase()!=="INR")return json({error:"The payment details do not match the selected RaynHost ₹1 sandbox charge. No simulation was sent."},409);
  if(String(paymentData.payment_status||"").toUpperCase()!=="PENDING")return json({error:"Cashfree only permits simulation while the payment is PENDING. This payment is currently "+String(paymentData.payment_status||"unknown")+". No simulation was sent.",payment_status:paymentData.payment_status||"unknown"},409);
  const simulation={payment_status:outcome==="success"?"SUCCESS":"FAILED"};
  if(outcome==="failed")simulation.payment_error_code="ISSUER_NOT_AVAILABLE";
  let simResponse,simData={};
  try{simResponse=await fetch("https://sandbox.cashfree.com/pg/simulate",{method:"POST",headers:{...headers,"x-api-version":"2026-01-01","x-idempotency-key":crypto.randomUUID()},body:JSON.stringify({entity:"SUBS_PAYMENTS",entity_id:paymentId,entity_simulation:simulation})});simData=await simResponse.json().catch(()=>({}));}
  catch(error){console.error("Cashfree sandbox payment simulation request failed",{errorName:error?.name||"Error"});return json({error:"Cashfree sandbox could not be reached during simulation. Check Cashfree before retrying."},502);}
  if(!simResponse.ok)return json({error:String(simData.message||"Cashfree rejected the payment simulation.").slice(0,250),provider_code:String(simData.code||"").slice(0,80)||undefined,http_status:simResponse.status},simResponse.status===401||simResponse.status===403?502:400);
  const now=Math.floor(Date.now()/1000);
  await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','cashfree.test_charge_simulated','cashfree_subscription_payment',?,?,?)").bind(crypto.randomUUID(),paymentId,JSON.stringify({environment:"sandbox",subscription_id:subscriptionId,payment_amount:1,currency:"INR",payment_status:simulation.payment_status,payment_error_code:simulation.payment_error_code||null,simulation_id:simData.simulation_id||null}),now).run();
  return json({simulated:true,subscription_id:subscriptionId,payment_id:paymentId,payment_status:simulation.payment_status,simulation_id:simData.simulation_id||null,message:"Cashfree accepted the "+simulation.payment_status+" simulation for the ₹1 sandbox subscription payment. This does not change any RaynHost customer trial, invoice, or hosting order."});
 }
 if(m==="POST"&&p==="/api/admin/cashfree/test-checkout-session"){
  if(env.APP_ORIGIN!=="https://raynhost-portal-preview.mjcareer786.workers.dev")return json({error:"Cashfree checkout-session test is disabled outside the RaynHost preview environment."},404);
  if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to run Cashfree sandbox tests."},403);
  if(!env.CASHFREE_CLIENT_ID||!env.CASHFREE_CLIENT_SECRET)return json({configured:false,created:false,message:"Cashfree sandbox credentials are not configured in this Worker."},503);
  const planId="raynhost-sandbox-plan-check-v1";
  const subscriptionId="raynhost-sandbox-checkout-session-v1";
  const headers={"x-client-id":env.CASHFREE_CLIENT_ID,"x-client-secret":env.CASHFREE_CLIENT_SECRET,"x-api-version":"2025-01-01","accept":"application/json","content-type":"application/json","x-request-id":crypto.randomUUID()};
  let planResponse,planData={};
  try{
   planResponse=await fetch("https://sandbox.cashfree.com/pg/plans/"+encodeURIComponent(planId),{method:"GET",headers});
   planData=await planResponse.json().catch(()=>({}));
  }catch(error){
   console.error("Cashfree checkout-session test plan lookup failed",{errorName:error?.name||"Error"});
   return json({created:false,result:"network_error",message:"Cashfree sandbox could not be reached while verifying the test plan."},502);
  }
  if(!planResponse.ok)return json({created:false,result:"plan_verification_failed",http_status:planResponse.status,provider_code:String(planData.code||planData.type||"").slice(0,100)||undefined,message:String(planData.message||"Cashfree could not verify the existing test plan.").slice(0,300)},planResponse.status===401||planResponse.status===403?502:400);
  if(planData.plan_status&&String(planData.plan_status).toUpperCase()!=="ACTIVE")return json({created:false,result:"plan_inactive",message:"The ₹1/month sandbox plan is not active. No test subscription was created."},409);
  let existingResponse,existingData={};
  try{
   existingResponse=await fetch("https://sandbox.cashfree.com/pg/subscriptions/"+encodeURIComponent(subscriptionId),{method:"GET",headers});
   existingData=await existingResponse.json().catch(()=>({}));
  }catch(error){
   console.error("Cashfree checkout-session test subscription lookup failed",{errorName:error?.name||"Error"});
   return json({created:false,result:"network_error",message:"Cashfree sandbox could not be reached while checking for an existing test subscription. No create request was sent."},502);
  }
  if(existingResponse.ok){
   const existingPlan=existingData.plan_details||{};
   if(existingPlan.plan_id&&existingPlan.plan_id!==planId)return json({created:false,result:"subscription_id_conflict",message:"The dedicated checkout-session test ID already exists but is linked to a different plan. No new subscription was created."},409);
   return json({created:false,already_exists:true,result:"already_created",subscription_id:subscriptionId,subscription_status:existingData.subscription_status||"unknown",session_created:false,message:"The dedicated checkout-session test subscription already exists. Cashfree does not return its original session from Fetch Subscription, so no new session was generated and no duplicate subscription was created."},200);
  }
  const lookupCode=String(existingData.code||existingData.type||"").trim().toLowerCase();
  const lookupMessage=String(existingData.message||existingData.error_description||"").trim().toLowerCase();
  const confirmedMissing=existingResponse.status===404||lookupCode==="subscription_does_not_exist"||lookupCode==="subscription_not_found"||lookupMessage.includes("subscription does not exist for given subreferenceid")||lookupMessage.includes("subscription does not exist for the given subreferenceid");
  if(!confirmedMissing)return json({created:false,result:"subscription_lookup_failed",http_status:existingResponse.status,provider_code:String(existingData.code||existingData.type||"").slice(0,100)||undefined,message:String(existingData.message||"Cashfree could not confirm whether the dedicated test subscription already exists. No create request was sent.").slice(0,300)},existingResponse.status===401||existingResponse.status===403?502:400);
  const payload={
   subscription_id:subscriptionId,
   customer_details:{customer_name:"RaynHost Checkout Session Test",customer_email:"john@dummy.com",customer_phone:"9908730221"},
   plan_details:{plan_id:planId},
   subscription_meta:{return_url:env.APP_ORIGIN+"/admin-dashboard.html?cashfree_checkout_session_test=returned"},
   subscription_note:"Internal RaynHost sandbox checkout-session generation test only. Do not authorize.",
   subscription_tags:{environment:"sandbox",purpose:"checkout_session_generation_test"}
  };
  let response,providerData={};
  try{
   response=await fetch("https://sandbox.cashfree.com/pg/subscriptions",{method:"POST",headers:{...headers,"x-idempotency-key":"e64a97c1-8d3b-4e2b-a650-4f22f4b9a201"},body:JSON.stringify(payload)});
   providerData=await response.json().catch(()=>({}));
  }catch(error){
   console.error("Cashfree checkout-session test creation failed",{errorName:error?.name||"Error"});
   return json({created:false,result:"network_error",message:"Cashfree sandbox could not be reached. Check the Cashfree Subscriptions list before retrying; no checkout was opened."},502);
  }
  if(!response.ok){
   const providerCode=String(providerData.code||providerData.type||"").slice(0,100);
   const providerMessage=String(providerData.message||providerData.error_description||"").slice(0,300);
   return json({created:false,result:"provider_rejected",http_status:response.status,provider_code:providerCode||undefined,message:providerMessage||"Cashfree rejected the checkout-session test subscription request. No checkout was opened."},response.status===401||response.status===403?502:400);
  }
  const returnedPlan=providerData.plan_details||{};
  const sessionId=String(providerData.subscription_session_id||"");
  if(providerData.subscription_id!==subscriptionId||!sessionId||(returnedPlan.plan_id&&returnedPlan.plan_id!==planId)){
   console.error("Cashfree checkout-session test response mismatch",{hasSubscriptionId:!!providerData.subscription_id,hasSessionId:!!sessionId,returnedPlanId:String(returnedPlan.plan_id||"").slice(0,80)});
   return json({created:false,result:"response_mismatch",message:"Cashfree responded, but the subscription/session details did not match the expected test. Do not retry; inspect the Cashfree Sandbox Subscriptions list."},502);
  }
  const now=Math.floor(Date.now()/1000);
  await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','cashfree.checkout_session_created','cashfree_subscription',?,?,?)").bind(crypto.randomUUID(),subscriptionId,JSON.stringify({environment:"sandbox",plan_id:planId,session_id_created:true,session_id_exposed:false,checkout_opened:false,mandate_authorized:false,payment_taken:false}),now).run();
  return json({created:true,result:"checkout_session_created",subscription_id:subscriptionId,subscription_status:providerData.subscription_status||"INITIALIZED",session_created:true,session_id_exposed:false,checkout_opened:false,mandate_authorized:false,payment_taken:false,message:"Cashfree successfully generated a hosted subscription checkout session. RaynHost verified that a session ID was returned but did not expose it to the browser or open checkout. No mandate was authorized and no payment was taken."},201);
 }
 if(m==="GET"&&p==="/api/admin/cashfree/connection-check"){
  if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to check payment provider connectivity."},403);
  if(!env.CASHFREE_CLIENT_ID||!env.CASHFREE_CLIENT_SECRET)return json({configured:false,connected:false,message:"Cashfree sandbox credentials are not configured in this Worker."},503);
  let response;
  try{
   response=await fetch("https://sandbox.cashfree.com/pg/subscriptions/raynhost-connectivity-check",{
    method:"GET",
    headers:{
     "x-client-id":env.CASHFREE_CLIENT_ID,
     "x-client-secret":env.CASHFREE_CLIENT_SECRET,
     "x-api-version":"2026-01-01",
     "accept":"application/json",
     "x-request-id":crypto.randomUUID()
    }
   });
  }catch(error){
   console.error("Cashfree sandbox connectivity request failed",{errorName:error?.name||"Error"});
   return json({configured:true,connected:false,result:"network_error",message:"The Cashfree sandbox could not be reached. No credentials or provider response were logged."},502);
  }
  const status=response.status;
  const result=status===404?"credentials_accepted":status===401||status===403?"authentication_failed":"inconclusive";
  return json({
   configured:true,
   connected:true,
   http_status:status,
   result,
   message:status===404
    ?"Cashfree sandbox is reachable and accepted the API credentials. The test subscription ID does not exist, as expected."
    :status===401||status===403
     ?"Cashfree sandbox is reachable, but it rejected the API credentials. Check that the saved keys are sandbox Payment Gateway keys."
     :"Cashfree sandbox responded, but this non-existent-subscription probe was inconclusive. No subscription was created."
  });
 }
 if(m==="GET"&&p==="/api/admin/mfa/status")return json({enabled:!!a.mfa_enabled_at});
 if(m==="POST"&&p==="/api/admin/mfa/setup"){
  if(a.mfa_enabled_at)return json({error:"MFA is already enabled."},409);
  const secret=base32Encode(bytes(20)),encrypted=await encryptMfaSecret(env,secret),now=Math.floor(Date.now()/1000);
  await env.DB.prepare("UPDATE admin_users SET mfa_secret_enc=?,updated_at=? WHERE id=? AND mfa_enabled_at IS NULL").bind(encrypted,now,a.id).run();
  const uri="otpauth://totp/"+encodeURIComponent("RaynHost:"+a.email)+"?secret="+secret+"&issuer=RaynHost&algorithm=SHA1&digits=6&period=30";
  await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','admin.mfa.setup_started','admin_user',?,?,?)").bind(crypto.randomUUID(),a.id,"{}",now).run();
  return json({secret,otpauth_uri:uri,message:"Add this account to your authenticator app, then verify a current six-digit code."});
 }
 if(m==="POST"&&p==="/api/admin/mfa/enable"){
  let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
  if(a.mfa_enabled_at)return json({error:"MFA is already enabled."},409);
  const row=await env.DB.prepare("SELECT mfa_secret_enc FROM admin_users WHERE id=?").bind(a.id).first();if(!row?.mfa_secret_enc)return json({error:"Start MFA setup first."},400);
  if(!await verifyTotp(await decryptMfaSecret(env,row.mfa_secret_enc),d.code))return json({error:"Code not valid. Check your authenticator app and try again."},400);
  const codes=Array.from({length:10},()=>hex(bytes(5)).toUpperCase().match(/.{1,5}/g).join("-")),now=Math.floor(Date.now()/1000);
  const recoveryStatements=[];for(const c of codes)recoveryStatements.push(env.DB.prepare("INSERT INTO admin_recovery_codes(id,admin_id,code_hash,created_at) VALUES(?,?,?,?)").bind(crypto.randomUUID(),a.id,await hash(c),now));const statements=[env.DB.prepare("UPDATE admin_users SET mfa_enabled_at=?,updated_at=? WHERE id=? AND mfa_enabled_at IS NULL").bind(now,now,a.id),...recoveryStatements,env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','admin.mfa.enabled','admin_user',?,?,?)").bind(crypto.randomUUID(),a.id,JSON.stringify({recovery_codes:codes.length}),now)];
  await env.DB.batch([...statements,env.DB.prepare("UPDATE admin_sessions SET revoked_at=? WHERE admin_id=? AND revoked_at IS NULL").bind(now,a.id)]);return jsonWithCookies({message:"MFA enabled. Save each recovery code now; all administrator sessions have been revoked. Sign in again with MFA after saving these codes.",recovery_codes:codes},200,[clearAdminCookie()]);
 }

 if(m==="POST"&&p==="/api/admin/password/change"){
  let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
  const current=String(d.current_password||""),next=d.new_password,now=Math.floor(Date.now()/1000);
  if(!validPassword(next)||current.length>128)return json({error:"Use a new password of at least 12 characters."},400);
  const row=await env.DB.prepare("SELECT password_hash,mfa_secret_enc,mfa_enabled_at FROM admin_users WHERE id=? AND status='active'").bind(a.id).first();
  if(!row||!(await verifyPassword(current,row.password_hash)))return json({error:"Current password is incorrect."},401);
  if(!row.mfa_enabled_at||!row.mfa_secret_enc||!(await verifyAdminFactor(env,a.id,row.mfa_secret_enc,d,now)))return json({error:"A valid authenticator or unused recovery code is required."},401);
  await env.DB.batch([
   env.DB.prepare("UPDATE admin_users SET password_hash=?,updated_at=? WHERE id=? AND status='active'").bind(await passwordHash(next),now,a.id),
   env.DB.prepare("UPDATE admin_sessions SET revoked_at=? WHERE admin_id=? AND revoked_at IS NULL").bind(now,a.id),
   env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','admin.password.changed','admin_user',?,?,?)").bind(crypto.randomUUID(),a.id,JSON.stringify({sessions_revoked:true}),now)
  ]);
  return jsonWithCookies({message:"Password changed. All administrator sessions were revoked; sign in again with your new password and MFA."},200,[clearAdminCookie(),clearAdminChallengeCookie()]);
 }
 if(m==="POST"&&p==="/api/admin/mfa/disable"){
  let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
  const current=String(d.current_password||""),now=Math.floor(Date.now()/1000);
  const row=await env.DB.prepare("SELECT password_hash,mfa_secret_enc,mfa_enabled_at FROM admin_users WHERE id=? AND status='active'").bind(a.id).first();
  if(!row||!(await verifyPassword(current,row.password_hash)))return json({error:"Current password is incorrect."},401);
  if(!row.mfa_enabled_at||!row.mfa_secret_enc)return json({error:"MFA is not enabled."},409);
  if(!(await verifyAdminFactor(env,a.id,row.mfa_secret_enc,d,now)))return json({error:"A valid authenticator or unused recovery code is required."},401);
  await env.DB.batch([
   env.DB.prepare("UPDATE admin_users SET mfa_secret_enc=NULL,mfa_enabled_at=NULL,updated_at=? WHERE id=? AND status='active'").bind(now,a.id),
   env.DB.prepare("DELETE FROM admin_recovery_codes WHERE admin_id=?").bind(a.id),
   env.DB.prepare("UPDATE admin_sessions SET revoked_at=? WHERE admin_id=? AND revoked_at IS NULL").bind(now,a.id),
   env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','admin.mfa.disabled','admin_user',?,?,?)").bind(crypto.randomUUID(),a.id,JSON.stringify({sessions_revoked:true}),now)
  ]);
  return jsonWithCookies({message:"MFA disabled. All administrator sessions were revoked; sign in again."},200,[clearAdminCookie(),clearAdminChallengeCookie()]);
 }
 if(m==="GET"&&p==="/api/admin/me")return json({admin:a});
 if(m==="GET"&&p==="/api/admin/orders"){if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to view hosting orders."},403);const rows=await env.DB.prepare("SELECT o.id,o.plan_id,o.plan_name_snapshot,o.billing_cycle,o.amount_minor,o.currency,o.domain_name,o.migration_required,o.status,o.customer_notes,o.created_at,o.updated_at,c.email AS customer_email,c.full_name AS customer_name FROM hosting_orders o JOIN customers c ON c.id=o.customer_id ORDER BY o.created_at DESC LIMIT 200").all();return json({orders:rows.results||[]});}
 if(m==="GET"&&p==="/api/admin/customers"){if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to view customer accounts."},403);const rows=await env.DB.prepare("SELECT id,email,full_name,status,email_verified_at,created_at,last_login_at FROM customers ORDER BY created_at DESC LIMIT 200").all();return json({customers:rows.results||[]});}
 if(m==="POST"&&p==="/api/admin/customer-status"){
  if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to update customer accounts."},403);
  let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
  const id=String(d.customer_id||""),status=String(d.status||""),allowed=["pending","active","suspended","closed"];
  if(!/^[0-9a-f-]{36}$/i.test(id)||!allowed.includes(status))return json({error:"Invalid customer or account status."},400);
  const customer=await env.DB.prepare("SELECT status FROM customers WHERE id=?").bind(id).first();if(!customer)return json({error:"Customer account not found."},404);
  const now=Math.floor(Date.now()/1000);
  if(customer.status===status)return json({message:"Customer account already has that status.",status,sessions_revoked:0});
  const results=await env.DB.batch([
   env.DB.prepare("UPDATE customers SET status=?,updated_at=? WHERE id=?").bind(status,now,id),
   env.DB.prepare("UPDATE sessions SET revoked_at=? WHERE customer_id=? AND revoked_at IS NULL").bind(now,id),
   env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','customer.status_changed','customer',?,?,?)").bind(crypto.randomUUID(),id,JSON.stringify({from:customer.status,to:status,admin_id:a.id,sessions_revoked:true}),now)
  ]);
  if(Number(results?.[0]?.meta?.changes||0)!==1)return json({error:"Customer account status could not be updated."},409);
  return json({message:"Customer account status updated. All existing customer sessions have been revoked.",status,sessions_revoked:true});
 }
 if(m==="GET"&&p==="/api/admin/subscription-payments"){
   if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to view subscription payment history."},403);
   const rows=await env.DB.prepare("SELECT p.id,p.event_type,p.status,p.amount_minor,p.currency,p.provider_payment_id,p.merchant_payment_id,p.schedule_date,p.event_time,p.retry_attempts,p.failure_reason,p.received_at,t.id AS enrollment_id,t.plan_id,t.billing_cycle,t.status AS subscription_status,t.provider_subscription_ref,c.full_name AS customer_name,c.email AS customer_email FROM trial_subscription_payments p JOIN trial_enrollments t ON t.id=p.enrollment_id JOIN customers c ON c.id=t.customer_id ORDER BY p.received_at DESC,p.created_at DESC LIMIT 200").all();
   return json({payments:rows.results||[],limit:200});
  }
  if(m==="GET"&&p==="/api/admin/trials"){
   if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to view trial enrollments."},403);
   const rows=await env.DB.prepare("SELECT s.slot_number,s.claimed_at,s.claimed_by_customer_id,c.full_name AS customer_name,c.email AS customer_email,t.id AS enrollment_id,t.billing_cycle,t.amount_minor,t.currency,t.provider,t.status,t.consented_at,t.trial_starts_at,t.trial_ends_at,t.first_charge_notice_status,t.next_billing_at,t.cancelled_at FROM trial_offer_slots s LEFT JOIN trial_enrollments t ON t.customer_id=s.claimed_by_customer_id LEFT JOIN customers c ON c.id=s.claimed_by_customer_id ORDER BY s.slot_number ASC").all();
   const slots=rows.results||[];
   return json({claimed:slots.filter(x=>x.claimed_by_customer_id!==null).length,limit:25,slots});
  }
  if(m==="POST"&&p==="/api/admin/trials/simulate"){
   if(env.APP_ORIGIN!=="https://raynhost-portal-preview.mjcareer786.workers.dev")return json({error:"Trial simulation is disabled outside the RaynHost preview environment."},404);
   if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to simulate trial authorization."},403);
   let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
   const id=String(d.enrollment_id||""),outcome=String(d.outcome||"");
   if(!/^[0-9a-f-]{36}$/i.test(id)||!["success","failed","pending"].includes(outcome))return json({error:"Choose a valid pending enrollment and simulation result."},400);
   const enrollment=await env.DB.prepare("SELECT t.id,t.customer_id,t.provider,t.provider_subscription_ref,t.status,t.trial_starts_at,t.billing_cycle,s.slot_number FROM trial_enrollments t LEFT JOIN trial_offer_slots s ON s.claimed_by_customer_id=t.customer_id WHERE t.id=?").bind(id).first();
   if(!enrollment)return json({error:"Trial enrollment not found."},404);
   if(enrollment.status!=="pending_authorization"||enrollment.trial_starts_at!==null)return json({error:"Only a pending authorization can be simulated. This enrollment may already have been processed."},409);
   const now=Math.floor(Date.now()/1000),eventId=crypto.randomUUID();
   if(outcome==="success"){
    const trialEnd=now+1209600,authRef="PREVIEW-SIMULATED-"+eventId;
    const result=await env.DB.batch([
     env.DB.prepare("UPDATE trial_enrollments SET provider_authorization_ref=?,status='trialing',trial_starts_at=?,trial_ends_at=?,first_charge_at=?,first_charge_notice_sent_at=NULL,first_charge_notice_status='pending',next_billing_at=?,authorization_expires_at=NULL,updated_at=? WHERE id=? AND status='pending_authorization' AND trial_starts_at IS NULL").bind(authRef,now,trialEnd,trialEnd,trialEnd,now,id),
     env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) SELECT ?,NULL,'admin','trial.simulation_authorized','trial_enrollment',?,?,? WHERE EXISTS (SELECT 1 FROM trial_enrollments WHERE id=? AND status='trialing' AND trial_starts_at=?)").bind(eventId,id,JSON.stringify({simulation:true,environment:"preview",provider:"cashfree",authorization_status:"ACTIVE",trial_starts_at:now,trial_ends_at:trialEnd}),now,id,now)
    ]);
    if(Number(result?.[0]?.meta?.changes||0)!==1)return json({error:"The enrollment changed before the simulation could be applied."},409);
    return json({message:"Preview simulation succeeded. The selected enrollment is now marked trialing for 14 days. No Cashfree mandate or payment was created.",status:"trialing",enrollment_id:id,slot_number:enrollment.slot_number,trial_starts_at:now,trial_ends_at:trialEnd});
   }
   const eventType=outcome==="failed"?"trial.simulation_failed":"trial.simulation_pending";
   const prior=await env.DB.prepare("SELECT id FROM audit_events WHERE actor_type='admin' AND event_type=? AND target_type='trial_enrollment' AND target_id=? AND json_extract(metadata_json,'$.simulation')=1 LIMIT 1").bind(eventType,id).first();
   if(prior)return json({message:"This exact simulation was already recorded. The trial remains pending and no duplicate audit event was created.",status:"pending_authorization",enrollment_id:id,slot_number:enrollment.slot_number,duplicate:true});
   await env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin',?,'trial_enrollment',?,?,?)").bind(eventId,eventType,id,JSON.stringify({simulation:true,environment:"preview",provider:"cashfree",authorization_status:outcome==="failed"?"FAILURE":"PENDING"}),now).run();
   return json({message:outcome==="failed"?"Failure simulation recorded. The trial remains pending and was not activated.":"Pending simulation recorded. The trial remains pending and was not activated.",status:"pending_authorization",enrollment_id:id,slot_number:enrollment.slot_number});
  }
  if(m==="POST"&&p==="/api/admin/trials/webhook-simulate"){
   if(env.APP_ORIGIN!=="https://raynhost-portal-preview.mjcareer786.workers.dev")return json({error:"Signed webhook simulation is disabled outside the RaynHost preview environment."},404);
   if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to simulate webhook delivery."},403);
   if(!env.CASHFREE_WEBHOOK_SECRET)return json({error:"Preview webhook signing secret is not configured."},503);
   let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
   const id=String(d.enrollment_id||"");
   if(!/^[0-9a-f-]{36}$/i.test(id))return json({error:"Choose a valid pending enrollment."},400);
   const enrollment=await env.DB.prepare("SELECT t.id,t.provider_subscription_ref,s.slot_number FROM trial_enrollments t LEFT JOIN trial_offer_slots s ON s.claimed_by_customer_id=t.customer_id WHERE t.id=? AND t.provider='cashfree' AND t.status='pending_authorization' AND t.trial_starts_at IS NULL").bind(id).first();
   if(!enrollment)return json({error:"Only a pending Cashfree enrollment can be tested. It may already be processed or belong to another provider."},409);
   if(!enrollment.provider_subscription_ref)return json({error:"This enrollment has no Cashfree subscription reference yet. Start its sandbox checkout first, then retry the signed webhook test."},409);
   const now=Math.floor(Date.now()/1000),timestamp=String(now);
   const event={type:"SUBSCRIPTION_AUTH_STATUS",event_time:new Date(now*1000).toISOString(),data:{subscription_id:enrollment.provider_subscription_ref,authorization_details:{authorization_status:"ACTIVE"},payment_id:"PREVIEW-WEBHOOK-"+crypto.randomUUID()}};
   const raw=JSON.stringify(event);
   let signature;
   try{
    const key=await crypto.subtle.importKey("raw",enc.encode(env.CASHFREE_WEBHOOK_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    const signed=await crypto.subtle.sign("HMAC",key,enc.encode(timestamp+raw));
    signature=btoa(String.fromCharCode(...new Uint8Array(signed)));
   }catch(error){
    console.error("Preview webhook simulation signing failed",{errorName:error?.name||"Error"});
    return json({error:"Could not sign the preview webhook event."},503);
   }
   const makeRequest=()=>new Request("https://raynhost-portal-preview.mjcareer786.workers.dev/api/webhooks/cashfree",{method:"POST",headers:{"content-type":"application/json","x-webhook-timestamp":timestamp,"x-webhook-signature":signature},body:raw});
   const first=await handleCashfreeWebhook(makeRequest(),env);
   let firstData={};try{firstData=await first.json()}catch{}
   if(!first.ok)return json({error:"The signed event was rejected by the webhook handler.",webhook_status:first.status,handler_response:firstData},502);
   const duplicate=await handleCashfreeWebhook(makeRequest(),env);
   let duplicateData={};try{duplicateData=await duplicate.json()}catch{}
   const updated=await env.DB.prepare("SELECT status,trial_starts_at,trial_ends_at FROM trial_enrollments WHERE id=?").bind(id).first();
   const eventKey=await hash(timestamp+"\\n"+raw);
   const recorded=await env.DB.prepare("SELECT signature_verified,processing_status FROM payment_webhook_events WHERE provider='cashfree' AND provider_event_id=?").bind(eventKey).first();
   const processed=firstData.processed===true&&updated?.status==="trialing"&&Number(recorded?.signature_verified)===1&&recorded?.processing_status==="processed";
   const deduplicated=duplicateData.duplicate===true;
   const checks={signature_verified:Number(recorded?.signature_verified)===1,customer_enrollment_matched:!!updated,trial_activated:updated?.status==="trialing",duplicate_delivery_blocked:deduplicated};
   return json({
    message:processed&&deduplicated?"Signed preview webhook passed signature verification, matched the selected enrollment, activated its 14-day trial, and safely rejected the repeated delivery as a duplicate.":"Webhook test completed, but one or more verification checks did not pass. Review the returned checks and audit history.",
    enrollment_id:id,slot_number:enrollment.slot_number,checks,
    webhook_processing_status:recorded?.processing_status||"missing",
    trial_starts_at:updated?.trial_starts_at||null,trial_ends_at:updated?.trial_ends_at||null,
    first_delivery:{status:first.status,response:firstData},duplicate_delivery:{status:duplicate.status,response:duplicateData}
   },processed&&deduplicated?200:409);
  }
  if(m==="POST"&&p==="/api/admin/trials/webhook-failure-simulate"){
   if(env.APP_ORIGIN!=="https://raynhost-portal-preview.mjcareer786.workers.dev")return json({error:"Signed failure simulation is disabled outside the RaynHost preview environment."},404);
   if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to simulate webhook delivery."},403);
   if(!env.CASHFREE_WEBHOOK_SECRET)return json({error:"Preview webhook signing secret is not configured."},503);
   let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
   const id=String(d.enrollment_id||"");
   if(!/^[0-9a-f-]{36}$/i.test(id))return json({error:"Choose a valid pending enrollment."},400);
   const enrollment=await env.DB.prepare("SELECT t.id,t.customer_id,t.provider_subscription_ref,s.slot_number FROM trial_enrollments t LEFT JOIN trial_offer_slots s ON s.claimed_by_customer_id=t.customer_id WHERE t.id=? AND t.provider='cashfree' AND t.status='pending_authorization' AND t.trial_starts_at IS NULL").bind(id).first();
   if(!enrollment)return json({error:"Only a pending Cashfree enrollment can be tested. It may already be processed or belong to another provider."},409);
   if(!enrollment.provider_subscription_ref)return json({error:"This enrollment has no Cashfree subscription reference yet. Start its sandbox checkout, return without authorizing, then retry this test."},409);
   const now=Math.floor(Date.now()/1000),timestamp=String(now);
   const event={type:"SUBSCRIPTION_AUTH_STATUS",event_time:new Date(now*1000).toISOString(),data:{subscription_id:enrollment.provider_subscription_ref,authorization_details:{authorization_status:"FAILURE"}}};
   const raw=JSON.stringify(event);
   let signature;
   try{
    const key=await crypto.subtle.importKey("raw",enc.encode(env.CASHFREE_WEBHOOK_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    const signed=await crypto.subtle.sign("HMAC",key,enc.encode(timestamp+raw));
    signature=btoa(String.fromCharCode(...new Uint8Array(signed)));
   }catch(error){
    console.error("Preview failure webhook signing failed",{errorName:error?.name||"Error"});
    return json({error:"Could not sign the preview failure event."},503);
   }
   const makeRequest=()=>new Request("https://raynhost-portal-preview.mjcareer786.workers.dev/api/webhooks/cashfree",{method:"POST",headers:{"content-type":"application/json","x-webhook-timestamp":timestamp,"x-webhook-signature":signature},body:raw});
   const first=await handleCashfreeWebhook(makeRequest(),env);
   let firstData={};try{firstData=await first.json()}catch{}
   if(!first.ok)return json({error:"The signed failure event was rejected by the webhook handler.",webhook_status:first.status,handler_response:firstData},502);
   const duplicate=await handleCashfreeWebhook(makeRequest(),env);
   let duplicateData={};try{duplicateData=await duplicate.json()}catch{}
   const updated=await env.DB.prepare("SELECT status,trial_starts_at,trial_ends_at FROM trial_enrollments WHERE id=?").bind(id).first();
   const slot=await env.DB.prepare("SELECT claimed_by_customer_id FROM trial_offer_slots WHERE slot_number=?").bind(enrollment.slot_number).first();
   const eventKey=await hash(timestamp+"\\n"+raw);
   const recorded=await env.DB.prepare("SELECT signature_verified,processing_status FROM payment_webhook_events WHERE provider='cashfree' AND provider_event_id=?").bind(eventKey).first();
   const checks={signature_verified:Number(recorded?.signature_verified)===1,enrollment_matched:!!updated,failed_status_set:updated?.status==="payment_failed",trial_not_started:updated?.trial_starts_at==null&&updated?.trial_ends_at==null,slot_released:slot?.claimed_by_customer_id==null,duplicate_delivery_blocked:duplicateData.duplicate===true,webhook_processed:recorded?.processing_status==="processed"};
   const passed=Object.values(checks).every(Boolean);
   return json({message:passed?"Signed preview FAILURE webhook passed signature verification, marked the reservation payment_failed without starting a trial, released its launch slot, and safely rejected the duplicate delivery.":"Failure webhook test completed, but one or more checks did not pass. Review the checks and audit history.",enrollment_id:id,slot_number:enrollment.slot_number,checks,webhook_processing_status:recorded?.processing_status||"missing",trial_status:updated?.status||null,trial_starts_at:updated?.trial_starts_at||null,trial_ends_at:updated?.trial_ends_at||null,slot_released:slot?.claimed_by_customer_id==null},passed?200:409);
  }

  if(m==="POST"&&p==="/api/admin/trials/webhook-pending-simulate"){
   if(env.APP_ORIGIN!=="https://raynhost-portal-preview.mjcareer786.workers.dev")return json({error:"Signed pending simulation is disabled outside the RaynHost preview environment."},404);
   if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to simulate webhook delivery."},403);
   if(!env.CASHFREE_WEBHOOK_SECRET)return json({error:"Preview webhook signing secret is not configured."},503);
   let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
   const id=String(d.enrollment_id||"");
   if(!/^[0-9a-f-]{36}$/i.test(id))return json({error:"Choose a valid pending enrollment."},400);
   const enrollment=await env.DB.prepare("SELECT t.id,t.provider_subscription_ref,s.slot_number FROM trial_enrollments t LEFT JOIN trial_offer_slots s ON s.claimed_by_customer_id=t.customer_id WHERE t.id=? AND t.provider='cashfree' AND t.status='pending_authorization' AND t.trial_starts_at IS NULL").bind(id).first();
   if(!enrollment)return json({error:"Only a pending Cashfree enrollment can be tested."},409);
   if(!enrollment.provider_subscription_ref)return json({error:"This enrollment has no Cashfree subscription reference yet. Start its sandbox checkout first, then retry."},409);
   const now=Math.floor(Date.now()/1000),timestamp=String(now);
   const event={type:"SUBSCRIPTION_AUTH_STATUS",event_time:new Date(now*1000).toISOString(),data:{subscription_id:enrollment.provider_subscription_ref,authorization_details:{authorization_status:"PENDING"}}};
   const raw=JSON.stringify(event);
   let signature;
   try{const key=await crypto.subtle.importKey("raw",enc.encode(env.CASHFREE_WEBHOOK_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const signed=await crypto.subtle.sign("HMAC",key,enc.encode(timestamp+raw));signature=btoa(String.fromCharCode(...new Uint8Array(signed)));}
   catch(error){console.error("Preview pending webhook signing failed",{errorName:error?.name||"Error"});return json({error:"Could not sign the preview pending event."},503);}
   const makeRequest=()=>new Request("https://raynhost-portal-preview.mjcareer786.workers.dev/api/webhooks/cashfree",{method:"POST",headers:{"content-type":"application/json","x-webhook-timestamp":timestamp,"x-webhook-signature":signature},body:raw});
   const first=await handleCashfreeWebhook(makeRequest(),env);let firstData={};try{firstData=await first.json()}catch{}
   if(!first.ok)return json({error:"The signed pending event was rejected by the webhook handler.",webhook_status:first.status,handler_response:firstData},502);
   const duplicate=await handleCashfreeWebhook(makeRequest(),env);let duplicateData={};try{duplicateData=await duplicate.json()}catch{}
   const updated=await env.DB.prepare("SELECT status,trial_starts_at,trial_ends_at FROM trial_enrollments WHERE id=?").bind(id).first();
   const eventKey=await hash(timestamp+"\\n"+raw);
   const recorded=await env.DB.prepare("SELECT signature_verified,processing_status FROM payment_webhook_events WHERE provider='cashfree' AND provider_event_id=?").bind(eventKey).first();
   const checks={signature_verified:Number(recorded?.signature_verified)===1,enrollment_still_pending:updated?.status==="pending_authorization",trial_not_started:updated?.trial_starts_at==null&&updated?.trial_ends_at==null,webhook_ignored:recorded?.processing_status==="ignored",duplicate_delivery_blocked:duplicateData.duplicate===true};
   const passed=Object.values(checks).every(Boolean);
   return json({message:passed?"Signed PENDING webhook was verified and safely left the reservation unactivated; duplicate delivery was rejected.":"Pending webhook test completed, but one or more checks failed.",enrollment_id:id,slot_number:enrollment.slot_number,checks,webhook_processing_status:recorded?.processing_status||"missing",trial_status:updated?.status||null,trial_starts_at:updated?.trial_starts_at||null,trial_ends_at:updated?.trial_ends_at||null},passed?200:409);
  }
  if(m==="POST"&&p==="/api/admin/trials/subscription-payment-webhook-test"){
   if(env.APP_ORIGIN!=="https://raynhost-portal-preview.mjcareer786.workers.dev")return json({error:"Recurring-payment webhook tests are disabled outside the RaynHost preview environment."},404);
   if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to run recurring-payment webhook tests."},403);
   if(!env.CASHFREE_WEBHOOK_SECRET)return json({error:"Preview webhook signing secret is not configured."},503);
   const now=Math.floor(Date.now()/1000),customerId=crypto.randomUUID(),enrollmentId=crypto.randomUUID(),subscriptionRef="RH-PREVIEW-PAYMENT-TEST-"+crypto.randomUUID();
   const eventKeys=[],checks={fixture_created:false,success_processed:false,failed_processed:false,cancelled_processed:false,all_signatures_verified:false,all_duplicate_deliveries_blocked:false,currency_fallback_verified:false,subscription_activated:false,fixture_cleaned:false};
   let failure=null,cleanupFailure=null;
   try{
    await env.DB.batch([
     env.DB.prepare("INSERT INTO customers(id,email,password_hash,full_name,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,'RaynHost Preview Payment Test',?,'active',?,?)").bind(customerId,"preview-payment-test+"+customerId+"@raynhost.invalid","preview-fixture-no-login",now,now,now),
     env.DB.prepare("INSERT INTO trial_enrollments(id,customer_id,slot_number,plan_id,billing_cycle,amount_minor,currency,provider,provider_subscription_ref,status,consent_version,consent_text_hash,consented_at,trial_starts_at,trial_ends_at,first_charge_at,next_billing_at,created_at,updated_at) VALUES(?,?,25,'starter','monthly',24900,'INR','cashfree',?,'trialing','preview-payment-test',?, ?,?,?, ?,?,?,?)").bind(enrollmentId,customerId,subscriptionRef,"a".repeat(64),now,now-1209600,now,now-1,now,now,now)
    ]);
    checks.fixture_created=!!(await env.DB.prepare("SELECT id FROM trial_enrollments WHERE id=? AND provider_subscription_ref=?").bind(enrollmentId,subscriptionRef).first());
    if(!checks.fixture_created)throw Error("Disposable test enrollment could not be created.");
    const cases=[
     {type:"SUBSCRIPTION_PAYMENT_SUCCESS",status:"SUCCESS",ledger:"success",check:"success_processed"},
     {type:"SUBSCRIPTION_PAYMENT_FAILED",status:"FAILED",ledger:"failed",check:"failed_processed"},
     {type:"SUBSCRIPTION_PAYMENT_CANCELLED",status:"CANCELLED",ledger:"cancelled",check:"cancelled_processed"}
    ];
    let allSigned=true,allDuplicate=true,allCurrency=true,allProcessed=true;
    for(const item of cases){
     const paymentId="PREVIEW-PAYMENT-"+crypto.randomUUID(),timestamp=String(now);
     const event={type:item.type,event_time:new Date(now*1000).toISOString(),data:{subscription_id:subscriptionRef,cf_payment_id:paymentId,payment_id:"merchant-"+paymentId,payment_type:"CHARGE",payment_status:item.status,payment_amount:249}};
     // Intentionally omit payment_currency to exercise the server-side enrollment currency fallback.
     const raw=JSON.stringify(event);
     const key=await crypto.subtle.importKey("raw",enc.encode(env.CASHFREE_WEBHOOK_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
     const signed=await crypto.subtle.sign("HMAC",key,enc.encode(timestamp+raw));
     const signature=btoa(String.fromCharCode(...new Uint8Array(signed)));
     const makeRequest=()=>new Request("https://raynhost-portal-preview.mjcareer786.workers.dev/api/webhooks/cashfree",{method:"POST",headers:{"content-type":"application/json","x-webhook-timestamp":timestamp,"x-webhook-signature":signature},body:raw});
     const first=await handleCashfreeWebhook(makeRequest(),env),firstData=await first.json().catch(()=>({}));
     if(!first.ok)throw Error("The "+item.ledger+" signed webhook was rejected (HTTP "+first.status+").");
     const duplicate=await handleCashfreeWebhook(makeRequest(),env),duplicateData=await duplicate.json().catch(()=>({}));
     const eventKey=await hash(timestamp+"\\n"+raw);eventKeys.push(eventKey);
     const recorded=await env.DB.prepare("SELECT signature_verified,processing_status,payload_summary FROM payment_webhook_events WHERE provider='cashfree' AND provider_event_id=?").bind(eventKey).first();
     const ledger=await env.DB.prepare("SELECT status,amount_minor,currency,event_type FROM trial_subscription_payments WHERE enrollment_id=? AND provider_payment_id=?").bind(enrollmentId,paymentId).first();
     const summary=JSON.parse(recorded?.payload_summary||"{}");
     const ok=firstData.processed===true&&Number(recorded?.signature_verified)===1&&recorded?.processing_status==="processed"&&ledger?.status===item.ledger&&Number(ledger?.amount_minor)===24900&&ledger?.currency==="INR"&&summary.payment_currency===null&&duplicateData.duplicate===true;
     checks[item.check]=ok;
     allSigned=allSigned&&Number(recorded?.signature_verified)===1;
     allDuplicate=allDuplicate&&duplicateData.duplicate===true;
     allCurrency=allCurrency&&ledger?.currency==="INR"&&Number(ledger?.amount_minor)===24900&&summary.payment_currency===null;
     allProcessed=allProcessed&&recorded?.processing_status==="processed"&&ledger?.status===item.ledger;
    }
    const finalEnrollment=await env.DB.prepare("SELECT status FROM trial_enrollments WHERE id=?").bind(enrollmentId).first();
    checks.all_signatures_verified=allSigned;
    checks.all_duplicate_deliveries_blocked=allDuplicate;
    checks.currency_fallback_verified=allCurrency;
    checks.subscription_activated=finalEnrollment?.status==="active";
    checks.payment_ledger_entries=Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM trial_subscription_payments WHERE enrollment_id=?").bind(enrollmentId).first())?.n||0)===3;
    checks.all_event_types_processed=allProcessed;
   }catch(error){
    failure=String(error?.message||"Recurring-payment webhook test failed").slice(0,240);
   }finally{
    try{
     const statements=[
      env.DB.prepare("DELETE FROM trial_subscription_payments WHERE enrollment_id=?").bind(enrollmentId),
      env.DB.prepare("DELETE FROM payment_webhook_events WHERE provider='cashfree' AND payload_summary IS NOT NULL AND json_extract(payload_summary,'$.subscription_id')=?").bind(subscriptionRef),
      env.DB.prepare("DELETE FROM audit_events WHERE target_type='trial_enrollment' AND target_id=? AND event_type LIKE 'cashfree.subscription_payment_%'").bind(enrollmentId),
      env.DB.prepare("DELETE FROM trial_enrollments WHERE id=? AND customer_id=?").bind(enrollmentId,customerId),
      env.DB.prepare("DELETE FROM customers WHERE id=? AND email LIKE 'preview-payment-test+%@raynhost.invalid'").bind(customerId)
     ];
     await env.DB.batch(statements);
     checks.fixture_cleaned=!(await env.DB.prepare("SELECT id FROM customers WHERE id=?").bind(customerId).first())&&!(await env.DB.prepare("SELECT id FROM trial_enrollments WHERE id=?").bind(enrollmentId).first());
    }catch(error){cleanupFailure=String(error?.message||"Test fixture cleanup failed").slice(0,200);}
   }
   const passed=!failure&&!cleanupFailure&&Object.entries(checks).filter(([key])=>key!=="fixture_created"&&key!=="fixture_cleaned").every(([,value])=>value===true)&&checks.fixture_created&&checks.fixture_cleaned;
   return json({message:passed?"All three signed recurring-payment webhook events passed through the real preview handler. Currency fallback and duplicate protection passed; the disposable fixture was removed.":"Recurring-payment webhook test did not fully pass. Review the checks and cleanup result before proceeding.",checks,error:failure,cleanup_error:cleanupFailure,provider_calls:0,mandates_created:0,charges_created:0},passed?200:409);
  }
  if(m==="GET"&&p==="/api/admin/audit"){if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to view audit history."},403);const rows=await env.DB.prepare("SELECT e.id,e.actor_type,e.event_type,e.target_type,e.target_id,e.metadata_json,e.created_at,c.email AS actor_customer_email FROM audit_events e LEFT JOIN customers c ON c.id=e.actor_customer_id ORDER BY e.created_at DESC LIMIT 200").all();return json({events:rows.results||[]});}
 if(m==="POST"&&p==="/api/admin/order-status"){
  if(!["owner","admin"].includes(a.role))return json({error:"You do not have permission to update orders."},403);
  let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}
  const id=String(d.order_id||""),status=String(d.status||""),allowed=["pending","awaiting_payment","paid","provisioning","active","suspended","cancelled","failed"];
  if(!/^[0-9a-f-]{36}$/i.test(id)||!allowed.includes(status))return json({error:"Invalid order or status."},400);
  const old=await env.DB.prepare("SELECT status FROM hosting_orders WHERE id=?").bind(id).first();if(!old)return json({error:"Order not found."},404);
  const now=Math.floor(Date.now()/1000);
  await env.DB.batch([
   env.DB.prepare("UPDATE hosting_orders SET status=?,updated_at=? WHERE id=?").bind(status,now,id),
   env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'admin','hosting_order.status_changed','hosting_order',?,?,?)").bind(crypto.randomUUID(),id,JSON.stringify({from:old.status,to:status,admin_id:a.id}),now)
  ]);return json({message:"Order status updated.",status});
 }
 return json({error:"Not found"},404);
}

if(m==="POST"&&p==="/api/forgot-password"){let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}const em=email(d.email),now=Math.floor(Date.now()/1000),ip=requestIp(req);if(!await enforceCustomerRateLimit(env,"forgot_password",[{type:"ip",value:ip,windowSeconds:900,maxAttempts:10}],now))return json({error:"Too many password-reset requests. Please try again in 15 minutes."},429);if(validEmail(em)){if(!await enforceCustomerRateLimit(env,"forgot_password",[{type:"email",value:em,windowSeconds:3600,maxAttempts:3}],now))return json({message:"If an eligible account exists, a reset email will be sent."},202);const c=await env.DB.prepare("SELECT id,email,full_name FROM customers WHERE email=? AND status='active' AND email_verified_at IS NOT NULL").bind(em).first();if(c){const t=await emailToken(env.DB,c.id,"reset_password",RESET_SECONDS),link=env.APP_ORIGIN+"/reset-password.html?token="+encodeURIComponent(t);ctx.waitUntil(sendEmail(env,em,"Reset your RaynHost password","<p>Hello "+esc(c.full_name)+",</p><p><a href='"+link+"'>Reset your password</a></p><p>This link expires in one hour.</p>").catch(()=>{}))}}return json({message:"If an eligible account exists, a reset email will be sent."},202);}
if(m==="POST"&&p==="/api/reset-password"){let d;try{d=await readBody(req)}catch{return json({error:"Invalid request"},400)}const t=String(d.token||""),pw=d.password,now=Math.floor(Date.now()/1000),ip=requestIp(req);if(!await enforceCustomerRateLimit(env,"reset_password",[{type:"ip",value:ip,windowSeconds:900,maxAttempts:10}],now))return json({error:"Too many password-reset attempts. Please try again in 15 minutes."},429);if(!/^[a-f0-9]{64}$/.test(t)||!validPassword(pw))return json({error:"Invalid token or password"},400);const newPasswordHash=await passwordHash(pw),r=await env.DB.prepare("UPDATE email_tokens SET consumed_at=? WHERE token_hash=? AND purpose='reset_password' AND consumed_at IS NULL AND expires_at>? RETURNING id,customer_id").bind(now,await hash(t),now).first();if(!r)return json({error:"Invalid or expired link"},400);await env.DB.batch([env.DB.prepare("UPDATE customers SET password_hash=?,updated_at=? WHERE id=?").bind(newPasswordHash,now,r.customer_id),env.DB.prepare("UPDATE sessions SET revoked_at=? WHERE customer_id=? AND revoked_at IS NULL").bind(now,r.customer_id)]);return json({message:"Password updated. Please sign in again."});}
return json({error:"Not found"},404);}
async function expireCompletedTrials(env){
 if(!env.DB)throw Error("Trial expiry database binding unavailable");
 const now=Math.floor(Date.now()/1000);
 const due=await env.DB.prepare("SELECT id,trial_ends_at FROM trial_enrollments WHERE status='trialing' AND trial_ends_at IS NOT NULL AND trial_ends_at<=? ORDER BY trial_ends_at ASC LIMIT 50").bind(now).all();
 const rows=due.results||[];
 if(!rows.length)return {checked:0,expired:0};
 const statements=[];
 for(const row of rows){
  const eventId="trial-expired-"+row.id;
  const metadata=JSON.stringify({reason:"trial_period_ended",trial_ends_at:Number(row.trial_ends_at),detected_at:now,automatic:true});
  statements.push(
   env.DB.prepare("UPDATE trial_enrollments SET status='trial_expired',updated_at=? WHERE id=? AND status='trialing' AND trial_ends_at IS NOT NULL AND trial_ends_at<=?").bind(now,row.id,now),
   env.DB.prepare("INSERT OR IGNORE INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) SELECT ?,NULL,'system','trial.expired','trial_enrollment',?,?,? WHERE EXISTS (SELECT 1 FROM trial_enrollments WHERE id=? AND status='trial_expired' AND trial_ends_at IS NOT NULL AND trial_ends_at<=?)").bind(eventId,row.id,metadata,now,row.id,now)
  );
 }
 const results=await env.DB.batch(statements);
 let expired=0;
 for(let i=0;i<rows.length;i++)expired+=Number(results[i*2]?.meta?.changes||0);
 console.log("RaynHost scheduled trial expiry completed",{checked:rows.length,expired,remaining_batch_limit:50});
 return {checked:rows.length,expired};
}

async function expirePendingTrialAuthorizations(env){
 if(!env.DB)throw Error("Pending trial authorization expiry database binding unavailable");
 const now=Math.floor(Date.now()/1000);
 const due=await env.DB.prepare("SELECT id,customer_id,slot_number,provider,provider_subscription_ref,authorization_expires_at FROM trial_enrollments WHERE status='pending_authorization' AND trial_starts_at IS NULL AND authorization_expires_at IS NOT NULL AND authorization_expires_at<=? ORDER BY authorization_expires_at ASC LIMIT 50").bind(now).all();
 const rows=due.results||[];
 if(!rows.length)return {checked:0,expired:0};
 const statements=[];
 for(const row of rows){
  const eventId="trial-auth-link-expired-"+row.id;
  const metadata=JSON.stringify({provider:row.provider,provider_subscription_ref:row.provider_subscription_ref,reason:"authorization_window_elapsed",trial_started:false,payment_taken:false,automatic:true});
  statements.push(
   env.DB.prepare("UPDATE trial_enrollments SET status='expired',authorization_expires_at=NULL,provider_session_ref=NULL,provider_session_expires_at=NULL,updated_at=? WHERE id=? AND status='pending_authorization' AND trial_starts_at IS NULL AND authorization_expires_at IS NOT NULL AND authorization_expires_at<=?").bind(now,row.id,now),
   env.DB.prepare("UPDATE trial_offer_slots SET claimed_by_customer_id=NULL,claimed_at=NULL WHERE slot_number=? AND claimed_by_customer_id=? AND EXISTS (SELECT 1 FROM trial_enrollments WHERE id=? AND customer_id=? AND status='expired' AND trial_starts_at IS NULL)").bind(row.slot_number,row.customer_id,row.id,row.customer_id),
   env.DB.prepare("INSERT OR IGNORE INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) SELECT ?,NULL,'system','trial.authorization_link_expired','trial_enrollment',?,?,? WHERE EXISTS (SELECT 1 FROM trial_enrollments WHERE id=? AND status='expired' AND trial_starts_at IS NULL)").bind(eventId,row.id,metadata,now,row.id)
  );
 }
 const results=await env.DB.batch(statements);
 let expired=0;
 for(let i=0;i<rows.length;i++)expired+=Number(results[i*3]?.meta?.changes||0);
 console.log("RaynHost pending authorization expiry completed",{checked:rows.length,expired,remaining_batch_limit:50});
 return {checked:rows.length,expired};
}

async function sendTrialPreDebitNotices(env){
 if(!env.DB)throw Error("Trial notice database binding unavailable");
 const now=Math.floor(Date.now()/1000);
 const due=await env.DB.prepare("SELECT t.id,t.customer_id,t.amount_minor,t.currency,t.billing_cycle,t.first_charge_at,t.trial_ends_at,c.email,c.full_name,d.id AS delivery_id,d.status AS delivery_status,d.updated_at AS delivery_updated_at,d.next_attempt_at FROM trial_enrollments t JOIN customers c ON c.id=t.customer_id LEFT JOIN trial_notice_deliveries d ON d.enrollment_id=t.id WHERE t.status='trialing' AND t.first_charge_at IS NOT NULL AND t.first_charge_at>? AND t.first_charge_at<=? AND t.first_charge_notice_status IN ('pending','failed') AND (d.id IS NULL OR (d.status='failed' AND (d.next_attempt_at IS NULL OR d.next_attempt_at<=?)) OR (d.status='sending' AND d.updated_at<=?)) ORDER BY t.first_charge_at ASC LIMIT 25").bind(now,now+90000,now,now-1800).all();
 const rows=due.results||[];
 let sent=0,failed=0,skipped=0;
 for(const row of rows){
  const deliveryId=row.delivery_id||crypto.randomUUID();
  const claim=await env.DB.prepare("INSERT INTO trial_notice_deliveries(id,enrollment_id,status,attempts,next_attempt_at,created_at,updated_at) VALUES(?,?,'sending',1,NULL,?,?) ON CONFLICT(enrollment_id) DO UPDATE SET status='sending',attempts=trial_notice_deliveries.attempts+1,next_attempt_at=NULL,updated_at=excluded.updated_at WHERE trial_notice_deliveries.status='failed' AND (trial_notice_deliveries.next_attempt_at IS NULL OR trial_notice_deliveries.next_attempt_at<=?) OR trial_notice_deliveries.status='sending' AND trial_notice_deliveries.updated_at<=? RETURNING id,attempts").bind(deliveryId,row.id,now,now,now,now-1800).first();
  if(!claim){skipped++;continue;}
  const amount=new Intl.NumberFormat("en",{style:"currency",currency:row.currency||"USD",maximumFractionDigits:(row.currency==="JPY"?0:2)}).format(minorToMajor(row.amount_minor,row.currency||"USD"));
  const billingDate=new Date(Number(row.first_charge_at)*1000).toUTCString();
  const safeName=esc(row.full_name||"RaynHost customer");
  const html="<p>Hello "+safeName+",</p><p>Your 14-day RaynHost Starter Local WordPress Hosting trial is approaching its scheduled end.</p><p><strong>Scheduled first billing date:</strong> "+esc(billingDate)+"<br><strong>Selected billing cycle:</strong> "+esc(row.billing_cycle)+"<br><strong>Plan amount:</strong> "+esc(amount)+"</p><p>This is a reminder only. RaynHost preview does not initiate automatic charges, and no payment is being taken by this email. Automated post-trial billing is not enabled in the preview environment.</p><p>If you do not wish to continue, contact <a href='mailto:support@raynhost.com'>support@raynhost.com</a>.</p><p>RaynHost Support</p>";
  try{
   await sendEmail(env,row.email,"Your RaynHost trial is ending soon",html,"raynhost-trial-notice-"+row.id);
   await env.DB.batch([
    env.DB.prepare("UPDATE trial_notice_deliveries SET status='sent',sent_at=?,next_attempt_at=NULL,updated_at=? WHERE id=? AND status='sending'").bind(now,now,claim.id),
    env.DB.prepare("UPDATE trial_enrollments SET first_charge_notice_sent_at=?,first_charge_notice_status='sent',updated_at=? WHERE id=? AND status='trialing' AND first_charge_notice_status IN ('pending','failed')").bind(now,now,row.id),
    env.DB.prepare("INSERT OR IGNORE INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'system','trial.predebit_notice_sent','trial_enrollment',?,?,?)").bind("trial-notice-sent-"+row.id,row.id,JSON.stringify({delivery_id:claim.id,attempt:Number(claim.attempts||1),first_charge_at:Number(row.first_charge_at),currency:row.currency,amount_minor:Number(row.amount_minor)}),now)
   ]);
   sent++;
  }catch(error){
   const retryAt=now+3600;
   await env.DB.batch([
    env.DB.prepare("UPDATE trial_notice_deliveries SET status='failed',next_attempt_at=?,last_error_code='email_delivery_failed',updated_at=? WHERE id=? AND status='sending'").bind(retryAt,now,claim.id),
    env.DB.prepare("UPDATE trial_enrollments SET first_charge_notice_status='failed',updated_at=? WHERE id=? AND status='trialing' AND first_charge_notice_status IN ('pending','failed')").bind(now,row.id),
    env.DB.prepare("INSERT INTO audit_events(id,actor_customer_id,actor_type,event_type,target_type,target_id,metadata_json,created_at) VALUES(?,NULL,'system','trial.predebit_notice_failed','trial_enrollment',?,?,?)").bind(crypto.randomUUID(),row.id,JSON.stringify({delivery_id:claim.id,attempt:Number(claim.attempts||1),error_code:"email_delivery_failed",retry_at:retryAt}),now)
   ]);
   console.error("RaynHost trial pre-debit email failed",{enrollment_id:row.id,errorName:error?.name||"Error"});
   failed++;
  }
 }
 console.log("RaynHost scheduled trial notice run completed",{checked:rows.length,sent,failed,skipped});
 return {checked:rows.length,sent,failed,skipped};
}

export default{async scheduled(controller,env,ctx){ctx.waitUntil(Promise.allSettled([expireCompletedTrials(env),expirePendingTrialAuthorizations(env),sendTrialPreDebitNotices(env)]).then(results=>{for(let i=0;i<results.length;i++)if(results[i].status==="rejected")console.error("RaynHost scheduled task failed",{task:["trial_expiry","pending_authorization_expiry","trial_predebit_notice"][i]||"unknown",errorName:results[i].reason?.name||"Error"});}));},async fetch(req,env,ctx){const u=new URL(req.url);let r;if(u.pathname.startsWith("/api/")){try{r=await api(req,env,ctx)}catch(error){console.error("RaynHost API failure",{path:u.pathname,method:req.method,errorName:error?.name||"Error",errorMessage:String(error?.message||"Unknown database error").slice(0,300)});r=json({error:"Unexpected server error"},500)}}else if(["/admin-dashboard","/admin-dashboard.html"].includes(u.pathname)){try{if(!env.DB)r=new Response("Administrator service temporarily unavailable.",{status:503,headers:{"cache-control":"no-store"}});else{const admin=await authorizeAdminDashboard(req,env);r=admin?(env.ASSETS?await env.ASSETS.fetch(req):new Response("RaynHost portal preview")):new Response(null,{status:302,headers:{location:"/admin.html","cache-control":"no-store"}});}}catch(error){console.error("RaynHost admin dashboard authorization failed",{path:u.pathname,errorName:error?.name||"Error"});r=new Response("Administrator service temporarily unavailable.",{status:503,headers:{"cache-control":"no-store"}});}}else if(env.ASSETS)r=await env.ASSETS.fetch(req);else r=new Response("RaynHost portal preview");const h=new Headers(r.headers);if(["/portal.html","/portal","/admin-dashboard.html","/admin-dashboard"].includes(u.pathname))h.set("cache-control","no-store");h.set("x-content-type-options","nosniff");h.set("referrer-policy","strict-origin-when-cross-origin");h.set("x-frame-options","DENY");h.set("permissions-policy","camera=(), microphone=(), geolocation=()");
h.set("content-security-policy","default-src 'self'; script-src 'self' https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/ https://sdk.cashfree.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.cashfree.com; frame-src https://sdk.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com https://payments.cashfree.com https://payments-test.cashfree.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://sandbox.cashfree.com https://payments-test.cashfree.com");
h.set("strict-transport-security","max-age=31536000; includeSubDomains");return new Response(r.body,{status:r.status,statusText:r.statusText,headers:h});}};