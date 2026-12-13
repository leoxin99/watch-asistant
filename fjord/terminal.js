/* Keep destinations and shortcuts separate from watch archives and playback time. */
"use strict";
Cabin.terminal=(()=>{
  const {$,icon,btn,node,panel,openPanel,content,say,chime}=Cabin;
  const S=AuroraSky;
  const destinations=new Map();
  let hooks=null,volume=0,skyLabel="",updateTime=()=>{};
  function registerLocation(spec){
    if(!spec||!/^[a-z0-9-]{1,48}$/.test(spec.id)||destinations.has(spec.id)||
       typeof spec.enter!=="function"||typeof spec.label!=="string"||!spec.label.trim())return false;
    destinations.set(spec.id,{id:spec.id,label:spec.label.slice(0,48),detail:String(spec.detail||"").slice(0,80),enter:spec.enter});
    return true;
  }
  registerLocation({id:"tromso",label:"特罗姆瑟  ·  挪威",detail:"北纬 69°39′  /  东经 18°57′",enter:()=>hooks?.fly()});
  function travel(){
    openPanel("travel","选择目的地","FLIGHT LOG   /   航线");
    for(const dest of destinations.values()){
      const tile=node("div","card destination");
      tile.append(node("small","",dest.id==="tromso"?"家   —   TOS     /     水上飞机":dest.id.toUpperCase()),
        node("h3","",dest.label),node("p","muted",dest.detail),btn(dest.id==="tromso"?"重播入场":"出发",()=>{
          panel.close();dest.enter();
        },"plane","wide primary"));
      content.append(tile);
    }
    if(hooks)content.append(btn("参观市图书馆",landmark,"book","wide"));
    if(hooks)content.append(btn("直接回小屋",()=>{panel.close();hooks.home()},"home","wide"));
  }
  function landmark(){
    hooks?.outside();
    openPanel("landmark","特罗姆瑟市图书馆","TROMSØ   /   BIBLIOTEK");
    content.append(node("p","note","玻璃立面上方的白色双曲薄壳源于原福克斯电影院。海湾小屋的尖顶和十一片白色折板，则借用了北极大教堂的轮廓。"),
      node("p","note","为了把几处地标放在一个小海湾里，这里的距离和相对位置做了艺术调整。"),
      btn("回小屋选一本书",()=>library(0),"book","wide primary"),
      btn("回到海湾",()=>panel.close(),"bay","wide"));
  }
  $("flight").onclick=travel;
  const slots=[
    ["文字识别","OCR","把常用的识别工具放到第一本书。"],
    ["项目笔记","NOTES","放入项目主页、Notion 笔记或文档地址。"],
    ["长期记忆","MEMORY","放入自己的私人知识库入口。"],
    ["云端桌面","DESKTOP","在浏览器中打开你的云电脑服务。登录由服务商处理。"],
    ["小狐狸","ChatGPT","为这位伙伴设置对话或工作空间地址。","https://chatgpt.com/"],
    ["雪鸮","Gemini","为这位伙伴设置对话或工作空间地址。","https://gemini.google.com/"]
  ];
  const defaults=slots.map(s=>s[3]||"");
  let links=defaults.slice();
  const palette=["#69f8df","#ffa690","#abbffe","#dfdc8f","#ffbc83","#8be7ff"];
  function address(raw){
    if(typeof raw!=="string"||raw.length>2048||!/^https:\/\/[^/\s]/i.test(raw)||/[\s\\]/.test(raw))throw Error("url");
    const u=new URL(raw);
    if(u.protocol!=="https:"||u.username||u.password)throw Error("url");
    return u;
  }
  function transfer(){
    if(Cabin.exhibit)return;
    // Only the six explicitly selected HTTPS shortcuts can be written. Never export a record.
    const data=JSON.stringify({format:"fjord.links.v1",links},null,2);
    const a=node("a");
    a.download="fjord-links.json";a.href=URL.createObjectURL(new Blob([data],{type:"application/json"}));a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  }
  function restore(status){
    if(Cabin.exhibit)return;
    const picker=node("input");picker.type="file";picker.accept=".json,application/json";
    picker.onchange=async()=>{
      const file=picker.files[0];if(!file)return;
      try{
        if(file.size>32768)throw Error();
        const data=JSON.parse(await file.text());
        if(data.format!=="fjord.links.v1"||!Array.isArray(data.links)||data.links.length!==slots.length)throw Error();
        const next=data.links.map(v=>v===""?"":address(v).href);
        links=next;library(volume,"已载入书签。请核对域名再打开。");
      }catch{status.textContent="没有更改。请选择本小屋导出的书签 JSON，所有链接均须为 HTTPS。"}
    };
    picker.click();
  }
  function library(i=volume,notice=""){
    volume=i;hooks?.inside();
    openPanel("library",i<4?"项目书架":"飞行伙伴","WORKSPACE   /   个人终端");
    const tabs=node("div","tabs");
    for(const [label,n,shape] of [["书架",0,"book"],["AI 伙伴",4,"orb"]]){
      const tab=btn(label,()=>library(n),shape);
      tab.setAttribute("aria-pressed",String((i<4)===(n===0)));tabs.append(tab);
    }
    const spines=node("div","volumes");
    const offset=i<4?0:4;
    slots.slice(offset,i<4?4:6).forEach(([title,en],n)=>{
      const index=offset+n;
      const choice=btn("",()=>{chime([392+index*55,659]);library(index)});
      choice.append(node("span","",title),node("small","",en));
      choice.style.setProperty("--binding",palette[index]);choice.setAttribute("aria-pressed",String(index===i));spines.append(choice);
    });
    const [title,en,copy]=slots[i];
    const current=links[i]?address(links[i]):null;
    const tile=node("div","card bookmark"),status=node("p","note",notice);
    status.setAttribute("role","status");
    if(Cabin.exhibit){
      const examples=[
        "点击书脊，调出常用 OCR 工具。工作资料和文字识别结果始终留在自己的工具里。",
        "一本书可以对应一个项目，打开笔记、需求文档或者 Notion 工作区。",
        "给长期维护的个人知识库留一个固定位置。日记、想法和笔记都可以从这里找到。",
        "用你信任的服务商提供的网页入口访问云桌面，计算仍在远端进行。",
        "小狐狸对应 ChatGPT 的快捷入口。所有对话都在外部服务中进行。",
        "雪鸮对应 Gemini 的快捷入口。所有对话都在外部服务中进行。"
      ];
      tile.append(node("h3","",title+"  /  "+en),node("p","muted",examples[i]));
      content.append(tabs,spines,tile,node("p","note","当前是试玩版，只展示入口。完整版可为每本书和伙伴设置 HTTPS 地址。"));
      content.scrollTop=0;
      return;
    }
    tile.append(node("h3","",title+"  /  "+en),node("p","muted",copy));
    if(current){
      const jump=node("a","launch");
      jump.href=current.href;jump.target="_blank";jump.rel="noopener noreferrer nofollow";jump.referrerPolicy="no-referrer";
      jump.append(icon("globe"),node("span","","打开 "+current.host));tile.append(jump);
    }
    const form=node("form","bookmark-form");
    const field=node("input","url");
    field.setAttribute("aria-label",title+" HTTPS 地址");
    field.placeholder="https://…";field.type="url";field.maxLength=2048;field.value=links[i];
    field.autocomplete="off";field.spellcheck=false;field.setAttribute("autocapitalize","none");
    const save=btn("应用",null,null,"primary");
    form.onsubmit=e=>{
      e.preventDefault();
      try{
        links[i]=field.value.trim()?address(field.value.trim()).href:"";
        library(i,links[i]?"本次打开期间有效。请核对域名。":"已清空这个入口的地址。");
      }catch{status.textContent="请输入 HTTPS 网页地址，不要包含账号或密码。"}
    };
    form.append(field,save);tile.append(form,status);
    if(links[i]!==defaults[i])tile.append(btn("还原默认入口",()=>{links[i]=defaults[i];library(i)},"refresh","muted"));
    const io=node("div","split book-io");
    io.append(btn("导入书签",()=>restore(status),"file"),btn("导出书签",transfer,"data"));
    content.append(tabs,spines,tile,io,node("p","note",
      "只在当前窗口记住地址。导出的书签是明文，不含健康档案。请勿填写密钥或免登录链接。点打开才会访问外部服务，小屋不传送手表读数。"));
    content.scrollTop=0;
  }
  $("library").onclick=()=>library(0);
  // One small altitude graph, sampled at local wall times. Event times use the full 23/24/25 h day.
  function plot(canvas,s){
    const g=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
    g.clearRect(0,0,w,h);
    const y=a=>h*.54-a*h*.0094;
    const a=[];
    for(let i=0;i<=96;i++)a.push(S.sun(S.absolute(s.date,15*i)).altitude);
    const gradient=g.createLinearGradient(0,0,0,h);
    for(const [pos,c] of [[0,"#ffe099"],[.535,"#ffbb86"],[.55,"#87f5e4"],[1,"#94aaff"]])gradient.addColorStop(pos,c);
    g.lineWidth=2.4;g.strokeStyle="#c5eeff68";g.setLineDash([10,10]);g.beginPath();g.moveTo(0,y(-.833));g.lineTo(w,y(-.833));g.stroke();
    g.setLineDash([]);g.beginPath();
    a.forEach((alt,i)=>{if(i)g.lineTo(w*i/96,y(alt));else g.moveTo(0,y(alt))});
    g.lineWidth=5;g.strokeStyle=gradient;g.stroke();
    g.lineTo(w,h);g.lineTo(0,h);g.closePath();g.globalAlpha=.076;g.fillStyle=gradient;g.fill();g.globalAlpha=1;
    const x=w*s.minutes/1440,yy=y(s.altitude);
    g.fillStyle="#ecffff";g.beginPath();g.arc(x,yy,12,0,Math.PI*2);g.fill();
  }
  function sky(){
    hooks?.outside();
    openPanel("sky","时间与四季","TROMSØ   /   当地时间");
    const presets=node("div","looks"), modes=node("div","paces");
    const hero=node("div","solar");
    const head=node("div","split"),stage=node("strong"),readout=node("b");
    const date=node("input","date-picker");
    date.type="date";date.min="1996-01-01";date.max="2099-12-31";date.setAttribute("aria-label","特罗姆瑟日期");
    head.append(readout,stage,date);
    const graph=node("canvas");
    graph.width=800;graph.height=144;graph.setAttribute("aria-hidden","true");
    const slider=node("input");
    slider.type="range";slider.min=0;slider.max=1439;slider.step=1;slider.setAttribute("aria-label","当地时间");
    const hours=node("div","split");
    for(const h of ["00","06","12","18","24"])hours.append(node("small","",h));
    const info=node("p","muted"),inside=node("small","solar-caption");
    hero.append(head,graph,slider,hours,info,inside);
    const data={};
    for(const [key,{label}] of Object.entries(S.presets)){
      const b=btn(label,()=>{S.preset(key);hooks?.look(key);updateTime(S.tick());chime([392,587])});
      presets.append(b);data[key]=b;
    }
    const speeds={};
    for(const [key,label] of [["manual","暂停"],["live","当地现在"],["cycle","4 小时一天"],["fast","48 秒一天"]]){
      const b=btn(label,()=>{S.pace(key);updateTime(S.tick())});
      modes.append(b);speeds[key]=b;
    }
    let prev="";
    updateTime=s=>{
      const id=s.date+s.clock+s.mode+s.activePreset;
      if(prev===id)return;
      prev=id;readout.textContent=s.clock;
      const e=S.events(s.date);
      stage.textContent=e.polar||(s.altitude>=-.833?"白昼":s.altitude>=-6?"暮光":"夜间");
      if(date!==document.activeElement)date.value=s.date;
      slider.value=Math.floor(s.minutes);slider.setAttribute("aria-valuetext",s.clock);
      plot(graph,s);
      info.textContent=e.crossings.filter(x=>e.polar==="极夜"||x.type==="rise"||x.type==="set")
        .map(x=>({rise:"日出",set:"日落",dawn:"晨光始",dusk:"暮光终"})[x.type]+" "+x.clock).join("  ·  ")||
        (e.polar==="极昼"?"太阳整天都在地平线上方。":"太阳全天没有升起。");
      inside.textContent="太阳高度 "+s.altitude.toFixed(1)+"°  ·  UTC+"+s.offset+"  ·  当地时间";
      for(const [k,b] of Object.entries(data))b.setAttribute("aria-pressed",String(k===s.activePreset));
      for(const [k,b] of Object.entries(speeds))b.setAttribute("aria-pressed",String(k===s.mode));
    };
    date.onchange=()=>{if(!date.value||!date.validity.valid){date.value=S.tick().date;return}S.set(date.value,+slider.value);updateTime(S.tick())};
    slider.oninput=()=>{S.set(S.tick().date,+slider.value);updateTime(S.tick())};
    content.append(presets,hero,modes,btn("看海湾",()=>panel.close(),"bay","wide primary"),
      node("p","note","日照按当地日期和欧洲夏令时估算，山峰会遮住低空的太阳。积雪、月亮和极光是艺术模拟。调整场景时间不改变健康记录。"));
    updateTime(S.tick());
  }
  function display(s){
    if(s.clock!==skyLabel){skyLabel=s.clock;$("oslo").textContent=s.clock}
    if(panel.open&&panel.dataset.view==="sky")updateTime(s);
  }
  function attach(api){hooks=api}
  window.AuroraCabin=Object.freeze({registerLocation});
  return {sky,display,library,attach,landmark,
    get volume(){return panel.open&&panel.dataset.view==="library"?volume:-1}};
})();
