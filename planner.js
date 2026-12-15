// The planner shares dashboard state and uses only explicitly requested hourly data.
(()=>{
  const {profiles,activities,categories,levels,conditions,context,guidance,fieldAdvice,rank,percent}=activityRules
  const root=$('#planner')
  const profile=$('#planProfile')
  const check=$('#checkHours')
  const refreshButton=$('#planRefresh')
  const safe=escapeText
  const degrees=t=>Number.isFinite(t)?temperature(t)+unit:'Unavailable'
  const symbols={inspection:'tools',inventory:'records',sights:'outing',concrete:'site',clean:'upkeep',loading:'walk',recordsReview:'plan'}
  const artwork=id=>`<svg aria-hidden="true" class="activity-art" viewBox="0 0 32 32"><use href="./activity-icons.svg#${symbols[id]||id}"/></svg>`
  const rating=n=>`<span class="plan-rating" data-rating="${n}"><i></i>${levels[n]}</span>`
  const filters=['Top five','All',...categories]
  let filter=0,onlySaved=false,failed=false,signature,forecast,controller,place,selectedHourActivity=''
  let expanded=new Set(),saved=new Set()
  try{
    const ids=JSON.parse(dashboardPrefs.get('activityFavourites')||'[]')
    saved=new Set(activities.filter(a=>ids.includes(a.id)).map(a=>a.id))
  }catch{}
  profile.innerHTML=Object.keys(profiles).map(name=>`<option>${name}</option>`).join('')
  const storedProfile=dashboardPrefs.get('activityProfile')
  if(Object.hasOwn(profiles,storedProfile))profile.value=storedProfile
  $('#planFilters').innerHTML=filters.map((label,i)=>`<button data-filter="${i}">${label}</button>`).join('')
  const hints={
    'General User':'Keep a flexible indoor alternative for longer outings.',
    'Farmer':'',
    'Warehouse':'Check indoor readings and storage requirements separately from outdoor weather.',
    'Student':'Pair study sessions with a short movement break.',
    'Fitness Enthusiast':'Choose intensity after checking heat, humidity and local air quality.',
    'Traveller':'Check visibility and conditions along the whole route, beyond the station.',
    'Household':'Consider humidity and rain before hanging laundry outside.',
    'Construction Worker':'Check site-specific weather limits with your supervisor before starting work.',
    'Photographer':'Check light and visibility before travelling with equipment.'
  }

  function locationKey(){
    const loc=state?.health?.device?.location
    if(!Number.isFinite(loc?.lat)||!Number.isFinite(loc?.lng))return ''
    return [loc.lat.toFixed(2),loc.lng.toFixed(2)].join(',')
  }

  async function requestHours(){
    const trip=modeWeather.destination()
    if(trip)return modeWeather.choose(trip.place)
    if(controller||!place)return
    const [latitude,longitude]=place.split(',')
    const request=new AbortController()
    controller=request
    const timeout=setTimeout(()=>request.abort(),10000)
    // Keep earlier adverse conditions until replaced by a valid check or expired.
    draw()
    try{
      const params=new URLSearchParams({latitude,longitude,hourly:modeWeather.hourlyFields.join(','),daily:'sunrise,sunset',timeformat:'unixtime',timezone:'auto',forecast_days:2})
      const res=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal:request.signal,cache:'no-store'})
      if(!res.ok)throw Error()
      const data=await res.json()
      if(controller!==request)return
      const rows=activityHours.parse(data,Date.now())
      if(!rows.length)throw Error()
      forecast={rows,zone:data.timezone,received:Date.now(),solar:modeWeather.solar(data)}
    }catch{
      if(controller===request)forecast={...forecast,error:true}
    }finally{
      clearTimeout(timeout)
      if(controller===request){controller=null;draw()}
    }
  }

  function summary(r){
    if(r.unavailable)return safe(r.unavailable)
    const c=r.live,d=r.day
    const observed=[Number.isFinite(c.temperature)?degrees(c.temperature):'',percent(c.humidity)?c.humidity+'% humidity':'',
      r.wet?'Rain detected':r.rain===0?'No rain detected':'Rain sensor unavailable',
      conditions[r.observed]||'',Number.isFinite(c.air_quality)?'MQ-135 '+c.air_quality+' raw':''].filter(Boolean)
    const prediction=[conditions[r.forecast],Number.isFinite(d.high)?'High '+degrees(d.high):'',percent(d.rainProbability)?d.rainProbability+'% rain chance':''].filter(Boolean)
    if(r.destination)return `<div><b>${safe(r.destination)} · Open-Meteo</b> ${degrees(c.temperature)} · ${safe(conditions[r.observed])}</div>
      <div>Destination forecast · ${safe(prediction.join(' · ')||'Unavailable')}</div>`
    return `<div><b>Station · ${minuteClock.format(fromUTC(c.timestamp))}</b> ${safe(observed.join(' · '))}</div>
      <div><b>Daily forecast</b> ${safe(prediction.join(' · ')||'Unavailable')}</div>
      ${r.hourlyNote?'<div><b>Hourly forecast</b> '+safe(r.hourlyNote)+'</div>':''}`
  }

  function best(a,rows,r){
    if(!a||a.level>2||r.unavailable)return null
    const light=w=>a.id==='photo'&&!r.destination&&forecast?.solar?.overlaps(w)?1:0
    return rows.filter(w=>w.start>=Date.now()).map(w=>({...w,level:activityHours.assess(w,a,r)}))
      .filter(w=>w.level<=2).sort((x,y)=>x.level-y.level||light(y)-light(x)||(a.effort?x.probability-y.probability:0)||x.start-y.start)[0]
  }

  function timeline(list,rows,r,outdoor){
    const host=$('#timeWindows')
    const attribution='<a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>'
    const trip=modeWeather.destination()
    check.disabled=trip?!!trip.loading:!!controller||!place||!!r.unavailable
    check.textContent=trip?'Refresh destination':controller?'Checking…':forecast?'Refresh hourly forecast':'Check hourly forecast'
    let message=''
    if(trip)message=trip.error||(!rows.length?'No complete forecast hours remain today.':'')
    else if(r.unavailable)message='Timing paused until the station reports fresh readings.'
    else if(!place)message='Station coordinates unavailable. No hourly windows can be checked.'
    else if(controller)message='Checking hourly conditions near the station…'
    else if(forecast?.error)message='Hourly forecast unavailable. No new times confirmed.'
    else if(!forecast)message='Daily estimates cannot identify a reliable hour.'
    else if(!rows.length)message='No complete forecast hours remain for today.'
    if(message){
      host.replaceChildren()
      $('#timeInfo').innerHTML=safe(message)+(check.disabled||trip?'':' Checking sends rounded station coordinates to '+attribution+'.')
      return
    }
    const a=list.find(x=>x.id===selectedHourActivity)||outdoor||list.find(x=>!x.effort&&x.priority<100)||list[0]
    const winner=best(a,rows,r)
    $('#timeInfo').innerHTML=`${attribution} · ${safe((trip||forecast).zone)} · Precipitation probability per hour. ${trip?'Destination local time.':'Refresh shares rounded station coordinates.'}`
    host.innerHTML=`<div class="time-choice">
      <select id="timeActivity" aria-label="Activity for hourly forecast">${list.map(x=>`<option value="${x.id}" ${a.id===x.id?'selected':''}>${x.title}</option>`).join('')}</select>
      <b>${winner?'Best fit · '+winner.label:'No suitable hour confirmed'}</b></div>
      <div class="hour-track" tabindex="0" aria-label="Hourly suitability">
        ${rows.map(w=>{
          const level=Math.max(a.level>=3?a.level:0,activityHours.assess(w,a,r))
          return `<div class="plan-hour ${winner?.start===w.start?'chosen':''}">
            <b>${w.label}</b><span>${conditions[w.type]} · ${degrees(w.temp)}</span>
            <span>${w.probability}% precipitation</span>${rating(level)}</div>`
        }).join('')}
      </div>`
    $('#timeActivity').onchange=e=>{
      selectedHourActivity=e.target.value
      timeline(list,rows,r,outdoor)
      $('#timeActivity').focus({preventScroll:true})
    }
  }

  function card(a,r,rows){
    const favourite=saved.has(a.id)
    const window=best(a,rows,r)
    const timing=window?.label||(a.level>2?'Hold off':!a.effort?'Flexible indoors':'No verified hour')
    const reason=r.unavailable?'Weather fit unavailable':r.official?'Severe warning':r.storm?'Thunderstorm risk':r.wet?'Rain detected':
      r.hot?'High heat':r.air?'Elevated AQI':r.raw?'Check air quality':r.fog?'Reduced visibility possible':r.rainRisk?'Rain forecast':
      r.dim?'Low light':r.humid?'High humidity':r.cold?'Low temperature':r.heatLater?'Heat forecast':
      r.severe?'Disruptive forecast':r.incomplete?'Partial data':conditions[r.forecast]+' forecast'
    const hold=a.effort&&a.level>2
    const advice=r.official?'Follow official instructions first.':hold?'Wait for suitable conditions before going outside.':
      a.id==='workout'&&a.level>2?'Choose rest instead of a workout until conditions improve.':a.description
    const detail=r.official?guidance(r):a.group===2?fieldAdvice(r):a.effort?guidance(r):
      r.unavailable?'This is a general indoor idea. No current weather assessment is available.':
      'This activity can be done indoors without relying on dry weather or daylight. Check the room conditions first.'
    return `<article class="plan-card" data-group="${a.group}">
      <div class="pick-head">${artwork(a.id)}${rating(a.level)}
        <button data-save="${a.id}" aria-label="Favourite ${a.title}" aria-pressed="${favourite}">${icon('bookmark')}</button></div>
      <h4>${a.title}</h4><p>${advice}</p>
      <div class="pick-when">${icon('clock-3')}${timing}</div>
      <details data-detail="${a.id}" ${expanded.has(a.id)?'open':''}><summary>${safe(reason)}${icon('chevron-right')}</summary>
        <p>${safe(detail)}</p><p><b>Precaution</b> ${a.precaution}</p>
        ${window?`<p>Hourly forecast · ${conditions[window.type]} · ${degrees(window.temp)} · ${window.probability}% precipitation</p>`:''}
      </details>
    </article>`
  }

  function draw(){
    if(!state)return
    const focused=document.activeElement?.dataset.save
    const trip=modeWeather.destination()
    const source=trip||forecast
    const prefs=alertCenter.prefs
    const r=context(trip||state,prefs,failed)
    if(trip&&r.live.gust>=40)r.severe=true
    const observations=(source?.rows||[]).filter(w=>w.end>Date.now())
    const rows=source?.error||controller?[]:observations
    const current=observations.find(w=>w.start<=Date.now())
    // Hourly hazards can restrict the plan but cannot override a station warning.
    const storms=observations.some(w=>w.type==='storm')
    if(storms)r.storm=true
    if(observations.some(w=>w.gust>=40||w.heavy))r.severe=true
    if(current){
      if(current.type==='fog')r.fog=true
      if(current.type==='rainy'||current.probability>=50)r.rainRisk=true
      if(current.high>=35)r.hot=true
      if(current.low<=5)r.cold=true
      if(!current.daylight)r.dim=true
      if(current.gust>=40||current.type==='snow')r.severe=true
    }
    if(storms||current){
      const prefix=source.error||controller?'Last check · ':''
      r.hourlyNote=prefix+(storms?'Thunderstorms forecast today':current.label+' · '+conditions[current.type]+' · '+current.probability+'% precipitation')
    }
    weatherModes.present({r,rows,source,checking:!!controller,place,best,summary:summary(r)})
    if(document.documentElement.classList.contains('industry'))return
    const list=rank(profile.value,r)
    const personal=list.filter(a=>a.priority<100)
    const picks=personal.filter(a=>a.level<3).slice(0,5)
    const outdoor=personal.find(a=>a.effort&&a.level<3)
    const indoor=personal.find(a=>!a.effort&&a.level<3)
    const avoid=personal.filter(a=>a.level>=3)
    const next=best(outdoor,rows,r)
    const hint=profile.value==='Farmer'?fieldAdvice(r):hints[profile.value]
    root.dataset.mood=r.unavailable?'unknown':r.storm||r.wet?'rain':r.hot?'heat':r.dim?'night':'day'
    $('#planWeather').innerHTML=summary(r)
    $('#planAdvice').textContent=guidance(r)
    if(!r.official&&!r.unavailable){
      const tip=document.createElement('p')
      tip.textContent=hint
      $('#planAdvice').append(tip)
    }
    const highlights=[
      ['sun',profile.value==='Warehouse'?'Indoor monitoring':'Best outdoors',profile.value==='Warehouse'?(r.storageIssue?'Check storage sensors':'Review storage logs'):outdoor?.title||'Outdoor plans on hold'],
      ['house','Best indoors',indoor?.title||'Follow official instructions'],
      ['clock-3','Outdoor window',next?.label||'No confirmed time'],
      ['bell','Avoid for now',avoid.length?avoid.slice(0,3).map(a=>a.title).join(' · '):'No specific restriction flagged']
    ]
    $('#planHighlights').innerHTML=highlights.map(([symbol,label,value])=>`<div>${icon(symbol)}<span>${label}<b>${safe(value)}</b></span></div>`).join('')
    timeline(list,rows.filter(w=>w.start>=Date.now()),r,outdoor)
    const shown=onlySaved?list.filter(a=>saved.has(a.id)):filter===0?picks:filter===1?list:list.filter(a=>a.group===filter-2)
    $('#picksTitle').textContent=onlySaved?'Favourite activities':filter?filter===1?'All activities':filters[filter]:
      r.unavailable?'Indoor ideas · weather unavailable':picks.length===5?'Top five activities':'Recommended activities'
    $('#savedPicks').setAttribute('aria-pressed',onlySaved)
    $('#savedCount').textContent=saved.size
    for(const b of $('#planFilters').children)b.setAttribute('aria-pressed',!onlySaved&&Number(b.dataset.filter)===filter)
    $('#planCards').innerHTML=shown.map(a=>card(a,r,rows)).join('')||
      note(onlySaved?'Use the bookmark on any activity to save it here.':'No activities recommended under this warning.')
    if(focused)($('[data-save="'+focused+'"]')||$('#savedPicks')).focus({preventScroll:true})
  }


  function update(){
    if(!state)return
    const prefs=alertCenter.prefs
    const r=context(state,prefs,failed)
    const key=modeWeather.destination()?'':locationKey()
    if(key!==place||r.unavailable||modeWeather.expired(forecast)){
      controller?.abort()
      controller=null
      forecast=null
      place=key
    }
    const next=JSON.stringify([state.history,state.health,state.notifications,r,place,unit,prefs,profile.value,modeWeather.destination(),forecast?.received,Math.floor(Date.now()/60000)])
    if(signature!==next){signature=next;draw()}
  }
  document.addEventListener('station-check',e=>{
    failed=e.detail.failed
    if(e.detail.feed)update()
  })
  document.addEventListener('readings',update)
  document.addEventListener('destination-change',()=>{signature=null;update()})
  document.addEventListener('mode-change',()=>{
    const savedProfile=dashboardPrefs.get('activityProfile')
    profile.value=Object.hasOwn(profiles,savedProfile)?savedProfile:'General User'
    filter=0
    onlySaved=false
    selectedHourActivity=''
    signature=null
    update()
  })
  document.addEventListener('check-mode-hours',requestHours)
  profile.onchange=()=>{
    dashboardPrefs.set('activityProfile',profile.value)
    filter=0
    onlySaved=false
    selectedHourActivity=''
    draw()
  }
  check.onclick=requestHours
  refreshButton.onclick=async()=>{
    if(loading)return toast('Checking station readings…')
    refreshButton.disabled=true
    refreshButton.classList.add('busy')
    try{await refresh(true);update()}finally{
      refreshButton.disabled=false
      refreshButton.classList.remove('busy')
    }
  }
  $('#planFilters').onclick=e=>{
    if(!e.target.hasAttribute('data-filter'))return
    onlySaved=false
    filter=Number(e.target.dataset.filter)
    draw()
  }
  $('#savedPicks').onclick=()=>{onlySaved=!onlySaved;draw()}
  $('#planCards').onclick=e=>{
    const b=e.target.closest('[data-save]')
    if(!b)return
    const id=b.dataset.save
    if(saved.has(id))saved.delete(id)
    else saved.add(id)
    dashboardPrefs.set('activityFavourites',JSON.stringify([...saved]))
    if(onlySaved)draw()
    else{
      b.setAttribute('aria-pressed',saved.has(id))
      $('#savedCount').textContent=saved.size
    }
  }
  $('#planCards').addEventListener('toggle',e=>{
    const el=e.target
    if(!el.isConnected)return
    if(el.open)expanded.add(el.dataset.detail)
    else expanded.delete(el.dataset.detail)
  },true)
})()

