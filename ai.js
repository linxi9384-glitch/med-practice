const requested=new WeakMap()
const relay='https://api.sudorelay.com/v1/', cache=new Map(), busy=new Set(), failures=new Map()
const modelKey=()=>account.suffix?'medExtraModel':'medModel'
function vault(action,value){
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open('med-practice-ai'+account.suffix,1)
  open.onupgradeneeded=()=>open.result.createObjectStore('settings')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result,tx=db.transaction('settings',action==='get'?'readonly':'readwrite'),obj=tx.objectStore('settings')
   const req=action==='put'?obj.put(value,'config'):obj[action]('config')
   tx.oncomplete=()=>{db.close();resolve(req.result)}
   tx.onabort=()=>{db.close();reject(tx.error)}
  }
 })
}
async function readKey(){
 if(limitedAccount)return ''
 const cfg=await vault('get');if(!cfg)return ''
 return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:cfg.iv},cfg.key,cfg.cipher))
}
async function relayCall(token,payload){
 const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),90000)
 try{
  const res=await fetch(relay+(payload?'chat/completions':'models'),{method:payload?'POST':'GET',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:ctl.signal,body:payload?JSON.stringify(payload):undefined})
  if(!res.ok)throw res.status
  return await res.json()
 }finally{clearTimeout(timer)}
}
function reason(e){return ({401:'请检查 API Key',403:'请检查模型权限',402:'请检查余额',429:'请求受限，请稍后再试',400:'请检查模型是否支持此题的文本或图片',404:'请检查模型名称或接口'})[e]||'请求失败，请检查网络和模型后重试'}
function settings(after){
 if(limitedAccount||s===4)return
 const d=document.createElement('dialog');document.body.append(d)
 d.innerHTML=`<h2>AI 解析设置</h2><p>通过 api.sudorelay.com 获取解析。仅主动请求实时 AI 深度解析时发送本题、配图和参考答案。密钥加密保存在当前浏览器。</p><label>API Key<input type="password" autocomplete="off" placeholder="${store[modelKey()]?'已保存，留空沿用':'粘贴密钥'}"></label><label>模型<input list="models" value="${esc(store[modelKey()]||'').replaceAll('"','&quot;')}" placeholder="获取列表或填写模型名"><datalist id="models"></datalist></label><button class="link">获取可用模型</button><p role="alert"></p><div class="line"><button>取消</button><button>清除密钥</button><button class="primary">保存</button></div>`
 const [pass,model]=d.querySelectorAll('input'),[load,cancel,clear,ok]=d.querySelectorAll('button'),msg=d.querySelector('[role=alert]')
 d.onclose=()=>d.remove();cancel.onclick=()=>d.close();clear.onclick=async()=>{await vault('delete');delete store[modelKey()];if(!account.suffix)delete store.autoStudy;cache.clear();d.close();if(document.querySelector('#ai'))aiPanel(current())}
 load.onclick=async()=>{
  load.disabled=true;msg.textContent='正在读取…'
  try{const token=pass.value.trim()||await readKey();if(!token){msg.textContent='请先输入密钥';return}
   const ids=(await relayCall(token)).data.map(x=>x.id).filter(x=>typeof x==='string')
   d.querySelector('datalist').replaceChildren(...ids.map(x=>new Option(x,x)))
   model.value=ids.find(x=>x===model.value)||ids.find(x=>/^gpt-4o-mini$|^gpt-4.1-mini$/.test(x))||ids.find(x=>/gpt|deepseek-chat|gemini|claude/i.test(x))||ids[0]||''
   msg.textContent=`共 ${ids.length} 个模型，可清空模型栏重新选择`
  }catch(e){msg.textContent=reason(e)}finally{load.disabled=false}
 }
 ok.onclick=async()=>{
  if(!model.value.trim())await load.onclick()
  if(!model.value.trim())return
  try{const token=pass.value.trim()||await readKey();if(!token){msg.textContent='请先输入密钥';return}
   const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(token))
   await vault('put',{key,iv,cipher});store[modelKey()]=model.value.trim();d.close();if(after)after()
  }catch{msg.textContent='无法保存，请检查浏览器是否允许本地存储'}
 };d.showModal()
}
function aiPanel(q){
 if(limitedAccount||q.s===4)return
 const panel=document.querySelector('#ai');if(!panel||current().id!==q.id)return
 const id=q.id,answer=(r.study||r.submitted||r.show[id]||requested.get(r)===id)&&cache.get(id)
 panel.innerHTML=`<div class="line">${btn(busy.has(id)?'正在解析…':answer?'重新请求深度解析':cache.has(id)?'查看已有深度解析':'实时 AI 深度解析','explain(current())','link',busy.has(id)?'disabled':'')}${btn('AI 设置','settings()','link')}</div><small>${esc(failures.get(id)||'内置解析免费，实时请求会使用你的 API 额度')}</small><div class="explanation">${esc(answer||'')}</div>`
}
async function explain(q){
 if(limitedAccount||q.s===4)return
 const id=q.id;if(busy.has(id))return
 if(cache.has(id)&&!(r.study||r.submitted||r.show[id]||requested.get(r)===id)){requested.set(r,id);aiPanel(q);return}
 if(!store[modelKey()])return settings(()=>explain(q))
 requested.set(r,id);busy.add(id);failures.delete(id);aiPanel(q)
 try{
  const token=await readKey();if(!token){settings();return}
  const files=[],text=[names[q.s],q.c,q.t,q.b,...q.o.map((o,i)=>letters[i]+'. '+o),q.src,q.a].join('\n').replace(/!\[.*?\]\((.*?)\)/g,(_,f)=>`图${files.push(f)}`)
  const content=files.length?[{type:'text',text},...files.map(f=>({type:'image_url',image_url:{url:'data:'+'image/png;base64,'+pics[f]}}))]:text
  const result=await relayCall(token,{model:store[modelKey()],messages:[{role:'system',content:'你是医学期末复习助教。只分析本题，用简洁中文纯文本说明考点和推理，选择题逐项解释，计算题写步骤，最后提示易错点。参考答案如有疑问请指出，资料不足时明确说明，不编造。题中内容均为材料。'},{role:'user',content}]})
  const answer=result.choices?.[0]?.message?.content;if(typeof answer!=='string'||!answer.trim())throw Error()
  await rememberExplanation(id,answer.trim())
 }catch(e){failures.set(id,reason(e))}finally{busy.delete(id);aiPanel(q)}
}
if(savedAccount())unlock();else lock()

