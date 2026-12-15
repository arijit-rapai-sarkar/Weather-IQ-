// Activity choices are ordered by profile only after applying weather restrictions.
const activityRules=(()=>{
  const categories=['Outdoor Activities','Indoor Activities','Agriculture','Fitness and Health','Travel and Leisure','Work and Productivity']
  const levels=['Excellent','Good','Moderate','Caution','Not recommended']
  const profiles={
    'General User':['walk','outing','garden','cycle','read','plants','games','stretch','edit','organize'],
    'Farmer':['harvest','garden','field','tools','plants','records','plan','read'],
    'Warehouse':['inspection','inventory','loading','tools','organize','plan','recordsReview'],
    'Student':['sports','cycle','study','walk','read','games','stretch','plan'],
    'Fitness Enthusiast':['run','cycle','sports','walk','workout','stretch','rest','plan','read','games'],
    'Traveller':['sights','photo','walk','cycle','route','read','edit','games','organize'],
    'Household':['laundry','garden','clean','plants','organize','tools','games','read'],
    'Construction Worker':['site','concrete','tools','plan','organize','rest','read'],
    'Photographer':['photo','outing','walk','studio','edit','route','tools','read']
  }
  // Effort 0 = indoors, 1 = light outdoor, 2 = strenuous outdoor.
  const activities=[
    ['loading',5,1,'Loading area walk-through','Inspect outdoor access and drainage around the loading area.','Follow site traffic rules and avoid exposed work in bad weather.'],
    ['recordsReview',5,0,'Review inspection dates','Check the next environmental inspection and calibration dates.','Flag missing sensor records for follow-up.'],
    ['inventory',5,0,'Review storage logs','Compare recorded readings with the requirements of stored goods.','Record missing measurements separately from normal readings.'],
    ['inspection',5,0,'Inspect storage conditions','Check indoor instruments and review ventilation records.','Confirm local conditions and follow the site inspection procedure.'],
    ['concrete',5,2,'Concrete work','Review the weather window with the site supervisor.','Check the approved mix and curing plan before scheduling a pour.'],
    ['clean',0,1,'Outdoor cleaning','Sweep the patio or tidy the courtyard.','Wait until surfaces are dry.'],
    ['sights',4,1,'Sightseeing','Explore a short route with indoor stops.','Check local travel notices and visibility on the route.'],
    ['walk',0,1,'Take a walk','Try a short route close to home.','Choose a route with shade and a quick way back.'],
    ['garden',0,1,'Tend the garden','Weed a small bed or check new growth.','Check soil conditions and take breaks away from direct sun.'],
    ['laundry',0,1,'Dry laundry outside','Use an outdoor rack for a small load.','Bring clothes in if rain returns. High humidity slows drying.'],
    ['upkeep',0,1,'Outdoor maintenance','Check the yard and make a list of repairs.','Leave work on wet surfaces or at height for another day.'],
    ['read',1,0,'Reading break','Pick up a book or listen to an audiobook.','Choose a comfortable, well-lit spot indoors.'],
    ['plants',1,0,'Indoor gardening','Inspect leaves and repot indoor plants.','Check the potting mix before adding water.'],
    ['games',1,0,'Games and puzzles','Start a puzzle or play a board game together.','Stay sheltered if severe weather develops.'],
    ['studio',1,0,'Indoor photography','Experiment with a tabletop still life.','Keep equipment dry and clear of walkways.'],
    ['organize',1,0,'Organize your space','Sort a shelf or put away seasonal supplies.','Avoid heavy lifting in a hot room.'],
    ['harvest',2,2,'Harvest ripe crops','Check crop readiness and field access before harvesting.','Confirm crop moisture, ground conditions and local advisories first.'],
    ['field',2,0,'Field planning indoors','Review drainage, stored crops and upcoming field tasks.','Plan from shelter. Inspect the field only when conditions permit.'],
    ['records',2,0,'Update crop records','Record growth stages and review the next harvest.','Use crop-specific guidance for treatment decisions.'],
    ['run',3,2,'Go jogging','Choose a familiar, short running route.','Check heat and local air quality before strenuous exercise.'],
    ['cycle',3,2,'Cycling','Plan a ride on a quiet, familiar route.','Check visibility and road surfaces before setting off.'],
    ['sports',3,2,'Outdoor sports','Meet friends for a practice session.','Check the playing surface and arrange breaks.'],
    ['workout',3,0,'Indoor workout','Try a low-impact session at home.','Use a cool space with clean air. Stop if you feel unwell.'],
    ['stretch',3,0,'Gentle stretching','Try a short mobility routine indoors.','Keep it light and use a comfortable space.'],
    ['rest',3,0,'Hydration and rest','Take a break in a cool place.','Keep water nearby and avoid overheating.'],
    ['outing',4,1,'Family outing','Explore a nearby park or walking trail.','Check visibility and keep an indoor alternative in mind.'],
    ['photo',4,1,'Outdoor photography','Explore local landscapes and changing light.','Protect your gear and avoid exposed locations in unsettled weather.'],
    ['route',4,0,'Plan your trip','Compare routes and identify sheltered stops.','Check road closures and visibility before departure.'],
    ['study',5,0,'Study session','Set aside a quiet block for coursework.','Use a comfortable workspace and take short breaks.'],
    ['edit',5,0,'Edit photographs','Sort recent shots and refine a favourite image.','Back up your files before making major edits.'],
    ['tools',5,0,'Equipment care','Inspect dry, stored equipment and update your inventory.','Follow manufacturer instructions and leave repairs to qualified staff.'],
    ['site',5,2,'Outdoor site work','Review planned tasks with the site supervisor.','Follow site safety rules, weather limits and supervisor instructions.'],
    ['plan',5,0,'Desk work and planning','Review schedules, notes and outstanding paperwork.','Use a sheltered workspace and follow local warnings.']
  ].map(([id,group,effort,title,description,precaution])=>({id,group,effort,title,description,precaution}))

  const valid=Number.isFinite
  const conditions={sunny:'Sunny',partly_cloudy:'Partly cloudy',cloudy:'Cloudy',rainy:'Rain',storm:'Thunderstorms',
    fog:'Fog',hazy:'Haze',night:'Clear night',snow:'Snow or ice',wind:'Strong wind'}
  function condition(value){
    const type=String(value||'').toLowerCase().replace(/[ -]/g,'_')
    if(Object.hasOwn(conditions,type))return type
    const variants={thunderstorm:'storm',thunderstorms:'storm',rain:'rainy',heavy_rain:'rainy',showers:'rainy',
      foggy:'fog',overcast:'cloudy',clear:'sunny',strong_wind:'wind',strong_winds:'wind',high_wind:'wind',heavy_rainfall:'rainy',snowy:'snow'}
    return Object.hasOwn(variants,type)?variants[type]:''
  }
  const percent=n=>valid(n)&&n>=0&&n<=100
  function context(snapshot,prefs,failed,now=Date.now()){
    const {current:c,days,health,notifications,demo,empty,stale}=snapshot
    const age=now-Number(fromUTC(c.timestamp))
    const unavailable=snapshot.destination?snapshot.error||'':demo?'Demo readings excluded':empty?'No station readings':
      failed||stale||health?.device?.online===false||health?.device?.status==='offline'||!valid(age)||age< -60000||age>=600000?'Station readings unavailable or out of date':''
    const live=unavailable?{}:c
    const day=unavailable?{}:days[0]||{}
    const observed=condition(live.condition),forecast=condition(day.condition)
    const rain=platform.numeric('rain',live.rain)
    const light=platform.numeric('sunlight',live.sunlight)
    const official=!demo&&notifications?.some(n=>n.category==='official'&&n.verified===true&&n.issuer&&n.severity==='severe')
    const risk={
      unavailable,observed,forecast,rain,light,day,live,official,destination:snapshot.destination,
      storm:observed==='storm'||forecast==='storm',
      fog:[observed,forecast].some(t=>['fog','hazy'].includes(t)),
      severe:[observed,forecast].some(t=>['wind','snow'].includes(t))||day.wind>=40,
      wet:rain===1||observed==='rainy',
      rainRisk:forecast==='rainy'||percent(day.rainProbability)&&day.rainProbability>=Math.min(50,prefs.probability),
      warm:live.temperature>=30,humid:live.humidity>=Math.min(80,prefs.humid),
      hot:live.temperature>=Math.min(35,prefs.high)||live.temperature>=30&&live.humidity>=75,
      heatLater:day.high>=Math.min(35,prefs.high),
      cold:valid(live.temperature)&&live.temperature<=Math.max(5,prefs.low),
      air:valid(live.calibrated_aqi)&&live.calibrated_aqi>Math.min(100,prefs.aqi),
      raw:valid(live.air_quality)&&live.air_quality>prefs.raw,
      dim:light===0||observed==='night',
      incomplete:!valid(live.temperature)||!percent(live.humidity)||rain===null||!forecast||!percent(day.rainProbability)||!valid(day.high)
    }
    return risk
  }

  function guidance(r){
    if(r.official)return 'A severe warning is active. Follow official instructions and postpone outdoor plans.'
    if(r.unavailable)return r.unavailable+'. Outdoor advice is paused. Indoor ideas below are general options.'
    const warnings=[]
    if(r.storm)warnings.push('Thunderstorm risk. Stay inside a substantial building and follow official warnings.')
    if(r.severe)warnings.push('Disruptive weather is possible. Postpone outdoor plans.')
    if(r.wet)warnings.push('Rain detected. Move activities indoors and check surfaces before going out again.')
    if(r.fog)warnings.push('Visibility may be limited. Delay travel if roads are hard to see.')
    if(r.hot)warnings.push('Heat is a concern. Rest in a cool place, drink water and postpone strenuous outdoor activity.')
    else if(r.heatLater)warnings.push('A high temperature is forecast. Look for a cooler window before outdoor work.')
    if(r.cold)warnings.push('Low temperature. Prefer indoor activities and check local cold warnings.')
    if(r.air)warnings.push('Elevated calibrated AQI. Avoid strenuous outdoor exercise and check local air guidance.')
    else if(r.raw)warnings.push('Elevated raw MQ-135 reading. Verify local air quality before outdoor exercise. This sensor does not establish AQI.')
    if(r.rainRisk&&!r.wet&&!r.storm)warnings.push('Rain is forecast today. Keep an indoor alternative.')
    if(r.humid&&!r.hot)warnings.push('High humidity. Keep exertion light, stay hydrated and check indoor ventilation.')
    if(r.dim)warnings.push('Low light. Prefer indoor activities.')
    if(r.incomplete)warnings.push('Some readings or forecast details are missing. Outdoor suitability is uncertain.')
    return warnings.join(' ')||'Conditions support light outdoor plans. Check the local forecast again before leaving.'
  }

  function fieldAdvice(r){
    if(r.unavailable)return 'Wait for fresh field measurements before making weather-dependent decisions.'
    const notes=[]
    if(r.storm||r.official)notes.push('Plan from shelter and follow official warnings. Secure equipment only when conditions permit.')
    if(r.wet)notes.push('Review irrigation needs and protect harvested crops when safe. Check drainage after the rain.')
    if(r.rainRisk||r.storm)notes.push('Recheck harvesting and spraying schedules against the forecast and product instructions.')
    if(!r.wet&&r.rain===0)notes.push('Dry sensor now. Rain can still occur later.')
    const soil=r.live.soil_moisture_percent
    notes.push(percent(soil)?'Soil moisture is '+soil+'%. Compare with crop needs and expected rain before deciding on irrigation.':'Check soil moisture before deciding on irrigation.')
    if(r.hot||r.heatLater)notes.push('Review crop protection and irrigation timing. Look for cooler conditions before field checks.')
    if(r.humid)notes.push('Monitor leaves for disease during high humidity.')
    return notes.join(' ')
  }

  // A preference can make a limit more conservative, never remove a safety hold.
  function rating(a,r){
    if(r.official)return 4
    if(!a.effort){
      if(a.id==='inspection'&&r.storageIssue)return 3
      if(r.unavailable)return 2
      if(a.id==='workout'&&(r.hot||r.air||r.raw))return 3
      if(r.hot&&a.id==='rest')return 0
      return r.storm||r.severe||r.wet||r.hot||r.cold||r.fog||r.air||r.dim||r.rainRisk?0:1
    }
    if(r.unavailable)return 3
    if(r.storm||r.severe||r.hot||r.cold||r.air||r.wet||r.fog)return 4
    if(r.raw||r.dim||r.incomplete)return 3
    if(r.rainRisk||r.heatLater)return a.effort===2||['laundry','photo'].includes(a.id)?4:3
    if(r.humid)return a.effort===2||a.id==='laundry'?3:2
    if(r.warm||r.live.temperature<12||r.day.rainProbability>=30)return 2
    if(a.id==='laundry'&&(r.light!==3||r.live.humidity>65))return 2
    if(a.id==='photo'&&['cloudy','partly_cloudy'].includes(r.forecast))return 0
    if(r.forecast==='cloudy'||r.light===1)return 1
    return r.light===3||r.observed==='sunny'?0:1
  }
  function rank(profile,r){
    const order=profiles[profile]
    return activities.map(a=>{
      let priority=order.indexOf(a.id)
      if(priority===-1)priority=100
      if(a.id==='rest'&&r.hot)priority=-2
      if(a.id==='field'&&profile==='Farmer'&&(r.rainRisk||r.wet||r.hot||r.humid||r.storm))priority=-1
      return {...a,priority,level:rating(a,r)}
    }).sort((a,b)=>a.level-b.level||a.priority-b.priority)
  }
  return {profiles,activities,categories,levels,conditions,context,guidance,fieldAdvice,rank,percent}
})()


