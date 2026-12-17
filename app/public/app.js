/* «Карусели» — клиент MVP. Экраны и переходы — как в прототипе, данные — с сервера. */
{
const $=id=>document.getElementById(id);
const {esc,fmt,lOf,kOf}=Slides;
const IC={
 link:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/></svg>',
 img:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 16l5-5 4 4 3-3 6 6"/></svg>',
 spark:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8z"/></svg>',
 arr:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
 x:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'};

/* ---------- API ---------- */
/* Короткие сбои туннеля (502–504, обрыв связи) повторяем автоматически, до двух раз.
   Платную генерацию картинки не повторяем, чтобы не заплатить дважды. */
const NORETRY=/\/api\/photos\/gen$/;
async function api(path,opt={}){
 let r;
 for(let a=0;;a++){
  const canRetry=a<2&&!NORETRY.test(path);
  try{r=await fetch(path,opt)}catch{if(canRetry){await new Promise(x=>setTimeout(x,1200*(a+1)));continue}throw new Error('Нет связи с сервером. Проверьте интернет')}
  if(canRetry&&r.status>=502&&r.status<=504&&!(r.headers.get('content-type')||'').includes('json')){await new Promise(x=>setTimeout(x,1200*(a+1)));continue}
  break;
 }
 if(r.status===401){location.reload();throw new Error('Нужно войти заново')}
 const j=await r.json().catch(()=>null);
 if(!r.ok)throw new Error(j?.error||(r.status>=502&&r.status<=504?'Сервис на Mac не ответил ('+r.status+'). Проверьте, что Mac не спит, и попробуйте ещё раз':'Ошибка сервера ('+r.status+')'));
 return j;
}
const post=(p,b,m='POST')=>api(p,{method:m,headers:{'content-type':'application/json'},body:JSON.stringify(b||{})});
const form=(p,fd)=>api(p,{method:'POST',body:fd});
async function upPhoto(file){const fd=new FormData();fd.append('file',file);return (await form('/api/media',fd)).url}

/* ---------- данные ---------- */
const BUILTIN=[
 {n:'Ретро-архив',d:'Ч/б фото, маркер',th:'retro'},
 {n:'Тёмный акцент',d:'Жирный гротеск',th:'dark'},
 {n:'Беж с курсивом',d:'Мягкий, круглые фото',th:'beige'},
 {n:'Фото-кейс',d:'Фото на всю ширину',th:'case'}];
let T=[...BUILTIN],FONTS=[];
const DEMO={k:'cover',l:'photo',a:'Заголовок',b:'обложки',c:'Подзаголовок в одну-две строки.'};
const DRAFT=[
 {k:'cover',l:'photo',a:'Заголовок',b:'обложки',c:'Подзаголовок в одну-две строки.'},
 {k:'slide',l:'text',a:'Мысль слайда',b:'с акцентом',c:'Основной текст слайда: две-три строки вашего контента.'},
 {k:'accent',l:'quote',a:'Ключевая цитата',b:'поста',c:''}];
let P={src:null,meaning:'',caption:'',author:'',url:'',thumbs:[],via:'',count:0,tplId:'retro',textMode:'rew',tone:'Экспертный',n:7,series:'',cap:'',media:'stock'};
let PH={stock:false,ai:false,provider:'Pixabay'};
let TG={configured:false,bot:null,connected:false,name:''};
let S=[],cur=0,mk='#F2C27B',scr='ref',refState='start',published=false;
let PR={st:'empty',nick:'',topic:'',cards:null,adds:[],tips:[]};
const tplOf=id=>T.find(t=>(t.id||t.th)===id)||T[0];
const th=()=>tplOf(P.tplId);
const SH=(s,i,t,mini)=>Slides.html(s,i,t,{mini,total:S.length,series:P.series,nick:PR.nick});

/* черновик карусели переживает перезагрузку страницы */
function persist(){try{localStorage.setItem('cr_state',JSON.stringify({P,S,cur,mk,refState:refState==='done'?'done':'start',published}))}catch{}}
function restoreState(){try{const o=JSON.parse(localStorage.getItem('cr_state')||'null');if(!o)return;P={...P,...o.P};S=o.S||[];cur=Math.min(o.cur||0,Math.max(0,S.length-1));mk=o.mk||mk;refState=P.src?o.refState:'start';published=!!o.published}catch{}}

window.toast=m=>{const t=$('toast');t.textContent=m;t.classList.add('on');clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove('on'),3200)};
window.openS=id=>{$(id).hidden=false};
window.closeS=()=>document.querySelectorAll('.sheet').forEach(s=>s.hidden=true);
window.go=id=>{
 scr=id;document.querySelectorAll('.scr').forEach(s=>s.hidden=s.id!=='s-'+id);
 if(id==='ref')refRender();if(id==='prof'&&!PR.running)profRender();if(id==='work')workRender();if(id==='pub')pubRender();if(id==='lib')libRender();if(id==='add')addRender();if(id==='plan')planRender();if(id==='pars')parsRender();if(id==='ed'){draw();setTimeout(()=>to(cur,true),0)}
 tabs();persist();
};
function tabs(){
 const map={prof:'prof',ref:'ref',work:'work',ed:'work',plan:'work',gen:'work',pub:'pub',lib:'lib',add:'lib',pars:'pars'};
 const done={prof:PR.st==='done',ref:!!P.src,work:S.length>0,pub:published};
 [...$('tabs').children].forEach(b=>{const g=b.dataset.g;b.classList.toggle('on',map[scr]===g);b.classList.toggle('dn',!!done[g]&&map[scr]!==g);const nb=b.querySelector('.nb');if(nb)nb.textContent=done[g]&&map[scr]!==g?'✓':{ref:1,work:2,pub:3}[g]});
}
$('tabs').onclick=e=>{const b=e.target.closest('[data-g]');if(!b)return;let g=b.dataset.g;if(g==='work'&&S.length&&scr!=='work')g='ed';go(g)};

/* общий блок «ссылка или скрины» */
function srcBox(id,hint,max){
 return `<div class="card way"><h3><i>${IC.link}</i>Ссылка на пост</h3>
  <form class="url" id="${id}Form"><input id="${id}Url" inputmode="url" placeholder="instagram.com/p/…" aria-label="Ссылка на пост в Instagram" autocapitalize="off" autocomplete="off"><button type="submit">Разобрать</button></form>
  <div class="or">или</div>
  <h3><i>${IC.img}</i>Скриншоты</h3>
  <label class="drop"><b>Выбрать скриншоты</b><span>${hint}</span><input type="file" accept="image/png,image/jpeg,image/webp" multiple id="${id}In" style="position:absolute;opacity:0;width:1px;height:1px"></label>
 </div>`;
}
function bindSrc(id,max,cb){
 $(id+'Form').onsubmit=e=>{e.preventDefault();const v=$(id+'Url').value.trim();if(!/instagram\.com\/(p|reel|reels)\/[\w-]+/i.test(v)){toast('Нужна ссылка вида instagram.com/p/…');return}cb({via:'link',url:v,files:[],thumbs:[]})};
 $(id+'In').onchange=e=>{const f=[...e.target.files];if(!f.length)return;if(f.length>max)toast('Беру первые '+max+' скриншотов');const files=f.slice(0,max);cb({via:'shots',url:'',files,thumbs:files.slice(0,3).map(x=>URL.createObjectURL(x))});e.target.value=''};
}
const srcForm=d=>{const fd=new FormData();if(d.url)fd.append('url',d.url);d.files.forEach(f=>fd.append('files',f));return fd};

/* Шаги ожидания: идут по таймеру, последний крутится, пока не придёт ответ */
async function runTask(box,pre,L,promise,retry){
 $(box).innerHTML=pre+`<div class="card steps">${L.map((l,i)=>`<div class="st" id="${box}s${i}"><i></i>${esc(l)}</div>`).join('')}</div>`;
 const okS=i=>{const s=$(box+'s'+i);if(s){s.classList.remove('run');s.classList.add('ok');s.querySelector('i').textContent='✓'}};
 let i=0;$(box+'s0')?.classList.add('run');
 const iv=setInterval(()=>{if(i<L.length-1){okS(i);i++;$(box+'s'+i)?.classList.add('run')}},2200);
 try{const r=await promise;clearInterval(iv);L.forEach((_,k)=>okS(k));await new Promise(r=>setTimeout(r,250));return r}
 catch(e){clearInterval(iv);$(box).innerHTML=pre+`<div class="card" style="gap:8px"><b style="font-size:15px;color:#A3260A">Не получилось</b><span style="font-size:14px">${esc(e.message)}</span>${retry?`<button class="btn gr" id="${box}Re" style="background:var(--bg);height:46px">Попробовать снова</button>`:''}</div>`;if(retry)$(box+'Re').onclick=retry;throw e}
}
const thumbs=imgs=>imgs.length?imgs.slice(0,3).map(u=>`<span><img src="${esc(u)}" alt=""></span>`).join(''):[0].map(()=>`<span>${Slides.html(DEMO,0,BUILTIN[0],{mini:true})}</span>`).join('');

/* ---------- Профиль блога ---------- */
const COLS=['#C8440F','#2F5BEA','#1F7A4D','#7A3BB8'];
const PIC={
 pen:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l4-1 11-11-3-3L5 16z"/></svg>',
 eye:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
 goal:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8" fill="currentColor"/></svg>',
 talk:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
 puz:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M5 9h3a2 2 0 1 1 4 0h3v3a2 2 0 1 1 0 4v3H5z"/></svg>',
 me:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>',
 plus:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
 user:'<svg width="40" height="40" viewBox="0 0 24 24" fill="#CFCCC6" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6z"/></svg>'};
const ini=n=>{n=(n||'').replace(/^@/,'');return n?n[0].toUpperCase():''};
const col=n=>COLS[[...(n||'')].reduce((a,c)=>a+c.charCodeAt(0),0)%COLS.length];
const picOf=x=>x.img||x.pic;
function avaIn(x=PR){const p=picOf(x);return p?`<img src="${esc(p)}" alt="">`:x.nick?ini(x.nick):PIC.user}
function avaBg(x=PR){return picOf(x)||!x.nick?'#E7E5E0':col(x.nick)}
let pending=null;let topicT=null;
const TGI='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M21 4L3 11l6 2 2 6 3-4 5 4z"/><path d="M9 13l8-6"/></svg>';
function tgCard(){
 const body=!TG.configured?`<p class="em">Чтобы карусели приходили в Telegram, создайте бота у @BotFather и впишите его токен в .env строкой TELEGRAM_BOT_TOKEN=…, затем перезапустите сервис.</p>`
  :TG.connected?`<p>Подключён${TG.name?': '+esc(TG.name):''}. Карусели приходят от @${esc(TG.bot||'бота')}.</p><button class="lnk" id="tgOff" style="color:var(--sec);padding:0">Отключить</button>`
  :`<p>1. Откройте <a href="https://t.me/${esc(TG.bot||'')}" target="_blank" rel="noopener">@${esc(TG.bot||'бота')}</a> и нажмите «Start».<br>2. Вернитесь сюда и нажмите «Подключить».</p><button class="btn dk" id="tgOn" style="height:46px">Подключить Telegram</button>`;
 return `<div class="sec">Telegram</div><div class="pc"><div class="hd"><div><h4>Карусели в Telegram</h4><small>Готовые слайды приходят вам в чат</small></div><span class="ic2">${TGI}</span></div>${body}</div>`;
}
function tgBind(){
 $('tgOn')&&($('tgOn').onclick=async()=>{const b=$('tgOn');b.disabled=true;b.textContent='Подключаю…';try{TG=await post('/api/telegram/connect');toast('Telegram подключён — проверьте сообщение от бота')}catch(e){toast(e.message)}if(scr==='prof')profRender();if(scr==='pub')pubRender()});
 $('tgOff')&&($('tgOff').onclick=async()=>{try{await api('/api/telegram',{method:'DELETE'});TG.connected=false;TG.name='';profRender();toast('Telegram отключён')}catch(e){toast(e.message)}});
}
function profRender(){
 const done=PR.st==='done';
 let h=`<div class="pf"><label class="ava" aria-label="Загрузить фото профиля"><span class="in" style="background:${avaBg()}">${avaIn()}</span><span class="pl">${PIC.plus}</span><input type="file" accept="image/*" id="avin" style="position:absolute;opacity:0;width:1px;height:1px"></label>
  <h2>Ваш профиль</h2><p>${done?'Тут собрали всё самое важное о вас и вашем блоге':'Тут будет всё самое важное о вас и вашем блоге'}</p></div>
 <div class="sec">Блог</div>
 <div class="grp"><button id="nkb" class="${PR.nick?'':'ph0'}">${PR.nick?esc('@'+PR.nick):'Ник или Instagram'}</button><input id="tpc" placeholder="#Тема блога" value="${esc(PR.topic||'')}" aria-label="Тема блога"></div>`;
 if(!done){
  h+=`<div class="tell"><h3>Расскажите о себе</h3><p>Проанализируйте свой блог, чтобы ИИ писал тексты под вас и вашу ЦА.</p><button class="btn" id="anb">${IC.spark}Провести анализ блога</button></div>`+tgCard();
 }else{
  const C=PR.cards||{};
  const card=(k,t,s,ic)=>`<div class="pc"><div class="hd"><div><h4>${t}</h4><small>${s}</small></div><span class="ic2">${PIC[ic]}</span></div>${C[k]?`<p>${esc(C[k])}</p>`:`<p class="em">Пока пусто — добавьте ниже.</p>`}</div>`;
  h+=`<div class="sec">Контекст</div><p class="hint" style="font-size:14px;margin-top:-4px">ИИ использует эту информацию о вас при рерайте в тоне «Мой стиль».</p>
  ${C.me?card('me','Кто я','Профессия, опыт, экспертиза','me'):''}
  ${card('about','О чём пишу','Темы, рубрики, подход','pen')}
  ${card('who','Для кого','ЦА и их боли','eye')}
  ${card('why','Зачем','Цель блога и куда вести читателя','goal')}
  ${card('how','Как','Ты или вы, тон, чего избегать','talk')}
  ${card('det','Детали','Факты, цифры и всё остальное','puz')}
  ${(PR.adds||[]).length?`<div class="sec">Что добавить</div><div class="adds">${PR.adds.map(a=>`<button data-ad="${a}">${a==='me'?'Кто я':'Детали'}</button>`).join('')}</div>`:''}
  ${(PR.tips||[]).length?`<div class="sec">Что можно улучшить</div><div class="tips">${PR.tips.map(t=>`<p>${esc(t)}</p>`).join('')}</div>`:''}
  <div class="more"><textarea id="mtx" placeholder="Дополнить: «Кто я: …» или «Детали: …»" aria-label="Дополнить профиль"></textarea><div class="bt"><button class="lnk" id="msv" style="padding:0 4px">Сохранить</button><button class="mic" id="mic" aria-label="Надиктовать"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button></div></div>
  ${tgCard()}
  <button class="wipe" id="rean">${IC.spark.replace('#fff','currentColor')}Проанализировать заново</button>
  <button class="wipe${PR.wipe?' warn':''}" id="wpb"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>${PR.wipe?'Нажмите ещё раз, чтобы стереть':'Стереть данные'}</button>
  <p class="hint" id="usg" style="text-align:center"></p>`;
 }
 $('prb').innerHTML=h;tgBind();
 $('avin').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const u=await upPhoto(f);PR.img=u;if(PR.st==='done')await post('/api/profile',{img:u},'PUT');profRender()}catch(er){toast(er.message)}};
 $('nkb').onclick=()=>nickSheet();
 $('tpc').oninput=e=>{PR.topic=e.target.value;clearTimeout(topicT);if(PR.st==='done')topicT=setTimeout(()=>post('/api/profile',{topic:PR.topic},'PUT').catch(()=>{}),800)};
 if(!done){$('anb').onclick=()=>PR.nick&&pending?(meRender(),openS('sh-me')):nickSheet();return}
 $('prb').querySelectorAll('[data-ad]').forEach(b=>b.onclick=()=>{const t=$('mtx');t.value=(b.dataset.ad==='me'?'Кто я: ':'Детали: ');t.dataset.k=b.dataset.ad;t.focus()});
 $('mic').onclick=()=>toast('Нажмите на поле и продиктуйте через микрофон на клавиатуре телефона');
 $('msv').onclick=async()=>{
  const t=$('mtx'),v=t.value.trim();if(!v){toast('Напишите, что добавить');return}
  const k=t.dataset.k||(/^кто я/i.test(v)?'me':'det');const txt=v.replace(/^(кто я|детали)\s*:\s*/i,'');
  const cards={...PR.cards};cards[k]=cards[k]&&k==='det'?cards[k]+' '+txt:txt;
  try{const r=await post('/api/profile',{cards,adds:(PR.adds||[]).filter(a=>a!==k)},'PUT');Object.assign(PR,r,{st:'done'});profRender();toast('Профиль обновлён')}catch(e){toast(e.message)}
 };
 $('rean').onclick=()=>{pending={nick:PR.nick,pic:PR.pic,fullName:PR.fullName};analyzeProf()};
 $('wpb').onclick=async()=>{if(!PR.wipe){PR.wipe=true;profRender();return}try{await api('/api/profile',{method:'DELETE'});PR={st:'empty',nick:'',topic:'',cards:null,adds:[],tips:[]};pending=null;if(P.tone==='Мой стиль')P.tone='Экспертный';profRender();tabs();toast('Данные профиля стёрты')}catch(e){toast(e.message)}};
 api('/api/usage').then(u=>{if($('usg'))$('usg').textContent=`За 30 дней: ${u.carousels} каруселей · ${u.parserRequests} запросов к парсеру · ${Math.round((u.inTokens+u.outTokens)/1000)} тыс. токенов ИИ`}).catch(()=>{});
}
function nickSheet(){$('nkIn').value=PR.nick||'';$('nkSp').hidden=true;$('nkOk').disabled=!PR.nick;openS('sh-nick');setTimeout(()=>$('nkIn').focus(),50)}
$('nkIn').oninput=e=>{$('nkOk').disabled=!e.target.value.trim()};
$('nkF').onsubmit=async e=>{
 e.preventDefault();const v=$('nkIn').value.trim();if(!v)return;
 $('nkSp').hidden=false;$('nkOk').disabled=true;
 try{pending=await post('/api/profile/lookup',{nick:v});PR.nick=pending.nick;closeS();meRender();openS('sh-me')}
 catch(er){toast(er.message)}finally{$('nkSp').hidden=true;$('nkOk').disabled=false}
};
function meRender(){const x={nick:pending.nick,pic:pending.pic,img:PR.img};$('meA').innerHTML=`<span class="in" style="background:${avaBg(x)}">${avaIn(x)}</span><span class="ig"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.5"/><circle cx="17" cy="7" r=".8" fill="#fff"/></svg></span>`;$('meN').textContent='@'+pending.nick+(pending.fullName?' · '+pending.fullName:'')}
window.meNo=()=>{closeS();PR.nick='';pending=null;profRender();nickSheet()};
window.meYes=()=>{closeS();profRender();analyzeProf()};
function analyzeProf(){
 const msgs=['Начинаю анализ','Читаю последние посты','Смотрю, о чём вы пишете','Ищу ваш тон','Собираю портрет блога','Почти готово'];
 const C=2*Math.PI*70,x={nick:pending.nick,pic:pending.pic,img:PR.img};
 $('prb').innerHTML=`<div class="anl" style="min-height:560px">
  <div class="ring"><svg viewBox="0 0 150 150" aria-hidden="true"><circle cx="75" cy="75" r="70" fill="none" stroke="#E7E5E0" stroke-width="6"/><circle id="rg" cx="75" cy="75" r="70" fill="none" stroke="#3DBE6E" stroke-width="6" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}"/></svg><span class="in" style="background:${avaBg(x)}">${avaIn(x)}</span></div>
  <b id="pct">0%</b><span id="pmsg">${msgs[0]}</span>
  <span class="fl" id="f0" style="left:8px;top:200px">О чём пишу</span><span class="fl" id="f1" style="right:8px;top:140px">Кто я</span><span class="fl" id="f2" style="right:4px;top:230px">Для кого</span><span class="fl" id="f3" style="left:24px;top:330px">Как пишу</span></div>`;
 PR.running=true;tabs();
 let p=0,fin=false;
 const set=v=>{if(!$('pct'))return;$('pct').textContent=Math.round(v)+'%';$('rg').style.strokeDashoffset=C*(1-v/100);$('pmsg').textContent=msgs[Math.min(msgs.length-1,Math.floor(v/17))];[0,1,2,3].forEach(i=>$('f'+i)?.classList.toggle('on',v>15+i*18&&v<96))};
 const iv=setInterval(()=>{if(!fin){p+=(92-p)*0.025;set(p)}},120);
 post('/api/profile/analyze',{nick:pending.nick,topic:PR.topic}).then(r=>{
  fin=true;clearInterval(iv);set(100);Object.assign(PR,r,{st:'done',running:false,wipe:false});
  if(P.tone==='Экспертный')P.tone='Мой стиль';tabs();
  setTimeout(()=>{if(scr==='prof'){profRender();toast('Профиль готов — рерайт будет писать в вашем стиле')}},400);
 }).catch(e=>{fin=true;clearInterval(iv);PR.running=false;toast(e.message);profRender()});
}

