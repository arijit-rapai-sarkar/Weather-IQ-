const explore = (() => {
  let account = {username:null,places:[]}
  let selected, comparison, leaflet, map, timer, request, chat = [], sending = false
  let page = '', failed = false, pending = false, revision = 0
  const localTime = date => date.toLocaleString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
  const station = () => {
    const loc=state?.health?.device?.location
    return {lat:loc?.lat??22.738318,lng:loc?.lng??88.479709,name:loc?.city||'Barrackpore'}
  }

  dialog.addEventListener('leaveview',()=>{
    page=''
    clearInterval(timer)
    if(map) map.remove()
    map=null
  })

  function view(key,title,html){
    show(title,html)
    page=key
    dialog.className=key+'-view'
  }

  function link(label,handler,name,primary=false){
    const b=document.createElement('button')
    b.type='button'
    b.className=primary?'chip primary':'chip'
    b.innerHTML=(name?icon(name):'')+escapeText(label)
    b.onclick=handler
    return b
  }

  function message(text){
    const el=$('#notice')
    if(el) el.textContent=text
  }

  // Account information is scoped to the server session, never to localStorage.
  async function accountRequest(path,method='GET',data){
    const res=await fetch(apiBase+'account/'+path,{
      method,credentials:'include',cache:'no-store',signal:AbortSignal.timeout(10000),
      headers:{'X-Weather-Client':'dashboard',...(data && {'Content-Type':'application/json'})},
      body:data?JSON.stringify(data):undefined
    })
    const body=await res.json().catch(()=>null)
    if(!res.ok || !body || !Array.isArray(body.places)){
      if(res.status===401 && path!=='login') setAccount({username:null,places:[]})
      throw new Error(typeof body?.detail==='string'?body.detail:'Account service unavailable. Start FastAPI on port 8000.')
    }
    setAccount(body)
  }

  function setAccount(profile){
    if(profile.username!==account.username){
      chat=[]
      revision++
      if(account.username) selectPlace(null)
    }
    account=profile
    $('#account').innerHTML=icon(account.username?'user-round-check':'user-round')+
      '<span>'+escapeText(account.username||'Sign in')+'</span>'
    $('#account').title=account.username?'Manage account':'Sign in'
  }

  async function submitAccount(button,path,method,data,done){
    button.disabled=true
    message('')
    try{
      await accountRequest(path,method,data)
      if(button.isConnected) done()
    }catch(error){
      if(button.isConnected) message(error instanceof TypeError?'Cannot reach the account server. Start FastAPI on port 8000.':error.message)
    }finally{button.disabled=false}
  }

  function accountView(register=false,back=false){
    const notice='<p id="notice" role="status"></p>'
    if(account.username){
      view('account','Your account',`<p class="identity">${icon('user-round-check')}${escapeText(account.username)}</p>
        <h3>Saved cities</h3><div id="saved"></div>${notice}<div class="chips" id="accountActions"></div>`)
      const saved=$('#saved')
      if(!account.places.length) saved.innerHTML=note('Save a city from Compare to find it here on your next visit.')
      for(const place of account.places){
        const row=document.createElement('div')
        row.className='saved-row'
        const remove=link('Remove',()=>submitAccount(remove,'places/'+place.city_id,'DELETE',null,()=>accountView()))
        row.append(link(place.name,()=>{selectPlace(place); explorer('compare')},'map-pin'),remove)
        saved.append(row)
      }
      const logout=link('Sign out',()=>submitAccount(logout,'logout','POST',null,()=>{dialog.close();toast('Signed out')}),'log-out')
      $('#accountActions').append(link('Compare weather',()=>explorer('compare'),'arrow-left-right',true),logout)
      return
    }
    const title=register?'Create account':'Sign in'
    view('account',title,note('Save comparison cities and access them on your other devices.')+
      `<form class="credentials">
        <label>Username<input required name="username" autocomplete="username" minlength="3" maxlength="32" pattern="[A-Za-z0-9_.\\-]{3,32}" title="3–32 letters, numbers, dots, underscores or hyphens"></label>
        <label>Password<input required name="password" type="password" autocomplete="${register?'new-password':'current-password'}" minlength="10" maxlength="128" placeholder="At least 10 characters"></label>
        ${notice}<button class="chip primary">${title}</button></form><div class="chips" id="accountActions"></div>`)
    const form=$('.credentials')
    $('#accountActions').append(link(register?'Already registered? Sign in':'Create account',()=>accountView(!register,back)))
    form.onsubmit=e=>{
      e.preventDefault()
      submitAccount(form.querySelector('button'),register?'register':'login','POST',Object.fromEntries(new FormData(form)),()=>{
        if(back) explorer('compare')
        else accountView()
      })
    }
    form.elements.username.focus()
  }

  // Weather lookup runs only for a selected place, separate from station ingest.
  function selectPlace(place){
    request?.abort()
    selected=place
    comparison=null
    failed=pending=false
  }

  async function updateComparison(){
    if(!selected || pending || document.hidden) return
    const place=selected
    request=new AbortController()
    const controller=request
    const timeout=setTimeout(()=>controller.abort(),10000)
    pending=true
    renderComparison()
    try{
      const params=new URLSearchParams({latitude:place.lat.toFixed(2),longitude:place.lng.toFixed(2),
        current:'temperature_2m,relative_humidity_2m,surface_pressure',timeformat:'unixtime'})
      const res=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal:controller.signal,cache:'no-store'})
      if(!res.ok) throw Error()
      const {current}=await res.json()
      if(place!==selected || controller!==request) return
      if(![current?.temperature_2m,current?.relative_humidity_2m,current?.surface_pressure,current?.time].every(Number.isFinite)) throw Error()
      comparison={city:place.name,temperature:current.temperature_2m,humidity:current.relative_humidity_2m,
        pressure:current.surface_pressure,at:current.time*1000,checked:Date.now()}
      failed=false
    }catch{
      if(controller===request) failed=true
    }finally{
      clearTimeout(timeout)
      if(controller===request){
        pending=false
        renderComparison()
      }
    }
  }

  function renderComparison(){
    if(page!=='compare') return
    const output=$('#comparison')
    if(!state){output.innerHTML=note('Connecting to the station…');return}
    const here=state.current
    const localName=state.demo?'Demo station':station().name
    const localDate=state.demo?'Sample data':here.timestamp?localTime(fromUTC(here.timestamp)):'Time unknown'
    const other=selected?comparison:state.history.at(-2)
    const name=selected?.name||'Previous reading'
    const controls=$('#compareActions')
    controls.replaceChildren()
    if(selected){
      controls.append(link('Map',()=>explorer('map'),'map'))
      if(selected.city_id){
        const saved=account.places.some(p=>p.city_id===selected.city_id)
        const save=link(saved?'Unsave':'Save city',()=>{
          if(!account.username) return accountView(false,true)
          submitAccount(save,saved?'places/'+selected.city_id:'places',saved?'DELETE':'POST',saved?null:selected,renderComparison)
        },'bookmark')
        controls.append(save)
      }
    }
    const update=link(pending?'Updating…':'Refresh',()=>{
      refresh()
      updateComparison()
    },'refresh-cw')
    update.disabled=pending
    controls.append(update)
    if(!other){
      output.innerHTML=note(selected?(pending?'Fetching current weather for '+name+'…':'Weather unavailable for '+name+'. Try refreshing or choose another city.'):'Search a city or use your location to compare with the station.')
      return
    }
    const at=selected?other.at:fromUTC(other.timestamp).getTime()
    const isF=unit==='F'
    const metrics=[
      ['Temperature','temperature','°'+unit,isF?1.8:1,isF?32:0],
      ['Humidity','humidity','%',1,0],
      ['Pressure','pressure',' hPa',1,0],
      ['Air quality','air_quality',' raw',1,0]
    ]
    const rows=metrics.map(([label,key,suffix,factor,offset])=>{
      const a=here[key],b=other[key]
      if(state.empty&&Number.isFinite(b)) return '<tr><th scope="row">'+label+'</th><td>—</td><td>'+ +(b*factor+offset).toFixed(1)+suffix+'</td><td>—</td></tr>'
      if(!Number.isFinite(a)||!Number.isFinite(b)) return ''
      const format=n=>+(n*factor+offset).toFixed(1)+suffix
      const delta=+((selected?b-a:a-b)*factor).toFixed(1)
      const diff=delta===0?'Same':(delta>0?'+':'')+delta+(key==='humidity'?' pp':suffix)
      return `<tr><th scope="row">${label}</th><td>${format(a)}</td><td>${format(b)}</td><td>${diff}</td></tr>`
    }).join('')
    output.innerHTML=`<div class="places"><div>${escapeText(localName)}<small>${escapeText(localDate)}</small></div>
      ${icon('arrow-left-right')}<div>${escapeText(name)}<small>${localTime(new Date(at))}</small></div></div>
      <table><thead><tr><th>Metric</th><th>Station</th><th>${selected?'Place':'Earlier'}</th><th>Change</th></tr></thead><tbody>${rows}</tbody></table>`+
      note((selected?'Change is place minus station.':'Change is the latest reading minus the previous one.')+' Humidity differences use percentage points.')+
      (selected?note((failed?'Update failed. Showing the last result. ':Date.now()-at>3600000?'Reading is over an hour old. ':'')+'Open-Meteo checked '+localTime(new Date(other.checked))+'. Refreshes every 5 minutes while open.'):'')
    if(selected){
      controls.append(link('Ask AI',()=>assistant('Compare my station with the selected city'),'sparkles',true),
        link('Previous reading',()=>{selectPlace(null);explorer('compare')}))
    }
  }

  function loadLeaflet(){
    if(!leaflet){
      const css=document.createElement('link')
      css.rel='stylesheet'
      css.href='./leaflet/leaflet.css'
      document.head.append(css)
      leaflet=new Promise((resolve,reject)=>{
        const script=document.createElement('script')
        script.src='./leaflet/leaflet.js'
        script.onload=resolve
        script.onerror=()=>{leaflet=null;reject(Error())}
        document.head.append(script)
      })
    }
    return leaflet
  }

  async function showMap(){
    const mount=$('#weatherMap')
    try{await loadLeaflet()}catch{message('Map library unavailable. You can still search for a city.');return}
    if(!mount.isConnected) return
    const base=station()
    const center=selected||base
    map=L.map(mount,{scrollWheelZoom:false}).setView([center.lat,center.lng],selected?11:10)
    const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    })
    tiles.once('tileerror',()=>{if(mount.isConnected) message('Some map tiles are unavailable. Check your connection.')})
    tiles.addTo(map)
    function marker(place,label,color){
      const text=document.createElement('span')
      text.textContent=label
      L.circleMarker([place.lat,place.lng],{radius:9,weight:3,color:'#fff',fillColor:color,fillOpacity:1}).addTo(map).bindTooltip(text,{permanent:true,direction:'top',offset:[0,-10]})
    }
    marker(base,'Station · '+base.name,'#126faf')
    if(selected) marker(selected,selected.name,'#8853dc')
    const actions=$('#mapActions')
    actions.append(link('Station',()=>map.setView([base.lat,base.lng],11),'cpu'))
    if(selected) actions.append(link('Both pins',()=>map.fitBounds([[base.lat,base.lng],[selected.lat,selected.lng]],{padding:[45,45],maxZoom:13})))
    actions.append(link('Compare weather',()=>{
      if(!selected) selectPlace({...base,name:base.name+' area'})
      explorer('compare')
    },'arrow-left-right',true))
    map.invalidateSize()
  }

  function explorer(key){
    const isMap=key==='map'
    const destination=key==='destination'
    view(key,destination?'Choose destination':isMap?'Weather map':'Compare weather',`
      <form id="search"><input required minlength="2" maxlength="80" aria-label="City name" placeholder="Find a city" autocomplete="off"><button title="Search cities" aria-label="Search cities">${icon('search')}</button></form>
      <div class="chips" id="shortcuts"></div><details class="privacy"><summary>How location is used</summary>
      We request device location only when you choose it. The map loads tiles from OpenStreetMap. Comparison sends coordinates rounded to about 1 km to Open-Meteo. Your location stays separate from the station and is never saved to your account.</details>
      <p id="notice" role="status"></p><div id="matches"></div>
      ${isMap?'<div id="weatherMap"></div><div class="chips" id="mapActions"></div>':'<div id="comparison" aria-live="polite"></div><div class="chips" id="compareActions"></div>'}
      <small class="credit">City search and weather by <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> · Locations by GeoNames</small>`)
    const form=$('#search')
    const choose=place=>{
      if(!form.isConnected)return
      if(destination){
        dialog.close()
        modeWeather.choose(place)
      }else{selectPlace(place);explorer(key)}
    }
    if(destination)$('#notice').textContent='Choose a city to check its local forecast with Open-Meteo. The destination lasts for this session.'
    const locate=link('Use my location',()=>{
      if(!navigator.geolocation) return message('Location needs HTTPS or localhost. Search by city instead.')
      locate.disabled=true
      message('Waiting for device location…')
      navigator.geolocation.getCurrentPosition(({coords})=>{
        choose({name:'My location',lat:+coords.latitude.toFixed(2),lng:+coords.longitude.toFixed(2)})
      },error=>{
        if(!form.isConnected) return
        locate.disabled=false
        message(error.code===1?'Location permission denied. Search by city or allow location in browser settings.':'Could not locate this device. Search by city or retry.')
      },{enableHighAccuracy:false,timeout:12000,maximumAge:60000})
    },'locate-fixed')
    $('#shortcuts').append(locate)
    if(!isMap) $('#shortcuts').append(link('Station area',()=>choose({...station(),name:station().name+' area'}),'map-pin'))
    if(destination){
      for(const city of account.places)$('#shortcuts').append(link(city.name,()=>choose(city),'bookmark'))
    }else if(account.places.length) $('#shortcuts').append(link('Saved cities',()=>accountView(),'bookmark'))
    form.onsubmit=async event=>{
      event.preventDefault()
      const query=form.querySelector('input').value.trim()
      if(query.length<2) return message('Enter at least two letters.')
      const submit=form.querySelector('button')
      submit.disabled=true
      $('#matches').replaceChildren()
      message('Finding cities…')
      try{
        const params=new URLSearchParams({name:query,count:5,language:'en'})
        const res=await fetch('https://geocoding-api.open-meteo.com/v1/search?'+params,{signal:AbortSignal.timeout(10000)})
        if(!res.ok) throw Error()
        const {results=[]}=await res.json()
        if(!form.isConnected) return
        message(results.length?'Select a result':'No matching cities. Try another spelling.')
        for(const r of results){
          const place={name:[r.name,r.admin1,r.country_code].filter(Boolean).join(', '),city_id:r.id,lat:r.latitude,lng:r.longitude}
          $('#matches').append(link(place.name,()=>choose(place),'map-pin'))
        }
      }catch{if(form.isConnected) message('City search unavailable. Check your internet connection.')}
      finally{submit.disabled=false}
    }
    if(destination)return
    if(isMap) showMap()
    else{
      renderComparison()
      if(selected && (!comparison||Date.now()-comparison.checked>=300000)) updateComparison()
      timer=setInterval(updateComparison,300000)
    }
  }
  document.addEventListener('readings',renderComparison)
  document.addEventListener('visibilitychange',()=>{
    if(page==='compare' && !document.hidden && (!comparison || Date.now()-comparison.checked>=300000)) updateComparison()
  })

  function drawChat(){
    if(page!=='assistant') return
    const feed=$('#messages')
    feed.replaceChildren()
    if(!chat.length) feed.innerHTML=note('Ask about temperature, rain, air quality or the latest comparison.')
    for(const turn of chat){
      const bubble=document.createElement('div')
      bubble.className='bubble '+turn.role
      bubble.textContent=turn.content
      if(turn.engine){
        const footer=document.createElement('small')
        footer.textContent=turn.engine
        bubble.append(footer)
      }
      feed.append(bubble)
    }
    if(sending) feed.append('Checking the weather…')
    feed.scrollTop=feed.scrollHeight
    const choices=$('#suggestions')
    choices.replaceChildren()
    const prompts=chat.at(-1)?.followups||['Will it rain tomorrow?','How is the air quality?']
    if(!sending){
      for(const text of prompts.slice(0,2)) choices.append(link(text,()=>ask(text)))
      choices.append(link('Compare',()=>explorer('compare'),'arrow-left-right'))
    }
    $('#question button').disabled=sending
  }

  function offlineAnswer(query){
    const {current,days}=state
    if(state.empty) return 'No station readings available.'
    if(/compar|versus/i.test(query)){
      return comparison?'The station reads '+temperature(current.temperature)+unit+' and '+current.humidity+'% humidity. '+comparison.city+' reads '+temperature(comparison.temperature)+unit+' and '+comparison.humidity+'% humidity.':'Select a city in Compare first.'
    }
    const day=days[Number(/tomorrow/i.test(query))]
    if(day && /rain|forecast|tomorrow/i.test(query)) return (day===days[0]?'Today':'Tomorrow')+': '+day.rainProbability+'% chance of rain, high '+temperature(day.high)+unit+', low '+temperature(day.low)+unit+'.'
    if(/air quality|aqi/i.test(query)) return 'MQ-135 reading '+current.air_quality+' (uncalibrated)'
    return 'FastAPI is offline. Latest dashboard values are '+temperature(current.temperature)+unit+', humidity '+current.humidity+'%, pressure '+current.pressure+' hPa.'
  }

  async function ask(query){
    query=query.trim()
    if(sending||!query||!state) return
    const version=revision
    const history=chat.slice(-8).map(({role,content,topic})=>({role,content,topic}))
    chat.push({role:'user',content:query})
    sending=true
    $('#question input').value=''
    drawChat()
    const context={iotData:{current:{...state.current,rain:state.demo||/^(yes|true|wet|rain|raining|1)$/i.test(state.current.rain)}}}
    const comparing=/\b(compare|comparison|versus|vs)\b/i.test(query)
    if(comparing && selected && (!comparison||Date.now()-comparison.checked>300000)) await updateComparison()
    if(comparison && !failed && Date.now()-comparison.at<3600000) context.externalWeather={current:comparison}
    if(comparing && selected && !context.externalWeather){
      sending=false
      if(version===revision) chat.push({role:'assistant',content:'No recent weather is available for this place. Refresh Compare or choose another city.'})
      return drawChat()
    }
    const result=await api('ai/assistant',{query,history,context})
    sending=false
    if(version!==revision) return drawChat()
    const engine=result?.answer?result.engine:'Dashboard only · FastAPI unavailable'
    chat.push({role:'assistant',content:result?.answer?.replaceAll('**','')||offlineAnswer(query),topic:result?.topic,
      engine:(state.empty?'No station data · Estimates only · ':state.demo?'Demo data · ':'')+engine+(/AQI/i.test(result?.answer||'')?' · MQ-135 calibration unverified':''),followups:result?.suggestedFollowUps})
    chat=chat.slice(-16)
    drawChat()
  }

  function assistant(initial){
    view('assistant','Weather assistant',`
      <div class="chat-head"><span>${state.demo?'Demo data · Sample station':escapeText(station().name)}${comparison?' · '+escapeText(comparison.city):''}</span><button id="resetChat">Clear</button></div>
      <div id="messages" role="log" aria-live="polite"></div>
      <div class="chips" id="suggestions"></div>
      <form id="question"><input required maxlength="500" autocomplete="off" placeholder="Ask about the weather…" aria-label="Weather question"><button aria-label="Send question" title="Send question">${icon('send')}</button></form>`)
    $('#question').onsubmit=e=>{e.preventDefault();ask($('#question input').value)}
    $('#resetChat').onclick=()=>{revision++;chat=[];drawChat()}
    drawChat()
    if(initial) ask(initial)
    else $('#question input').focus()
  }

  function open(key){
    if(key==='account') return accountView()
    if(!state) return toast('Connecting to the station…')
    if(key==='assistant') assistant()
    else explorer(key)
  }
  accountRequest('me').catch(()=>{})
  return {open}
})()
