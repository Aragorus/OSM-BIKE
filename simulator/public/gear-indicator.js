// Cog size controls bar height; display order is chosen by the caller.
export function renderGearBars(target,cogs,selected,label){
  const signature=cogs.join(',')+'/'+selected;if(target.dataset.signature===signature)return;
  target.dataset.signature=signature;target.setAttribute('aria-label',selected===null?label+' · virtual gears off':label+' · '+selected+' teeth');
  const max=Math.max(...cogs);
  target.replaceChildren(...cogs.map(teeth=>{const bar=target.ownerDocument.createElement('span');bar.className='gear-bar';bar.classList.toggle('active',teeth===selected);bar.style.height=Math.round(36*teeth/max)+'px';bar.setAttribute('aria-hidden','true');return bar;}));
}
