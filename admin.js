const $=s=>document.querySelector(s),message=$("#admin-message");
function say(t,e=false){if(message){message.textContent=t;message.className="message"+(e?" error":"");message.hidden=false}}
async function call(path,data){const r=await fetch("/api/admin/"+path,{method:data?"POST":"GET",credentials:"same-origin",headers:data?{"content-type":"application/json"}:{},body:data?JSON.stringify(data):undefined});const d=await r.json().catch(()=>({error:"Unexpected server response"}));if(!r.ok)throw Error(d.message||d.error||("Request failed (HTTP "+r.status+")"));return d}
const money=(n,c)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c}).format(n/(c==="JPY"?1:100)),date=n=>n?new Date(n*1000).toLocaleString():"—";
function cell(tr,v){const td=document.createElement("td");td.textContent=v??"—";tr.append(td);return td}
async function loadOrders(){const body=$("#orders-body");body.replaceChildren();try{const d=await call("orders");for(const o of d.orders){const tr=document.createElement("tr");cell(tr,o.customer_name+"\n"+o.customer_email);cell(tr,o.plan_name_snapshot);cell(tr,(o.domain_name||"No domain")+(o.migration_required?" · Migration requested":"")+(o.customer_notes?"\n"+o.customer_notes:""));cell(tr,money(o.amount_minor,o.currency)+" · "+o.billing_cycle);const sel=document.createElement("select");for(const v of ["pending","awaiting_payment","paid","provisioning","active","suspended","cancelled","failed"]){const op=document.createElement("option");op.value=v;op.textContent=v.replaceAll("_"," ");sel.append(op)}sel.value=o.status;cell(tr,"").append(sel);cell(tr,date(o.created_at));const b=document.createElement("button");b.className="small-button";b.textContent="Save";b.addEventListener("click",async()=>{b.disabled=true;try{await call("order-status",{order_id:o.id,status:sel.value});say("Order status updated and audit logged.");await loadOrders()}catch(e){say(e.message,true)}finally{b.disabled=false}});cell(tr,"").append(b);body.append(tr)}if(!d.orders.length){const tr=document.createElement("tr");cell(tr,"No orders yet.");body.append(tr)}}catch(e){say(e.message,true);const tr=document.createElement("tr");cell(tr,"Could not load orders.");body.append(tr)}}
async function loadTrials(preferredEnrollmentId){
 const body=$("#trials-body"),capacity=$("#trial-capacity");if(!body||!capacity)return;body.replaceChildren();
 try{
  const d=await call("trials");capacity.textContent=d.claimed+" of "+d.limit+" launch trial slots reserved. Pending authorization requests temporarily hold a slot for 30 minutes; the trial starts only after provider authorization is confirmed.";
  const simulatorSelect=$("#trial-simulator-enrollment");
  if(simulatorSelect){const previous=preferredEnrollmentId||simulatorSelect.value;simulatorSelect.replaceChildren();const pending=(d.slots||[]).filter(slot=>slot.enrollment_id&&slot.status==="pending_authorization");for(const slot of pending){const option=document.createElement("option");option.value=slot.enrollment_id;option.textContent="Slot "+String(slot.slot_number).padStart(2,"0")+" · "+(slot.customer_name||"Customer")+" · "+(slot.customer_email||"")+" · "+(slot.billing_cycle||"");simulatorSelect.append(option)}if(!pending.length){const option=document.createElement("option");option.value="";option.textContent="No pending authorization enrollments";simulatorSelect.append(option)}else if(pending.some(slot=>slot.enrollment_id===previous)){simulatorSelect.value=previous}}
  for(const slot of d.slots||[]){
   const tr=document.createElement("tr");cell(tr,String(slot.slot_number).padStart(2,"0"));
   cell(tr,slot.customer_name?slot.customer_name+" · "+slot.customer_email:"Available");
   cell(tr,slot.billing_cycle||"—");cell(tr,slot.amount_minor!=null?money(slot.amount_minor,slot.currency):"—");
   cell(tr,slot.provider||"—");cell(tr,(slot.status||"available").replaceAll("_"," "));
   cell(tr,date(slot.trial_starts_at));cell(tr,date(slot.trial_ends_at));
   cell(tr,slot.first_charge_notice_status||"—");body.append(tr);
  }
 }catch(e){say(e.message,true);const tr=document.createElement("tr");cell(tr,"Could not load trial enrollments.");body.append(tr)}
}
async function loadPayments(){
 const body=$("#payments-body");if(!body)return;body.replaceChildren();
 try{
  const d=await call("subscription-payments");
  for(const p of d.payments||[]){
   const tr=document.createElement("tr");
   cell(tr,date(p.received_at));
   cell(tr,(p.customer_name||"Customer")+" · "+(p.customer_email||""));
   const plan={starter:"Starter Local",business:"Business WordPress",managed:"Managed Care + Hosting"}[p.plan_id]||p.plan_id||"—";
   cell(tr,plan+" · "+(p.billing_cycle||"—"));
   cell(tr,String(p.event_type||"").replaceAll("_"," "));
   cell(tr,(p.status||"—").toUpperCase());
   cell(tr,money(p.amount_minor,p.currency)+" · "+p.currency);
   cell(tr,p.provider_payment_id||p.merchant_payment_id||"—");
   cell(tr,p.schedule_date||"—");
   cell(tr,String(p.retry_attempts??0));
   cell(tr,p.failure_reason||"—");
   body.append(tr);
  }
  if(!(d.payments||[]).length){const tr=document.createElement("tr");cell(tr,"No recurring subscription payment events have been recorded yet.");body.append(tr)}
 }catch(e){say(e.message,true);const tr=document.createElement("tr");cell(tr,"Could not load subscription payment history.");body.append(tr)}
}
async function loadCustomers(){const body=$("#customers-body");body.replaceChildren();try{const d=await call("customers");for(const c of d.customers){const tr=document.createElement("tr");cell(tr,c.full_name);cell(tr,c.email);const statusCell=cell(tr,"");const sel=document.createElement("select");for(const v of ["pending","active","suspended","closed"]){const op=document.createElement("option");op.value=v;op.textContent=v;sel.append(op)}sel.value=c.status;statusCell.append(sel);cell(tr,c.email_verified_at?"Yes":"No");cell(tr,date(c.created_at));cell(tr,date(c.last_login_at));const actionCell=cell(tr,"");const save=document.createElement("button");save.className="small-button";save.textContent="Save";save.addEventListener("click",async()=>{if(sel.value!==c.status&&!confirm("Change this customer account status? All existing customer sessions will be signed out.")){sel.value=c.status;return}save.disabled=true;try{const result=await call("customer-status",{customer_id:c.id,status:sel.value});say(result.message);await Promise.all([loadCustomers(),loadAudit()])}catch(e){say(e.message,true)}finally{save.disabled=false}});actionCell.append(save);body.append(tr)}if(!d.customers.length){const tr=document.createElement("tr");cell(tr,"No customers yet.");body.append(tr)}}catch(e){say(e.message,true)}}
async function loadAudit(){const body=$("#audit-body");if(!body)return;body.replaceChildren();try{const d=await call("audit");for(const ev of d.events){const tr=document.createElement("tr");cell(tr,date(ev.created_at));cell(tr,ev.actor_customer_email||ev.actor_type);cell(tr,ev.event_type);cell(tr,(ev.target_type||"—")+(ev.target_id?" · "+ev.target_id:""));let details="";try{const meta=JSON.parse(ev.metadata_json||"{}");details=Object.entries(meta).map(([k,v])=>k+": "+String(v)).join("\n")}catch{details="—"}cell(tr,details||"—");body.append(tr)}if(!d.events.length){const tr=document.createElement("tr");cell(tr,"No audit events recorded.");body.append(tr)}}catch(e){say(e.message,true);const tr=document.createElement("tr");cell(tr,"Could not load audit history.");body.append(tr)}}
$("#admin-login")?.addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,b=form.querySelector("button");b.disabled=true;try{const r=await call("login",Object.fromEntries(new FormData(form)));if(r.requires_mfa){form.hidden=true;$("#admin-mfa-login").hidden=false;say("Password accepted. Complete the second verification step.")}else location.href="/admin-dashboard.html"}catch(err){say(err.message,true)}finally{b.disabled=false}});
$("#admin-mfa-login")?.addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,b=form.querySelector("button");b.disabled=true;try{await call("mfa/verify",Object.fromEntries(new FormData(form)));location.href="/admin-dashboard.html"}catch(err){say(err.message,true)}finally{b.disabled=false}});
$("#admin-bootstrap")?.addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget;const b=form.querySelector("button");b.disabled=true;try{const r=await call("bootstrap",Object.fromEntries(new FormData(form)));say(r.message);form.reset()}catch(err){say(err.message,true)}finally{b.disabled=false}});
if(["/admin-dashboard.html","/admin-dashboard"].includes(location.pathname)){(async()=>{try{const d=await call("me");if(!d?.admin)throw Error("Administrator sign-in required.");$("#admin-identity").textContent=d.admin.full_name+" · "+d.admin.role;document.documentElement.style.visibility="visible";if(d.admin.role==="support"){document.querySelectorAll('[data-tab="orders"],[data-tab="trials"],[data-tab="payments"],[data-tab="customers"],[data-tab="audit"]').forEach(x=>x.hidden=true);$("#orders-view").hidden=true;$("#trials-view").hidden=true;$("#customers-view").hidden=true;$("#audit-view").hidden=true;$("#mfa-view").hidden=false;document.querySelector('[data-tab="mfa"]').classList.add("active");say("Support access is limited. Customer accounts, hosting orders, and audit history are restricted until support-specific tools are available.");await loadMfaStatus()}else{await Promise.all([loadOrders(),loadTrials(),loadCustomers()])}}catch(e){location.replace("/admin.html")}})()}
$("#refresh-payments")?.addEventListener("click",loadPayments);
$("#admin-logout")?.addEventListener("click",async()=>{const b=$("#admin-logout");b.disabled=true;document.documentElement.style.visibility="hidden";try{await call("logout",{})}catch(e){}finally{location.replace("/admin.html")}});
document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll("[data-tab]").forEach(x=>x.classList.toggle("active",x===b));$("#orders-view").hidden=b.dataset.tab!=="orders";$("#customers-view").hidden=b.dataset.tab!=="customers";$("#trials-view").hidden=b.dataset.tab!=="trials";$("#payments-view").hidden=b.dataset.tab!=="payments";$("#audit-view").hidden=b.dataset.tab!=="audit";$("#mfa-view").hidden=b.dataset.tab!=="mfa";if(b.dataset.tab==="trials")loadTrials();if(b.dataset.tab==="payments")loadPayments();if(b.dataset.tab==="audit")loadAudit();if(b.dataset.tab==="mfa")loadMfaStatus()}));
$("#cashfree-test-subscription")?.addEventListener("click",async()=>{const b=$("#cashfree-test-subscription"),out=$("#cashfree-plan-result");if(!confirm("Create or verify the fixed RaynHost sandbox test subscription linked to the existing ₹1/month plan? It uses Cashfree sample customer details. This does not open checkout, authorize a mandate, or take a payment."))return;b.disabled=true;out.textContent="Verifying the existing plan and checking the fixed test subscription…";try{const d=await call("cashfree/test-subscription",{});const s=d.subscription||{};out.textContent=(d.already_exists?"Existing test subscription found. ":"")+ "Plan: "+(s.plan_id||"—")+" · "+(s.plan_currency||"INR")+" "+(s.plan_recurring_amount??1)+" / month · Subscription: "+(s.subscription_id||"—")+" · Status: "+(s.subscription_status||"unknown")+". Checkout was not opened.";say(d.message||"Cashfree sandbox subscription test completed.")}catch(e){out.textContent=e.message;say(e.message,true)}finally{b.disabled=false}});
$("#cashfree-test-checkout-redirect")?.addEventListener("click",async()=>{
 const b=$("#cashfree-test-checkout-redirect"),out=$("#cashfree-checkout-redirect-result");
 if(!confirm("Open the Cashfree SANDBOX subscription authorization page for one dedicated ₹1/month test subscription? STOP as soon as the Cashfree page loads. Do NOT select a payment method, enter bank/card details, simulate a payment, or authorize a mandate. No payment should be taken."))return;
 b.disabled=true;out.textContent="Creating the one-time sandbox session and preparing Cashfree checkout…";
 try{
  if(typeof window.Cashfree!=="function")throw Error("Cashfree checkout SDK did not load. Refresh the preview dashboard and try again.");
  const d=await call("cashfree/test-checkout-redirect",{});
  if(!d.subscription_session_id||d.result!=="session_ready")throw Error(d.message||"Cashfree did not return a valid subscription checkout session.");
  const cashfree=window.Cashfree({mode:"sandbox"});
  out.textContent="Session created. Redirecting to Cashfree sandbox now. Stop before authorization.";
  await cashfree.subscriptionsCheckout({subsSessionId:d.subscription_session_id,redirectTarget:"_self"});
  out.textContent="Cashfree checkout launch was requested. If the page did not navigate, do not retry; inspect the Cashfree Subscriptions list and report what appeared.";
 }catch(e){out.textContent=e.message;say(e.message,true);b.disabled=false}
});
$("#cashfree-test-checkout-session")?.addEventListener("click",async()=>{
 const b=$("#cashfree-test-checkout-session"),out=$("#cashfree-checkout-session-result");
 if(!confirm("Generate a hosted checkout session for one dedicated ₹1/month Cashfree sandbox test subscription? This creates one additional sandbox subscription record. The session ID will remain server-side; checkout will not open, and no mandate or payment will be authorized."))return;
 b.disabled=true;out.textContent="Verifying the ₹1/month plan and requesting a hosted checkout session…";
 try{
  const d=await call("cashfree/test-checkout-session",{});
  out.textContent=d.message||"Cashfree checkout-session test completed.";
  say(out.textContent,!d.session_created);
 }catch(e){out.textContent=e.message;say(e.message,true)}
 finally{b.disabled=false}
});

