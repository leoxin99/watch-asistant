/* Three in-world controls. All type and textures are drawn locally. */
"use strict";
function makeInstruments(H) {
  const {T,scene,group,mesh,box,soft,oval,cyl,between,curve,hoop,batch,glow,clamp,mix}=H;
  const PI=Math.PI,TAU=2*PI,cyan="!#9dffef",brass="#e5ab54",cream="#fff2cc",ink="#102b42";
  const ease=x=>clamp(x,0,1)**2*(3-2*clamp(x,0,1));
  function surface(parent,width,height,w,h,z,x=0,y=0) {
    const paper=document.createElement("canvas");
    paper.width=width;paper.height=height;
    const ctx=paper.getContext("2d");
    const map=new T.CanvasTexture(paper);
    map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    const material=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false,fog:false});
    const panel=mesh(parent,new T.PlaneGeometry(w,h),material,x,y,z);
    return {panel,ctx,map};
  }
  const font='"Inter", "Helvetica Neue", Arial, "PingFang SC", "Noto Sans CJK SC", sans-serif';
  function text(g,value,x,y,size,c,weight=600,align="left",w=1700){
    g.textAlign=align;g.textBaseline="middle";g.font=weight+" "+size+"px "+font;g.fillStyle=c;
    g.fillText(value,x,y,w);
  }
  function round(g,x,y,w,h,r,c) {
    g.beginPath();
    if(g.roundRect)g.roundRect(x,y,w,h,r);else g.rect(x,y,w,h);
    g.fillStyle=c;g.fill();
  }
  function line(g,points,color,width=4){
    g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
    g.lineWidth=width;g.lineJoin=g.lineCap="round";g.strokeStyle=color;g.stroke();
  }
  function seal(g,x,y,r,col,phase=0) {
    for(let i=0;i<4;i++){
      g.beginPath();g.arc(x,y,r,phase+i*PI/2+.087,phase+(i+1)*PI/2-.087);
      g.strokeStyle=col;g.lineWidth=Math.max(3,r*.06);g.stroke();
    }
    line(g,[[-.9,0],[-.41,0],[-.27,-.2],[-.11,.39],[.059,-.54],[.25,.16],[.43,0],[.9,0]].map(([a,b])=>[x+a*r,y+b*r]),col,r*.102);
  }
  // Cut a translucent sign into a glowing frame, projected from the console.
  const plinth=group(scene,0,.935,-1.15),card=group(plinth,0,1.54,.34);
  const main=surface(card,1536,884,3.39,1.951,0);
  main.panel.renderOrder=15;
  const white="#f2fffe",aqua="#7cffe2",mist="#afcedd",gold="#ffce86",rose="#ffa2ad";
  let signature="";
  function paint(d){
    const key=JSON.stringify(d);
    if(signature===key)return;
    signature=key;
    const g=main.ctx;
    g.clearRect(0,0,1536,884);
    if(!d){main.map.needsUpdate=true;return}
    const grad=g.createLinearGradient(0,0,1200,950);
    grad.addColorStop(0,"#09485ff5");grad.addColorStop(.44,"#07243df7");grad.addColorStop(.87,"#08213cee");grad.addColorStop(1,"#126164f2");
    const rim=[[80,23],[1456,23],[1511,78],[1511,806],[1456,861],[80,861],[25,806],[25,78],[80,23]];
    g.save();g.shadowColor="#20fff1";g.shadowBlur=18;
    line(g,rim,"#89fff2",7);g.fillStyle=grad;g.fill();g.restore();
    for(let i=1;i<=4;i++)line(g,[[71,54+i*18],[81,54+i*18]],aqua,5);
    for(let i=0;i<7;i++)line(g,[[1318+i*18,831],[1324+i*18,819]],aqua,5);
    for(let i=0;i<32;i++)line(g,[[184+16*i,46],[184+16*i,46+(i%4===0?13:5)]],"#72ffe675",2.4);
    text(g,"个人终端",124,121,62,white,720);
    text(g,d.name,422,127,47,aqua,650,"left",360);
    text(g,d.source,1419,122,41,gold,650,"right",246);
    text(g,d.day||"暂无记录",1105,123,47,white,520,"right");
    line(g,[[95,194],[1439,194]],"#88ebea70",3);
    seal(g,166,311,69,aqua,0);
    text(g,"睡眠",270,270,46,mist);
    text(g,d.sleep,263,361,94,white,730,"left",392);
    const metrics=[["步数",d.steps,gold,740],["静息心率",d.hr,rose,1115]];
    for(const [k,value,tone,x] of metrics) {
      text(g,k,x,270,46,mist);text(g,value,x-4,363,80,tone,690,"left",307);
      line(g,[[x-63,254],[x-63,409]],"#a1e9f045",3);
    }
    round(g,83,475,1370,313,30,"#01172885");
    text(g,d.label+"  ·  7 天",130,535,44,d.tone);
    text(g,d.avg?"均值  "+d.avg:"暂无有效记录",1400,535,39,white,500,"right",540);
    const top=Math.max(1,...d.week.filter(k=>k!=null));
    for(let i=0;i<7;i++){
      const n=d.week[i],x=200+i*189,selected=d.days[i]===d.day;
      const h=n==null?0:Math.max(4,n/top*116);
      if(n==null)line(g,[[x-19,677],[x+19,677]],mist,5);
      else{
        const b=g.createLinearGradient(0,711-h,0,711);
        b.addColorStop(0,selected?white:d.tone);b.addColorStop(1,d.tone+(selected?"dc":"36"));
        round(g,x-54,711-h,108,h,Math.min(11,h/2),b);
      }
      text(g,d.days[i].slice(5).replace("-","/"),x,749,33,selected?white:mist,selected?740:500,"center");
    }
    main.map.needsUpdate=true;
  }
  const baseSpin=group(plinth);
  for(let j=0;j<48;j++){
    const a=TAU*j/48;
    box(baseSpin,.59*Math.sin(a),.015,.59*Math.cos(a),.015,.018,j%4?.045:.09,j%4?cyan:cream).rotation.y=a;
    if(j%3===0)oval(baseSpin,.46*Math.sin(a),.032,.46*Math.cos(a),.021,.021,.021,cyan);
  }
  batch(baseSpin);
  const rays=group(plinth);
  const beamMat=new T.MeshBasicMaterial({color:0x31ffe8,transparent:true,opacity:.092,side:T.DoubleSide,blending:T.AdditiveBlending,depthWrite:false});
  for(const s of [-1,1]){
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute([s*.24,0,.08,s*1.54,.66,.32,s*1.1,.66,.32],3));
    mesh(rays,g,beamMat);
  }
  const scan=glow(plinth,0,.28,.19,2.23,0x19ede8,.48);
  const sparkle=new T.BufferGeometry(),arr=new Float32Array(48*3);
  sparkle.setAttribute("position",new T.BufferAttribute(arr,3));
  const sparks=new T.Points(sparkle,new T.PointsMaterial({color:0x8bfff8,size:.017,transparent:true,opacity:.89,depthWrite:false}));
  sparks.frustumCulled=false;plinth.add(sparks);
  function project(d,t,amount){
    plinth.visible=!!d&&amount>.001;
    if(!plinth.visible){
      if(signature&&signature!=="null")paint(null);
      return;
    }
    paint(d);
    const f=ease(amount),s=ease((amount-.05)/.87);
    card.position.y=mix(.12,2.796,f)+.016*Math.sin(2.24*t);
    card.scale.set(.16+.84*s,.021+.979*f,1);
    card.rotation.y=.018*Math.sin(t*.8);card.rotation.x=-.071;
    rays.scale.y=.03+2.834*f;main.panel.material.opacity=ease(amount/.47);
    scan.material.opacity=.42+.12*Math.sin(3*t);baseSpin.rotation.y=-.38*t;
    for(let i=0;i<48;i++){
      const h=(i*.614+t*.63)%1,r=.09+h*1.41,a=i*3.88+t*.5;
      arr[i*3]=r*Math.sin(a);arr[i*3+1]=h*1.96*f;arr[i*3+2]=.15+.28*Math.cos(a);
    }
    sparkle.attributes.position.needsUpdate=true;
  }
  plinth.visible=false;

  // Four individually selectable clothbound books on the top shelf.
  const rack=group(scene,3.243,0,-2.38);rack.rotation.y=-.36;
  const books=[],colors=["#136d77","#903b37","#36588d","#204741"];
  const titles=["文字识别","项目笔记","长期记忆","云端桌面"];
  const codes=["OCR","NOTES","MEM","DESK"];
  for(let i=0;i<4;i++){
    const w=i===2?.407:.32,h=[.491,.535,.547,.512][i],x=[-.611,-.25,.151,.571][i];
    const book=group(rack,x,2.029+h/2,.052);
    const cover=group(book);
    soft(cover,0,0,0,w,h,.412,.018,colors[i]);
    box(cover,0,h/2-.006,0,w*.857,.013,.355,cream);
    for(const s of [-1,1]){
      box(cover,0,s*h*.44,.21,w*.929,.01,.008,brass);
      box(cover,0,s*h*.394,.21,w*.929,.005,.008,brass);
      for(let j=0;j<3;j++)box(cover,s*(w*.5-.013-j*.007),0,.211,.002,h*.75,.002,brass);
    }
    box(cover,-w*.22,h*.502,.071,.037,.007,.23,"#f28b54");
    const stamp=surface(book,320,490,w*.92,h*.907,.217);
    const g=stamp.ctx;
    text(g,String(i+1).padStart(2,"0"),160,84,44,"#ffdea3",520,"center");
    text(g,titles[i].slice(0,2),160,177,78,"#fff7d5",750,"center");
    text(g,titles[i].slice(2),160,266,78,"#fff7d5",750,"center");
    text(g,codes[i],160,379,45,"#ffda97",630,"center");
    stamp.map.needsUpdate=true;
    batch(cover);books.push(book);
  }
  const trim=group(rack);
  for(let j=0;j<5;j++){
    const y=.14+j*.61;
    box(trim,0,y,.318,1.805,.014,.016,brass);
    for(const s of [-1,1])oval(trim,.875*s,y,.33,.022,.022,.015,brass);
  }
  batch(trim);
  // The two local companions are an arctic fox and a little owl. No network calls.
  function familiar(i) {
    const fox=i===0,root=group(scene),body=group(root),eyes=group(root),fins=[];
    const coat=fox?"#ffe3b7":"#9de0e6",tone=fox?"#f08040":"#337998",light=fox?"!#ffc376":cyan;
    oval(body,0,-.038,0,.228,.225,.211,coat);
    oval(body,0,.094,0,.249,.212,.226,coat);
    oval(body,0,-.091,.095,.16,.142,.124,cream);
    for(const s of [-1,1]){
      if(fox){
        const ear=group(body,s*.157,.236,-.012);ear.rotation.z=-.34*s;
        cyl(ear,0,.036,0,.009,.095,.239,tone,6);
        oval(ear,0,.026,.044,.047,.101,.016,"#ffbf9e");
        oval(body,s*.119,.071,.136,.122,.107,.071,cream).rotation.z=.27*s;
        curve(body,[[s*.04,.001,.236],[s*.026,-.014,.236],[0,.004,.237]],.0042,ink);
      }else{
        oval(body,s*.092,.073,.145,.134,.133,.084,cream);
        hoop(body,s*.097,.081,.216,.098,.01,brass,true);
        oval(body,s*.116,.24,-.014,.076,.099,.067,tone).rotation.z=-.67*s;
      }
      oval(eyes,s*.097,.08,.217,.027,.041,.018,ink);
      oval(eyes,s*.096-.008,.093,.231,.009,.01,.007,"!#fffafe");
      oval(body,s*.157,.022,.194,.029,.013,.007,"#f78771");
      oval(body,s*.084,-.218,.053,.051,.046,.077,fox?tone:brass);
      const wing=group(root,s*.186,-.035,-.026);fins.push(wing);
      for(let j=0;j<3;j++){
        const a=group(wing,s*(.146-.017*j),.047-j*.061,-.01-.025*j);
        a.rotation.z=s*(.52-j*.103);
        oval(a,0,0,0,.187-j*.019,.053,.044,j===0?tone:coat);
        oval(a,s*.11,.002,.037,.04,.014,.011,light);
      }
      batch(wing);
    }
    oval(body,0,.024,.218,.033,fox?.018:.039,.031,fox?ink:brass);
    cyl(body,0,-.059,0,.211,.207,.052,tone,24);
    hoop(body,0,-.065,.211,.054,.009,brass,true);
    box(body,0,-.065,.222,.048,.048,.013,light).rotation.z=PI/4;
    if(fox)oval(body,.195,-.144,-.135,.088,.165,.081,tone).rotation.z=-.68;
    else oval(body,0,.285,0,.039,.047,.048,brass);
    batch(body);batch(eyes);
    glow(root,0,-.076,.265,.305,fox?0xffc366:0x59e7ff,.44);
    return {root,fins,eyes};
  }
  const pals=[familiar(0),familiar(1)];
  function pose(t,book=-1,pal=-1,amount=0){
    books.forEach((b,i)=>{
      const f=i===book?amount:0;
      b.position.z=.052+.273*f;b.rotation.x=-.105*f;
    });
    pals.forEach(({root,fins,eyes},i)=>{
      const s=i?1:-1,q=t*1.671+3.54*i,f=i===pal?amount:0;
      root.position.set(s*(2.45+((book>=0&&book<=3)?2*amount:0)+.137*Math.sin(.57*q)),2.825+.122*Math.sin(q)+.072*i,.63+.133*Math.sin(q*.446)+f*.79);
      root.rotation.set(.066*Math.sin(q),-s*.342+.21*Math.sin(.647*q),.104*Math.sin(q*.722));
      for(let j=0;j<2;j++)fins[j].rotation.z=(j?1:-1)*(.42*Math.sin(q*5.24)+.034);
      eyes.scale.y=t>0&&(t+2*i)%3.8<.103?.08:1;
    });
  }
  pose(0);
  return {card,books,pals,project,pose,rack};
}