/* ---------- Шаг 1 · Рерайт текста ---------- */
function refRender(){
 if(refState==='start'){
  $('rb').innerHTML=`<p class="hint" style="font-size:14px">Пришлите чужой пост — вытяну текст и смысл. Дизайн подберём из ваших шаблонов на шаге 2.</p>`+srcBox('r','Можно сразу все слайды карусели, до 20',20);
  $('rf').innerHTML='';
  bindSrc('r',20,analyze);
 }else if(refState==='done')result();
}
function analyze(d){
 refState='run';$('rf').innerHTML='';
 const L=d.via==='link'?['Скачиваю пост и все слайды','Читаю текст, у видео — расшифровываю речь','Вытягиваю смысл и структуру']:['Загружаю скриншоты ('+d.files.length+')','Распознаю текст','Вытягиваю смысл и структуру'];
 const pre=`<div class="card ref"><div class="im">${thumbs(d.thumbs)}</div><div><b style="font-size:15px">${d.via==='link'?'Пост по ссылке':'Ваши скриншоты'}</b><br><span style="font-size:13px;color:var(--sec)">Забираю текст…</span></div></div>`;
 runTask('rb',pre,L,form('/api/post/parse',srcForm(d)),()=>analyze(d)).then(r=>{
  P={...P,src:r.slides,meaning:r.meaning,caption:r.caption,author:r.author,url:r.url,via:r.via,thumbs:r.thumbs?.length?r.thumbs:[],count:r.count,isVideo:r.isVideo,transcribed:r.transcribed,duration:r.duration,n:Math.min(12,Math.max(3,r.slides.length))};
  if(d.via==='shots')P.thumbs=[];
  refState='done';S=[];published=false;persist();if(scr==='ref')result();tabs();
 }).catch(()=>{$('rf').innerHTML=`<button class="btn gr" id="back1">Назад</button>`;$('back1').onclick=()=>{refState='start';refRender()}});
}
let showAll=false;
function result(){
 const list=(showAll?P.src:P.src.slice(0,4)).map((s,i)=>`<div><b>${i+1}</b><span>${esc((s.a+' '+s.b).trim())}${s.c?' — '+esc(s.c):''}</span></div>`).join('');
 $('rb').innerHTML=`
 <div class="card ref"><div class="im">${thumbs(P.thumbs||[])}</div><div style="display:flex;flex-direction:column;gap:3px"><b style="font-size:15px">${P.via==='link'?esc('@'+(P.author||'автор'))+(P.isVideo?' · видео':' · пост'):'Скриншоты'}</b><span style="font-size:13px;color:var(--sec)">${P.src.length} слайдов · ${P.isVideo?(P.transcribed?'речь расшифрована':'речи не нашлось, взята подпись'):'текст считан'}</span><span style="font-size:12px;color:var(--ok);font-weight:600">● Готово</span></div></div>
 <div class="card"><span class="lbl">Смысл поста</span><div class="mean">${esc(P.meaning)}</div></div>
 <div class="card"><span class="lbl">Текст по слайдам</span><div class="txl">${list}</div>${P.src.length>4?`<button class="lnk" id="more">${showAll?'Свернуть':'Показать все '+P.src.length}</button>`:''}</div>
 <button class="lnk" id="again" style="color:var(--sec)">Взять другой пост</button>`;
 $('rf').innerHTML=`<button class="btn" id="toWork">В работу ${IC.arr}</button>`;
 $('more')&&($('more').onclick=()=>{showAll=!showAll;result()});
 $('again').onclick=()=>{refState='start';showAll=false;refRender()};
 $('toWork').onclick=()=>go('work');
}

