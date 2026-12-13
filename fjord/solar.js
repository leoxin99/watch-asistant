/* Solar coordinates and polar-day boundaries. West is +Z, south is +X. */
"use strict";
const AuroraSky = (() => {
  const PI=Math.PI, D=PI/180, day=86400000, hour=3600000, minute=60000;
  const lat=69.6492, lon=18.9553, zone="Europe/Oslo";
  const {sin,cos,atan2}=Math;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const mod=(x,n)=>(x%n+n)%n;
  const iso=utc=>new Date(utc).toISOString().slice(0,10);
  const utcDate=date=>Date.parse(date+"T00:00:00Z");
  const time=h=>[Math.floor(mod(Math.round(h),1440)/60),mod(Math.round(h),60)].map(v=>("0"+v).slice(-2)).join(":");
  const currentYear=()=>new Date().getUTCFullYear();
  // EU clock rules in use in Norway since 1996. During the autumn overlap choose the earlier reading.
  function osloOffset(utc) {
    const y=new Date(utc).getUTCFullYear();
    function lastSunday(month) {
      const t=Date.UTC(y,month,0,1);
      return t-new Date(t).getUTCDay()*day;
    }
    return utc>=lastSunday(3)&&utc<lastSunday(10)?2:1;
  }
  function local(utc) {
    const t=utc+osloOffset(utc)*hour;
    return {date:iso(t),minutes:mod(t,day)/minute,utc};
  }
  function absolute(date,m) {
    const wall=utcDate(date)+m*minute;
    return wall-osloOffset(wall-2*hour)*hour;
  }
  function sun(utc) {
    // NOAA solar calculator, Julian centuries from J2000.0.
    const t=(utc/day-10957.5)/36525;
    const l=mod(280.46646+t*(36000.76983+.0003032*t),360)*D;
    const a=(357.52911+t*(35999.05029-.0001537*t))*D;
    const e=.016708634-t*(.000042037+.0000001267*t);
    const c=((1.914602-t*(.004817+.000014*t))*sin(a)+(.019993-.000101*t)*sin(2*a)+.000289*sin(3*a))*D;
    const omega=(125.04-1934.136*t)*D;
    const lambda=l+c-(.00569+.00478*sin(omega))*D;
    const ob=(23+(26+(21.448-t*(46.815+t*(.00059-t*.001813)))/60)/60+.00256*cos(omega))*D;
    const dec=Math.asin(sin(ob)*sin(lambda)),u=Math.tan(ob*.5)**2;
    const eq=4/D*(u*sin(2*l)-2*e*sin(a)+4*e*u*sin(a)*cos(2*l)-.5*u*u*sin(4*l)-1.25*e*e*sin(2*a));
    const H=(mod(utc/minute+eq+4*lon,1440)/4-180)*D;
    const altitude=Math.asin(clamp(sin(lat*D)*sin(dec)+cos(lat*D)*cos(dec)*cos(H),-1,1))/D;
    const azimuth=mod(atan2(sin(H),cos(H)*sin(lat*D)-Math.tan(dec)*cos(lat*D))/D+180,360);
    const d=cos(altitude*D),az=D*azimuth;
    return {altitude,azimuth,direction:[-cos(az)*d,sin(altitude*D),-sin(az)*d]};
  }
  const cache=new Map();
  function events(date){
    if(cache.has(date))return cache.get(date);
    const start=absolute(date,0),end=absolute(iso(utcDate(date)+day),0);
    const crossings=[];
    // Sweep the actual 23/24/25-hour local day, including sunsets after midnight.
    let a=start,lo=sun(a).altitude;
    let hi=lo,low=lo;
    for(let b=start+300000;b<=end;b+=300000){
      const h=sun(b).altitude;
      hi=Math.max(hi,h);low=Math.min(low,h);
      for(const boundary of [-.833,-6]){
        if((lo<boundary)===(h<boundary))continue;
        let x=a,z=b;
        for(let i=0;i<15;i++){
          const m=(x+z)/2;
          if((sun(m).altitude<boundary)===(lo<boundary))x=m;else z=m;
        }
        const utc=(x+z)/2;
        if(utc<end){
          const m=local(utc).minutes;
          crossings.push({type:boundary===-6?(h>lo?"dawn":"dusk"):(h>lo?"rise":"set"),minutes:m,clock:time(m)});
        }
      }
      a=b;lo=h;
    }
    const result={crossings,polar:low>=-.833?"极昼":hi<-.833?"极夜":"",high:hi,low};
    if(cache.size>96)cache.delete(cache.keys().next().value);
    cache.set(date,result);
    return result;
  }
  const presets={
    blue:{label:"极夜蓝调",md:"12-21",minutes:704},
    aurora:{label:"冬夜极光",md:"12-21",minutes:1215},
    sunrise:{label:"春日破晓",md:"03-20",minutes:369},
    white:{label:"午夜太阳",md:"06-21",minutes:45},
    sunset:{label:"秋日落霞",md:"09-23",minutes:1102}
  };
  let mode="manual",cursor=absolute(currentYear()+"-12-21",1215),lastTick=0,activePreset="aurora";
  function set(date,m,kind="manual") {
    const input=utcDate(date);
    if(!Number.isFinite(input)||iso(input)!==date||!Number.isFinite(m))return;
    cursor=absolute(date,m);
    mode=kind;activePreset="";lastTick=0;
  }
  function preset(key){
    const p=presets[key];if(!p)return;
    set(local(cursor).date.slice(0,4)+"-"+p.md,p.minutes);activePreset=key;
  }
  function pace(kind){
    if(!["live","cycle","fast","manual"].includes(kind))return;
    mode=kind;activePreset="";lastTick=0;
    if(mode==="live")cursor=Date.now();
  }
  function at(utc) {
    const loc=local(utc),position=sun(utc);
    const yr=Number(loc.date.slice(0,4));
    const doy=1+(utcDate(loc.date)-Date.UTC(yr,0,1))/day;
    const season=cos(2*PI*(doy-20)/365.25);
    const snow=clamp((season+.33)*1.75,0,1);
    const autumn=clamp(1-Math.abs(doy-268)/41,0,1);
    const dark=clamp((-position.altitude-3)/9,0,1);
    const daylight=clamp((position.altitude+5)/13,0,1);
    return {...loc,...position,dark,daylight,snow,autumn,offset:osloOffset(utc),clock:time(Math.floor(loc.minutes)),mode,activePreset};
  }
  function tick(now=performance.now()){
    if(mode==="live")cursor=Date.now();
    if((mode==="cycle"||mode==="fast")&&lastTick>0){
      const elapsed=Math.max(0,now-lastTick);
      const loc=local(cursor);
      const start=absolute(loc.date,0),end=absolute(iso(utcDate(loc.date)+day),0);
      const length=mode==="cycle"?4*hour:48000;
      cursor=start+mod(cursor-start+elapsed*(end-start)/length,end-start);
    }
    lastTick=now;
    return at(cursor);
  }
  return {set,pace,preset,presets,at,tick,time,sun,events,absolute,local,lat,lon,zone};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=AuroraSky;
