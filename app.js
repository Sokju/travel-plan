const $=s=>document.querySelector(s),dlg=$('dialog'),form=$('form'),key='syd26-v1',now=()=>new Date().toLocaleString('sv-SE',{timeZone:'Australia/Sydney'}),esc=v=>String(v||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
function isMapLink(value){
  try{
    const {protocol,host,pathname,username,password}=new URL(value)
    if(protocol!=='https:'||username||password)return false
    if(host==='maps.app.goo.gl')return pathname.length>1
    if(host==='goo.gl')return pathname.startsWith('/maps/')
    if(/^maps\.google\.(com|com\.au|co\.kr)$/.test(host))return true
    return /^(www\.)?google\.(com|com\.au|co\.kr)$/.test(host)&&/^\/maps(\/|$)/.test(pathname)
  }catch{return false}
}
const hosted=document.documentElement.hasAttribute('data-server')
const storageKey=hosted?'travel:'+new URL('.',location.href).pathname:'syd26-v2'
const mapUrl=$('#mapUrl'),dayForm=$('#dayForm'),target=$('#targetDay')
let cached=true
let plan,idx,d=0,busy=false,change=0,conflicting=false

function localPlan(){
  const old=JSON.parse(localStorage.getItem(key))
  if(old)old.forEach((rows,i)=>{
    seed[i].items=rows.map(([time,name,q,memo='',tag='',done])=>({
      time,name,memo,tag,done:!!done,
      url:!q?'':isMapLink(q)?q:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q+', NSW Australia')
    }))
  })
  return {days:seed}
}
function cache(){
  try{localStorage.setItem(storageKey,JSON.stringify(plan));cached=true;$("#statusMsg").textContent=""}
  catch{cached=false;$("#statusMsg").textContent='기기 저장 실패 · 연결이 복구될 때까지 화면을 닫지 마세요.'}
}
function status(message,retry=false){
  $('#sync').textContent=message
  $('#retry').hidden=!retry
  $('#resolve').hidden=!conflicting
}
function save(){
  change++
  plan.pending=hosted
  cache()
  render()
  if(hosted)sync()
  else status(cached?"이 브라우저에만 저장됩니다.":"기기 저장 실패")
}
async function request(options={}){
  const response=await fetch('./api/plan',{cache:'no-store',signal:AbortSignal.timeout(15000),...options})
  if(!response.ok)throw response.status
  return response.json()
}
async function sync(){
  if(!hosted||busy||conflicting||document.querySelector('dialog[open]'))return
  busy=true
  const atStart=change
  status(plan?.pending?'저장 중…':'연결 중…')
  try{
    if(plan?.pending){
      const {version}=await request({method:'PUT',headers:{'Content-Type':'application/json','X-Travel-Edit':'1'},
        body:JSON.stringify({version:plan.version,days:plan.days})})
      plan.version=version
      plan.pending=change!==atStart
      cache()
    }else{
      const latest=await request()
      if(atStart!==change||document.querySelector('dialog[open]'))return
      if(!plan)selectToday(latest)
      plan=latest
      cache()
      render()
    }
    status('서버 저장 완료')
  }catch(error){
    conflicting=error===409
    if(conflicting)status('다른 기기의 변경과 충돌 · 서버 저장 대기 중')
    else if(error===422||error===413)status('저장 실패 · 입력 내용과 길이를 확인하세요.',true)
    else status(plan?.pending?'서버 저장 대기 중':plan?'오프라인 · 마지막 기기 저장본':'서버 연결 실패',true)
  }finally{
    busy=false
    if(change!==atStart)sync()
  }
}
$('#retry').onclick=sync
$('#resolve').onclick=()=>$('#conflict').showModal()
async function resolveConflict(overwrite){
  if(busy||!confirm(overwrite?'서버의 변경 사항을 버리고 내 일정으로 교체할까요?':'기기에 보관한 변경 사항을 버릴까요?'))return
  busy=true
  try{
    const latest=await request()
    if(overwrite)plan.version=latest.version
    else plan=latest
    conflicting=false
    cache()
    render()
    $('#conflict').close()
  }catch{alert('서버 연결을 확인하세요.')}
  finally{busy=false}
  sync()
}
$('#useServer').onclick=()=>resolveConflict(false)
$('#useLocal').onclick=()=>resolveConflict(true)
addEventListener('online',sync)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
$('#clearCache').onclick=async()=>{
  if(plan?.pending||busy)return alert('서버에 저장을 마친 후 지울 수 있습니다.')
  if(!confirm('기기 저장본을 지우고 화면을 닫을까요?'))return
  localStorage.removeItem(storageKey)
  if('caches' in window){
    const prefix='syd26-'+new URL('.',location.href).href
    for(const name of await caches.keys())if(name.startsWith(prefix))await caches.delete(name)
  }
  location.replace('about:blank')
}