/* ---------- Шаг 2 · В работу ---------- */
function workRender(){
 if(!P.src){
  $('wb').innerHTML=`<div class="empty"><b>Пока нечего монтировать</b><span>Сначала заберите текст поста на шаге 1.</span></div>`;
  $('wf').innerHTML=`<button class="btn" onclick="go('ref')">К шагу 1</button>`;return;
 }
 if(!T.some(t=>(t.id||t.th)===P.tplId))P.tplId=T[0].id||T[0].th;
 if(P.tone==='Мой стиль'&&PR.st!=='done')P.tone='Экспертный';
 const maxN=P.textMode==='orig'?Math.max(2,P.src.length):12,minN=P.textMode==='orig'?Math.min(2,P.src.length):3;
 P.n=Math.min(maxN,Math.max(minN,P.n));
 $('wb').innerHTML=`
 <div class="card tsel"><span class="ic" style="background:var(--bg);display:flex;align-items:center;justify-content:center;color:var(--sec)">${IC.link}</span><div><small>Текст из шага 1</small><b>${P.src.length} слайдов · смысл считан</b></div><button onclick="go('ref')">Открыть</button></div>
 <div class="fr"><span class="lbl">Шаблон</span><button class="lnk" style="padding:0;font-size:13px" onclick="addStart()">+ Добавить</button></div>
 <div class="tpk" id="tpk">${T.map(t=>{const k=t.id||t.th;return `<button class="tpl${k===P.tplId?' on':''}" data-i="${esc(k)}" aria-pressed="${k===P.tplId}"><div class="pv">${Slides.html(DEMO,0,t,{mini:true})}</div><b>${esc(t.n)}</b></button>`}).join('')}</div>
 <span class="lbl">Текст</span>
 <div class="seg" id="tm"><button data-v="orig" class="${P.textMode==='orig'?'on':''}">Как есть</button><button data-v="rew" class="${P.textMode==='rew'?'on':''}">Переписать</button></div>
 ${P.textMode==='rew'?`<div class="chips" id="tones">${(PR.st==='done'?['Мой стиль','Экспертный','Простой','Дерзкий']:['Экспертный','Простой','Дерзкий']).map(x=>`<button class="chip${x===P.tone?' on':''}" data-t="${x}">${x}</button>`).join('')}</div>${PR.st!=='done'?'<p class="hint">Тон «Мой стиль» появится после анализа профиля.</p>':''}`:'<p class="hint">Текст переносится дословно — подходит для своих старых постов.</p>'}
 <div class="card rows">
  <div class="row"><span>Слайдов</span><div class="stp"><button aria-label="Меньше" id="cm">−</button><b>${P.n}</b><button aria-label="Больше" id="cp">+</button></div></div>
  <div class="row" style="flex-wrap:wrap;padding:10px 14px"><span style="flex:1 1 100%">Картинки</span><div class="seg" id="md">${MEDIA.map(([k,l])=>`<button data-m="${k}" class="${k===P.media?'on':''}"${k!=='none'&&!mediaOk(k)?' disabled style="opacity:.35"':''}>${l}</button>`).join('')}</div></div>
 </div>
 <p class="hint">${({none:'Фото добавите сами в монтаже.',stock:'Бесплатные фото '+PH.provider+' по смыслу слайдов.',ai:'ИИ нарисует фото к каждому слайду — около $0.01–0.05 за картинку.',both:'Обложка — ИИ, остальные слайды — фото '+PH.provider+'.'})[P.media]}${!PH.stock||!PH.ai?' '+[!PH.stock?'Для стока нужен PIXABAY_API_KEY.':'',!PH.ai?'Для ИИ нужен OPENAI_API_KEY.':''].join(' '):''} Своё фото можно поставить в монтаже.</p>`;
 $('wf').innerHTML=`<button class="btn" id="mk">${IC.spark}${S.length?'Пересобрать карусель':'Собрать карусель'}</button>${S.length?`<button class="btn gr" onclick="go('plan')">Открыть план и монтаж</button>`:''}`;
 $('tpk').onclick=e=>{const b=e.target.closest('[data-i]');if(!b)return;P.tplId=b.dataset.i;const k=$('tpk').scrollLeft;workRender();$('tpk').scrollLeft=k;persist()};
 $('tm').onclick=e=>{const b=e.target.closest('[data-v]');if(b){P.textMode=b.dataset.v;keep(workRender)}};
 $('tones')&&($('tones').onclick=e=>{const b=e.target.closest('[data-t]');if(b){P.tone=b.dataset.t;keep(workRender)}});
 $('md').onclick=e=>{const b=e.target.closest('[data-m]');if(!b||b.disabled)return;P.media=b.dataset.m;keep(workRender)};
 $('cm').onclick=()=>{P.n--;keep(workRender)};
 $('cp').onclick=()=>{P.n++;keep(workRender)};
 $('mk').onclick=gen;
}
function keep(f){const y=$('wb').scrollTop,k=$('tpk')?.scrollLeft||0;f();$('wb').scrollTop=y;if($('tpk'))$('tpk').scrollLeft=k}
/* ---------- Фото: сток и генерация ---------- */
const MEDIA=[['none','Без фото'],['stock','Сток'],['ai','ИИ'],['both','Сток+ИИ']];
const mediaOk=k=>k==='none'||(k==='stock'?PH.stock:k==='ai'?PH.ai:PH.stock&&PH.ai);
const PHL=['photo','photoW','photoBg','two'];
const isPh=s=>PHL.includes(lOf(s));
const oriOf=s=>['photoBg','two'].includes(lOf(s))?'portrait':(th().v?.shape==='round'?'square':'landscape');
const bwOf=()=>{const t=th();return t.th==='cus'?t.v.pf!=='color':['retro','beige'].includes(t.th)};
const srcFor=(s,mode)=>mode==='ai'?'ai':mode==='stock'?'stock':(kOf(s)==='cover'?'ai':'stock');
async function needPlan(list){
 const miss=list.filter(s=>!s.q||!s.prompt);if(!miss.length)return;
 const r=await post('/api/photos/plan',{slides:miss.map(s=>({a:s.a,b:s.b,c:s.c})),meaning:P.meaning});
 miss.forEach((s,i)=>{const x=r.items[i]||{};s.q=s.q||x.q;s.prompt=s.prompt||x.prompt});
}
async function stockPhoto(s,next){
 const o=oriOf(s);
 if(!s.alts||s.altsO!==o){const r=await post('/api/photos/stock',{q:s.q||s.ph||(s.a+' '+s.b),o});s.alts=r.photos;s.altsO=o;s.si=-1}
 if(!s.alts.length)throw new Error('Pexels ничего не нашёл по запросу «'+(s.q||'')+'»');
 s.si=next||s.si<0?(s.si+1)%s.alts.length:s.si;const p=s.alts[s.si];
 const sv=await post('/api/photos/save',{url:p.url});
 s.img=sv.url;s.src='stock';s.credit=p.author;s.prov=PH.provider;s.vid=false;
}
async function aiPhoto(s){
 const r=await post('/api/photos/gen',{prompt:s.prompt||s.ph||(s.a+' '+s.b),o:oriOf(s),bw:bwOf()});
 s.img=r.url;s.src='ai';s.credit='';s.vid=false;
}
async function fillPhotos(list,mode,again){
 list=list.filter(isPh);if(!list.length)return;
 await needPlan(list);
 let err=null,i=0;
 const work=async()=>{while(i<list.length){const s=list[i++];const src=again&&s.src?s.src:srcFor(s,mode);
  try{if(src==='ai'&&PH.ai)await aiPhoto(s);else if(PH.stock)await stockPhoto(s,again);}catch(e){err=err||e}
  if(scr==='plan')planRender();else if(scr==='ed')draw();}};
 await Promise.all([work(),work(),work()]);
 persist();if(err)toast(err.message);
}
const credits=()=>[...new Set(S.filter(s=>s.src==='stock'&&s.img).map(s=>s.credit).filter(Boolean))];

