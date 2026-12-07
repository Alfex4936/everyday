'use strict';
const $ = (s, r = document) => r.querySelector(s);
const reader = $('#reader'), story = $('#story'), list = $('#entries'), pager = $('#pager');
const resume = $('#resume'), mobile = $('#mobile-archive'), progress = $('#progress'), search = $('#search');
const KEYS = {state:'everyday.dev.read.v1',theme:'everyday.dev.theme.v1'};
function read(key){try{return JSON.parse(localStorage.getItem(key));}catch{return null;}}
function write(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
const old = read(KEYS.state);
const state = {last:typeof old?.last==='string'?old.last:null,
  pos:old?.pos && typeof old.pos==='object'?old.pos:{},
  done:Array.isArray(old?.done)?old.done:[]};
let issues=[], byId=new Map(), selected=null, filter='all', restoreUntil=0, saveTimer, noticeTimer;
let archiveDay=null, calendarMonth=null, days=[], months=[];
const dates=new Map(), calendar=$('#calendar');
history.scrollRestoration='manual';
const done = new Set(state.done);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cleanURL = (url) => {try{const u=new URL(url);return u.protocol==='https:'?u.href:null;}catch{return null;}};
const icon = name => '<svg aria-hidden="true"><use href="#i-'+name+'"/></svg>';
function inline(s){
  const parts=String(s).split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https:\/\/[^\s)]+\)|\*[^*\n]+\*)/g);
  return parts.map((p,i)=>{
    if(i%2===0)return esc(p);
    if(p.startsWith('`'))return '<code>'+esc(p.slice(1,-1))+'</code>';
    if(p.startsWith('**'))return '<strong>'+inline(p.slice(2,-2))+'</strong>';
    if(p.startsWith('*'))return '<em>'+inline(p.slice(1,-1))+'</em>';
    const m=/^\[([^\]]+)\]\((.+)\)$/.exec(p), u=m&&cleanURL(m[2]);
    return u?'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">'+esc(m[1])+' ↗</a>':esc(p);
  }).join('');
}
const goKeywords = new Set('break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var'.split(' '));
const goTypes = new Set('any bool byte comparable complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr'.split(' '));
const goConstants = new Set(['true','false','nil','iota']);
function highlight(raw,lang){
  if(!['go','golang'].includes(lang))return esc(raw);
  const token = /(?<comment>\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)|(?<string>"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*'|\x60[^\x60]*\x60)|(?<number>\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.[\d_]*)?(?:[eE][+-]?[\d_]+)?i?))|(?<word>[\p{L}_][\p{L}\p{N}_]*)|(?<op>:=|==|!=|<=|>=|&&|\|\||<-|\+\+|--|[+\-*\/%&|^!<>=~:])/gu;
  let out='', pos=0;
  for(const m of raw.matchAll(token)){
    const value=m[0], start=m.index;
    out+=esc(raw.slice(pos,start));
    pos=start+value.length;
    let kind;
    if(m.groups.comment)kind='comment';
    else if(m.groups.string)kind='string';
    else if(m.groups.number)kind='number';
    else if(m.groups.op)kind='operator';
    else if(goKeywords.has(value))kind='keyword';
    else if(goTypes.has(value))kind='type';
    else if(goConstants.has(value))kind='constant';
    else if(/^\s*\(/.test(raw.slice(pos)))kind='call';
    else if(raw[start-1]==='.')kind='member';
    else if(/^\s*\./.test(raw.slice(pos)))kind='namespace';
    out+=kind?'<span class="syntax-'+kind+'">'+esc(value)+'</span>':esc(value);
  }
  return out+esc(raw.slice(pos));
}
function renderBody(markdown){
  const blocks=markdown.split(/^\x60\x60\x60([a-z0-9-]*)\s*\n([\s\S]*?)^\x60\x60\x60[ \t]*$/gm);
  const output=[];
  for(let i=0;i<blocks.length;i+=3){
    for(const p of blocks[i].trim().split(/\n\s*\n/)){
      if(!p)continue;
      if(/^\*\*[^\n]+\*\*$/.test(p))output.push('<h3>'+inline(p.slice(2,-2))+'</h3>');
      else if(p.split('\n').every(line=>/^[-*] /.test(line)))output.push('<ul>'+p.split('\n').map(line=>'<li>'+inline(line.slice(2))+'</li>').join('')+'</ul>');
      else if(/^(?:\*\*)?(?:리뷰 체크|운영 체크|실무 체크)(?:\*\*)?:/.test(p))output.push('<aside class="takeaway">'+p.split('\n').map(inline).join('<br>')+'</aside>');
      else if(/^\[[^\]]+\]\(https:\/\/[^\s)]+\)(?: · \[[^\]]+\]\(https:\/\/[^\s)]+\))*$/.test(p))output.push('<p class="sources">'+inline(p)+'</p>');
      else output.push('<p>'+p.split('\n').map(inline).join('<br>')+'</p>');
    }
    if(i+1<blocks.length){const lang=blocks[i+1]||'text',code=blocks[i+2].trimEnd();output.push('<div class="codebox"><div class="code-head"><span>'+esc(lang.toUpperCase())+'</span><button class="copy" data-action="copy" aria-label="코드 복사" title="코드 복사">'+icon('copy')+'</button></div><pre tabindex="0"><code>'+highlight(code,lang)+'</code></pre></div>');}
  }
  return output.join('');
}
function hash(){try{return decodeURIComponent(location.hash.slice(1));}catch{return '';}}
function dayLabel(date){const f=new Intl.DateTimeFormat('ko-KR',{month:'long',day:'numeric',weekday:'short',timeZone:'Asia/Seoul'});return date.slice(0,4)+'년 '+f.format(new Date(date+'T00:00:00+09:00'));}
function entry(x){
  const current=x.id===selected, saved=x.id===state.last;
  const status=current?'보고 있는 글':saved?'마지막 읽은 글':done.has(x.id)?'읽음':'안 읽음';
  return '<a class="entry'+(saved?' saved':'')+'" href="#'+esc(x.id)+'" '+(current?'aria-current="page"':'')+'><time datetime="'+esc(x.date+'T'+x.time+':00+09:00')+'">'+esc(x.time)+'</time><strong>'+esc(x.title)+'</strong><span class="mark" aria-label="'+status+'" title="'+status+'">'+(current||saved?icon('book'):done.has(x.id)?icon('check'):'·')+'</span></a>';
}
function renderList(){
  const q=search.value.trim().toLocaleLowerCase();
  const matches=x=>(filter==='all'||(filter==='unread'?!done.has(x.id):x.tags.includes(filter)))&&
    (!q||q.split(/\s+/).every(term=>x.search.includes(term)));
  const shown=(q?issues:(dates.get(archiveDay)||[])).filter(matches);
  $('#count').textContent=shown.length+'편';
  $('.day-controls').hidden=!!q;
  const i=days.indexOf(archiveDay);
  $('#archive-day').textContent=i>=0?dayLabel(archiveDay):'';
  $('#previous-day').disabled=i<=0; $('#next-day').disabled=i<0||i===days.length-1;
  let day='', html='';
  for(const x of shown){
    if(q&&day!==x.date){day=x.date;html+='<h3 class="group">'+esc(dayLabel(day))+'</h3>';}
    html+=entry(x);
  }
  list.innerHTML=html||'<p class="empty">'+(q?'검색 결과가 없어요.':'이 날짜에 조건과 맞는 글이 없어요.')+'</p>';
}
function browseDay(day,{reset=false}={}){
  if(!dates.has(day))return;
  archiveDay=day;
  if(reset){search.value='';filter='all';for(const b of document.querySelectorAll('.filters button'))b.setAttribute('aria-pressed',String(b.dataset.tag==='all'));}
  mobile.open=true;renderList();list.scrollTop=0;
}
$('#first-day').onclick=()=>browseDay(days[0],{reset:true});
$('#latest-day').onclick=()=>browseDay(days.at(-1),{reset:true});
$('#previous-day').onclick=()=>browseDay(days[days.indexOf(archiveDay)-1]);
$('#next-day').onclick=()=>browseDay(days[days.indexOf(archiveDay)+1]);
function renderCalendar(){
  const [y,m]=calendarMonth.split('-').map(Number);
  $('#month-title').textContent=y+'년 '+m+'월';
  const monthIndex=months.indexOf(calendarMonth);
  $('#previous-month').disabled=monthIndex<=0;$('#next-month').disabled=monthIndex>=months.length-1;
  const start=(new Date(Date.UTC(y,m-1,1)).getUTCDay()+6)%7;
  const end=new Date(Date.UTC(y,m,0)).getUTCDate();
  const items=[];
  for(let n=0;n<start;n++)items.push('<span aria-hidden="true"></span>');
  for(let n=1;n<=end;n++){
    const date=calendarMonth+'-'+String(n).padStart(2,'0'), posts=dates.get(date);
    items.push(posts?'<button type="button" data-day="'+date+'" aria-label="'+esc(dayLabel(date)+' '+posts.length+'편')+'" aria-pressed="'+(date===archiveDay)+'">'+n+'</button>':'<span class="no-post">'+n+'</span>');
  }
  $('#calendar-grid').innerHTML=items.join('');
}
$('#calendar-open').onclick=()=>{
  if(!archiveDay||calendar.open)return;
  calendarMonth=archiveDay.slice(0,7);renderCalendar();calendar.showModal();
  $('#calendar-grid [aria-pressed="true"]')?.focus();
};
$('#calendar-close').onclick=()=>calendar.close();
$('#previous-month').onclick=()=>{calendarMonth=months[months.indexOf(calendarMonth)-1];renderCalendar();if($('#previous-month').disabled)$('#calendar-grid button')?.focus();};
$('#next-month').onclick=()=>{calendarMonth=months[months.indexOf(calendarMonth)+1];renderCalendar();if($('#next-month').disabled)$('#calendar-grid button')?.focus();};
$('#calendar-grid').onclick=e=>{const day=e.target.closest('[data-day]')?.dataset.day;if(day){calendar.close();browseDay(day,{reset:true});}};
function tell(s){const box=$('#toast');box.textContent=s;box.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{box.hidden=true;},1750);}
function changeTheme(theme){document.documentElement.dataset.theme=theme; const use=$('#theme use');if(use)use.setAttribute('href',theme==='dark'?'#i-sun':'#i-moon');$('#theme').setAttribute('aria-label',theme==='dark'?'밝은 테마로 바꾸기':'어두운 테마로 바꾸기');}
changeTheme(read(KEYS.theme)|| (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));
$('#theme').onclick=()=>{const t=document.documentElement.dataset.theme==='dark'?'light':'dark';changeTheme(t);write(KEYS.theme,t);};
function focusSearch(){mobile.open=true;search.scrollIntoView({block:'nearest'});search.focus({preventScroll:true});}
$('#search-jump')?.addEventListener('click',focusSearch);
document.addEventListener('keydown',e=>{
 if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!(e.target instanceof HTMLElement && (e.target.matches('input, textarea, select') || e.target.isContentEditable))){e.preventDefault();focusSearch();}
 if(e.key==='Escape'&&document.activeElement===search)search.blur();
});
function resumeState(){
  const last=byId.get(state.last);
  resume.hidden=$('#reading-memory').hidden=!last;
  if(!last)return;
  resume.title=last.title;
  $('#memory-title').textContent=last.title;
  $('#memory-meta').textContent='마지막 읽은 글 · '+last.date.slice(5).replace('-','.')+' '+last.time+(done.has(last.id)?' · 읽음':'');
}
function pos(){const top=Math.max(0,-reader.getBoundingClientRect().top+12);const max=Math.max(1,reader.offsetHeight-window.innerHeight+24);return {offset:Math.round(top),ratio:Math.min(1,Math.max(0,top/max))};}
function paintProgress(){const n=Math.round(pos().ratio*100);$('i',progress).style.width=n+'%';progress.setAttribute('aria-valuenow',String(n));}
function persist(){state.done=[...done];write(KEYS.state,state);resumeState();}
function onScroll(){
  if(!selected)return;paintProgress();
  const bounds=reader.getBoundingClientRect();
  if(performance.now()<restoreUntil||bounds.top>24||bounds.bottom<75)return;
  clearTimeout(saveTimer);const id=selected;
  saveTimer=setTimeout(()=>{if(id!==selected)return;const changed=state.last!==id;state.last=id;state.pos[id]=pos().offset;persist();if(changed)renderList();},100);
}
function saveCurrent(){clearTimeout(saveTimer);if(selected&&state.last===selected&&performance.now()>=restoreUntil&&reader.getBoundingClientRect().top<=24&&reader.getBoundingClientRect().bottom>=75){state.pos[selected]=pos().offset;persist();}}
function jump(offset=0){
  restoreUntil=performance.now()+350;
  requestAnimationFrame(()=>{reader.focus({preventScroll:true});window.scrollTo({top:Math.max(0,reader.getBoundingClientRect().top+window.scrollY-12+Math.min(offset,Math.max(0,reader.offsetHeight-100))),behavior:'instant'});paintProgress();});
}
function open(id,{move=true,continueAt=false,updateURL=true,record=true}={}){
  const x=byId.get(id);if(!x)return;
  const offset=continueAt?(Number(state.pos[id])||0):0;
  if(selected&&selected!==id)saveCurrent();selected=id;archiveDay=x.date;
  if(record){state.last=id;if(!continueAt)state.pos[id]=0;persist();}
  if(updateURL&&hash()!==id)history.pushState(null,'','#'+id);
  document.title=x.title+' — Everyday';
  story.innerHTML='<article><header class="article-head"><div class="article-meta"><time datetime="'+esc(x.date+'T'+x.time+':00+09:00')+'">'+esc(x.date+' · '+x.time+' KST')+'</time>'+x.tags.map(t=>'<span class="tag '+(t==='Go'?'go':'k8s')+'">'+esc(t)+'</span>').join('')+'<span class="read-time">'+icon('clock')+'약 '+Math.min(9,Math.max(1,Math.ceil(x.body.replace(/https?:\/\/[^\s)]+/g,'').length/700)))+'분</span>'+'</div><h2>'+esc(x.title)+'</h2><p>'+esc(x.summary)+'</p><div class="article-actions"><button class="quiet" data-action="done" aria-pressed="'+done.has(id)+'">'+icon('check')+'<span>'+(done.has(id)?'읽음':'읽음 표시')+'</span>'+'</button><button class="quiet icon-only" data-action="share" title="링크 복사" aria-label="링크 복사">'+icon('link')+'</button></div></header><div class="prose">'+renderBody(x.body)+'</div></article>';
  const i=issues.indexOf(x), prev=issues[i+1], next=issues[i-1];
  const link=(post,label,arrow,side)=>post?'<a class="pager-'+side+'" href="#'+esc(post.id)+'"><small>'+icon(arrow)+label+'</small>'+esc(post.title)+'</a>':'';
  pager.innerHTML=link(prev,'이전 글','arrow-left','previous')+link(next,'다음 글','arrow-right','next');
  pager.hidden=!prev&&!next;
  renderList();resumeState();if(move)jump(offset);else paintProgress();
}
async function clipboard(value){
  if(navigator.clipboard&&window.isSecureContext)return navigator.clipboard.writeText(value);
  const t=document.createElement('textarea');t.value=value;t.style.position='fixed';t.style.opacity='0';document.body.append(t);t.select();const ok=document.execCommand('copy');t.remove();if(!ok)throw Error('clipboard');
}
document.addEventListener('click',async e=>{
  const a=e.target.closest('#entries a, #pager a');
  if(a&&e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();mobile.open=false;open(a.hash.slice(1),{continueAt:a.hash.slice(1)===state.last});return;}
  const button=e.target.closest('[data-action]');if(!button||!selected)return;
  const action=button.dataset.action;
  if(action==='done'){
    if(done.has(selected))done.delete(selected);else done.add(selected);
    state.last=selected;state.pos[selected]=pos().offset;
    button.setAttribute('aria-pressed',String(done.has(selected)));$('span',button).textContent=done.has(selected)?'읽음':'읽음 표시';persist();renderList();
  }else{try{
    const url=new URL(location.href);url.hash=selected;
    await clipboard(action==='share'?url.href:$('pre code',button.closest('.codebox')).textContent);
    tell(action==='share'?'링크를 복사했어요.':'코드를 복사했어요.');
  }catch{tell('복사하지 못했어요. 내용을 선택해 복사해 주세요.');}}
});
$('#home').onclick=e=>{if(issues.length&&!e.ctrlKey&&!e.metaKey){e.preventDefault();open(issues[0].id,{move:false,record:false});restoreUntil=performance.now()+400;window.scrollTo({top:0,behavior:'instant'});}};
resume.onclick=$('#memory-open').onclick=()=>{if(state.last){mobile.open=false;open(state.last,{continueAt:true});}};
search.addEventListener('input',()=>{if(search.value)mobile.open=true;renderList();});
$('.filters').addEventListener('click',e=>{const b=e.target.closest('[data-tag]');if(!b)return;filter=b.dataset.tag;for(const item of document.querySelectorAll('.filters button'))item.setAttribute('aria-pressed',String(item===b));mobile.open=true;renderList();});
window.addEventListener('scroll',onScroll,{passive:true});window.addEventListener('resize',paintProgress);
window.addEventListener('pagehide',saveCurrent);window.addEventListener('hashchange',()=>{const target=byId.has(hash())?hash():issues[0]?.id;if(target&&target!==selected)open(target,{updateURL:false,continueAt:true});});
async function get(path){const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error(path);return r.json();}
(async()=>{
 try{
   const catalog=await get('./data/catalog.json');
   if(!Array.isArray(catalog)||!catalog.every(k=>/^\d{4}-(0[1-9]|1[0-2])$/.test(k)))throw Error('catalog');
   issues=(await Promise.all([...new Set(catalog)].map(k=>get('./data/'+k+'.json')))).flat()
     .filter(x=>x&&/^[a-z0-9-]+$/.test(x.id)&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&/^[0-2]\d:[0-5]\d$/.test(x.time)&&typeof x.body==='string'&&Array.isArray(x.tags))
     .sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)||b.id.localeCompare(a.id));
   if(!issues.length)throw Error('empty');
   for(const x of issues){x.search=[x.title,x.summary,x.body,x.tags.join(' '),x.date].join(' ').toLocaleLowerCase();byId.set(x.id,x);if(!dates.has(x.date))dates.set(x.date,[]);dates.get(x.date).push(x);}
   days=[...dates.keys()].sort();months=[...new Set(days.map(x=>x.slice(0,7)))];
   for(const items of dates.values())items.reverse();
   const direct=byId.has(hash())?hash():null, last=byId.has(state.last)?state.last:null;
   open(direct||last||issues[0].id,{move:!!direct,record:!!direct,continueAt:direct===last&&!!last,updateURL:false});

 }catch{story.innerHTML='<p class="loading" role="alert">글을 불러오지 못했어요. <a href="./">새로고침</a>해 주세요.</p>';}
})();
