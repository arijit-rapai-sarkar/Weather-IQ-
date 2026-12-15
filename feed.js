// Poll only the lightweight current-reading endpoint while this section is visible.
(() => {
  const sensors=platform.metrics
  const clock = new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit',second:'2-digit'})
  const date = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric'})
  const section = $('#feed')
  const check = $('#feedCheck')
  const status = $('#feedStatus')
  let visible=false, timer, request, checked, failed=false, lastReading, lastRender
  const cards=sensors.map(([key,name,model,symbol,color])=>{
    const card=document.createElement('button')
    card.dataset.action='inspect-'+key
    card.title='Inspect '+name.toLowerCase()+' history'
    card.className='sensor-card'
    card.dataset.sensor=key
    card.style.setProperty('--accent',color)
    card.innerHTML=`<div class="sensor-title">${icon(symbol)}${name}<small>${icon("arrow-up-right")}</small></div>
      <div class="sensor-main"><strong></strong><span class="meter"></span></div>
      <div class="sensor-meta"><small class="sensor-state"></small><small class="model">${model}</small></div>
      <span class="sensor-chart"></span>`
    $('#sensorCards').append(card)
    return card
  })

  function valid(key,v){
    if(key==='rain'||key==='sunlight') return typeof v==='string' && v.trim()!==''
    return Number.isFinite(v) && (key!=='pressure'||v>500)
  }

  const display=platform.display
  // Only plot actual values from this session's recent station history.
  function sparkline(key,history){
    const values=history.map(r=>platform.numeric(key,r[key])).filter(Number.isFinite)
    if(values.length<2) return ''
    const low=Math.min(...values), high=Math.max(...values)
    const path=values.map((v,i)=>{
      const x=100*i/(values.length-1)
      const y=high===low?19:34-(v-low)*30/(high-low)
      return i&&['rain','sunlight'].includes(key)?'H'+x.toFixed(1)+'V'+y.toFixed(1):(i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)
    }).join(' ')
    return `<svg preserveAspectRatio="none" viewBox="0 0 100 38" aria-hidden="true">
      <path d="${path}V38H0Z" fill="currentColor" opacity=".09"/>
      <path d="${path}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
    </svg>`
  }

  function paint(){
    if(!state) return
    const demo=state.demo && !lastReading
    const current=lastReading || state.current
    const at=current.timestamp?fromUTC(current.timestamp):null
    const age=at?(Date.now()-at.getTime())/1000:Infinity
    const live=!demo && !failed && state.health?.device?.online!==false && age>=-60 && age<600
    const label=demo?'Demo mode':state.empty&&!lastReading?'Offline':failed?'Offline':live?'Live':age< -60?'Check device time':'Last reading'
    status.textContent=label
    status.classList.toggle('online',live)
    const checkedAt=checked?'Checked '+clock.format(checked):'Waiting for connection'
    $('#feedPolling').textContent=checkedAt+' · Every 5s while visible'
    const history=demo?state.history:state.demo?[]:state.history
    const recent=history.slice(-16)
    if(!demo && recent.at(-1)?.timestamp!==current.timestamp) recent.push(current)
    const signature=[JSON.stringify(alertCenter.prefs),state.empty,current.id,current.timestamp,demo,label,unit,recent.length,state.health?.device?.name].join('|')
    if(lastRender===signature) return
    lastRender=signature

    let reporting=0
    sensors.forEach(([key],i)=>{
      const card=cards[i]
      const v=current[key]
      const present=valid(key,v)
      if(present) reporting++
      const value=card.querySelector('strong')
      const text=present?display(key,v):'—'
      if(value.textContent!==text){
        value.textContent=text
        card.classList.remove('updated')
        requestAnimationFrame(()=>card.classList.add('updated'))
      }
      card.classList.toggle('missing',!present)
      card.querySelector('.meter').innerHTML=present?platform.gauge(key,v):''
      if(key==='air_quality') card.style.setProperty('--accent',v>alertCenter.prefs.raw?'#ff9878':'#53e1b1')
      card.classList.toggle('reporting',live && present)
      card.querySelector('.sensor-chart').innerHTML=present?sparkline(key,recent):''
      card.querySelector('.sensor-state').textContent=!present
        ? (key==='pressure' && Number.isFinite(v)?'Invalid pressure':'Not reported')
        : demo?'Sample reading':platform.category(key,v)
    })
    const name=state.health?.device?.name||'Weather station'
    $('#feedInfo').textContent=state.empty?'Waiting for station data':demo
      ? (failed?'Station API unavailable. Showing samples only.':'Waiting for the first station reading. Showing samples only.')
      : name+' · '+reporting+' of '+sensors.length+' readings available'
    $('#feedTime').textContent=state.empty?'No readings':demo?'Sample data':at && Number.isFinite(at.getTime())
      ? 'Recorded '+date.format(at)+' · '+clock.format(at):'Timestamp unavailable'
    $('#recordedAt').textContent=$('#feedTime').textContent
  }

  function dashboardChanged(){
    if(!state) return
    if(state.empty||state.demo) lastReading=null
    if(!state.demo && !state.empty && (!lastReading || fromUTC(state.current.timestamp)>=fromUTC(lastReading.timestamp))){
      lastReading=state.current
      failed=Boolean(state.stale)
    }
    paint()
  }

  async function poll(){
    if(request || document.hidden || !visible) return
    const controller=new AbortController()
    request=controller
    const timeout=setTimeout(()=>controller.abort(),8000)
    check.disabled=true
    check.classList.add('busy')
    try{
      const response=await fetch(apiBase+'weather/current',{cache:'no-store',signal:controller.signal})
      if(response.status===404){
        failed=false
        lastReading=null
        if(state && !state.demo && !state.empty) refresh()
      }else{
        if(!response.ok) throw Error('Station unavailable')
        const reading=await response.json()
        if(!Number.isFinite(fromUTC(reading.timestamp).getTime())) throw Error('Invalid timestamp')
        failed=false
        lastReading=reading
        if(!state || state.demo || state.stale || reading.id!==state.current.id || reading.timestamp!==state.current.timestamp){
          refresh(false,reading)
        }
      }
      checked=new Date()
    }catch{
      if(request===controller) failed=true
    }finally{
      clearTimeout(timeout)
      if(request===controller){
        request=null
        document.dispatchEvent(new CustomEvent('station-check',{detail:{failed,feed:true}}))
        check.disabled=false
        check.classList.remove('busy')
        paint()
      }
    }
  }

  function schedule(){
    clearInterval(timer)
    if(!visible || document.hidden){
      request?.abort()
      request=null
      check.disabled=false
      check.classList.remove('busy')
      return
    }
    poll()
    timer=setInterval(poll,5000)
  }
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting
    schedule()
  }).observe(section)
  document.addEventListener('visibilitychange',schedule)
  document.addEventListener('readings',dashboardChanged)
  check.onclick=poll
  dashboardChanged()
})()