const KMAP={cover:['cover','photo'],text:['slide','text'],photo:['slide','photo'],quote:['accent','quote'],cta:['cta','text']};
function asIs(){
 const n=P.src.length,cnt=Math.min(P.n,n);
 const idx=cnt>=n?[...Array(n).keys()]:[...Array(cnt-1).keys()].concat(n-1);
 return idx.map(i=>{const s=P.src[i],m=KMAP[s.t]||['slide','text'];let l=m[1];if(s.t==='cover'&&!s.photo)l='text';return {k:m[0],l,a:s.a,b:s.b,c:s.c,ph:l==='photo'?'Фото':''}});
}
async function gen(){
 go('gen');
 $('gt').innerHTML='Собираю <span style="background:var(--mk);padding:0 4px">карусель</span>';
 const L=P.textMode==='rew'?['Беру смысл и структуру',(P.tone==='Мой стиль'?'Пишу в вашем стиле · @'+PR.nick:'Пишу заново: '+P.tone.toLowerCase()+' тон'),'Раскладываю по шаблону «'+th().n+'»']:['Переношу текст как есть','Раскладываю по шаблону «'+th().n+'»'];
 try{
  const media=mediaOk(P.media)?P.media:'none';
  if(media!=='none')L.push(media==='ai'?'Рисую картинки ИИ':media==='both'?'Подбираю фото и рисую обложку':'Подбираю фото на '+PH.provider);
  const job=(P.textMode==='rew'?post('/api/carousel/build',{src:P.src,meaning:P.meaning,caption:P.caption,tone:P.tone,count:P.n,series:P.series}):Promise.resolve({slides:asIs(),caption:P.caption,series:P.series||PR.topic||''}))
   .then(async r=>{r.slides=r.slides.map(s=>({...s,ph:s.ph||''}));if(media!=='none'){const tmp=r.slides;const old=S;S=tmp;try{await fillPhotos(tmp,media)}finally{S=old}}return r});
  const r=await runTask('gsteps','',L,job);
  S=r.slides;P.series=r.series||P.series;P.cap=r.caption||'';
  cur=0;published=false;hist=[];fut=[];VAR={};draw();ur();go('plan');
 }catch(e){$('gsteps').insertAdjacentHTML('beforeend',`<button class="btn gr" style="background:var(--bg);margin-top:4px" onclick="go('work')">Вернуться к настройкам</button>`)}
}

