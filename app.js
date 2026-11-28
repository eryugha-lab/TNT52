const API = "";
const $ = (s) => document.querySelector(s);
let token = localStorage.getItem("hp_token") || "";
let currentUser = null;
let selectedPassport = null;

const icons = {Electronics:"◉",Home:"⌂",Fashion:"✧",Sports:"◎",Other:"◈"};
function authHeaders(){ return token ? {"Authorization":`Bearer ${token}`} : {}; }
async function api(path, options={}) {
  const headers = {...(options.headers||{}), ...authHeaders()};
  if(options.body) headers["Content-Type"]="application/json";
  const response = await fetch(API+path,{...options,headers});
  const data = await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.detail || "Something went wrong.");
  return data;
}
function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2600)}
function openModal(id){$("#"+id).classList.add("open")}
function closeModal(id){$("#"+id).classList.remove("open")}
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>closeModal(b.dataset.close)));
document.querySelectorAll(".modal-backdrop").forEach(m=>m.addEventListener("click",e=>{if(e.target===m)m.classList.remove("open")}));

let authMode="login";
function setAuthMode(mode){
  authMode=mode; $("#auth-title").textContent=mode==="login"?"Welcome back.":"Create your account.";
  $("#auth-sub").textContent=mode==="login"?"Sign in to continue your collection.":"Start giving your items a digital identity.";
  $("#name-field").style.display=mode==="login"?"none":"grid";
  $("#display-name").required=mode==="register";
  $("#auth-submit").innerHTML=(mode==="login"?"Sign in":"Create account")+" <span>↗</span>";
  $("#switch-copy").textContent=mode==="login"?"New here?":"Already have an account?";
  $("#switch-auth").textContent=mode==="login"?"Create an account":"Sign in";
  $("#auth-error").textContent="";
}
$("#switch-auth").addEventListener("click",()=>setAuthMode(authMode==="login"?"register":"login"));
function startCreate(){
  if(!token){setAuthMode("register");openModal("auth-modal");return}
  resetWizard();openModal("passport-modal");
}
["passport-open","hero-create","cta-create"].forEach(id=>$("#"+id).addEventListener("click",startCreate));
$("#auth-open").addEventListener("click",()=>{
  if(currentUser){token="";currentUser=null;localStorage.removeItem("hp_token");updateAuth();toast("Вы вышли из аккаунта.");}
  else{setAuthMode("login");openModal("auth-modal")}
});
$("#auth-form").addEventListener("submit",async e=>{
  e.preventDefault();$("#auth-error").textContent="";
  const payload={email:$("#email").value,password:$("#password").value};
  if(authMode==="register")payload.display_name=$("#display-name").value;
  try{
    const result=await api("/api/auth/"+(authMode==="login"?"login":"register"),{method:"POST",body:JSON.stringify(payload)});
    token=result.access_token;localStorage.setItem("hp_token",token);currentUser=result.user;updateAuth();closeModal("auth-modal");toast("You're signed in. Welcome to HomePassport!");loadMyPassports();
  }catch(err){$("#auth-error").textContent=err.message}
});
function updateAuth(){
  $("#user-label").textContent=currentUser?`Hi, ${currentUser.display_name}`:"";
  $("#auth-open").textContent=currentUser?"Выйти":"Войти";
}
async function loadSession(){
  if(!token){updateAuth();return}
  try{currentUser=await api("/api/auth/me");updateAuth();loadMyPassports()}
  catch{token="";localStorage.removeItem("hp_token");updateAuth()}
}
let wizardStep = 1;
let selectedImage = null;
function showWizardStep(step){
  wizardStep=step;
  document.querySelectorAll(".wizard-panel").forEach(p=>p.classList.toggle("active",Number(p.dataset.step)===step));
  document.querySelectorAll("[data-step-label]").forEach(el=>el.classList.toggle("active",Number(el.dataset.stepLabel)===step));
  $("#wizard-progress-fill").style.width=`${step/3*100}%`;
  if(step===3){
    const f=$("#passport-form"),nm=f.elements.name.value.trim()||"Новый товар",pr=f.elements.price.value;
    $("#wizard-summary").textContent=`${nm}${pr?` · ${Number(pr).toFixed(2)} ${f.elements.currency.value}`:" · Паспорт без публикации"}`;
  }
}
function resetWizard(){
  $("#passport-form").reset();selectedImage=null;$("#image-preview-wrap").hidden=true;
  $("#passport-error").textContent="";showWizardStep(1);
}
document.querySelectorAll("[data-next]").forEach(btn=>btn.addEventListener("click",()=>{
  if(Number(btn.dataset.next)===3&&!$("#passport-form").elements.name.reportValidity())return;
  showWizardStep(Number(btn.dataset.next));
}));
document.querySelectorAll("[data-prev]").forEach(btn=>btn.addEventListener("click",()=>showWizardStep(Number(btn.dataset.prev))));
$("#item-image").addEventListener("change",e=>{
  selectedImage=e.target.files[0]||null;
  if(!selectedImage)return;
  if(!["image/jpeg","image/png","image/webp"].includes(selectedImage.type)||selectedImage.size>5*1024*1024){
    selectedImage=null;e.target.value="";toast("Выберите JPG, PNG или WEBP до 5 МБ.");return;
  }
  $("#image-preview").src=URL.createObjectURL(selectedImage);$("#image-preview-wrap").hidden=false;
});
$("#remove-image").addEventListener("click",()=>{selectedImage=null;$("#item-image").value="";$("#image-preview-wrap").hidden=true});
$("#passport-form").addEventListener("submit",async e=>{
  e.preventDefault();$("#passport-error").textContent="";
  if(!token){setAuthMode("register");openModal("auth-modal");return}
  const form=e.target,data=Object.fromEntries(new FormData(form).entries());
  const priceText=String(data.price||"").trim();delete data.price;delete data.currency;
  try{
    const passport=await api("/api/passports",{method:"POST",body:JSON.stringify(data)});
    if(selectedImage){
      const fd=new FormData();fd.append("file",selectedImage);
      const response=await fetch(`/api/passports/${passport.id}/image`,{method:"POST",headers:authHeaders(),body:fd});
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.detail||"Не удалось загрузить фотографию.");
    }
    if(priceText){
      await api(`/api/passports/${passport.id}/publish`,{method:"POST",body:JSON.stringify({price:Number(priceText),currency:form.elements.currency.value})});
      toast("Карточка создана и опубликована!");
    }else toast("Паспорт товара сохранён.");
    closeModal("passport-modal");resetWizard();loadMyPassports();loadListings();
  }catch(err){$("#passport-error").textContent=err.message}
});
async function loadMyPassports(){
  if(!token)return;
  try{
    const items=await api("/api/passports");
    const existing=new Set(items.map(x=>x.id));
    const area=$("#my-passports");
    if(area)area.remove();
    if(!items.length)return;
    const section=document.createElement("section");section.id="my-passports";section.className="section";
    section.innerHTML=`<div class="eyebrow">YOUR COLLECTION</div><h2 style="font:600 32px var(--display);margin:12px 0 24px">My passports</h2><div class="listing-grid" id="passport-grid"></div>`;
    $("#market").before(section);
    const grid=section.querySelector("#passport-grid");
    items.forEach(item=>{
      const card=document.createElement("article");card.className="listing-card";
      card.innerHTML=`<div class="listing-art ${item.image_url?"has-image":""}">${item.image_url?`<img src="${escapeHtml(item.image_url)}" alt="">`:(icons[item.category]||"◈")}</div><div class="listing-body"><div class="listing-meta"><span>MY DIGITAL PASSPORT</span><span>${escapeHtml(item.category)}</span></div><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.brand||"Brand not specified")} · ${escapeHtml(item.condition.replace("_"," "))}</p><div class="listing-bottom"><span class="seller">${item.purchase_year||"Purchase year not added"}</span><button class="btn btn-primary publish-btn">Publish ↗</button></div></div>`;
      card.querySelector("button").addEventListener("click",()=>{selectedPassport=item;$("#publish-item-name").textContent=item.name;$("#publish-error").textContent="";openModal("publish-modal")});
      grid.append(card);
    });
  }catch(err){console.warn(err)}
}
$("#publish-form").addEventListener("submit",async e=>{
  e.preventDefault();if(!selectedPassport)return;
  const data=Object.fromEntries(new FormData(e.target).entries());data.price=Number(data.price);
  try{await api(`/api/passports/${selectedPassport.id}/publish`,{method:"POST",body:JSON.stringify(data)});closeModal("publish-modal");toast("Your item is now in the marketplace.");loadMyPassports();loadListings()}
  catch(err){$("#publish-error").textContent=err.message}
});
function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
async function loadListings(){
  const q=$("#search").value.trim(),category=$("#category-filter").value;
  const params=new URLSearchParams();if(q)params.set("q",q);if(category)params.set("category",category);
  try{
    const items=await api("/api/listings?"+params.toString());
    $("#listing-count").textContent=`${items.length} ${items.length===1?"item":"items"} in the marketplace`;
    const grid=$("#listing-grid");grid.innerHTML="";
    if(!items.length){grid.innerHTML=`<div class="empty-state"><div class="empty-symbol">◈</div><h3>No matches just yet</h3><p>Try another search, or be the first to publish an item.</p></div>`;return}
    items.forEach(item=>{
      const p=item.passport,card=document.createElement("article");card.className="listing-card";
      card.innerHTML=`<div class="listing-art ${p.image_url?"has-image":""}">${p.image_url?`<img src="${escapeHtml(p.image_url)}" alt="">`:(icons[p.category]||"◈")}</div><div class="listing-body"><div class="listing-meta"><span>DIGITAL PASSPORT</span><span>${escapeHtml(p.category)}</span></div><h3>${escapeHtml(p.name)}</h3><p>${escapeHtml(p.brand||"Independent item")} · ${escapeHtml(p.condition.replace("_"," "))}<br>${escapeHtml((p.description||"").slice(0,100))}</p><div class="listing-bottom"><span class="listing-price">${Number(item.price).toFixed(2)} ${escapeHtml(item.currency)}</span><span class="seller">by ${escapeHtml(item.seller_name)}</span></div></div>`;
      grid.append(card);
    });
  }catch(err){$("#listing-grid").innerHTML=`<div class="empty-state"><h3>Marketplace unavailable</h3><p>${escapeHtml(err.message)}</p></div>`}
}
let searchTimer;$("#search").addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(loadListings,220)});
$("#category-filter").addEventListener("change",loadListings);
loadSession();loadListings();

