// Opt-in live A/B test. The normal simulator URL never installs this panel.
import {SAMPLE_SECONDS,COMPARISON_VERSION,COMPARISON_KEY,makeMeshoptSample,compareMeshoptSamples,readMeshoptComparison,sampleConfigurationMatches} from './meshopt-comparison.js?v=3';

export function installMeshoptPanel(report,reset){
  const enabled=new URLSearchParams(location.search).get('meshopt')==='1',mode=enabled?'on':'off';
  let storage;try{storage=sessionStorage;}catch{}
  let results=readMeshoptComparison(storage),capture=null,message='';
  const panel=document.createElement('details');panel.open=true;panel.id='meshopt-comparison';
  panel.style.cssText='position:fixed;top:52px;right:12px;z-index:1100;width:344px;max-width:calc(100vw - 24px);max-height:calc(100vh - 110px);overflow:auto;box-sizing:border-box;background:rgba(20,29,25,.96);color:#fff;border:1px solid #999a;border-radius:6px;padding:10px 12px;font:12px/1.45 system-ui,sans-serif;pointer-events:auto;';
  const el=(name,parent,text='')=>{const e=document.createElement(name);e.textContent=text;parent.append(e);return e;};
  const summary=el('summary',panel,`Meshoptimizer comparison: ${enabled?'ON':'OFF'}`);summary.style.cssText='cursor:pointer;font-weight:600';
  const live=el('div',panel);live.style.cssText='font-variant-numeric:tabular-nums;margin:7px 0;color:#d4e4da';
  const progress=el('progress',panel);progress.max=SAMPLE_SECONDS;progress.value=0;progress.style.cssText='width:100%;height:9px;accent-color:#96dba2';progress.hidden=true;
  const status=el('div',panel);status.setAttribute('role','status');status.style.cssText='color:#d8e6d9;margin:6px 0;min-height:17px';
  const controls=el('div',panel);controls.style.cssText='display:flex;flex-wrap:wrap;gap:5px;margin:6px 0';
  const button=(label,action)=>{const b=el('button',controls,label);b.type='button';b.style.cssText='font:inherit;padding:5px 7px;background:#34443c;color:white;border:1px solid #9aab9e;border-radius:3px;cursor:pointer';b.addEventListener('click',action);return b;};
  const measure=button(`Measure ${SAMPLE_SECONDS}s`,()=>{
    if(capture){cancel('Measurement cancelled.');return;}
    try{const start=report();if(!start.comparison?.ready||start.meshoptimizer.pending||document.hidden){message='Start a ride and wait for mesh jobs to settle.';update();return;}
      reset();capture={start:JSON.parse(JSON.stringify(start)),at:performance.now()};message='Keep the same camera and test section.';update();
    }catch{message='The renderer is not ready.';update();}
  });
  const reload=button(`Reload ${enabled?'OFF':'ON'}`,()=>{
    if(capture)return;
    if(!confirm('Reload in the other test mode? Your current ride may end.'))return;
    const url=new URL(location.href);url.searchParams.set('meshopt',enabled?'0':'1');location.assign(url);
  });
  const save=button('Save JSON',()=>{const blob=new Blob([JSON.stringify({version:COMPARISON_VERSION,renderer:'normal maps; global satellite only; no parallax',results,comparison:compareMeshoptSamples(results.off,results.on)},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`wowbike-meshopt-comparison-${Date.now()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
  const clear=button('Clear results',()=>{results={};persist();message='Results cleared.';renderResults();update();});
  const table=el('table',panel);table.style.cssText='width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;margin-top:8px;table-layout:auto;font-size:11px';
  const warning=el('div',panel);warning.style.cssText='color:#f2d297;font-size:11px;margin-top:5px';
  const hint=el('div',panel,'Use the same route, camera, time, graphics and speed in both tests. Warm up before measuring. A 60 FPS cap can reveal more headroom. Buffer savings are cumulative geometry bytes, not total VRAM. Normal maps and global satellite colouring are active. Regional aerial photos and parallax are removed.');hint.style.cssText='font-size:11px;color:#c3cdc5;margin-top:8px';
  const number=(v,d=1)=>Number.isFinite(v)?v.toFixed(d):'--';
  const integer=v=>Number.isFinite(v)?v.toLocaleString():'--';
  const delta=v=>Number.isFinite(v)?`${v>0?'+':''}${v.toFixed(1)}%`:'--';
  function persist(){try{if(!storage)throw Error();storage.setItem(COMPARISON_KEY,JSON.stringify(results));}catch{message='Browser storage unavailable. Save JSON before reloading.';}}
  function renderResults(){
    table.replaceChildren();const a=results.off,b=results.on,c=compareMeshoptSamples(a,b);
    const tr=el('tr',table);for(const label of ['Measured','OFF','ON','Change']){const th=el('th',tr,label);th.style.cssText='padding:3px 2px;text-align:right;border-bottom:1px solid #67766c;font-weight:600';if(label==='Measured')th.style.textAlign='left';}
    const row=(label,x,y,d)=>{const r=el('tr',table);for(const [i,t] of [label,x,y,d].entries()){const e=el(i===0?'th':'td',r,t);e.style.cssText=`text-align:${i===0?'left':'right'};padding:3px 2px;border-bottom:1px solid #52615866;font-weight:400`;if(i===0)e.scope='row';}};
    for(const [label,key] of [['Mean FPS','fps'],['CPU frame (ms)','cpuMs'],['95th pct. frame (ms)','p95Ms'],['GPU frame (ms)','gpuMs']])row(label,number(a?.averages[key]),number(b?.averages[key]),c?.matchedConfiguration?delta(c.changes[key]):'--');
    row('Triangles at end',integer(a?.render?.frameTriangles),integer(b?.render?.frameTriangles),'--');
    row('Draw calls at end',integer(a?.render?.frameCalls),integer(b?.render?.frameCalls),'--');
    row('Optimized meshes',integer(a?.meshoptimizer.optimized),integer(b?.meshoptimizer.optimized),'--');
    row('Buffer savings (MiB)',a?'0.00':'--',b?number((b.meshoptimizer.beforeBytes-b.meshoptimizer.afterBytes)/1048576,2):'--',b?number(c?.bufferSavingsPercent??(b.meshoptimizer.beforeBytes>0?100*(b.meshoptimizer.beforeBytes-b.meshoptimizer.afterBytes)/b.meshoptimizer.beforeBytes:null))+(b.meshoptimizer.beforeBytes>0?'%':''):'--');
    row('Duration (s)',number(a?.seconds),number(b?.seconds),'--');
    warning.textContent=c?c.warnings.join(' '):'Measure both modes to compare. GPU timing may be unavailable. Buffer savings are cumulative geometry bytes, not total VRAM.';
    save.disabled=!a&&!b;clear.disabled=!!capture||(!a&&!b);
  }
  function cancel(reason){capture=null;message=reason;progress.hidden=true;renderResults();update();}
  function update(){
    try{const p=report(),m=p.meshoptimizer;
      if(capture){
        if(document.hidden||!p.comparison?.ready||!sampleConfigurationMatches(capture.start,p)){cancel('Measurement discarded: ride, camera or settings changed.');return;}
        const elapsed=(performance.now()-capture.at)/1000;progress.hidden=false;progress.value=Math.min(elapsed,SAMPLE_SECONDS);
        if(elapsed>=SAMPLE_SECONDS){const next=makeMeshoptSample(capture.start,p,elapsed);capture=null;progress.hidden=true;if(next){results[mode]=next;message=`${mode.toUpperCase()} measurement saved.`;persist();}else message='No valid frame sample. Try again.';renderResults();}
      }
      live.textContent=`Live ${number(p.fps,0)} / ${p.graphics?.fps??'--'} FPS | ${integer(m.optimized)} optimized | ${integer(m.pending)} pending`;
      measure.textContent=capture?`Cancel (${Math.max(0,Math.ceil(SAMPLE_SECONDS-(performance.now()-capture.at)/1000))}s)`:`Measure ${SAMPLE_SECONDS}s`;
      measure.disabled=!capture&&(!p.comparison?.ready||m.pending>0||document.hidden);reload.disabled=!!capture;clear.disabled=!!capture||(!results.off&&!results.on);
      status.textContent=capture?message:(m.error?`Optimizer: ${m.error}`:message||(!p.comparison?.ready?'Start a ride to measure.':m.pending?'Waiting for mesh jobs.':`Ready to measure ${mode.toUpperCase()}.`));
    }catch{live.textContent='Waiting for renderer.';measure.disabled=true;}
  }
  document.body.append(panel);renderResults();update();const timer=setInterval(update,500);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&capture)cancel('Measurement discarded: tab was hidden.');});
  window.addEventListener('pagehide',event=>{if(capture)capture=null;if(!event.persisted)clearInterval(timer);});
}
