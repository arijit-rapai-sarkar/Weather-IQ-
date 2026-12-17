const $ = selector => document.querySelector(selector)
const icon = name => `<svg class="icon" aria-hidden="true"><use href="./icons.svg#${name}"/></svg>`
const escapeText = value => String(value ?? '—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const button = (action,title,name='chevron-right') => `<button data-action="${action}" title="${title}" aria-label="${title}">${icon(name)}</button>`
const heading = (name,title,action) => `<div class="heading"><h2>${icon(name)}${title}</h2>${button(action,title+' details')}</div>`
const item = (label,value) => `<div class="item"><span>${escapeText(label)}</span>${escapeText(value)}</div>`
const note = message => `<p class="note">${escapeText(message)}</p>`
const dialog = $('dialog')
for(const el of document.querySelectorAll('[data-icon]')){
  el.innerHTML = icon(el.dataset.icon)
  if(el.title) el.setAttribute('aria-label',el.title)
}

let unit = dashboardPrefs.get('unit') === 'F' ? 'F' : 'C'
const demoStart=new URLSearchParams(location.search).get('demo')==='1'
let preview=demoStart, state, hours, timer, loading = false
const temperature = t => Number.isFinite(t) ? Math.round(unit === 'C' ? t : t*1.8+32)+'°' : '—'
const hourClock = new Intl.DateTimeFormat('en-US',{hour:'numeric',hour12:true})
const minuteClock = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit'})
const time = date => hourClock.format(date)
const fromUTC = timestamp => new Date(/Z|[+-]\d\d:\d\d$/.test(timestamp) ? timestamp : timestamp+'Z')
const dayName = index => index ? new Date(Date.now()+index*86400000).toLocaleDateString('en-US',{weekday:'short'}) : 'Today'
const labels = {storm:'Thunderstorms',rainy:'Rain showers',sunny:'Sunny',partly_cloudy:'Partly cloudy',cloudy:'Cloudy',hazy:'Hazy',night:'Clear night'}

function weather(type){
  if(!Object.hasOwn(labels,type)) type='cloudy'
  const solar = type==='sunny' || type==='partly_cloudy'
  const rain = type==='rainy' || type==='storm'
  return `<svg class="weather ${type}" role="img" aria-label="${labels[type] || 'Cloudy'}" viewBox="0 0 60 56">
  ${solar ? `<g transform="${type==='sunny'?'translate(30 28)':'translate(21 20) scale(.82)'}">
  <path d="M0 -19v-5M0 19v5M19 0h5M-19 0h-5M13.4 13.4l3.6 3.6M-13.4 -13.4l-3.6 -3.6M13.4 -13.4l3.6 -3.6M-13.4 13.4l-3.6 3.6" stroke="#ffc444" stroke-width="3.2" stroke-linecap="round"/>
  <circle r="15" fill="url(#sun)"/></g>` : ''}
  ${type==='night' ? '<path fill="#ffe5a0" d="M40 45A21 21 0 0 1 26 6a22 22 0 0 0 23 31Z"/>' :
    type!=='sunny' ? `<path transform="translate(0 ${rain?-5:2})" fill="url(#cloud)" d="M15 43a10 10 0 1 1 1-20 15 15 0 0 1 29 1 9.5 9.5 0 1 1 0 19Z"/>` : ''}
  ${rain ? '<path class="drops" d="M17 43l-3 6m28-6-3 6" stroke="#59bcff" stroke-width="4" stroke-linecap="round"/>' : ''}
  ${type==='storm' ? '<path fill="#ffd257" d="M29 32l-7 13h7l-3 11 13-16h-8l5-8Z"/>' : type==='rainy' ? '<path d="M29 46l-3 6" stroke="#59bcff" stroke-width="4" stroke-linecap="round"/>' : ''}
  </svg>`
}

function sample(){
  const days = ['storm','rainy','partly_cloudy','sunny','cloudy','rainy','partly_cloudy'].map((condition,i)=>({
    condition,high:[29,28,30,32,31,28,30][i],low:[22,21,23,24,23,22,21][i],
    humidity:[82,79,65,54,67,80,66][i],rainProbability:[85,70,25,5,30,75,20][i],wind:14-i
  }))
  const history = [23,23.4,24.9,26.8,27.2,26.5,25,24.6,26].map((temperature,i)=>({
    temperature,humidity:[91,90,88,81,78,80,84,86,82][i],
    pressure:[1013,1013,1012,1012,1011,1010,1009,1009,1008][i],
    air_quality:[58,61,63,64,66,67,65,62,64][i],
    timestamp:new Date(Date.now()-(8-i)*3600000).toISOString()
  }))
  return {demo:true,current:{temperature:26,humidity:82,pressure:1008,air_quality:64,rain:'Raining',sunlight:'Low'},days,history,
    score:{score:48,label:'Fair',explanation:'High humidity and rain are the main factors lowering this sample score.'}}
}

// Local static dev servers (VS Code Live Server, Vite, http.server) serve on separate ports.
const liveServer = ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
  && /^(55\d{2}|517\d|417\d|300\d|808\d)$/.test(location.port)
const apiBase = liveServer ? location.protocol+'//'+location.hostname+':8000/api/' : '/api/'

async function api(path,body){
  try{
    const res = await fetch(apiBase+path,{signal:AbortSignal.timeout(body?35000:10000),
      ...(body && {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})})
    if(res.ok) return await res.json()
  }catch{}
  return null
}

async function refresh(manual=false,reading=null){
  if(loading) return
  loading=true
  const spinners=document.querySelectorAll('[data-action=refresh]')
  spinners.forEach(b=>b.classList.add('busy'))
  try{
    const [current,health,notifications] = await Promise.all([
      reading || api('weather/current'),api('iot/health'),api('notifications')
    ])
    if(current){
      const [days,history,score] = await Promise.all(['weather/forecast','weather/history?limit=96','analytics/score'].map(p=>api(p)))
      state={current,days:days||[],history:history?.reverse()||[],score}
    }else if(state && !state.demo && !state.empty && (!health || health.device?.lastComm && health.totalReadingsToday)){
      state.stale=true
    }else if(!preview)state={empty:true,current:{},days:[],history:[]}
    // Keep demo timestamps stable across polls so pinned readings stay valid.
    else if(!state?.demo)state=sample()
    if(!state.demo && !state.empty) preview=false
    Object.assign(state,{health,notifications})
    document.dispatchEvent(new CustomEvent('station-check',{detail:{failed:!current&&!health&&!notifications}}))
    // Skip rebuilding charts and the hero during unchanged polling cycles.
    const fingerprint=JSON.stringify([state.current,state.days,state.score,state.history,state.health?.device,state.stale,state.empty,unit,Math.floor(Date.now()/60000)])
    if(manual||fingerprint!==refresh.last){
      render()
      refresh.last=fingerprint
    }
    document.dispatchEvent(new Event('readings'))
    if(manual) toast(state.empty?'No station readings available':state.demo?'No readings · Demo data':state.stale?'Offline · Showing saved readings':'Dashboard refreshed')
  }finally{
    spinners.forEach(b=>b.classList.remove('busy'))
    loading=false
  }
}

function hourly(currentType){
  const {current,days,demo}=state
  if(!days.length) return []
  return Array.from({length:24},(_,i)=>{
    const date=new Date(Date.now()+i*3600000)
    const h=date.getHours()
    const day=days[date.toDateString()===new Date().toDateString()?0:1]||days[0]
    const target=day.low+(day.high-day.low)*(1+Math.cos((h-15)*Math.PI/12))/2
    const blend=Math.min(i/5,1)
    let type=day.condition
    if((h>=19||h<6)&&type==='sunny') type='night'
    if(!i && currentType) type=currentType
    if(demo && i<8) type=['storm','rainy','rainy','cloudy','partly_cloudy','partly_cloudy','cloudy','rainy'][i]
    return {date,type,temp:demo && i<8?[26,25,24,25,27,28,27,26][i]:current.temperature*(1-blend)+target*blend}
  })
}

function chartData(){
  const points=state.history.filter(r=>Number.isFinite(r.temperature))
  const values=points.map(p=>p.temperature)
  const min=Math.min(...values),max=Math.max(...values)
  const y=v=>max===min?46:76-60*(v-min)/(max-min)
  return {points,values,min,max,y}
}

function trend({points,values,min,max,y}){
  if(points.length<2) return note('Waiting for more temperature readings.')
  const x=i=>300*i/(points.length-1)
  let path='M0 '+y(values[0])
  for(let i=1;i<values.length;i++){
    const mid=(x(i)+x(i-1))/2
    path+=` C${mid} ${y(values[i-1])} ${mid} ${y(values[i])} ${x(i)} ${y(values[i])}`
  }
  const ticks=Array.from({length:Math.min(5,points.length)},(_,i)=>{
    const r=points[Math.round(i*(points.length-1)/Math.min(4,points.length-1))]
    const date=fromUTC(r.timestamp)
    return `<span>${state.demo?time(date):minuteClock.format(date)}</span>`
  })
  return `<div><div class="caption">Temperature · ${temperature(min)} – ${temperature(max)}</div>
    <div class="plot">
    <svg class="chart" viewBox="0 0 300 90" preserveAspectRatio="none" aria-label="Temperature history">
    <defs><linearGradient id="curve"><stop stop-color="#45d6ff"/><stop offset=".54" stop-color="#739fff"/><stop offset="1" stop-color="#b693ff"/></linearGradient>
    <linearGradient id="fill" x2="0" y2="1"><stop stop-color="#739fff" stop-opacity=".32"/><stop offset="1" stop-color="#739fff" stop-opacity="0"/></linearGradient></defs>
    <path d="M0 15H300M0 46H300M0 77H300" stroke="#ffffff14" stroke-dasharray="3 5"/>
    <path d="${path}V90H0Z" fill="url(#fill)"/>
    <path class="line" pathLength="1" d="${path}" stroke="url(#curve)" stroke-width="3" fill="none"/>
    <circle class="beacon" cx="300" cy="${y(values.at(-1))}" r="9" fill="#aa99ff55"/><circle cx="300" cy="${y(values.at(-1))}" r="4" fill="#a486ff" stroke="white" stroke-width="2"/></svg>
    <div class="guide" hidden></div><output hidden></output></div>
    <div class="axis">${ticks.join('')}</div></div>`
}

function enableChart({points,y}){
  const plot = $('.plot')
  if(!plot) return
  const guide = plot.querySelector('.guide')
  const label = plot.querySelector('output')
  let lastIndex
  plot.onpointermove = plot.onpointerdown = event=>{
    const bounds = plot.getBoundingClientRect()
    const fraction = Math.max(0,Math.min(1,(event.clientX-bounds.left)/bounds.width))
    const index = Math.round(fraction*(points.length-1))
    if(index===lastIndex && !guide.hidden) return
    lastIndex=index
    const reading = points[index]
    const x = index / (points.length-1)
    guide.hidden = label.hidden = false
    guide.style.left = label.style.left = (100*x)+'%'
    guide.style.setProperty('--point', (100*y(reading.temperature)/90)+'%')
    label.style.transform = 'translateX('+(-100*x)+'%)'
    const at = minuteClock.format(fromUTC(reading.timestamp))
    label.textContent = at+' · '+temperature(reading.temperature)+unit
  }
  plot.onpointerleave = plot.onpointercancel = ()=>{ guide.hidden = label.hidden = true }
}

// Keep scroll position, focus and SVGs across polling and unit changes.
const visibility = new IntersectionObserver(entries=>{
  for(const entry of entries) entry.target.classList.toggle('visible',entry.intersectionRatio>0)
},{threshold:[0,.01]})

function renderForecast(list,entries,kind){
  const daily = kind==='day'
  if(list.firstElementChild?.classList.contains('note')) list.replaceChildren()
  while(list.childElementCount>entries.length){
    visibility.unobserve(list.lastElementChild)
    list.lastElementChild.remove()
  }
  if(!entries.length){
    list.innerHTML=note(daily?'Forecast unavailable.':'Hourly estimates unavailable.')
    return
  }
  entries.forEach((entry,i)=>{
    let card=list.children[i]
    if(!card){
      card=document.createElement('button')
      card.className='forecast'
      card.dataset.action=kind+'-'+i
      list.append(card)
      visibility.observe(card)
    }
    const label=daily?dayName(i):i?time(entry.date):state.demo||state.health?.device?.online?'Now':'Latest'
    const type=daily?entry.condition:entry.type
    if(daily) card.dataset.rain=entry.rainProbability+'%'
    const high=temperature(daily?entry.high:entry.temp)
    const low=daily?temperature(entry.low):''
    if(card.dataset.type!==type || !card.firstChild){
      card.dataset.type=type
      card.innerHTML=label+weather(type)+'<b>'+high+(daily?'<small>'+low+'</small>':'')+'</b>'
      return
    }
    const values=card.lastElementChild
    if(card.firstChild.data!==label) card.firstChild.data=label
    if(values.firstChild.data!==high) values.firstChild.data=high
    if(daily && values.lastChild.textContent!==low) values.lastChild.textContent=low
  })
}

function renderOutlook(today){
  const box=$('#outlookData')
  if(!today){
    box.innerHTML=note(state.empty?'Waiting for a station reading to generate the forecast.':'Forecast unavailable. Try refreshing.')
    return
  }
  const source=state.demo?'Demo forecast':state.stale?'Saved forecast · Offline':'Daily forecast'
  const stat=(name,value)=>`<div><small>${name}</small><strong>${value}</strong></div>`
  const measure=(n,suffix)=>Number.isFinite(n)?n+suffix:'—'
  box.innerHTML=`<div class="outlook-condition">${weather(today.condition)}
    <div><strong>${escapeText(labels[today.condition]||'Conditions unavailable')}</strong><small>${source}</small></div></div>
    ${stat('High / Low',temperature(today.high)+' / '+temperature(today.low))}
    ${stat('Rain chance',measure(today.rainProbability,'%'))}
    ${stat('Humidity',measure(today.humidity,'%'))}
    ${stat('Wind estimate',measure(today.wind,' km/h'))}`
}

function render(){
  const {current:c,days,score,health,demo}=state
  const loc=health?.device?.location
  const cityLabel=demo?'Demo station':loc?[loc.city,loc.state].filter(Boolean).join(', '):'Weather station'
  const devLabel=demo?'Demo station':(health?.device?.name||'Outdoor station')
  $('#city').textContent=cityLabel
  $('#city').dataset.device=devLabel
  const age=Date.now()-Number(fromUTC(c.timestamp))
  const live=!state.empty && !demo && !state.stale && health?.device?.online && age>=-60000 && age<600000
  $('#status').textContent=state.empty?'Offline':demo?'Demo mode':live?'Live':'Last reading'
  $('#status').title=devLabel
  $('#status').classList.toggle('live',!!live)
  document.querySelectorAll('#units button').forEach(b=>b.classList.toggle('selected',b.dataset.action===unit))
  const today=days[0]
  const currentType=platform.overview()
  renderOutlook(today)
  $('#week h2').lastChild.textContent=days.length&&days.length<7?days.length+'-day forecast':'7-day forecast'
  const metric=(name,value,suffix,label)=>`<div>${icon(name)}${value}<em>${suffix}</em><small>${label}</small></div>`
  atmosphere.setWeather(currentType)
  const chart = chartData()
  $('#conditions').innerHTML=heading('activity',demo?'Conditions':live?'Live conditions':'Last conditions','history')+trend(chart)+
    '<div class="metrics">'+metric('droplets',c.humidity==null?'—':Math.round(c.humidity),'%','Humidity')+
    metric('wind',today?.wind??'—',' km/h','Wind est.')+metric('gauge',c.pressure>500?Math.round(c.pressure):'—',' hPa','Pressure')+'</div>'
  enableChart(chart)
  $('#conditions .heading h2').insertAdjacentHTML('afterend',
    `<button class="feed-link" data-action="feed">${icon('radio')}Sensor feed</button>`)
  hours=hourly(currentType)
  renderForecast($('#hourList'),hours,'hour')
  renderForecast($('#days'),days,'day')
  const s=score?.score
  const color=s>=70?'#70e0c5':s>=40?'#f9c969':'#ff8c85'
  $('#score').innerHTML=heading('gauge','Weather score','score')+(score?`
    <div class="row"><div class="ring"><svg viewBox="0 0 100 100" fill="none" stroke-width="7"><circle cx="50" cy="50" r="45" stroke="#303a49"/><circle cx="50" cy="50" r="45" stroke="${color}" stroke-linecap="round" stroke-dasharray="${s} 100" pathLength="100"/></svg>${s}<small>out of 100</small></div>
    <div><strong style="color:${color}">${escapeText(score.label)}</strong><p>${demo?'Rain and high humidity bring down today’s score.':'Based on temperature, humidity, air quality and other factors.'}</p></div></div>`:note('Score unavailable.'))
  platform.airPanel()
  for(const id of ['score','air']) $('#'+id).classList.add('detail')
  const dashboard = $('.dashboard')
  if(!dashboard.classList.contains('ready')){
    dashboard.classList.add('ready','opening')
    setTimeout(()=>dashboard.classList.remove('opening'),1900)
  }
  updateArrows()
}
function updateArrows(){
  const list=$('#hourList')
  $('[data-action=previous]').disabled=list.scrollLeft<2
  $('[data-action=next]').disabled=list.scrollLeft+list.clientWidth>=list.scrollWidth-2
}
$('#hourList').onscroll=updateArrows
window.addEventListener('resize',updateArrows)
function toast(message){
  $('#toast').textContent=message
  $('#toast').classList.add('show')
  clearTimeout(timer)
  timer=setTimeout(()=>$('#toast').classList.remove('show'),3000)
}
function show(title,html){
  dialog.dispatchEvent(new Event('leaveview'))
  dialog.className=''
  $('#title').textContent=title
  $('#content').innerHTML=html
  if(!dialog.open) dialog.showModal()
  dialog.scrollTop=0
}
function settings(){
  show('Settings',item('Temperature','°'+unit)+
    `<button class="item" data-action="toggle" ${atmosphere.reduced.matches?'disabled':''}>Motion effects<span>${atmosphere.reduced.matches?'Reduced by system':atmosphere.still()?'Off':'On'}</span></button>`+
    `<button class="item" data-action="station">Station &amp; location<span>${escapeText($('#city').textContent)}</span></button>`+
    note('The dashboard checks for new readings every minute. Times use your browser’s local time.'))
}
function action(key){
  if(platform.handle(key)) return
  if(key==='close') return dialog.close()
  if(['map','compare','account','assistant'].includes(key)) return explore.open(key)
  if(key==='settings') return settings()
  if(key==='toggle'){
    dashboardPrefs.set('motion',atmosphere.still()?'on':'off')
    atmosphere.motion()
    return settings()
  }
  if(key==='refresh') return refresh(true)
  if(!state) return toast('Connecting to the station…')
  const {days,health,score,current,demo}=state
  const [kind,n]=key.split('-')
  switch(kind){
    case 'C': case 'F':
      if(unit===kind) return
      unit=kind
      dashboardPrefs.set('unit',unit)
      render()
      document.dispatchEvent(new Event('readings'))
      $('.temp')?.classList.add('switched')
      break
    case 'next': case 'previous':
      const list=$('#hourList')
      list.scrollBy({left:(kind==='next'?1:-1)*list.clientWidth,behavior:atmosphere.still()?'instant':'smooth'})
      break
    case 'estimate':
      show('Hourly estimates',note(demo?'These sample hours illustrate the forecast layout.':'Hourly temperatures gradually blend the last reading with a daily temperature curve that peaks at 3 PM. Icons reflect the daily forecast. The station provides daily predictions only.'))
      break
    case 'hour':
      const hour=hours[n]
      show(time(hour.date)+' · '+(demo?'Sample':+n?'Estimate':'Latest reading'),item('Temperature',temperature(hour.temp)+unit)+item('Conditions',labels[hour.type])+note('Hourly estimates use daily forecasts. The first temperature is the latest station reading.'))
      break
    case 'week':
      show('Daily forecast',days.map((d,i)=>`<button class="item" data-action="day-${i}">${dayName(i)}${weather(d.condition)}${temperature(d.high)} / ${temperature(d.low)}${icon('chevron-right')}</button>`).join('')||note('Forecast unavailable.'))
      break
    case 'day':
      const d=days[n]
      show(dayName(+n)+' · '+labels[d.condition],item('High / Low',temperature(d.high)+' / '+temperature(d.low))+item('Rain probability',d.rainProbability+'%')+item('Humidity',d.humidity+'%')+item('Estimated wind',d.wind+' km/h'))
      break
    case 'station':
      const device=health?.device
      const loc=device?.location
      const curLoc=demo?'':(loc?[loc.city,loc.state].filter(Boolean).join(', '):'')
      const curDev=demo?'':(device?.name||'')
      show('Weather station',note(state.empty?'No station readings available.':demo?'Demo mode · Sample weather is shown until sensor readings are available.':$('#city').textContent)+
        item('Station name',demo?'Demo station':(device?.name||'Weather station'))+item('Location',$('#city').textContent)+
        item('Device ID',device?.id)+item('Status',device?.status||'Unavailable')+item('Readings today',health?.totalReadingsToday)+item('Last reading',current.timestamp?fromUTC(current.timestamp).toLocaleString():'None')+
        `<h3>Edit station &amp; location</h3><form id="stationConfigForm" class="credentials">`+
        `<label>Station / Device name (e.g. Home 1, Farm 1)<input name="device_name" maxlength="64" placeholder="Home 1" value="${escapeText(curDev)}"></label>`+
        `<label>Location name (shown on dashboard)<input name="location_name" maxlength="80" placeholder="Kolkata, West Bengal" value="${escapeText(curLoc)}"></label>`+
        `<div class="coords-row"><label>Latitude<input name="latitude" type="number" step="any" min="-90" max="90" value="${Number.isFinite(loc?.lat)?loc.lat:22.738318}"></label>`+
        `<label>Longitude<input name="longitude" type="number" step="any" min="-180" max="180" value="${Number.isFinite(loc?.lng)?loc.lng:88.479709}"></label></div>`+
        `<p id="notice"></p><button type="submit" class="chip primary">Save station &amp; location</button></form>`+
        `<div class="chips"><button class="chip" data-action="feed">${icon('radio')} Sensor feed</button><button class="chip" data-action="map">${icon('map')} Weather map</button><button class="chip" data-action="compare">${icon('arrow-left-right')} Compare weather</button></div>`)
      dialog.className='station-view'
      const form=$('#stationConfigForm')
      form.onsubmit=async e=>{
        e.preventDefault()
        const notice=$('#notice'),btn=form.querySelector('button[type=submit]')
        const dev=form.elements.device_name.value.trim(),locName=form.elements.location_name.value.trim()
        const lat=Number(form.elements.latitude.value),lng=Number(form.elements.longitude.value)
        if(!dev && !locName){notice.textContent='Enter a station name or location name.';return}
        if(!Number.isFinite(lat)||lat<-90||lat>90||!Number.isFinite(lng)||lng<-180||lng>180){notice.textContent='Enter valid latitude and longitude.';return}
        btn.disabled=true;btn.textContent='Saving…';notice.textContent=''
        const updated=await api('station/config',{device_name:dev||null,location_name:locName||null,latitude:lat,longitude:lng})
        if(!updated){btn.disabled=false;btn.textContent='Save station & location';notice.textContent='Could not save station configuration.';return}
        if(state?.health?.device){
          state.health.device.name=updated.device_name||dev||state.health.device.name
          state.health.device.location={lat:updated.lat,lng:updated.lng,city:updated.city,state:updated.state}
        }
        render();toast('Station & location saved');dialog.close();refresh()
      }
      break
    case 'history':
      showSensorHistory()
      break
    case 'score':
      show('Weather score',note(score?.explanation||'No score available.')+(score?.factors||[]).map(f=>item(f.name,Math.round(f.value)+'/100')).join(''))
      break
  }
}
document.addEventListener('click',e=>{
  const target=e.target.closest('[data-action]')
  if(target?.matches('a[href]')){
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return
    e.preventDefault()
  }
  if(target) action(target.dataset.action)
})
dialog.addEventListener('click',e=>{
  const rect=dialog.getBoundingClientRect()
  if(e.target===dialog && (e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom)) dialog.close()
})
dialog.addEventListener('close',()=>{
  if(!dialog.open){
    dialog.dispatchEvent(new Event('leaveview'))
    dialog.className=''
    $('#content').replaceChildren()
  }
})
let pollTimer
function scheduleReadings(){
  clearInterval(pollTimer)
  if(document.hidden) return
  refresh()
  pollTimer=setInterval(()=>refresh(),60000)
}
document.addEventListener('visibilitychange',scheduleReadings)
document.addEventListener('DOMContentLoaded',scheduleReadings)