/* ---------- Шаблоны · добавить и править ---------- */
let A={st:'in'};
window.addStart=(url)=>{A={st:'in'};go('add');if(url)addRun({via:'link',url,files:[],thumbs:[]})};
function addRender(){
 if(A.st==='in'){
  $('ab').innerHTML=`<p class="hint" style="font-size:14px">Пришлите пост, дизайн которого нравится. Заберу стилистику: шрифты, цвета, отступы и сетку. Чужой текст в шаблон не попадает.</p>`+srcBox('a','Один-три слайда с разными типами',6);
  $('af').innerHTML='';
  bindSrc('a',6,addRun);
 }else if(A.st==='done')addResult();
}
function addRun(d){
 A.st='run';$('af').innerHTML='';
 runTask('ab',`<div class="card ref"><div class="im">${thumbs(d.thumbs)}</div><div><b style="font-size:15px">${d.via==='link'?'Пост по ссылке':'Ваши скриншоты'}</b><br><span style="font-size:13px;color:var(--sec)">Забираю стилистику…</span></div></div>`,
 ['Скачиваю слайды','Определяю шрифты и размеры','Снимаю палитру','Меряю отступы и сетку'],form('/api/templates/parse',srcForm(d)),()=>addRun(d))
 .then(r=>{A={st:'done',via:d.via,v:r.v,spec:r.spec,name:r.suggest||'',thumbs:r.thumbs?.length?r.thumbs:d.thumbs};if(scr==='add')addResult()})
 .catch(()=>{A.st='in';$('af').innerHTML=`<button class="btn gr" id="back2">Назад</button>`;$('back2').onclick=()=>addRender()});
}
const K=1080/305,pxs=x=>Math.round(x*K);
function addResult(){
 const v=A.v,sp=A.spec||{},t={th:'cus',v};
 const fopt=sel=>FONTS.map(f=>`<option${f.name===sel?' selected':''}>${esc(f.name)}</option>`).join('');
 const segB=(id,cur,opts)=>`<div class="seg" id="${id}">${opts.map(([k,l])=>`<button data-v="${k}" class="${k===cur?'on':''}">${l}</button>`).join('')}</div>`;
 $('ab').innerHTML=`
 ${A.thumbs?.length?`<div class="card ref"><div class="im">${thumbs(A.thumbs)}</div><div><b style="font-size:15px">Референс</b><br><span style="font-size:13px;color:var(--sec)">${A.editId?'Правка шаблона':'Стиль снят'}</span></div></div>`:''}
 <span class="lbl">Черновик размещения текста</span>
 <div class="drafts" id="drf">${DRAFT.map((s,i)=>`<div>${Slides.html(s,i,t,{mini:true})}</div>`).join('')}</div>
 ${sp.exact===false&&sp.seen?`<span style="font-size:12px;color:#8A4B08;background:#FCF0DE;border-radius:8px;padding:6px 8px">Точный шрифт не найден (${esc(sp.seen)}) — подобран ближайший</span>`:''}
 <div class="card"><span class="lbl">Стилистика · можно поправить</span>
  <div class="spec">
   <label><small>Шрифт заголовка</small><select data-k="fn">${fopt(v.fn)}</select></label>
   <label><small>Начертание</small><select data-k="w">${[400,500,600,700,800].map(w=>`<option${w===v.w?' selected':''}>${w}</option>`).join('')}</select></label>
   <label><small>Заголовок, px</small><input type="number" data-k="hs" value="${pxs(v.hs)}" min="40" max="140"></label>
   <label><small>Шрифт текста</small><select data-k="bfn">${fopt(v.bfn)}</select></label>
   <label><small>Текст, px</small><input type="number" data-k="bs" value="${pxs(v.bs)}" min="24" max="60"></label>
   <label><small>Поля, px</small><input type="number" data-k="pad" value="${pxs(v.pad)}" min="30" max="160"></label>
   <label><small>Фон</small><input type="color" data-k="bg" value="${v.bg}"></label>
   <label><small>Текст</small><input type="color" data-k="ink" value="${v.ink}"></label>
   <label><small>Маркер</small><input type="color" data-k="mk" value="${v.mk}"></label>
   <label><small>Акцент</small><input type="color" data-k="acc" value="${v.acc}"></label>
  </div>
  <span class="lbl">Выделение в заголовке</span>${segB('sms',v.ms,[['marker','Маркер'],['color','Цвет'],['italic','Курсив']])}
  <span class="lbl">Выравнивание</span>${segB('sal',v.align,[['center','По центру'],['left','Слева']])}
  <span class="lbl">Фото</span>${segB('spf',v.pf,[['bw','Ч/б'],['color','Цвет']])}${segB('ssh',v.shape,[['frame','Рамка'],['rounded','Скругл.'],['round','Круг'],['full','Во всю']])}
  <label class="chk"><input type="checkbox" id="sup"${v.upper?' checked':''}>Заголовки капслоком</label>
  ${sp.grid?`<p class="hint">Сетка референса: ${esc(sp.grid)}</p>`:''}
 </div>
 <label class="fld">Название шаблона<input id="tname" placeholder="Например, «Зелёный минимал»" value="${esc(A.name||'')}"></label>`;
 $('af').innerHTML=`<button class="btn" id="saveT">${A.editId?'Сохранить изменения':'Сохранить шаблон'}</button>`;
 const redrawD=()=>{$('drf').innerHTML=DRAFT.map((s,i)=>`<div>${Slides.html(s,i,{th:'cus',v:A.v},{mini:true})}</div>`).join('')};
 const fset=(k,val)=>{
  if(k==='fn'||k==='bfn'){const f=FONTS.find(x=>x.name===val);if(!f)return;A.v[k]=f.name;A.v[k==='fn'?'font':'bfont']=f.css}
  else if(['hs','bs','pad'].includes(k))A.v[k]=+(+val/K).toFixed(1);
  else if(k==='w')A.v.w=+val;else A.v[k]=val;
  redrawD();
 };
 $('ab').querySelectorAll('[data-k]').forEach(el=>el.oninput=el.onchange=()=>fset(el.dataset.k,el.value));
 [['sms','ms'],['sal','align'],['spf','pf'],['ssh','shape']].forEach(([id,k])=>$(id).onclick=e=>{const b=e.target.closest('[data-v]');if(!b)return;A.v[k]=b.dataset.v;[...$(id).children].forEach(x=>x.classList.toggle('on',x===b));redrawD()});
 $('sup').onchange=e=>{A.v.upper=e.target.checked;redrawD()};
 $('tname').oninput=e=>{A.name=e.target.value};
 $('saveT').onclick=async()=>{
  const n=$('tname').value.trim();if(!n){$('tname').focus();toast('Назовите шаблон');return}
  try{
   const body={n,d:A.editId?undefined:'Из '+(A.via==='link'?'поста по ссылке':'скриншотов'),v:A.v,spec:A.spec};
   const t=A.editId?await post('/api/templates/'+A.editId,body,'PUT'):await post('/api/templates',body);
   await loadTemplates();
   if(!S.length||A.editId===P.tplId)P.tplId=t.id;
   if(S.length&&A.editId===P.tplId)draw();
   toast('Шаблон «'+n+'» сохранён');A={st:'in'};go('lib');
  }catch(e){toast(e.message)}
 };
}
async function loadTemplates(){try{const u=await api('/api/templates');T=[...u,...BUILTIN]}catch{}}

