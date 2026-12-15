// Evaluate the existing station snapshot only. No timers, network requests or demo events.
const alertRules=(()=>{
  const defaults={
    high:38,low:5,humid:85,dry:30,raw:100,rise:5,rawRise:30,interval:30,
    dryMinutes:10,offline:10,forecastDays:2,probability:60,field:38,
    spray:'',sprayDays:2,harvest:'',finish:'',muted:[],
    poultryTemp:'',poultryHumidity:'',dairyTemp:'',dairyHumidity:'',industrialTemp:'',industrialHumidity:'',greenhouseTemp:'',greenhouseHumidity:'',
    oxygenMin:'',phMin:'',phMax:'',waterMin:'',waterMax:'',ammoniaMax:'',schoolStart:8,schoolEnd:16,
    storageTemp:30,storageHumidity:75,soil:25,rainAmount:5,aqi:100
  }
  const categories=['Weather','Agriculture','Environment','System']
  const minute=60000
  const valid=Number.isFinite
  const stamp=r=>r?.timestamp?+fromUTC(r.timestamp):NaN
  const rain=r=>platform.numeric('rain',r.rain)
  const dayKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')

  // The service provides daily estimates. Never use the interpolated hourly icons
  // to infer a rain start time, intensity or storm warning.
  function forecasts(days,p,now,emit,current){
    const today=new Date(now)
    const daily=days.map((d,i)=>{
      const date=new Date(today)
      date.setDate(today.getDate()+i)
      // The station's calendar day can differ from the browser's day.
      if(d.date){
        const reported=new Date(/^\d{4}-\d{2}-\d{2}$/.test(d.date)?d.date+'T12:00:00':d.date+' '+date.getFullYear())
        if(valid(+reported)){
          if(reported-date>180*86400000)reported.setFullYear(reported.getFullYear()-1)
          if(date-reported>180*86400000)reported.setFullYear(reported.getFullYear()+1)
          date.setTime(+reported)
        }
      }
      const key=dayKey(date)
      const type=String(d.condition).toLowerCase().replace(/[ -]/g,'_')
      const heavy=['heavy_rain','heavy_rainfall'].includes(type)
      const storm=['storm','thunderstorm','thunderstorms'].includes(type)
      const windy=['strong_wind','strong_winds','high_wind'].includes(type)
      const percent=valid(d.rainProbability)&&d.rainProbability>=0&&d.rainProbability<=100
      const rainy=heavy||['rain','rainy','showers'].includes(type)||(percent&&d.rainProbability>=p.probability)
      const label=(d.date||date.toLocaleDateString())+(percent?' · '+d.rainProbability+'% rain chance':'')
      return {key,heavy,storm,windy,rainy,label}
    })
    const window=daily.slice(0,p.forecastDays)
    const amounts=days.slice(0,p.forecastDays).map(d=>d.rainfall_mm)
    // Rain probability alone says nothing about water volume.
    if(valid(current.soil_moisture_percent)&&current.soil_moisture_percent>=0&&current.soil_moisture_percent<p.soil&&
       amounts.length===p.forecastDays&&amounts.every(v=>valid(v)&&v>=0)&&rain(current)===0){
      const mm=amounts.reduce((sum,v)=>sum+v,0)
      if(mm<p.rainAmount)emit('forecast:irrigation','Agriculture','Warning','droplets','Irrigation Attention Required! 💧',
        'Soil moisture is below your limit. Check field conditions and consider irrigation.',
        current.soil_moisture_percent+'% soil moisture · '+mm+' mm forecast over '+p.forecastDays+' day(s)')
    }
    function predict(code,rows,title,message,symbol,category='Weather'){
      if(!rows.length)return
      emit('forecast:'+code,category,'Warning',symbol,title,message,
        'Station model estimate · '+rows.map(d=>d.label).join(' / '),now,rows.map(d=>d.key).join())
    }
    predict('rain',window.filter(d=>d.rainy&&!d.heavy&&!d.storm),'Rain in the forecast ☔',
      'Review outdoor plans. The daily forecast does not give a start time.','cloud-rain')
    predict('heavy',window.filter(d=>d.heavy),'Heavy Rainfall Alert! 🌧️',
      'Heavy rain is forecast for your area. Follow official weather advisories.','cloud-rain')
    predict('storm',window.filter(d=>d.storm),'Thunderstorms forecast ⛈️',
      'Thunderstorms are forecast. Avoid exposed outdoor areas and follow official safety guidance.','cloud-drizzle')
    predict('wind',window.filter(d=>d.windy),'Strong Wind Advisory! 💨',
      'Strong winds are forecast. Secure loose outdoor equipment.','wind')
    if(p.spray){
      const end=new Date(p.spray+'T12:00:00')
      end.setDate(end.getDate()+p.sprayDays-1)
      predict('spray',daily.filter(d=>d.rainy&&d.key>=p.spray&&d.key<=dayKey(end)),
        'Rain forecast – Review spraying schedule','Rain is forecast in your spraying window. Check the schedule and product instructions.','cloud-rain','Agriculture')
    }
    if(p.harvest){
      predict('harvest',daily.filter(d=>d.rainy&&d.key>=p.harvest&&d.key<=(p.finish||p.harvest)),
        'Harvesting Weather Advisory! 🌾','Rain is forecast during your planned harvest. Review the dates before starting.','leaf','Agriculture')
    }
  }

  function evaluate(snapshot,p,now=Date.now()){
    const {current:c,history,days,notifications,health,demo,empty,stale}=snapshot
    const events=[]
    function emit(code,category,level,symbol,title,message,detail,time=now,version='active',read=false){
      events.push({code,category,level,symbol,title,message,detail,time,version,read})
    }
    if(demo)return events
    const notices=Array.isArray(notifications)?notifications:[]
    const noData=notices.some(a=>a.title==='No Sensor Data')
    const at=stamp(c)
    const age=(now-at)/minute
    const disconnected=health?.device?.online===false||health?.device?.status==='offline'||age>=p.offline
    if(stale||empty&&!noData&&(!health||health.device?.online)){
      emit('sync','System','Critical','refresh-cw','Data Synchronization Issue!',
        'The dashboard could not retrieve the latest readings. Check the connection and system status.','Station API')
      return events
    }
    if(empty||disconnected){
      emit('offline','System','Critical','radio','Sensor Connection Lost!',
        'The station is not reporting current measurements. Check the device connection.',
        empty?'No station readings available':'Last reading · '+new Date(at).toLocaleString())
      return events
    }
    if(!valid(at)||age< -1){
      emit('clock','System','Warning','clock-3','Check the station clock',
        'The latest timestamp is invalid or in the future. Weather alerts are paused.','Station timestamp')
      return events
    }
    const missing=(health?.sensors||[]).filter(s=>s.online===false&&health.device?.online===true)
    if(missing.length)emit('sensors','System','Critical','cpu','Sensor Connection Lost!',
      'Check the connection for the affected sensors.',missing.map(s=>s.name||s.id).join(', '),at,missing.map(s=>s.id).sort().join())
    emit('update','System','Info','radio','Environmental Data Updated!',
      'The dashboard received new environmental measurements.',health?.device?.name||'Monitoring station',at,String(at))
    const observed=(code,category,level,symbol,title,message,detail,version)=>
      emit(code,category,level,symbol,title,message,detail,at,version)
    const env=(code,symbol,title,message,detail)=>observed(code,'Environment','Warning',symbol,title,message,detail)
    const prior=history.filter(r=>stamp(r)<at).sort((a,b)=>stamp(b)-stamp(a))
    const wet=rain(c)
    if(wet===1){
      observed('rain','Weather','Info','cloud-rain','Rain Detected in Your Area! 🌧️',
        'Rain has been detected at your monitored location. Review outdoor activities.','Rain sensor · Wet')
      observed('fieldWet','Agriculture','Info','cloud-rain','Rain Detected on Your Field! 🌧️',
        'Check irrigation requirements and protect harvested crops if necessary.','Rain sensor · Wet')
    }else if(wet===0){
      observed('fieldDry','Agriculture','Info','sun','Currently No Rain Detected! ☀️',
        'Your field station is detecting dry conditions. Check soil moisture before deciding on irrigation.','Rain sensor · Dry')
      // Require multiple actual dry samples since a wet sample. Unknown readings
      // and gaps interrupt the sequence. Repeated polls do not count as samples.
      let since=at
      for(const row of prior){
        const t=stamp(row)
        if(since-t>p.offline*minute||rain(row)==null)break
        if(rain(row)===1){
          if(at-since>=p.dryMinutes*minute)observed('stopped','Weather','Info','cloud-sun','Rainfall Has Stopped! 🌤️',
            'Your station is no longer detecting rain. Check field conditions before resuming outdoor activities.',
            'Dry readings since '+new Date(since).toLocaleString(),String(since))
          break
        }
        since=t
      }
    }
    if(valid(c.temperature)){
      const temp=c.temperature+'°C'
      if(c.temperature>p.high)env('heat','thermometer','High Temperature Alert! 🌡️',
        'Stay hydrated and avoid prolonged exposure to extreme heat.',temp+' · Above '+p.high+'°C')
      if(c.temperature<p.low)env('cold','thermometer','Low Temperature Alert! ❄️',
        'Temperature is below your configured limit. Take appropriate precautions.',temp+' · Below '+p.low+'°C')
      if(c.temperature>p.field)observed('fieldHeat','Agriculture','Warning','sun','High Field Temperature!',
        'Monitor crop conditions and review irrigation needs.',temp+' · Above '+p.field+'°C')
    }
    if(valid(c.humidity)){
      if(c.humidity>p.humid)env('humid','droplets','High Humidity Alert! 💧',
        'Review humidity-sensitive tasks and check indoor ventilation.',c.humidity+'% · Above '+p.humid+'%')
      if(c.humidity<p.dry)env('dry','droplets','Low Humidity Alert!',
        'Monitor environmental conditions, especially in sensitive storage areas.',c.humidity+'% · Below '+p.dry+'%')
    }
    if(valid(c.air_quality)&&c.air_quality>p.raw)env('raw','wind','Elevated MQ-135 sensor reading',
      'This is a raw sensor value. Check calibrated local air quality information before drawing conclusions.',
      c.air_quality+' raw · Above '+p.raw+' · Not AQI')
    for(const [k,limit,suffix,title,symbol] of [
      ['temperature',p.rise,'°C','Rapid Temperature Change Detected!','thermometer'],
      ['air_quality',p.rawRise,' raw','Rapid rise in MQ-135 reading','wind']
    ]){
      if(!valid(c[k]))continue
      const earlier=prior.find(r=>at-stamp(r)<=p.interval*minute&&valid(r[k])&&c[k]-r[k]>=limit)
      if(!earlier)continue
      const minutes=Math.max(.1,+((at-stamp(earlier))/minute).toFixed(1))
      env('rise:'+k,symbol,title,k==='temperature'?'Temperature rose quickly. Monitor environmental conditions.':
        'The uncalibrated sensor reading increased significantly. This does not establish an AQI change.',
        earlier[k]+suffix+' → '+c[k]+suffix+' in '+minutes+' min')
    }
    // Optional, explicitly labelled channels only. Never substitute outdoor
    // measurements for storage data or a raw MQ-135 value for calibrated AQI.
    if(valid(c.storage_temperature)&&c.storage_temperature>p.storageTemp)
      env('storageTemp','thermometer','Storage Temperature Warning!',
        'Inspect the monitored storage environment.',c.storage_temperature+'°C · Above '+p.storageTemp+'°C')
    if(valid(c.storage_humidity)&&c.storage_humidity>p.storageHumidity)
      env('storageHumidity','droplets','Storage Humidity Alert!',
        'Inspect storage ventilation and conditions.',c.storage_humidity+'% · Above '+p.storageHumidity+'%')
    if(valid(c.calibrated_aqi)&&c.calibrated_aqi>p.aqi)
      env('aqi','wind','Air Quality Alert! ⚠️','Check reliable local air quality guidance.',
        c.calibrated_aqi+' calibrated AQI · Above '+p.aqi)
    forecasts(days,p,now,emit,c)
    // Preserve additional backend notices. Re-evaluate the built-in fixed limits
    // above so changing a preference cannot produce contradictory duplicates.
    for(const a of notices){
      if(/^(IoT Device Synchronized|IoT Device Offline|No Sensor Data|Rain Detected|Air Quality:|Extreme Heat Warning|Cold Weather Alert)/i.test(a.title))continue
      const prediction=a.category==='ai'
      const time=a.time?+fromUTC(a.time):now
      if(!valid(time))continue
      if(a.category==='official'){
        if(a.verified===true&&a.issuer&&a.severity==='severe')
          emit('service:severe:'+a.id,'Weather','Critical','bell','Severe Weather Alert!',a.message,a.issuer,time,String(a.time))
        continue
      }
      const system=a.category==='iot'||a.category==='system'
      const message=a.title==='Pressure Dropping Rapidly'?a.message.split(' Storm')[0]:a.message
      emit('service:'+a.title,system?'System':'Weather',prediction?'Info':system?'Critical':'Warning',prediction?'sparkles':'activity',
        a.title,message,prediction?'Station model estimate':'Station notification',time,
        prediction?a.message:'active',Boolean(a.read))
    }
    return events
  }
  return {defaults,categories,evaluate}
})()