$("#cashfree-charge-test-form")?.addEventListener("submit",async event=>{
 event.preventDefault();
 const button=$("#cashfree-create-charge"),out=$("#cashfree-charge-create-result"),subscriptionId=$("#cashfree-charge-subscription-id").value.trim();
 if(!confirm("Raise a ₹1 CHARGE against this ACTIVE Cashfree SANDBOX On Demand subscription? This creates a sandbox charge request only; no production payment is possible from this preview tool. Continue?"))return;
 button.disabled=true;out.textContent="Verifying sandbox subscription authorization and raising the ₹1 charge…";
 try{
  const result=await call("cashfree/test-charge",{subscription_id:subscriptionId});
  if(result.subscription_id!==subscriptionId||!result.payment_id)throw Error("Safety check failed: Cashfree response did not match the selected subscription.");
  $("#cashfree-charge-payment-id").value=result.payment_id;
  out.textContent=result.message+" Payment ID: "+result.payment_id+" · Status: "+result.payment_status+".";
  say(out.textContent);
 }catch(error){out.textContent=error.message;say(error.message,true)}
 finally{button.disabled=false}
});
$("#cashfree-simulate-charge")?.addEventListener("click",async()=>{
 const button=$("#cashfree-simulate-charge"),out=$("#cashfree-charge-simulate-result"),subscriptionId=$("#cashfree-charge-subscription-id").value.trim(),paymentId=$("#cashfree-charge-payment-id").value.trim(),outcome=$("#cashfree-charge-outcome").value;
 if(!subscriptionId||!paymentId){out.textContent="Enter the subscription ID and create a charge first.";return}
 if(!confirm("Ask Cashfree SANDBOX to simulate "+outcome.toUpperCase()+" for this exact ₹1 subscription payment? Cashfree must report PENDING first. This affects only the sandbox payment, not customer trials or invoices."))return;
 button.disabled=true;out.textContent="Verifying that the Cashfree subscription payment is PENDING…";
 try{
  const result=await call("cashfree/test-charge-simulate",{subscription_id:subscriptionId,payment_id:paymentId,outcome});
  if(result.subscription_id!==subscriptionId||result.payment_id!==paymentId||result.payment_status!==outcome.toUpperCase())throw Error("Safety check failed: simulation response did not match the selected payment.");
  out.textContent=result.message+(result.simulation_id?" Simulation ID: "+result.simulation_id+".":"");
  say(out.textContent);
 }catch(error){out.textContent=error.message;say(error.message,true)}
 finally{button.disabled=false}
});
$("#trial-simulator-form")?.addEventListener("submit",async event=>{event.preventDefault();const form=event.currentTarget,button=$("#trial-simulator-run"),status=$("#trial-simulator-status"),select=$("#trial-simulator-enrollment"),outcomeSelect=$("#trial-simulator-outcome");const enrollmentId=select?.value||"",outcome=outcomeSelect?.value||"",selectedLabel=select?.selectedOptions?.[0]?.textContent||"Selected enrollment";if(!enrollmentId){status.textContent="Select a pending enrollment first.";return}const outcomeLabel=outcomeSelect?.selectedOptions?.[0]?.textContent||outcome;if(!confirm("Target: "+selectedLabel+"\nResult: "+outcomeLabel+"\n\nOnly this enrollment will be processed. Continue?"))return;button.disabled=true;select.disabled=true;outcomeSelect.disabled=true;status.textContent="Running preview-only simulation for "+selectedLabel+"…";try{const result=await call("trials/simulate",{enrollment_id:enrollmentId,outcome});if(result.enrollment_id&&result.enrollment_id!==enrollmentId)throw Error("Safety check: server response enrollment did not match the selected enrollment. Stop and inspect audit history.");status.textContent=(result.slot_number?"Slot "+String(result.slot_number).padStart(2,"0")+": ":"")+result.message;say(status.textContent);await Promise.all([loadTrials(enrollmentId),loadAudit()])}catch(error){status.textContent=error.message;say(error.message,true)}finally{select.disabled=false;outcomeSelect.disabled=false;button.disabled=false}});
$("#trial-webhook-simulator-run")?.addEventListener("click",async()=>{const button=$("#trial-webhook-simulator-run"),select=$("#trial-simulator-enrollment"),status=$("#trial-webhook-simulator-status"),enrollmentId=select?.value||"",label=select?.selectedOptions?.[0]?.textContent||"Selected enrollment";if(!enrollmentId){status.textContent="Select a pending enrollment first.";return}if(!confirm("Run the signed preview webhook pipeline test for "+label+"? This will mark that pending preview enrollment trialing for 14 days. It creates no Cashfree mandate or payment."))return;button.disabled=true;select.disabled=true;status.textContent="Signing synthetic event and testing webhook processing…";try{const result=await call("trials/webhook-simulate",{enrollment_id:enrollmentId});if(result.enrollment_id!==enrollmentId)throw Error("Safety check failed: returned enrollment did not match the selected enrollment.");const checks=result.checks||{};status.textContent=result.message+" Checks: signature "+(checks.signature_verified?"passed":"failed")+", enrollment match "+(checks.customer_enrollment_matched?"passed":"failed")+", trial activation "+(checks.trial_activated?"passed":"failed")+", duplicate protection "+(checks.duplicate_delivery_blocked?"passed":"failed")+".";say(status.textContent,!Object.values(checks).every(Boolean));await Promise.all([loadTrials(enrollmentId),loadAudit()])}catch(error){status.textContent=error.message;say(error.message,true)}finally{select.disabled=false;button.disabled=false}});
$("#trial-webhook-failure-simulator-run")?.addEventListener("click",async()=>{const button=$("#trial-webhook-failure-simulator-run"),select=$("#trial-simulator-enrollment"),status=$("#trial-webhook-failure-simulator-status"),enrollmentId=select?.value||"",label=select?.selectedOptions?.[0]?.textContent||"Selected enrollment";if(!enrollmentId){status.textContent="Select a pending Cashfree enrollment first.";return}if(!confirm("Send a synthetic signed FAILURE webhook through the real preview handler for "+label+"? This will mark only this preview reservation payment_failed and release its slot. It will not start a trial, contact Cashfree, create a mandate, or take a payment."))return;button.disabled=true;select.disabled=true;status.textContent="Signing synthetic FAILURE event and testing webhook processing…";try{const result=await call("trials/webhook-failure-simulate",{enrollment_id:enrollmentId});if(result.enrollment_id!==enrollmentId)throw Error("Safety check failed: returned enrollment did not match the selected enrollment.");const checks=result.checks||{};status.textContent=result.message+" Checks: signature "+(checks.signature_verified?"passed":"failed")+", enrollment match "+(checks.enrollment_matched?"passed":"failed")+", failure status "+(checks.failed_status_set?"passed":"failed")+", no trial activation "+(checks.trial_not_started?"passed":"failed")+", slot release "+(checks.slot_released?"passed":"failed")+", duplicate protection "+(checks.duplicate_delivery_blocked?"passed":"failed")+".";say(status.textContent,!Object.values(checks).every(Boolean));await Promise.all([loadTrials(),loadAudit()])}catch(error){status.textContent=error.message;say(error.message,true)}finally{select.disabled=false;button.disabled=false}});
$("#trial-webhook-pending-simulator-run")?.addEventListener("click",async()=>{const button=$("#trial-webhook-pending-simulator-run"),select=$("#trial-simulator-enrollment"),status=$("#trial-webhook-pending-simulator-status"),enrollmentId=select?.value||"",label=select?.selectedOptions?.[0]?.textContent||"Selected enrollment";if(!enrollmentId){status.textContent="Select a pending Cashfree enrollment first.";return}if(!confirm("Send a synthetic signed PENDING webhook through the real preview handler for "+label+"? This must leave the reservation pending and must not start a trial."))return;button.disabled=true;select.disabled=true;status.textContent="Signing synthetic PENDING event and checking that the trial remains inactive…";try{const result=await call("trials/webhook-pending-simulate",{enrollment_id:enrollmentId});if(result.enrollment_id!==enrollmentId)throw Error("Safety check failed: returned enrollment did not match the selected enrollment.");const checks=result.checks||{};status.textContent=result.message+" Checks: signature "+(checks.signature_verified?"passed":"failed")+", still pending "+(checks.enrollment_still_pending?"passed":"failed")+", no trial dates "+(checks.trial_not_started?"passed":"failed")+", ignored safely "+(checks.webhook_ignored?"passed":"failed")+", duplicate protection "+(checks.duplicate_delivery_blocked?"passed":"failed")+".";say(status.textContent,!Object.values(checks).every(Boolean));await Promise.all([loadTrials(enrollmentId),loadAudit()])}catch(error){status.textContent=error.message;say(error.message,true)}finally{select.disabled=false;button.disabled=false}});
$("#subscription-payment-webhook-test")?.addEventListener("click",async()=>{
 const button=$("#subscription-payment-webhook-test"),status=$("#subscription-payment-webhook-test-status");
 if(!confirm("Run the isolated recurring-payment webhook tests in the RaynHost preview only? This creates a temporary test customer and enrollment, sends synthetic signed SUCCESS, FAILED and CANCELLED events through the real handler, and deletes the temporary records afterward. It does not contact Cashfree, create a mandate, or create a charge."))return;
 button.disabled=true;status.textContent="Creating isolated test fixture and processing three signed webhook event types…";
 try{
  const result=await call("trials/subscription-payment-webhook-test",{});
  const checks=result.checks||{};
  const summary=Object.entries(checks).map(([name,passed])=>name.replaceAll("_"," ")+": "+(passed?"passed":"failed")).join(" · ");
  status.textContent=result.message+" "+summary+" · Provider calls: "+result.provider_calls+" · Charges created: "+result.charges_created+".";
  say(status.textContent,!Object.values(checks).every(Boolean)||!checks.fixture_cleaned);
  await loadAudit();
 }catch(error){status.textContent=error.message;say(error.message,true)}
 finally{button.disabled=false}
});
$("#refresh-orders")?.addEventListener("click",loadOrders);$("#refresh-trials")?.addEventListener("click",loadTrials);$("#refresh-customers")?.addEventListener("click",loadCustomers);