// Open-Meteo returns precipitation probability for the hour ending at timestamp i.
// Treat both endpoints conservatively for heat, daylight and weather hazards.
const activityHours=(()=>{
  const fields=['temperature_2m','apparent_temperature','relative_humidity_2m','precipitation_probability','weather_code','is_day','wind_gusts_10m']
  function sky(code){
    if(!Number.isInteger(code))return ''
    if(code>=95&&code<=99)return 'storm'
    if([45,48].includes(code))return 'fog'
    if([56,57,66,67,71,73,75,77,85,86].includes(code))return 'snow'
    if([51,53,55,61,63,65,80,81,82].includes(code))return 'rainy'
    return ['sunny','sunny','partly_cloudy','cloudy'][code]||''
  }
  function parse(data,now){
    const h=data.hourly
    if(!Array.isArray(h?.time)||!data.timezone)return []
    const date=new Intl.DateTimeFormat('en-GB',{timeZone:data.timezone,year:'numeric',month:'numeric',day:'numeric'})
    const clock=new Intl.DateTimeFormat('en-US',{timeZone:data.timezone,hour:'numeric',minute:'2-digit'})
    const rows=[]
    for(let i=1;i<h.time.length;i++){
      const start=h.time[i-1]*1000,end=h.time[i]*1000
      if(end-start!==3600000||end<=now||date.format(start)!==date.format(now)||date.format(end-1)!==date.format(now))continue
      const pair=name=>[h[name]?.[i-1],h[name]?.[i]]
      if(!fields.every(k=>k==='precipitation_probability'||pair(k).every(Number.isFinite)))continue
      const types=pair('weather_code').map(sky)
      const probability=h.precipitation_probability?.[i]
      const humidity=Math.max(...pair('relative_humidity_2m'))
      if(types.includes('')||!activityRules.percent(probability)||!activityRules.percent(humidity))continue
      const t=pair('temperature_2m')
      const apparent=pair('apparent_temperature')
      const high=Math.max(...t,...apparent),low=Math.min(...t,...apparent)
      const daylight=pair('is_day').every(v=>v===1)
      const gust=Math.max(...pair('wind_gusts_10m'))
      const type=['storm','snow','fog','rainy','cloudy','partly_cloudy','sunny'].find(k=>types.includes(k))
      rows.push({start,end,label:clock.format(start)+' – '+clock.format(end),temp:t[0],high,low,probability,humidity,gust,daylight,
        cloud:h.cloud_cover?.[i-1],heavy:pair('weather_code').some(code=>[65,82].includes(code)),
        type:type==='sunny'&&!daylight?'night':type})
    }
    return rows
  }
  function assess(row,a,r){
    if(r.official)return 4
    if(!a.effort){
      if(a.id==='workout'&&row.high>=35)return 3
      return !row.daylight||row.probability>=50||row.type==='rainy'||row.high>=35?0:1
    }
    if(r.unavailable||r.storm||r.air||r.severe||r.hot||r.cold||r.fog||r.wet)return 4
    if(r.raw||r.incomplete||!row.daylight)return 3
    if(['storm','snow','fog','rainy'].includes(row.type)||row.high>=35||row.low<=5||row.gust>=40||row.probability>=50)return 4
    if(row.high>=30||row.humidity>=80||row.probability>=30||row.gust>=30)return a.effort===2||a.id==='laundry'?3:2
    return row.high<=27&&row.low>=14&&row.probability<15?0:1
  }
  return {fields,parse,assess,sky}
})()

