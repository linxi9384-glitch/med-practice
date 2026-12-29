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
const next=r.randomRound?btn(last?'下一轮':'下一题','nextRandom()','primary'):last&&r.study?btn('完成背题','delete p.study[r.studyKey??s];home()','primary'):btn(last?(r.exam&&!r.submitted?'交卷':'查看结果'):'下一题',last?'finish()':'jump(r.i+1)','primary')
root.innerHTML=`<section class="quiz"><div class="line">${btn('‹ 返回','home()')}<b>${esc(r.title)}${r.randomRound?`<small class="random-round">第 ${r.randomRound} 轮 · ${r.i+1} / ${r.ids.length}</small>`:`　${r.i+1} / ${r.ids.length}`}</b>${btn(icon('star'),`p.stars['${id}']=!p.stars['${id}'];quiz(false)`,p.stars[id]?'gold':'','aria-label="收藏题目"')}</div><progress value="${r.i+1}" max="${r.ids.length}"></progress><div class="sync-bar">${syncButton()}</div><article><small>${q.t}　·　${questionLocation(q)}${uncertain?' · 答案待核实，不计分':''}${q.homework?`<br>超星 · ${esc(q.homework[0])} 第 ${esc(q.homework[1])} 题`:''}</small><div class="stem">${rich(q.b)}</div>${q.o.length?q.o.map((o,i)=>{let k=letters[i],selected=ans.includes(k);return btn(`<i>${q.labels?.[i]??k}</i><span>${rich(o)}</span>`, `pick('${k}')`,'option '+(reveal&&q.k.includes(k)?'yes':selected?reveal&&!uncertain?'no':'active':''),`aria-pressed="${selected}" ${reveal?'disabled':''}`)}).join(''):r.study?'':`<textarea placeholder="写下你的答案，也可以先口述" oninput="r.answers[current().id]=this.value;save()" ${reveal?'readonly':''}>${esc(ans)}</textarea>`}
${reveal?`<aside><b>${score===undefined?'':score?'回答正确 · ':'回答错误 · '}${q.src}</b><div>${rich(q.a)}</div>${!r.study&&!q.k&&!uncertain&&score===undefined?btn('未掌握','grade(false)')+btn('答对了','grade(true)','primary'):''}</aside>`:!r.exam?btn(q.k?'确认答案':'查看参考答案',q.k?'grade()':`r.show[current().id]=true;quiz(false)`,'primary',q.k&&!ans?'disabled':''): ''}${q.s===4||r.exam&&!r.submitted?'':`${q.note?`<details class="builtin" ${reveal?'open':''}><summary>${reveal?'本题解析':'查看内置解析'}</summary><div>${esc(q.note).replace(/ ([②③④])/g,'<br>$1')}</div></details>`:''}<div id="ai"></div>`}</article>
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

