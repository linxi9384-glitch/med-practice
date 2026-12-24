const onlineInterval=15_000
let onlineSince=0, onlineTimer, onlinePending=Promise.resolve(), onlineClock=0
let boardMode='today', boardData, boardSequence=0
const reminderInterval=5_000, reminderCooldowns=new Map()
let reminderPollAt=-Infinity, reminderPolling=false, reminderToastTimer

function sendOnlineTime(){
 const start=onlineSince, end=Date.now(), elapsed=performance.now()-onlineClock
 if(onlineSince){onlineSince=end;onlineClock=performance.now()}
 // Don't count a suspended tab or a system clock change as time online.
 if(!start||end<=start||end-start>22_000||Math.abs(end-start-elapsed)>1500||!navigator.onLine)return onlinePending
 onlinePending=onlinePending.then(()=>requestSync('POST','',[start,end],'online',true)).catch(()=>{})
 return onlinePending
}

function pauseOnlineTime(){
 sendOnlineTime()
 onlineSince=0
 clearInterval(onlineTimer)
 hideReminder()
}

function resumeOnlineTime(){
 if(document.hidden||root.inert||onlineSince||!navigator.onLine)return
 onlineSince=Date.now()
 onlineClock=performance.now()
 onlineTimer=setInterval(()=>{
  if(document.hidden){pauseOnlineTime();return}
  sendOnlineTime()
  if(page==='rank'&&document.querySelector('#rank-content'))readLeaderboard()
 },onlineInterval)
 checkReminders()
}

function startOnlineTime(){
 if(!syncAuth||!syncEndpoints.length)return
 resumeOnlineTime()
 setInterval(()=>checkReminders(true),reminderInterval)
 document.addEventListener('visibilitychange',()=>document.hidden?pauseOnlineTime():resumeOnlineTime())
 window.addEventListener('pagehide',pauseOnlineTime)
 window.addEventListener('pageshow',resumeOnlineTime)
 window.addEventListener('offline',pauseOnlineTime)
 window.addEventListener('online',resumeOnlineTime)
}

function hideReminder(){
 clearTimeout(reminderToastTimer)
 document.getElementById('reminder-toast').textContent=''
}

function canReceiveReminder(){
 return syncAuth&&syncEndpoints.length&&navigator.onLine&&!document.hidden&&!root.inert&&root.querySelector('.quiz')
}

async function checkReminders(periodic=false){
 const now=performance.now()
 if(!canReceiveReminder()||reminderPolling||(!periodic&&now-reminderPollAt<reminderInterval))return
 reminderPollAt=now
 reminderPolling=true
 try{
  const key='medSeenReminders'+account.suffix
  const cursorKey='medReminderCursor'+account.suffix
  const cursor=()=>Number(store.getItem(cursorKey))||0
  const {rows}=await requestSync('GET',`?after=${cursor()}`,undefined,'reminders')
  if(!rows.length||!canReceiveReminder())return
  let seen=[]
  try{seen=JSON.parse(store.getItem(key))||[]}catch{}
  const itemKey=row=>`${row.from}:${row.id}`
  const after=cursor(), fresh=rows.filter(row=>row.cursor?row.cursor>after:!seen.includes(itemKey(row)))
  if(!fresh.length)return
  store.setItem(key,JSON.stringify([...seen,...fresh.filter(row=>!row.cursor).map(itemKey)].slice(-8)))
  store.setItem(cursorKey,Math.max(after,...fresh.map(row=>row.cursor||0)))
  const counts=new Map()
  for(const row of fresh)counts.set(row.from,(counts.get(row.from)||0)+(row.count||1))
  const labels=[...counts].map(([name,count])=>count>1?`${name}（${count} 次）`:name).join('、')
  hideReminder()
  document.getElementById('reminder-toast').textContent=`${labels} 提醒你：别卷了，休息一下吧！`
  reminderToastTimer=setTimeout(hideReminder,6500)
 }catch{}finally{reminderPolling=false}
}

function onlineDuration(seconds){
 const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=seconds%60
 return `${h?`${h} 小时 `:''}${m?`${m} 分钟 `:''}${!h?`${s} 秒`:''}`.trim()
}