$("#refresh-audit")?.addEventListener("click",loadAudit);
 
async function submitSecurityChange(form,path,successText){const button=form.querySelector("button[type='submit']");button.disabled=true;try{const data=Object.fromEntries(new FormData(form));const result=await call(path,data);form.reset();say(result.message||successText);setTimeout(()=>location.replace("/admin.html"),1800)}catch(e){say(e.message,true)}finally{button.disabled=false}}
$("#admin-password-change")?.addEventListener("submit",e=>{e.preventDefault();submitSecurityChange(e.currentTarget,"password/change","Password changed. Sign in again.")});
$("#admin-mfa-disable")?.addEventListener("submit",e=>{e.preventDefault();if(!confirm("Disable authenticator MFA? This reduces administrator account security and signs out all sessions."))return;submitSecurityChange(e.currentTarget,"mfa/disable","MFA disabled. Sign in again.")});


async function loadMfaStatus(){try{const d=await call("mfa/status");$("#mfa-status").textContent=d.enabled?"MFA is enabled for this administrator account.":"MFA is not enabled yet.";$("#mfa-start").hidden=d.enabled;$("#security-actions").hidden=!d.enabled;$("#mfa-secret-area").hidden=true;$("#mfa-qr")?.replaceChildren()}catch(e){say(e.message,true)}}
$("#mfa-start")?.addEventListener("click",async()=>{const b=$("#mfa-start");b.disabled=true;try{const d=await call("mfa/setup",{}); $("#mfa-secret").textContent=d.secret;const qr=$("#mfa-qr");qr.replaceChildren();if(typeof QRCode!=="undefined"&&d.otpauth_uri){new QRCode(qr,{text:d.otpauth_uri,width:220,height:220,colorDark:"#000000",colorLight:"#ffffff",correctLevel:QRCode.CorrectLevel.M});}else{say("QR generator could not load. Reload this page and try again; the manual setup key remains available.",true)}$("#mfa-secret-area").hidden=false;if(typeof QRCode!=="undefined")say("Scan the QR code with your authenticator app, then enter its current six-digit code.")}catch(e){say(e.message,true)}finally{b.disabled=false}});
$("#mfa-enable")?.addEventListener("click",async()=>{const b=$("#mfa-enable");b.disabled=true;try{const d=await call("mfa/enable",{code:$("#mfa-code").value.trim()});$("#mfa-recovery-codes").textContent=d.recovery_codes.join("\\n");$("#mfa-recovery-area").hidden=false;$("#mfa-secret-area").hidden=true;$("#mfa-start").hidden=true;$("#mfa-status").textContent=d.message;$("#security-actions").hidden=true;say("MFA enabled. Save your recovery codes now. Your administrator session has been revoked; sign in again after saving the codes.")}catch(e){say(e.message,true)}finally{b.disabled=false}});

if(["/admin-dashboard.html","/admin-dashboard"].includes(location.pathname)){
 let lastAdminActivity=Date.now();
 let lastAdminHeartbeat=Date.now();
 const markAdminActivity=()=>{lastAdminActivity=Date.now()};
 ["pointerdown","keydown","touchstart","scroll"].forEach(type=>document.addEventListener(type,markAdminActivity,{passive:true}));
 setInterval(async()=>{
  if(Date.now()-lastAdminActivity>=30*60*1000){location.replace("/admin.html");return}
  if(Date.now()-lastAdminActivity<5*60*1000&&Date.now()-lastAdminHeartbeat>=5*60*1000){
   lastAdminHeartbeat=Date.now();
   try{await call("me")}catch(e){location.replace("/admin.html")}
  }
 },30*1000);
}
