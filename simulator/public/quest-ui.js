const clock=seconds=>{seconds=Math.max(0,Math.ceil(seconds));return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;};
export class QuestUI{
  constructor(doc,progress,{retry=()=>{},accept=()=>false}={}){
    this.doc=doc;this.progress=progress;this.retry=retry;this.accept=accept;this.timer=null;this.levelTimer=null;this.gainTimer=null;
    this.el=id=>doc.getElementById(id);
    this.el('quest-close').onclick=()=>this.close();
    this.el('quest-continue').onclick=()=>this.close();
    this.el('quest-accept').onclick=()=>this.accept();
    this.el('quest-journal').onclick=()=>{if(this.ride?.offered){this.open({type:'offered',...this.ride.preview()});return;}if(this.ride?.current)this.open({type:this.ride.failed?'failed':'accepted',entry:this.ride.current,budget:this.ride.budget,reward:this.ride.reward});else if(this.lastEvent)this.open(this.lastEvent);};
    this.el('quest-retry').onclick=()=>{this.retry();this.close();};
    this.renderExperience();
  }
  renderExperience(){
    const p=this.progress.state,bar=this.el('quest-xp');
    bar.setAttribute('aria-valuenow',String(p.xp));bar.setAttribute('aria-valuemax',String(p.needed||1));
    bar.setAttribute('aria-valuetext',p.level===60?'Level 60 · Maximum level':`Level ${p.level} · ${p.xp} of ${p.needed} experience`);
    this.el('quest-xp-fill').style.width=`${p.fraction*100}%`;
    this.el('quest-xp-label').textContent=p.level===60?'Level 60 · Maximum level':`Level ${p.level} · ${p.xp.toLocaleString()} / ${p.needed.toLocaleString()} XP`;
  }
  renderAward(award,{showGain=true}={}){
    this.renderExperience();
    if(showGain&&award.gained>0){
      this.el('quest-xp-gain').textContent=`+${award.gained.toLocaleString()} XP${award.saved?'':' · progress could not be saved'}`;
      const gain=this.el('quest-xp-gain');gain.classList.remove('xp-earned');void gain.offsetWidth;gain.classList.add('xp-earned');clearTimeout(this.gainTimer);this.gainTimer=setTimeout(()=>gain.classList.remove('xp-earned'),4000);
    }
    if(award.level>award.previousLevel){
      this.el('quest-level-number').textContent=`Level ${award.level}`;
      const banner=this.el('quest-level-up');banner.hidden=false;banner.classList.remove('level-celebration');void banner.offsetWidth;banner.classList.add('level-celebration');clearTimeout(this.levelTimer);this.levelTimer=setTimeout(()=>banner.hidden=true,4200);
    }
  }
  event(event,ride){
    this.ride=ride;this.lastEvent=event;
    let award=null;
    if(event.type==='complete'){
      award=this.progress.award(event.reward);event={...event,award};this.lastEvent=event;
      this.renderAward(award);
      this.open(event);
    }else if(event.type==='offered')this.open(event);
    else if(event.type==='accepted')this.close();
    else if(event.type==='failed')this.open(event);
    else if(event.type==='retry')this.close();
    this.tick(performance.now(),true);
    return award;
  }
  tick(now,force=false){
    if(!force&&now<(this.nextUpdate||0))return;this.nextUpdate=now+200;
    const ride=this.ride,tracker=this.el('quest-tracker');
    tracker.hidden=!ride;
    if(!ride)return;
    const q=ride.current?.quest,pending=ride.offered?.quest;this.el('quest-journal').disabled=!q&&!pending&&this.lastEvent?.type!=='complete';
    this.el('quest-tracker-title').textContent=q?.title??pending?.title??(ride.nextIndex>=ride.entries.length?'Journey complete':'A quest awaits');
    this.el('quest-objective').textContent=ride.offMap?'This quest continues on the other continent. Use dock travel to return when you are ready.':ride.inTransit?'Traveling between docks. Your quest timer is paused.':ride.failed?`Time expired. Return to ${q.giver.name} to try again.`:q?(ride.objectiveText??` ${ride.pickingUp?'Collect':'Deliver to'} ${ride.pickingUp?q.pickup.name:q.target.name}`):pending?'Quest available · Accept when you are ready.':ride.nextIndex>=ride.entries.length?'All deliveries complete. Enjoy the rest of your ride.':`Ride to ${ride.entries[ride.nextIndex].quest.giver.name} · Look for the gold !`;
    const time=this.el('quest-clock');time.hidden=!q?.timed||ride.failed;
    if(!time.hidden){const remaining=Math.max(0,ride.budget.seconds-ride.elapsed);time.textContent=`${ride.inTransit||ride.offMap?'Timer paused':'Time remaining'} ${clock(remaining)}`;time.classList.toggle('quest-urgent',remaining<=30);}
  }
  open(event){
    clearTimeout(this.timer);this.mode=event.type;
    const {quest}=event.entry,{budget,reward}=event,failed=event.type==='failed',complete=event.type==='complete',offered=event.type==='offered';
    this.el('quest-window').hidden=false;
    this.el('quest-npc').textContent=complete?quest.target.name:quest.giver.name;
    this.el('quest-window-title').textContent=quest.title;
    this.el('quest-window-state').textContent=failed?'Quest Failed':complete?'Quest Complete':offered?'Quest Available':'Quest Accepted';
    this.el('quest-seal').textContent=failed?'!':complete?'?':'!';
    this.el('quest-description').textContent=failed?'The delivery window has passed. No experience was awarded. You can return to the quest giver and make a fresh attempt.':complete?quest.kind==='catch'?'The runaway rabbit is safe, and your report has reached the watch.':quest.kind==='escort'?'The mounted courier has arrived safely. Thank you for riding with her.':'Your delivery arrived safely. Your help will be remembered.':quest.description??quest.briefing;
    this.el('quest-window-objective').textContent=quest.briefing;
    this.el('quest-route-detail').textContent=`${(budget.distance/1000).toFixed(2)} km · ${Math.round(budget.ascent)} m climbing`;
    this.el('quest-time-detail').textContent=quest.timed?`Time limit: ${clock(budget.seconds)} · ${budget.hasFtp?`65% of your FTP (${Math.round(budget.watts)} W)`:'150 W estimated effort (FTP not set)'}. Pauses stop the clock.`:'Take your time. This quest has no deadline.';
    this.el('quest-reward').textContent=failed?'No experience awarded':`${reward.toLocaleString()} experience${quest.timed?' · timed reward included':''}`;
    const index=this.ride?.entries?.indexOf(event.entry)??-1,next=this.ride?.entries?.[index+1];
    const journey=quest.storyline??(quest.mapId===0?'Eastern Kingdoms relay':'Kalimdor relay');
    this.el('quest-next').textContent=index<0?'':complete
      ?next?'Next quest: '+next.quest.title+' · Accept when you are ready.':event.entry.blockedNext?'Journey ends here for now. The road to '+event.entry.blockedNext.target.name+' is not connected.':'You have reached the last stop on this journey.'
      :journey+' · Quest '+(index+1)+' of '+this.ride.entries.length+(next?' · Next quest giver: '+next.quest.giver.name+'.':'.');
    this.el('quest-retry').hidden=!failed;
    this.el('quest-accept').hidden=!offered;
    this.el('quest-continue').textContent=complete?'Continue':failed?'Close':offered?'Not now':'Close';
    if(!failed&&!offered)this.timer=setTimeout(()=>this.close(),complete?10000:16000);
  }
  close(){clearTimeout(this.timer);this.el('quest-window').hidden=true;}
  dispose(){this.close();clearTimeout(this.levelTimer);clearTimeout(this.gainTimer);this.el('quest-xp-gain').classList.remove('xp-earned');this.el('quest-level-up').hidden=true;this.el('quest-tracker').hidden=true;this.ride=null;this.lastEvent=null;}
}
