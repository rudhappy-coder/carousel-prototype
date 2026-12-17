/* Рендер слайда по данным и шаблону. Общий для приложения и серверного экспорта.
   s — слайд {k,l,a,b,c,img,img2,ph,vid}; t — шаблон {th, v?}; o — {mini, total, series, nick, exp} */
(function(){
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=t=>esc(t).replace(/\*([^*]+)\*/g,'<i>$1</i>').replace(/_([^_]+)_/g,'<u>$1</u>');
const lOf=s=>s.l||({cover:'photo',photo:'photo',text:'text',quote:'quote',cta:'text'})[s.t]||'text';
const kOf=s=>s.k||({cover:'cover',photo:'slide',text:'slide',quote:'accent',cta:'cta'})[s.t]||'slide';
const ARR='<svg width="34" height="10" viewBox="0 0 34 10" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M0 5h32M28 1l4 4-4 4"/></svg>';
/* при экспорте слайд без загруженного фото рисуется текстовой раскладкой, чтобы в PNG не было пустых рамок */
const NOPH={photo:'text',photoW:'textL',photoBg:'textL',two:'text'};
function vars(v){
 if(!v)return '';
 const q=x=>String(x).replace(/"/g,"'");
 return ` style="--sbg:${v.bg};--sink:${v.ink};--smk:${v.mk};--sacc:${v.acc};--sfont:${q(v.font)};--sw:${v.w};--spad:${v.pad}px;--shs:${v.hs||24}px;--sbfont:${q(v.bfont||'Inter,sans-serif')};--sbs:${v.bs||12.5}px;--sal:${v.align==='left'?'flex-start':'center'};--sta:${v.align==='left'?'left':'center'};--sup:${v.upper?'uppercase':'none'}"`;
}
function html(s,i,t,o){
 o=o||{};const v=t.v;
 let L=lOf(s);const k=kOf(s);
 if(o.exp&&NOPH[L]&&!s.img)L=NOPH[L];
 const h=`<h3>${esc(s.a)} <span>${esc(s.b)}</span></h3>`;
 const one=n=>{const src=n?s.img2:s.img;return `<div class="ph">${src?`<img src="${esc(src)}" alt="">`:o.mini||o.exp?'':esc(s.ph?'Фото':'Фото')}${s.vid&&!n&&!o.mini?'<b>▶ 0:15</b>':''}</div>`};
 const top=`<small>${o.nick?esc('@'+o.nick):''}</small>`;
 const ft=o.mini?'<div class="ft"></div>':`<div class="ft"><span>${esc(o.series||'')}</span><span>${k==='cover'?ARR:(i+1)+' / '+(o.total||1)}</span></div>`;
 const p=s.c?`<p>${fmt(s.c)}</p>`:'';
 const extra=v?` ms-${v.ms||'marker'} pf-${v.pf||'bw'} sh-${v.shape||'frame'}`:'';
 const cls=`sl ${t.th}${extra} L-${L}${L.startsWith('quote')?' q':''}`;
 const st=vars(v);
 if(L.startsWith('quote'))return `<div class="${cls}"${st}>${top}<div class="c"><em>“</em>${h}</div>${ft}</div>`;
 if(L==='text'||L==='textL')return `<div class="${cls}"${st}>${top}<div class="c">${h}${p}</div>${ft}</div>`;
 if(L==='two')return `<div class="${cls}"${st}>${top}<div class="c"><div class="two">${one(0)}${one(1)}</div>${h}${p}</div>${ft}</div>`;
 if(L==='photoBg'||L==='photoW'||t.th==='case')return `<div class="${cls}"${st}>${top}${one(0)}<div class="c">${h}${p}</div>${ft}</div>`;
 return `<div class="${cls}"${st}>${top}<div class="c">${one(0)}${h}${p}</div>${ft}</div>`;
}
/* Подгонка: если текст не помещается в слайд, блок с текстом плавно уменьшается (до 55%).
   Одинаково работает в редакторе и при экспорте PNG. */
function fit(sl){
 const c=sl.querySelector(':scope>.c');if(!c)return 1;
 c.style.zoom='';let z=1,i=0;
 const over=()=>sl.scrollHeight>sl.clientHeight+1||c.scrollWidth>c.clientWidth+1;
 while(over()&&z>0.56&&i<12){z=+(z-0.05).toFixed(2);c.style.zoom=z;i++}
 sl.dataset.fit=z;return z;
}
function fitAll(root){(root||document).querySelectorAll('.sl').forEach(fit)}
window.Slides={html,lOf,kOf,esc,fmt,fit,fitAll};
})();
