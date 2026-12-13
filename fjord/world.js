/* Original procedural scene. Distances in metres, Y up, cabin entrance at +Z. */
"use strict";
(() => {
  const {$,icon,btn,say,tool,chime,names,openWatch,panel}=Cabin;
  function noGL() {
    $("fallback").hidden=false;
    for(const id of ["quest","day","home","bay"])$(id).hidden=true;
  }
  if(!window.THREE){noGL();return}
  const T=window.THREE, canvas=$("world"), PI=Math.PI, TAU=PI*2;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v)),mix=(a,b,f)=>a+(b-a)*f;
  let seed=5813;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=arr=>arr[Math.floor(random()*arr.length)];
  const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
  const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  let renderer;
  try {
    renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"low-power"});
  }catch{noGL();return}
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(43,1,.08,200);
  const hemi=new T.HemisphereLight(0xe7f3ff,0xc1949c,1.72);
  const key=new T.DirectionalLight(0xffe7bd,1.65);key.position.set(-4,9,7);
  const fill=new T.DirectionalLight(0x91caff,1.05);fill.position.set(2,4,-7);
  scene.add(hemi,key,fill);
  scene.fog=new T.FogExp2(0x547caa,.012);
  const group=(parent,x=0,y=0,z=0)=>{
    const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g;
  };
  const materials=new Map(), shapes=new Map();
  function mat(c){
    if(c?.isMaterial)return c;
    const lit=typeof c!=="string"||!c.startsWith("!");
    const k=String(c);
    if(!materials.has(k)){
      const color=lit?c:c.slice(1);
      const m=lit?new T.MeshLambertMaterial({color}):new T.MeshBasicMaterial({color});
      m.userData.batch=lit?"lit":"flat";materials.set(k,m);
    }
    return materials.get(k);
  }
  const geo=(key,fn)=>{if(!shapes.has(key))shapes.set(key,fn());return shapes.get(key)};
  function mesh(p,g,c,x=0,y=0,z=0){
    const obj=new T.Mesh(g,mat(c));p.add(obj);obj.position.set(x,y,z);return obj;
  }
  const boxGeo=new T.BoxGeometry(),ballGeo=new T.SphereGeometry(1,18,12);
  function box(p,x,y,z,w,h,d,c){
    const o=mesh(p,boxGeo,c,x,y,z);o.scale.set(w,h,d);return o;
  }
  function soft(p,x,y,z,w,h,d,r,c){
    const g=geo(["soft",w,h,d,r].join(","),()=>{
      const geom=new T.BoxGeometry(w,h,d,4,4,4),a=geom.attributes.position,n=geom.attributes.normal;
      const edge=v(w/2-r,h/2-r,d/2-r),low=edge.clone().negate(),u=v(),off=v();
      for(let i=0;i<a.count;i++){
        u.fromBufferAttribute(a,i);
        off.copy(u);u.clamp(low,edge);off.sub(u).normalize();
        u.addScaledVector(off,r);a.setXYZ(i,u.x,u.y,u.z);n.setXYZ(i,off.x,off.y,off.z);
      }
      return geom;
    });
    return mesh(p,g,c,x,y,z);
  }
  function oval(p,x,y,z,rx,ry,rz,c){
    const o=mesh(p,ballGeo,c,x,y,z);o.scale.set(rx,ry,rz);return o;
  }
  function cyl(p,x,y,z,rt,rb,h,c,n=20){
    const g=geo(["tube",rt/rb,n].join(","),()=>new T.CylinderGeometry(rt/rb,1,1,n));
    const o=mesh(p,g,c,x,y,z);o.scale.set(rb,h,rb);return o;
  }
  function between(p,a,b,r,c,n=12,r2=r){
    const A=v(...a),B=v(...b),mid=A.clone().lerp(B,.5),dir=B.sub(A);
    const o=cyl(p,mid.x,mid.y,mid.z,r2,r,dir.length(),c,n);
    o.quaternion.setFromUnitVectors(v(0,1,0),dir.normalize());return o;
  }
  function beam(p,a,b,width,depth,color){
    const A=v(...a),B=v(...b),mid=A.clone().lerp(B,.5),dir=B.sub(A);
    const o=box(p,mid.x,mid.y,mid.z,width,dir.length(),depth,color);
    o.quaternion.setFromUnitVectors(v(0,1,0),dir.normalize());return o;
  }
  function hoop(p,x,y,z,r,t,c,vertical=false){
    const o=mesh(p,geo("hoop"+r+","+t,()=>new T.TorusGeometry(r,t,6,52)),c,x,y,z);
    if(!vertical)o.rotation.x=PI/2;return o;
  }
  function polygon(p,vertices,c){
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(vertices.flat(),3));g.computeVertexNormals();
    return mesh(p,g,c);
  }
  function curve(p,points,r,color){
    const g=new T.CatmullRomCurve3(points.map(a=>v(...a)));
    return mesh(p,new T.TubeGeometry(g,Math.max(8,points.length*4),r,7,false),color);
  }
  // Collapse each rigid part into at most two opaque draws; leave lights and animation joints independent.
  const batchMat={lit:new T.MeshLambertMaterial({vertexColors:true}),flat:new T.MeshBasicMaterial({vertexColors:true})};
  function batch(root){
    root.updateWorldMatrix(true,true);
    const inverse=root.matrixWorld.clone().invert(),m=new T.Matrix4(),normal=new T.Matrix3(),vec=v();
    const buckets={lit:[],flat:[]};
    root.traverse(o=>{if(o.isMesh&&o.material.userData.batch)buckets[o.material.userData.batch].push(o)});
    for(const [kind,objects] of Object.entries(buckets)){
      if(!objects.length)continue;
      let count=0,nindex=0;
      for(const o of objects){const a=o.geometry;count+=a.attributes.position.count;nindex+=a.index?.count||a.attributes.position.count}
      const positions=new Float32Array(count*3),normals=new Float32Array(count*3),colors=new Float32Array(count*3);
      const indices=count>65535?new Uint32Array(nindex):new Uint16Array(nindex);
      let cursor=0,base=0;
      for(const o of objects){
        const {attributes:a,index}=o.geometry;
        m.multiplyMatrices(inverse,o.matrixWorld);normal.getNormalMatrix(m);
        for(let i=0;i<a.position.count;i++){
          const k=(base+i)*3;
          vec.fromBufferAttribute(a.position,i).applyMatrix4(m).toArray(positions,k);
          vec.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal).toArray(normals,k);
          o.material.color.toArray(colors,k);
        }
        for(let i=0;i<(index?.count||a.position.count);i++)indices[cursor++]=base+(index?index.getX(i):i);
        base+=a.position.count;o.removeFromParent();
      }
      const g=new T.BufferGeometry();
      for(const [name,buf] of Object.entries({position:positions,normal:normals,color:colors}))g.setAttribute(name,new T.BufferAttribute(buf,3));
      g.setIndex(new T.BufferAttribute(indices,1));mesh(root,g,batchMat[kind]);
    }
    return root;
  }
  const gradient=(()=>{
    const layer=document.createElement("canvas");layer.width=layer.height=128;
    const c=layer.getContext("2d"),f=c.createRadialGradient(64,64,0,64,64,64);
    for(const [k,a] of [[0,1],[.22,.72],[.5,.34],[1,0]])f.addColorStop(k,"rgba(255,255,255,"+a+")");
    c.fillStyle=f;c.fillRect(0,0,128,128);return new T.CanvasTexture(layer);
  })();
  function glow(p,x,y,z,r,c,opacity=.55){
    const o=new T.Sprite(new T.SpriteMaterial({map:gradient,color:c,opacity,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
    o.position.set(x,y,z);o.scale.set(r,r,1);p.add(o);return o;
  }
  const shadowPlane=new T.PlaneGeometry();
  function shade(p,x,y,z,w,d,opacity=.6,color=0x2b1220){
    const o=mesh(p,shadowPlane,new T.MeshBasicMaterial({map:gradient,color,opacity,transparent:true,depthWrite:false}),x,y,z);
    o.rotation.x=-PI/2;o.scale.set(w,d,1);return o;
  }
  const skyTime={value:0},sunrise={value:0},festival={value:0};
  const sky=mesh(scene,new T.SphereGeometry(145,36,20),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:{time:skyTime,day:sunrise,magic:festival},
    vertexShader:`varying vec3 dir;
    void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 dir;
    uniform float time,day,magic;
    float hash(vec2 p){return fract(sin(dot(mod(p,372.),vec2(27.17,19.83)))*4387.58);}
    void main(){
      vec3 d=normalize(dir);float y=d.y;float u=atan(d.x,-d.z);
      vec3 night=mix(vec3(.44,.49,.76),vec3(.058,.17,.374),smoothstep(-.13,.125,y));
      night=mix(night,vec3(.013,.044,.157),smoothstep(.12,.39,y));
      vec3 morning=mix(vec3(1.,.725,.568),vec3(.43,.715,.91),smoothstep(-.02,.34,y));
      vec3 c=mix(night,morning,day);
      float t=time*.087; float bands=0.;
      for(int i=0;i<3;i++){
        float k=float(i);
        float sy=.09+.035*k+.049*sin(3.*u+t+k*.65)+.03*cos(7.*u-t*.4+k);
        float q=y-sy+.016*cos(13.*u+1.2*k+t);
        float ray=.82+.15*sin(58.*u+k+t*2.)+.05*sin(159.*u+(.3+k)*t);
        float pulse=smoothstep(-.022,.012,q)*exp(-max(q,0.)*22.)*ray;
        vec3 hue=mix(vec3(.017,.88,.621),vec3(.539,.209,.94),clamp(q*4.+.25*k+.23*sin(5.*u+k),0.,1.));
        c+=(1.-day)*hue*pulse*(.72+.32*magic);
        bands+=pulse;
      }
      vec2 grid=vec2(u,y)*vec2(115.,127.);
      float stars=step(.953,hash(floor(grid)))*(1.-smoothstep(.025,.218,length(fract(grid)-.5)));
      c+=(1.-day)*stars*(.77+.23*sin(1.8*time+grid.x))*smoothstep(.025,.18,y);
      float s=length(d-normalize(vec3(.205,.103,-1.)));
      c+=vec3(1.,.84,.64)*(.35*exp(-s*13.)+.85*(1.-smoothstep(.029,.031,s)));
      gl_FragColor=vec4(c,1.);
    }`
  }));
  sky.renderOrder=-20;sky.frustumCulled=false;
  const water=mesh(scene,new T.PlaneGeometry(200,200),new T.ShaderMaterial({
    uniforms:{time:skyTime,day:sunrise,magic:festival},
    vertexShader:`varying vec3 pos;void main(){vec4 p=modelMatrix*vec4(position,1.);pos=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:`varying vec3 pos; uniform float time,day,magic;
    float hash(vec2 p){return fract(sin(dot(p,vec2(46.6,13.51)))*2186.59);}
    void main(){
      vec2 q=pos.xz;float t=time*.44;
      float n=sin(q.x*1.21+q.y*3.18+t)+sin(q.y*6.5-t*.56+sin(q.x+q.y*1.6)*.82);
      float wave=floor(n*2.)*.25;
      vec3 low=mix(vec3(.026,.169,.312),vec3(.089,.42,.555),day);
      vec3 col=low+(wave+.8)*vec3(.031,.081,.095);
      float lines=sin(21.*q.y+.9*sin(q.x*1.66+t)+.83*cos(q.x*3.11-t));
      float flicker=hash(floor(vec2(q.x*.8,q.y*4.)));
      float r=smoothstep(.929,1.,lines)*step(.62,flicker);
      col+=r*vec3(.35,.58,.57)*(.6+.4*sin(3.*q.y+t*2.));
      float f=length(cameraPosition-pos);
      col+=.19*vec3(.43,.94,1.)*max(0.,sin(q.x*.82+wave))*(.5+magic*.5);
      gl_FragColor=vec4(mix(col,vec3(.48,.646,.775),smoothstep(14.,75.,f)),1.);
    }`
  }),0,-.95,0);water.rotation.x=-PI/2;
  const back=group(scene);
  // Three rings of folded, snow-capped mountain ridges.
  function mountain(x,z,h,w,near){
    const peak=[x+random()*w*.22,h,z],N=9;
    let base=[],snow=[];
    for(let j=0;j<N;j++){
      const a=TAU*j/N,k=.74+random()*.44,edge=[x+w*Math.sin(a)*k,-1.85,z+w*Math.cos(a)*k];
      const f=.2+random()*.41;
      base.push(edge);snow.push([mix(peak[0],edge[0],f),mix(h,-1.85,f),mix(peak[2],edge[2],f)]);
    }
    for(let j=0;j<N;j++){
      const k=(j+1)%N;
      const stone=pick(near?["#374f76","#46648d","#597fa6","#6784a9"]:["#7c91bf","#748fba","#9aaed0"]);
      polygon(back,[peak,snow[j],snow[k]],pick(["#bacfeb","#f7f4ff","#d7eaff"]));
      polygon(back,[snow[j],base[j],base[k],snow[j],base[k],snow[k]],stone);
    }
  }
  for(let i=0;i<32;i++){
    const a=TAU*i/32,x=56*Math.sin(a),z=56*Math.cos(a);
    mountain(x,z,3.5+random()*4.45,8.6+random()*4,false);
    mountain(x*.62,z*.62,1.41+random()*3.08,5.1+random()*3.7,true);
  }
  function pine(p,x,y,z,h){
    cyl(p,x,y+h*.19,z,h*.027,h*.048,h*.38,"#654140",7);
    for(let j=0;j<3;j++){
      const w=(.242-j*.039)*h,mid=y+(.35+j*.211)*h;
      cyl(p,x,mid,z,0,w,.47*h,"#154654",9);
      cyl(p,x,mid+.06*h,z,0,w*.95,.42*h,"#d1f0fc",9);
    }
  }
  for(let i=0;i<85;i++){
    const a=random()*TAU,d=13+random()*15,x=Math.sin(a)*d,z=Math.cos(a)*d;
    const r=.3+random()*1.35;
    const ice=cyl(back,x,-.94,z,.87*r,r,.13+random()*.22,"#b9e8fc",6);
    ice.scale.z*=.5+random()*.4;ice.rotation.y=a;
  }
  const windows="!#ffe295";
  for(let i=-12;i<=12;i++){
    const x=i*2.45,z=-24+Math.sin(i*.84)*1.7;
    cyl(back,x,-.76,z,2.9,3.2,.77,"#a4c8de",8);
    pine(back,x+.7,-.42,z+1.5,1+random()*1.45);
    if(random()<.24)continue;
    const u=group(back,x,-.38,z);u.rotation.y=random()*.35-.175;
    const h=.94+random()*.64;
    box(u,0,h*.5,0,1.48,h,1.35,pick(["#bd6647","#95454c","#d9aa64","#527e8c"]));
    for (const s of [-1,1])box(u,s*.405,h+.16,0,1.06,.18,1.6,"#dae8fe").rotation.z=-s*.59;
    for(const s of [-1,1])box(u,s*.41,.54,.683,.29,.38,.03,windows);
    box(u,0,h+.46,.43,.22,.6,.2,"#714953");
  }
  batch(back);
  const pier=group(scene),shore=group(scene),house=group(scene),facade=group(scene),interior=group(scene);
  const snow="#edf8ff",ice="#81b9d2",wood="#995132",cedar="#bd7041",oak="#da9457",gold="#e8ad60",
    chocolate="#593336",ink="#263040",navy="#2e5066",linen="#ffe2b9",teal="#288889",coral="#e06245",bulb="!#ffe6ad",aqua="!#70ffec";
  const warmDeck=["#bd714b","#b76946","#c97d50","#cc8056","#bc7050","#d1845a"];
  const bookColors=[teal,coral,"#ad4d39","#335271","#d4b24c","#aec3a9","#895063",linen];
  for(const [x,z,r] of [[0,0,7.5],[-5,-1.1,4.15],[5,0,4.05],[3,3.9,2.85],[-4,3.75,3.4]]){
    cyl(shore,x,-.74,z,r*.96,r,1.03,ice,12);cyl(shore,x,-.23,z,r*.95,r*.98,.31,snow,12);
  }
  for(const [x,z,h] of [[-7,1,4.4],[-7.6,2.6,2.63],[-6.5,4.1,2.05],[-6.4,-3.4,5],[6.6,2.2,4],[7.7,1,3.3],[6,-4,3.9],[6.5,4.3,1.75],[-4,-5,1.6],[8.3,-.9,2.12]]){
    pine(shore,x,-.14,z,h);
    oval(shore,x,-.09,z,h*.26,.28,h*.3,snow);
  }
  for(let i=0;i<33;i++){
    const angle=random()*TAU,r=8.35+random()*4.8;
    const x=r*Math.sin(angle),z=r*Math.cos(angle);
    if((Math.abs(x)<2.1&&z>0)||(x>1.3&&x<9.5&&z>6.2))continue;
    const sz=.48+random()*1.3;
    const rock=cyl(shore,x,-.93,z,sz*.66,sz,.7+random()*.6,pick([ice,"#588199","#6691bc"]),7);
    const cap=cyl(shore,x,-.94+rock.scale.y/2,z,sz*.59,sz*.69,.16,snow,7);
    rock.rotation.y=cap.rotation.y=random()*PI;
  }
  for(let i=0;i<23;i++){
    const z=3.8+i*.296;
    box(pier,0,-.11-Math.max(0,i-10)*.029,z,2.23,.12,.284,pick(warmDeck));
    if(i%6===4){
      for(const s of [-1,1]){
        cyl(pier,s*1.15,-.55,z,.09,.13,1.84,wood,9);
        cyl(pier,s*1.15,.4,z,.135,.135,.09,snow,10);
      }
    }
  }
  for(const s of [-1,1]){
    for(const z of [4.7,7.9]){
      const x=s*1.43;
      cyl(pier,x,.4,z,.074,.104,1.19,chocolate);
      cyl(pier,x,1.14,z,.16,.14,.33,bulb,6);
      cyl(pier,x,1.39,z,.026,.245,.17,navy,6);glow(pier,x,1.14,z,1.28,0xffb34d);
    }
  }
  batch(pier);
  const porch=group(scene);
  for(let i=0;i<17;i++){
    const z=3.815+i*.34;
    box(porch,0,-.104,z,2.88,.113,.33,i%2?wood:cedar);
    for(const s of [-1,1]){
      if(i%5===1){
        cyl(porch,s*1.483,.157,z,.093,.104,.458,wood,9);
        cyl(porch,s*1.483,.394,z,.119,.113,.077,snow,10);
      }
      if(i%5===0){
        const a=group(porch,s*1.986,-.069,z);
        oval(a,0,0,0,.572,.162,.595,snow);
        pine(a,0,.027,0,.99+(i%3)*.36);
      }
    }
  }
  batch(porch);
  batch(shore);
  const boat=group(scene,6.07,-.65,8.35);
  boat.rotation.y=-.07;
  const hull=cyl(boat,0,.04,0,.93,.61,.56,coral,10);hull.scale.x*=1.86;
  cyl(boat,0,.33,0,.94,.96,.1,linen,10).scale.x*=1.86;
  box(boat,-.26,.69,0,1.33,.74,1.08,"#ffd996");
  box(boat,-.24,1.09,0,1.53,.1,1.3,navy);
  for(const side of [-1,1]){
    for(let i=0;i<3;i++)box(boat,i*.41-.65,.83,.552*side,.314,.3,.04,navy);
    box(boat,.425,.83,.26*side,.04,.28,.39,navy);
    for (const x of [-.98,.5])hoop(boat,x,.12,side*.84,.18,.06,ink,true);
  }
  cyl(boat,-.56,1.35,0,.145,.16,.47,ink);
  cyl(boat,.22,1.54,0,.023,.032,.93,wood);
  polygon(boat,[[.2,1.96,.02],[-.36,1.81,.02],[.2,1.68,.02]],coral);
  oval(boat,.22,2,0,.074,.074,.074,bulb);glow(boat,.22,2,0,.75,0xffc657);
  batch(boat);
  // Eleven staggered snow-white folds frame the glazed gable. Open the front in cabin mode.
  box(house,0,-.265,0,11.98,.48,7.75,chocolate);
  for(let row=0;row<23;row++){
    const z=-3.65+row*.33;
    let start=-5.88;
    while(start<5.845){
      const w=Math.min(1.7+random()*3.9,5.88-start);
      box(house,start+w/2,-.065,z,w-.009,.13,.32,pick(warmDeck));start+=w;
    }
  }
  for(const s of [-1,1]){
    box(house,s*5.84,1.07,0,.17,2.23,7.54,snow);
    for(let i=0;i<17;i++)box(house,s*5.72,1.05,i*.448-3.59,.1,2.1,.432,i%2?cedar:"#aa5b38");
    box(house,s*5.712,2.11,0,.103,.16,7.6,snow);
    for(let i=0;i<11;i++){
      const z=-3.53+i*.709,high=7.84+Math.abs(i-5)*.146;
      beam(house,[0,high,z],[s*6.18,.24,z],.224,.685,snow);
      beam(house,[0,high-.22,z],[s*5.84,.53,z],.115,.63,i%2?wood:cedar);
      beam(house,[0,high-.32,z+.29],[s*5.83,.42,z+.29],.127,.103,oak);
      beam(house,[0,high+.04,z+.33],[s*6.26,.29,z+.33],.132,.056,"#d4e5f9");
    }
    beam(house,[0,8.56,3.97],[s*6.21,.15,3.97],.38,.31,snow);
    beam(house,[0,8.22,3.89],[s*5.94,.22,3.89],.105,.14,bulb);
    beam(house,[0,8.04,-3.59],[s*5.72,.44,-3.59],.25,.34,chocolate);
  }
  box(house,0,7.54,0,.22,.27,7.4,wood);
  for(let i=-5;i<=5;i++){
    const h=7.84-Math.abs(i)*1.34;
    const x=i*1.03;
    box(house,x,h/2,-3.59,.085,h,.105,navy);
    box(house,x-.032,h/2,-3.526,.035,h,.035,oak);
  }
  for(const y of [.47,2.96,5.45]){
    box(house,0,y,-3.61,11.43-y*1.438,.085,.12,navy);
  }
  box(house,0,.23,-3.59,11.52,.45,.28,wood);
  box(house,0,.5,-3.59,11.52,.12,.45,oak);
  cyl(house,-3.78,3.8,-1.74,.176,.176,1.74,ink);
  cyl(house,-3.78,4.67,-1.74,.261,.245,.125,navy);
  cyl(house,-3.78,4.752,-1.74,.222,.251,.052,snow);
  batch(house);
  const frontGlass=new T.MeshBasicMaterial({color:0x164267,transparent:true,opacity:.21,side:T.DoubleSide,depthWrite:false});
  polygon(facade,[[-5.9,0,3.75],[5.9,0,3.75],[0,8.2,3.75]],frontGlass);
  for(let i=-5;i<=5;i++){
    const h=8.29-1.41*Math.abs(i);
    box(facade,i*1.05,h/2,3.81,.069,h,.11,"#355169");
  }
  for(const y of [1.04,2.74,4.22,5.57])box(facade,0,y,3.81,11.9-y*1.4,.07,.1,navy);
  box(facade,0,4.97,3.96,.185,4.68,.16,snow);box(facade,0,5.7,3.96,2.58,.197,.16,snow);
  box(facade,0,4.97,4.05,.074,4.55,.045,bulb);box(facade,0,5.7,4.05,2.41,.08,.045,bulb);
  for(const s of [-1,1]){
    box(facade,s*.52,1.25,3.98,1.014,2.5,.115,wood);
    box(facade,s*.52,1.6,4.05,.73,1.46,.05,windows);
    box(facade,s*.52,1.6,4.085,.06,1.46,.06,chocolate);
    box(facade,s*.175,.87,4.088,.069,.34,.11,gold);
  }
  box(facade,0,2.6,4.01,2.45,.22,.69,snow);batch(facade);
  // Woven rug, curved armchair, books, a wood stove and hanging lights.
  const rug=group(interior,0,.012,.63);rug.scale.z=.703;
  for(const [r,h,c] of [[3.45,.006,"#673743"],[3.36,.01,"#e49d6c"],[3.26,.013,"#954f42"],
                         [3.2,.017,"#143e54"],[2.84,.02,"#eab574"],[2.78,.024,"#21706f"],
                         [2.7,.028,"#184b5b"],[2.49,.031,"#256370"]]){
    cyl(rug,0,h,0,r,r,.006,c,64);
  }
  for(let i=0;i<48;i++){
    const a=TAU*i/48;
    const d=box(rug,Math.cos(a)*3.02,.036,Math.sin(a)*3.02,.178,.014,.178,i%2?gold:linen);
    d.rotation.y=PI/4-a;
  }
  for(let i=0;i<12;i++){
    const a=TAU*i/12;box(rug,Math.cos(a)*2.33,.04,Math.sin(a)*2.33,.11,.014,.11,teal).rotation.y=PI/4-a;
  }
  function books(p,x,y,z,count){
    let off=x;
    for(let i=0;i<count;i++){
      const h=.306+random()*.217,w=.098+random()*.111,c=pick(bookColors);
      box(p,off+w/2,y+.5*h,z,w,h,.285,c);
      if(i%3!==0)box(p,off+w/2,y+h*.73,z+.146,w*.82,.022,.013,gold);
      off+=w+.018;
    }
  }
  function shelf(x,y,z,rot){
    const p=group(interior,x,y,z);p.rotation.y=rot;
    box(p,0,1.32,-.28,1.76,2.64,.095,chocolate);
    for(const s of [-1,1])box(p,s*.88,1.33,0,.106,2.66,.62,oak);
    for(let i=0;i<5;i++){
      box(p,0,.14+i*.61,0,1.83,.1,.63,i===4?oak:cedar);
      if(i!==2)books(p,-.78,.19+i*.61,.056,8);
      else{
        books(p,-.78,.19+i*.61,.056,4);
        for(let j=0;j<3;j++)box(p,.44,.25+i*.61+j*.115,.07,.54,.107,.35,pick(bookColors));
      }
    }
    plant(p,-.32,2.65,0,.72);
    shade(p,0,.012,.1,2.86,1.84);
  }
  function plant(p,x,y,z,scale=1) {
    const g=group(p,x,y,z);g.scale.setScalar(scale);
    cyl(g,0,.22,0,.245,.166,.44,"#c76446",12);cyl(g,0,.43,0,.267,.26,.112,linen,12);
    cyl(g,0,.5,0,.23,.23,.019,chocolate,12);
    for(let i=0;i<11;i++){
      const a=TAU*i/11,k=.22+random()*.6;
      const b=group(g);b.rotation.y=a;
      oval(b,0,.49+k*.36,k*.33,.114,k*.58,.081,pick(["#2f745c","#4e956a","#64a267"])).rotation.x=.38+i%4*.24;
    }
  }
  shelf(3.43,0,-2.38,-.36);
  const stove=group(interior,-3.72,0,-1.55);stove.rotation.y=.29;
  shade(stove,0,.01,.1,3.88,2.58);
  soft(stove,0,.1,0,1.98,.2,1.46,.078,"#644443");
  for(const s of [-1,1])for(const z of [-.37,.34])cyl(stove,.58*s,.29,z,.103,.082,.36,ink);
  soft(stove,0,1,0,1.54,1.27,1.07,.12,ink);
  soft(stove,0,1.64,0,1.68,.153,1.17,.057,navy);
  cyl(stove,0,2.46,-.235,.176,.176,1.86,ink);
  for(const y of [1.83,2.44,3.22])cyl(stove,0,y,-.235,.21,.21,.123,navy);
  soft(stove,0,.99,.548,1.26,1.01,.083,.04,gold);
  soft(stove,0,1,.595,1.168,.929,.065,.03,"#341d2b");
  soft(stove,0,.973,.634,1.027,.79,.022,.009,"!#ce481c");
  for(const s of [-1,1]){
    between(stove,[-.45,.68,.67],[.41,.74,.68],.084,chocolate);
    between(stove,[s*.3,.68,.7],[-s*.34,.82,.68],.047,wood);
  }
  const flames=group(scene,-3.72,0,-1.55);flames.rotation.y=.29;
  for(let j=0;j<7;j++){
    const h=.2+random()*.26;
    const flame=oval(flames,(j-3)*.13,.92,.71,.107,h*.7,.071,j%2?"!#fff1a4":"!#ffb32b");
    flame.rotation.z=.32*Math.sin(j*2.6);flame.userData.height=h;
  }
  const fireGlow=glow(scene,-3.48,1,-.64,3.25,0xff6d0d,.56);
  const fireLight=new T.PointLight(0xff7837,5,5,1.6);fireLight.position.set(-3.35,1,-.25);scene.add(fireLight);
  const hearth=group(interior,-2.65,0,-2.61);
  for(let j=0;j<8;j++){
    const x=(j%3-1)*.31,y=.15+Math.floor(j/3)*.275;
    cyl(hearth,x,y,0,.15,.15,.8,wood,10).rotation.x=PI/2;
    cyl(hearth,x,y,.41,.125,.126,.02,oak,10).rotation.x=PI/2;
  }
  const chair=group(interior,3.98,0,.56);chair.rotation.y=-.69;
  shade(chair,0,.014,0,3.47,2.89);
  for(const s of [-1,1])for(const z of [-.49,.44])between(chair,[s*.67,.04,z],[s*.55,.55,z*.84],.083,wood,10);
  soft(chair,0,.58,0,1.68,.44,1.5,.19,"#b24b34");
  soft(chair,0,.84,.06,1.48,.245,1.32,.102,"#e58b52");
  soft(chair,0,1.27,-.626,1.76,1.53,.47,.22,"#d8623c").rotation.x=-.17;
  for(const s of [-1,1])soft(chair,s*.782,.962,-.047,.37,.71,1.49,.176,"#d76c40");
  const pillow=group(chair,0,1.32,-.23);pillow.rotation.set(-.23,0,.135);
  soft(pillow,0,0,0,.826,.827,.34,.161,linen);
  box(pillow,0,0,.176,.38,.38,.012,teal).rotation.z=PI/4;
  box(pillow,0,0,.189,.18,.18,.012,linen).rotation.z=PI/4;
  const table=group(interior,3.48,0,2.14);
  shade(table,0,.016,0,2.1,1.34);
  for(let i=0;i<3;i++){
    const a=TAU*i/3;
    between(table,[.38*Math.cos(a),0,.38*Math.sin(a)],[.23*Math.cos(a),.66,.23*Math.sin(a)],.058,wood);
  }
  cyl(table,0,.68,0,.575,.533,.115,oak);
  for(let i=0;i<2;i++)box(table,-.173,.79+i*.113,.046,.453,.108,.59,[teal,coral][i]).rotation.y=.21*(i+1);
  cyl(table,.23,.87,.046,.119,.105,.267,linen);cyl(table,.23,1.007,.046,.097,.097,.006,chocolate);
  hoop(table,.345,.88,.044,.071,.021,linen,true);
  plant(interior,-4.63,0,1.18,1.69);
  plant(interior,2.53,0,-2.88,.97);
  const tree=group(interior,-4.56,.047,2.06);
  pine(tree,0,0,0,2.52);shade(tree,0,.013,0,2.26,1.66);
  for(let j=0;j<16;j++){
    const y=.65+j*.096,a=j*2.27,r=.62-(y-.65)*.266;
    oval(tree,Math.sin(a)*r,y,Math.cos(a)*r,.079,.079,.079,pick([coral,gold,bulb]));
  }
  // Two drooping festoon cords, with a split at the centre.
  for(const s of [-1,1]){
    let prev;
    for(let i=0;i<=12;i++){
      const f=i/12,x=3.91*s*f,y=5.12-2.81*f-.34*Math.sin(f*PI),z=-2.18+.21*Math.sin(f*PI);
      if(prev)between(interior,prev,[x,y,z],.014,chocolate,6);
      prev=[x,y,z];
      if(i===0)continue;
      cyl(interior,x,y-.047,z,.03,.036,.091,wood,8);
      oval(interior,x,y-.124,z,.058,.086,.058,bulb);
      glow(interior,x,y-.14,z,.59,0xffb95b,.62);
    }
  }
  function lamp(x,y,z,r){
    between(interior,[x,4.12,z],[x,y,z],.017,chocolate);
    cyl(interior,x,y+.09,z,r*.2,r*.2,.26,wood);
    cyl(interior,x,y-.12,z,r*.43,r,.395,"#d28543",18);
    cyl(interior,x,y-.329,z,r*1.019,r*1.011,.051,bulb);
    oval(interior,x,y-.332,z,r*.31,r*.254,r*.31,bulb);
    glow(interior,x,y-.42,z,r*4,0xffb95a,.5);
  }
  lamp(-2.94,3.65,.49,.484);lamp(2.92,3.79,.9,.438);
  batch(interior);
  const consoleBase=group(scene,0,.05,-1.15);
  shade(consoleBase,0,.012,0,2.5,1.85);
  cyl(consoleBase,0,.122,0,.86,.966,.233,ink,32);
  cyl(consoleBase,0,.234,0,.835,.85,.071,gold,32);
  cyl(consoleBase,0,.454,0,.669,.8,.411,navy,32);
  for(let i=0;i<20;i++){
    const a=i*TAU/20;
    between(consoleBase,[Math.cos(a)*.79,.27,Math.sin(a)*.79],[Math.cos(a)*.66,.644,Math.sin(a)*.66],.019,teal,6);
  }
  cyl(consoleBase,0,.676,0,.96,.805,.183,ink,36);
  cyl(consoleBase,0,.765,0,.951,.96,.074,oak,36);
  cyl(consoleBase,0,.818,0,.775,.775,.035,"#065e72",36);
  hoop(consoleBase,0,.86,0,.689,.035,aqua);
  hoop(consoleBase,0,.856,0,.519,.012,aqua);
  batch(consoleBase);
  const hologram=group(scene,0,1.66,-1.15);
  const haze=new T.MeshBasicMaterial({color:0x35ebdf,transparent:true,opacity:.11,side:T.DoubleSide,blending:T.AdditiveBlending,depthWrite:false});
  mesh(consoleBase,new T.CylinderGeometry(.848,.527,1.078,32,1,true),haze,0,1.397,0);
  glow(consoleBase,0,1.37,.028,2.68,0x18f3eb,.37);
  const screenLight=new T.PointLight(0x47f9ff,2.4,3.9,2);screenLight.position.set(0,1.25,-.8);scene.add(screenLight);
  const holographInk="!#cafffb";
  mesh(hologram,new T.CircleGeometry(.582,52),new T.MeshBasicMaterial({color:0x035069,transparent:true,opacity:.82,depthWrite:false}),0,0,-.028);
  hoop(hologram,0,0,0,.585,.018,aqua,true);
  const line=[[-.68,0],[-.369,0],[-.26,.13],[-.136,-.176],[.02,.327],[.172,-.25],[.29,.033],[.399,0],[.676,0]];
  for(let i=1;i<line.length;i++)between(hologram,[...line[i-1],.021],[...line[i],.021],.028,holographInk,8);
  for(const s of [-1,1]){
    const ring=hoop(hologram,0,s*.09,0,.83,.014,aqua);
    ring.rotation.z=.27*s;ring.rotation.x=-.12;
    oval(hologram,.82*s,.114*s,.035,.056,.056,.056,holographInk);
  }
  batch(hologram);
  const spin=group(hologram);
  for(let j=0;j<36;j++){
    const a=TAU*j/36;
    box(spin,.675*Math.sin(a),.675*Math.cos(a),0,.024,j%3?.045:.095,.022,j%3?aqua:holographInk).rotation.z=-a;
  }
  batch(spin);
  // Render a miniature knitted traveller with its own articulated limbs.
  function traveller(index,x,z){
    const first=index===0,skin=first?"#f5bb95":"#ffd0a2",hair=first?"#422b2b":"#61362b";
    const coat=first?"#277b85":"#cf423e",scarf=first?"#f3a539":"#ffe4c1",hat=first?"#224568":"#ea8260",welt=first?"#2d617f":"#ab3e3d";
    const root=group(scene,x,.062,z),body=group(root);
    const face=group(body,0,1.624,0),eyes=group(face,0,.008,0),outfit=group(body);
    const arms=[],legs=[];
    shade(root,0,.012,0,1.81,1.24,.74);
    for(const s of [-1,1]){
      const leg=group(root,s*.196,.573,0);legs.push(leg);
      cyl(leg,0,-.16,0,.145,.147,.398,first?navy:"#674552");
      soft(leg,0,-.44,.054,.342,.262,.466,.116,chocolate);
      cyl(leg,0,-.328,.014,.177,.167,.101,first?wood:gold);
      soft(leg,0,-.532,.055,.356,.085,.477,.038,ink);
      batch(leg);
      const arm=group(body,s*.365,1.12,0);arms.push(arm);
      arm.rotation.z=s*.226;
      oval(arm,0,-.204,0,.143,.313,.154,coat);
      cyl(arm,0,-.382,0,.144,.133,.102,scarf);
      oval(arm,0,-.498,.018,.121,.141,.129,skin);
      if(s===1){
        cyl(arm,0,-.409,0,.148,.148,.123,ink);
        soft(arm,0,-.41,.141,.194,.174,.067,.028,navy);
        soft(arm,0,-.41,.179,.147,.127,.014,.006,aqua);
      }
      batch(arm);
    }
    cyl(outfit,0,.887,0,.353,.448,.679,coat,24);
    cyl(outfit,0,.613,0,.442,.455,.109,welt,24);
    for(let i=0;i<19;i++){
      const a=TAU*i/19;
      const q=group(outfit,Math.sin(a)*.429,.766,Math.cos(a)*.429);q.rotation.y=a;
      box(q,0,0,0,.076,.076,.017,scarf).rotation.z=PI/4;
    }
    for(const h of [.684,.85])cyl(outfit,0,h,0,.46-.14*(h-.55),.46-.14*(h-.55),.022,scarf,28);
    oval(outfit,0,1.187,0,.441,.166,.407,scarf);
    soft(outfit,-.216,1.029,.362,.176,.354,.097,.048,scarf).rotation.z=-.148;
    soft(outfit,-.233,.891,.365,.178,.055,.106,.022,welt).rotation.z=-.148;
    batch(outfit);
    const skull=group(face);
    if(!first){
      oval(skull,0,-.075,-.177,.565,.593,.43,hair);
      for(const s of [-1,1]){
        oval(skull,s*.456,-.122,.002,.151,.414,.251,hair).rotation.z=.119*s;
        oval(skull,s*.446,-.469,.145,.113,.226,.147,hair).rotation.z=-.19*s;
        oval(skull,s*.452,-.479,.231,.121,.057,.102,hat);
      }
    }
    oval(skull,0,.058,-.065,.561,.538,.503,hair);
    oval(skull,0,-.019,.04,.516,.478,.48,skin);
    for(const s of [-1,1]){
      oval(skull,s*.486,-.058,.042,.109,.128,.094,skin);
      oval(skull,s*.303,-.136,.424,.09,.045,.026,"#ef8d7e").rotation.y=s*.56;
      oval(eyes,s*.194,-.038,.49,.041,.063,.026,"#2b2025").rotation.y=s*.345;
      oval(eyes,s*.192-.012,-.016,.514,.012,.013,.008,"!#fff3df");
      oval(skull,s*.192,.084,.483,.069,.014,.018,hair).rotation.y=.42*s;
    }
    curve(skull,[[-.069,-.162,.489],[0,-.194,.492],[.069,-.162,.489]],.013,"#723434");
    const bangs=first?[[-.314,.149,.132,.219],[-.127,.206,.181,.172],[.074,.235,.176,.11],[.323,.154,.122,.196]]:
      [[-.344,.127,.126,.231],[-.197,.218,.164,.122],[.064,.265,.143,.102],[.27,.177,.192,.154],[.395,.066,.086,.174]];
    for(const [bx,by,rx,ry] of bangs)oval(skull,bx,by,.397-Math.abs(bx)*.203,rx,ry,.119,hair).rotation.z=first?-.51:.47;
    const beanie=group(skull,0,.347,-.048);beanie.rotation.z=first?-.058:.096;
    oval(beanie,0,.078,0,.592,.442,.568,hat);
    cyl(beanie,0,.004,0,.622,.624,.2,welt,36);
    for(let i=0;i<37;i++){
      const a=TAU*i/37;
      cyl(beanie,Math.sin(a)*.614,.001,Math.cos(a)*.614,.023,.023,.186,i%2?hat:welt,7);
    }
    soft(beanie,0,0,.637,.242,.124,.036,.016,linen);
    box(beanie,0,0,.661,.069,.069,.011,coat).rotation.z=PI/4;
    oval(beanie,0,.526,.004,.172,.163,.169,scarf);
    batch(skull);batch(eyes);
    root.rotation.y=first?.172:-.209;
    root.scale.setScalar(first?1.044:1);
    return {root,body,face,eyes,arms,legs,home:[x,z]};
  }
  const people=[traveller(0,-1.47,.48),traveller(1,1.47,.48)];
  const cat=group(scene,0,.064,1.81),fur="#ea8938",cream="#fff0ce",stripe="#ad4925";
  const torso=group(cat),head=group(cat,0,.716,.17),tail=group(cat,.21,.23,-.26),catEyes=group(head);
  shade(cat,0,.012,0,1.76,1.14,.71);
  oval(torso,0,.358,-.07,.336,.363,.381,fur);
  oval(torso,0,.324,.139,.245,.284,.19,cream);
  for (const s of [-1,1]){
    oval(torso,s*.142,.149,.172,.104,.175,.123,cream);
    oval(torso,s*.154,.081,.256,.122,.084,.131,cream);
    oval(torso,s*.246,.145,-.053,.145,.138,.147,fur);
    const ear=group(head,s*.244,.275,.001);ear.rotation.z=-.35*s;
    cyl(ear,0,.02,0,.012,.175,.321,fur,4).rotation.y=PI/4;
    cyl(ear,0,.035,.043,.01,.105,.218,"#ffb1a1",4).rotation.y=PI/4;
    oval(head,s*.104,-.108,.262,.154,.129,.089,cream);
    oval(catEyes,s*.174,.005,.275,.037,.058,.035,"#302025");
    oval(catEyes,s*.178,.026,.303,.011,.013,.009,"!#ffffff");
    for(let j=0;j<3;j++){
      between(head,[s*.179,-.097-j*.035,.346],[s*.459,-.066-j*.079,.297],.006,cream,6);
    }
    for(let j=0;j<2;j++)oval(head,s*.32,.045-j*.094,.133,.097,.024,.042,stripe).rotation.y=-s*.49;
  }
  batch(catEyes);
  oval(head,0,0,0,.419,.327,.313,fur);
  oval(head,0,-.063,.346,.049,.031,.026,"#70382b");
  for(let j=-1;j<2;j++)oval(head,j*.086,.216,.218,.039,.108,.035,stripe).rotation.x=-.73;
  curve(head,[[-.066,-.127,.348],[-.036,-.15,.353],[0,-.121,.346],[.036,-.15,.353],[.066,-.127,.348]],.009,chocolate);
  oval(torso,0,.464,.108,.311,.063,.242,teal);oval(torso,0,.42,.36,.059,.063,.042,gold);
  curve(tail,[[0,0,0],[.299,-.097,.015],[.545,-.03,.053],[.652,.181,.184],[.627,.365,.226]],.088,fur);
  curve(tail,[[.633,.338,.219],[.593,.409,.232],[.505,.428,.253]],.089,cream);
  oval(tail,.51,.428,.254,.089,.089,.089,cream);
  batch(tail);batch(head);batch(torso);
  const auroraDance=group(scene);
  for(let j=0;j<36;j++){
    const w=group(auroraDance);
    const tone=j%3===1?bulb:aqua;
    box(w,0,0,0,.045,.22,.04,tone);
    box(w,0,0,0,.17,.045,.04,tone);
    batch(w);
    w.userData.index=j;
  }
  const flakesN=460,positions=new Float32Array(flakesN*3);
  for(let i=0;i<flakesN;i++){
    positions[i*3]=(random()-.5)*37;positions[i*3+1]=random()*17;
    positions[i*3+2]=(random()-.5)*33;
    if(Math.abs(positions[i*3])<6.6&&Math.abs(positions[i*3+2])<4.5)positions[i*3+2]-=9;
  }
  const snowGeo=new T.BufferGeometry();
  snowGeo.setAttribute("position",new T.BufferAttribute(positions,3));
  const flakes=new T.Points(snowGeo,new T.PointsMaterial({color:0xf5ffff,map:gradient,size:.148,transparent:true,opacity:.91,depthWrite:false}));
  flakes.frustumCulled=false;scene.add(flakes);
  const ray=new T.Raycaster(), cursor=new T.Vector2(),plane=new T.Plane(v(0,1,0),-.052);
  const targets=[],pins=[],keys=new Set();
  const aim=group(scene);hoop(aim,0,.082,0,.23,.018,aqua);aim.visible=false;
  let outside=false,azimuth=0,tilt=0,zoom=1,width=1,height=1,daylight=false;
  let clock=0,time=0,last=0,catJump=-10,boatWave=-10,selected=0,goal=null;
  let stars=0,celebrate=-10;
  const gathered=[false,false,false];
  const cam={a:0,el:.19,dist:11,x:0,y:1.85,z:0},focus=v();
  const point=(root,x,y,z)=>group(root,x,y,z);
  function pin(anchor,kind,label,symbol,onClick,where=false){
    const el=btn(label,onClick,symbol,"pin"+(kind==="star"?" star":""));
    el.dataset.kind=kind;
    if(kind==="star")el.setAttribute("aria-label","采集星光");
    $("pins").append(el);
    const item={anchor,el,where,kind};pins.push(item);return item;
  }
  function hit(obj,action,where=false){targets.push({obj,action,where})}
  function focusPerson(i){
    selected=i;
    openWatch(i);
  }
  const namePins=people.map((actor,i)=>{
    const action=()=>focusPerson(i);hit(actor.root,action);
    return pin(point(actor.root,0,2.78,0),"person",names[i],"watch",action);
  });
  function pet(){
    catJump=clock;chime([659,988,784]);
    say([names[2]+" 蹭了蹭你的手。",names[2]+" 轻轻打起了呼噜。",names[2]+" 仰起头，眯了眯眼。"][Math.floor(random()*3)]);
  }
  hit(cat,pet);
  const catPin=pin(point(cat,0,1.354,.08),"cat",names[2],"paw",pet);
  window.addEventListener("nameschange",()=>{
    [...namePins,catPin].forEach(({el},i)=>el.replaceChildren(icon(i===2?"paw":"watch"),document.createTextNode(names[i])));
  });
  const seeWatch=()=>openWatch(selected);
  hit(consoleBase,seeWatch);hit(hologram,seeWatch);
  pin(point(consoleBase,0,2.657,0),"console","投影台","pulse",seeWatch);
  function ringBell(){boatWave=clock;chime([330,493.88,659,988]);say("小船在海湾里摇了摇。")}
  hit(boat,ringBell,true);hit(facade,()=>change(false),true);
  pin(point(facade,0,2.87,4.3),"door","回小屋","home",()=>change(false),true);
  function collect(i) {
    if(gathered[i])return;
    gathered[i]=true;stars++;
    pins.find(p=>p.index===i).el.hidden=true;
    $("count").textContent=stars+" / 3";
    chime([392,493.88,587,784].map(f=>f*Math.pow(2,i/12)));
    if(stars===3){
      celebrate=clock;setDay(false);$("quest").classList.add("won");
      say("极光亮起来了！"+names[2]+" 陪你收齐了三颗星。",4500);
    }else say("收集了 "+stars+" 颗星。"+(gathered[0]?"海湾里还有星光。":"小屋里还有星光。"));
  }
  [[interior,-2.925,1.975,-.815],[scene,-5.2,2.5,3.75],[boat,0,2.63,0]].map(([parent,x,y,z],i)=>{
    const item=pin(point(parent,x,y,z),"star","","star",()=>collect(i),i!==0);
    item.el.title="采集星光";item.el.setAttribute("aria-label","星光 "+(i+1));item.index=i;return item;
  });
  $("quest").onclick=()=>{
    if(stars===3){celebrate=clock;setDay(false);chime([523,659,784,988,1047]);say("极光把雪湾点亮了。");return}
    const i=gathered.findIndex(k=>!k);change(i!==0);say(["看看壁炉上方的星星。","去海湾，找找雪松旁的星星。","最后一颗藏在船桅上。"][i]);
  };
  function setDay(on) {
    daylight=on;tool("day",on?"moon":"sun",on?"切换极夜":"切换晨光");
  }
  $("day").onclick=()=>setDay(!daylight);
  function change(next){
    const same=outside===next;
    outside=next;azimuth=0;zoom=1;tilt=0;goal=null;aim.visible=false;
    if(same&&!outside)people.forEach(a=>{a.root.position.set(a.home[0],.062,a.home[1])});
    $("home").setAttribute("aria-pressed",String(!outside));$("bay").setAttribute("aria-pressed",String(outside));
    facade.visible=outside;pier.visible=outside;boat.visible=outside;porch.visible=!outside;
    if(!same)chime(outside?[392,523,659]:[659,523,392]);
    // Cut between locations so the camera never passes through the gable.

    compose(1);positionPins();
  }
  $("home").onclick=()=>change(false);$("bay").onclick=()=>change(true);
  const bgNight=new T.Color(0x5277a1),bgMorning=new T.Color(0xa5cddd);
  function compose(blend){
    const aspect=width/height,portrait=aspect<.94;
    let wanted;
    if(outside){
      const d=clamp(21.5/Math.min(aspect,.824),26,58);
      wanted={a:.55+azimuth,el:clamp((portrait?.217:.163)+tilt,.035,.88),dist:d/zoom,x:0,y:2.81,z:2.34};
    }else{
      const d=portrait?clamp(11.95/aspect,13.65,16.55):clamp(13.56/aspect,9.92,14.85);
      wanted={a:azimuth,el:clamp(.206+tilt,.035,.49),dist:d/zoom,x:0,y:portrait?2.018:1.78,z:.22};
    }
    for(const k of Object.keys(cam))cam[k]=mix(cam[k],wanted[k],blend);
    const horizontal=cam.dist*Math.cos(cam.el);
    focus.set(cam.x,cam.y,cam.z);
    camera.position.set(cam.x+horizontal*Math.sin(cam.a),cam.y+cam.dist*Math.sin(cam.el),cam.z+horizontal*Math.cos(cam.a));
    camera.lookAt(focus);camera.updateMatrixWorld();
    sky.position.copy(camera.position);
    hologram.rotation.y=cam.a;
  }
  function resize(){
    width=canvas.clientWidth||innerWidth;height=canvas.clientHeight||innerHeight;
    const cap=Math.min(1.8,Math.sqrt(2450000/(width*height)));
    const ratio=Math.min(devicePixelRatio||1,cap);
    camera.aspect=width/height;camera.fov=43;camera.updateProjectionMatrix();
    compose(1);positionPins();
    if(canvas.width!==Math.floor(width*ratio)||canvas.height!==Math.floor(height*ratio))
      renderer.setDrawingBufferSize(width,height,ratio);
  }
  const pinPos=v();
  function positionPins(){
    for (const p of pins){
      const hide=p.where!==outside||(p.kind==="star"&&gathered[p.index]);
      if(hide){p.el.hidden=true;continue}
      p.anchor.getWorldPosition(pinPos).project(camera);
      const x=(pinPos.x+1)*width/2,y=(1-pinPos.y)*height/2;
      p.el.hidden=pinPos.z>1||Math.abs(pinPos.x)>1||y<12||y>height-24;
      if(!p.el.hidden)p.el.style.transform="translate3d("+(p.kind==="star"?clamp(x,22,width-22):clamp(x,35,width-35)).toFixed(1)+"px,"+y.toFixed(1)+"px,0)";
    }
  }
  function cast(x,y){
    const bounds=canvas.getBoundingClientRect();
    cursor.set((x-bounds.left)/width*2-1,1-(y-bounds.top)/height*2);ray.setFromCamera(cursor,camera);
    const available=targets.filter(t=>outside===t.where);
    let closest=null,best=Infinity;
    for(const t of available){
      const hits=ray.intersectObject(t.obj,true);
      const visible=hits.find(h=>h.object.isMesh&&h.object.geometry!==shadowPlane);
      if(visible&&visible.distance<best){best=visible.distance;closest=t}
    }
    return closest;
  }
  const pointers=new Map();
  let start=null,drag=false,lastPinch=0;
  const pinch=()=>{const [a,b]=[...pointers.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
  function setZoom(value){zoom=clamp(value,outside?.68:.82,outside?1.68:1.51)}
  function orbit(dx,dy){
    azimuth-=dx/width*1.86;tilt+=dy/height*.85;
    if(!outside)azimuth=clamp(azimuth,-.5,.5);
    tilt=clamp(tilt,-.19,outside?.58:.31);
  }
  canvas.addEventListener("pointerdown",e=>{
    if(e.button!==0)return;
    const pt={x:e.clientX,y:e.clientY};
    canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,pt);
    if(pointers.size===1){start=pt;drag=false}else{drag=true;lastPinch=pinch()}
    canvas.style.cursor="grabbing";
  });
  canvas.addEventListener("pointermove",e=>{
    const old=pointers.get(e.pointerId);
    if(!old){if(e.pointerType==="mouse")canvas.style.cursor=cast(e.clientX,e.clientY)?"pointer":"grab";return}
    const pt={x:e.clientX,y:e.clientY};pointers.set(e.pointerId,pt);
    if(pointers.size===2){
      const dist=pinch();setZoom(zoom*dist/Math.max(2,lastPinch));lastPinch=dist;return;
    }
    if(pointers.size!==1)return;
    if(Math.hypot(pt.x-start.x,pt.y-start.y)>5)drag=true;
    if(drag)orbit(pt.x-old.x,pt.y-old.y);
  });
  function toFloor(x,z){
    const other=people[1-selected].root.position;
    x=clamp(x,-2.85,2.85);z=clamp(z,-2.5,2.78);
    for(const [cx,cz,r] of [[0,-1.15,1.27],[0,1.81,.82],[other.x,other.z,1.105]]){
      const dx=x-cx,dz=z-cz,l=Math.hypot(dx,dz);
      if(l<r){x=cx+(l?dx/l:1)*r;z=cz+(l?dz/l:0)*r}
    }
    return v(clamp(x,-2.8,2.8),.062,clamp(z,-2.47,2.72));
  }
  canvas.addEventListener("pointerup",e=>{
    if(!pointers.delete(e.pointerId))return;
    canvas.style.cursor="grab";
    if(drag||pointers.size)return;
    const target=cast(e.clientX,e.clientY);
    if(target){target.action();return}
    if(outside)return;
    const p=ray.ray.intersectPlane(plane,v());
    if(p&&Math.abs(p.x)<5.75&&p.z<3.71&&p.z>-3.61){
      goal=toFloor(p.x,p.z);aim.position.set(goal.x,0,goal.z);aim.visible=true;
    }
  });
  canvas.addEventListener("pointercancel",e=>{pointers.delete(e.pointerId);drag=true});
  canvas.addEventListener("wheel",e=>{e.preventDefault();setZoom(zoom*Math.exp(-.001*e.deltaY))},{passive:false});
  const movement=["w","a","s","d","arrowup","arrowdown","arrowleft","arrowright"];
  window.addEventListener("keydown",e=>{
    if(panel.open||e.ctrlKey||e.altKey||e.metaKey||/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))return;
    const k=e.key.toLowerCase();
    if(movement.includes(k)){e.preventDefault();keys.add(k);goal=null;aim.visible=false}
    if(k==="h")seeWatch();
    if(k==="r")change(outside);
    if(k==="c")pet();
  });
  window.addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));
  window.addEventListener("blur",()=>{keys.clear();pointers.clear()});
  const dir=v(), axis=v(0,1,0);
  function animate(dt){
    const step=reduced?0:time;
    skyTime.value=step;
    sunrise.value=mix(sunrise.value,daylight?1:0,reduced?1:1-Math.exp(-4*dt));
    const light=sunrise.value;
    scene.fog.color.copy(bgNight).lerp(bgMorning,light);hemi.intensity=1.7+light*.46;key.intensity=1.59+light*.73;
    festival.value=stars===3?.52+Math.max(0,1-(clock-celebrate)/9):0;
    auroraDance.visible=festival.value>0;
    if(auroraDance.visible){
      auroraDance.children.forEach((o,i)=>{
        const a=TAU*i/36+step*.22;
        const r=outside?8.75:2.83;
        o.position.set(Math.cos(a)*r,(outside?4.85:2.57)+Math.cos(a*4+step*.72)*(outside?1.91:.55)+Math.sin(a*3-step*.4)*.54,Math.sin(a)*r);
        o.scale.setScalar((outside?1.64:.55)*(.65+.35*Math.sin(i+step*2.76)));
        o.rotation.y=cam.a;o.rotation.z=.27*Math.sin(a*3+step*1.6);
      });
    }
    flames.children.forEach((f,i)=>{
      f.scale.y=f.userData.height*(.68+.22*Math.sin(i*2.42+step*5.35)+.09*Math.sin(11*step-i*3.9));
    });
    fireLight.intensity=5.15+.49*Math.sin(step*5.41)+.32*Math.sin(step*8.5);
    fireGlow.material.opacity=.52+.052*Math.sin(step*5.36);
    hologram.position.y=1.69+.046*Math.sin(step*1.68);
    spin.rotation.z=step*.26;
    boat.position.y=-.655+.048*Math.sin(step*1.55);
    boat.rotation.z=.038*Math.sin(step*1.55)+.169*Math.sin((clock-boatWave)*7)*Math.exp(-2*(clock-boatWave));
    if(!reduced){
      for(let i=0;i<flakesN;i++){
        const j=i*3;
        positions[j+1]-=dt*(.38+(i%7)*.118);
        if(positions[j+1]<-1)positions[j+1]=16;
      }
      snowGeo.attributes.position.needsUpdate=true;flakes.position.x=.33*Math.sin(time*.7);
    }
    let walking=false;
    const actor=people[selected].root;
    if(!outside&&!panel.open){
      const down=(a,b)=>Number(keys.has(a)||keys.has(b));
      dir.set(down("d","arrowright")-down("a","arrowleft"),0,down("s","arrowdown")-down("w","arrowup"));
      if(dir.lengthSq()){
        dir.normalize().applyAxisAngle(axis,cam.a).multiplyScalar(2.68*dt);
        const p=toFloor(actor.position.x+dir.x,actor.position.z+dir.z);
        walking=p.distanceTo(actor.position)>.001;actor.position.copy(p);
      }else if(goal){
        dir.subVectors(goal,actor.position);
        if(dir.length()<=dt*2.68){actor.position.copy(goal);goal=null;aim.visible=false}
        else{walking=true;actor.position.addScaledVector(dir.normalize(),dt*2.68)}
      }
      if(walking)actor.rotation.y=Math.atan2(dir.x,dir.z);
    }
    for(const [i,a] of people.entries()){
      const moving=walking&&selected===i;
      if(!moving)a.root.rotation.y=mix(a.root.rotation.y,clamp(cam.a-a.root.position.x*.11,-.66,.66),1-Math.exp(-dt*6));
      a.body.position.y=moving?.049*Math.abs(Math.sin(clock*8)):.013*Math.sin(step*2+i*2.45);
      a.face.rotation.z=.046*Math.sin(step*1.22+i*4.21);
      a.face.rotation.y=.12*Math.sin(step*.773+i*2.14);
      a.eyes.scale.y=step>0&&(step+i*1.3)%4.14<.127?.079:1;
      for(let j=0;j<2;j++){
        const s=j===0?-1:1;
        a.legs[j].rotation.x=moving?s*.51*Math.sin(clock*8):0;
        a.arms[j].rotation.x=moving?-s*.42*Math.sin(clock*8):-.113+.061*Math.sin(step*1.54+i);
      }
    }
    const jump=Math.max(0,1-(clock-catJump)/.84);
    head.rotation.z=.086*Math.sin(step*1.294)+jump*.25;
    head.rotation.y=-.21+.29*Math.sin(step*.811);
    catEyes.scale.y=jump>0?.094:1;
    cat.position.y=.064+.285*Math.sin(jump*PI);
    tail.rotation.z=.25*Math.sin(step*2.31);
    tail.rotation.y=.144*Math.sin(step*1.4);
  }
  let inView=true;
  if(window.IntersectionObserver){
    new IntersectionObserver(entries=>{inView=entries[0].isIntersecting}).observe(canvas);
  }
  function loop(t){
    requestAnimationFrame(loop);
    const elapsed=t-last,rate=panel.open?5:(width<700||reduced?30:40);
    if(!inView||document.hidden||elapsed<(1000/rate)-1)return;
    const dt=Math.min(elapsed*.001,.097);
    last=t;clock+=dt;if(!reduced)time+=dt;
    animate(dt);compose(reduced?1:1-Math.exp(-13*dt));
    renderer.render(scene,camera);positionPins();
  }
  canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();say("图形上下文中断，仍可打开健康投影。")});
  window.addEventListener("resize",resize);
  window.addEventListener("cabinselect",e=>{selected=e.detail;goal=null;aim.visible=false});
  if(window.ResizeObserver)new ResizeObserver(resize).observe(canvas);
  resize();change(false);requestAnimationFrame(loop);
})();
