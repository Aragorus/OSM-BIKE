const cards = document.querySelector('#research-cards');
const count = document.querySelector('#result-count');
const layer = document.querySelector('#layer-filter');
const rights = document.querySelector('#rights-filter');
const rate = document.querySelector('#audition-rate');
const names = {gravel:'Gravel',tarmac:'Tarmac',freehub:'Freehub',shift:'Gear shifts',setup:'Recording setup'};
const element = (tag, text, className) => {const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
function link(text,url){const a=element('a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
function stopOtherMedia(current){for(const audio of document.querySelectorAll('audio'))if(audio!==current)audio.pause();for(const slot of document.querySelectorAll('.embed-slot'))slot.replaceChildren();for(const button of document.querySelectorAll('[data-embed]')){button.disabled=false;button.textContent='Load official player';}}
function card(source){
  const article=element('article',undefined,'source-card');article.id=source.id;article.dataset.layers=source.layers.join(',');article.dataset.rights=source.kind;
  const tags=element('div',undefined,'tags');for(const name of source.layers)tags.append(element('span',names[name],'tag'));
  tags.append(element('span',source.kind==='cc0'?'CC0':source.kind==='library'?'Sound library':'Creator reference',`tag ${source.kind==='cc0'?'cc0':''}`));
  if(source.carbonDocumented)tags.append(element('span','Carbon rims documented','tag carbon'));
  article.append(tags,element('h2',source.title),element('p',source.creator,'byline'),element('p',source.summary));
  const details=element('dl');for(const [title,body] of [['Bike / wheels',source.hardware],['Recording / file',source.recording],['Reuse',source.rights],['Fit / limitations',source.limitations]])details.append(element('dt',title),element('dd',body));article.append(details);
  if(source.audition)article.append(element('p',source.audition,'audition'));
  if(source.audioUrl){const audio=element('audio');audio.controls=true;audio.preload='none';audio.src=source.audioUrl;audio.setAttribute('aria-label',`${source.title} preview`);audio.playbackRate=Number(rate.value);audio.preservesPitch=false;audio.addEventListener('play',()=>stopOtherMedia(audio));const label=element('label',undefined,'audio-options');const loop=element('input');loop.type='checkbox';loop.addEventListener('change',()=>audio.loop=loop.checked);label.append(loop,document.createTextNode('Repeat for audition (no new crossfade applied)'));const status=element('p','Streams the publisher’s MP3 preview; use the source page for the original file.','media-status');audio.addEventListener('error',()=>status.textContent='Preview unavailable here. Open the source page to listen.');article.append(audio,label,status);}
  const links=element('div',undefined,'source-links');links.append(link('Open source ↗',source.url));
  if(source.setupUrl)links.append(link('Recording setup ↗',source.setupUrl));
  const slot=element('div',undefined,'embed-slot');
  if(source.youtubeId){const button=element('button','Load official player');button.type='button';button.dataset.embed=source.id;button.addEventListener('click',()=>{stopOtherMedia();const frame=element('iframe');frame.src=`https://www.youtube-nocookie.com/embed/${encodeURIComponent(source.youtubeId)}?start=${source.startSeconds||0}`;frame.title=source.title;frame.allow='encrypted-media; picture-in-picture; fullscreen';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';slot.append(frame);button.disabled=true;button.textContent='Player loaded';});links.append(button);}
  if(source.demoUrl)links.append(link('Official demo ↗',source.demoUrl));article.append(links,slot);return article;
}
function filter(){let visible=0;for(const article of cards.children){article.hidden=!(layer.value==='all'||article.dataset.layers.split(',').includes(layer.value))||!(rights.value==='all'||article.dataset.rights===rights.value);if(!article.hidden)visible++;else{for(const audio of article.querySelectorAll('audio'))audio.pause();article.querySelector('.embed-slot')?.replaceChildren();const button=article.querySelector('[data-embed]');if(button){button.disabled=false;button.textContent='Load official player';}}}count.textContent=`${visible} sources · previews load only when requested`;}
layer.addEventListener('change',filter);rights.addEventListener('change',filter);
for(const anchor of document.querySelectorAll('a[href^="#"]'))anchor.addEventListener('click',()=>{layer.value='all';rights.value='all';filter();});
rate.addEventListener('input',()=>{document.querySelector('#rate-value').textContent=`${Number(rate.value).toFixed(2)}×`;for(const audio of document.querySelectorAll('audio'))audio.playbackRate=Number(rate.value);});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopOtherMedia();});
try{const response=await fetch('./data/bike-audio-research.json');if(!response.ok)throw new Error(`Catalog HTTP ${response.status}`);const catalog=await response.json();cards.append(...catalog.sources.map(card));document.querySelector('#research-date').textContent=`Sources checked ${catalog.checkedDate}. No creator recordings have been added to the simulator.`;filter();if(location.hash){const target=document.getElementById(location.hash.slice(1));target?.scrollIntoView();}}catch(error){count.textContent=`Could not load the source catalog: ${error.message}`;}
