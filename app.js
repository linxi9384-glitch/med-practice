const root=document.querySelector('#app'),store=localStorage, names=['病理生理学','药理学','医学统计学','局部解剖学','习思想'],letters='ABCDEFGH'
let bank,pics,index,p,s,progressKey,subjects,limitedAccount,r,page='home',mode='章节练习',pool,groups,randomPool
let account
const banks=[
 {url:'limited.bin?v=11',key:'medLimitedKey',progress:'medLimitedProgress',suffix:'-limited',limited:true},
 {url:'bank.bin?v=28',key:'medKey',progress:'medProgress',suffix:''},
 {url:'full-extra.bin?v=28',key:'medExtraKey',progress:'medExtraProgress',suffix:'-extra'}
]
const savedAccount=()=>banks.find(entry=>store[entry.key])
const clearAccount=()=>{for(const entry of banks)delete store[entry.key]}
const startup=document.querySelector('#startup')
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
function startupPause(ms){return reducedMotion.matches?Promise.resolve():new Promise(resolve=>setTimeout(resolve,ms))}
async function boot(password){
 root.inert=true
 startup.classList.remove('startup-opening','startup-hidden')
 startup.hidden=false
 let ready=false
 try{
  if(password||savedAccount())ready=await unlock(password)
  else {lock();ready=true}
 }catch{
  lock('加载失败，请刷新后重试')
 }
 if(ready&&!reducedMotion.matches){
  startup.classList.add('startup-opening')
  await startupPause(230)
 }
 startup.classList.add('startup-hidden')
 await startupPause(300)
 startup.hidden=true
 root.inert=false
 if(account)startOnlineTime()
}
const save=()=>{store[progressKey]=JSON.stringify(p);captureProgress()},esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),btn=(label,action,cls='',attr='')=>`<button class="${cls}" onclick="${action}" ${attr}>${label}</button>`, unique=a=>[...new Set(a)], only=()=>bank.filter(q=>q.s===s),done=a=>a.filter(q=>q.id in p.marks).length
const paths={body:'M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M3 9l6 2v4l-2 7m14-13-6 2v4l2 7m-8-7h6',book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',star:'M12 2l3 6.6 7 .9-5.2 5 1.4 7-6.2-3.4-6.2 3.4 1.4-7-5.2-5 7-.9Z',wrong:'M5 3h14v18H5zM3 8h4m-4 8h4m3-7 5 6m0-6-5 6',time:'M3 12a9 9 0 1 0 9-9 9 9 0 0 0-8 5M3 3v6h6m3-2v6l4 2',right:'m9 6 6 6-6 6',heart:'M12 21C-8 8 6-2 12 6c6-8 20 2 0 15M4 12h5l2-3 2 6 2-3h5',pill:'M4 12 12 4a5.65 5.65 0 0 1 8 8l-8 8a5.65 5.65 0 0 1-8-8M8 8l8 8',stat:'M5 20V10m7 10V4m7 16v-7',list:'M4 5h16M4 12h16M4 19h16',target:'M21 12a9 9 0 1 1-9-9m4 9a4 4 0 1 1-4-4m0 4L22 2m-1 4h-3V3',exam:'M6 3h12v18H6zM9 8h6m-6 4h6m-6 4h3',shuffle:'M3 6h3c5 0 6 12 12 12h3l-3-3m3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3l-3-3m3 3-3 3',lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2'}
const icon=k=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`,logo=`<strong class="brand"><img src="genshin-192.png" alt="" width="34" height="34">原神</strong>`
function logout(){
 pauseOnlineTime()
 clearAccount()
 location.reload()
}
async function openBank(entry,password){
 const response=await fetch(entry.url)
 if(!response.ok)throw Error('bank unavailable')
 const bytes=new Uint8Array(await response.arrayBuffer()),api=crypto.subtle
 let raw
 if(password){
  const base=await api.importKey('raw',new TextEncoder().encode(password.trim()),'PBKDF2',false,['deriveBits'])
  raw=new Uint8Array(await api.deriveBits({name:'PBKDF2',salt:bytes.slice(0,16),iterations:600000,hash:'SHA-256'},base,256))
 }else raw=Uint8Array.from(JSON.parse(store[entry.key]))
 const key=await api.importKey('raw',raw,'AES-GCM',false,['decrypt'])
 const data=await api.decrypt({name:'AES-GCM',iv:bytes.slice(16,28)},key,bytes.slice(28))
 const [questions,images]=JSON.parse(new TextDecoder().decode(data))
 if(!questions.length||entry.limited&&questions.some(q=>q.s!==4))throw Error('invalid bank')
 return {questions,images,raw,entry}
}
async function unlock(password){
 let result
 try{
  if(!password)result=await openBank(savedAccount())
  else {
   let problem
   for(const entry of banks){
    try{result=await openBank(entry,password);break}
    catch(e){if(!problem||problem.name==='OperationError')problem=e}
   }
   if(!result)throw problem
  }
 }catch(e){
  if(!password&&e.name==='OperationError'){clearAccount();return lock('请重新输入账号')}
  return lock(e.name==='OperationError'?'账号不存在，请重新输入':'加载失败，请检查网络后刷新')
 }
 account=result.entry
 limitedAccount=!!account.limited
 bank=result.questions;pics=result.images
 subjects=unique(bank.map(q=>q.s))
 index=Object.fromEntries(bank.map(q=>[q.id,q]))
 progressKey=account.progress
 p=JSON.parse(store[progressKey]||'null')||{marks:{},stars:{},runs:{},history:[]}
 s=subjects.includes(p.s)?p.s:subjects[0]
 clearAccount()
 store[account.key]=JSON.stringify([...result.raw])
 await openProgressSync(result.raw)
 home()
 return true
}
function lock(msg=''){root.innerHTML=`<form onsubmit="event.preventDefault();this.querySelector('button').disabled=true;boot(this.elements.pass.value)">${logo}<img src="art.svg" alt=""><h1>登录原神</h1><p>使用同一账号在不同设备继续学习</p><label class="account-label" for="account">账号</label><input id="account" name="pass" type="text" autocapitalize="none" autocomplete="username" spellcheck="false" required><button class="primary">${icon('lock')} 进入题库</button><div role="alert">${msg}</div></form>`}
const syncButton=()=>`<button type="button" class="sync-status" title="点击重试同步" onclick="scheduleSync(0)">${esc(syncStatus)}</button>`
const ungraded=q=>q.ungraded||q.src==='补充解析'
// Numeric IDs are persisted in study/<id>; keep these codes stable across releases.
const studyTypes={'单选题':1,'多选题':2,'判断题':3,'填空题':4,'简答题':5,'名词解释':6,'计算题':7,'论述题':8,'其它':9,'资料题':10,a2:11}
const practiceType=q=>q.special||q.t
const practiceLabel=q=>q.special?q.c:q.t
const standardQuestions=()=>only().filter(q=>!q.special)
const typeKey=q=>1000+q.s*100+studyTypes[practiceType(q)]
// Persist numeric run keys separately from exams and their settings.
const typeRunKey=q=>3000+q.s*100+studyTypes[practiceType(q)]
const chapterName=q=>q.book?q.book[1]:q.s===2?q.c.split('章')[0]+'章':q.c
function chapterRunKey(q){
 if(q.book)return `2${q.s}${String(q.book[0]).padStart(10,'0')}`
 let hash=2166136261
 for(const ch of chapterName(q))hash=Math.imul(hash^ch.codePointAt(0),16777619)
 return `2${q.s}${String(hash>>>0).padStart(10,'0')}`
}
const randomSubjectKey=()=>4000+s
const randomTypeKey=q=>6000+q.s*100+studyTypes[practiceType(q)]
function chapterGroups(items){
 return s===1?pharmChapters(items):unique(items.map(chapterName)).map(name=>items.filter(q=>chapterName(q)===name))
}
function migratePractice(items){
 const old=p.runs[s]
 if(!old||old.exam||!['章节练习','题型专项'].includes(old.title))return
 const focus=old.ids[old.i]
 if(old.title==='题型专项'){
  const q=index[focus]||old.ids.map(id=>index[id]).find(Boolean)
  if(!q)return
  p.runs[typeRunKey(q)]??=old
 }else{
  const seen=new Set(old.ids)
  const matched=chapterGroups(items).filter(g=>g.some(q=>seen.has(q.id)))
  if(!matched.length)return
  for(const g of matched){
   const ids=g.map(q=>q.id),available=new Set(ids)
   const resume=available.has(focus)?focus:ids.find(id=>!(id in old.scores)&&!old.show[id])||ids.find(id=>seen.has(id))
   const select=values=>Object.fromEntries(Object.entries(values).filter(([id])=>available.has(id)))
   p.runs[chapterRunKey(g[0])]??={...old,chapter:undefined,title:chapterName(g[0]),ids,i:ids.indexOf(resume),answers:select(old.answers),show:select(old.show),scores:select(old.scores)}
  }
 }
 delete p.runs[s]
}
const runLabel=run=>`续做 ${run.i+1}/${run.ids.length}`
function chapterStatus(g){
 const run=p.runs[chapterRunKey(g[0])]
 return `<small class="chapter-status">${done(g)} / ${g.length} 题${run?`<br><b>${runLabel(run)}</b>`:''}</small>`
}
function reconcileA2Drafts(a2){
 if(!a2)return
 const isActive=id=>index[id]?.special==='a2'
 for(const [drafts,key] of [[p.runs,typeRunKey(a2)],[p.runs,randomTypeKey(a2)],[p.study,typeKey(a2)]]){
  const run=drafts?.[key]
  if(!run||run.ids.every(isActive))continue
  const ids=run.ids.filter(isActive)
  if(!ids.length){delete drafts[key];continue}
  const focus=run.ids.slice(run.i).find(isActive)||ids.at(-1)
  const restrict=values=>Object.fromEntries(Object.entries(values).filter(([id])=>isActive(id)))
  drafts[key]={...run,ids,i:ids.indexOf(focus),answers:restrict(run.answers),scores:restrict(run.scores),show:restrict(run.show)}
 }
}
function reconcileHomeworkOptions(){
 // Old drafts store letters, so translate the three corrected option sets once per draft.
 for(const draft of [...Object.values(p.runs),...Object.values(p.seq||{}),...Object.values(p.study||{})]){
  if(!draft.ids||draft.homeworkOptions)continue
  const repaired=draft.ids.filter(id=>index[id]?.optionRemap)
  if(!repaired.length)continue
  for(const id of repaired){
   const answer=draft.answers[id]
   if(!answer)continue
   const mapped=[...answer].map(letter=>index[id].optionRemap[letter]).sort().join('')
   if(mapped.length===answer.length)draft.answers[id]=mapped
   else{
    delete draft.answers[id]
    if(!draft.submitted){delete draft.show[id];delete draft.scores[id]}
   }
  }
  draft.homeworkOptions=true
 }
}
function refreshPharmProgress(items){
 reconcileHomeworkOptions()
 reconcileA2Drafts(items.find(q=>q.special==='a2'))
 const sessions=[p.runs[1],p.seq?.[1],p.study?.[1],...unique(items.map(typeKey)).map(key=>p.study?.[key])].filter(Boolean)
 for(const q of items.filter(q=>q.alias)){
  const old=q.alias.id,id=q.id
  for(const values of [p.stars,p.marks]){
   if(!(old in values))continue
   values[id]=values===p.stars?!!(values[old]||values[id]):values[old]&&values[id]!==false
   delete values[old]
  }
  if(cache.has(old)&&!cache.has(id))cache.set(id,cache.get(old))
  for(const run of sessions){
   if(!run.ids.includes(old))continue
   const focus=run.ids[run.i]
   run.ids=unique(run.ids.map(x=>x===old?id:x))
   run.i=run.ids.indexOf(focus===old?id:focus)
   for(const values of [run.answers,run.show,run.scores]){
    if(old in values&&(focus===old||!(id in values)))values[id]=values[old]
    delete values[old]
   }
  }
 }
 // Keep the current question and all answers when extending a saved sequence.
 for(const run of sessions){
  for(const id of Object.keys(run.scores))if(index[id]?.ungraded)delete run.scores[id]
  if(run===p.runs[1])continue
  const focus=run.ids[run.i]
  const list=run.studyKey>=1000?items.filter(q=>typeKey(q)===run.studyKey):sequenceItems()
  if(list.length>run.ids.length&&list.some(q=>q.id===focus)){
   run.ids=list.map(q=>q.id)
   run.i=run.ids.indexOf(focus)
  }
 }
}
function pharmChapters(items){
 const chapters=new Map()
 for(const q of items){
  const n=q.book[0]
  if(!chapters.has(n))chapters.set(n,[])
  chapters.get(n).push(q)
 }
 return [...chapters.keys()].sort((a,b)=>a-b).map(n=>chapters.get(n))
}
function textbookRow(g,i){
 const [n,title,paperPage]=g[0].book
 const heading=!paperPage&&groups[i-1]?.[0].book[2]?'<p class="chapter-heading">补充专题</p>':''
 const detail=paperPage?`<small>教材第 ${paperPage} 页</small>`:''
 return heading+btn(`<i>${paperPage?String(n).padStart(2,'0'):'补'}</i><span>${esc(title)}${detail}</span>${chapterStatus(g)}${icon('right')}`,`openChapter(groups[${i}])`,'row')
}
function chapterRow(g,i){
 if(s===1)return textbookRow(g,i)
 const number=s===4?i:i+(s===2&&i>=7?2:1)
 const badge=number?String(number).padStart(2,'0'):'序'
 let title=g[0].c
 if(s===2)title=title.split('章')[0]+'章'
 if(s===4)title=title.replace(/^第[一二三四五六七八九十]+章\s*/,'')
 return btn(`<i>${badge}</i><span>${esc(title)}</span>${chapterStatus(g)}${icon('right')}`,`openChapter(groups[${i}])`,'row')
}
function typeRow(g,i){
 const q=g[0],type=esc(practiceLabel(q)),bookmark=p.study?.[typeKey(q)],run=p.runs[typeRunKey(q)]
 const random=p.runs[randomTypeKey(q)]
 return `<div class="type-row"><span>${type}<small>已练 ${done(g)} / ${g.length} 题</small></span>
 ${btn(run?'续做':'练题',`openType(groups[${i}])`,'type-practice',`aria-label="${type}练题"`)}
 ${btn(icon('shuffle')+(random?'续刷':'随机'),`openRandom(groups[${i}])`,'type-random',`aria-label="${type}${random?'继续随机':'随机刷题'}"`)}
 ${btn(icon('book')+(bookmark?`续背 ${bookmark.i+1}/${bookmark.ids.length}`:'背题'),`study(groups[${i}])`,'active',`aria-label="${type}背题"`)}</div>`
}
const nav=['练习','错题本','收藏','记录','排行榜'],modes=['章节练习','题型专项','模拟考试']
function home(next='home',sub=s){if(!subjects.includes(sub))return;hideReminder();page=next;applySyncProgress();s=p.s=sub
 const a=only(), standard=a.filter(q=>!q.special)
 if(s===1)refreshPharmProgress(a)
 if(s===0){
  for(const draft of [p.seq?.[0],p.study?.[0]])if(draft)appendRenal(draft,standard)
 }
 migratePractice(standard)
 const resumable=p.runs[s]
 r=(mode===modes[2]&&resumable?.exam?undefined:resumable)||p.seq?.[s];save();const num=done(a),right=a.filter(q=>p.marks[q.id]).length
 root.innerHTML=`<header><div>${logo}<nav>${['home','wrong','star','time','rank'].map((k,i)=>btn(icon(k==='rank'?'stat':i?k:'book')+nav[i],`home('${k}')`,page===k?'active':'')).join('')}</nav>${s===4?'':btn('AI 设置','settings()','link')}${btn(icon('lock'),'logout()','','aria-label="退出账号" title="退出账号"')}</div></header><section><div class="sync-bar">${syncButton()}</div><div class="subjects" ${page==='rank'||subjects.length===1?'hidden':''}>${subjects.map(i=>btn(icon(['heart','pill','stat','body','book'][i])+names[i],`home(page,${i})`,s===i?'active':'')).join('')}</div><div id="content"></div></section>`
 const box=document.querySelector('#content')
 if(page==='rank')return leaderboard(box)
 if(page!=='home'){
 const list=a.filter(q=>page==='wrong'?p.marks[q.id]===false:p.stars[q.id]),history=p.history.filter(x=>x.s===s)
 box.innerHTML=`<h2>${{wrong:'错题本',star:'我的收藏',time:'练习记录'}[page]}</h2>`+(page==='time'?`<p>学习记录随账号同步</p>`+history.map(x=>`<article>${esc(x.title)} · ${esc(x.date)}<p>答对 ${esc(x.good)} / ${esc(x.total)} 题</p></article>`).join(''):(list.length?btn(`随机重练 ${list.length} 题`,`start(pool,true,'复习')`,'primary'):'')+list.map((q,i)=>btn(`<span>${esc(q.b.slice(0,60))}<small>${esc(q.c)} · ${q.t}</small></span>${icon('right')}`,`start([pool[${i}]],false,'复习')`,'row')).join(''))+((page==='time'?history:list).length?'':'<article>本科目暂无记录</article>');pool=list;return}
 box.innerHTML=`<div class="hero"><div><h1>${names[s]}</h1><p>已练 ${num} / ${a.length} 题　 ·　正确率 ${num?Math.round(100*right/num)+'%':'—'}</p><progress value="${num}" max="${a.length}"></progress>${btn(r?'继续'+esc(r.title)+' · '+(r.i+1)+'/'+r.ids.length:icon('book')+'顺序练题',r?'quiz()':'sequence()','primary')}</div><img src="art.svg" alt=""></div><div class="line seq">${btn(icon('book')+(p.study?.[s]?'继续背题 · '+(p.study[s].i+1)+'/'+standard.length:'顺序背题'),'study()','active')}${resumable&&r===resumable?btn(p.seq?.[s]?'继续顺序练题':'顺序练题','sequence()','link'):s===1?'<small>新练习按教材章次排列</small>':'<small>先单选和多选，再练其他题型</small>'}</div><div class="modes">${modes.map((m,i)=>btn(icon(['book','target','exam'][i])+m,`mode=modes[${i}];home()`,mode===m?'active':'')).join('')}</div><div id="options"></div>`
 const el=document.querySelector('#options'),field=mode===modes[0]?'c':'t',items=mode===modes[1]?a:standard
 groups=field==='c'?chapterGroups(items):unique(items.map(practiceType)).map(type=>items.filter(q=>practiceType(q)===type))
 if(mode===modes[2])return examConfig(el)
 const random=btn(icon('shuffle')+(p.runs[randomSubjectKey()]?'继续全科随机':'全科随机刷题'),'openRandom()','link')
 if(s===4&&field==='c')return xiHome(el,random)
 if(s===1&&field==='c'){
  el.innerHTML=`<div class="line"><h2>教材章节 <small>${groups.filter(g=>g[0].book[2]).length}</small></h2>${random}</div>
  <p>按人卫版《药理学》第 10 版排列。各章独立保存进度。</p><div class="rows">${groups.map(chapterRow).join('')}</div>`
  return
 }
 el.innerHTML=`<div class="line"><h2>${field==='c'?'全部章节':'选择题型'} <small>${groups.length}</small></h2>${random}</div><p>${field==='c'?'各章独立保存进度，返回后可以随时续做。':'点对应题型旁的「随机」，每轮不重复，刷完可接着刷下一轮。'}</p><div class="rows">${groups.map(field==='t'?typeRow:chapterRow).join('')}</div>`
}
// runs/<subject> holds the active session; runs/<1000+subject> keeps its exam preferences after submission.
const examKey=()=>1000+s
function examConfig(el){
 groups=groups.map(g=>g.filter(q=>!ungraded(q))).filter(g=>g.length)
 const counts=p.runs[examKey()]?.counts,exam=p.runs[s]
 el.innerHTML=`<article>${exam?.exam?btn(`继续模拟考试 · ${exam.i+1}/${exam.ids.length}`,'resumeRun(s)','primary'):''}<h2>自选题量</h2><p>按科目记住题量。每类随机抽取，填 0 跳过，交卷后查看答案。</p>${groups.map((g,i)=>{
  const type=g[0].t,previous=counts?.[type]
  const value=Math.min(g.length,Number.isInteger(previous)&&previous>=0?previous:i?0:10)
  return `<label class="line">${esc(type)} · ${g.length} 题<input type="number" inputmode="numeric" min="0" max="${g.length}" value="${value}" oninput="countExam(true)"></label>`
 }).join('')}<button class="primary" id="go" onclick="makeExam()"></button></article>`
 countExam()
}
const inputs=()=>[...document.querySelectorAll('input[type=number]')]
function countExam(edited=false){
 const go=document.querySelector('#go'),fields=inputs(),n=fields.reduce((a,x)=>a+Number(x.value),0)
 go.disabled=!n||fields.some(x=>!x.validity.valid)
 go.textContent=go.disabled?'请填写范围内的题量':`${p.runs[s]?.exam?'另开模拟考':'开始模拟考'} · ${n} 题`
 if(!edited)return
 go.dataset.edited='true'
 const prefs=p.runs[examKey()]??={counts:{}}
 fields.forEach((x,i)=>{if(x.validity.valid)prefs.counts[groups[i][0].t]=Number(x.value)})
 save()
}
function shuffle(a){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function makeExam(){start(groups.flatMap((g,i)=>shuffle(g).slice(0,+inputs()[i].value)),false,modes[2])}
function study(group){
 p.study??={}
 const studyKey=group?typeKey(group[0]):s
 const items=group||sequenceItems()
 r=p.study[studyKey]??={study:true,studyKey,ids:items.map(q=>q.id),i:0,title:group?.[0].special?`${practiceLabel(group[0])}背题`:group?'专项背题':'顺序背题',answers:{},scores:{},show:{},homeworkOptions:true}
 if(group)appendRenal(r,items)
 quiz()
}
function sequenceItems(){
 const all=standardQuestions(),choice=q=>['单选题','多选题'].includes(q.t)
 if(s===1)return pharmChapters(all).flat()
 return all.filter(choice).concat(all.filter(q=>!choice(q)))
}
function sequence(){
 p.seq??={}
 const items=sequenceItems()
 r=p.seq[s]??={ids:items.map(q=>q.id),i:0,title:'顺序练题',answers:{},scores:{},show:{},homeworkOptions:true}
 quiz()
}
function appendRenal(draft,items){
 if(s!==0)return
 const saved=new Set(draft.ids)
 for(const q of items)if(q.homework&&!saved.has(q.id))draft.ids.push(q.id)
}
function resumeRun(key){r=p.runs[key];quiz()}
function openChapter(a){const key=chapterRunKey(a[0]);p.runs[key]?resumeRun(key):start(a,false,chapterName(a[0]),a.length,key)}
function openType(a){
 const key=typeRunKey(a[0]),draft=p.runs[key]
 if(!draft)return start(a,true,practiceLabel(a[0])+'专项',a.length,key)
 appendRenal(draft,a)
 resumeRun(key)
}
function openRandom(group){
 const key=group?randomTypeKey(group[0]):randomSubjectKey()
 const ids=(group||standardQuestions().filter(q=>!ungraded(q))).map(q=>q.id)
 if(!ids.length)return
 randomPool=ids
 const saved=p.runs[key]
 if(saved?.randomRound&&saved.ids.every(id=>index[id])&&saved.ids[saved.i])return resumeRun(key)
 const title=group?`${practiceLabel(group[0])} · 随机刷题`:'全科随机刷题'
 p.runs[key]=r={ids:shuffle(ids),i:0,title,randomRound:1,answers:{},scores:{},show:{},homeworkOptions:true}
 quiz()
}
function nextRandom(){
 if(r.i+1<r.ids.length)return jump(r.i+1)
 const previous=r.ids[r.i],ids=shuffle(randomPool)
 if(ids.length>1&&ids[0]===previous){
  const j=1+Math.floor(Math.random()*(ids.length-1))
  ;[ids[0],ids[j]]=[ids[j],ids[0]]
 }
 Object.assign(r,{ids,i:0,randomRound:r.randomRound+1,answers:{},scores:{},show:{}})
 quiz()
}
function start(a,mix,title,n=a.length,key){
 const exam=title===modes[2]
 if(!a.length)return
 if(exam&&p.runs[s]?.exam&&!confirm('另开模拟考试会替换当前试卷。继续吗？'))return
 r={ids:(mix?shuffle(a):a).slice(0,n).map(q=>q.id),i:0,title,exam,answers:{},scores:{},show:{},homeworkOptions:true}
 if(exam)p.runs[s]=r
 else if(key!==undefined)p.runs[key]=r
 quiz()
}
function rich(x){return esc(x).replaceAll('&amp;gt;','&gt;').replaceAll('&amp;lt;','&lt;').replaceAll('\\_','_').replace(/!\[([^\]]*)\]\((.*?)\)/g,(_,alt,f)=>`<img alt="${alt}" src="data:image/png;base64,${pics[f]}">`).replace(/\n+/g,'<br>')}
function current(){
 const q=index[r.ids[r.i]]
 if(!r.chapter||q.c===r.chapter)return q
 const n=q.alias?.c===r.chapter?q.alias.n:q.tests?.find(([c])=>c===r.chapter)?.[1]
 return n?{...q,c:r.chapter,n}:q
}
function questionLocation(q){
 if(!q.book)return `${esc(q.c)}　第 ${q.n} 题`
 const [n,title,paperPage]=q.book
 return `${paperPage?`第 ${n} 章`:'补充专题'} ${esc(title)}`
}
const resumablePractice=()=>r===p.seq?.[s]||Object.values(p.runs).includes(r)
function quiz(top=true){save();const q=current(),id=q.id,ans=r.answers[id]||'',reveal=r.study||r.submitted||r.show[id],score=r.scores[id],last=r.i===r.ids.length-1,uncertain=ungraded(q)
const next=r.randomRound?btn(last?'下一轮':'下一题','nextRandom()','primary'):last&&r.study?btn('完成背题','r.xiKey?delete p.runs[r.xiKey]:delete p.study[r.studyKey??s];home()','primary'):btn(last?(r.exam&&!r.submitted?'交卷':'查看结果'):'下一题',last?'finish()':'jump(r.i+1)','primary')
root.innerHTML=`<section class="quiz"><div class="line">${btn('‹ 返回','home()')}<b>${esc(r.title)}${r.randomRound?`<small class="random-round">第 ${r.randomRound} 轮 · ${r.i+1} / ${r.ids.length}</small>`:`　${r.i+1} / ${r.ids.length}`}</b>${btn(icon('star'),`p.stars['${id}']=!p.stars['${id}'];quiz(false)`,p.stars[id]?'gold':'','aria-label="收藏题目"')}</div><progress value="${r.i+1}" max="${r.ids.length}"></progress><div class="sync-bar">${syncButton()}</div><article><small>${q.t}　·　${questionLocation(q)}${uncertain?' · 答案待核实，不计分':''}${q.homework?`<br>超星 · ${esc(q.homework[0])} 第 ${esc(q.homework[1])} 题`:''}</small><div class="stem">${rich(q.b)}</div>${q.o.length?q.o.map((o,i)=>{let k=letters[i],selected=ans.includes(k);return btn(`<i>${q.labels?.[i]??k}</i><span>${rich(o)}</span>`, `pick('${k}')`,'option '+(reveal&&q.k.includes(k)?'yes':selected?reveal&&!uncertain?'no':'active':''),`aria-pressed="${selected}" ${reveal?'disabled':''}`)}).join(''):r.study?'':`<textarea placeholder="写下你的答案，也可以先口述" oninput="r.answers[current().id]=this.value;save()" ${reveal?'readonly':''}>${esc(ans)}</textarea>`}
${reveal?`<aside><b>${score===undefined?'':score?'回答正确 · ':'回答错误 · '}${q.src}</b><div>${rich(q.a)}</div>${q.s===4?xiTip(q):''}${!r.study&&!q.k&&!uncertain&&score===undefined?btn('未掌握','grade(false)')+btn('答对了','grade(true)','primary'):''}</aside>`:!r.exam?btn(q.k?'确认答案':'查看参考答案',q.k?'grade()':`r.show[current().id]=true;quiz(false)`,'primary',q.k&&!ans?'disabled':''): ''}${q.s===4||r.exam&&!r.submitted?'':`${q.note?`<details class="builtin" ${reveal?'open':''}><summary>${reveal?'本题解析':'查看内置解析'}</summary><div>${esc(q.note).replace(/ ([②③④])/g,'<br>$1')}</div></details>`:''}<div id="ai"></div>`}</article>
${r.randomRound?'':`<details><summary>${r.study?'背题目录':'答题卡'}</summary>${r.ids.map((x,i)=>btn(i+1,`jump(${i})`,x in r.scores?r.scores[x]?'yes':'no':r.answers[x]?'active':'')).join('')}</details>`}<footer>${btn('上一题','jump(r.i-1)','',r.i?'':'disabled')}${r.study?btn('回到首题','jump(0)'):r.exam?(last?'':btn(r.submitted?'查看结果':'交卷','finish()')):btn(resumablePractice()?'保存退出':'结束复习','home()')}${next}</footer></section>`;aiPanel(q);if(top)scrollTo(0,0);checkReminders()}
function jump(i){r.i=i;quiz()}
function pick(k){const q=current(),a=r.answers[q.id]||'';r.answers[q.id]=q.t==='多选题'?(a.includes(k)?a.replace(k,''):[...a,k].sort().join('')):k;quiz(false)}
function grade(ok){const q=current();if(ungraded(q))return;r.show[q.id]=true;p.marks[q.id]=r.scores[q.id]=ok??(r.answers[q.id]===q.k);quiz(false)}
function finish(){
 if(!r.submitted&&r.exam){let blank=r.ids.filter(x=>!r.answers[x]).length;if(!confirm(`还有 ${blank} 题未填写，确认交卷？`))return
 for(const x of r.ids)if(index[x].k)p.marks[x]=r.scores[x]=r.answers[x]===index[x].k;r.submitted=true;save()}
 const pending=r.ids.filter(x=>!(x in r.scores)&&!ungraded(index[x])),good=Object.values(r.scores).filter(Boolean).length,total=Object.keys(r.scores).length
 const exit=r.exam?btn('完成并保存记录','complete()','primary'):pending.length?btn(resumablePractice()?'保存进度并返回':'返回','home()','link'):btn('完成练习','complete()','primary')
 hideReminder()
 root.innerHTML=`<section><article><h1>${esc(r.title)} · 答题结果</h1><p>已判 ${total} 题，答对 ${good} 题，未判 ${pending.length} 题</p>${pending.length?btn(r.submitted?'去自评':'继续作答',`jump(${r.ids.indexOf(pending[0])})`,'primary'):''}${exit}<p>点题号查看详情，绿色为答对，红色为答错。</p>${r.ids.map((x,i)=>btn(i+1,`jump(${i})`,x in r.scores?r.scores[x]?'yes':'no':'')).join('')}</article></section>`;scrollTo(0,0)}
function complete(){
 if(r.exam){
  const scores=Object.values(r.scores)
  p.history.unshift({s,id:crypto.randomUUID(),timestamp:Date.now(),title:r.title,date:new Date().toLocaleString(),good:scores.filter(Boolean).length,total:scores.length})
 }
 if(r===p.seq?.[s])delete p.seq[s]
 else{
  const key=Object.keys(p.runs).find(key=>p.runs[key]===r)
  if(key!==undefined)delete p.runs[key]
 }
 home()
}

// Classroom review for subject 4
const xiOrder=[
 6,
 10,
 16,
 17,
 2,
 4,
 9,
 12,
 8,
 3,
 5,
 7,
 11,
 0,
 1,
 13,
 14,
 15
], xiGuide=[
 "不熟的选择和错判即可，大题读懂。",
 "总论，主要看错判。",
 "02:14　全做。简答2背五个中国特色，简答1与论述分别回答为什么、怎样做。",
 "多选、判断优先，论述可略。",
 "05:50　全做。两道简答合看，第2题写清正确政绩观。",
 "08:11　单选2和多选8对照，总目标两部分都要有。",
 "10:42　全做。四个概念分清，判断4看主体，论述写理念怎样引领发展。",
 "14:10　科技是第一生产力、人才是第一资源、创新是第一动力。看判断。",
 "14:10　多选7、8、9、10、12优先。把选举、协商、决策、管理、监督串起来。",
 "15:53　全做。论述四点按法律体系、行政、司法、社会展开。",
 "17:03　全做。单选2辨根本制度；简答2、3与第五部分论述合背。",
 "20:24　多选和判断，尤其判断2。",
 "21:50　全做。两山理念串联生态文明思想、绿色转型和高质量发展。",
 "23:51　时间紧可略，有余力看客观题。",
 "23:51　时间紧可略。",
 "23:51　时间紧可略。",
 "24:25　全做。单选辨对应，多选2、4、7至10；论述背五个世界，简答会写一带一路。",
 "27:43　全做。单选1，多选2、3、7、9至11，判断3。简答1背三个首句。"
], xiSelected={
 "4c0e7e1c6055": "主体是国内大循环，国内国际双循环相互促进。",
 "2d77e8c67066": "",
 "308ad8e32c1a": "",
 "aa7765407f62": "",
 "786594700ccf": "",
 "13dad49eee3f": "",
 "ae4466215536": "",
 "3217daada41f": "思想演化是长期过程，不能把政治动荡的速度套给思想演化。",
 "87ade1b69099": "",
 "2bdb81172e74": "",
 "d750045217bb": "",
 "782c0c673680": "",
 "bca1ff527999": "",
 "8dbfbb401ceb": "",
 "a3fc017871a0": "",
 "00eed5e8f3eb": "",
 "b2f6ba8bde31": "",
 "56d8c07b74a7": "",
 "715ef085d03d": "课堂补充：在发展、安全、文明之外记全球治理倡议。原题问的是时代课题。",
 "bacab44c4a72": "",
 "327506c143b3": "",
 "a17491bc324e": "",
 "3a0edf19d131": "",
 "727b1e2848bd": "",
 "9c0e154c903b": "",
 "d9d35b0c03f7": "",
 "06919f9c528e": "",
 "03dd33e1b5b5": "周边国家对应亲诚惠容；真实亲诚和正确义利观对应发展中国家。课堂先说全对，随后专讲此题，按卷面判错。",
 "3f2f451df116": "",
 "1cf26da05759": "",
 "52db1de68a23": "",
 "dcff7cc0b7f1": "",
 "a3f4d5e554f7": "",
 "53cead21db17": "",
 "fa34df94b124": "",
 "cb9e7a3610a9": "",
 "e5963f69e426": "",
 "b49bdca7052a": "自我革命引领社会革命，社会革命促进自我革命。引领方向写反了。",
 "349c3aec803e": "题干描述的是自我提高；自我革新强调革故鼎新、推进创新。",
 "48d46dfffeeb": "",
 "c7897830a42c": "",
 "10183d4b7796": "共同富裕需要长期奋斗，错在“很快”。",
 "c889face0397": "",
 "b9aec7197e43": "",
 "4f878363ba0e": "",
 "154a0cb2c111": "党的生命线和根本工作路线是群众路线。",
 "f03db7c66c38": "",
 "e43d2a39bffe": "",
 "9e1f6436461b": "",
 "914a3eaae055": "",
 "54cf5e681458": "绿水青山可以带来金山银山，逆向不能等同。",
 "33b05228459a": "自然保护地应加强保护，不能把开发房地产列为保护举措。",
 "96b091079cff": "应节约资源、发展清洁低碳能源，不能把着力开发传统能源作为方向。",
 "27cb3164670d": "",
 "15e7b9e6243e": "",
 "623c31a32b91": "",
 "49982f1a3e76": "",
 "fea2e745ea19": "",
 "e31aaef3b753": "",
 "b43abf4f77b6": "",
 "e2353890b0be": "",
 "f35b5995516f": "",
 "c95e5caa9072": "",
 "0aea88fb8f53": "",
 "a6087d8248f8": "选举只是一个环节，还要看协商、决策、管理、监督。",
 "2afe7f92808b": "不能简单以国内生产总值增长率论英雄，要看民生、生态等实际成效。",
 "ac124f737b37": "原卷标错，未附解析。复习时注意党的行动指南不能只列马克思列宁主义一项。",
 "198a327e80c6": "党的领导是全面的、系统的、整体的，删去“多元的”。",
 "61d5decb7b58": "",
 "00d76eabf1ae": "",
 "cf472452c6a4": "重大改革要于法有据，需要修改法律的应先修法，先立后破。",
 "4c0192c3af78": "应为教育、科技、人才，第三项不是文化。",
 "d6d4ee7e7abd": "税收、社保、转移支付属于再分配，第三次分配可联想公益慈善。",
 "9d9cb2f90b28": "新征程指向第二个百年奋斗目标。",
 "5c6eb3b8ce90": "机遇与挑战并存，原卷将只谈机遇的表述判错。",
 "90ccedad0e17": "决定性意义对应“两个确立”，区分“两个结合”。",
 "80ffcfbc6401": "更基础、更广泛、更深厚的是文化自信。",
 "0bd3b99825c6": "与群众切身利益关系最密切的是社会安全。",
 "960df3d932e6": "党的绝对领导是建军之本、强军之魂；军事战略指导要联系积极防御。"
}

let xiSets=[]
function xiTip(q){
 const advice=xiSelected[q.id]||({'简答题':'先口述关键词，再对照原答案补充。','论述题':'先列分点，再用材料逐点展开。'}[q.t])
 if(!(q.id in xiSelected))return ''
 const guide=xiGuide[unique(only().map(x=>x.c)).indexOf(q.c)]
 return `<div class="xi-tip"><strong>课堂重点</strong>　${esc(advice||'')}<br>${esc(guide)}</div>`
}
// Use stable virtual chapter keys so restricted accounts can sync each independent session.
function xiKey(i,read){return chapterRunKey({s:4,c:`xi-review-v1:${i}:${read}`})}
function xiStart(i,read){
 const key=xiKey(i,read),[title,items]=xiSets[i]
 if(p.runs[key])return resumeRun(key)
 if(!read)return start(items,false,title,items.length,key)
 r=p.runs[key]={study:true,xiKey:key,title,ids:items.map(q=>q.id),i:0,answers:{},scores:{},show:{}}
 quiz()
}
function xiHome(el,random){
 const all=xiOrder.flatMap(i=>groups[i]),selected=all.filter(q=>q.id in xiSelected)
 xiSets=[['课堂精选',selected],['重点大题',selected.filter(q=>['简答题','论述题'].includes(q.t))],['错判辨析',selected.filter(q=>q.t==='判断题')],['重点多选',xiOrder.slice(0,8).flatMap(i=>groups[i]).filter(q=>q.t==='多选题')]]
 const cards=xiSets.map(([title,items],i)=>{
  const action=(read,label)=>{const draft=p.runs[xiKey(i,read)];return btn(draft?`续${label} ${draft.i+1}`:label+ '题',`xiStart(${i},${read})`,read?'':'active',`aria-label="${title}${label}题"`)}
  return `<div class="xi-set"><span><b>${title}</b><small>已练 ${done(items)} / ${items.length} 题</small></span>${action(false,'练')}${action(true,'背')}</div>`
 }).join('')
 let html=`<div class="line"><h2>课堂重点</h2>${random}</div><div class="xi-grid">${cards}</div><p>先练多选，错判题找出错词再看解析。各专项独立续练，已练题数按全科记录统计。</p>`
 const tiers={0:'重中之重',4:'整章复习',8:'客观题优先',13:'基础回顾',15:'有余力再看'}
 xiOrder.forEach((i,pos)=>{
  if(tiers[pos])html+=`<h2>${tiers[pos]}</h2>`
  html+=`<div class="rows xi-chapter">${chapterRow(groups[i],i)}<p>${esc(xiGuide[i])}</p></div>`
 })
 el.innerHTML=html
}
