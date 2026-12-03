/* Original layered sound design. No context, voices or music are started until opt-in. */
window.GameAudio=(()=>{
  'use strict';
  const towerNames=['gun','grenade','mud','laser','flak','flame','arrows','zapper','poison','rocket'];
  const deathProfiles={
    grunt:['voice',.65,155,55,[550,1250,2300]],
    armour:['armour',.85,105,36,[380,980,1850]],
    runner:['chitter',.45,510,160,[1100,2400,3900]],
    broodmother:['brood',1.3,85,29,[320,750,1550]],
    boss:['cyclops',1.6,92,24,[230,570,1200]],
    wizard:['ward',1.2,210,65,[800,1650,2900]],
    executive:['executive',1.05,120,40,[300,850,1700]],
    spiderling:['tiny',.28,640,260,[1400,2900,4200]],
    hoverbike:['bike',1.0,980,85],rollerball:['roller',1.05,360,40],
    cruiser:['cruiser',1.15,480,42],apc:['apc',1.3,220,32],
    tank:['tank',1.5,145,24],controlcentre:['control',1.65,620,35],
    leviathan:['leviathan',2.4,180,15],helicopter:['helicopter',1.35,760,60],
    eggwing:['eggwing',.95,410,90,[700,1800,3100]],air:['ufo',1.2,1450,65],
    fighter:['fighter',1.2,2300,100],balloon:['balloon',1.8,165,40],
    skystation:['station',1.9,880,42],sovereign:['sovereign',2.5,220,18]
  };
  const state={effects:false,music:false,effectsVolume:.65,musicVolume:.18,scene:'loading',paused:false,hidden:!!document.hidden};
  let effectsRequest=0,musicRequest=0;
  let context=null,effectsBus=null,previewBus=null,musicBus=null,compressor=null,musicBank=null;
  const buffers=new Map(),voices=new Set(),listeners=new Set();
  const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
  const rng=seed=>()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
  class SoundSample{
    constructor(duration,seed,rate){this.rate=rate;this.data=new Float32Array(Math.ceil(duration*rate));this.random=rng(seed||1);}
    noise(at,len,amp,low=6000,high=40,fall=4,attack=.002,flutter=0){
      const r=this.rate,start=Math.floor(at*r),n=Math.floor(len*r),lp=1-Math.exp(-2*Math.PI*Math.min(low,r*.44)/r),hp=1-Math.exp(-2*Math.PI*high/r);let a=0,b=0;
      for(let i=0;i<n&&start+i<this.data.length;i++){const t=i/r,u=i/n;a+=lp*((this.random()*2-1)-a);b+=hp*(a-b);const env=Math.min(1,t/attack)*Math.exp(-fall*u)*Math.sqrt(1-u)*(flutter?(.6+.4*Math.sin(t*flutter*Math.PI*2)):1);this.data[start+i]+=(a-b)*env*amp;}
    }
    tone(at,len,amp,from,to=from,rough=0,fall=5,attack=.003){
      const r=this.rate,start=Math.floor(at*r),n=Math.floor(len*r);let phase=0;
      for(let i=0;i<n&&start+i<this.data.length;i++){const t=i/r,u=i/n;phase+=Math.PI*2*from*Math.pow(to/from,u)/r;const x=Math.sin(phase)+rough*(.3*Math.sin(phase*2.013)+.16*Math.sin(phase*3.71));this.data[start+i]+=x*amp*Math.min(1,t/attack)*Math.exp(-fall*u)*(1-u);}
    }
    metal(at,len,amp,base){for(const [i,m]of [1,1.47,2.13,2.89,4.03,5.47].entries())this.tone(at+i*.001,len*(1-i*.09),amp/(i+2),base*m,base*m*.83,.3,7);this.noise(at,len*.28,amp*.6,8500,1600,6);}
    voice(at,len,amp,from,to,formants,rasp=.35){
      const r=this.rate,start=Math.floor(at*r),n=Math.floor(len*r),filters=formants.map(f=>{const w=Math.PI*2*f/r,a=Math.sin(w)/9;return {b:a/(1+a),a1:-2*Math.cos(w)/(1+a),a2:(1-a)/(1+a),x1:0,x2:0,y1:0,y2:0};});let phase=0;
      for(let i=0;i<n&&start+i<this.data.length;i++){
        const t=i/r,u=i/n;phase+=Math.PI*2*from*Math.pow(to/from,u)*(1+.028*Math.sin(t*33))/r;
        const x=.5*Math.sin(phase)+.28*Math.sin(phase*2)+.18*Math.sin(phase*3)+rasp*(this.random()*2-1);let y=0;
        for(const f of filters){const z=f.b*x-f.b*f.x2-f.a1*f.y1-f.a2*f.y2;f.x2=f.x1;f.x1=x;f.y2=f.y1;f.y1=z;y+=z;}
        const env=Math.pow(Math.sin(Math.PI*u),.65)*Math.exp(-1.5*u);this.data[start+i]+=(y*5+.13*Math.sin(phase*.5))*env*amp;
      }
    }
    blast(at,weight=1){this.noise(at,.6+weight*.15,.85*weight,1800,22,5);this.noise(at,.045,.8,9000,600,7);this.tone(at,.4+weight*.12,.7*weight,95-weight*12,28,.6,5);for(let i=0;i<4;i++)this.metal(at+.07+i*.09,.12,.12*weight,700+i*230);}
    finish(){
      let previous=0,filtered=0,peak=0;
      for(let i=0;i<this.data.length;i++){const x=this.data[i];filtered=x-previous+.995*filtered;previous=x;const fade=Math.min(1,i/(this.rate*.001),(this.data.length-1-i)/(this.rate*.012));this.data[i]=filtered*Math.max(0,fade);peak=Math.max(peak,Math.abs(this.data[i]));}
      const gain=peak>0?.8/peak:0;for(let i=0;i<this.data.length;i++)this.data[i]*=gain;return this.data;
    }
  }
  function renderCue(key,rate=22050){
    const [group,id]=key.split(':'),profile=deathProfiles[id];
    const durations={gun:.32,grenade:.4,mud:.5,laser:.3,flak:.35,flame:.42,arrows:.3,zapper:.5,poison:.6,rocket:.8};
    const duration=group==='death'?profile?.[1]:group==='tower'?durations[id]:group==='impact'?({grenade:1,mud:.35,flak:.9,poison:.6,rocket:1.3}[id]):null;
    if(!duration)throw new Error('Unknown audio cue: '+key);
    const s=new SoundSample(duration,hash(key),rate);
    if(group==='tower'){
      switch(id){
        case 'gun':s.noise(0,.018,1.3,9500,1000,7);s.noise(.008,.11,.8,3200,160,6);s.tone(0,.15,.45,155,65,.7);s.noise(.035,.08,.18,2600,300,7);s.metal(.08,.09,.07,1300);break;
        case 'grenade':s.tone(0,.24,.9,125,43,.7);s.noise(0,.16,.65,1500,55,5);s.noise(.02,.14,.3,4300,700,4);s.metal(.13,.1,.12,750);break;
        case 'mud':s.tone(0,.11,.55,170,48,.8);s.noise(0,.13,.6,1300,70,3);for(let i=0;i<5;i++){s.tone(.045+i*.045,.09,.25,250-i*27,65,.4);s.noise(.04+i*.04,.04,.22,1800,160,3);}break;
        case 'laser':s.noise(0,.05,.7,8500,1800,6);s.tone(0,.18,.35,1900,530,.9,7);s.noise(.01,.22,.4,4100,950,6, .001,120);s.tone(.018,.17,.2,320,125,.6,6);break;
        case 'flak':s.noise(0,.025,1.1,8500,500,6);s.tone(0,.19,.9,115,42,.8);s.noise(.01,.17,.8,2400,80,5);s.metal(.045,.17,.25,620);break;
        case 'flame':s.noise(0,.4,.95,2300,70,1.4,.025,28);s.noise(0,.32,.5,6000,1400,1,.018);s.tone(0,.36,.13,62,45,.8,1.5,.02);for(let i=0;i<7;i++)s.noise(.03+i*.04,.025,.2,5000,900,5);break;
        case 'arrows':for(const [i,m]of [1,2.74,5.4].entries())s.tone(0,.17,.5/(i+1),190*m,160*m,.15,9);s.noise(.015,.18,.3,7700,2600,2,.01);s.metal(.005,.04,.12,1700);break;
        case 'zapper':s.noise(0,.05,.8,9500,1500,6);s.noise(0,.35,.75,5200,220,2,.002,95);for(let i=0;i<6;i++){s.noise(i*.045,.035,.45,8500,900,6);s.tone(i*.04,.055,.15,1100+i*170,250,.6,7);}break;
        case 'poison':s.noise(0,.33,.7,6500,1800,1.5,.012,43);s.noise(.08,.45,.38,3400,1000,3);for(let i=0;i<4;i++)s.tone(.1+i*.08,.08,.15,350-i*32,90,.3,7);break;
        case 'rocket':s.noise(0,.035,.9,8000,400,6);s.tone(0,.24,.8,135,45,.7);s.noise(.03,.66,.9,3400,90,2,.035,16);s.noise(.03,.5,.3,8000,2400,2,.025);break;
      }
    }else if(group==='impact'){
      if(id==='mud'){s.noise(0,.2,.8,1500,55,3);for(let i=0;i<4;i++)s.tone(i*.025,.09,.3,260-i*35,52,.5,7);}
      else if(id==='poison'){s.noise(0,.5,.7,6500,1000,2,.003,55);s.tone(0,.12,.2,240,65,.7);}
      else if(id==='flak'){s.blast(0,.55);s.noise(.03,.6,.25,3000,300,4);}
      else s.blast(0,id==='rocket'?1.2:.85);
    }else{
      const [kind,,from,to,formants]=profile;
      if(formants)s.voice(.005,duration*.82,.7,from,to,formants,kind==='ward'?.6:.38);
      switch(kind){
        case 'voice':s.noise(.04,.43,.22,2600,250,2,.015);s.noise(.3,.15,.2,750,45,5);break;
        case 'armour':s.metal(.05,.35,.4,530);s.noise(.35,.3,.35,1300,70,5);break;
        case 'chitter':for(let i=0;i<4;i++){s.noise(i*.065,.055,.65,7000,900,5);s.tone(i*.065,.045,.18,850-i*90,180,.5,8);}break;
        case 'tiny':s.noise(0,.08,.7,6000,1800,7);s.tone(.04,.12,.15,1450,460,.6,7);break;
        case 'brood':s.noise(0,.7,.5,2100,90,2,.01,32);for(let i=0;i<6;i++)s.metal(.05+i*.11,.08,.12,1100+i*170);s.tone(.12,.7,.35,58,25,.8,3);break;
        case 'cyclops':s.tone(.02,1.1,.5,58,23,.8,3,.03);s.noise(.2,.8,.35,1200,30,2,.04);s.noise(.85,.4,.45,700,25,5);break;
        case 'ward':s.noise(.1,.8,.3,5600,900,2,.04,75);for(let i=0;i<5;i++)s.tone(.1+i*.1,.22,.12,1800+i*330,250,.4,5);break;
        case 'executive':s.metal(.22,.28,.2,390);s.noise(.55,.25,.45,1100,45,5);s.tone(.56,.2,.3,95,36,.6);break;
        case 'bike':s.tone(0,.72,.6,from,to,.9,2,.01);s.metal(.1,.38,.35,680);s.blast(.28,.45);break;
        case 'roller':s.metal(0,.8,.7,from);for(let i=0;i<7;i++)s.noise(.045+i*.07,.035,.35,7500,1800,6);s.tone(.06,.7,.35,110,30,.9,3);break;
        case 'cruiser':s.blast(.03,.7);for(let i=0;i<8;i++)s.noise(.06+i*.05,.07,.35,9500,4000,5);s.tone(.03,.6,.35,from,to,.7,4);break;
        case 'apc':s.metal(0,.6,.75,from);s.blast(.17,.9);s.noise(.45,.6,.4,2700,90,4);break;
        case 'tank':s.blast(.01,1.1);s.metal(.12,.6,.7,310);s.tone(.05,1,.55,from,to,.8,4);break;
        case 'control':s.noise(0,.7,.45,5000,400,2,.004,115);s.tone(0,.6,.35,from,to,.9,4);s.blast(.15,.75);s.blast(.52,.6);break;
        case 'leviathan':s.tone(0,1.6,.5,from,to,1,3);s.blast(.06,1.2);s.blast(.55,.9);s.blast(1.02,.7);s.metal(.3,1.25,.6,240);break;
        case 'helicopter':s.tone(0,.72,.5,from,to,.8,3);for(let i=0;i<10;i++)s.noise(i*.055,.04,.45*(1-i*.06),1700,60,6);s.blast(.35,.7);s.metal(.5,.45,.25,490);break;
        case 'eggwing':for(let i=0;i<6;i++)s.noise(.02+i*.075,.06,.35,4500,500,3);s.noise(.36,.4,.3,1200,100,3);break;
        case 'ufo':s.tone(0,.65,.55,from,to,1,2);s.noise(.05,.8,.5,5000,200,2,.01,70);s.tone(.3,.55,.7,85,21,.7,4);break;
        case 'fighter':s.tone(0,.5,.45,from,to,.9,4);s.noise(0,.42,.6,8000,1600,2);s.blast(.22,.85);s.metal(.35,.35,.2,1200);break;
        case 'balloon':s.noise(0,1.65,.8,3100,180,1,.015,18);s.metal(.2,.6,.3,165);s.tone(.06,.8,.2,from,to,.7,3);break;
        case 'station':s.tone(0,1.2,.4,from,to,1,3);s.noise(0,.8,.5,4600,800,2,.02,65);s.blast(.2,.9);s.blast(.75,.65);s.metal(.4,.8,.35,420);break;
        case 'sovereign':s.tone(0,1.9,.6,from,to,.9,2,.03);for(let i=0;i<5;i++)s.tone(.03+i*.12,1.3,.18,480+i*180,45+i*17,.5,3,.03);s.noise(.05,1.6,.6,6000,75,2,.05,45);s.blast(.9,1);break;
      }
    }
    return {samples:s.finish(),sampleRate:rate,duration};
  }
  const emit=()=>{for(const fn of listeners)fn({...state,musicActive:!!musicBank});};
  const ramp=(param,value,seconds=.035)=>{const now=context.currentTime;param.cancelScheduledValues(now);param.setValueAtTime(param.value,now);param.linearRampToValueAtTime(value,now+seconds);};
  function updateGains(){if(!context)return;ramp(effectsBus.gain,state.effects&&!state.paused&&!state.hidden?state.effectsVolume*.52:0);ramp(previewBus.gain,state.effects&&!state.hidden?state.effectsVolume*.52:0);ramp(musicBus.gain,state.music&&!state.hidden&&state.scene==='menu'?state.musicVolume:0,.5);}
  async function ensureContext(){
    if(!context){
      const AudioContext=window.AudioContext||window.webkitAudioContext;if(!AudioContext)return false;
      try{
        context=new AudioContext();compressor=context.createDynamicsCompressor();compressor.threshold.value=-16;compressor.knee.value=18;compressor.ratio.value=8;compressor.attack.value=.003;compressor.release.value=.22;compressor.connect(context.destination);
        effectsBus=context.createGain();previewBus=context.createGain();musicBus=context.createGain();for(const bus of [effectsBus,previewBus,musicBus]){bus.gain.value=0;bus.connect(compressor);}
      }catch{context=null;return false;}
    }
    try{await context.resume();updateGains();return context.state!=='closed'&&context.state!=='suspended';}catch{return false;}
  }
  function stopEffects(){for(const v of [...voices]){try{v.source.stop(context.currentTime+.025);}catch{}v.gain.disconnect();v.pan?.disconnect();voices.delete(v);}}
  function play(key,x=500,preview=false){
    if(!state.effects||!context||state.hidden||state.effectsVolume<=0||!preview&&(state.scene!=='battle'||state.paused))return false;
    if(!buffers.has(key)){const cue=renderCue(key),buffer=context.createBuffer(1,cue.samples.length,cue.sampleRate);buffer.getChannelData(0).set(cue.samples);buffers.set(key,buffer);}
    if(voices.size>=40){const oldest=voices.values().next().value;try{oldest.source.stop();}catch{}oldest.gain.disconnect();oldest.pan?.disconnect();voices.delete(oldest);}
    const source=context.createBufferSource(),gain=context.createGain(),pan=context.createStereoPanner?.();source.buffer=buffers.get(key);source.playbackRate.value=.96+Math.random()*.08;
    gain.gain.value=(key==='death:spiderling'?.27:key.startsWith('death:')?.55:.42)/Math.sqrt(Math.max(1,voices.size/5));source.connect(gain);const bus=preview?previewBus:effectsBus;
    if(pan){pan.pan.value=Math.max(-.4,Math.min(.4,(x/1000-.5)*.7));gain.connect(pan);pan.connect(bus);}else gain.connect(bus);
    const voice={source,gain,pan};voices.add(voice);source.onended=()=>{gain.disconnect();pan?.disconnect();voices.delete(voice);};source.start();return true;
  }
  function stopMusic(){
    if(!musicBank)return;const bank=musicBank;musicBank=null;clearInterval(bank.timer);ramp(bank.output.gain,0,.35);for(const oscillator of bank.oscillators)try{oscillator.stop(context.currentTime+.4);}catch{}
    setTimeout(()=>{for(const node of bank.nodes)try{node.disconnect();}catch{}},450);
  }
  function startMusic(){
    if(musicBank||!context||!state.music||state.hidden||state.scene!=='menu')return;
    const output=context.createGain(),filter=context.createBiquadFilter(),delay=context.createDelay(2),echo=context.createGain();output.gain.value=0;output.connect(musicBus);filter.type='lowpass';filter.frequency.value=700;filter.Q.value=.5;filter.connect(output);filter.connect(delay);delay.delayTime.value=.62;delay.connect(echo);echo.gain.value=.22;echo.connect(delay);echo.connect(output);
    const chords=[[48,55,58,62],[44,51,55,58],[41,48,55,60],[43,50,55,60]],oscillators=[],nodes=[output,filter,delay,echo],pairs=[];
    for(let voice=0;voice<4;voice++){
      const pair=[];for(const [wave,level,detune]of [['sine',.055,-3],['triangle',.012,4]]){
        const osc=context.createOscillator(),gain=context.createGain();osc.type=wave;osc.detune.value=detune;osc.frequency.value=440*Math.pow(2,(chords[0][voice]-69)/12);gain.gain.value=level;osc.connect(gain);gain.connect(filter);osc.start();oscillators.push(osc);nodes.push(osc,gain);pair.push(osc);
      }pairs.push(pair);
    }
    const bank={output,oscillators,nodes,timer:null,step:0};musicBank=bank;ramp(output.gain,1,2.5);
    // A sparse original ambient progression, with quiet star-like overtones and no percussion.
    bank.timer=setInterval(()=>{
      if(musicBank!==bank)return;bank.step++;const now=context.currentTime;
      if(bank.step%4===0){const chord=chords[Math.floor(bank.step/4)%chords.length];pairs.forEach((pair,i)=>pair.forEach(osc=>{osc.frequency.cancelScheduledValues(now);osc.frequency.setValueAtTime(osc.frequency.value,now);osc.frequency.exponentialRampToValueAtTime(440*Math.pow(2,(chord[i]-69)/12),now+2.2);}));}
      const bell=context.createOscillator(),gain=context.createGain();bell.type='sine';bell.frequency.value=440*Math.pow(2,([74,79,81,86,79,77,81,74][bank.step%8]-69)/12);gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(.018,now+.08);gain.gain.exponentialRampToValueAtTime(.0001,now+2.4);bell.connect(gain);gain.connect(output);bell.start();bell.stop(now+2.5);bell.onended=()=>{bell.disconnect();gain.disconnect();};
    },2500);
  }
  function refresh(){updateGains();if(state.music&&!state.hidden&&state.scene==='menu')startMusic();else stopMusic();emit();}
  return {
    towerNames,deathNames:Object.keys(deathProfiles),renderCue,
    getState:()=>({...state,musicActive:!!musicBank,contextStarted:!!context}),
    subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},
    async setEffects(value){const request=++effectsRequest;if(value&&!await ensureContext()){if(request===effectsRequest){state.effects=false;emit();}return false;}if(request!==effectsRequest)return false;state.effects=!!value;if(!value)stopEffects();refresh();return true;},
    async setMusic(value){const request=++musicRequest;if(value&&!await ensureContext()){if(request===musicRequest){state.music=false;emit();}return false;}if(request!==musicRequest)return false;state.music=!!value;refresh();return true;},
    setEffectsVolume(value){state.effectsVolume=Math.max(0,Math.min(1,Number(value)||0));refresh();},
    setMusicVolume(value){state.musicVolume=Math.max(0,Math.min(1,Number(value)||0));refresh();},
    setScene(scene){if(scene===state.scene)return;state.scene=scene;state.paused=false;stopEffects();refresh();},
    setPaused(value){if(state.paused===!!value)return;state.paused=!!value;if(value)stopEffects();refresh();},
    setHidden(value){state.hidden=!!value;if(value)stopEffects();refresh();},
    muteAll(){effectsRequest++;musicRequest++;state.effects=false;state.music=false;stopEffects();refresh();},
    tower(type,x){return towerNames[type]?play('tower:'+towerNames[type],x):false;},
    death(kind,x){return deathProfiles[kind]?play('death:'+kind,x):false;},
    impact(type,x){return [1,2,4,8,9].includes(type)?play('impact:'+towerNames[type],x):false;},
    preview(key='tower:gun'){return play(key,500,true);}
  };
})();
