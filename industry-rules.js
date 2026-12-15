// Shared by the overview, planner and alert drawer. All numeric limits use sensor units.
const industryRules=(()=>{
  const {extra,read,format}=industries
  function evaluate(m,r,rows,p){
    const events=[]
    const siteLimit=(suffix,fallback)=>{
      const value=p[m.id+suffix]
      return value==null||value===''?fallback:Number(value)
    }
    if(r.unavailable||m.id==='universal')return events
    const c=r.live,at=+fromUTC(c.timestamp)
    function emit(key,title,message,detail,level='Warning',version='active'){
      events.push({code:'mode:'+m.id+':'+key,category:'Personal',level,symbol:'activity',
        title:m.name+' · '+title,message,detail,time:key.startsWith('forecast')?Date.now():at,version,read:false})
    }
    for(const key of m.keys){
      const v=read(c,key)
      if(v==null)continue
      const name=extra[key]?.[0]||key
      const detail=name+' · '+format(key,v)
      if(key.endsWith('_temperature')&&key!=='water_temperature'){
        const limit=m.id==='warehouse'?p.storageTemp:siteLimit('Temp',p.high)
        if(v>limit)emit(key,name+' above '+limit+'°C',m.advice,detail)
        const prior=state.history.find(row=>{
          const age=at-Number(fromUTC(row.timestamp))
          return age>0&&age<=p.interval*60000&&read(row,key)!=null&&Math.abs(v-row[key])>=p.rise
        })
        if(prior)emit('variation','Rapid temperature change','Verify the sensor and inspect the environment.',name+' · '+format(key,prior[key])+' → '+format(key,v))
      }
      if(key.endsWith('_humidity')&&v>(m.id==='warehouse'?p.storageHumidity:siteLimit('Humidity',p.humid)))
        emit(key,'High indoor humidity','Inspect ventilation and check for moisture.',detail)
      if(key.endsWith('_air_quality')&&v>p.raw)
        emit(key,'Elevated raw sensor reading','Check ventilation and calibrated measurements. MQ-135 does not identify a specific gas.',detail)
      if(key.endsWith('_ventilation')&&/^(poor|low|fault|failed|blocked)$/i.test(v))
        emit(key,'Ventilation status needs review','Inspect the monitored ventilation system.',detail)
      if(key.endsWith('soil_moisture_percent')&&v<p.soil)
        emit(key,'Low soil moisture','Review irrigation needs against the crop plan.',detail)
      if(key==='greenhouse_sunlight'&&platform.numeric('sunlight',v)===1)
        emit(key,'Low light detected','Check shading and the crop light schedule.',detail,'Info')
      if(key==='ammonia_ppm'&&p.ammoniaMax!==''&&v>Number(p.ammoniaMax))
        emit(key,'Ammonia above configured limit','Follow the farm response plan and verify the dedicated sensor.',detail,'Critical')
      if(key==='dissolved_oxygen'&&p.oxygenMin!==''&&v<Number(p.oxygenMin))
        emit(key,'Low dissolved oxygen','Verify the oxygen probe and review the aeration plan.',detail,'Critical')
      if(key==='water_ph'||key==='water_temperature'){
        const [low,high]=key==='water_ph'?[p.phMin,p.phMax]:[p.waterMin,p.waterMax]
        if(low!==''&&v<Number(low)||high!==''&&v>Number(high))
          emit(key,name+' outside configured limits','Verify the probe and review the pond management plan.',detail)
      }
    }
    if(m.id==='aquaculture'&&c.water_sensor_online===false)
      emit('probe','Water sensor offline','Check the probe connection before using pond readings.','Water sensor status','Critical')
    if(['warehouse','greenhouse'].includes(m.id)&&m.metrics.every(k=>read(c,k)!=null))
      emit('inspection','Inspection reminder',m.advice,'Indoor monitor · '+new Date(at).toLocaleDateString(),'Info',new Date(at).toDateString())
    if(m.id==='agriculture'&&(r.wet||r.rainRisk||r.storm||r.severe))
      emit('spray','Review spraying schedule','Check the forecast, wind and product instructions.',r.wet?'Station · rain detected':'Weather outlook · adverse conditions')
    if(m.id==='school'&&r.wet)emit('wet','Rain detected','Review outdoor activities and assembly plans.','Station rain detector')
    const hour=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:rows.zone})
    for(const [code,test,label] of [
      ['storm',w=>w.type==='storm','Thunderstorms forecast'],
      ['heavy',w=>w.heavy,'Heavy rain forecast'],
      ['wind',w=>w.gust>=40,'Strong gusts forecast'],
      ['school',w=>m.id==='school'&&Number(hour.format(w.start))>=p.schoolStart&&Number(hour.format(w.start))<p.schoolEnd&&(w.type==='rainy'||w.probability>=p.probability),'Rain forecast during school hours']
    ]){
      const w=rows.hours.find(test)
      if(w)emit('forecast:'+code,label,'Review outdoor plans and check official local guidance.',
        'Open-Meteo · '+w.label+' '+rows.zone+(code==='wind'?' · '+w.gust+' km/h':''),'Warning',String(w.start))
    }
    return events
  }
  function plan(m,r,source,events,best){
    const c=r.live
    const missing=m.metrics.some(k=>read(c,k)==null)
    const blocked=r.official||r.storm||r.severe||events.some(e=>e.level==='Critical')
    const warning=events.some(e=>e.level==='Warning')
    const outdoorRisk=r.hot||r.cold||r.wet||r.air||r.fog||r.rainRisk||r.raw||r.heatLater
    const localHour=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:source.zone})
    return m.tasks.map(([name,description,outdoor,required],index)=>{
      const unknown=r.unavailable||missing||required&&read(c,required)==null
      const restricted=blocked||outdoor&&outdoorRisk
      const caution=warning||outdoor&&(r.incomplete||r.dim||r.humid)
      const candidate={id:m.id+index,title:name,effort:outdoor||0,level:0}
      let window=null,level=restricted?4:unknown||caution?3:2
      if(level<3&&outdoor){
        const allowed=source.hours.filter(w=>{
          const hour=Number(localHour.format(w.start))
          return m.id!=='school'||hour>=alertCenter.prefs.schoolStart&&hour<alertCenter.prefs.schoolEnd&&(!name.includes('assembly')||hour<12)
        })
        window=best(candidate,allowed,r)
        if(window)level=window.level
        else if(source.hours.length)level=3
      }else if(level<3)level=1
      const timing=window?window.label+' · '+source.zone:level>=3?'No confirmed window':outdoor?'Check hourly forecast':'Next scheduled round'
      const reason=unknown?'Verify missing or stale readings before proceeding.':blocked?'Check active warnings and follow site procedures.':
        warning?'Review the alert details before proceeding.':outdoor?'Recheck local conditions and warnings before starting.':'Follow the site inspection procedure.'
      return {name,description,timing,level,reason,window}
    })
  }
  return {evaluate,plan}
})()
