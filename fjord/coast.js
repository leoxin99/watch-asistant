/* The Tromsø sound is compressed into a diorama. The house looks west (+Z). */
"use strict";
function makeFjord(H){
  const {T,scene,camera,renderer,v,clamp,mix,random,pick,group,box,oval,cyl,mesh,polygon,between,beam,
         batch,glow,skyTime,festival,snowfall}=H;
  const TAU=Math.PI*2,PI=Math.PI;
  const world=group(scene),iceField=group(scene),summer=group(scene);
  const day={value:.03},night={value:1},golden={value:0},sunDir={value:v(1,0,0)},fire={value:0};
  const common={t:skyTime,day,night,golden,sunDir,magic:festival,winter:snowfall,fire};
  const noise=`
    float hsh(vec2 p){
      vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
      a+=dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z);
    }
    float noise(vec2 st){
      vec2 b=floor(st),f=fract(st);
      f=f*f*(3.-2.*f);
      return mix(mix(hsh(b),hsh(b+vec2(1.,0.)),f.x),mix(hsh(b+vec2(0.,1.)),hsh(b+1.),f.x),f.y);
    }
  `;
  const sky=mesh(scene,new T.SphereGeometry(156,40,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:common,
    vertexShader:`varying vec3 pos;
      void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      uniform float t,day,night,golden,winter,magic; uniform vec3 sunDir; varying vec3 pos;
      ${noise}
      void main(){
        vec3 d=normalize(pos);
        float y=d.y; float u=atan(d.x,-d.z);
        float edge=1.-smoothstep(-.14,.36,y);
        float sunDist=length(d-sunDir),sunGlow=exp(-sunDist*2.65);
        vec3 duskTop=mix(vec3(.095,.218,.439),vec3(.27,.585,.861),day);
        vec3 horizon=mix(vec3(.928,.524,.665),vec3(.995,.88,.696),day);
        horizon=mix(horizon,vec3(1.,.456,.226),golden*.84*sqrt(sunGlow));
        vec3 blue=mix(duskTop,horizon,pow(edge,1.33));
        blue+=vec3(.27,.119,.139)*golden*exp(-abs(y-.127)*9.);
        vec3 dark=mix(vec3(.013,.023,.098),vec3(.115,.31,.543),pow(edge,1.9));
        dark+=vec3(.049,.018,.106)*exp(-abs(y-.125)*12.);
        vec3 c=mix(blue,dark,night);
        vec2 cloud=d.xz/max(.03,y+.085);
        vec2 p=cloud*vec2(.63,.91)+vec2(t*.019,.17);
        float vapor=.61*noise(p)+.27*noise(2.23*p)+.12*noise(p*5.97);
        float cloudCover=smoothstep(.515,.79,vapor)*smoothstep(.0,.13,y);
        c=mix(c,mix(vec3(1.,.963,.854),vec3(.16,.22,.39),night),cloudCover*(.2+.19*day));
        float glow=smoothstep(-.105,.002,sunDir.y);
        c+=glow*vec3(.46,.25,.14)*(sunGlow+.8*exp(-sunDist*16.));
        c+=glow*vec3(1.,.885,.575)*(.56*exp(-sunDist*31.)+.91*(1.-smoothstep(.023,.025,sunDist)));
        if(night>.005){
          vec2 q=vec2(u,y)*vec2(205.,220.);
          float r=hsh(floor(q));
          float star=step(.959,r)*(1.-smoothstep(.016,.168,length(fract(q)-.5)));
          vec3 md=normalize(vec3(.268,.176,-1.));
          float moon=length(d-md);
          vec3 moonCol=vec3(.805,.953,1.)*((1.-smoothstep(.019,.020,moon))+.37*exp(-moon*21.));
          c+=night*(moonCol+star*(.63+.21*sin(1.6*t+q.x))*smoothstep(.01,.155,y));
          float theta=u+.012*sin(9.*u+3.1*y+.12*t);
          for(int j=0;j<3;j++){
            float i=float(j),phase=t*.115+i*.713;
            float a=theta+.22*y;
            float fold=.059*sin(3.*a+phase)+.040*cos(6.*a-phase*.58)+.023*sin(12.*a+.25*t+.7*i);
            float v=y-(.144+.041*i+fold);
            float density=(.4+.42*noise(vec2(8.*a+phase,2.1*i))+.26*noise(vec2(91.*a+phase,y)));
            float curtain=(.68+.28*noise(vec2(a*183.,phase))+.09*cos(386.*a+t*.72));
            float ray=smoothstep(-.018,.009,v)*exp(-max(0.,v)*14.7)*density*curtain;
            vec3 green=mix(vec3(.002,.83,.51),vec3(.05,.54,.84),.47+.36*sin(a*3.+phase));
            vec3 hue=mix(green,vec3(.53,.145,.875),smoothstep(.019,.186,v+.022*i));
            c+=night*hue*ray*(.97+.38*magic)*(.9+.24*sin(a*4.+phase*2.));
          }
        }
        c+=(hsh(gl_FragCoord.xy)-.5)/275.;
        gl_FragColor=vec4(c,1.);
      }`
  }));
  sky.renderOrder=-30;sky.frustumCulled=false;

  // A reduced-resolution reflected camera keeps the bay responsive on mobile devices.
  const mirror=new T.PerspectiveCamera(),reflection=new T.WebGLRenderTarget(512,320,{depthBuffer:true});
  const reflectProjection=new T.Matrix4(),forward=v(),mirrorTarget=v();
  const ocean=mesh(scene,new T.PlaneGeometry(224,224),new T.ShaderMaterial({
    uniforms:{...common,reflection:{value:reflection.texture},mirrorMatrix:{value:reflectProjection}},
    vertexShader:`varying vec3 pos;varying vec4 coord;uniform mat4 mirrorMatrix;
    void main(){vec4 p=modelMatrix*vec4(position,1.);pos=p.xyz;coord=mirrorMatrix*p;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`varying vec3 pos;varying vec4 coord;
      uniform float t,day,night,golden,magic,winter;uniform sampler2D reflection;uniform vec3 sunDir;
      ${noise}
      void main(){
        vec2 q=pos.xz;vec3 eye=normalize(cameraPosition-pos);float seconds=t*.58;
        float f=length(cameraPosition-pos);
        vec2 st=vec2(dot(q,vec2(.8,-.59)),dot(q,vec2(.59,.8)));
        float n=noise(st*vec2(.64,2.13)-seconds*.42);
        float k=noise(st*vec2(1.65,5.7)+vec2(-seconds*.26,seconds));
        float p=noise(q*vec2(2.,13.4)-seconds*.8);
        float ripple=.65*n+.26*k+.09*p;
        vec2 uv=.5+.5*coord.xy/coord.w;
        uv+=vec2(n-k,ripple-.5)*vec2(.016,.146)*(.77+.23*sin(st.y*8.+seconds));
        vec3 skyRefl=texture2D(reflection,clamp(uv,vec2(.003),vec2(.997))).rgb;
        skyRefl=pow(max(skyRefl,vec3(0.)),vec3(.45455));
        vec3 deep=mix(vec3(.019,.076,.179),vec3(.022,.26,.363),day);
        vec3 col=mix(deep,skyRefl,.095+.43*pow(1.-abs(eye.y),2.));
        col+=vec3(.048,.165,.198)*(ripple-.28);
        float glint=smoothstep(.715,.97,k*.56+p*.44)*(.27+.51*n);
        col+=glint*vec3(.34,.51,.65);
        vec3 dir=reflect(-eye,normalize(vec3((k-.5)*.15,1.,(p-.5)*.19)));
        float shine=max(0.,dot(dir,sunDir));
        col+=vec3(1.,.689,.37)*pow(shine,155.)*smoothstep(-.14,.035,sunDir.y)*(.4+1.48*glint);
        col+=night*vec3(.012,.24,.202)*(.4+.55*magic)*max(0.,sin(q.x*.77-q.y*.33+n*2.))*(.65+.35*p);
        gl_FragColor=vec4(mix(col,mix(vec3(.21,.317,.497),vec3(.64,.79,.844),day),smoothstep(35.,93.,f)),1.);
      }`
  }),0,-.95,0);
  ocean.rotation.x=-PI/2;
  let lastReflection=-100;
  function draw(outside,exact){
    camera.updateMatrixWorld();sky.position.copy(camera.position);
    if(exact||Math.abs(skyTime.value-lastReflection)>(outside?.054:.34)||!skyTime.value){
      const w=Math.round((exact?848:384)*Math.min(1,1.19*camera.aspect));
      const h=Math.round(w/camera.aspect);
      if(reflection.width!==w||reflection.height!==h)reflection.setSize(w,h);
      mirror.position.copy(camera.position);mirror.position.y=-1.9-camera.position.y;
      camera.getWorldDirection(forward);forward.y*=-1;
      mirrorTarget.copy(mirror.position).add(forward);
      mirror.up.set(0,-1,0);mirror.lookAt(mirrorTarget);
      mirror.projectionMatrix.copy(camera.projectionMatrix);mirror.updateMatrixWorld();
      reflectProjection.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
      ocean.visible=false;sky.position.copy(mirror.position);
      renderer.setRenderTarget(reflection);renderer.render(scene,mirror);renderer.setRenderTarget(null);
      ocean.visible=true;sky.position.copy(camera.position);lastReflection=skyTime.value;
    }
    renderer.render(scene,camera);
  }
  function season(obj,color){obj.userData.summer=color;return obj}
  // Continuous folded ridges, with rock faces visible even in winter.
  function ridge(radius,base,amplitude,near) {
    const count=near?225:296;
    const profile=[];
    for(let i=0;i<count;i++){
      const a=i*TAU/count;
      const basin=Math.pow(Math.abs(Math.sin(a*4.48+.14)),3);
      const peak=.48+.13*Math.sin(3*a)+.19*Math.sin(11*a+.9)+.112*Math.sin(19*a)+.08*Math.sin(39*a+.15)+.125*random();
      const gap=clamp(1.91*Math.abs(Math.sin(2*a))+.017,.067,1);
      const h=base+amplitude*Math.max(.07,peak+basin*.18)*gap;
      const r=radius+(random()-.5)*2+Math.cos(a*13.51)*1.66;
      const row=[];
      for(let level=0;level<7;level++){
        const f=level/6;
        const u=a+f*.033*Math.sin(5*a)+.005*f*(random()-.5);
        const d=r-f*radius*.228*(.81+random()*.26);
        const y=h*(1-f)+f*(-1.73)+f*(1-f)*(random()-.5)*5;
        row.push([d*Math.sin(u),y,d*Math.cos(u)]);
      }
      profile.push(row);
    }
    const cold=near?["#293f62","#344e70","#4a688a","#587497"]:["#5b77a5","#748eb4","#5d7aa3"];
    const white=["#cee5f5","#f8f2ed","#afcae2","#e4edf5"];
    for(let i=0;i<count;i++){
      const l=profile[i],r=profile[(i+1)%count];
      for(let j=0;j<6;j++){
        const a=l[j],b=l[j+1],c=r[j+1],d=r[j];
        for(const face of [[a,c,b],[a,d,c]]){
          const normal=v(...face[1]).sub(v(...face[0])).cross(v(...face[2]).sub(v(...face[0]))).normalize();
          const isSnow=(j<=1||normal.y>.68&&j<=3)&&normal.y>.23;
          const o=polygon(world,face,isSnow?pick(white):pick(cold));
          if(j>=1||near)season(o,pick(j<3?["#4d7181","#547782","#496578"]:["#426458","#335967","#586e5a"]));
        }
      }
    }
  }
  ridge(80,1.1,17.7,false);ridge(49,.08,10.36,true);
  const windows="!#ffcb73",wire="!#ffe5a5",lamp="!#ffd492";
  function pine(p,x,y,z,h){
    cyl(p,x,y+h*.19,z,h*.027,h*.048,h*.38,"#654140",7);
    for(let j=0;j<3;j++){
      const w=(.242-j*.039)*h,mid=y+(.35+j*.211)*h;
      cyl(p,x,mid,z,0,w,.47*h,"#154654",9);
      season(cyl(p,x,mid+.06*h,z,0,w*.95,.42*h,"#dcedfc",9),j===2?"#4c825e":"#2c6357");
    }
  }
  // Timber houses hug the irregular shoreline rather than forming one row.
  function cottage(p,x,y,z,scale,angle) {
    const u=group(p,x,y,z);u.rotation.y=angle;u.scale.setScalar(scale);
    const h=.94+random()*.84;
    const coat=pick(["#b85231","#912f36","#e59f45","#d5d3b5","#934741","#567a8b"]);
    box(u,0,h*.5,0,1.48,h,1.56,coat);
    polygon(u,[[-.74,h,.783],[.74,h,.783],[0,h+.52,.783]],coat);
    for(const s of [-1,1]){
      const o=box(u,s*.399,h+.218,0,1.06,.114,1.89,"#e3efff");
      o.rotation.z=-s*.576;season(o,"#3c5157");
      const wc=pick([lamp,wire,windows,"#243d51"]);
      box(u,s*.418,h*.594,.794,.35,.46,.042,"#dbd5bd");
      box(u,s*.418,h*.594,.823,.267,.378,.025,wc);
      box(u,s*.418,h*.594,.839,.036,.399,.022,"#6e5f52");
      box(u,s*.755,h*.55,0,.03,h*.35,.35,wc);
    }
    box(u,0,.36,.79,.31,.71,.05,"#533941");
    box(u,0,h+.028,.813,.198,.206,.047,windows);
    box(u,.33,h+.495,-.43,.18,.642,.2,"#66434c");
  }
  for(let i=0;i<62;i++){
    const a=TAU*i/62+.001,r=27.9+Math.cos(6*a)*1.32+random()*.8;
    const x=Math.sin(a)*r,z=Math.cos(a)*r;
    const slope=random()*.35;
    season(cyl(world,x,-.96,z,3.78,4.62,1.36+slope,"#adc5df",9),"#59816b");
    if(i%4!==0)cottage(world,x,-.28+slope*.5,z,.62+random()*.485,PI+a);
    if(i%3===2)cottage(world,x*1.08,.12,z*1.08,1.35,PI+a+.17);
    pine(world,x+1.39,-.31,z+1.05,.74+random()*2);
  }
  for(let i=0;i<97;i++){
    const a=random()*TAU,r=12.73+random()*11.8;
    const radius=.111+random()**2*1.42;
    const floe=cyl(iceField,Math.sin(a)*r,-.935,Math.cos(a)*r,.872*radius,radius,.092+random()*.15,"#a6d1df",7);
    floe.scale.z*=.36+random()*.42;floe.rotation.y=a;
  }
  const bridge=group(world,-15.78,0,-2.9);bridge.rotation.y=.206;
  function height(z){return .18+2.68*Math.pow(Math.max(0,Math.cos(z*PI/44)),1.67)}
  const deck="#6a899e";
  for(let j=-11;j<11;j++){
    const z=j*2,h=height(z),h2=height(z+2);
    beam(bridge,[0,h,z],[0,h2,z+2],1.24,.169,deck);
    for(const s of [-1,1]){
      beam(bridge,[s*.594,h+.178,z],[s*.594,h2+.178,z+2],.047,.045,"#ccdbde");
      box(bridge,s*.42,(h-1.17)/2,z,.152,h+1.22,.193,deck);
      box(bridge,s*.42,-.782,z,.37,.25,.59,"#92b2bb");
      if(s===1){
        box(bridge,.48,h+.37,z,.034,.662,.036,deck);
        oval(bridge,.48,h+.709,z,.063,.049,.055,lamp);
        if(j%2===0)glow(bridge,.48,h+.714,z,1.02,0xffb650,.5);
      }
    }
  }
  // Tromsø's library used the old cinema's thin saddle shells. Model one facing the strait.
  // Distant streams of pairs of red / white lights cross the sound in both directions.
  const traffic=group(scene,-15.78,0,-2.9);traffic.rotation.y=.206;
  const vehicles=[];
  for(let j=0;j<6;j++){
    const sign=j%2?1:-1;
    const car=group(traffic,.265*sign);
    const varnish=["#b54b38","#35576d","#e9b257","#dce4eb","#167577","#c0e2ec"][j];
    box(car,0,.128,0,.306,.131,.604,varnish);
    box(car,0,.231,-.029,.271,.139,.38,"#20455a");
    box(car,0,.315,-.032,.273,.036,.391,varnish);
    for(const k of [-1,1]){
      box(car,k*.095,.132,.309,.067,.051,.023,lamp);
      box(car,k*.095,.142,-.309,.073,.051,.023,"!#ff6147");
      for(const z of [-.18,.18])cyl(car,k*.142,.074,z,.073,.073,.05,"#10243b",8).rotation.z=PI/2;
    }
    glow(car,0,.144,.32,.654,0xffcd91,.6);
    batch(car);vehicles.push({car,sign});
  }
  const library=group(scene,12.36,-.28,-14.8);library.rotation.y=-.25;
  season(cyl(library,0,-.58,0,4.41,4.67,1.22,"#b3d0de",14),"#80a176");
  box(library,0,1.097,0,6,2.108,4.08,"#345972");
  for(let i=0;i<18;i++){
    const x=(i-8.5)*.329;
    for(let j=0;j<3;j++)box(library,x,.416+j*.706,2.057,.305,.64,.045,pick(["#23516b","#193e51","!#f5b86c","!#ffa04c","!#ffe2ab"]));
    box(library,x-.159,1.1,2.09,.019,2.13,.06,"#adc6d1");
  }
  for(const s of [-1,1]){
    for(let i=0;i<=12;i++)box(library,3.039*s,1.075,i/3-2,.056,2.13,.052,"#abcfde");
    for(let i=0;i<=3;i++)box(library,0,.056+.692*i,s*2.099,6.11,.042,.1,"#cde6ef");
  }
  const pt=(u,x,z)=>[u*3.36,2.19+1.16*(1-u*u)*(x*x)+.73*(1-x*x)*(u*u)+z,2.47*x];
  for(let i=-12;i<12;i++){
    for(let j=-9;j<9;j++){
      const a=pt(i/12,j/9,0),b=pt((i+1)/12,j/9,0),c=pt((i+1)/12,(j+1)/9,0),d=pt(i/12,(j+1)/9,0);
      polygon(library,[a,d,c,a,c,b,c,d,a,b,c,a],"#eef5fc");
    }
    for(const s of [-1,1]){
      between(library,pt(i/12,s,0),pt((i+1)/12,s,0),.052,"#fdf7e8",6);
      between(library,pt(i/12,s,-.093),pt((i+1)/12,s,-.093),.021,wire,5);
    }
  }
  for(let j=0;j<3;j++)box(library,0,.082+j*.092,2.385-.139*j,2.52,.12,.54,"#d0e2ef");
  for(let j=0;j<18;j++){
    const x=(j-8.5)*.329;
    const u=x/3.36;
    const h=.83*(1-u*u)+.2*u*u;
    box(library,x,2.17+h/2,2.077,.304,h,.045,j%3?"#40738a":"!#f6c06c");
    box(library,x-.159,2.139+h/2,2.103,.021,h+.09,.06,"#adc6d1");
    for(const y of [.32,1.044,1.75]){
      if(Math.abs(x)<.93&&y<1.12)continue;
      for(let k=0;k<3;k++){
        const c=["#974747","#d6a956","#406f72","#5d6579","#ae7043","#dda774","#854649"][(j*3+k)%7];
        box(library,x-.085+.084*k,y,2.09,.067,.174+.055*Math.sin(j+k),.014,c);
      }
      box(library,x,y-.12,2.11,.305,.031,.037,"#6a5751");
    }
  }
  for(const side of [-1,1]){
    box(library,side*.356,.641,2.186,.684,.941,.056,"#194c5f");
    box(library,side*.356,.641,2.219,.592,.831,.019,"!#ffd990");
    box(library,side*.11,.641,2.251,.034,.285,.021,"#385957");
    box(library,side*.994,.514,2.372,.149,.678,.156,"#246176");
    cyl(library,side*.994,.893,2.372,.104,.104,.132,lamp,8);
    glow(library,side*.994,.91,2.372,.861,0xffc470,.34);
    for(let i=0;i<12;i++){
      const z=(i-5.5)*.332;
      for(let k=0;k<3;k++){
        box(library,side*3.005,.421+.692*k,z,.032,.623,.289,i%3===0?"!#ffcd7b":"#24536d");
      }
    }
  }
  const sign=document.createElement("canvas");sign.width=768;sign.height=96;
  const letter=sign.getContext("2d");letter.fillStyle="#164058";letter.fillRect(0,0,768,96);
  letter.fillStyle="#ffdc92";letter.font="600 60px Arial, sans-serif";letter.textAlign="center";
  letter.fillText("T R O M S Ø    B I B L I O T E K",384,71,728);
  const label=new T.CanvasTexture(sign);label.colorSpace=T.SRGBColorSpace;
  mesh(library,new T.PlaneGeometry(2.71,.34),new T.MeshBasicMaterial({map:label}),0,1.312,2.217);
  box(library,0,1.084,2.343,2.91,.085,.65,"#fdffff");
  for(let j=0;j<12;j++)box(library,0,.04,2.785+j*.239,1.452,.128,.225,j%2?"#b87852":"#d68b55");
  for(const s of [-1,1])for(let j=0;j<3;j++)cyl(library,s*.741,-.381,3.162+j*1.136,.079,.086,1.272,"#81563a",8);
  batch(library);
  for(let j=0;j<150;j++){
    const a=random()*TAU,r=4.85+random()*1.52,x=Math.sin(a)*r,z=Math.cos(a)*r;
    if(Math.abs(x)<2.17||Math.abs(z)<3.98)continue;
    const y=.142+random()*.14;
    cyl(summer,x,y*.5-.072,z,.015,.021,y,"#366858",4);
    oval(summer,x,y-.076,z,.072,.052,.062,pick(["#ffe4cf","#ed6b63","#dcb9ed","#efc355"]));
  }
  // Birch leaves rust in September. Bare crowns remain visible against the snow.
  const trunks=group(world),leaves=group(scene);
  for(let j=0;j<23;j++){
    const a=TAU*j/23,r=25.61+.39*Math.sin(4.7*j);
    const x=r*Math.sin(a),z=r*Math.cos(a),h=1.47+.61*Math.cos(j*2.69);
    between(trunks,[x,-.38,z],[x+.081,h*.82,z],.059,"#e6dcd1",6,.023);
    for(let i=0;i<4;i++){
      const t=i*2.3,bx=x+.285*Math.sin(t),bz=z+.343*Math.cos(t),by=h*(.59+.122*i);
      between(trunks,[x,h*.28,z],[bx,by,bz],.028,"#665353",5,.012);
      const l=mesh(leaves,new T.DodecahedronGeometry(.476,0),["#7e9851","#afc961","#588158","#96c773"][i],bx,by,bz);
      l.scale.set(1,1.295,.951);
    }
  }
  batch(world);batch(iceField);batch(summer);batch(leaves);
  const leafPaint=leaves.children.find(o=>o.isMesh).material.clone();
  leaves.children.find(o=>o.isMesh).material=leafPaint;
  const green=new T.Color("#ffffff"),amber=new T.Color(2,.56,.29);
  function update(s) {
    day.value=s.daylight;night.value=s.dark;
    vehicles.forEach(({car,sign},j)=>{
      const z=sign*((j*11.14+skyTime.value*(1.612+.06*j))%42-21);
      car.position.z=z;car.position.y=height(z)+.086;
      car.rotation.set(-Math.atan((height(z+.3)-height(z-.3))/.6),sign>0?0:PI,0,"XYZ");
    });
    golden.value=Math.exp(-Math.pow((s.altitude-1.84)*.132,2));
    sunDir.value.fromArray(s.direction);
    iceField.visible=s.snow>.47;
    iceField.position.y=-(1-s.snow)*.27;
    summer.visible=s.snow<.47;
    leaves.visible=s.snow<.53;
    leafPaint.color.copy(green).lerp(amber,s.autumn);
    snowfall.value=s.snow;
  }
  return {sky,draw,pine,windows,update,library,bridge,world,iceField,day,night,sunDir,golden};
}