/* ---------- Слайды ---------- */
const LAY={text:'Текст',textL:'Текст',photo:'Фото',photoW:'Фото',photoBg:'Фото',two:'2× Фото',quote:'Цитата',quoteL:'Цитата'};
const GROUPS={'Текст':['text','textL'],'Фото':['photo','photoW','photoBg'],'2× Фото':['two'],'Цитата':['quote','quoteL']};
const KIND={cover:'Обложка',slide:'Слайд',accent:'Акцент',cta:'Призыв'};
let hist=[],fut=[],VAR={};
const snap=()=>JSON.stringify({S,cur});
function save(){hist.push(snap());if(hist.length>60)hist.shift();fut=[];ur()}
function ur(){$('un').disabled=!hist.length;$('rd').disabled=!fut.length}
function restore(x){const o=JSON.parse(x);S=o.S;cur=Math.min(o.cur,S.length-1);draw();to(cur,true)}
window.undo=()=>{if(!hist.length)return;fut.push(snap());restore(hist.pop());ur();persist()};
window.redo=()=>{if(!fut.length)return;hist.push(snap());restore(fut.pop());ur();persist()};
function draw(){$('car').innerHTML=S.map((s,i)=>`<div class="${i===cur?'cur':''}">${SH(s,i,th())}</div>`).join('');Slides.fitAll($('car'));meta()}
function meta(){const z=+($('car').children[cur]?.querySelector('.sl')?.dataset.fit||1);$('edc').textContent=`${cur+1} / ${S.length}`+(z<0.9?' · текст ужат':'');$('edc').title=z<0.9?'Текст не помещался — шрифт уменьшен. Сократите текст, чтобы вернуть размер':'';[...$('car').children].forEach((d,i)=>d.classList.toggle('cur',i===cur));layRender();persist()}
function redraw1(){const d=$('car').children[cur];if(d){d.innerHTML=SH(S[cur],cur,th());Slides.fitAll(d);meta()}persist()}
const LTH={text:'<i style="width:70%"></i><i></i><i style="width:80%"></i>',textL:'<i style="width:50%"></i><i style="width:90%"></i><i style="width:60%"></i>',photo:'<i class="p" style="width:80%;align-self:center"></i><i style="width:70%;align-self:center"></i><i style="width:50%;align-self:center"></i>',photoW:'<i class="p"></i><i style="width:70%"></i><i style="width:90%"></i>',photoBg:'<i class="p" style="height:48px;background:#8C8A85"></i>',two:'<span style="display:flex;gap:3px"><i class="p" style="flex:1"></i><i class="p" style="flex:1"></i></span><i style="width:70%;align-self:center"></i>',quote:'<b style="color:var(--acc);font:400 20px/.6 serif;align-self:center">“</b><i style="width:80%;align-self:center"></i><i style="width:60%;align-self:center"></i>',quoteL:'<b style="color:var(--acc);font:400 20px/.6 serif">“</b><i style="width:80%"></i><i style="width:60%"></i>'};
let lgroup=null;
function layRender(){
 const s=S[cur];if(!s)return;const L=lOf(s);
 const groups=kOf(s)==='accent'?['Цитата']:['Текст','Фото','2× Фото'];
 if(!groups.includes(lgroup)||!GROUPS[lgroup].includes(L))lgroup=groups.includes(LAY[L])?LAY[L]:groups[0];
 $('ltabs').innerHTML=groups.map(g=>`<button class="${g===lgroup?'on':''}" data-g2="${g}">${g}</button>`).join('');
 $('lrow').innerHTML=GROUPS[lgroup].map(l=>`<button class="${l===L?'on':''}" data-l="${l}" aria-label="Раскладка ${l}">${LTH[l]}</button>`).join('');
}
$('ltabs').onclick=e=>{const b=e.target.closest('[data-g2]');if(!b)return;lgroup=b.dataset.g2;const s=S[cur];if(!GROUPS[lgroup].includes(lOf(s))){save();s.l=GROUPS[lgroup][0];redraw1()}layRender()};
$('lrow').onclick=e=>{const b=e.target.closest('[data-l]');if(!b)return;const s=S[cur];if(lOf(s)===b.dataset.l)return;save();s.l=b.dataset.l;redraw1();layRender()};
window.to=(i,inst)=>{i=Math.max(0,Math.min(S.length-1,i));const c=$('car').children[i];if(!c)return;$('car').scrollTo({left:c.offsetLeft-($('car').clientWidth-c.clientWidth)/2,behavior:inst?'auto':'smooth'})};
$('car').addEventListener('scroll',()=>{const c=$('car'),w=c.children[0]?.clientWidth||1;const i=Math.round(c.scrollLeft/w);if(i!==cur&&i>=0&&i<S.length){cur=i;meta()}},{passive:true});
$('car').addEventListener('keydown',e=>{if(e.key==='ArrowRight')to(cur+1);if(e.key==='ArrowLeft')to(cur-1)});
$('car').addEventListener('click',e=>{const d=e.target.closest('.car>div');if(!d)return;const i=[...$('car').children].indexOf(d);if(i!==cur)to(i);else editTxt(cur)});
window.prevSl=()=>to(cur-1);window.nextSl=()=>to(cur+1);window.editCur=()=>editTxt(cur);
window.dup=()=>{save();S.splice(cur+1,0,JSON.parse(JSON.stringify(S[cur])));if(S[cur+1].k==='cover')S[cur+1].k='slide';cur++;draw();to(cur);toast('Слайд продублирован')};
window.del=()=>{if(S.length<=2){toast('В карусели должно остаться хотя бы 2 слайда');return}save();S.splice(cur,1);cur=Math.min(cur,S.length-1);draw();to(cur,true);toast('Слайд удалён · можно отменить')};
window.addSl=()=>{save();S.splice(cur+1,0,{k:'slide',l:'text',a:'Новый',b:'слайд',c:'Нажмите «Текст», чтобы написать свой.'});cur++;draw();to(cur);toast('Слайд добавлен')};
window.regen=async()=>{
 const s=S[cur];if(kOf(s)==='cta'){toast('Призыв оставили как есть');return}
 const key=s.a+'|'+s.b;
 try{
  if(!VAR[key]?.length){toast('Подбираю варианты заголовка…');const r=await post('/api/carousel/variant',{slide:{a:s.a,b:s.b,c:s.c},tone:P.textMode==='rew'?P.tone:'Экспертный',meaning:P.meaning});VAR[key]=r.variants}
  const v=VAR[key].shift();save();s.a=v.a;s.b=v.b;VAR[s.a+'|'+s.b]=VAR[key];redraw1();toast('Новый вариант заголовка · можно отменить');
 }catch(e){toast(e.message)}
};
let editI=0;
window.editTxt=i=>{editI=i;const s=S[i];$('tA').value=s.a;$('tB').value=s.b;$('tC').value=s.c||'';openS('sh-txt')};
window.saveTxt=()=>{const s=S[editI];if(scr==='ed')save();s.a=$('tA').value;s.b=$('tB').value;s.c=$('tC').value;closeS();if(scr==='plan')planRender();else redraw1();persist()};
$('phStock').onclick=()=>{closeS();if(!PH.stock){toast('Стоковые фото выключены: нет PIXABAY_API_KEY');return}const s=S[cur];if(!isPh(s)){save();s.l='photo'}photoAct(cur,'stock')};
$('phAi').onclick=()=>{closeS();if(!PH.ai){toast('Генерация выключена: нет OPENAI_API_KEY');return}const s=S[cur];if(!isPh(s)){save();s.l='photo'}photoAct(cur,'ai')};
$('phDel').onclick=()=>{closeS();const s=S[cur];if(!s.img&&!s.img2){toast('На слайде нет фото');return}save();s.img=null;s.img2=null;s.src=null;s.credit='';redraw1();toast('Фото убрано · можно отменить')};
$('phin').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;closeS();
 const i=cur;toast('Загружаю фото…');
 try{const u=await upPhoto(f);save();const s=S[i];
  if(lOf(s)==='two'&&s.img&&!s.img2)s.img2=u;else{s.img=u;s.src='own';s.credit=''}
  if(['text','textL','quote','quoteL'].includes(lOf(s))&&kOf(s)!=='accent')s.l='photo';
  if(i===cur)redraw1();else draw();layRender();toast('Фото добавлено')}
 catch(er){toast(er.message)}
};
$('mks').innerHTML=['#F2C27B','#F5A99B','#B9D8F0','#C9E4B4'].map(c=>`<button style="background:${c}" data-c="${c}" aria-label="Цвет ${c}"></button>`).join('');
const setMk=c=>{mk=c;$('app').style.setProperty('--mk',mk);[...$('mks').children].forEach(x=>x.classList.toggle('on',x.dataset.c===c))};
$('mks').onclick=e=>{const b=e.target.closest('[data-c]');if(!b)return;setMk(b.dataset.c);persist()};

/* ---------- План карусели ---------- */
function planRender(){
 $('plb').innerHTML=`<div><b style="font-size:20px">План карусели</b><p class="hint" style="font-size:14px;margin-top:2px">${S.length} слайдов. Проверьте текст до сборки дизайна — нажмите на карточку, чтобы поправить. Картинку можно заменить кнопками рядом с ней, своё фото — в монтаже.</p></div>`+
 S.map((s,i)=>{const k=kOf(s),L=lOf(s),med=!['text','textL','quote','quoteL'].includes(L);
  return `<div class="pcard"><span class="pk${k==='accent'||k==='cta'?' a':''}">${i+1} ${KIND[k]}</span>
  <button data-e="${i}" style="text-align:left;display:flex;flex-direction:column;gap:4px"><h4>${esc(s.a+' '+s.b)}</h4>${s.c?`<p>${fmt(s.c)}</p>`:''}</button>
  ${med?`<div style="display:flex;gap:10px;align-items:flex-end"><div class="pmed">${s.img?`<img src="${esc(s.img)}" alt="" style="filter:none">`:esc(s.ph?'Фото: '+s.ph:'Фото')}</div>
  <div class="pmb" style="flex-direction:column;align-items:flex-start">${PH.stock?`<button data-st="${i}">↻ Сток</button>`:''}${PH.ai?`<button data-ai="${i}">✦ ИИ</button>`:''}${s.src==='stock'&&s.credit?`<small>${esc(s.prov||PH.provider)} · ${esc(s.credit)}</small>`:s.src==='ai'?'<small>Картинка ИИ</small>':''}</div></div>`:''}</div>`}).join('')+(credits().length?`<p class="hint">Фото предоставлены ${PH.provider==='Pexels'?'<a href="https://www.pexels.com" target="_blank" rel="noopener">Pexels</a>':'<a href="https://pixabay.com" target="_blank" rel="noopener">Pixabay</a>'}</p>`:'');
}
let phBusy=0;
async function photoAct(i,kind,btn){
 const s=S[i];if(!s)return;if(btn){btn.disabled=true;btn.textContent='…'}
 try{await needPlan([s]);save();if(kind==='ai'){toast('Рисую картинку…');await aiPhoto(s)}else await stockPhoto(s,true);persist()}
 catch(e){toast(e.message)}
 if(scr==='plan')planRender();else{redraw1();layRender()}
}
$('plb').onclick=e=>{
 const st=e.target.closest('[data-st]');if(st)return photoAct(+st.dataset.st,'stock',st);
 const a=e.target.closest('[data-ai]');if(a)return photoAct(+a.dataset.ai,'ai',a);
 const b=e.target.closest('[data-e]');if(b)editTxt(+b.dataset.e);
};
window.redoPlan=async m=>{
 closeS();
 const tone=P.textMode==='rew'?P.tone:'Экспертный';
 if(m==='media'){const mode=mediaOk(P.media)&&P.media!=='none'?P.media:(PH.stock?'stock':PH.ai?'ai':'none');if(mode==='none'){toast('Нет ключей для стока или ИИ — фото добавляются в монтаже');return}
  if(!S.some(isPh)){toast('В карусели нет слайдов с фото');return}
  save();toast('Подбираю другие картинки…');await fillPhotos(S,mode,true);planRender();toast('Картинки обновлены · можно отменить в монтаже');return}
 $('plb').insertAdjacentHTML('afterbegin','<div class="card steps" id="rdw"><div class="st run"><i></i>'+(m==='heads'?'Переписываю заголовки':'Переписываю текст')+'</div></div>');
 try{
  const r=await post('/api/carousel/redo',{slides:S.map(s=>({k:kOf(s),a:s.a,b:s.b,c:s.c})),scope:m,tone,meaning:P.meaning});
  save();r.slides.forEach((x,i)=>{if(!S[i])return;S[i].a=x.a;S[i].b=x.b;if(m==='text')S[i].c=x.c});
  planRender();persist();toast(m==='text'?'Текст переписан заново · можно отменить в монтаже':'Заголовки переписаны · можно отменить в монтаже');
 }catch(e){$('rdw')?.remove();toast(e.message)}
};