function selectToday(data){
  d=Math.max(0,data.days.findIndex(day=>day.date===now().slice(0,10)))
}
function dateLabel(date){
  return date.slice(5).replace('-','.')+' '+'일월화수목금토'[new Date(date+'T00:00:00').getDay()]
}
function render(){
  const days=plan.days,day=days[d],first=days[0].date,last=days.at(-1).date
  $('.date').textContent=first.replaceAll('-','. ')+' — '+(last.startsWith(first.slice(0,7))?last.slice(8):last.replaceAll('-','. '))
  $('nav').innerHTML=days.map(({date},i)=>`<button class="${i===d?'on':''}" onclick="d=${i};render();window.scrollTo(0,0)"><small>DAY 0${i+1}</small>${dateLabel(date)}</button>`).join('')
  $('h2').textContent=day.title
  $('#count').textContent='방문 완료 '+day.items.filter(item=>item.done).length+' / '+day.items.length
  $('#list').innerHTML=day.items.map(({time,name,url,memo,tag,done},i)=>`<article>
    <time>${esc(time)||'—'}</time><input aria-label="${esc(name)} 완료" type=checkbox ${done?'checked':''} onchange="plan.days[d].items[${i}].done=this.checked;save()">
    <div><strong>${esc(name)}</strong><em>${esc(tag)}</em><div class=muted>${esc(memo)}</div></div>
    <div>${isMapLink(url)?'<a target="_blank" rel="noreferrer" href="'+esc(url)+'">지도 ↗</a>':''}<button onclick="edit(${i})">수정</button></div>
    </article>`).join('')||'<p>일정을 추가해 주세요.</p>'
  $('aside').innerHTML=`<div><b>해 질 무렵</b><p>일몰　${esc(day.sunset)||'—'}<br>월출　${esc(day.moonrise)||'—'}</p></div>
    <div><b>비가 온다면</b><p>${esc(day.rain)}</p></div><div><b>이동 경로 확인</b><p><a href="https://transportnsw.info/trip" target="_blank" rel=noreferrer>NSW 대중교통 길찾기 ↗</a></p></div>`
  $('#dayEdit').disabled=$('.head .primary').disabled=false
}
$('#dayEdit').onclick=()=>{
  const day=plan.days[d]
  for(const field of dayForm.elements)if(field.name)field.value=day[field.name]
  $('#dayDialog').showModal()
}
dayForm.onsubmit=e=>{
  e.preventDefault()
  const fields=Object.fromEntries(new FormData(dayForm))
  if(fields.date<=plan.days[d-1]?.date||fields.date>=plan.days[d+1]?.date)return alert('앞뒤 일자 사이의 날짜를 선택하세요.')
  Object.assign(plan.days[d],fields)
  $('#dayDialog').close()
  save()
}
function edit(i){
  idx=i
  mapUrl.setCustomValidity('')
  const item=plan.days[d].items[i]
  ;['time','name','url','memo','tag'].forEach((k,j)=>form.elements[j].value=item?.[k]||'')
  target.replaceChildren(...plan.days.map((day,j)=>new Option(dateLabel(day.date),j,false,j===d)))
  target.onchange()
  $('#del').hidden=$('.actions').hidden=i<0
  $('#up').disabled=i<=0
  $('#down').disabled=i===plan.days[d].items.length-1
  dlg.showModal()
}
mapUrl.oninput=()=>mapUrl.setCustomValidity('')
$('#del').onclick=()=>{
  if(confirm('이 일정을 삭제할까요?')){
    plan.days[d].items.splice(idx,1)
    dlg.close()
    save()
  }
}
function submitItem(action){
  if(!form.reportValidity())return
  const [time,name,url,memo,tag]=Array.from(form.elements).slice(0,5).map(x=>x.value.trim())
  if(!name)return alert('장소 또는 일정을 입력하세요.')
  if(url&&!isMapLink(url)){
    mapUrl.setCustomValidity('Google Maps 공유 링크를 입력하세요.')
    return mapUrl.reportValidity()
  }
  const source=plan.days[d].items,to=Number(target.value),dest=plan.days[to].items
  const original=source[idx],copy=action==='copy'
  if(dest.length>=200&&(!original||copy||to!==d))return alert('하루 최대 200개까지 저장할 수 있습니다.')
  const item={time,name,url,memo,tag,done:!copy&&!!original?.done}
  if(original&&!copy)source.splice(idx,1)
  let pos=dest.findIndex(x=>time&&x.time>time)
  if(original&&to===d){
    if(copy)pos=idx+1
    else if(action==='up')pos=idx-1
    else if(action==='down')pos=idx+1
    else if(original.time===time)pos=idx
  }
  dest.splice(pos<0?dest.length:pos,0,item)
  d=to
  dlg.close()
  save()
}
for(const id of ['up','down','copy'])$('#'+id).onclick=()=>submitItem(id)
target.onchange=()=>$('#up').hidden=$('#down').hidden=Number(target.value)!==d
form.onsubmit=e=>{e.preventDefault();submitItem('save')}
function tick(){$('#clock').textContent='시드니 '+now().slice(11,16)+' AEDT'}
tick()
setInterval(tick,10000)
$('#dayEdit').disabled=$('.head .primary').disabled=true
$('#clearCache').hidden=!hosted
try{plan=JSON.parse(localStorage.getItem(storageKey))||(!hosted&&localPlan())}
catch{if(!hosted)plan={days:seed}}
if(plan){selectToday(plan);render()}
if(hosted)sync()
else status(cached?"이 브라우저에만 저장됩니다.":"기기 저장 실패")
if(location.protocol==='https:'||location.hostname==='localhost')navigator.serviceWorker?.register('./sw.js').catch(()=>$('#statusMsg').textContent='오프라인 준비 실패')