function renderLeaderboard(){
 const box=document.querySelector('#rank-content')
 if(!box||!boardData)return
 const rows=boardData.rows.slice().sort((a,b)=>b[boardMode]-a[boardMode]||a.label.localeCompare(b.label))
 box.innerHTML=`<table class="rank-table"><caption>${boardMode==='today'?'按今日在线排序':'按累计在线排序'} · ${esc(boardData.day)}</caption>
 <thead><tr><th scope="col">排名</th><th scope="col">账号</th><th scope="col">今日在线</th><th scope="col">累计在线</th><th scope="col">互动</th></tr></thead>
 <tbody>${rows.map((row,i)=>`<tr class="${row.self?'rank-self':''}"><td>${i+1}</td><th scope="row">${esc(row.label)}${row.self?'<small>你</small>':''}</th><td>${onlineDuration(row.today)}</td><td>${onlineDuration(row.total)}</td><td>${!row.self&&/^r\d+$/.test(row.id)?btn('别卷了','sendReminder(this)','rank-remind',`data-reminder-to="${row.id}"`):'—'}</td></tr>`).join('')}</tbody></table>`
 updateReminderButtons()
}

function updateReminderButtons(){
 const now=performance.now()
 for(const button of document.querySelectorAll('[data-reminder-to]')){
  const until=reminderCooldowns.get(button.dataset.reminderTo)||0
  button.disabled=until>now
  button.textContent=until===Infinity?'发送中…':button.disabled?'已提醒':'别卷了'
 }
}

async function sendReminder(button){
 const to=button.dataset.reminderTo, recipient=boardData?.rows.find(row=>row.id===to&&!row.self)
 if(!recipient||(reminderCooldowns.get(to)||0)>performance.now())return
 const notice=document.getElementById('rank-notice')
 if(boardData.reminderCooldown!==0)reminderCooldowns.set(to,Infinity)
 notice.textContent=`正在提醒 ${recipient.label}…`
 updateReminderButtons()
 try{
  const {cooldown}=await requestSync('POST','',{to,id:crypto.randomUUID()},'reminders')
  if(cooldown>0){
   reminderCooldowns.set(to,performance.now()+cooldown)
   setTimeout(updateReminderButtons,cooldown+50)
  }else reminderCooldowns.delete(to)
  notice.textContent=`已提醒 ${recipient.label}。`
 }catch(error){
  reminderCooldowns.delete(to)
  notice.textContent=error.status===429?'刚提醒过对方，等一分钟再试。':'提醒没发出去，请稍后重试。'
 }finally{updateReminderButtons()}
}

function selectLeaderboard(mode){
 boardMode=mode
 document.querySelectorAll('[data-rank-mode]').forEach(button=>{
  const selected=button.dataset.rankMode===mode
  button.classList.toggle('active',selected)
  button.setAttribute('aria-pressed',selected)
 })
 renderLeaderboard()
}

async function readLeaderboard(){
 const target=document.querySelector('#rank-content')
 if(!target)return
 const sequence=++boardSequence
 try{
  await sendOnlineTime()
  const data=await requestSync('GET','',undefined,'online')
  if(sequence!==boardSequence||target!==document.querySelector('#rank-content'))return
  boardData=data
  renderLeaderboard()
 }catch{
  if(sequence!==boardSequence||target!==document.querySelector('#rank-content'))return
  target.innerHTML='<p role="status">暂时无法连接排行榜。</p>'+btn('重试','readLeaderboard()','link')
 }
}

function leaderboard(box){
 boardData=null
 box.innerHTML=`<section class="rank-card"><h1>在线排行榜</h1><p>仅统计登录后网页在前台、网络可用的时间。每日按北京时间零点切换，累计从此功能上线开始。</p>
 <div class="line rank-actions">${[['today','今日排名'],['total','累计排名']].map(([key,title])=>btn(title,`selectLeaderboard('${key}')`,boardMode===key?'active':'',`data-rank-mode="${key}" aria-pressed="${boardMode===key}"`)).join('')}${btn('刷新','readLeaderboard()','link')}</div>
 <div id="rank-content"><p role="status">正在读取排行榜…</p></div>
 <p class="rank-help">点「别卷了」提醒对方休息。提醒会在对方做题或背题时弹出，1 分钟内有效。</p>
 <div id="rank-notice" role="status"></div></section>`
 readLeaderboard()
}
