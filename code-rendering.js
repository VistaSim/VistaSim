(()=>{
  const root=document.getElementById('method');
  const one=selector=>root.querySelector(selector);
  const many=selector=>Array.from(root.querySelectorAll(selector));
  const cameras=many('.cr-views button');
  const frame=one('.cr-frame'),slider=one('.scene-split');
  const inset=one('.gt-inset');
  const left=one('.cr-a'),right=one('.cr-b'),status=one('.cr-announcement');
  const photos=['021','078','120'];
  many('.cr-samples img').forEach((img,i)=>{img.src='assets/input'+photos[i]+'.webp'});

  // Each comparison and its reference photograph share a camera pose.
  const views=cameras.map(camera=>{
    const pose=camera.dataset.pose;
    const prefix='assets/bedroom/'+pose+'-';
    const output=prefix+'cr6.webp?v=2';
    const thumb=new Image();
    thumb.alt='';
    thumb.loading='lazy';
    thumb.src=output;
    camera.append(thumb);
    return {pose,base:prefix+'final.webp',output,gt:prefix+'gt.webp',name:camera.getAttribute('aria-label')};
  });
  let request=0,manualSplit=false;
  async function showPose(index){
    const id=++request;
    const view=views[index];
    status.textContent='';
    if(frame.dataset.pose===view.pose)return;

    // Swap the three images together, even on rapid camera changes.
    const base=one('.cr-base').cloneNode(false);
    const output=one('.cr-current').cloneNode(false);
    const gt=inset.querySelector('img').cloneNode(false);
    base.src=view.base;
    output.src=view.output;
    gt.src=view.gt;
    gt.alt='Ground truth photograph: '+view.name;
    let hasGT=true;
    try{
      await Promise.all([base.decode(),output.decode(),gt.decode().catch(()=>{hasGT=false})]);
    }catch{
      if(id===request)status.textContent='Could not load this comparison.';
      return;
    }
    if(id!==request)return;
    const first=!frame.dataset.pose;
    one('.cr-base').replaceWith(base);
    one('.cr-current').replaceWith(output);
    inset.hidden=!hasGT;
    if(hasGT)inset.querySelector('img').replaceWith(gt);
    frame.dataset.pose=view.pose;
    cameras.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===index)));
    if(!first)manualSplit=false;
    layoutSplit();
    if(!first)status.textContent=view.name+'. Reconstruction and final render.';
  }
  cameras.forEach((btn,i)=>btn.addEventListener('click',()=>showPose(i)));
  new IntersectionObserver(([entry],observer)=>{
    if(!entry.isIntersecting)return;
    observer.disconnect();
    if(!request)showPose(0);
  },{rootMargin:'400px 0px'}).observe(frame);

  function layoutSplit(){
    const preferred={room:29,close:42}[frame.dataset.pose??'room']??50;
    const width=frame.clientWidth;
    // Center the divider if the preferred crop would hide the left label.
    const initial=width*preferred/100>left.offsetWidth+width*.027+12?preferred:50;
    setSplit(manualSplit?slider.valueAsNumber:initial);
  }
  function setSplit(value){
    const split=Math.min(100,Math.max(0,Math.round(value*10)/10));
    if(slider.valueAsNumber!==split)slider.value=String(split);
    frame.style.setProperty('--cut',split+'%');
    slider.setAttribute('aria-valuetext',Math.round(split)+'% reconstruction, '+Math.round(100-split)+'% final render');
    const width=frame.clientWidth,padding=width*.027+12;
    left.style.opacity=split*width/100>left.offsetWidth+padding?1:0;
    right.style.opacity=(100-split)*width/100>right.offsetWidth+padding?1:0;
  }
  bindSceneSplit(slider,value=>{
    manualSplit=true;
    setSplit(value);
  });
  new ResizeObserver(layoutSplit).observe(frame);

  // Only the workflow diagram animates. It never changes the selected
  // camera, the result shown, or the user's divider position.
  const graph=one('.cr-loop'),inputPulse=one('.cr-pulse');
  const inputs=many('.cr-sources>div'),agent=one('.cr-agent'),question=one('.cr-pass');
  const actions=many('.cr-action');
  // The first and last cycles use the same clock and phase boundaries as
  // VistaSim/reconstruction.js. Compare sits between the two original branches.
  const links={
    'ra-render':[.055,.19], 'ra-compare':[.1725,.31], 'ra-update':[.29,.43],
    'ra-render-end':[.48,.62], 'ra-compare-end':[.505,.645], 'ra-update-end':[.53,.67],
    'ra-return':[.735,.997], 'ra-release':[.735,.865]
  };
  const actionTimes=[[.15,.34],[.27,.47],[.39,.60]];
  const pulses=many('[data-run]').map(el=>{
    const id=el.dataset.run;
    el.setAttribute('d',one('#'+id).getAttribute('d'));
    const spark=document.createElementNS(el.namespaceURI,'circle');
    spark.setAttribute('class','cr-spark');
    spark.setAttribute('r','3.15');
    el.parentNode.append(spark);
    const len=el.getTotalLength(),tail=Math.min(38,len*.46);
    el.style.strokeDasharray=tail+' '+(len+tail);
    const [start,end]=links[id];
    return {id,el,spark,len,tail,start,end,active:false};
  });
  const animation=matchMedia('(prefers-reduced-motion: reduce)');
  const sequence=[
    {ms:3100,inputs:true},
    {ms:4200,loop:true},
    {ms:5550,loop:true,final:true},
    {ms:2900,final:true}
  ];
  let beat=0,elapsed=0,previous=0,raf=0,visible=false;
  function trace(){
    const item=sequence[beat],u=Math.min(1,elapsed/item.ms);
    const active=!!item.loop&&!animation.matches;
    const inside=(a,b)=>u>=a&&u<=b;
    const preparing=!!item.inputs&&!animation.matches;
    const final=!!item.final;
    inputs[0].classList.toggle('cr-active',preparing&&inside(0,.26));
    inputs[1].classList.toggle('cr-active',preparing&&inside(.28,.69));
    const join=preparing?(u-.77)/.21:-1;
    inputPulse.style.opacity=String(Math.max(0,Math.min(1,join*7,(1-join)*7)));
    if(join>=0&&join<=1)inputPulse.style.strokeDashoffset=String(18-105*join);
    agent.classList.toggle('cr-active',preparing&&u>=.94||active&&inside(0,.14));
    actions.forEach((el,i)=>el.classList.toggle('cr-active',active&&inside(...actionTimes[i])));
    question.classList.toggle('cr-active',active&&inside(.62,.78));
    graph.classList.toggle('cr-retry',active&&!final&&inside(.735,.92));
    graph.classList.toggle('cr-final',final);
    graph.classList.toggle('cr-passed',final&&(!active||u>=.735));
    for(const pulse of pulses){
      const {el,spark,id,len,tail,start,end}=pulse;
      const show=active&&inside(start,end)&&id!==(final?'ra-return':'ra-release');
      if(!show){
        if(pulse.active)el.style.opacity=spark.style.opacity='0';
        pulse.active=false;
        continue;
      }
      pulse.active=true;
      const p=(u-start)/(end-start),s=p*len,pos=el.getPointAtLength(s);
      el.style.strokeDashoffset=String(tail-s);
      spark.setAttribute('cx',pos.x);
      spark.setAttribute('cy',pos.y);
      el.style.opacity=spark.style.opacity=String(Math.min(1,7*p,7*(1-p)));
    }
  }
  function tick(now){
    if(previous)elapsed+=Math.min(100,now-previous);
    previous=now;
    if(elapsed>=sequence[beat].ms){
      elapsed=0;
      beat=(beat+1)%sequence.length;
    }
    trace();
    raf=requestAnimationFrame(tick);
  }
  function syncDiagram(){
    cancelAnimationFrame(raf);
    previous=0;
    if(animation.matches){
      beat=sequence.length-1;
      elapsed=0;
      trace();
    }else if(visible&&!document.hidden){
      raf=requestAnimationFrame(tick);
    }
  }
  new IntersectionObserver(entries=>{
    visible=entries[entries.length-1].intersectionRatio>=.35;
    syncDiagram();
  },{threshold:[0,.35]}).observe(graph);
  document.addEventListener('visibilitychange',syncDiagram);
  animation.addEventListener('change',syncDiagram);
})();
