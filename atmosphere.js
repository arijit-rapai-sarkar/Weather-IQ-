// A single canvas keeps weather particles independent of the data refresh cycle.
const atmosphere = (() => {
  const root = document.documentElement
  const hero = document.querySelector('#hero')
  const canvas = document.querySelector('#sky')
  const ctx = canvas.getContext('2d')
  const dialog = document.querySelector('dialog')
  const chooser = document.querySelector('#modeChooser')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)')
  let width, height, particles = [], beads = [], mode, frame, lastTime, elapsed = 0
  let frameInterval = 0
  let visible = false
  const still = () => root.classList.contains('still')

  // Cache the highlight and the inverted sky reflection once per page.
  function waterBead(){
    const stamp = document.createElement('canvas')
    stamp.width = stamp.height = 48
    const g = stamp.getContext('2d')
    if(!g) return stamp
    const reflection = g.createLinearGradient(0,4,0,44)
    reflection.addColorStop(0,'#031027e0')
    reflection.addColorStop(.45,'#0a1f3950')
    reflection.addColorStop(.8,'#bfe6ff88')
    reflection.addColorStop(1,'#fff')
    g.fillStyle = reflection
    g.beginPath()
    g.ellipse(24,24,18,20,0,0,Math.PI*2)
    g.fill()
    g.strokeStyle = '#04132790'
    g.lineWidth = 2
    g.stroke()
    g.fillStyle = 'white'
    g.beginPath()
    g.ellipse(17,13,5,2.8,-.6,0,Math.PI*2)
    g.fill()
    return stamp
  }
  let bead

  function resize(){
    if(!ctx || !frame) return
    width = canvas.clientWidth
    height = canvas.clientHeight
    // Canvas only draws weather particles. Text and icons keep native resolution.
    const compact = width < 600 || navigator.deviceMemory <= 4
    const budget = compact ? 160000 : 450000
    const ratio = Math.min(devicePixelRatio, compact ? 1 : 1.25, Math.sqrt(budget/(width*height)))
    frameInterval = 1000 / (compact || mode==='sunny' ? 30 : 60)
    const w = Math.round(width * ratio), h = Math.round(height * ratio)
    if(canvas.width===w && canvas.height===h && particles.length) return
    canvas.width = w
    canvas.height = h
    ctx.setTransform(ratio,0,0,ratio,0,0)
    const count = Math.min(compact ? 80 : 180, Math.round(width * height / 1600))
    particles = Array.from({length:count}, () => ({
      x:Math.random() * width, y:Math.random() * height,
      depth:Math.random(), phase:Math.random() * Math.PI * 2
    }))
    beads = Array.from({length:Math.round(count/4)},()=>({
      x:width*(.38 + .62*Math.random()), y:height*Math.random(),
      size:3+11*Math.random()**3, phase:Math.random()*12
    }))
  }

  function rain(dt){
    bead ??= waterBead()
    const wind = .23 + .055 * Math.sin(elapsed * 1.7)
    ctx.strokeStyle = '#c6eaff'
    ctx.lineCap = 'round'
    for(const p of particles){
      const speed = 365 + 630 * p.depth
      const length = 5 + 20 * p.depth ** 2
      p.y += speed * dt
      p.x -= wind * speed * dt
      if(p.y > height + length){
        p.y = 0
        p.x = Math.random() * width
      }
      if(p.x < 0) p.x += width
      ctx.globalAlpha = (.08 + .22 * p.depth) * Math.min(1,p.x / (width * .55))
      ctx.lineWidth = .55 + .7 * p.depth
      ctx.beginPath()
      ctx.moveTo(p.x,p.y)
      ctx.lineTo(p.x + length * wind,p.y - length)
      ctx.stroke()
    }

    for(const p of beads.slice(0,8)){
      const phase=(elapsed+p.phase)%1
      ctx.globalAlpha=(1-phase)*.42
      ctx.beginPath()
      ctx.ellipse(p.x,height*.86+p.y*.13,phase*20,phase*4,0,0,Math.PI*2)
      ctx.stroke()
    }
    // Larger beads gather and slide down the pane before fading out.
    for(const p of beads){
      const age = (elapsed+p.phase)%12
      const sliding = p.size>9 && age>8
      const speed = sliding ? Math.min(120,(age-8)**2*36) : .45
      p.y += speed * dt
      if(p.y > height+15) p.y = -15
      const size = p.size * Math.min(1,age*.8)
      ctx.globalAlpha = Math.min(.75,age,12-age)
      ctx.drawImage(bead,p.x,p.y,size,size*(1+speed/210))
    }
  }

  function sunlight(dt){
    ctx.fillStyle = '#fff5c7'
    for(let i=0;i<particles.length;i+=4){
      const p = particles[i]
      p.y -= (3 + p.depth * 9) * dt
      if(p.y < -3) p.y = height + 3
      const wave = elapsed * .7 + p.phase
      ctx.globalAlpha = (.3 + .26 * Math.sin(wave)) * p.depth
      ctx.beginPath()
      ctx.arc(p.x + Math.cos(wave) * 15, p.y, .6 + p.depth * 1.6, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  function draw(now){
    frame = requestAnimationFrame(draw)
    if(now-lastTime < frameInterval-1) return
    const dt = Math.min((now - lastTime) / 1000,.05)
    lastTime = now
    elapsed += dt
    ctx.clearRect(0,0,width,height)
    if(mode==='rainy'||mode==='storm') rain(dt)
    else sunlight(dt)
  }

  function sync(){
    const active = visible && !document.hidden && !dialog.open && !chooser.open && !still() && mode && ctx
    if(active && !frame){
      lastTime = performance.now()
      frame = requestAnimationFrame(draw)
      resize()
    }else if(!active && frame){
      cancelAnimationFrame(frame)
      frame = null
      // Drop the backing store while the sky is not being displayed.
      canvas.width = canvas.height = 1
      particles = []
      beads = []
    }
  }

  function setWeather(type){
    if(type===mode) return
    if(mode!==undefined&&!still()&&visible){
      const prior=document.createElement('div')
      prior.className='old-sky'
      prior.style.background=getComputedStyle(hero,':before').background
      hero.prepend(prior)
      prior.animate([{opacity:1},{opacity:0}],{duration:850}).finished.then(()=>prior.remove())
    }
    mode = type
    document.body.dataset.weather = type || 'dry'
    sync()
    resize()
  }

  function motion(){
    root.classList.toggle('still',reduced.matches || dashboardPrefs.get('motion')==='off')
    sync()
  }

  new ResizeObserver(resize).observe(canvas)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    hero.classList.toggle('offscreen',!visible)
    sync()
  }).observe(hero)
  const dialogs=new MutationObserver(sync)
  for(const el of [dialog,chooser])dialogs.observe(el,{attributes:true,attributeFilter:['open']})
  document.addEventListener('visibilitychange',sync)
  reduced.addEventListener('change',motion)
  motion()

  // The specular reflection follows the pointer without moving text or hit targets.
  for(const card of document.querySelectorAll('.dashboard section,.forecast-page section')){
    card.addEventListener('pointermove',event=>{
      if(still() || !finePointer.matches) return
      const box = card.getBoundingClientRect()
      card.style.setProperty('--light-x', (event.clientX - box.left) + 'px')
      card.style.setProperty('--light-y', (event.clientY - box.top) + 'px')
    })
  }

  return {setWeather, motion, still, reduced}
})()
