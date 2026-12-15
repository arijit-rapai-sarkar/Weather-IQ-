// Session-only destinations. The station snapshot, its history and its coordinates
// always belong to the original station, even while a trip is being planned.
const modeWeather=(()=>{
  let trip,request
  const valid=Number.isFinite
  const dailyFields=['sunrise','sunset','weather_code','temperature_2m_max','temperature_2m_min','precipitation_probability_max','wind_gusts_10m_max']
  const hourlyFields=[...activityHours.fields,'cloud_cover']
  const currentFields=['temperature_2m','relative_humidity_2m','weather_code','is_day','precipitation','wind_gusts_10m']
  const notify=()=>document.dispatchEvent(new Event('destination-change'))
  function parse(data){
    const now=Date.now(),zone=data.timezone
    const current=data.current,daily=data.daily
    if(!zone||!valid(current?.time)||Math.abs(current.time*1000-now)>3600000||!valid(daily?.time?.[0]))throw Error()
    const date=new Intl.DateTimeFormat('en-GB',{timeZone:zone,day:'numeric',month:'short'})
    if(date.format(daily.time[0]*1000)!==date.format(now))throw Error()
    const days=daily.time.map((time,i)=>({
      date:date.format(time*1000),condition:activityHours.sky(daily.weather_code?.[i]),
      high:daily.temperature_2m_max?.[i],low:daily.temperature_2m_min?.[i],
      wind:daily.wind_gusts_10m_max?.[i],rainProbability:daily.precipitation_probability_max?.[i]
    }))
    const weather=activityHours.sky(current.weather_code)
    if(!weather||!valid(current.temperature_2m))throw Error()
    const observation={temperature:current.temperature_2m,humidity:current.relative_humidity_2m,
      timestamp:new Date(current.time*1000).toISOString(),condition:current.is_day===0&&weather==='sunny'?'night':weather,
      rain:valid(current.precipitation)?current.precipitation>0?'Wet':'Dry':null,
      sunlight:current.is_day===0?'Dark':null,gust:current.wind_gusts_10m}
    return {days,current:observation,zone,received:now,rows:activityHours.parse(data,now)}
  }
  async function choose(place){
    request?.abort()
    const controller=new AbortController()
    request=controller
    const timer=setTimeout(()=>controller.abort(),12000)
    trip={place,loading:true}
    notify()
    try{
      const params=new URLSearchParams({latitude:place.lat.toFixed(2),longitude:place.lng.toFixed(2),timezone:'auto',
        timeformat:'unixtime',current:currentFields.join(','),hourly:hourlyFields.join(','),daily:dailyFields.join(','),forecast_days:3})
      const res=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal:controller.signal,cache:'no-store'})
      if(!res.ok)throw Error()
      const data=parse(await res.json())
      if(controller===request)trip={place,...data}
    }catch{
      if(controller===request)trip={place,error:'Destination weather unavailable. Retry or choose a different city.'}
    }finally{
      clearTimeout(timer)
      if(controller===request){request=null;notify()}
    }
  }
  function expired(data){
    if(!data?.received)return false
    const local=new Intl.DateTimeFormat('en-GB',{timeZone:data.zone})
    return Date.now()-data.received>=3600000||local.format(data.received)!==local.format(Date.now())
  }
  function destination(){
    if(!trip||weatherModes.current?.id!=='traveller')return null
    const error=trip.loading?'Checking destination…':trip.error||(expired(trip)?'Destination forecast expired. Refresh before planning.':'')
    return {destination:trip.place.name,place:trip.place,loading:trip.loading,error,
      ...(error?{current:{},days:[],rows:[]}:trip)}
  }
  function clear(){
    request?.abort()
    request=null
    trip=null
    notify()
  }
  function solar(data){
    const time=data.daily?.time?.[0]
    const rise=data.daily?.sunrise?.[0],set=data.daily?.sunset?.[0]
    if(![time,rise,set].every(valid)||set<=rise||set-rise<7200)return null
    const date=new Intl.DateTimeFormat('en-GB',{timeZone:data.timezone,day:'numeric',month:'short'})
    if([time,rise,set].some(t=>date.format(t*1000)!==date.format(Date.now())))return null
    const clock=new Intl.DateTimeFormat('en-GB',{timeZone:data.timezone,hour:'2-digit',minute:'2-digit'})
    const label=t=>clock.format(t*1000)
    return {rise:label(rise),set:label(set),morning:label(rise)+'–'+label(rise+3600),evening:label(set-3600)+'–'+label(set),
      overlaps:w=>w.start<set*1000&&w.end>rise*1000&&(w.start<(rise+3600)*1000||w.end>(set-3600)*1000)}
  }
  return {choose,destination,clear,solar,hourlyFields,expired}
})()
