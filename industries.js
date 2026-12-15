// Dedicated channels are optional. The station feed is never an indoor fallback.
const industries=(()=>{
  const outdoor=['temperature','humidity','rain','sunlight','air_quality']
  const indoor=prefix=>[prefix+'_temperature',prefix+'_humidity',prefix+'_air_quality',prefix+'_ventilation']
  const universal={id:'universal',name:'Universal',title:'Universal Monitoring',accent:'#99ddff',tint:'#174974',
    feed:'Live Monitoring',plan:'Activity Plan',analytics:'Analytics',metrics:['temperature','humidity'],keys:outdoor}
  const modes=[
    {id:'agriculture',name:'Agriculture',title:'Agriculture & Crop Management',accent:'#92ed91',tint:'#265b39',
      feed:'Field monitoring',plan:'Crop planner',analytics:'Field trends',description:'Track rain, light and field work.',
      keys:[...outdoor,'soil_moisture_percent'],metrics:['rain','sunlight'],
      advice:'Check soil moisture before irrigation. Review wind, crop readiness and product instructions before harvesting or spraying.',
      tasks:[
        ['Harvesting','Check crop maturity and field access.',1],
        ['Irrigation inspection','Compare root-zone moisture with your crop plan.',1,'soil_moisture_percent'],
        ['Fertilizer planning','Check rain estimates and the product label.',1],
        ['Field inspection','Review drainage and access paths.',1],
        ['Crop maintenance','Inspect leaves and record signs of stress.',1],
        ['Spraying schedule','Review wind and rain restrictions on the label. This rating does not authorize application.',1]
      ]},
    {id:'poultry',name:'Poultry',title:'Poultry Farm Management',accent:'#ffcf72',tint:'#885125',
      feed:'Shed monitoring',plan:'Shed checks',analytics:'Shed trends',description:'Review shed climate and airflow.',
      keys:[...indoor('poultry'),'ammonia_ppm'],
      advice:'Inspect airflow and cooling. Assess heat stress only with validated readings and flock-specific guidance.',
      tasks:[
        ['Ventilation inspection','Check fan status and inlet records.'],
        ['Water availability','Review drinker flow and supply logs.'],
        ['Cooling review','Check cooling equipment against the flock plan.'],
        ['Poultry house inspection','Record shed conditions and bedding moisture.'],
        ['Sensor check','Verify placement and calibration dates.']
      ]},
    {id:'dairy',name:'Dairy',title:'Dairy & Livestock Management',accent:'#a3e7cf',tint:'#346888',
      feed:'Shelter monitoring',plan:'Livestock plan',analytics:'Shelter trends',description:'Plan grazing and shelter checks.',
      keys:[...indoor('dairy'),'temperature','rain'],
      advice:'Check shelter, airflow and water supply. Use herd-specific guidance and validated measurements for animal comfort and heat stress.',
      tasks:[
        ['Grazing schedule','Review paddock access and current forecasts.',1],
        ['Shelter inspection','Check shade and shelter condition.'],
        ['Ventilation review','Inspect airflow and cooling arrangements.'],
        ['Water supply','Review trough access and refill records.'],
        ['Weather preparation','Confirm the severe-weather shelter plan.']
      ]},
    {id:'warehouse',name:'Warehouse',title:'Warehouse & Storage Management',accent:'#ffc36d',tint:'#604521',
      feed:'Storage monitoring',plan:'Inspection plan',analytics:'Storage history',description:'Watch indoor climate and moisture.',
      keys:indoor('storage'),advice:'Compare indoor readings with product storage limits. Inspect ventilation and check for condensation.',
      tasks:[
        ['Storage inspection','Review conditions across storage zones.'],
        ['Ventilation check','Inspect vents and airflow records.'],
        ['Stored goods','Review packaging and product limits.'],
        ['Moisture inspection','Look for condensation or damaged packaging.'],
        ['Environmental records','Compare indoor trends with storage requirements.']
      ]},
    {id:'aquaculture',name:'Aquaculture',title:'Aquaculture & Fish Farming',accent:'#55e7fb',tint:'#085281',
      feed:'Pond monitoring',plan:'Pond planner',analytics:'Water quality',description:'Review pond sensors and rainfall.',
      keys:['water_temperature','dissolved_oxygen','water_ph','water_quality','temperature','rain','humidity'],
      advice:'Review rainfall and runoff before planning pond work. Check water quality separately.',
      tasks:[
        ['Pond inspection','Check pond edges and runoff after rain.',1],
        ['Aeration check','Review equipment status and oxygen measurements.',1,'dissolved_oxygen'],
        ['Water monitoring','Review probe calibration and sampling records.'],
        ['Feeding schedule','Compare measured water conditions with the farm plan.'],
        ['Weather preparation','Review overflow and backup arrangements.']
      ]},
    {id:'greenhouse',name:'Greenhouse',title:'Greenhouse & Nursery Management',accent:'#62efb6',tint:'#10715c',
      feed:'Nursery monitoring',plan:'Plant care',analytics:'Climate trends',description:'Manage light, moisture and airflow.',
      keys:['greenhouse_temperature','greenhouse_humidity','greenhouse_sunlight','greenhouse_ventilation','greenhouse_soil_moisture_percent'],
      advice:'Review the crop climate plan, inspect vents and check measured soil moisture before irrigation.',
      tasks:[
        ['Ventilation inspection','Check vent positions and fan settings.'],
        ['Plant care','Inspect leaves and record plant condition.'],
        ['Irrigation check','Compare measured substrate moisture with crop needs.',0,'greenhouse_soil_moisture_percent'],
        ['Light review','Check shading and light measurements.',0,'greenhouse_sunlight'],
        ['Climate controls','Review control settings and sensor logs.']
      ]},
    {id:'industrial',name:'Industrial',title:'Industrial & Workplace Monitoring',accent:'#ff9e64',tint:'#394c67',
      feed:'Workplace sensors',plan:'Work planner',analytics:'Site reports',description:'Track site conditions and work plans.',
      keys:indoor('workplace'),advice:'Check ventilation and follow site procedures. Raw MQ-135 readings cannot establish exposure or certify compliance.',
      tasks:[
        ['Ventilation inspection','Check the ventilation inspection log.'],
        ['Workplace review','Review measured conditions against site policy.'],
        ['Outdoor scheduling','Compare forecast hours with the work plan.',1],
        ['Sensor inspection','Check calibration and maintenance dates.'],
        ['Environmental reports','Review trends with the site supervisor.']
      ]},
    {id:'school',name:'School',title:'School & Campus Management',accent:'#79caff',tint:'#2449a0',
      feed:'Campus monitoring',plan:'Campus planner',analytics:'Campus trends',description:'Plan assemblies, sports and events.',
      keys:outdoor,advice:'Check official local warnings and campus heat protocols. Arrange indoor alternatives when weather disrupts events.',
      tasks:[
        ['Outdoor sports','Review field conditions and heat precautions.',1],
        ['Morning assembly','Check the morning forecast and covered alternatives.',1],
        ['Campus gardening','Review rain and garden conditions.',1],
        ['Indoor alternatives','Confirm indoor space and supervision.'],
        ['Outdoor events','Review the event forecast and contingency plan.',1]
      ]}
  ]
  for(const m of modes)m.metrics??=m.keys.slice(0,2)
  const extra={
    soil_moisture_percent:['Soil moisture','%'],greenhouse_soil_moisture_percent:['Nursery soil moisture','%'],
    ammonia_ppm:['Ammonia',' ppm'],water_temperature:['Water temperature','°C'],
    dissolved_oxygen:['Dissolved oxygen',' mg/L'],water_ph:['Water pH',''],water_quality:['Water quality',null],
    greenhouse_sunlight:['Nursery light',null]
  }
  for(const [prefix,name] of Object.entries({storage:'Storage',dairy:'Livestock shed',poultry:'Poultry shed',greenhouse:'Greenhouse',workplace:'Workplace'})){
    extra[prefix+'_temperature']=[name+' temp','°C']
    extra[prefix+'_humidity']=[name+' RH','%']
    extra[prefix+'_air_quality']=[name+' MQ-135',' raw']
    extra[prefix+'_ventilation']=['Ventilation',null]
  }
  function read(row,key){
    if(row?.water_sensor_online===false&&['water_temperature','water_ph','water_quality','dissolved_oxygen'].includes(key))return null
    const v=row?.[key]
    if(extra[key]?.[1]===null)return typeof v==='string'&&v.trim()&&!/^(unknown|unavailable|n\/a)$/i.test(v.trim())?v.trim():null
    if(key==='rain'||key==='sunlight')return platform.numeric(key,v)===null?null:v
    if(!Number.isFinite(v))return null
    if(/humidity|percent/.test(key)&&!activityRules.percent(v))return null
    if(key==='water_ph'&&(v<0||v>14))return null
    if(/air_quality|oxygen|ammonia/.test(key)&&v<0)return null
    return v
  }
  function format(key,v){
    if(v==null)return '—'
    if(!extra[key])return platform.display(key,v)
    return extra[key][1]==='°C'?Number((unit==='F'?v*1.8+32:v).toFixed(2))+'°'+unit:v+(extra[key][1]||'')
  }
  return {modes,universal,extra,read,format}
})()
