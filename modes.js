// One dashboard, with a different set of priorities for each mode.
const weatherModes=(()=>{
  const {modes:definitions,universal,extra,read,format}=industries
  const root=document.documentElement,chooser=$('#modeChooser'),grid=$('#modeGrid'),apply=$('#modeApply')
  const safe=escapeText
  let current,pending,latest
  const scene=m=>`<svg class="mode-scene" viewBox="0 0 320 120" aria-hidden="true"><use href="./mode-scenes.svg#${m.id}"/></svg>`
  grid.innerHTML=definitions.map(m=>`<button data-mode="${m.id}" aria-pressed="false" style="--tone:${m.accent};--tint:${m.tint}">
    ${scene(m)}<span class="mode-copy"><strong>${m.title}</strong><span>${m.description}</span></span><i></i></button>`).join('')
  function choose(m){
    pending=m
    for(const b of grid.children)b.setAttribute('aria-pressed',b.dataset.mode===m?.id)
    apply.disabled=!m
    apply.firstElementChild.textContent=m?'Enter '+m.name+' Mode':'Continue'
  }
  function open(){
    $('#modeCancel').hidden=!current
    $('#modeWelcome').textContent=current?'Change your mode':'Welcome to Smart Weather Intelligence'
    $('#modeIntro').textContent=current?'Current mode · '+current.name:'Choose your industry to experience personalized environmental monitoring.'
    $('#alertStack').replaceChildren()
    choose(current)
    chooser.showModal()
    chooser.scrollTop=0
    $('#modeWelcome').focus({preventScroll:true})
  }
  grid.onclick=e=>{
    const b=e.target.closest('button[data-mode]')
    if(b)choose(definitions.find(m=>m.id===b.dataset.mode))
  }
  grid.onpointermove=e=>{
    const b=e.target.closest('button')
    if(!b||atmosphere.still()||e.pointerType!=='mouse')return
    const box=b.getBoundingClientRect()
    b.style.setProperty('--tiltX',(0.5-(e.clientY-box.top)/box.height)*6+'deg')
    b.style.setProperty('--tiltY',((e.clientX-box.left)/box.width-0.5)*7+'deg')
  }
  $('#universalMode').onclick=()=>{chooser.close();activate(universal)}
  chooser.oncancel=e=>{if(!current)e.preventDefault()}
  $('#modeCancel').onclick=()=>chooser.close()
  apply.onclick=()=>{
    if(!pending)return
    chooser.close()
    activate(pending)
  }
  function navLabel(key,title){
    const el=$('#sidebar [data-action="'+key+'"]')
    el.lastElementChild.textContent=el.title=title
    el.setAttribute('aria-label',title)
  }
  function activate(m){
    current=m
    latest=null
    const general=m===universal
    root.classList.toggle('industry',!general)
    for(const el of [$('#modeBrief'),$('#industryFeed'),$('#industryPlan')])el.hidden=general
    const farm=general||m.id==='agriculture'
    $('#sidebar [data-action=farm]').hidden=!farm
    $('#farm').hidden=!farm
    if(!farm&&location.hash==='#/agriculture')location.hash='#/overview'
    navLabel('feed',m.feed)
    $('#feedTitle').lastChild.textContent=general?'Sensor readings':m.feed
    $('#modeBrief').innerHTML='<div class="industry-loading">Checking sensors…</div>'
    if(!dashboardPrefs.set('weatherMode',m.id))toast('Browser storage unavailable. Mode selected for this visit.')
    root.dataset.mode=m.id
    root.style.setProperty('--mode',m.accent)
    root.style.setProperty('--tint',m.tint)
    $('meta[name=theme-color]').content=m.tint
    $('#switchMode span:last-child').textContent=m.name+' Mode'
    $('#switchMode').title='Change mode · '+m.name
    navLabel('home','Overview')
    navLabel('planner',m.plan)
    navLabel('analytics',m.analytics)
    navLabel('notifications',general?'Smart Alerts':m.name+' alerts')
    $('#planTitle').textContent=m.plan
    $('#analysisTitle').lastChild.textContent=m.analytics+' · Sensor comparison'
    $('#statsTitle').lastChild.textContent=m.id==='warehouse'?'Storage report':'Period summary'
    const priority=[...m.metrics,...platform.metrics.map(([k])=>k)]
    for(const card of document.querySelectorAll('.sensor-card')){
      card.style.order=priority.indexOf(card.dataset.sensor)
      card.classList.toggle('mode-priority',m.metrics.includes(card.dataset.sensor))
    }
    platform.pageHeader()
    document.title=($('#sidebar [aria-current]')?.title||m.title)+' · SmartWeatherDash'
    if(!atmosphere.still())$('main').animate([{opacity:.55,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:360})
    document.dispatchEvent(new Event('mode-change'))
  }
  function init(){
    const stored=dashboardPrefs.get('weatherMode')
    const id=({farmer:'agriculture',student:'school'})[stored]||stored
    const mode=[...definitions,universal].find(m=>m.id===id)
    if(mode||demoStart)activate(mode||universal)
    else open()
  }
  document.addEventListener('DOMContentLoaded',init)

  function alerts(base){
    if(!current)return []
    const common=base.filter(a=>{
      if(a.category==='Agriculture')return ['agriculture','universal'].includes(current.id)
      if(a.code.startsWith('storage'))return false
      if(a.category==='Environment'&&!a.code.startsWith('storage'))a.detail='Outdoor station · '+a.detail
      return true
    })
    if(common.some(e=>['clock','sync','offline'].includes(e.code)))return common
    return [...common,...(latest?.events||[])]
  }
  function metric(key,r){
    const meta=extra[key]
    const label=meta?.[0]||({temperature:'Outdoor temp',humidity:'Relative humidity',air_quality:'Station MQ-135',sunlight:'Sunlight',rain:'Rain detector'})[key]
    const value=read(r.live,key)
    const display=format(key,value)
    const source=meta?'Dedicated sensor':'Outdoor station'
    const content='<small>'+label+'</small><strong>'+safe(display)+'</strong><small>'+source+'</small>'
    return value!=null&&meta?.[1]!==null?'<button data-action="inspect-'+key+'">'+content+'</button>':'<div>'+content+'</div>'
  }
  function present({r,rows,source,checking,place,best,summary}){
    if(!current)return
    const m=current
    if(m===universal){
      document.dispatchEvent(new Event('mode-outlook'))
      return
    }
    const hours={hours:rows,zone:source?.zone}
    const events=industryRules.evaluate(m,r,hours,alertCenter.prefs)
    latest={events}
    const all=alerts(alertRules.evaluate(state,alertCenter.prefs))
    const plans=industryRules.plan(m,r,hours,all,best)
    const issue=all.find(a=>a.level==='Critical')||all.find(a=>a.level==='Warning')
    const site=m.keys.filter(k=>extra[k]&&read(r.live,k)!=null)
    const station=industries.universal.keys.filter(k=>read(r.live,k)!=null)
    const keys=[...site,...station.filter(k=>!site.length||m.keys.includes(k))]
    const status=r.unavailable||('Station connected · '+(issue?'Review alerts':site.length?'Receiving measurements':'Outdoor station'))
    const stamp=state.current.timestamp&&Number.isFinite(+fromUTC(state.current.timestamp))?fromUTC(state.current.timestamp).toLocaleString():'No recorded time'
    const cards=list=>list.length?'<div class="brief-metrics">'+list.map(k=>metric(k,r)).join('')+'</div>':''
    const metrics=cards(keys)
    const indicator='<small class="industry-status" data-missing="'+!!r.unavailable+'">'+safe(status)+' · '+safe(stamp)+'</small>'
    const advice=(issue?issue.title+' · ':'')+m.advice
    const rating=a=>'<small class="industry-rating" data-risk="'+a.level+'">'+activityRules.levels[a.level].toUpperCase()+'</small>'
    $('#modeBrief').innerHTML=`<div class="brief-heading"><div><small>WEATHERIQ · ${m.feed.toUpperCase()}</small>
      <h2 id="briefTitle">${m.title}</h2></div><button class="chip" data-action="modes">${icon('sparkles')} Change mode</button></div>
      ${indicator}<div class="brief-main"><div class="brief-art">${scene(m)}</div><div class="brief-info">${metrics}
      <p>${safe(advice)}</p></div></div>
      <div class="brief-picks">${plans.slice(0,3).map(a=>'<div>'+rating(a)+'<strong>'+a.name+'</strong><small>'+safe(a.timing)+'</small></div>').join('')}</div>
      <div class="brief-actions"><button class="chip" data-action="planner">${icon('calendar-days')} ${m.plan}</button>
      <button class="chip" data-action="analytics">${icon('activity')} ${m.analytics}</button>
      <button class="chip" data-action="notifications">${icon('bell')} ${m.name} alerts</button>
      <button class="chip" data-action="limits">${icon('settings')} Alert limits</button></div>`
    $('#industryFeed').innerHTML=indicator+cards(site)+'<p>Outdoor station channels</p>'
    $('#planWeather').innerHTML=summary
    $('#planAdvice').textContent=advice
    const button=$('#checkHours')
    button.disabled=checking||!place||!!r.unavailable
    button.textContent=checking?'Checking…':'Check hourly forecast'
    $('#timeInfo').textContent=r.unavailable||(!place?'Station coordinates unavailable.':source?.error?'Hourly forecast unavailable.':rows.length?'Open-Meteo · '+source.zone+' · Forecast hours today':'Checking shares rounded station coordinates with Open-Meteo.')
    $('#industryPlan').innerHTML=plans.map(a=>`<article>${rating(a)}<h3>${a.name}</h3><p>${a.description}</p>
      <strong>${icon('clock-3')} ${safe(a.timing)}</strong>
      <p>${a.window?safe(temperature(a.window.temp)+unit+' · '+a.window.probability+'% precipitation · Open-Meteo'):
        safe(r.unavailable||keys.slice(0,2).map(k=>(extra[k]?.[0]||'Outdoor '+k.replace('_',' '))+' '+format(k,read(r.live,k))).join(' · '))}</p>
      <small>${safe(a.reason)}</small></article>`).join('')
    document.dispatchEvent(new Event('mode-outlook'))
  }
  return {get current(){return current},open,present,alerts}
})()
