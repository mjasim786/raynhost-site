function setProfileAvatar(dataUrl){
 const header=document.querySelector("#profile-avatar"),placeholder=document.querySelector("#profile-avatar-placeholder"),preview=document.querySelector("#profile-photo-preview");
 if(header){if(dataUrl){header.src=dataUrl;header.hidden=false;if(placeholder)placeholder.hidden=true}else{header.removeAttribute("src");header.hidden=true;if(placeholder)placeholder.hidden=false}}
 if(preview){if(dataUrl){preview.src=dataUrl;preview.hidden=false}else{preview.removeAttribute("src");preview.hidden=true}}
}
const authForm=document.querySelector("form[data-action]");
const authMessage=document.querySelector("#message");
const authSubmit=authForm?.querySelector("button");
function showMessage(element,text,error=false){if(!element)return;element.textContent=text;element.style.display="block";element.classList.toggle("error",error)}
async function api(path,options={}){const response=await fetch("/api/"+path,{credentials:"same-origin",...options});const data=await response.json().catch(()=>({error:"Unexpected server response"}));if(!response.ok)throw Error(data.error||"Request failed");return data}
async function post(path,data){return api(path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(data)})}
const token=new URLSearchParams(location.search).get("token");
authForm?.addEventListener("submit",async event=>{event.preventDefault();authMessage.style.display="none";authSubmit.disabled=true;try{const data=Object.fromEntries(new FormData(authForm));const action=authForm.dataset.action;if(action==="register"){data.first_name=String(data.first_name||"").trim();data.last_name=String(data.last_name||"").trim()}if(action==="reset-password")data.token=token;const result=await post(action,data);showMessage(authMessage,result.message||"Success.");if(action==="login")location.href="/portal.html"}catch(error){showMessage(authMessage,error.message,true)}finally{authSubmit.disabled=false}});
if((location.pathname==="/verify-email.html"||location.pathname==="/verify-email")&&token){post("verify-email",{token}).then(data=>showMessage(document.querySelector("#message"),data.message)).catch(error=>showMessage(document.querySelector("#message"),error.message,true))}
function money(minor,currency){const scale=currency==="JPY"?1:100;return new Intl.NumberFormat(undefined,{style:"currency",currency}).format(minor/scale)}
const currencySelect=document.querySelector("#portal-currency");
function defaultPortalCurrency(){const saved=localStorage.getItem("raynhost_currency");return ["INR","USD","EUR","GBP","AUD","CAD","SGD","JPY","CHF","NZD"].includes(saved)?saved:(Intl.DateTimeFormat().resolvedOptions().timeZone==="Asia/Kolkata"?"INR":"USD")}
let portalCurrency=defaultPortalCurrency(),portalPrices={};
if(currencySelect){currencySelect.value=portalCurrency;currencySelect.addEventListener("change",()=>{portalCurrency=currencySelect.value;localStorage.setItem("raynhost_currency",portalCurrency);loadDashboard()})}
function updateTrialPriceOptions(){const cycle=document.querySelector("#trial-cycle"),price=portalPrices.starter;if(!cycle||!price)return;cycle.querySelector('[value="monthly"]').textContent="Monthly — "+money(price,portalCurrency)+"/month after 14 days";cycle.querySelector('[value="annual"]').textContent="Yearly — "+money(price*10,portalCurrency)+"/year after 14 days"}
function updateOrderPriceOptions(){const planId=document.querySelector("#order-plan")?.value,price=portalPrices[planId],cycle=document.querySelector("#billing-cycle");if(!cycle||!price)return;cycle.querySelector('[value="monthly"]').textContent="Monthly — "+money(price,portalCurrency)+"/month";cycle.querySelector('[value="annual"]').textContent="Annual — "+money(price*10,portalCurrency)+"/year (10 months price)"}
document.querySelector("#order-plan")?.addEventListener("change",updateOrderPriceOptions);
function make(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node}
async function loadTrialStatus(){
 const section=document.querySelector("#starter-trial-section"),form=document.querySelector("#trial-form"),status=document.querySelector("#trial-status");if(!section||!form||!status)return;
 const button=form.querySelector("#trial-submit"),defaultButtonLabel="Reserve my launch offer place",guidance=document.querySelector("#trial-guidance");
 const setFormState=(disabled,label)=>{form.querySelectorAll("select,input,button").forEach(x=>x.disabled=disabled);if(button)button.textContent=label};
 try{
  let data=await api("trials/me"),e=data.enrollment;
  const returnState=new URLSearchParams(location.search).get("cashfree_return");
  let returnMessage="";
  if(returnState){
   try{
    const verification=await api("trials/cashfree-status");
    data=await api("trials/me");e=data.enrollment;
    if(verification.status==="ACTIVE"&&verification.trial_status==="trialing")returnMessage="Cashfree authorization verified. Your 14-day trial is now active.";
    else if(["FAILURE","FAILED"].includes(verification.status))returnMessage="Cashfree reports an unsuccessful authorization. Your trial has not started.";
    else returnMessage="Cashfree authorization status: "+verification.status+". Your trial has not started; RaynHost is waiting for confirmed authorization.";
   }catch(error){returnMessage="Cashfree returned you to RaynHost, but authorization could not be verified yet. Your trial has not started. Please refresh shortly."}
   history.replaceState({},document.title,location.pathname);
  }
  const cancelButton=document.querySelector("#trial-cancel-button");
  if(!e){if(cancelButton)cancelButton.hidden=true;setFormState(false,defaultButtonLabel);if(guidance)guidance.textContent="Reserve a launch place to begin. A reservation lasts 30 minutes while you complete the required payment authorization. No trial starts and no payment is taken at reservation.";status.textContent="Offer availability is limited to 25 clients. No trial request is currently recorded.";return}
  const trialWasCancelled=e.status==="cancelled"&&e.trial_starts_at!==null;
  const locked=["pending_authorization","authorized","trialing","active","trial_expired"].includes(e.status)||trialWasCancelled;
  const pendingFields=form.querySelectorAll(":scope > label, :scope > select, :scope > button, :scope > p.small:not(#trial-status):not(#trial-guidance)");
  pendingFields.forEach(node=>node.hidden=e.status==="pending_authorization"||trialWasCancelled);
  if(cancelButton){cancelButton.hidden=!["pending_authorization","trialing"].includes(e.status);cancelButton.textContent=e.status==="trialing"?"Cancel trial and stop subscription":"Cancel reservation";}
  status.classList.toggle("trial-pending-highlight",e.status==="pending_authorization");
  const contactSection=document.querySelector("#trial-contact-section"),contactInput=document.querySelector("#trial-phone"),contactButton=document.querySelector("#trial-contact-submit");
  if(contactSection){contactSection.hidden=!(e.status==="pending_authorization"&&e.currency==="INR"&&!e.customer_phone);}
  if(contactInput&&e.customer_phone)contactInput.value=e.customer_phone;
  if(contactButton&&e.customer_phone)contactButton.textContent="Update mobile number";
  const checkoutSection=document.querySelector("#trial-checkout-section");
  if(checkoutSection)checkoutSection.hidden=!(e.status==="pending_authorization"&&e.currency==="INR"&&!!e.customer_phone);
  if(locked){
   const label=e.status==="pending_authorization"?"Reservation pending":e.status==="trialing"?"Trial active":e.status==="trial_expired"?"Trial completed":trialWasCancelled?"Trial cancelled":"Offer already in progress";
   setFormState(true,label);
  }else{
   pendingFields.forEach(node=>node.hidden=false);
   setFormState(false,e.status==="expired"||e.status==="cancelled"?"Retry launch offer reservation":defaultButtonLabel);
  }
  const amount=money(e.amount_minor,e.currency);
  if(guidance){
   if(e.status==="pending_authorization")guidance.textContent="Your launch place is temporarily reserved for 30 minutes. Complete Cashfree authorization to activate the 14-day trial. No trial starts and no payment is taken until authorization is verified.";
   else if(e.status==="trialing")guidance.textContent="Cashfree authorization is complete and your 14-day Starter trial is active. No automatic post-trial charge is enabled in this preview workflow.";
   else if(e.status==="trial_expired")guidance.textContent="Your launch trial has ended. No automatic payment was taken; contact RaynHost if you would like to arrange a paid hosting plan.";
   else if(trialWasCancelled)guidance.textContent="Your trial and associated subscription cancellation have been recorded. No further RaynHost charges will be initiated.";
   else if(e.status==="cancelled"||e.status==="expired"||e.status==="payment_failed")guidance.textContent="This reservation did not start a trial and no payment was taken. You may try again if launch places remain.";
   else if(e.status==="authorized"||e.status==="active")guidance.textContent="Your payment authorization is recorded. Check the status below for the latest hosting or trial details.";
   else guidance.textContent="Your launch offer is being processed. Check the status below for updates.";
  }
  if(e.status==="pending_authorization"){
   status.textContent="Your reservation "+String(e.id||"").slice(0,8).toUpperCase()+" is pending and we will update you shortly.";
  }else if(e.status==="trialing"){
   status.textContent="Your 14-day trial is active until "+new Date(e.trial_ends_at*1000).toLocaleString()+". Selected billing: "+amount+" / "+e.billing_cycle+".";
  }else if(e.status==="trial_expired"){
   status.textContent="Your 14-day launch trial has ended. Automatic charging is not enabled. Your launch offer has been used; please contact RaynHost to discuss hosting options.";
  }else if(e.status==="cancelled"&&trialWasCancelled){
   status.textContent="Your 14-day launch trial was cancelled. This account cannot reserve another free launch trial. No further RaynHost charges will be initiated.";
  }else if(e.status==="expired"||e.status==="cancelled"||e.status==="payment_failed"){
   status.textContent=e.status==="payment_failed"?"Cashfree authorization was unsuccessful. Your trial has not started and no payment was taken. You may reserve again if a launch place is available.":"Your previous launch-trial reservation has "+e.status+". You may submit a new request if launch places remain. No trial was started and no payment was taken.";
  }else if(e.status==="authorized"){
   status.textContent="Your payment authorization is recorded. Your trial activation is being processed. Selected billing: "+amount+" / "+e.billing_cycle+".";
  }else if(e.status==="active"){
   status.textContent="Your Starter hosting subscription is active. Selected billing: "+amount+" / "+e.billing_cycle+".";
  }else{
   status.textContent="Your launch-trial request status: "+e.status.replaceAll("_"," ")+". Please contact support for assistance.";
  }
  if(returnMessage)status.textContent=returnMessage;
 }catch(error){setFormState(false,defaultButtonLabel);status.textContent="We couldn't load your launch-trial status: "+error.message+". Please refresh and try again."}
}
document.querySelector("#trial-cancel-button")?.addEventListener("click",async()=>{
 const button=document.querySelector("#trial-cancel-button"),status=document.querySelector("#trial-status");
 if(!button||button.disabled)return;
 const active=button.textContent.includes("trial");
 if(!confirm(active?"Cancel your 14-day trial now and request cancellation of its Cashfree subscription? This ends the trial immediately.":"Cancel your pending launch-trial reservation and its Cashfree subscription, if one exists?"))return;
 button.disabled=true;button.textContent="Cancelling…";status.textContent="Verifying cancellation with RaynHost and Cashfree…";
 try{const result=await post("trials/cancel",{});status.textContent=result.message||"Your trial reservation was cancelled.";await loadTrialStatus()}
 catch(error){status.textContent=error.message;button.disabled=false;button.textContent=active?"Cancel trial and stop subscription":"Cancel reservation"}
});
document.querySelector("#trial-contact-form")?.addEventListener("submit",async event=>{
 event.preventDefault();const form=event.currentTarget,button=form.querySelector("#trial-contact-submit"),status=document.querySelector("#trial-contact-status");
 if(button.disabled)return;button.disabled=true;button.textContent="Saving…";status.textContent="Saving your mobile number…";
 try{const result=await post("trials/contact",{phone:new FormData(form).get("phone")});status.textContent=result.message||"Mobile number saved.";await loadTrialStatus()}
 catch(error){status.textContent=error.message;button.disabled=false;button.textContent="Save mobile number"}
});
document.querySelector("#trial-checkout-button")?.addEventListener("click",async()=>{
 const button=document.querySelector("#trial-checkout-button"),status=document.querySelector("#trial-checkout-status");
 if(!button||button.disabled)return;button.disabled=true;button.textContent="Preparing secure checkout…";status.textContent="Creating your Cashfree Test authorization session…";
 try{
  const result=await post("trials/cashfree-checkout",{});
  if(result.environment!=="sandbox"||!result.subscription_session_id)throw Error("Cashfree did not return a valid Test checkout session.");
  if(typeof window.Cashfree!=="function")throw Error("Cashfree Checkout SDK did not load. Refresh and try again.");
  const cashfree=window.Cashfree({mode:"sandbox"});
  status.textContent="Opening Cashfree's secure authorization page…";
  console.info("[RaynHost Cashfree] Starting hosted checkout.",{environment:result.environment,reused:!!result.reused});
  const checkoutResult=await cashfree.subscriptionsCheckout({subsSessionId:result.subscription_session_id,redirectTarget:"_self"});
  if(checkoutResult&&checkoutResult.error){
   const detail=String(checkoutResult.error.message||checkoutResult.error.code||"Cashfree returned a checkout error.");
   console.error("[RaynHost Cashfree] Checkout returned an error.",{message:detail,code:checkoutResult.error.code||null});
   status.textContent="Cashfree could not open the authorization page: "+detail;
   button.disabled=false;button.textContent="Continue to secure Cashfree authorization";
  }else{
   const resultKeys=checkoutResult&&typeof checkoutResult==="object"?Object.keys(checkoutResult):[];
   const redirectValue=checkoutResult&&checkoutResult.redirect;
   console.info("[RaynHost Cashfree] Checkout call resolved.",{resultType:typeof checkoutResult,resultKeys,hasRedirect:!!redirectValue,redirectType:typeof redirectValue,hasError:!!(checkoutResult&&checkoutResult.error)});
   status.textContent=redirectValue?"Cashfree returned a redirect instruction, but the browser has not navigated yet.":"Cashfree's SDK call completed without an error response. The authorization page has not been confirmed as opened.";
  }
 }catch(error){
  const detail=String(error&&error.message||"Unexpected checkout error");
  console.error("[RaynHost Cashfree] Checkout launch failed.",{name:error&&error.name||"Error",message:detail,code:error&&error.code||null});
  status.textContent="Cashfree checkout could not be opened: "+detail;
  button.disabled=false;button.textContent="Continue to secure Cashfree authorization";
 }
});
document.querySelector("#trial-form")?.addEventListener("submit",async event=>{
 event.preventDefault();const form=event.currentTarget,button=form.querySelector("#trial-submit"),status=document.querySelector("#trial-status");
 if(button?.disabled)return;
 const cycle=new FormData(form).get("billing_cycle");if(button){button.disabled=true;button.textContent="Submitting request…"}status.textContent="Submitting your trial request…";
 try{const result=await post("trials/enroll",{plan_id:"starter",billing_cycle:cycle,currency:portalCurrency,consent:document.querySelector("#trial-consent").checked});status.textContent=result.message||"Trial request submitted.";await loadTrialStatus()}
 catch(error){status.textContent=error.message;if(button){button.disabled=false;button.textContent="Reserve my launch offer place"}}
});
async function loadDashboard(){
 const message=document.querySelector("#dashboard-message");
 let customer;
 try{
  const meData=await api("me");customer=meData.customer;
  document.querySelector("#welcome").textContent="Welcome, "+customer.name;
  document.querySelector("#email").textContent=customer.email;
  const nameParts=String(customer.name||"").trim().split(/\s+/).filter(Boolean);
  const firstName=document.querySelector("#profile-first-name"),lastName=document.querySelector("#profile-last-name");
  if(firstName)firstName.value=nameParts.shift()||"";
  if(lastName)lastName.value=nameParts.join(" ");
  setProfileAvatar(customer.avatar||null);
 }catch(error){
  if(error.message.toLowerCase().includes("sign in")||error.message==="Not signed in"){location.href="/login.html";return}
  showMessage(message,error.message,true);return;
 }
 try{
  const planData=await api("plans?currency="+encodeURIComponent(portalCurrency));portalPrices=Object.fromEntries((planData.plans||[]).map(plan=>[plan.id,plan.monthly_amount]));updateTrialPriceOptions();renderPlans(planData.plans||[]);updateOrderPriceOptions();
 }catch(error){
  document.querySelector("#plans").replaceChildren(make("p","","Hosting plans could not be loaded. Please refresh the page or try again later."));
  showMessage(message,"Plans: "+error.message,true);
 }
 try{
  const [orderData,invoiceData]=await Promise.all([api("orders"),api("invoices")]);
  renderOrders(orderData.orders||[],invoiceData.invoices||[],customer);
 }catch(error){
  document.querySelector("#orders").replaceChildren(make("p","","Your orders or invoices are temporarily unavailable."));
  showMessage(message,"Orders and invoices: "+error.message,true);
 }
 await loadSubscriptionPayments();
}
async function loadSubscriptionPayments(){
 const root=document.querySelector("#subscription-payments");if(!root)return;
 try{const data=await api("subscription-payments");renderSubscriptionPayments(data.payments||[])}
 catch(error){root.replaceChildren(make("p","","Your recurring payment history is temporarily unavailable. Please refresh the page."))}
}
function renderSubscriptionPayments(payments){
 const root=document.querySelector("#subscription-payments");if(!root)return;root.replaceChildren();
 if(!payments.length){root.append(make("p","","No recurring subscription payments have been recorded for your account yet."));return}
 for(const payment of payments){
  const card=make("article","order-card"),head=make("div","order-card-head");
  const eventLabel=payment.event_type==="SUBSCRIPTION_PAYMENT_SUCCESS"?"Subscription payment successful":payment.event_type==="SUBSCRIPTION_PAYMENT_FAILED"?"Subscription payment failed":"Subscription payment cancelled";
  head.append(make("h3","",eventLabel),make("span","order-status",String(payment.status||"unknown").replaceAll("_"," ")));
  card.append(head);
  const planName=payment.plan_id==="starter"?"Starter Local":payment.plan_id==="business"?"Business WordPress":payment.plan_id==="managed"?"Managed Care + Hosting":"WordPress Hosting";
  card.append(make("p","",planName+" · "+String(payment.billing_cycle||"").replaceAll("_"," ")));
  card.append(make("p","",money(payment.amount_minor,payment.currency)));
  const received=payment.received_at?new Date(payment.received_at*1000).toLocaleString():"Not available";
  card.append(make("p","small","Received "+received));
  if(payment.schedule_date)card.append(make("p","small","Scheduled date: "+payment.schedule_date));
  if(Number(payment.retry_attempts)>0)card.append(make("p","small","Retry attempts: "+payment.retry_attempts));
  if(payment.failure_reason)card.append(make("p","small","Reason: "+payment.failure_reason));
  root.append(card);
 }
}
function renderPlans(plans){const grid=document.querySelector("#plans"),select=document.querySelector("#order-plan");grid.replaceChildren();select.replaceChildren();for(const plan of plans){const option=make("option","",plan.name+" — "+money(plan.monthly_amount,plan.currency)+"/month");option.value=plan.id;select.append(option);const card=make("article","plan-card"+(plan.featured?" featured":""));if(plan.featured)card.append(make("span","plan-badge","Most popular"));card.append(make("h3","",plan.name),make("p","plan-description",plan.description),make("p","plan-price",money(plan.monthly_amount,plan.currency)),make("span","small","per month · annual billing is 10× monthly"));const list=make("ul","plan-features");for(const feature of plan.features||[])list.append(make("li","",feature));card.append(list);const choose=make("button","plan-select","Choose this plan");choose.type="button";choose.addEventListener("click",()=>{select.value=plan.id;document.querySelector("#order-form").scrollIntoView({behavior:"smooth",block:"center"})});card.append(choose);grid.append(card)}}
function renderOrders(orders,invoices,customer){
 const root=document.querySelector("#orders");root.replaceChildren();
 if(!orders.length){root.append(make("p","","You have not submitted any hosting orders yet."));return}
 const invoiceByOrder=new Map(invoices.map(invoice=>[invoice.order_id,invoice]));
 for(const order of orders){
  const card=make("article","order-card"),head=make("div","order-card-head");
  head.append(make("h3","",order.plan_name_snapshot),make("span","order-status",order.status.replaceAll("_"," ")));
  card.append(head,make("p","",order.domain_name||"Domain not provided"),make("p","small",order.billing_cycle+" · "+money(order.amount_minor,order.currency)+" · "+new Date(order.created_at*1000).toLocaleDateString()));
  const invoice=invoiceByOrder.get(order.id);
  if(invoice){
   const panel=make("div","invoice-summary");
   panel.append(make("h4","","Invoice "+invoice.invoice_number),make("p","",money(invoice.amount_minor,invoice.currency)+" · "+invoice.status.replaceAll("_"," ")),make("p","small","Issued "+new Date(invoice.issued_at*1000).toLocaleDateString()),make("p","small","Billing: "+invoice.billing_name+" · "+invoice.billing_email+" · "+invoice.country_code));const download=make("a","invoice-download","Download PDF");download.href="/api/invoices/"+encodeURIComponent(invoice.id)+"/pdf";download.setAttribute("download","RaynHost-"+invoice.invoice_number+".pdf");panel.append(download);
   card.append(panel);
  }else if(order.status==="awaiting_payment"){
   const form=make("form","invoice-form"),heading=make("h4","","Create your invoice");
   form.append(heading,make("p","small","Enter the billing details to issue an invoice for this order. Creating an invoice does not take payment or activate hosting."));
   const fields=[
    {name:"billing_name",label:"Billing name",value:customer.name,required:true,max:120},
    {name:"billing_email",label:"Billing email",value:customer.email,required:true,type:"email",max:254},
    {name:"country_code",label:"Country code (2 letters)",value:"IN",required:true,max:2},
    {name:"address_line1",label:"Address line 1",value:"",max:180},
    {name:"address_line2",label:"Address line 2",value:"",max:180},
    {name:"city",label:"City",value:"",max:100},
    {name:"state_region",label:"State / region",value:"",max:100},
    {name:"postal_code",label:"Postal code",value:"",max:24}
   ];
   for(const field of fields){
    const label=make("label","",field.label),input=make("input","");
    input.name=field.name;input.value=field.value;input.maxLength=field.max;input.required=!!field.required;input.autocomplete=field.name==="billing_email"?"email":"off";
    if(field.type)input.type=field.type;
    if(field.name==="country_code"){input.pattern="[A-Za-z]{2}";input.title="Enter the two-letter country code, such as IN or US."}
    label.append(input);form.append(label);
   }
   const taxDetails=make("details","invoice-tax-details"),taxSummary=make("summary","","Business tax details (optional)");
   taxDetails.append(taxSummary,make("p","small","You can leave this section closed and create your invoice without a GSTIN, VAT number, or other tax ID."));
   const taxLabel=make("label","","Tax ID type"),taxSelect=make("select","");
   taxSelect.name="tax_id_type";
   for(const [value,label] of [["","No tax ID"],["gstin","GSTIN"],["vat","VAT"],["other","Other"]]){const option=make("option","",label);option.value=value;taxSelect.append(option)}
   taxLabel.append(taxSelect);taxDetails.append(taxLabel);
   const taxIdLabel=make("label","","Tax number"),taxIdInput=make("input","");
   taxIdInput.name="tax_id";taxIdInput.maxLength=64;taxIdInput.placeholder="Only enter this if you have one";taxIdLabel.append(taxIdInput);taxDetails.append(taxIdLabel);form.append(taxDetails);
   const submit=make("button","","Create invoice");submit.type="submit";form.append(submit);
   form.addEventListener("submit",async event=>{
    event.preventDefault();submit.disabled=true;
    const data=Object.fromEntries(new FormData(form));data.order_id=order.id;data.country_code=String(data.country_code||"").trim().toUpperCase();data.tax_id_type=String(data.tax_id_type||"").trim();data.tax_id=String(data.tax_id||"").trim();const hasTaxType=!!data.tax_id_type,hasTaxId=!!data.tax_id;if(hasTaxType!==hasTaxId){showMessage(document.querySelector("#dashboard-message"),"Enter both the tax ID type and tax ID, or leave both blank.",true);submit.disabled=false;return}
    try{const result=await post("invoices",data);showMessage(document.querySelector("#dashboard-message"),result.message||"Invoice created.");await loadDashboard()}
    catch(error){showMessage(document.querySelector("#dashboard-message"),error.message,true);submit.disabled=false}
   });
   card.append(form);
  }
  root.append(card);
 }
}
const orderForm=document.querySelector("#order-form");
orderForm?.addEventListener("submit",async event=>{event.preventDefault();const button=document.querySelector("#submit-order"),message=document.querySelector("#dashboard-message");button.disabled=true;message.style.display="none";try{const form=new FormData(orderForm);const result=await post("orders",{plan_id:form.get("plan_id"),billing_cycle:form.get("billing_cycle"),domain_name:form.get("domain_name"),migration_required:form.get("migration_required")==="yes",customer_notes:form.get("customer_notes"),currency:portalCurrency});showMessage(message,result.message);orderForm.reset();await loadDashboard()}catch(error){showMessage(message,error.message,true)}finally{button.disabled=false}});
const profileForm=document.querySelector("#profile-form");
profileForm?.addEventListener("submit",async event=>{
 event.preventDefault();
 const button=profileForm.querySelector("#save-profile"),status=document.querySelector("#profile-status");
 const firstInput=profileForm.querySelector("#profile-first-name"),lastInput=profileForm.querySelector("#profile-last-name");
 if(button.disabled)return;
 button.disabled=true;button.textContent="Saving…";status.textContent="Updating your profile name…";status.classList.remove("error");
 try{
  const result=await post("profile/name",{first_name:firstInput.value,last_name:lastInput.value});
  const parts=String(result.customer.name||"").trim().split(/\s+/);
  firstInput.value=parts.shift()||"";lastInput.value=parts.join(" ");
  const welcome=document.querySelector("#welcome");if(welcome)welcome.textContent="Welcome, "+result.customer.name;
  status.textContent=result.message||"Profile name updated.";
 }catch(error){status.textContent=error.message;status.classList.add("error");}
 finally{button.disabled=false;button.textContent="Save profile name";}
});
const photoInput=document.querySelector("#profile-photo"),photoButton=document.querySelector("#save-profile-photo");
photoButton?.addEventListener("click",async()=>{
 const status=document.querySelector("#profile-photo-status"),file=photoInput?.files?.[0];
 if(!file){status.textContent="Choose a photo first.";return}
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)){status.textContent="Choose a JPG, PNG or WebP image.";status.classList.add("error");return}
 if(file.size>8*1024*1024){status.textContent="Choose an image smaller than 8 MB.";status.classList.add("error");return}
 photoButton.disabled=true;photoButton.textContent="Preparing…";status.textContent="Resizing your photo securely in this browser.";
 try{
  const bitmap=await createImageBitmap(file),scale=Math.min(1,512/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext("2d");ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  let blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",0.82));
  if(!blob||blob.size>220000)blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.68));
  if(!blob||blob.size>220000)throw Error("This photo cannot be compressed below 220 KB. Please choose another image.");
  const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error("Could not read the selected photo."));reader.readAsDataURL(blob)});
  const result=await post("profile/avatar",{data_url:dataUrl});setProfileAvatar(result.customer.avatar);photoInput.value="";status.textContent=result.message||"Profile photo updated.";
 }catch(error){status.textContent=error.message;status.classList.add("error")}
 finally{photoButton.disabled=false;photoButton.textContent="Upload profile photo"}
});
const passwordForm=document.querySelector("#password-form");
passwordForm?.addEventListener("submit",async event=>{event.preventDefault();const button=document.querySelector("#change-password"),message=document.querySelector("#dashboard-message"),form=new FormData(passwordForm),current=form.get("current_password"),next=form.get("new_password"),confirm=form.get("confirm_password");if(next!==confirm){showMessage(message,"The new passwords do not match.",true);return}button.disabled=true;message.style.display="none";try{const result=await post("password/change",{current_password:current,new_password:next});showMessage(message,result.message);passwordForm.reset();setTimeout(()=>{location.href="/login.html"},1500)}catch(error){showMessage(message,error.message,true)}finally{button.disabled=false}});
document.querySelector("#logout")?.addEventListener("click",async()=>{try{await post("logout",{})}finally{location.href="/login.html"}});
if(location.pathname==="/portal.html"||location.pathname==="/portal"){loadTrialStatus();loadDashboard();let sessionCheckInProgress=false;const checkCustomerSession=async()=>{if(sessionCheckInProgress||document.hidden)return;sessionCheckInProgress=true;try{await api("session/status")}catch(error){location.replace("/login.html")}finally{sessionCheckInProgress=false}};setInterval(checkCustomerSession,15000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkCustomerSession()});window.addEventListener("focus",checkCustomerSession);}