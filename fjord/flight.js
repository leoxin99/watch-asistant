/* A twin-float commuter. The flight is a short local arrival, not a mapped commercial route. */
"use strict";
function makeArrival({T,scene,v,mesh,group,box,oval,cyl,between,beam,polygon,hoop,glow,batch,mix,clamp}){
  const plane=group(scene),body=group(plane),PI=Math.PI;
  const enamel="#fff1d5",navy="#153246",paint="#168687",sun="#fc9943",metal="#b7cbd3",glass="#193c52";
  const stations=[[-2.06,.17,.15,-.058],[-1.96,.31,.245,-.045],[-1.62,.438,.353,-.023],[-1.33,.48,.47,.018],
    [-1.06,.492,.516,.045],[.51,.488,.489,.054],[1.057,.394,.393,.1],[1.78,.246,.259,.207],[2.494,.086,.106,.33]];
  const profile=(k,i)=>{
    const [z,rx,ry,h]=stations[k],a=i*2*PI/24;
    return [Math.sin(a)*rx,h+Math.cos(a)*ry,z];
  };
  for(let i=0;i<24;i++)for(let k=0;k<stations.length-1;k++){
    let color=i>=8&&i<16?navy:i===7||i===16?sun:i===6||i===17?paint:enamel;
    if(k>=2&&k<4&&((i>=1&&i<=4)||(i>=19&&i<=22)))color=glass;
    if(k>=6&&(i===6||i===17||i===5||i===18))color=sun;
    const a=profile(k,i),b=profile(k,i+1),c=profile(k+1,i+1),d=profile(k+1,i);
    polygon(body,[a,d,c,a,c,b],color);
  }
  oval(body,0,-.06,-2.02,.239,.191,.123,navy);
  oval(body,0,.331,2.5,.088,.108,.13,paint);
  for(const s of [-1,1]){
    for(let i=0;i<5;i++){
      const z=-.808+i*.357;
      oval(body,s*.474,.134,z,.033,.177,.137,metal);
      oval(body,s*.487,.131,z,.032,.15,.107,glass);
      oval(body,s*.507,.179,z-.015,.012,.05,.081,"#528292");
    }
    between(body,[s*.407,.241,-1.622],[s*.422,.343,-1.05],.017,metal,6);
    const wing=group(body,0,.491,-.43);
    wing.rotation.z=.044*s;
    const wingLines=[[.05,.084,-.636,.675],[.89,.092,-.621,.65],[2.92,.054,-.43,.41],[3.21,.04,-.357,.36],[3.315,.016,-.28,.258]];
    for(let j=0;j<wingLines.length-1;j++){
      const shape=([x,h,a,b])=>[[x*s,0,a],[x*s,h,a+.185],[x*s,.02,b],[x*s,-h*.67,a+.21]];
      const l=shape(wingLines[j]),r=shape(wingLines[j+1]);
      for(let k=0;k<4;k++){
        const a=l[k],b=l[(k+1)%4],c=r[(k+1)%4],d=r[k];
        polygon(wing,[a,b,c,a,c,d,c,b,a,d,c,a],j>=2?sun:k===0?paint:enamel);
      }
    }
    between(wing,[s*.74,.05,.357],[s*3.045,.025,.218],.009,navy,6);
    between(wing,[s*3.284,0,-.02],[s*3.331,.143,.131],.058,paint,8);
    between(body,[s*.308,-.282,.164],[s*1.81,.532,-.451],.035,metal,8);
    between(body,[s*.382,-.22,-.54],[s*1.655,.521,-.759],.022,metal,7);
    // Staggered float steps and cross-bracing.
    oval(body,s*.676,-.84,-.316,.151,.147,1.764,metal);
    oval(body,s*.676,-.784,-.437,.151,.113,1.65,navy);
    for(const z of [-.97,.646]){
      between(body,[s*.259,-.187,z],[s*.68,-.818,z-.081],.04,navy,8);
      between(body,[s*.256,-.29,z],[s*.68,-.808,z+.334],.019,metal,7);
    }
    const wingTip=oval(body,s*3.293,.659,-.483,.039,.035,.052,s<0?"!#ff5534":"!#72ffd9");
    glow(body,wingTip.position.x,wingTip.position.y,wingTip.position.z,.43,s<0?0xff573b:0x75ffd3);
    oval(body,s*.552,.363,2.057,.634,.055,.292,paint);
    oval(body,s*1.108,.36,2.058,.113,.047,.164,sun);
  }
  for(const z of [-1.049,.568])between(body,[-.672,-.788,z],[.672,-.788,z],.029,metal,9);
  for(const s of [-1,1]){
    const x=.035*s,fin=[[x,.36,1.291],[x,1.42,2.114],[x,1.45,2.421],[x,.332,2.448]];
    polygon(body,[fin[0],fin[1],fin[2],fin[0],fin[2],fin[3],fin[2],fin[1],fin[0],fin[3],fin[2],fin[0]],paint);
    between(body,fin[1],fin[2],.036,sun,8);
    between(body,fin[2],fin[3],.021,navy,7);
    polygon(body,[[x*1.3,.67,1.69],[x*1.3,1.16,2.31],[x*1.3,.687,2.15],[x*1.3,.687,2.15],[x*1.3,1.16,2.31],[x*1.3,.67,1.69]],enamel);
  }
  const beacon=glow(body,0,1.5,2.253,.672,0xff4c38);
  const prop=group(plane,0,-.056,-2.21);
  oval(prop,0,0,0,.125,.125,.165,sun);
  for(let i=0;i<3;i++){
    const blade=group(prop);blade.rotation.z=i*PI*2/3;
    oval(blade,0,.513,0,.083,.477,.026,navy);
    oval(blade,0,.92,0,.06,.101,.029,sun);
  }
  mesh(prop,new T.CircleGeometry(.98,48),new T.MeshBasicMaterial({color:0xa9d3e0,side:T.DoubleSide,transparent:true,opacity:.115,depthWrite:false}));
  batch(prop);batch(body);plane.visible=false;
  const path=new T.CatmullRomCurve3([v(-10,14,31),v(-9.2,11.65,22.5),v(-3,9.3,14.72),v(6.5,8.4,11.52),v(14.4,10,6.85),v(23.78,12.3,-6.78)]);
  const smooth=x=>clamp(x,0,1)**2*(3-2*clamp(x,0,1));
  function pose(progress,t){
    const q=clamp(progress,0,1);
    const pos=path.getPoint(q),dir=path.getTangent(q);
    plane.visible=q<.999;
    plane.position.copy(pos);
    plane.rotation.order="YXZ";
    plane.rotation.set(Math.asin(dir.y),Math.atan2(-dir.x,-dir.z),-.32*Math.sin(q*5.84-.41)+.012*Math.sin(4*t),"YXZ");
    prop.rotation.z=t*65;
    beacon.material.opacity=.18+.72*Math.pow(Math.max(0,Math.cos(9*t)),14);
    return pos;
  }
  function fly(q,t,camera,aspect){
    const portrait=aspect<.94;
    const pos=pose(q,t);
    const a=smooth(q/.61),b=smooth((q-.29)/.7);
    const follow=pos.clone().add(v(mix(5.63,-4.7,a),mix(2.12,3.12,q),mix(5.15,8.9,a)).multiplyScalar(portrait?clamp(1.22/aspect,1.64,3.38):1));
    const finalDistance=portrait?Math.min(58,21.5/aspect):26;
    const target=v(Math.sin(.55)*finalDistance*.985,2.81+Math.sin(portrait?.217:.163)*finalDistance,Math.cos(.55)*finalDistance*.984+2.34);
    follow.lerp(target,b);
    const center=pos.clone().add(v(.05,-.42,-.82)).lerp(v(0,2.81,2.34),smooth((q-.385)/.49));
    camera.position.copy(follow);camera.lookAt(center);
    camera.rotateZ(Math.sin(q*6.3)*.055*(1-b));
    camera.updateMatrixWorld();
  }
  return {plane,fly,pose,path};
}