// Ambient particles: small geometric forms drift slowly, rotate and fade out.
(() => {
  const canvas=$("#particles"),ctx=canvas.getContext("2d");
  let w,h,dpr,particles=[];
  const shapes=["circle","square","diamond","triangle"];
  function resize(){dpr=Math.min(window.devicePixelRatio||1,2);w=innerWidth;h=innerHeight;canvas.width=w*dpr;canvas.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);particles=Array.from({length:Math.min(46,Math.floor(w/28))},()=>makeParticle(true))}
  function makeParticle(randomY=false){return{x:Math.random()*w,y:randomY?Math.random()*h:h+Math.random()*100,size:2+Math.random()*5,vx:(Math.random()-.5)*.18,vy:-.12-Math.random()*.28,rot:Math.random()*Math.PI,spin:(Math.random()-.5)*.003,life:randomY?Math.random():0,fade:.002+Math.random()*.002,shape:shapes[Math.floor(Math.random()*shapes.length)],hue:Math.random()>.5?255:185}}
  function drawShape(p){
    ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.rot);ctx.beginPath();
    if(p.shape==="circle")ctx.arc(0,0,p.size,0,Math.PI*2);
    else if(p.shape==="square")ctx.rect(-p.size,-p.size,p.size*2,p.size*2);
    else if(p.shape==="diamond"){ctx.moveTo(0,-p.size*1.5);ctx.lineTo(p.size,0);ctx.lineTo(0,p.size*1.5);ctx.lineTo(-p.size,0);ctx.closePath()}
    else{ctx.moveTo(0,-p.size*1.4);ctx.lineTo(p.size*1.2,p.size);ctx.lineTo(-p.size*1.2,p.size);ctx.closePath()}
    const alpha=Math.sin(Math.min(1,p.life)*Math.PI)*.22;
    ctx.strokeStyle=`hsla(${p.hue},85%,78%,${alpha})`;ctx.lineWidth=1;ctx.stroke();ctx.restore();
  }
  let frame=0;
  function animate(){ctx.clearRect(0,0,w,h);for(const p of particles){p.x+=p.vx;p.y+=p.vy;p.rot+=p.spin;p.life+=p.fade;if(p.life>=1||p.y<-30||p.x<-30||p.x>w+30)Object.assign(p,makeParticle());drawShape(p)}if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches)requestAnimationFrame(animate)}
  resize();window.addEventListener("resize",resize);animate();
})();
