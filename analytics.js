// Compare the same timestamped snapshot used by the live feed and history dialog.
const sensorAnalytics=(()=>{
  const page=$('#analytics')
  const picker=$('#sensorPicker')
  const graph=$('#analysisGraph')
  const categories={rain:['Dry','Wet'],sunlight:['Dark','Low','Medium','Bright']}
  const dedicated=Object.entries(industries.extra).filter(([,meta])=>meta[1]!==null)
    .map(([key,[label]],i)=>[key,label,'Dedicated','activity',['#ffbd63','#81daff','#86ebc4','#ee99df'][i%4]])
  const sensors=[...platform.metrics,...dedicated].map(([key,name,model,symbol,color])=>({
    key,name,model,symbol,color,states:categories[key]
  }))
  const selected=new Set(['temperature','humidity'])
  const stamp=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'})
  const day=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short'})
  const clock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'})
  const round=n=>Number(n.toFixed(2))
  const channel=k=>k.replace(/^(storage|workplace|greenhouse|poultry|dairy|water)_(temperature|humidity|air_quality)$/,'$2')
  const suffix=k=>({temperature:'°'+unit,humidity:'%',air_quality:' raw',pressure:' hPa'}[channel(k)]||industries.extra[k]?.[1]||'')
  const format=(m,v)=>v==null?'—':m.states?m.states[v]:round(v)+suffix(m.key)
  let period='all',layout='overlay',rows=[],series=[],active=0,pin=null,signature
  let x,modeDefaults=false
  const colors=m=>'style="--series:'+m.color+'"'

  picker.innerHTML=sensors.map(m=>`<button data-series="${m.key}" ${colors(m)} aria-pressed="${selected.has(m.key)}">
    <span>${icon(m.symbol)}${m.name}<i></i></span><strong>—</strong></button>`).join('')

  function select(key){
    if(!sensors.some(m=>m.key===key))return
    modeDefaults=false
    selected.clear()
    selected.add(key)
    period='all'
    pin=null
    signature=null
  }

  // Numeric sensors have independent axes. Discrete states always retain their
  // full scale, even if the detector never changed during this period.
  function scale(m,values){
    if(m.states)return {ticks:m.states,y:v=>100-100*v/(m.states.length-1)}
    if(!values.length)return {ticks:[],y:()=>50}
    const min=Math.min(...values),max=Math.max(...values)
    const desired=Math.max(.1,(max-min)/4)
    const magnitude=10**Math.floor(Math.log10(desired))
    const step=[1,1.25,1.5,2,2.5,3,4,5,6,8,10].find(v=>v*magnitude>=desired)*magnitude
    let low=Math.floor(Math.floor(min/step)*step*100)/100
    let high=Math.ceil(Math.ceil(max/step)*step*100)/100
    if(min===max){
      low=round(min-2*step)
      high=round(max+2*step)
    }
    if(channel(m.key)==='humidity'||m.key==='air_quality')low=Math.max(0,low)
    if(channel(m.key)==='humidity')high=Math.min(100,high)
    if(high<=low)high=low+1
    const ticks=Array.from({length:5},(_,i)=>round(low+i*(high-low)/4))
    return {ticks,y:v=>100*(high-v)/(high-low)}
  }

  function buildSeries(m){
    const samples=rows.map(r=>platform.numeric(channel(m.key),industries.read(r,m.key)))
    const values=samples.filter(Number.isFinite)
    return {...m,samples,values,...scale(m,values)}
  }
  function delta(m,a,b){
    if(a==null||b==null)return '—'
    if(m.states)return a===b?'Unchanged':format(m,a)+' → '+format(m,b)
    const change=round(b-a)
    return (change>0?'+':'')+change+(channel(m.key)==='humidity'?' pp':suffix(m.key))
  }

  function summary(){
    const columns=['Sensor','Readings','Low','Average','High','Latest','Change']
    const body=series.map(m=>{
      const v=m.values
      const average=m.states||!v.length?'—':format(m,v.reduce((sum,n)=>sum+n,0)/v.length)
      const cells=[m.name,v.length,...(v.length?[format(m,Math.min(...v)),average,format(m,Math.max(...v)),
        format(m,v.at(-1)),v.length>1?delta(m,v[0],v.at(-1)):'—']:Array(5).fill('—'))]
      return `<tr ${colors(m)}>${cells.map((cell,i)=>i?`<td data-label="${columns[i]}">${cell}</td>`:`<th scope="row">${icon(m.symbol)}${cell}</th>`).join('')}</tr>`
    }).join('')
    $('#statsBody').innerHTML=`<table><thead><tr>${columns.map(c=>'<th scope="col">'+c+'</th>').join('')}</tr></thead><tbody>${body}</tbody></table>`
    const p=alertCenter.prefs
    const notes={
      temperature:'Temperature alerts below '+p.low+'°C or above '+p.high+'°C.',
      humidity:'Humidity changes use percentage points (pp).',
      storage_temperature:'Indoor temperature limit '+p.storageTemp+'°C.',
      storage_humidity:'Indoor relative humidity limit '+p.storageHumidity+'%. Changes use percentage points (pp).',
      air_quality:'MQ-135 readings are uncalibrated. Alert limit '+p.raw+'.',
      rain:'Wet and dry indicate detection only.',
      sunlight:'Light levels use LDR categories.'
    }
    const indoor=series.filter(m=>m.key.startsWith('storage_'))
    $('#statsTitle').lastChild.textContent=indoor.length?'Storage report':'Period summary'
    const exceedances=indoor.map(m=>{
      const limit=m.key==='storage_temperature'?(unit==='F'?p.storageTemp*1.8+32:p.storageTemp):p.storageHumidity
      return m.values.length?m.name+' above limit in '+m.values.filter(v=>v>limit).length+' of '+m.values.length+' readings.':'No '+m.name.toLowerCase()+' history available.'
    })
    $('#analysisNotes').textContent=[...exceedances,'Change compares the first and last valid readings.',...series.map(m=>notes[m.key])].filter(Boolean).join(' ')
  }

  function trace(m){
    // End the path at missing measurements instead of bridging gaps.
    let strokes='',areas='',path='',points='',first,last
    function finish(){
      if(!path)return
      strokes+=path
      areas+=path+'V100H'+first+'Z'
      path=''
    }
    m.samples.forEach((v,i)=>{
      if(v===null){finish();return}
      last=x(i)
      const y=round(m.y(v))
      if(!path)first=last
      const isolated=!path&&m.samples[i+1]==null
      path+=!path?'M'+last+' '+y:m.states?'H'+last+'V'+y:'L'+last+' '+y
      if(isolated||m.values.length<=24)points+=`<i class="sample-point" style="left:${last}%;top:${y}%"></i>`
    })
    finish()
    return `<div class="sensor-trace" ${colors(m)} aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <defs><linearGradient id="area-${m.key}" x2="0" y2="1"><stop stop-color="${m.color}" stop-opacity=".21"/><stop offset="1" stop-color="${m.color}" stop-opacity=".01"/></linearGradient></defs>
        <path d="${areas}" fill="url(#area-${m.key})"/>
        <path d="${strokes}" fill="none" stroke="${m.color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      </svg>${points}<i class="sample-focus" data-point="${m.key}"></i></div>`
  }

  function axis(m){
    if(!m)return ''
    return `<div class="sensor-axis" ${colors(m)}>${m.ticks.slice().reverse().map(t=>'<span>'+t+'</span>').join('')}</div>`
  }
  function chart(group){
    const [left,right]=group
    const first=rows[0].at,span=rows.at(-1).at-first
    const tick=span<360000?clock:minuteClock
    const showDate=day.format(first)!==day.format(first+span)||span>=86400000
    const times=Array.from({length:span?7:1},(_,i)=>{
      const at=first+span*i/6
      return `<span style="--i:${span?i:3}">${showDate?day.format(at)+'<br>':''}${tick.format(at)}</span>`
    })
    return `<div class="analysis-chart">
      <div class="axis-keys">
        ${group.map(m=>`<b ${colors(m)}>${m.name} ${suffix(m.key)}</b>`).join('')}
        ${right?'':`<span data-value="${left.key}" ${colors(left)}></span>`}
      </div>
      <div class="axis-frame">
        ${axis(left)}
        <div class="comparison">
          ${group.map(trace).join('')}
          <i class="pin-guide"></i><i class="inspect-guide"></i>
        </div>${axis(right)}
        <div class="time-axis">${times.join('')}</div>
      </div>
    </div>`
  }

  function inspect(index){
    active=Math.max(0,Math.min(rows.length-1,index))
    const row=rows[active]
    const ref=pin===null?null:rows.findIndex(r=>r.at===pin)
    const pinned=ref!==null&&ref>=0
    graph.style.setProperty('--cursor',x(active)+'%')
    graph.style.setProperty('--reference',pinned?x(ref)+'%':'0%')
    graph.classList.toggle('pinned',pinned)
    for(const m of series){
      const point=graph.querySelector('[data-point="'+m.key+'"]')
      if(!point)continue
      const v=m.samples[active]
      point.hidden=v===null
      if(v!==null)point.style.top=m.y(v)+'%'
      const label=graph.querySelector('[data-value="'+m.key+'"]')
      if(label)label.textContent=clock.format(row.at)+' · '+format(m,v)+(pinned?' ('+delta(m,m.samples[ref],v)+')':'')
    }
    const values=series.map(m=>`<b ${colors(m)}>${m.name} ${format(m,m.samples[active])}</b>`).join('')
    $('#analysisValues').innerHTML='<time>'+stamp.format(row.at)+'</time>'+values
    graph.setAttribute('aria-valuenow',active+1)
    graph.setAttribute('aria-valuetext',[stamp.format(row.at),...series.map(m=>m.name+' '+format(m,m.samples[active]))].join(', '))
    $('#pinReading').setAttribute('aria-pressed',pinned)
    $('#pinReading span:last-child').textContent=pinned?'Unpin':'Pin reading'
    const baseline=$('#analysisBaseline')
    baseline.hidden=!pinned
    if(pinned)baseline.innerHTML='Change from '+stamp.format(pin)+series.map(m=>
      `<b ${colors(m)}>${m.name} ${delta(m,m.samples[ref],m.samples[active])}</b>`).join('')
  }
  function togglePin(){
    pin=pin===null?rows[active].at:null
    inspect(active)
  }
  $('#pinReading').onclick=togglePin
  graph.onclick=e=>{
    if(e.target.closest('.comparison')&&(pin===null||pin===rows[active].at))togglePin()
  }
  graph.onpointermove=graph.onpointerdown=e=>{
    const track=e.target.closest('.comparison')
    if(!track)return
    const rect=track.getBoundingClientRect()
    const pos=(e.clientX-rect.left)*100/rect.width
    const nearest=rows.reduce((best,r,i)=>Math.abs(pos-x(i))<Math.abs(pos-x(best))?i:best,0)
    if(nearest!==active)inspect(nearest)
  }
  graph.onkeydown=e=>{
    if(graph.tabIndex<0)return
    const keys={ArrowLeft:active-1,ArrowRight:active+1,ArrowDown:active-1,ArrowUp:active+1,Home:0,End:rows.length-1}
    if(e.key==='Enter'){togglePin();return}
    if(!Object.hasOwn(keys,e.key))return
    e.preventDefault()
    inspect(keys[e.key])
  }

  function render(){
    if(!state||page.hidden)return
    const history=state.history.map(r=>({...r,at:+fromUTC(r.timestamp)}))
      .filter(r=>Number.isFinite(r.at)).sort((a,b)=>a.at-b.at)
    // Keep channels with real history accessible even when the current sample is missing.
    const mode=weatherModes.current
    const availableKeys=new Set()
    for(const b of picker.children){
      const key=b.dataset.series
      const reported=history.some(r=>industries.read(r,key)!=null)
      b.hidden=!!industries.extra[key]&&(!mode?.keys.includes(key)||!reported)
      if(b.hidden)selected.delete(key)
      else if(reported)availableKeys.add(key)
    }
    if(modeDefaults||!selected.size){
      const preferred=mode?.metrics||[]
      selected.clear()
      for(const key of [...preferred,...availableKeys]){
        if(availableKeys.has(key))selected.add(key)
        if(selected.size===2)break
      }
      if(!selected.size)selected.add('temperature')
    }
    const stationOnly=mode?.metrics.some(k=>industries.extra[k])&&![...selected].some(k=>industries.extra[k])
    $('#analysisTitle').lastChild.textContent=stationOnly?'Outdoor station · Sensor comparison':(mode?.analytics||'Analytics')+' · Sensor comparison'
    const previous=rows[active]?.at
    const followLatest=active===rows.length-1
    const begin=$('#begin').value,end=$('#end').value
    const from=period==='custom'?(begin?+new Date(begin):-Infinity):
      period==='all'?-Infinity:history.at(-1)?.at-Number(period)*3600000
    const to=period==='custom'&&end?+new Date(end)+59999:Infinity
    rows=history.filter(r=>r.at>=from&&r.at<=to)
    if(!rows.some(r=>r.at===pin))pin=null
    const source=state.demo?'Demo':state.stale?'Offline · Saved history':'Station'
    $('#analysisCount').textContent=source+' · '+rows.length+' of '+history.length+' recent readings'
    $('#analysisPreview').hidden=!state.empty&&!state.demo
    $('#analysisPreview').textContent=state.demo?'Exit demo':'Explore demo'
    $('#analysisDates').hidden=period!=='custom'
    for(const b of $('#analysisRange').children)b.setAttribute('aria-pressed',period===b.dataset.period)
    for(const b of picker.children){
      const key=b.dataset.series
      b.setAttribute('aria-pressed',selected.has(key))
      b.disabled=selected.size===1&&selected.has(key)
      
      b.querySelector('strong').textContent=industries.format(key,industries.read(rows.at(-1),key))
    }
    series=[...selected].map(k=>buildSeries(sensors.find(m=>m.key===k)))
    const available=series.filter(m=>m.values.length)
    const split=available.length>2||layout==='split'&&available.length>1
    for(const b of $('#analysisMode').children){
      b.setAttribute('aria-pressed',b.dataset.layout===(split?'split':'overlay'))
      b.disabled=available.length<2||available.length>2
    }
    const messages=['Select sensors to compare. Temperature, humidity and MQ-135 without a site label are outdoor station readings.']
    if(selected.has('storage_temperature')||selected.has('storage_humidity'))messages.push('Only labelled indoor readings are included for storage. Other channels belong to the station.')
    if(available.length>2)messages.push('Three or more sensors use separate scales on a shared timeline.')
    else if(available.length===2&&!split)messages.push('Each line uses its matching colour axis.')
    if(available.length&&rows.length>1)messages.push('Tap a point to pin it, then inspect another to see changes.')
    const missing=series.filter(m=>!m.values.length)
    if(missing.length&&available.length)messages.push('No readings for '+missing.map(m=>m.name.toLowerCase()).join(', ')+'.')
    $('#analysisHelp').textContent=messages.join(' ')
    summary()
    const empty=from>to?'Choose an end time after the start time.':
      !history.length?'No station history available yet.':
      !rows.length?'No recent readings in this range. Available from '+stamp.format(history[0].at)+' to '+stamp.format(history.at(-1).at)+'.':
      !available.length?'The selected sensors have no reported values in this period.':''
    $('#analysisInspect').hidden=!!empty
    $('#analysisBaseline').hidden=true
    graph.classList.toggle('split',split)
    graph.tabIndex=empty?-1:0
    if(empty){
      graph.removeAttribute('role')
      for(const key of ['valuemin','valuemax','valuenow','valuetext','label'])graph.removeAttribute('aria-'+key)
      graph.innerHTML='<div class="analysis-empty">'+icon('chart-no-axes-combined')+empty+'</div>'
      return
    }
    const first=rows[0].at,span=rows.at(-1).at-first
    x=i=>span?100*(rows[i].at-first)/span:50
    graph.setAttribute('role','slider')
    graph.setAttribute('aria-label','Inspect sensor values. Use arrow keys to move and Enter to pin a reading.')
    graph.setAttribute('aria-valuemin',1)
    graph.setAttribute('aria-valuemax',rows.length)
    if(!span)$('#analysisHelp').textContent='One timestamp available. A trend needs another reading.'
    graph.innerHTML=split?available.map(m=>chart([m])).join(''):chart(available)
    const index=rows.findIndex(r=>r.at===previous)
    inspect(followLatest||index<0?rows.length-1:index)
  }

  picker.onclick=e=>{
    const b=e.target.closest('[data-series]')
    if(!b)return
    modeDefaults=false
    const key=b.dataset.series
    if(selected.has(key)){
      if(selected.size===1)return
      selected.delete(key)
    }else selected.add(key)
    render()
  }
  $('#analysisMode').onclick=e=>{
    const b=e.target.closest('[data-layout]')
    if(b){layout=b.dataset.layout;render()}
  }
  $('#analysisRange').onclick=e=>{
    const b=e.target.closest('[data-period]')
    if(b){period=b.dataset.period;render()}
  }
  $('#analysisDates').onchange=render
  $('#clearDates').onclick=()=>{
    $('#begin').value=$('#end').value=''
    period='all'
    render()
    $('#analysisRange [data-period=all]').focus()
  }
  function update(){
    if(page.hidden||!state)return
    const next=JSON.stringify([state.history,state.demo,state.stale,unit,alertCenter.prefs])
    if(signature!==next){
      signature=next
      render()
    }
  }
  document.addEventListener('mode-change',()=>{
    const {metrics}=weatherModes.current
    modeDefaults=true
    selected.clear()
    for(const key of metrics)selected.add(key)
    for(const b of picker.children){
      const key=b.dataset.series
      b.style.order=metrics.includes(key)?metrics.indexOf(key):2
    }
    period='all'
    layout='overlay'
    pin=null
    signature=null
    update()
  })
  document.addEventListener('analytics-open',update)
  document.addEventListener('readings',update)
  update()
  return {select}
})()
