(()=>{
const root=document.getElementById('agentic-reconstruction')
const get=s=>root.querySelector(s), all=s=>Array.from(root.querySelectorAll(s))
const media=get('.pr-scene'), current=get('.pr-current'), base=get('.pr-original')
const cut=get('.pr-split'), left=get('.pr-left'), right=get('.pr-right')
const shadow=get('.pr-crossfade'), stages=all('[data-step]')
const image=k=>'assets/bedroom/room-'+k+'.webp'
all('[data-asset]').forEach(el=>el.src='assets/'+el.dataset.asset+'.webp')
for(const button of stages){
 button.dataset.label=button.getAttribute('aria-label')
}
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const ids=['draft','round1','round2','round3','round4','round5','round6','final']
const headings=['Draft','Round 1','Round 2','Round 3','Round 4','Round 5','Round 6','Final']
const end=ids.length-1
let step=reduced.matches?end:1, split=48, startSplit=48, inView=false
let preview=false, dragging=false
let elapsed=0, last=0, handle=0, fade=null, turn=0
const clamp=x=>Math.min(100,Math.max(0,x))
const unit=x=>Math.min(1,Math.max(0,x))
const ease=x=>x*x*(3-2*x)

// Follow the SVG curves at all container sizes.
const svg=get('.pr-connect'), ns=svg.namespaceURI
const streams=all('path[data-wire]').map(path=>{
 const line=path.cloneNode(false), spark=document.createElementNS(ns,'circle')
 line.removeAttribute('data-wire')
 line.removeAttribute('marker-end')
 line.setAttribute('class','pr-stream')
 spark.setAttribute('class','pr-spark')
 spark.setAttribute('r','3.15')
 svg.append(line,spark)
 const length=path.getTotalLength()
 const tail=Math.min(38,length*.46)
 line.style.strokeDasharray=tail+' '+(length+tail)
 return {name:path.dataset.wire,path,line,spark,tail,length,active:false}
})
const lights=['views','capture','shared','segment','shell','inventory','agent','inspect','edit','question','no','outcome','rag','result']
 .map(name=>[name,get('.pr-'+name)])
const exit=get('.pr-exit')
const intake=3100
const previewTime=5000
const cycle=[0,4200,4700,4450,4600,4750,4700,5550]
const prepLinks={capture:[.10,.30],segment:[.36,.54],objects:[.36,.68],shell:[.58,.69],merge:[.77,.98]}
const prepNodes={views:[0,.26],capture:[.04,.33],shared:[.28,.49],segment:[.51,.65],shell:[.66,.84],inventory:[.65,.84],agent:[.94,1]}
const editLinks={inspect:[.055,.19],edit:[.29,.43],inspected:[.48,.62],edited:[.53,.67],return:[.735,.997]}
const editNodes={agent:[0,.14],inspect:[.15,.34],edit:[.39,.60],question:[.62,.78],no:[.735,.92],outcome:[.735,.84],rag:[.8,.955],result:[.92,1]}
function graph(progress,preparing=false,still=false){
 const links=preparing?prepLinks:editLinks, nodes=preparing?prepNodes:editNodes
 const final=step===end
 for(const [name,el] of lights){
    const range=nodes[name]
    const afterCheck=name==='outcome'||name==='rag'||name==='result'
    const enabled=final?name!=='no':!afterCheck
    const lit=still ? (final?afterCheck:name==='agent') :
     enabled&&range&&progress>=range[0]&&progress<=range[1]
    el.classList.toggle('pr-lit',!!lit)
 }
 for(const wire of streams){
    const range=links[wire.name]
    const p=range&&!still&&!(final&&wire.name==='return')?(progress-range[0])/(range[1]-range[0]):-1
    const active=p>=0&&p<=1
    if(active!==wire.active){
      wire.active=active
      wire.path.classList.toggle('pr-lit',active)
      if(!active)wire.line.style.opacity=wire.spark.style.opacity=0
    }
    if(!active)continue
    const at=p*wire.length, pt=wire.path.getPointAtLength(at)
    wire.line.style.strokeDashoffset=wire.tail-at
    wire.spark.setAttribute('cx',pt.x)
    wire.spark.setAttribute('cy',pt.y)
    wire.line.style.opacity=wire.spark.style.opacity=Math.min(1,p*7,(1-p)*7)
 }
 const down=final&&!still?unit((progress-.735)/.075):0
 exit.style.setProperty('--down',down*100+'%')
 exit.style.setProperty('--pulse',Math.sin(down*Math.PI))
}
function slide(n){
 split=clamp(n)
 if(Math.abs(cut.valueAsNumber-split)>.05)cut.value=split
 media.style.setProperty('--cut',split+'%')
 left.style.opacity=split*media.clientWidth/100>left.offsetWidth+media.clientWidth*.027+12?1:0
 right.style.opacity=(100-split)*media.clientWidth/100>right.offsetWidth+media.clientWidth*.027+12?1:0
 cut.setAttribute('aria-valuetext',Math.round(split)+'% '+left.textContent+', '+Math.round(100-split)+'% '+right.textContent)
}
function setImages(animate){
 const id=++turn
 const nextSrc=image(ids[step]), beforeSrc=image(ids[step-1])
 const different=current.getAttribute('src')!==nextSrc||base.getAttribute('src')!==beforeSrc
 if(fade)fade.cancel()
 const fadeIn=different&&animate&&current.naturalWidth&&!reduced.matches
 if(fadeIn){
    shadow.firstElementChild.src=current.src
    shadow.lastElementChild.firstElementChild.src=base.src
    shadow.style.opacity=1
 }else shadow.style.opacity=0
 if(different){
    current.src=nextSrc
    base.src=beforeSrc
 }
 left.textContent=headings[step-1]
 right.textContent=headings[step]
 current.alt='Bedroom · '+right.textContent+' · Blender Cycles'
 base.alt='Bedroom · '+left.textContent+' · Blender Cycles'
 cut.setAttribute('aria-label','Compare '+left.textContent+' with '+right.textContent)
 slide(split)
 if(fadeIn){
   Promise.all([current.decode(),base.decode()]).then(()=>{
     if(id!==turn)return
     shadow.style.opacity=0
     fade=shadow.animate([{opacity:1},{opacity:0}],{duration:540,easing:'cubic-bezier(.42,0,.25,1)'})
   }).catch(()=>{if(id===turn)shadow.style.opacity=0})
 }
}
function updateButtons(){
 for(const b of stages){
    const selected=+b.dataset.step===step
    const action=selected&&!reduced.matches?'Hold comparison for 5 seconds':'Show'
    b.setAttribute('aria-pressed',String(selected))
    b.setAttribute('aria-label',b.dataset.label+' · '+action)
 }
}
const intro=()=>step===1?intake:0
function draw(animate=true){
 updateButtons()
 setImages(animate)
 graph(0,step===1,reduced.matches)
}
function tick(now){
 if(!last)last=now
 // While the divider is held still, play one diagram pass in five visible
 // seconds. Then use the usual crossfade and ease from the user's split.
 const duration=intro()+cycle[step]
 elapsed+=Math.min(100,now-last)*(preview?duration/previewTime:1)
 last=now
 if(elapsed>=duration){
    preview=false
    elapsed=0
    step=step===end?1:step+1
    startSplit=split
    draw()
 }
 const preparing=elapsed<intro()
 const f=preparing?elapsed/intake:(elapsed-intro())/cycle[step]
 graph(f,preparing)
 if(!preview){
   // Keep the same camera, stage the inspection, then reveal the edit.
   if(preparing)slide(startSplit+(62-startSplit)*ease(f))
   else if(f<.31){
      const from=step===1?62:startSplit
      slide(from+(65-from)*ease(f/.31))
   }else if(f<.75){
      slide(65-44*ease((f-.31)/.44))
   }else if(step===end){
      slide(21+27*ease(unit((f-.75)/.21)))
   }else if(split!==21)slide(21)
 }
 handle=requestAnimationFrame(tick)
}
function syncPlayback(){
 const run=ready&&!dragging&&inView&&!document.hidden&&!reduced.matches
 root.classList.toggle('pr-running',run)
 if(run&&!handle)handle=requestAnimationFrame(tick)
 if(!run&&handle){cancelAnimationFrame(handle);handle=0;last=0}
 if(reduced.matches||dragging)graph(0,false,true)
}
function holdComparison(){
 preview=!reduced.matches
 elapsed=0;last=0
 syncPlayback()
}
for(const b of stages)b.onclick=()=>{
 const n=+b.dataset.step
 if(n!==step)split=50
 step=n
 holdComparison()
 draw()
}
bindSceneSplit(cut,value=>{
 slide(value)
 if(!dragging)holdComparison()
},active=>{
 dragging=active
 if(active)syncPlayback()
 else holdComparison()
})
// Defer the full-size renders until the section is close.
let ready=false
new IntersectionObserver(([entry], observer)=>{
 if(!entry.isIntersecting)return
 observer.disconnect()
 ready=true
 draw(false)
 syncPlayback()
},{rootMargin:'400px 0px'}).observe(root)
new ResizeObserver(()=>{if(ready)slide(split)}).observe(media)
document.addEventListener('visibilitychange',syncPlayback)
reduced.addEventListener('change',()=>{startSplit=split;holdComparison();updateButtons()})
new IntersectionObserver(entries=>{
 inView=entries[entries.length-1].intersectionRatio>=.35
 syncPlayback()
},{threshold:[0,.35]}).observe(media)
})()
