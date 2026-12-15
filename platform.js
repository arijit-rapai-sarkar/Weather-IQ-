const platform=(()=>{
  const root=document.documentElement
  const mobile=matchMedia('(max-width: 960px)')
  const nav=$('#sidebar')
  function drawer(open=false){
    root.classList.toggle('drawer',open)
    $('#shade').hidden=!open
    nav.inert=mobile.matches&&!open
    $('main').inert=open
    $('#menu').setAttribute('aria-expanded',open)
    $('#brand').setAttribute('aria-expanded',mobile.matches?open:!root.classList.contains('compact'))
    if(open) $('#brand').focus()
  }
  $('#menu').onclick=()=>drawer(true)
  $('#shade').onclick=()=>drawer()
  $('#brand').onclick=()=>{
    if(!mobile.matches) root.classList.toggle('compact')
    drawer()
  }
  mobile.onchange=()=>drawer()
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&root.classList.contains('drawer')){ drawer(); $('#menu').focus() }
  })
  root.classList.toggle('day',dashboardPrefs.get('theme')==='day')
  drawer()
  // Keep one station session for all pages. Hash URLs work with both static
  // hosting and the existing app, including direct loads and browser history.
  const routes=new Map([...nav.querySelectorAll('a[href]')].map(a=>[a.dataset.action,a]))
  const pages=document.querySelectorAll('main > [data-page]')
  let page='home'
  function pageHeader(){
    const hour=new Date().getHours()
    const date=new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})
    $('#greeting').textContent=page==='home'?'Good '+(hour<12?'morning':hour<17?'afternoon':'evening'):routes.get(page).title
    $('#date').textContent=page==='home'?date:[$('#city').textContent,date].join(' · ')
  }
  function openPage(focus=true){
    const route=[...routes.values()].find(a=>!a.hidden&&a.hash===location.hash)||routes.get('home')
    const key=route.dataset.action
    page=key==='farm'?'home':key
    if(dialog.open)dialog.close()
    if(root.classList.contains('drawer'))drawer()
    for(const panel of pages)panel.hidden=panel.dataset.page!==page
    for(const link of routes.values()){
      link.classList.toggle('active',link===route)
      if(link===route)link.setAttribute('aria-current',key==='farm'?'location':'page')
      else link.removeAttribute('aria-current')
    }
    document.title=route.title+' · SmartWeatherDash'
    pageHeader()
    if(focus)$(key==='farm'?'#farm':'#greeting').focus({preventScroll:true})
    if(key==='farm')$('#farm').scrollIntoView({block:'start'})
    else window.scrollTo(0,0)
    if(page==='forecast')updateArrows()
    if(page==='analytics')document.dispatchEvent(new Event('analytics-open'))
    $('#top').hidden=scrollY<420
  }
  window.addEventListener('scroll',()=>{$('#top').hidden=scrollY<420},{passive:true})
  window.addEventListener('hashchange',()=>openPage())
  history.scrollRestoration='manual'
  openPage(false)
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries) if(entry.isIntersecting){
      entry.target.classList.add('arrived')
      observer.unobserve(entry.target)
    }
  })
  document.querySelectorAll('main section').forEach(el=>observer.observe(el))

  const fine=matchMedia('(hover:hover) and (pointer:fine)')
  document.addEventListener('pointermove',event=>{
    if(!fine.matches||atmosphere.still()) return
    const card=event.target.closest('.sensor-card,.ask')
    if(!card)return
    const bounds=card.getBoundingClientRect()
    const x=(event.clientX-bounds.left)/bounds.width-.5
    const y=(event.clientY-bounds.top)/bounds.height-.5
    card.style.setProperty('--rx',(-y*6)+'deg')
    card.style.setProperty('--ry',(x*6)+'deg')
    card.style.setProperty('--dx',(x*6)+'px')
  },{passive:true})
  const metrics=[
    ['temperature','Temperature','DHT11','thermometer','#ff9465'],
    ['humidity','Humidity','DHT11','droplets','#50caff'],
    ['air_quality','Air quality','MQ-135','wind','#53e1b1'],
    ['rain','Rain','Rain detector','cloud-rain','#a393ff'],
    ['sunlight','Sunlight','LDR','sun','#ffcd58'],
    ['pressure','Pressure','BMP180','gauge','#69a0ff']
  ]
  const wet=v=>/^(yes|true|wet|rain|raining|rain detected|1)$/i.test(v)
  function numeric(key,v){
    if(v==null||v==='') return null
    if(key==='rain') return wet(v)?1:/^(no|false|dry|no rain( detected)?|not raining|0)$/i.test(v)?0:null
    if(key==='sunlight'){
      if(/^(dark|night|off)$/i.test(v)) return 0
      if(/^(low|dim|weak)$/i.test(v)) return 1
      if(/^(medium|moderate|normal)$/i.test(v)) return 2
      if(/^(bright|high|sunny|strong)$/i.test(v)) return 3
      return null
    }
    if(!Number.isFinite(v)||key==='pressure'&&v<=500) return null
    return key==='temperature'&&unit==='F'?v*1.8+32:v
  }
  function display(k,v){
    if(['rain','sunlight'].includes(k)) return v||'—'
    const n=numeric(k,v)
    return n==null?'—':+n.toFixed(1)+({temperature:'°'+unit,humidity:'%',pressure:' hPa',air_quality:' raw'}[k])
  }
  function category(k,v){
    const p=alertCenter.prefs
    switch(k){
      case 'temperature':return v>p.high?'High':v<p.low?'Low':'Normal'
      case 'humidity':return v>p.humid?'High':v<p.dry?'Low':'Normal'
      case 'air_quality':return v>p.raw?'Above '+p.raw:'At or below '+p.raw
      case 'rain':return wet(v)?'Detected':numeric(k,v)===0?'Dry':'Sensor state'
      case 'sunlight':return 'Light level'
      default:return 'Atmospheric'
    }
  }
  function gauge(k,v){
    const level={humidity:v,temperature:(v+10)*100/60,air_quality:v*50/alertCenter.prefs.raw,rain:numeric(k,v)*100,sunlight:numeric(k,v)*100/3}[k]
    if(numeric(k,v)==null||!Number.isFinite(level)) return ''
    return `<svg viewBox="0 0 40 40" class="dial" aria-hidden="true"><circle cx="20" cy="20" r="17"/><circle cx="20" cy="20" r="17" pathLength="100" stroke-dasharray="${Math.max(0,Math.min(level,100))} 100"/></svg>`
  }
  let previous
  function overview(){
    const {current:c,days,empty,demo}=state
    pageHeader()
    const type=demo?'storm':Object.hasOwn(labels,c.condition)?c.condition:wet(c.rain)?'rainy':numeric('sunlight',c.sunlight)===3?'sunny':null
    const today=days[0]
    const condition=labels[type]||(numeric('rain',c.rain)===0?'No rain detected':'Station reading')
    const solar=[['Sunrise',today?.sunrise],['Sunset',today?.sunset]].filter(([,v])=>v).map(([label,v])=>label+' '+escapeText(v)).join(' · ')
    $('#current').innerHTML=empty?`<h1>Waiting for readings</h1><p>Station data is unavailable.</p><button class="chip" data-action="preview">Explore demo ${icon('chevron-right')}</button>`:
      `<div class="temp"><span>${temperature(c.temperature)}</span><sup>${unit}</sup></div>
      <div><h1>${type?weather(type):''}${condition}</h1>
      <p>${today?'↑ '+temperature(today.high)+' &nbsp; ↓ '+temperature(today.low)+' &nbsp; · &nbsp; '+today.rainProbability+'% rain forecast':'Latest measurement'}</p>
      ${solar?'<p>'+solar+'</p>':''}
      ${demo?'<button class="chip" data-action="preview">Exit demo</button>':''}</div>`
    if(!empty&&previous!=null&&previous!==c.temperature&&!atmosphere.still()){
      const start=performance.now(),el=$('.temp span'),from=previous
      const count=now=>{
        const t=Math.min(1,(now-start)/550)
        el.textContent=temperature(from+(c.temperature-from)*t)
        if(t<1&&el.isConnected) requestAnimationFrame(count)
      }
      requestAnimationFrame(count)
    }
    previous=c.temperature
    $('#summary').innerHTML=metrics.slice(1,5).map(([k,name,,symbol])=>
      `<button data-action="inspect-${k}">${icon(symbol)}<span>${name}<b>${escapeText(display(k,c[k]))}</b></span></button>`).join('')
    field(type)
    return type
  }
  function airPanel(){
    const v=state.current.air_quality
    $('#air').innerHTML=heading('wind','Air quality','air')+(v==null?note('No MQ-135 reading available.'):`
      <div class="aqi">${+v.toFixed(1)}<span class="badge" style="color:${v>alertCenter.prefs.raw?'#ff9878':'#69ecc0'}">${category('air_quality',v)}</span>${note('MQ-135 sensor reading · uncalibrated')}</div>
      <div><div class="scale" style="--level:${Math.min(100,Math.max(0,v*50/alertCenter.prefs.raw))}%"></div><div class="axis"><span>0</span><span>Alert threshold ${alertCenter.prefs.raw}</span><span>${alertCenter.prefs.raw*2}+</span></div></div>`)
  }
  function field(type){
    const {current:c,days,demo,empty}=state
    const day=days[0]
    const paused=!demo&&activityRules.context(state,alertCenter.prefs,false).unavailable
    const risk=day&&(day.rainProbability>=50||['rainy','storm'].includes(day.condition))
    const advisory=paused?'Field advice requires a fresh station reading.':wet(c.rain)?'Rain was detected at the last reading. Recheck field conditions before harvesting or spraying.':!day?'Forecast unavailable.':risk?'Rain could interrupt harvesting and spraying. Look for a drier window.':'Lower rain risk today. Check field moisture and local wind before harvesting or spraying.'
    $('#field').innerHTML=`<div><h3>${demo?'Sample field':empty?'Waiting for station':'Latest field conditions'}</h3>
      <p>${empty?'Field readings unavailable.':metrics.filter(([k])=>['temperature','humidity','rain','sunlight'].includes(k)).map(([k,n])=>n+' '+escapeText(display(k,c[k]))).join(' &nbsp; · &nbsp; ')}</p>
      <h3>${day?'Today’s forecast · '+day.rainProbability+'% chance of rain':'Harvesting & spraying'}</h3>
      <p>${demo?'Sample forecast only.':advisory}</p>
      ${Number.isFinite(c.soil_moisture)?note('Soil moisture reading '+c.soil_moisture+'. Check crop-specific requirements before irrigating.'):''}</div>
      <div class="farm-art" aria-hidden="true">${type?weather(type):''}
      <svg viewBox="0 0 440 160" preserveAspectRatio="none"><path fill="#357f76" d="M0 85Q70 12 236 84T440 20V160H0"/>
      <path fill="#6bb578" d="M0 110Q220 25 440 95V160H0"/><path fill="#f5c381" d="M264 90V54L291 32L319 54V90"/>
      <path stroke="#174754" stroke-width="8" fill="none" d="M256 57L291 28L327 57"/><path fill="#386069" d="M283 90V65H301V90"/>
      <path fill="#21745e" d="M0 68Q240 84 440 155V160H0"/><path fill="#429762" d="M440 69Q211 86 0 160H440"/>
      <path stroke="#9dd775" stroke-width="9" fill="none" d="M88 163Q173 114 339 86M179 163Q248 113 365 89M275 163Q319 119 394 90M380 163L436 92"/></svg></div>`
  }


  function handle(key){
    if(root.classList.contains('drawer')) drawer()
    if(routes.has(key)){
      const hash=routes.get(key).hash
      if(location.hash===hash)openPage()
      else location.hash=hash
    }else if(key==='limits')alertCenter.preferences()
    else if(key==='modes')weatherModes.open()
    else if(key==='destination')explore.open('destination')
    else if(key==='top'){
      window.scrollTo({top:0,behavior:atmosphere.still()?'instant':'smooth'})
    }else if(key==='theme'){
      dashboardPrefs.set('theme',root.classList.toggle('day')?'day':'night')
    }else if(key==='about'){
      show('About SmartWeatherDash',note('WeatherIQ brings together local IoT readings, station history and model forecasts. Sensor times use your browser’s time zone.')+note('Hourly temperatures are interpolated. Rain detection records wet or dry conditions only. MQ-135 readings have no confirmed AQI calibration.')+note('Analytics compares up to 96 recent observations. Alert history is stored locally.'))
    }else if(key==='preview'){
      refresh.last=null
      preview=!preview
      state={...(preview?sample():{empty:true,current:{},days:[],history:[]}),health:state.health,notifications:state.notifications}
      render()
      document.dispatchEvent(new Event('readings'))
    }else if(key==='notifications') alertCenter.open()
    else if(!state) return false
    else if(key.startsWith('inspect-')||key==='air'){
      sensorAnalytics.select(key==='air'?'air_quality':key.slice(8))
      return handle('analytics')
    }
    else return false
    return true
  }
  return {overview,airPanel,metrics,numeric,gauge,display,category,handle,pageHeader}
})()

