// Reuse the dashboard's bounded, chronological snapshot. No separate polling.
function showSensorHistory(){
  const metrics = [
    {key:'temperature', label:'Temperature', icon:'thermometer', suffix:'°'+unit, color:'#84d5ff'},
    {key:'humidity', label:'Humidity', icon:'droplets', suffix:'%', color:'#76e4cd'},
    {key:'pressure', label:'Pressure', icon:'gauge', suffix:' hPa', color:'#c1abff'},
    {key:'air_quality', label:'Air quality', icon:'leaf', suffix:' raw', color:'#ffcf85'}
  ]
  const stamp = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
  const precise = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'})
  const pageSize = 8
  let metric = metrics[0], duration = 0, rows = [], page = 0

  function value(row,m){
    const v = row[m.key]
    if(!Number.isFinite(v)) return null
    return m.key==='temperature' && unit==='F' ? v*1.8+32 : v
  }
  const format = (v,m=metric) => v==null ? '—' : +v.toFixed(1)+m.suffix

  show('Sensor history',`
    <div class="history-tools">
      <small id="historyCount"></small>
      <div id="historyRange" role="group" aria-label="Time before latest reading">
        ${[1,6,24,0].map(h=>`<button data-hours="${h}" aria-pressed="${h===0}">${h?h+'h':'All'}</button>`).join('')}
      </div>
    </div>
    <div id="historyMetrics" role="group" aria-label="Select sensor">
      ${metrics.map((m,i)=>`<button style="--tint:${m.color}" data-metric="${i}" aria-pressed="${i===0}">
        <span>${icon(m.icon)}${m.label}</span><strong></strong></button>`).join('')}
    </div>
    <div id="historyTrend"></div>
    <div class="history-tools">
      <h3>Readings</h3>
      <div class="history-pages">
        <button id="historyNewer" aria-label="Newer readings">${icon('chevron-left')}</button>
        <span id="historyPage"></span>
        <button id="historyOlder" aria-label="Older readings">${icon('chevron-right')}</button>
      </div>
    </div>
    <table id="historyTable">
      <thead><tr><th>Local time</th><th>Temp.</th><th>Humidity</th><th>Pressure</th><th>MQ-135</th></tr></thead>
      <tbody></tbody>
    </table>`)
  dialog.className='history-view'

  function renderTable(){
    const count = Math.ceil(rows.length/pageSize)
    page = Math.max(0,Math.min(page,count-1))
    const end = rows.length-page*pageSize
    $('#historyNewer').disabled = !page
    $('#historyOlder').disabled = page+1>=count
    $('#historyPage').textContent = count ? (page+1)+' / '+count : '0 / 0'
    $('#historyTable tbody').innerHTML = rows.slice(Math.max(0,end-pageSize),end).reverse().map(r=>
      `<tr><th scope="row" title="${precise.format(r.at)}">${stamp.format(r.at)}</th>${metrics.map(m=>{
        const v=value(r,m)
        return `<td>${m.key==='air_quality' && v!==null ? +v.toFixed(1) : format(v,m)}</td>`
      }).join('')}</tr>`
    ).join('')
  }

  function renderTrend(){
    const box=$('#historyTrend')
    box.style.setProperty('--tint',metric.color)
    const points=rows.map(r=>({at:r.at,v:value(r,metric)})).filter(p=>p.v!==null)
    if(!points.length){
      box.innerHTML=note(rows.length?'No '+metric.label.toLowerCase()+' readings in this interval.':'No sensor readings available. History refreshes with the dashboard.')
      return
    }
    const values=points.map(p=>p.v)
    const min=Math.min(...values), max=Math.max(...values)
    const average=values.reduce((sum,v)=>sum+v,0)/points.length
    const first=points[0].at, span=points.at(-1).at-first
    const stats=[['Min',min],['Average',average],['Max',max]]
    box.innerHTML=`<div class="history-summary">${stats.map(([name,v])=>`<span>${name} <b>${format(v)}</b></span>`).join('')}</div>`
    if(!span){
      box.insertAdjacentHTML('beforeend',note('Waiting for another timestamp to plot the trend.'))
      return
    }

    // Scale by elapsed time, so irregular sensor intervals retain their spacing.
    const middle=Math.round((max+min)*5)/10
    const step=Math.max(.1,Math.ceil(Math.max(max-middle,middle-min)*5)/10)
    const bottom=middle-2*step
    const x=p=>100*(p.at-first)/span
    const y=p=>100-25*(p.v-bottom)/step
    const path=points.map((p,i)=>(i?'L':'M')+x(p).toFixed(3)+' '+y(p).toFixed(3)).join(' ')
    const tickFormat=span<60000?precise:span>=86400000?stamp:minuteClock
    const times=Array.from({length:5},(_,i)=>tickFormat.format(new Date(first+span*i/4)))
    box.insertAdjacentHTML('beforeend',`
      <div class="history-cursor"><span></span><b></b></div>
      <div class="history-graph">
        <div class="history-scale">${[4,3,2,1,0].map(i=>`<span>${+(bottom+i*step).toFixed(1)}</span>`).join('')}</div>
        <div class="history-plot" role="slider" aria-label="${metric.label} reading" tabindex="0" aria-valuemin="1" aria-valuemax="${points.length}">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="historyFill" x2="0" y2="1"><stop stop-color="${metric.color}" stop-opacity=".32"/><stop offset="1" stop-color="${metric.color}" stop-opacity=".015"/></linearGradient></defs>
            <path d="M0 0H100M0 25H100M0 50H100M0 75H100M0 100H100" vector-effect="non-scaling-stroke" stroke="#d5edff30" stroke-dasharray="3 4"/>
            <path d="${path} L100 100H0Z" fill="url(#historyFill)"/>
            <path class="history-line" d="${path}" fill="none" vector-effect="non-scaling-stroke" stroke="${metric.color}" stroke-linejoin="round" stroke-width="2.6"/>
          </svg>
          ${points.length<=24?points.map(p=>`<i style="left:${x(p)}%;top:${y(p)}%"></i>`).join(''):''}
          <div class="history-marker"><i></i></div>
        </div>
        <div class="history-times">${times.map(t=>`<span>${t}</span>`).join('')}</div>
      </div>`)

    const plot=$('.history-plot')
    const marker=$('.history-marker')
    let active
    function inspect(index){
      index=Math.min(points.length-1,Math.max(0,index))
      if(active===index) return
      active=index
      const p=points[index]
      const label=precise.format(p.at)
      marker.style.left=x(p)+'%'
      marker.firstElementChild.style.top=y(p)+'%'
      $('.history-cursor span').textContent=label
      $('.history-cursor b').textContent=format(p.v)
      plot.setAttribute('aria-valuenow',index+1)
      plot.setAttribute('aria-valuetext',label+', '+format(p.v))
    }
    plot.onpointerdown=plot.onpointermove=e=>{
      const bounds=plot.getBoundingClientRect()
      const at=first+span*(e.clientX-bounds.left)/bounds.width
      let nearest=0
      points.forEach((p,i)=>{
        if(Math.abs(p.at-at)<Math.abs(points[nearest].at-at)) nearest=i
      })
      inspect(nearest)
    }
    plot.onkeydown=e=>{
      const keys={ArrowLeft:active-1,ArrowDown:active-1,ArrowRight:active+1,ArrowUp:active+1,Home:0,End:points.length-1}
      if(!Object.hasOwn(keys,e.key)) return
      e.preventDefault()
      inspect(keys[e.key])
    }
    inspect(points.length-1)
  }

  function update(){
    const recent=state.history.map(r=>({...r,at:fromUTC(r.timestamp).getTime()}))
      .filter(r=>Number.isFinite(r.at)).sort((a,b)=>a.at-b.at)
    const last=recent.at(-1)
    rows=duration?recent.filter(r=>r.at>=last.at-duration*3600000):recent
    $('#historyCount').textContent=(state.demo?'Demo · ':state.stale?'Offline · ':'')+
      rows.length+' of '+recent.length+' recent readings'
    document.querySelectorAll('[data-metric]').forEach((b,i)=>{
      b.querySelector('strong').textContent=last?format(value(last,metrics[i]),metrics[i]):'—'
    })
    renderTrend()
    renderTable()
  }
  $('#historyMetrics').onclick=e=>{
    const button=e.target.closest('[data-metric]')
    if(!button || metric===metrics[button.dataset.metric]) return
    metric=metrics[button.dataset.metric]
    document.querySelectorAll('[data-metric]').forEach(b=>b.setAttribute('aria-pressed',b===button))
    renderTrend()
  }
  $('#historyRange').onclick=e=>{
    const button=e.target.closest('[data-hours]')
    if(!button) return
    duration=Number(button.dataset.hours)
    document.querySelectorAll('[data-hours]').forEach(b=>b.setAttribute('aria-pressed',b===button))
    page=0
    update()
  }
  $('#historyNewer').onclick=()=>{page--;renderTable()}
  $('#historyOlder').onclick=()=>{page++;renderTable()}
  document.addEventListener('readings',update)
  dialog.addEventListener('leaveview',()=>document.removeEventListener('readings',update),{once:true})
  update()
}
