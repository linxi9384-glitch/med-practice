const onlineInterval=15_000
let onlineSince=0, onlineTimer, onlinePending=Promise.resolve(), onlineClock=0
let boardMode='today', boardData, boardSequence=0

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
}

function startOnlineTime(){
 if(!syncAuth||!syncEndpoints.length)return
 resumeOnlineTime()
 document.addEventListener('visibilitychange',()=>document.hidden?pauseOnlineTime():resumeOnlineTime())
 window.addEventListener('pagehide',pauseOnlineTime)
 window.addEventListener('pageshow',resumeOnlineTime)
 window.addEventListener('offline',pauseOnlineTime)
 window.addEventListener('online',resumeOnlineTime)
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
 <thead><tr><th scope="col">排名</th><th scope="col">账号</th><th scope="col">今日在线</th><th scope="col">累计在线</th></tr></thead>
 <tbody>${rows.map((row,i)=>`<tr class="${row.self?'rank-self':''}"><td>${i+1}</td><th scope="row">${esc(row.label)}${row.self?'<small>你</small>':''}</th><td>${onlineDuration(row.today)}</td><td>${onlineDuration(row.total)}</td></tr>`).join('')}</tbody></table>`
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
 <div id="rank-content"><p role="status">正在读取排行榜…</p></div></section>`
 readLeaderboard()
}