/* ---------- Шаг 3 · Скачать ---------- */
let ready=null;
const canShare=(()=>{try{return !!navigator.canShare&&navigator.canShare({files:[new File([new Blob(['x'])],'a.png',{type:'image/png'})]})}catch{return false}})();
const isTouch=matchMedia('(pointer:coarse)').matches;
const b64file=f=>{const bin=atob(f.data),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return new File([u],f.name,{type:'image/png'})};
function payload(only){const t=th();return {slides:S.map(s=>({k:s.k,l:s.l,a:s.a,b:s.b,c:s.c,img:s.img||null,img2:s.img2||null})),tpl:t.th==='cus'?{th:'cus',v:t.v}:{th:t.th},series:P.series,nick:PR.nick,mk,only,caption:$('cap')?.value||P.cap}}
function saveBlob(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000)}
function pubRender(){
 if(!S.length){
  $('pb').innerHTML=`<div class="empty"><b>Карусель ещё не собрана</b><span>Заберите текст поста и соберите слайды на шаге 2.</span></div>`;
  $('pf').innerHTML=`<button class="btn" onclick="go('${P.src?'work':'ref'}')">${P.src?'К шагу 2':'К шагу 1'}</button>`;return;
 }
 const noPh=S.filter(s=>['photo','photoW','photoBg','two'].includes(lOf(s))&&!s.img).length;
 $('pb').innerHTML=`
 <div class="strip">${S.map((s,i)=>`<div>${SH(s,i,th())}</div>`).join('')}</div>
 <div class="card"><span class="lbl">Файлы</span><div class="fr"><span>${S.length} слайдов · PNG</span><small>1080×1350</small></div><div class="fr"><span>Подпись к посту</span><small>в буфер или caption.txt</small></div></div>
 ${noPh?`<div class="banner">На ${noPh} ${noPh===1?'слайде':'слайдах'} нет фото — они сохранятся текстовыми. Фото добавляются в монтаже кнопкой «Фото».</div>`:''}
 <label class="fld">Подпись к посту<textarea id="cap" rows="6">${esc(P.cap||'')}</textarea></label>
 ${credits().length?`<p class="hint">Фото: ${esc(PH.provider)} · ${credits().map(esc).join(', ')}</p>`:''}
 <div class="card"><span class="lbl">Telegram</span>${TG.connected?`<div class="seg" id="tgm"><button data-v="0" class="${P.tgFiles?'':'on'}">Как фото</button><button data-v="1" class="${P.tgFiles?'on':''}">Как файлы</button></div><p class="hint" style="margin:0">${P.tgFiles?'Оригинальные PNG 1080×1350 без сжатия.':'Удобно сохранить в галерею; Telegram немного сжимает фото.'}</p><div style="display:none"></div><button class="btn dk" id="tgSend" style="height:48px">${TGI.replace('currentColor','#fff')}Отправить в Telegram</button>`
  :TG.configured?`<p class="hint" style="font-size:13px">Подключите Telegram в профиле — и слайды будут приходить вам в чат.</p><button class="btn gr" style="background:var(--bg);height:46px" onclick="go('prof')">Подключить в профиле</button>`
  :`<p class="hint" style="font-size:13px">Чтобы отправлять в Telegram, добавьте токен бота в .env (TELEGRAM_BOT_TOKEN).</p>`}</div>
 <p class="hint">Публикация в Instagram — в следующей версии. Сейчас: сохраните или отправьте слайды и опубликуйте из приложения Instagram.</p>`;
 $('tgm')&&($('tgm').onclick=e=>{const b=e.target.closest('[data-v]');if(!b)return;P.tgFiles=b.dataset.v==='1';persist();pubRender()});
 $('tgSend')&&($('tgSend').onclick=async()=>{const b=$('tgSend'),t0=b.innerHTML;b.disabled=true;b.innerHTML='<span class="spin" style="border-top-color:#fff"></span>Рисую и отправляю…';
  try{const r=await post('/api/telegram/send',{...payload(),asFiles:!!P.tgFiles});published=true;tabs();persist();toast(r.sent+' слайдов отправлено в Telegram')}catch(e){toast(e.message)}
  if($('tgSend')){b.disabled=false;b.innerHTML=t0}});
 Slides.fitAll($('pb'));
 $('cap').oninput=e=>{P.cap=e.target.value;persist()};
 if(ready){
  $('pf').innerHTML=`<button class="btn" id="shr">Сохранить в Фото · ${ready.length}</button><button class="btn gr" id="rst">Готовить заново</button>`;
  $('shr').onclick=async()=>{try{await navigator.share({files:ready});published=true;tabs();persist()}catch(e){if(e.name!=='AbortError')toast('Не удалось открыть «Поделиться»')}};
  $('rst').onclick=()=>{ready=null;pubRender()};
  return;
 }
 $('pf').innerHTML=`<button class="btn" id="go3">Сохранить все слайды</button><button class="btn gr" id="go4">Сохранить активный слайд (${cur+1})</button><button class="lnk" id="cpy" style="align-self:center">Скопировать подпись</button>`;
 $('cpy').onclick=()=>{navigator.clipboard?.writeText($('cap').value).then(()=>toast('Подпись скопирована'),()=>toast('Не удалось скопировать'))};
 const run=async(only,btn)=>{
  const b=$(btn),t0=b.innerHTML;b.disabled=true;b.innerHTML='<span class="spin" style="border-top-color:#fff"></span>Рисую слайды…';
  try{
   if(canShare&&isTouch){
    const r=await post('/api/export',payload(only));
    ready=r.files.map(b64file);pubRender();toast('Готово — нажмите «Сохранить в Фото»');
   }else if(only!=null){
    const r=await post('/api/export',payload(only));saveBlob(b64file(r.files[0]),r.files[0].name);published=true;tabs();
   }else{
    const res=await fetch('/api/export?format=zip',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload())});
    if(!res.ok){const j=await res.json().catch(()=>({}));throw new Error(j.error||'Не удалось нарисовать слайды')}
    saveBlob(await res.blob(),'carousel.zip');published=true;tabs();toast('Скачан архив: слайды и подпись');
   }
  }catch(e){toast(e.message)}finally{if($(btn)){b.disabled=false;b.innerHTML=t0}}persist();
 };
 $('go3').onclick=()=>run(null,'go3');
 $('go4').onclick=()=>run(cur,'go4');
}

