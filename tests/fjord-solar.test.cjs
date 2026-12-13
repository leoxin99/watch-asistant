// Run with Node >=18. No location services, network, date library or machine time zone required.
"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const sky=require("../fjord/solar.js");
const hours=3600000;
const events=d=>sky.events(d).crossings.map(x=>x.type+" "+x.clock);

test("Tromsø polar twilight and midnight sun",()=>{
  const dec=sky.events("2026-12-21"),jun=sky.events("2026-06-21");
  assert.equal(dec.polar,"极夜");assert.equal(jun.polar,"极昼");
  assert.ok(dec.high> -3.3&&dec.high< -3);
  assert.ok(jun.low>3&&jun.low<3.3);
  assert.deepEqual(events("2026-12-21"),["dawn 09:31","dusk 13:53"]);
  assert.deepEqual(jun.crossings,[]);
});
test("Equinox crossings in local time",()=>{
  for(const [d,rise,set] of [["2026-03-20","05:44","18:02"],["2026-09-23","06:28","18:43"]]){
    assert.deepEqual(events(d).slice(1,3),["rise "+rise,"set "+set]);
    for(const x of sky.events(d).crossings){
      const {altitude,direction}=sky.sun(sky.absolute(d,x.minutes));
      const boundary=x.type==="dawn"||x.type==="dusk"?-6:-.833;
      assert.ok(Math.abs(altitude-boundary)<.001);
      assert.ok(Math.abs(Math.hypot(...direction)-1)<1e-8);
    }
  }
});
test("Some Arctic dates include two sunsets",()=>{
  assert.deepEqual(events("2026-07-27"),["set 00:13","rise 01:29","set 23:59"]);
});
test("Oslo spring jump and autumn overlap",()=>{
  const local=s=>sky.local(Date.parse(s+"Z")).minutes;
  assert.equal(local("2026-03-29T00:59"),119);
  assert.equal(local("2026-03-29T01:00"),180);
  assert.equal(local("2026-10-25T00:30"),150);
  assert.equal(local("2026-10-25T01:30"),150);
  assert.equal(sky.absolute("2026-10-25",150),Date.parse("2026-10-25T00:30Z"));
});
test("Every 4-hour loop spans exactly one local calendar day, even on clock changes",()=>{
  for(const [d,length] of [["2026-03-29",23],["2026-06-21",24],["2026-10-25",25]]){
    sky.set(d,0);sky.pace("cycle");
    const start=sky.tick(100);
    assert.equal(sky.tick(100+2*hours).utc-start.utc,length*hours/2);
    const end=sky.tick(100+4*hours);
    assert.equal(end.date,d);assert.equal(end.minutes,0);
  }
});
test("48-second preview, pause and invalid calendar input",()=>{
  sky.set("2026-04-01",360);sky.pace("fast");
  sky.tick(1);assert.equal(sky.tick(12001).clock,"12:00");
  sky.pace("manual");sky.set("2026-02-30",123);
  assert.equal(sky.tick(48001).clock,"12:00");
  assert.equal(sky.tick(48002).date,"2026-04-01");
});
test("Real local time never uses a watch record or the browser's local zone",()=>{
  const real=Date.now;
  try{
    Date.now=()=>Date.parse("2026-06-20T22:45:00Z");
    sky.pace("live");
    const state=sky.tick(1);
    assert.equal(state.clock,"00:45");assert.equal(state.date,"2026-06-21");
    assert.equal(state.offset,2);assert.ok(state.altitude>3);
  }finally{Date.now=real}
});
