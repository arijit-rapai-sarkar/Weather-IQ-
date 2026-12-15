const alertCenter=(()=>{
  const {defaults,evaluate}=alertRules
  const categories=[...alertRules.categories,'Personal']
  const bell=$('.bell[data-action=notifications]')
  const stack=$('#alertStack')
  const priorities=['Critical','Warning','Info']
  const count=document.createElement('span')
  count.className='alert-count'
  bell.append(count)
  function load(key,fallback){
    try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}
  }
  const saved=load('weatherAlertCenter',{})
  const prefs={...defaults,...saved.prefs}
  let active=saved.active||{},station=saved.station
  let sound=false,audio,feedFailure=false,storageError=false
  let category='All',query='',unreadOnly=false
  function migrate(a){
    const category=a.category==='iot'?'System':a.category==='safety'?'Environment':'Weather'
    const level=a.category==='safety'?'Warning':'Info'
    const time=+fromUTC(a.time)
    return {...a,category,level,time,symbol:'bell',detail:'Earlier notification'}
  }
  let archive=saved.archive||load('weatherAlerts',[]).map(migrate).filter(a=>Number.isFinite(a.time))
  function persist(){
    try{
      localStorage.weatherAlertCenter=JSON.stringify({archive,active,station,prefs})
      localStorage.removeItem('weatherAlerts')
    }catch{storageError=true}
  }
  function relevant(a){
    const mode=document.documentElement.dataset.mode
    if(a.category==='Personal')return a.code?.startsWith('mode:'+mode+':')
    if(a.category==='Agriculture')return mode==='agriculture'||mode==='universal'
    return true
  }
  function badge(){
    const n=archive.filter(a=>!a.read&&relevant(a)).length
    if(count.textContent!==String(n)){
      count.textContent=n
      count.hidden=!n
      if(n&&!atmosphere.still())count.animate([{scale:.7},{scale:1.25},{scale:1}],{duration:360})
    }
    count.classList.toggle('urgent',archive.some(a=>!a.read&&relevant(a)&&a.level==='Critical'))
    bell.setAttribute('aria-label','Notifications, '+n+' unread')
  }
  function chime(){
    if(!sound||audio?.state!=='running')return
    const tone=audio.createOscillator(),gain=audio.createGain()
    tone.connect(gain).connect(audio.destination)
    gain.gain.setValueAtTime(.07,audio.currentTime)
    gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.35)
    tone.start()
    tone.stop(audio.currentTime+.36)
  }
  function tile(a){
    return '<span class="alert-icon">'+icon(a.symbol)+'</span>'
  }
  function popup(a){
    const card=document.createElement('div')
    card.className='alert-pop'
    card.dataset.level=a.level
    card.innerHTML=`<button class="pop-open">${tile(a)}<span><small>${a.level==='Info'?'Information':a.level} · ${a.category==='Personal'?escapeText(a.code.split(':')[1]):a.category}</small><b>${escapeText(a.title)}</b><span>${escapeText(a.message)} · ${escapeText(a.detail)} · ${new Date(a.time).toLocaleTimeString()}</span></span></button>
      <button aria-label="Dismiss notification">${icon('x')}</button>`
    let timer
    function remove(){
      clearTimeout(timer)
      if(atmosphere.still())return card.remove()
      card.classList.add('dismiss')
      setTimeout(()=>card.remove(),280)
    }
    function schedule(){clearTimeout(timer);timer=setTimeout(remove,a.level==='Critical'?12000:8000)}
    card.firstElementChild.onclick=()=>{
      a.read=true
      persist()
      badge()
      open(a)
    }
    card.lastElementChild.onclick=remove
    card.onmouseenter=card.onfocusin=()=>clearTimeout(timer)
    card.onmouseleave=card.onfocusout=schedule
    stack.append(card)
    while(stack.childElementCount>3)stack.firstElementChild.remove()
    schedule()
  }
  function collect(){
    if(!state||state.demo)return
    const device=state.health?.device?.id
    if(device&&device!==station){
      if(station)active={}
      station=device
    }
    const events=weatherModes.alerts(evaluate(feedFailure?{...state,stale:true}:state,prefs),prefs)
    if(!weatherModes.current)return
    const interrupted=events.some(a=>['sync','offline','clock'].includes(a.code))
    // An unavailable feed is not evidence that a condition has cleared.
    const next={}
    for(const [code,version] of Object.entries(active)){
      if(interrupted&&!['sync','offline','clock'].includes(code)||
        code.startsWith('forecast:')&&!state.days.length||
        code.startsWith('service:')&&!state.notifications||
        code.startsWith('rise:')&&!state.history.length)next[code]=version
    }
    const fresh=[]
    for(const a of events){
      if(prefs.muted.includes(a.category))continue
      next[a.code]=a.version
      if(active[a.code]===a.version)continue
      // The first reading establishes the baseline, without announcing a sync on every page load.
      if(a.code==='update'&&!active.sync&&!active.offline){
        // The status panel already shows routine updates. Reserve popups for recovery.
        if(active.update)continue
        a.read=true
      }
      a.key=JSON.stringify([station,a.code,a.time,a.version])
      if(archive.some(old=>old.key===a.key))continue
      fresh.push(a)
    }
    const changed=fresh.length||JSON.stringify(active)!==JSON.stringify(next)
    active=next
    if(!changed)return
    fresh.sort((a,b)=>priorities.indexOf(a.level)-priorities.indexOf(b.level)||
      Number(a.read)-Number(b.read)||Number(a.code==='update')-Number(b.code==='update'))
    archive=[...fresh,...archive].slice(0,100)
    persist()
    badge()
    if($('#alertHistory'))renderList()
    const pending=fresh.filter(a=>!a.read&&relevant(a))
    if(pending.length&&!document.querySelector('dialog[open]')&&!document.hidden){
      chime()
      pending.slice(0,3).forEach(popup)
    }
  }
  document.addEventListener('readings',()=>queueMicrotask(collect))
  document.addEventListener('mode-outlook',collect)
  document.addEventListener('mode-change',()=>{stack.replaceChildren();badge()})
  document.addEventListener('station-check',e=>{
    const changed=feedFailure!==e.detail.failed
    feedFailure=e.detail.failed
    if(e.detail.feed&&changed)collect()
  })
  badge()

  function entry(a){
    const date=new Date(a.time)
    return `<button class="alert-entry" data-index="${archive.indexOf(a)}" data-level="${a.level}" aria-pressed="${!a.read}" title="Mark as ${a.read?'unread':'read'}">
      ${tile(a)}
      <span class="alert-body">
        <span class="alert-meta"><b>${a.level==='Info'?'Information':a.level}</b>${a.category==='Personal'?escapeText(a.code.split(':')[1]):a.category}<i aria-label="${a.read?'Read':'Unread'}"></i></span>
        <strong>${escapeText(a.title)}</strong>
        <span class="alert-text">${escapeText(a.message)}</span>
        <span class="evidence">${escapeText(a.detail)}</span>
        <time datetime="${date.toISOString()}" title="${date.toLocaleString()}">${date.toLocaleString(undefined,{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'})} · ${a.read?'Read':'Unread'}</time>
      </span></button>`
  }
  function matchesCategory(a){
    if(category==='All')return true
    if(category==='For you')return relevant(a)
    if(category===weatherModes.current?.name)
      return relevant(a)&&(a.category==='Personal'||a.category===category)
    return a.category===category
  }
  function renderList(){
    const rows=archive.filter(a=>matchesCategory(a)&&(!unreadOnly||!a.read)&&
      [a.title,a.message,a.detail,a.level,a.category,new Date(a.time).toLocaleDateString()].join(' ').toLowerCase().includes(query))
    const n=archive.filter(a=>!a.read).length
    $('#alertTotal').textContent=n+' unread across all modes'
    $('#mark').disabled=!n
    $('#clearAlerts').disabled=!archive.length
    $('#alertSummary').textContent=storageError?'Storage unavailable. Changes last for this session.':
      state?.demo?'Demo readings never generate alerts. Showing saved history.':
      rows.length+' of '+archive.length+' alerts · Select an alert to mark it read or unread.'
    $('#alertHistory').innerHTML=rows.map(entry).join('')||`<div class="alert-empty">${icon(archive.length?'search':'bell')}<strong>${archive.length?'No matching alerts':'No alerts yet'}</strong>
      <p>${archive.length?'Try another category or search term.':'New events will appear here while the dashboard is open.'}</p></div>`
  }
  function open(target=null){
    stack.replaceChildren()
    category='For you'
    query=''
    unreadOnly=false
    const filters=['For you','All','Weather','Environment','System']
    if(weatherModes.current?.id==='universal')filters.push('Agriculture')
    else if(weatherModes.current)filters.push(weatherModes.current.name)
    show((weatherModes.current?.name||'Smart')+' alerts',`
      <div class="alert-tools"><span id="alertTotal"></span>
        <button class="chip" id="sound"></button>
        <button class="chip" id="preferences">${icon('settings')}Preferences</button></div>
      <label class="alert-search">${icon('search')}<input id="alertQuery" type="search" placeholder="Search notification history" aria-label="Search notification history"></label>
      <div id="alertFilters" role="group" aria-label="Filter by category">
        ${filters.map(k=>`<button aria-pressed="${k===category}">${k}</button>`).join('')}
      </div>
      <div class="alert-actions"><button id="onlyUnread" aria-pressed="false">Unread only</button><button id="mark">Mark all read</button><button id="clearAlerts">Clear history</button></div>
      <div id="confirmClear" hidden>Clear all saved alerts on this browser?<div class="chips"><button class="chip" id="cancelClear">Cancel</button><button class="chip" id="doClear">Clear all</button></div></div>
      <p id="alertSummary" role="status"></p><div id="alertHistory"></div>`)
    dialog.className='alerts'
    const toggle=$('#sound')
    function label(){
      toggle.setAttribute('aria-pressed',sound)
      toggle.textContent=sound?'Sound on':'Sound off'
    }
    toggle.onclick=async()=>{
      if(sound)sound=false
      else try{
        audio??=new AudioContext()
        await audio.resume()
        sound=true
        chime()
      }catch{toggle.textContent='Sound unavailable';return}
      label()
    }
    label()
    $('#preferences').onclick=preferences
    $('#alertQuery').oninput=e=>{query=e.target.value.trim().toLowerCase();renderList()}
    $('#alertFilters').onclick=e=>{
      if(e.target.tagName!=='BUTTON')return
      category=e.target.textContent
      for(const b of e.currentTarget.children)b.setAttribute('aria-pressed',b===e.target)
      renderList()
    }
    $('#onlyUnread').onclick=e=>{
      unreadOnly=!unreadOnly
      e.currentTarget.setAttribute('aria-pressed',unreadOnly)
      renderList()
    }
    $('#mark').onclick=()=>{archive.forEach(a=>a.read=true);persist();badge();renderList()}
    $('#clearAlerts').onclick=()=>{$('#confirmClear').hidden=false;$('#cancelClear').focus()}
    $('#cancelClear').onclick=()=>{$('#confirmClear').hidden=true;$('#clearAlerts').focus()}
    $('#doClear').onclick=()=>{
      archive=[]
      persist()
      badge()
      $('#confirmClear').hidden=true
      renderList()
      $('#alertQuery').focus()
    }
    $('#alertHistory').onclick=e=>{
      const b=e.target.closest('[data-index]')
      if(!b)return
      const a=archive[b.dataset.index]
      a.read=!a.read
      persist()
      badge()
      renderList()
      const next=$('[data-index="'+b.dataset.index+'"]')||$('#onlyUnread')
      next.focus({preventScroll:true})
    }
    renderList()
    if(target){
      const row=$('[data-index="'+archive.indexOf(target)+'"]')
      row?.focus()
      row?.scrollIntoView({block:'center'})
    }
  }


  function preferences(){
    const c=state?activityRules.context(state,prefs,feedFailure).live:{}
    const has=key=>industries.read(c,key)!=null
    const number=(k,name,min,max,step=1)=>`<label>${name}<input type="number" required name="${k}" min="${min}" max="${max}" step="${step}" value="${prefs[k]===''?'':Number(prefs[k])}"></label>`
    const date=(k,name)=>`<label>${name}<input type="date" name="${k}" value="${/^\d{4}-\d{2}-\d{2}$/.test(prefs[k])?prefs[k]:''}"></label>`
    const mode=weatherModes.current?.id
    const optional=(key,...args)=>has(key)?number(...args).replace(' required',''):''
    const controls={
      poultry:optional('ammonia_ppm','ammoniaMax','Ammonia maximum (ppm)',0,100000,.1),
      aquaculture:optional('dissolved_oxygen','oxygenMin','Minimum oxygen (mg/L)',0,100,.01)
        +optional('water_ph','phMin','Minimum pH',0,14,.01)+optional('water_ph','phMax','Maximum pH',0,14,.01)
        +optional('water_temperature','waterMin','Water minimum (°C)',-50,100,.1)+optional('water_temperature','waterMax','Water maximum (°C)',-50,100,.1),
      school:number('schoolStart','Start hour (0–23)',0,23)+number('schoolEnd','End hour (1–24)',1,24)
    }
    const site=weatherModes.current
    if(site&&['poultry','dairy','industrial','greenhouse'].includes(mode)){
      controls[mode]=optional(site.metrics[0],mode+'Temp',site.name+' temperature max (°C)',-100,100,.1)
        +optional(site.metrics[1],mode+'Humidity',site.name+' humidity max (%)',0,100,.1)+(controls[mode]||'')
    }
    show('Alert preferences',`
      <form id="alertForm">
        <p>These settings apply on this browser. Turning a category off stops new alerts and keeps its history.</p>
        <div class="category-switches">${categories.map((k,i)=>`<label>${icon(['cloud-sun','leaf','wind','radio','sparkles'][i])}${k}<input type="checkbox" name="${k}" ${prefs.muted.includes(k)?'':'checked'}></label>`).join('')}</div>
        ${controls[mode]?'<h3>'+weatherModes.current.name+' limits</h3><p>Use site-specific values. Blank site temperature and humidity limits use station thresholds. Other blank limits are inactive. Hours use station local time.</p><div class="limits">'+controls[mode]+'</div>':''}
        <h3>Station and site thresholds</h3>
        <div class="limits">
          ${number('low','Low temp (°C)',-100,100,.1)}${number('high','High temp (°C)',-100,100,.1)}
          ${number('dry','Low humidity (%)',0,100,.1)}${number('humid','High humidity (%)',0,100,.1)}
          ${number('raw','MQ-135 limit (raw)',1,100000,.1)}${number('offline','Missing data (min)',1,1440)}
          ${number('dryMinutes','Confirm dry (min)',1,1440)}${number('interval','Rise window (min)',1,1440)}
          ${number('rise','Temp rise (°C)',.1,100,.1)}${number('rawRise','MQ-135 rise (raw)',.1,100000,.1)}
          ${Number.isFinite(c.calibrated_aqi)?number('aqi','Calibrated AQI',1,500):''}
          ${mode==='warehouse'&&has('storage_temperature')?number('storageTemp','Storage temp (°C)',-100,100,.1):''}
          ${mode==='warehouse'&&has('storage_humidity')?number('storageHumidity','Storage humidity (%)',0,100,.1):''}
        </div>
        <p>Rises compare two recorded values within the same window. Rain stopping requires consecutive dry samples after rain.</p>
        <h3>Daily forecast</h3>
        <div class="limits">${number('forecastDays','Days incl. today',1,7)}${number('probability','Rain chance (%)',1,100)}</div>
        <p>Rain advisories use a rainy forecast or a probability at or above your limit. Daily estimates cannot specify an hour.</p>
        <div ${['agriculture','greenhouse','universal'].includes(mode)?'':'hidden'}><h3>Field plans</h3>
        <div class="limits">
          ${number('field','Field heat (°C)',-100,100,.1)}${date('spray','Spraying date')}
          ${number('sprayDays','Days incl. spraying',1,7)}${date('harvest','Harvest start')}
          ${date('finish','Harvest end')}
          ${has(mode==='greenhouse'?'greenhouse_soil_moisture_percent':'soil_moisture_percent')?number('soil','Soil moisture (%)',1,100)+number('rainAmount','Rain needed (mm)',.1,1000,.1):''}
        </div>
        <p>Leave dates blank to skip plans. A harvest with no end date lasts one day. Only dates covered by the station forecast are checked.</p></div>
        <div class="save-alerts"><p id="limitsError" role="alert"></p><button type="button" id="backAlerts" class="chip">Cancel</button><button class="chip primary">Save preferences</button></div>
      </form>`)
    dialog.className='alerts'
    $('#backAlerts').onclick=()=>open()
    $('#alertForm').onsubmit=e=>{
      e.preventDefault()
      const data=new FormData(e.target)
      const updated={}
      for(const [k,v] of Object.entries(defaults)){
        if(k!=='muted'&&data.has(k))updated[k]=typeof v==='number'?Number(data.get(k)):data.get(k)
      }
      const error=$('#limitsError')
      for(const [lo,hi] of [['phMin','phMax'],['waterMin','waterMax'],['schoolStart','schoolEnd']]){
        if(data.get(lo)&&data.get(hi)&&Number(data.get(lo))>=Number(data.get(hi))){
          error.textContent='The upper limit must exceed the lower limit.'
          return
        }
      }
      if(updated.high<=updated.low||updated.humid<=updated.dry){
        error.textContent='Each high limit must exceed the low limit.'
        return
      }
      if(updated.finish&&(!updated.harvest||updated.finish<updated.harvest)){
        error.textContent='Choose a harvest start on or before the end date.'
        return
      }
      updated.muted=categories.filter(k=>!data.has(k))
      Object.assign(prefs,updated)
      persist()
      if(state){
        render()
        document.dispatchEvent(new Event('readings'))
      }
      open()
    }
  }
  return {open,prefs,preferences}
})()