/* ---------- Шаблоны ---------- */
function libRender(){
 $('tpls').innerHTML=T.map(t=>`<button class="tpl" data-i="${esc(t.id||t.th)}"><div class="pv">${Slides.html(DEMO,0,t,{mini:true})}</div><b>${esc(t.n)}</b><small>${esc(t.d||(t.id?'Свой шаблон':''))}</small></button>`).join('');
}
function useTpl(k){
 P.tplId=k;const n=tplOf(k).n;persist();
 if(S.length){draw();toast('Шаблон «'+n+'» применён к карусели');go('ed')}
 else if(P.src){toast('Шаблон «'+n+'» выбран');go('work')}
 else toast('Шаблон «'+n+'» выбран — применится на шаге 2');
}
$('tpls').onclick=e=>{
 const b=e.target.closest('[data-i]');if(!b)return;const t=tplOf(b.dataset.i);
 if(!t.id){useTpl(t.th);return}
 $('tplsh').innerHTML=`<div class="grab"></div><h2>${esc(t.n)}</h2>
  <button class="btn" id="tu">Использовать</button><button class="opt2" id="te">Изменить</button><button class="opt2" id="tj">Показать JSON</button><button class="opt2" id="td" style="color:#A3260A">Удалить</button>`;
 openS('sh-tpl');
 $('tu').onclick=()=>{closeS();useTpl(t.id)};
 $('te').onclick=()=>{closeS();A={st:'done',editId:t.id,v:{...t.v},spec:t.spec||{},name:t.n,via:''};go('add')};
 $('tj').onclick=()=>{$('tplsh').innerHTML=`<div class="grab"></div><h2>JSON шаблона</h2><pre style="font-size:11px;background:var(--bg);border-radius:12px;padding:10px;max-height:50vh;overflow:auto;white-space:pre-wrap;margin:0">${esc(JSON.stringify({n:t.n,v:t.v,spec:t.spec},null,1))}</pre><button class="btn gr" style="background:#F3F2EF" onclick="closeS()">Закрыть</button>`};
 $('td').onclick=async()=>{
  if($('td').dataset.c!=='1'){$('td').dataset.c='1';$('td').textContent='Нажмите ещё раз, чтобы удалить';return}
  try{await api('/api/templates/'+t.id,{method:'DELETE'});await loadTemplates();if(P.tplId===t.id)P.tplId='retro';closeS();libRender();toast('Шаблон удалён')}catch(er){toast(er.message)}
 };
};

/* ---------- Парсер ---------- */
let PS={tracked:[],feed:[],acc:'',sort:'date',busy:false};
const nf=n=>n==null?'—':n>=1e6?(n/1e6).toFixed(1).replace('.0','')+'M':n>=1e4?Math.round(n/1e3)+'K':n>=1e3?(n/1e3).toFixed(1).replace('.0','')+'K':String(n);
const ago=t=>{if(!t)return '';const d=Math.floor((Date.now()-t)/86400000);return d<1?'сегодня':d===1?'вчера':d<7?d+' дн. назад':new Date(t).toLocaleDateString('ru-RU',{day:'numeric',month:'short'})};
async function parsLoad(){try{Object.assign(PS,await api('/api/tracked'))}catch(e){toast(e.message)}if(scr==='pars')parsRender()}
function parsRender(){
 let f=PS.feed.filter(p=>!PS.acc||p.nick===PS.acc);
 if(PS.sort==='viral')f=f.filter(p=>p.viral);
 f.sort(PS.sort==='date'?(a,b)=>(b.takenAt||0)-(a.takenAt||0):(a,b)=>b.score-a.score);
 $('psb').innerHTML=`
 <p class="hint" style="font-size:14px">Добавьте аккаунты, которые ведут карусели. Сервис собирает их новые посты и отмечает «залетевшие» — с вовлечённостью вдвое выше обычной для аккаунта.</p>
 <form class="url" id="paF" style="background:#fff"><input id="paIn" placeholder="Ник или ссылка на профиль" autocapitalize="off" autocomplete="off" aria-label="Аккаунт для отслеживания"><button type="submit">${PS.busy?'…':'Добавить'}</button></form>
 ${PS.tracked.length?`<div class="trk">${PS.tracked.map(t=>`<span class="${PS.acc===t.nick?'on':''}${t.error?' err':''}" data-a="${esc(t.nick)}" title="${esc(t.error||'')}">@${esc(t.nick)}<button data-x="${esc(t.nick)}" aria-label="Перестать отслеживать @${esc(t.nick)}">${IC.x}</button></span>`).join('')}</div>`:''}
 ${PS.feed.length?`<div class="seg" id="pso"><button data-v="date" class="${PS.sort==='date'?'on':''}">Новые</button><button data-v="score" class="${PS.sort==='score'?'on':''}">Вовлечённость</button><button data-v="viral" class="${PS.sort==='viral'?'on':''}">Залетевшие</button></div>`:''}
 ${f.length?f.map(p=>`<div class="pp"><div class="th">${p.thumb?`<img src="${esc(p.thumb)}" alt="" loading="lazy">`:''}${p.type==='carousel'?`<b>${p.slides}</b>`:p.type==='video'?'<b>▶</b>':''}</div>
  <div class="in"><small>@${esc(p.nick)} · ${ago(p.takenAt)}</small>${p.viral?`<span class="fire">Залетел ×${p.score}</span>`:''}<p>${esc(p.caption||'Без подписи')}</p>
  <div class="mt"><span>♥ ${nf(p.likes)}</span><span>💬 ${nf(p.comments)}</span>${p.plays?`<span>▶ ${nf(p.plays)}</span>`:''}</div>
  <div class="ac"><button data-rw="${esc(p.url)}">В рерайт</button><button data-tp="${esc(p.url)}">В шаблон</button><a href="${esc(p.url)}" target="_blank" rel="noopener">Открыть</a></div></div></div>`).join('')
 :PS.tracked.length?`<div class="empty" style="padding:30px 10px"><b>${PS.sort==='viral'?'Залетевших пока нет':'Постов пока нет'}</b><span>${PS.tracked.some(t=>t.error)?'У части аккаунтов ошибка сбора — нажмите на ник, чтобы увидеть.':'Сбор идёт автоматически, или нажмите ↻ вверху.'}</span></div>`:''}`;
 $('paF').onsubmit=async e=>{e.preventDefault();const v=$('paIn').value.trim();if(!v||PS.busy)return;PS.busy=true;parsRender();
  try{Object.assign(PS,await post('/api/tracked',{nick:v}));const t=PS.tracked[PS.tracked.length-1];toast(t?.error?'Добавлен, но: '+t.error:'Аккаунт добавлен')}catch(er){toast(er.message)}PS.busy=false;parsRender()};
 $('psb').querySelectorAll('[data-x]').forEach(b=>b.onclick=async e=>{e.stopPropagation();try{Object.assign(PS,await api('/api/tracked/'+encodeURIComponent(b.dataset.x),{method:'DELETE'}));if(PS.acc===b.dataset.x)PS.acc='';parsRender()}catch(er){toast(er.message)}});
 $('psb').querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{const t=PS.tracked.find(x=>x.nick===b.dataset.a);if(t?.error)toast('@'+t.nick+': '+t.error);PS.acc=PS.acc===b.dataset.a?'':b.dataset.a;parsRender()});
 $('pso')&&($('pso').onclick=e=>{const b=e.target.closest('[data-v]');if(b){PS.sort=b.dataset.v;parsRender()}});
 $('psb').querySelectorAll('[data-rw]').forEach(b=>b.onclick=()=>{refState='start';go('ref');analyze({via:'link',url:b.dataset.rw,files:[],thumbs:[]})});
 $('psb').querySelectorAll('[data-tp]').forEach(b=>b.onclick=()=>addStart(b.dataset.tp));
}
$('prf').onclick=async()=>{const b=$('prf');b.disabled=true;b.style.opacity=.4;toast('Собираю новые посты…');try{Object.assign(PS,await post('/api/tracked/refresh'));parsRender();toast('Лента обновлена')}catch(e){toast(e.message)}b.disabled=false;b.style.opacity=1};

document.addEventListener('keydown',e=>{if(e.key==='Escape')closeS()});
document.fonts?.ready.then(()=>{Slides.fitAll(document);if(scr==='ed')meta()});
let rzT=0;addEventListener('resize',()=>{clearTimeout(rzT);rzT=setTimeout(()=>Slides.fitAll(document),200)});
/* iPhone: при открытии клавиатуры приложение ужимается до видимой области, а не прыгает */
if(window.visualViewport){
 let raf=0;const fit=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{document.documentElement.style.setProperty('--vvh',Math.round(visualViewport.height)+'px');if(window.scrollY)window.scrollTo(0,0)})};
 visualViewport.addEventListener('resize',fit);visualViewport.addEventListener('scroll',fit);fit();
}

/* ---------- старт ---------- */
restoreState();setMk(mk);
go(S.length?'ed':P.src?(refState==='done'?'ref':'ref'):'ref');
Promise.all([
 api('/api/fonts').then(f=>FONTS=f).catch(()=>{}),
 api('/api/telegram').then(x=>TG=x).catch(()=>{}),
 api('/api/photos/status').then(x=>{PH=x;if(!mediaOk(P.media))P.media=PH.stock?'stock':PH.ai?'ai':'none'}).catch(()=>{}),
 loadTemplates(),
 api('/api/profile').then(p=>{if(p&&p.cards){Object.assign(PR,p,{st:'done'})}else if(p){Object.assign(PR,p)}}).catch(()=>{}),
 parsLoad()
]).then(()=>{if(!T.some(t=>(t.id||t.th)===P.tplId))P.tplId='retro';go(scr)});
}
