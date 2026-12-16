/* All file imports live only in this window. Only the private server build can refresh. */
"use strict";
const Cabin = (() => {
  const $ = id => document.getElementById(id);
  const settings = JSON.parse($("settings").textContent);
  /* optional-wrist-view */
  if(settings.exhibit){
    document.body.classList.add("exhibit");
    document.querySelector(".brand span").textContent="TROMSØ  ·  模拟数据";
    $("files").lastChild.textContent="角色";
    const input=new URLSearchParams(location.search);
    if(input.get("portfolio")==="1"){
      const back=document.createElement("a");
      back.id="return-to-project";back.className="glass";back.href="./index.html"+(input.get("lang")==="en"?"?lang=en":"");
      back.textContent=input.get("lang")==="en"?"Exit demo":"返回作品页";
      $("game").append(back);
    }
  }
  const names = settings.names || ["小北","阿澄","橘子"];
  const iconShapes = {
    book:'<path d="M4 3h4v18H4zm5 0h4v18H9zm6 2 3-1 4 15-3 1zM4 7h9M4 17h9"/>',
    plane:'<path d="m3 4 3-1 6 5 7-5q3-1 2 2l-5 7 5 6-1 3-8-5-5 4v2l-5-5h2l4-5Z"/>',
    globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
    orb:'<path d="M12 3Q12 12 3 12 12 12 12 21 12 12 21 12 12 12 12 3ZM4 3v4M2 5h4m12 12v4m-2-2h4"/>',
    home:'<path d="m3 11 9-8 9 8M5 10v10h14V10M10 20v-6h4v6"/>',
    bay:'<path d="M2 15 10 4l5 7 3-4 4 8M7 9l3 1 2-2M2 18q2-2 5 0t5 0 5 0 5 0M4 21h14"/>',
    heart:'<path d="M4.3 12a5.5 5.5 0 1 1 7.7-7.2A5.5 5.5 0 1 1 20 12M6.5 15.8 12 21l5.5-5.2M2 12h6l2-4 4 8 2-4h6"/>',
    data:'<rect x="5" y="3" width="15" height="18" rx="3"/><path d="M3 8h4M3 16h4M11 9h5M11 13h4"/>',
    watch:'<rect x="5" y="5" width="14" height="14" rx="5"/><path d="M8 5V2h8v3m0 14v3H8v-3m4-11v4l2 1"/>',
    paw:'<ellipse cx="5" cy="10" rx="2" ry="2.7"/><ellipse cx="10" cy="5" rx="1.8" ry="2.5"/><ellipse cx="16" cy="6" rx="1.8" ry="2.5"/><ellipse cx="20" cy="11" rx="1.8" ry="2.7"/><path d="M6 17q6-12 12 0 2 6-4 4-2-1-4 0-6 2-4-4Z"/>',
    star:'<path d="m12 2 3.1 6.5 7 .9-5.1 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5.1-5 7-.9Z"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
    moon:'<path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/>',
    silent:'<path d="M11 4 6 9H3v6h3l5 5ZM16 10l5 5m0-5-5 5"/>',
    sound:'<path d="M11 4 6 9H3v6h3l5 5ZM15 8q4 4 0 8M18 5q7 7 0 14"/>',
    expand:'<path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/>',
    shrink:'<path d="M10 4v6H4m10-6v6h6m-6 10v-6h6m-10 6v-6H4"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    help:'<circle cx="12" cy="12" r="9"/><path d="M9.3 9a2.8 2.8 0 1 1 4 2.6Q12 12 12 14m0 3v.1"/>',
    prev:'<path d="m15 6-6 6 6 6"/>',next:'<path d="m9 6 6 6-6 6"/>',
    steps:'<path d="M3 9Q3 1 8 3q4 2 2 9H4ZM4 15h6v2a3 3 0 0 1-6 0ZM14 12q-2-8 3-8t3 10h-6Zm0 5h5v2a2.5 2.5 0 0 1-5 0Z"/>',
    pulse:'<path d="M2 12h5l3-9 4 18 3-9h5"/>',
    run:'<circle cx="15" cy="4" r="2"/><path d="m6 10 2-3 6 2 2 4 5-1M13 9l-3 6 5 2 2 5M10 15l-3 4H2"/>',
    refresh:'<path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6"/>',
    file:'<path d="M4 15v5h16v-5M12 16V4M7 9l5-5 5 5"/>',
    hand:'<path d="M8 12V4a2 2 0 0 1 4 0v6-3a2 2 0 0 1 4 0v4-2a2 2 0 0 1 4 0v7a6 6 0 0 1-6 6h-2q-4 0-6-4l-3-5a2 2 0 0 1 3-2l2 2"/>'
  };
  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("viewBox","0 0 24 24"); svg.setAttribute("aria-hidden","true");
    svg.classList.add("icon");
    svg.innerHTML = iconShapes[name]; // fixed paths only
    return svg;
  }
  function node(tag,cls,text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text!==undefined) n.textContent = text;
    return n;
  }
  function btn(text,action,shape,cls) {
    const el=node("button",cls,text);
    if (shape) el.prepend(icon(shape));
    el.onclick=action;
    return el;
  }
  document.querySelectorAll("[data-icon]").forEach(el=>el.prepend(icon(el.dataset.icon)));
  function tool(id,shape,label) {
    const b=$(id); b.replaceChildren(icon(shape)); b.title=label; b.setAttribute("aria-label",label);
  }
  let timer;
  function say(text,ms=3000) {
    clearTimeout(timer); $("message").textContent=text; $("message").hidden=false;
    timer=setTimeout(()=>$("message").hidden=true,ms);
  }
  let sound=null, ambient=null, beat=0;
  function chime(pitches=[523,659,784]) {
    if (!sound||sound.state!=="running") return;
    pitches.forEach((pitch,i)=>{
      const start=sound.currentTime+i*.135;
      const voice=sound.createOscillator(), gain=sound.createGain();
      voice.type="sine"; voice.frequency.value=pitch;
      gain.gain.setValueAtTime(0,start);
      gain.gain.linearRampToValueAtTime(.047,start+.025);
      gain.gain.exponentialRampToValueAtTime(.0001,start+1.85);
      voice.connect(gain).connect(sound.destination);
      voice.start(start);voice.stop(start+2);
    });
  }
  $("audio").onclick=async()=>{
    try {
      if(!sound) sound=new (window.AudioContext||window.webkitAudioContext)();
      if(ambient!==null){
        clearInterval(ambient);ambient=null;
        await sound.suspend();tool("audio","silent","开启音乐");
      }else{
        await sound.resume(); tool("audio","sound","静音");
        const chords=[[196,293.66,440,493.88],[164.81,246.94,329.63],[130.81,196,329.63,392],[146.83,220,293.66]];
        const play=()=>{if(!document.hidden)chime(chords[beat++%chords.length])};
        play();ambient=setInterval(play,3300);
      }
    }catch{say("当前设备无法播放声音。")}
  };
  if (!document.fullscreenEnabled) $("expand").hidden=true;
  $("expand").onclick=async()=>{
    try {if(document.fullscreenElement) await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
    catch {say("浏览器未开放全屏。可尝试添加到主屏幕。")}
  };
  document.addEventListener("fullscreenchange",()=>document.fullscreenElement?tool("expand","shrink","退出全屏"):tool("expand","expand","全屏"));

  const panel=$("panel"), content=$("content");
  let projection=null;
  panel.addEventListener("close",()=>{if(!panel.open)projection=null});
  function openPanel(id,heading,subtitle) {
    projection=null;
    const changed=panel.dataset.view!==id;
    panel.dataset.view=id; $("heading").textContent=heading; $("kicker").textContent=subtitle;
    content.replaceChildren();
    if(changed) content.scrollTop=0;
    if(!panel.open)panel.showModal();
  }
  $("close").onclick=()=>panel.close();
  panel.addEventListener("click",e=>{
    if(e.target!==panel)return;
    const b=panel.getBoundingClientRect();
    if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom){
      if(!Cabin.terminal?.pointer?.(e.clientX,e.clientY))panel.close();
    }
  });
  const pad=n=>String(n).padStart(2,"0");
  const offset=(day,n)=>new Date(Date.parse(day+"T00:00:00Z")+86400000*n).toISOString().slice(0,10);
  const actual=v=>typeof v==="number" && Number.isFinite(v) && v>=0;
  const calendarDay=s=>typeof s==="string" && /^\d{4}-\d\d-\d\d$/.test(s) &&
    s>="1901-01-01"&&s<="2200-12-31"&&Number.isFinite(Date.parse(s))&&offset(s,0)===s;
  const fmtDay=s=>s.slice(5).replace("-","/");
  const clock=s=>typeof s==="string"&&/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d/.test(s)?s.slice(11,16):"";
  function hm(min) {
    const m=Math.round(min);return m<60?m+"分":Math.floor(m/60)+"时"+pad(m%60)+"分";
  }
  function demo(i) {
    const result={daily:[],sleep:[],activities:[],coverage:{activities:[]}};
    const last=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
    for(let n=0;n<21;n++){
      const date=offset(last,n-21), j=(n+3*i)%7;
      const mins=[427,478,405,448,384,497,463][j]+i*6-Math.floor(n/7)*4+8;
      const startHH=22+(n%3),startMM=(n*19+7)%60;
      const sinceMidnight=startHH*60+startMM+mins+13-1440;
      const start=(startHH<24?offset(date,-1):date)+" "+pad(startHH%24)+":"+pad(startMM);
      const end=date+" "+pad(Math.floor(sinceMidnight/60))+":"+pad(sinceMidnight%60);
      const deep=Math.round(mins*.16),rem=Math.round(mins*.21);
      result.sleep.push({date,start,end,total_min:mins,deep_min:deep,rem_min:rem,light_min:mins-deep-rem,awake_min:13,score:[82,87,75,84,68,92,89][j]});
      result.daily.push({date,steps:[7645,8931,5372,11060,6250,9321,8420][j]+13*n,
        resting_hr:[57,55,59,58,62,55,56][j]+i*4,stress_avg:[25,18,31,26,35,20,22][j],min_hr:49+i*4,max_hr:[146,121,99,159,123,164,141][j]});
      if([0,3,5,6].includes(j)){
        const run=j===3||j===5;
        result.activities.push({type:run?"running":j===0?"strength_training":"walking",start_local:date+" "+(j===6?"16:20":"18:40"),
          duration_sec:run?1956:2280,distance_m:run?5100:j===6?3200:null,avg_hr:run?143:105,max_hr:run?158:133});
      }
      result.coverage.activities.push(date);
    }
    return result;
  }
  function readArchive(d) {
    // Deliberate whitelist. No ID, route, raw samples, tokens or profile fields.
    if(!d||!["sleep","daily","activities"].some(k=>Array.isArray(d[k])))throw Error("format");
    const map=new Map();
    function at(day) {
      if(!map.has(day))map.set(day,{day,activities:[]});
      return map.get(day);
    }
    for(const [kind,keys] of [["daily",["steps","resting_hr","min_hr","max_hr","stress_avg"]],["sleep",["total_min","deep_min","light_min","rem_min","awake_min","score"]]]){
      for(const row of d[kind]||[]){
        if(!calendarDay(row?.date))continue;
        const values=keys.filter(key=>actual(row[key]) && !(row[key]===0&&["resting_hr","min_hr","max_hr","total_min"].includes(key)));
        if(!values.length)continue;
        const rec=at(row.date);
        for(const key of values) rec[key]=row[key];
        if(kind==="sleep"){
          rec.start=clock(row.start);rec.end=clock(row.end);
          rec.startAt=rec.start&&calendarDay(row.start.slice(0,10))?row.start.slice(0,16):undefined;
          rec.endAt=rec.end&&calendarDay(row.end.slice(0,10))?row.end.slice(0,16):undefined;
        }
      }
    }
    for(const row of d.activities||[]){
      const day=typeof row?.start_local==="string"?row.start_local.slice(0,10):"";
      if(!calendarDay(day))continue;
      const manual=row.manual_activity;
      const estimate=row.correction?.duration_sec;
      const saved=actual(estimate)&&estimate>0&&estimate<=row.duration_sec?estimate:null;
      const raw=row.duration_sec;
      const secs=actual(manual?.duration_sec)?manual.duration_sec:(saved??raw);
      const meters=actual(manual?.distance_m)?manual.distance_m:row.distance_m;
      const type=typeof row.type==="string"?row.type.slice(0,56):"";
      const rec={type,time:clock(row.start_local),manual:!!manual,corrected:saved!==null,raw:actual(raw)?raw:null};
      for (const [key,value] of Object.entries({secs,meters,avg:row.avg_hr,max:row.max_hr,kcal:manual?.calories_kcal??row.calories_kcal}))
        if(actual(value))rec[key]=value;
      at(day).activities.push(rec);
    }
    for(const day of d.coverage?.activities||[]) if(map.has(day))map.get(day).complete=true;
    for(const row of d.pending_equipment||[]){
      if(!map.has(row?.date))continue;
      const r=map.get(row.date);
      (r.pending??=[]).push({type:typeof row.type==="string"?row.type.slice(0,56):"",secs:row.duration_sec,meters:row.distance_m});
    }
    const dates=[...map.keys()].sort();
    const latest=dates.at(-1);
    return {map,dates,latest,waiting:calendarDay(d.sleep_pending)?d.sleep_pending:null};
  }
  let active=0,day="",metric="total_min";
  const slots=[0,1].map(i=>{
    const data=settings.mode==="demo"?demo(i):settings.records?.[i];
    const source=settings.mode==="demo"?"模拟数据":settings.mode==="server"&&i===0?"私人服务":data?"离线快照":"未导入";
    return {source,archive:data?readArchive(data):null};
  });
  const originals=slots.slice();
  let request=0;
  async function refresh(){
    // A double-clicked HTML or a hosted demo never runs this branch.
    if(settings.mode!=="server"||!/^https?:$/.test(location.protocol))return;
    const ticket=++request;
    try{
      const res=await fetch("/fjord.json",{cache:"no-store",redirect:"error",mode:"same-origin",credentials:"same-origin"});
      if(!res.ok)throw Error("unavailable");
      const archive=readArchive(await res.json());
      if(ticket!==request)return;
      if(!archive.latest&&originals[0].archive?.latest) throw Error("empty");
      if(slots[0]===originals[0]&&active===0&&day===slots[0].archive?.latest)day="";
      originals[0].archive=archive;
      if(panel.open&&panel.dataset.view==="health"&&active===0&&slots[0]===originals[0])showHealth();
      else if(panel.open&&panel.dataset.view==="files")showFiles();
    }catch{
      if(ticket===request){
        const text="读取私人归档失败，保留当前记录。";
        if(panel.open)content.prepend(node("p","warn",text));else say(text);
      }
    }
  }
  if(settings.mode==="server"){
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()});
  }
  const metrics={
    total_min:["睡眠","moon","#82eadf",hm],steps:["步数","steps","#ffcf85",v=>Math.round(v).toLocaleString("zh-CN")],
    resting_hr:["静息心率","heart","#ffa0ae",v=>Math.round(v)+" bpm"],stress_avg:["平均压力","pulse","#baaaff",v=>String(Math.round(v))]
  };
  const sports={
    treadmill_running:"跑步机",running:"跑步",indoor_running:"室内跑",trail_running:"越野跑",walking:"步行",
    hiking:"徒步",cardio:"有氧训练",strength_training:"力量训练",cycling:"骑行",elliptical:"椭圆机",indoor_cycling:"室内骑行",
    lap_swimming:"泳池游泳",swimming:"游泳",yoga:"瑜伽",other:"其他活动",running_indoor:"室内跑"
  };
  const value=(key,v)=>actual(v)?metrics[key][3](v):"—";
  function activityCard(a){
    const card=node("div","card");
    const title=node("div","split"); title.append(node("strong","",sports[a.type]||a.type||"未分类活动"),node("small","",a.time||"未记开始时间"));
    card.append(title);
    const bits=[];
    if(a.manual)bits.push("器械补录");
    if(a.corrected)bits.push("估算时长");
    if(!a.corrected&&!a.manual&&a.secs>=10800&&/strength|力量/.test(a.type))bits.push("时长偏长，待核对");
    if(actual(a.secs))bits.push(Math.floor(a.secs/60)+"分"+pad(Math.floor(a.secs%60))+"秒");
    if(a.meters>0)bits.push((a.meters/1000).toFixed(2)+" km");
    if(a.secs>0&&a.meters>0&&/(running|walking|跑步|步行)/i.test(a.type)){
      const pace=Math.round(1000*a.secs/a.meters);
      bits.push("计时配速 "+Math.floor(pace/60)+"′"+pad(pace%60)+"″/km");
    }
    if(a.avg>0)bits.push("平均 "+Math.round(a.avg)+" bpm");
    if(a.max>0)bits.push("峰值 "+Math.round(a.max)+" bpm");
    if(actual(a.kcal))bits.push(Math.round(a.kcal)+" kcal");
    if(bits.length)card.append(node("p","datum",bits.join(" · ")));
    if((a.corrected||a.manual)&&actual(a.raw)&&a.raw!==a.secs)card.append(node("small","", "手表原计时 "+hm(a.raw/60)+"，已保留原值"));
    return card;
  }
  function showHealth(index=active,reset=false){
    if(index!==active||reset)day="";
    active=index;
    window.dispatchEvent(new CustomEvent("cabinselect",{detail:active}));
    openPanel("health","健康投影","VITALS   /   生命体征");
    const tabs=node("div","tabs");
    names.slice(0,2).forEach((name,i)=>{
      const b=btn(name,()=>showHealth(i,true),"watch");
      b.setAttribute("aria-pressed",String(active===i));tabs.append(b);
    });
    content.append(tabs);
    const {source,archive}=slots[active];
    const src=node("div","source"+(source==="模拟数据"?" demonstration":""));
    const origin=node("span","",source);
    if(archive?.latest)origin.append(" ",node("time","","最近记录 "+archive.latest));
    src.append(origin);
    if(settings.mode==="server"&&slots[active]===originals[0])
      src.append(btn("刷新",refresh,"refresh"));
    else src.append(btn(settings.exhibit?"切换角色":"管理档案",showFiles,"data"));
    content.append(src);
    if(archive?.waiting)content.append(node("small","warn",fmtDay(archive.waiting)+" 起床的睡眠待补"));
    if(!archive?.latest){
      const info=node("div","card");
      info.append(node("strong","",names[active]+" 还没有可用记录"),node("p","muted","可导入自己的 Watch Assistant 归档。此处不使用其他角色的记录。"),
        btn("导入个人记录",()=>importFile(active),"file","wide primary"));
      content.append(info);return;
    }
    const {map,latest,dates}=archive;
    if(!day||day<dates[0]||day>latest)day=latest;
    /* optional-wrist-action */
    const rec=map.get(day) || {activities:[]};
    const bar=node("div","datebar");
    const move=n=>{day=offset(day,n);showHealth()};
    const prev=btn("",()=>move(-1),"prev"), next=btn("",()=>move(1),"next");
    prev.setAttribute("aria-label","前一天");next.setAttribute("aria-label","后一天");
    prev.disabled=day<=dates[0];next.disabled=day>=latest;
    const stamp=node("input","date-picker");
    stamp.type="date";stamp.min=dates[0];stamp.max=latest;stamp.value=day;
    stamp.setAttribute("aria-label","选择日期");
    stamp.onchange=()=>{
      if(stamp.validity.valid&&calendarDay(stamp.value)){day=stamp.value;showHealth()}
      else stamp.value=day;
    };
    bar.append(prev,stamp,node("strong","","周"+"日一二三四五六"[new Date(day).getUTCDay()]),next);content.append(bar);
    const grid=node("div","metrics");
    for(const [key,[label,shape,color]] of Object.entries(metrics)){
      const item=btn("",()=>{metric=key;showHealth()},null,"metric"+(metric===key?" selected":""));
      item.style.setProperty("--tone",color);item.setAttribute("aria-pressed",String(metric===key));
      const caption=node("span","",label);caption.prepend(icon(shape));
      item.append(caption,node("b","",value(key,rec[key])));
      grid.append(item);
    }
    content.append(grid);
    const indexOfDay=Math.floor((Date.parse(latest)-Date.parse(day))/604800000);
    const end=offset(latest,-7*indexOfDay);
    const week=Array.from({length:7},(_,n)=>offset(end,n-6));
    const observed=week.map(s=>map.get(s)?.[metric]).filter(actual);
    const max=Math.max(...observed,1);
    const avg=observed.length?observed.reduce((a,b)=>a+b,0)/observed.length:null;
    projection={
      name:names[active],source,day,days:week,sleep:value("total_min",rec.total_min),
      steps:value("steps",rec.steps),hr:value("resting_hr",rec.resting_hr),
      label:metrics[metric][0],tone:metrics[metric][2],
      week:week.map(s=>map.get(s)?.[metric]??null),avg:actual(avg)?value(metric,avg):null
    };
    const chart=node("div","card");chart.style.setProperty("--tone",metrics[metric][2]);
    const cap=node("div","split");
    cap.append(node("span","legend",metrics[metric][0]+" · 7 天"),node("small","",observed.length?"均值 "+value(metric,avg)+" · "+observed.length+" 天有效":"暂无有效记录"));
    const columns=node("div","days");
    for (const s of week){
      const val=map.get(s)?.[metric];
      const b=btn("",()=>{day=s;showHealth()});
      const title=s+" "+metrics[metric][0]+" "+value(metric,val);b.title=title;b.setAttribute("aria-label",title);
      b.setAttribute("aria-pressed",String(s===day));b.disabled=s<dates[0];
      const track=node("span","bar");
      if(actual(val)){const fill=node("i");fill.style.height=(val/max*100)+"%";track.append(fill)}
      b.append(track,node("span","",fmtDay(s)));columns.append(b);
    }
    chart.append(cap,columns);content.append(chart);
    const weekNav=node("div","split");
    const back=btn("前一周",()=>{day=offset(day,-7)<dates[0]?dates[0]:offset(day,-7);showHealth()},"prev");
    const today=btn("最近记录",()=>showHealth(active,true)),forth=btn("后一周",()=>move(7),"next");
    back.disabled=week[0]<=dates[0];forth.disabled=indexOfDay===0;today.disabled=day===latest;
    weekNav.append(back,today,forth);weekNav.classList.add("muted");content.append(weekNav);
    const sleepLine=[];
    if(rec.start&&rec.end)sleepLine.push(rec.start+" 入睡，"+rec.end+" 起床");
    if(actual(rec.score))sleepLine.push("评分 "+Math.round(rec.score));
    if(actual(rec.deep_min))sleepLine.push("深睡 "+hm(rec.deep_min));
    if(actual(rec.rem_min))sleepLine.push("REM "+hm(rec.rem_min));
    if(actual(rec.awake_min))sleepLine.push("清醒 "+hm(rec.awake_min));
    if(sleepLine.length){
      content.append(node("h3","","睡眠 · 按起床日"),node("p","muted",sleepLine.join("  ·  ")));
    }
    if(actual(rec.min_hr)&&actual(rec.max_hr))
      content.append(node("p","note","全天心率 "+rec.min_hr+"–"+rec.max_hr+" bpm"));
    const before=dates.filter(s=>s<day&&actual(map.get(s).total_min)).slice(-7);
    if(before.length===7&&actual(rec.total_min)){
      const diff=Math.round(rec.total_min-before.reduce((sum,d)=>sum+map.get(d).total_min,0)/7);
      const note=diff?"本晚睡眠比此前 7 个有效夜晚的平均时长"+(diff>0?"多 ":"少 ")+hm(Math.abs(diff))+"。":"本晚睡眠接近此前 7 个有效夜晚的平均时长。";
      content.append(node("p","note",note));
    }
    const samples=dates.filter(s=>s<day&&actual(map.get(s).steps)).slice(-7).map(s=>map.get(s).steps).sort((a,b)=>a-b);
    if(samples.length===7&&actual(rec.steps)&&rec.steps<samples[3]*.2){
      content.append(node("p","note","当天步数低于此前 7 个有效日中位数（"+samples[3].toLocaleString("zh-CN")+" 步）的 20%。先检查佩戴时长和同步情况。"));
    }
    content.append(node("h3","","当日活动"+(rec.activities.length?" · "+rec.activities.length+" 次":"")));
    if(rec.activities.length)rec.activities.slice().sort((a,b)=>(a.time||"99").localeCompare(b.time||"99")).forEach(a=>content.append(activityCard(a)));
    else content.append(node("p","muted",rec.complete?"当天暂无已记录活动":"活动覆盖未确认"));
    for(const item of rec.pending||[]){
      const info=[sports[item.type]||item.type||"器械"];
      if(actual(item.secs))info.push(Math.floor(item.secs/60)+"分"+pad(Math.floor(item.secs%60))+"秒");
      if(item.meters>0)info.push((item.meters/1000).toFixed(2)+" km");
      content.append(node("p","note warn",info.join(" · ")+"，与手表记录对应关系待核对，未另计。"));
    }
    content.append(node("p","note","点指标切换趋势。横线代表缺测，均值只统计有效日期。手表数据仅供日常观察。"));
  }
  function importFile(index){
    if(settings.exhibit)return;
    const f=node("input"); f.type="file";f.accept=".json,application/json";f.hidden=true;
    const name=names[index];
    const error=text=>{showFiles();content.prepend(node("p","warn",text))};
    f.onchange=async()=>{
      const file=f.files[0];
      if(!file)return;
      if(file.size>64*1024*1024){error("文件超过 64 MB，请先在电脑上导出精简版。");return}
      try {
        const a=readArchive(JSON.parse(await file.text()));
        if(!a.latest)throw Error("empty");
        slots[index]={source:"本次导入",archive:a};
        showHealth(index,true);
      }catch {error(name+" 的文件没有可用记录。请选 Watch Assistant 的 archive.json 或精简 JSON。")}
    };
    f.click();
  }
  function showFiles(){
    if(settings.exhibit){
      openPanel("files","小屋的朋友们","TROMSØ   /   模拟数据");
      content.append(node("p","muted","这是公开试玩版。两份模拟档案都保存在页面里，可以从不同角色的手表查看七日变化。"));
      names.slice(0,2).forEach((name,i)=>{
        const row=node("div","card");
        row.append(node("strong","",name),btn("查看手表",()=>showHealth(i,true),"watch","wide primary"));content.append(row);
      });
      content.append(node("p","note",names[2]+"是小屋里的橘猫。回到小屋摸摸它，也可以帮它收集三颗星星。"));
      return;
    }
    openPanel("files","小屋档案","PROFILES   /   本地管理");
    content.append(node("p","muted","每人选择自己的 Watch Assistant 归档 JSON。导入只在此窗口生效，关闭或重新载入后恢复初始档案。"));
    names.forEach((name,i)=>{
      const card=node("div","card"), line=node("div","row");
      const input=node("input","name");input.type="text";input.maxLength=8;input.value=name;input.setAttribute("aria-label",i===2?"小猫的名字":"角色 "+(i+1)+" 的名字");
      const save=()=>{
        names[i]=input.value.trim().slice(0,8)||name;
        input.value=names[i];window.dispatchEvent(new Event("nameschange"));
      };
      input.onchange=save;
      line.append(icon(i===2?"paw":"watch"),input,btn("改名",()=>{save();showFiles()},null,""));
      card.append(line);content.append(card);
      if(i===2){card.append(node("p","muted","小猫伙伴 · 点它摸摸头"));return}
      const {archive,source}=slots[i];
      card.append(node("p","muted",source+(archive?.latest?"  ·  "+archive.dates.length+" 个记录日，至 "+archive.latest:"")));
      const buttons=node("div","controls");
      if(archive?.latest)buttons.append(btn("查看",()=>showHealth(i,true),"heart"));
      buttons.append(btn("导入 JSON",()=>importFile(i),"file","primary"));
      if(originals[i]!==slots[i])buttons.append(btn("撤销导入",()=>{slots[i]=originals[i];day="";showFiles()}));
      card.append(buttons);
    });
    const copy=settings.mode==="demo"?"默认是模拟数据。请只分享原始演示文件。":
      settings.mode==="server"?"刷新会读取此服务器已保存的摘要，不会再次请求手表。":"此文件含私人快照，请勿转发。离线文件不会自动更新。";
    content.append(node("p","note",copy+" 改名仅影响本次显示，两个角色共用当前屏幕，不能隔离访问权限。"));
  }
  function help(){
    openPanel("help","探索小屋","TROMSØ   /   69° N");
    const list=node("div","help-list");
    for(const [symbol,title,detail] of [
      ["hand","在屋里走一走","点木地板移动，或用 WASD、方向键。拖动画面环顾，双指或滚轮缩放。再点当前场景可复位镜头。"],
      ["watch","点手表，看看今天","点角色或名字查看各自的档案。点击发光装置也可以打开投影。点数字切换趋势，点柱形查看当天。"],
      settings.exhibit?["book","书架和伙伴","在完整版里，每本书都能关联一个网页，飞行伙伴也能打开你常用的 AI 服务。"]:["book","从书架打开项目","点书脊或下方书架，可把项目、记忆库和云桌面的 HTTPS 地址放进不同的书。点小狐狸或小猫头鹰访问 AI 快捷入口。"],
      ["sun","从极夜到午夜太阳","点当地时间切换季节、拖动时钟，或看四小时一昼夜。飞机图标可以重播入场。"],
      ["paw","和"+names[2]+"一起寻星","摸摸小猫，再到屋内和海湾收集三颗金色星星，点亮极光。点左上角星星可获取提示。"],
      ["bay","去海湾看建筑","屋顶的十一片白色折板来自特罗姆瑟北极大教堂的建筑意象。桥旁还有曲面屋顶的市图书馆。开启音乐后点海上的小船，可以听见钟声。"],
      settings.exhibit?["data","体验模拟档案","选择两位角色，对比他们的睡眠和运动。本试玩版不接入真实手表。"]:
        ["data","只带你选的记录","在档案里改名或导入个人 JSON。两个档案在同一屏幕可见。分享时请使用不含真人资料的演示版。"]
    ]){
      const row=node("div","row"),info=node("div");
      info.append(node("strong","",title),node("p","muted",detail));row.append(icon(symbol),info);list.append(row);
    }
    content.append(list,btn("回到小屋",()=>{panel.close();$("home").click()}, "home","wide primary"));
  }
  $("files").onclick=showFiles;$("help").onclick=help;
  $("health").onclick=()=>{showHealth(active,true);if(settings.mode==="server")refresh()};
  const openWatch=(i=active)=>{chime([392,523,784]);showHealth(i,true);if(settings.mode==="server")refresh()};
  return {$,icon,btn,node,say,tool,chime,names,openWatch,panel,content,openPanel,mode:settings.mode,exhibit:!!settings.exhibit,
    get projection(){return panel.open&&panel.dataset.view==="health"?projection:null}};

})();
