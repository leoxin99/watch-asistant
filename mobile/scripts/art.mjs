// In-house, single-stroke pictograms. A 24-unit grid keeps controls legible at small sizes.
const paths={
chev:'M9 5.5 15.5 12 9 18.5',back:'M15.5 4 7.5 12l8 8',down:'m5 9 7 7 7-7',close:'M6 6 18 18M6 18 18 6',
moon:'M20.5 14.1A8.8 8.8 0 0 1 9.9 3.5 8.8 8.8 0 1 0 20.5 14.1Z',
bed:'M3 6v14M3 16h18v4M3 13h18v3M9 13v-2.5A1.5 1.5 0 0 0 7.5 9h-3A1.5 1.5 0 0 0 3 10.5M10 13V9h8a3 3 0 0 1 3 3v1',
heart:'M20.4 5.6a5.2 5.2 0 0 0-7.4 0L12 6.7l-1.1-1.1a5.2 5.2 0 0 0-7.4 7.4L12 21l8.4-8a5.2 5.2 0 0 0 0-7.4Z',
today:'M3.1 11.5a5.4 5.4 0 0 1 8-6.5l.9.9 1-.9a5.4 5.4 0 0 1 8 6.5M4.7 14.5 12 21l7.3-6.5M1 12h6l2.1-3.6L12 15l2.4-5 1.5 2H23',
trend:'M3 18 9.2 11.8 13.8 15.3 21 6.5M15 6h6v6',chart:'M5 19v-4m7 4V9m7 10V4',
lift:'M8.5 12h7M2 12h1m18 0h1M3.5 7.5h2a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-2zM6.5 5.5h2v13h-2zM20.5 7.5h-2a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h2zM17.5 5.5h-2v13h2z',
walk:'M12 3a1.65 1.65 0 1 0 3.3 0 1.65 1.65 0 1 0-3.3 0M13 7l-2.2 6.5L15 17l1 5m-5.2-8.5L8.5 18 6 21M5 13l2-4 5-2 4 4 3 1',
run:'M13.5 3.5a1.65 1.65 0 1 0 3.3 0 1.65 1.65 0 1 0-3.3 0M13 7.5l-3 6L15.5 16l-2 6M9.8 13.5 6 18l-4-1M5 10.5l3-4 5 1 3 4.5 5-1.5',
watch:'M7 6l1.1-4h7.8L17 6M7 18l1.1 4h7.8l1.1-4M5 10a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM12 9v3l2 1',
timer:'M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0M10 2h4M12 6V2M18 8l2-2M12 14l3-3',
camera:'M5 7H3.5A1.5 1.5 0 0 0 2 8.5V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2-3H9L7 7H5M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
fork:'M3 3v6a2 2 0 0 0 2 2h3a2 2 0 0 0 2-2V3M6.5 3v18M19 3c-3 2-4 6-4 10h4M19 3v18',
scale:'M6 20h12a2 2 0 0 0 2-2V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v11a2 2 0 0 0 2 2M8 9q4-3 8 0M12 12l2-4',
check:'M4 12.5 9.5 18 20 6',add:'M5 12h14M12 5v14',minus:'M5 12h14',info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.3',
rotate:'M5 8h5L5 3m0 5c6-4 17-2 17 4 0 1.5-.8 2.5-2 3.5M19 16h-5l5 5m0-5C13 20 2 18 2 12c0-1.5.8-2.5 2-3.5',
edit:'m4 16 12-12q1-1 2 0l2 2q1 1 0 2L8 20l-5 1 1-5M14 6l4 4',undo:'M9 5 3 11l6 6M3 11h12a5 5 0 0 1 5 5v2',
lock:'M7 10V7a5 5 0 0 1 10 0v3M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M12 14v3',
up:'M12 20V4M5 11l7-7 7 7',photo:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2M3 16l5-5 4 4 3-3 6 6M15 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0',
file:'M6 3h8l5 5v13H5V3zM14 3v6h5M9 13h6M9 17h5',
pulse:'M2 12h5L10 4l4 16 3-8h5',
};
export function icon(kind,size=22,cls=''){
 return '<svg aria-hidden="true" class="ico '+cls+'" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="'+(kind==='heart'||kind==='moon'?'currentColor':'none')+'" stroke="currentColor" stroke-width="'+(kind==='lift'?1.6:2)+'" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[kind]+'"/></svg>';
}
const stars=Array.from({length:64},(_,i)=>'<circle cx="'+(i*37%388)+'" cy="'+(i*23%93)+'" r="'+(.25+i%5*.145)+'" opacity="'+(.25+.13*(i%5))+'"/>').join('');
const cottages=Array.from({length:16},(_,i)=>{
 const x=235+((i*23)%137);
 return '<g transform="translate('+x+' '+(132-3*(i%3)-Math.max(0,x-294)*.14)+') scale('+(i%4*.115+.52)+')"><path fill="#172948" d="M0 0v-7l4-4 4 4v7z"/><path fill="#d9efff" d="m-1-7 5-5 5 5h-1l-4-3-4 3z"/><path fill="#ffd18a" d="M2-5h1v2H2zm3 0h1v2H5z"/></g>';
}).join('');
export const fjord='<svg class="fjord" viewBox="0 0 374 170" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'+
'<defs>'+
'<linearGradient id="waDusk" x1=".15" x2=".87" y1="0" y2="1"><stop stop-color="#24205b"/><stop offset=".44" stop-color="#384698"/><stop offset=".75" stop-color="#767cde"/><stop offset=".95" stop-color="#ffb4aa"/></linearGradient>'+
'<linearGradient id="waAur" x1="0" x2="1" y1=".8" y2="0"><stop stop-color="#8bd2ef" stop-opacity="0"/><stop offset=".7" stop-color="#65f2ff" stop-opacity=".47"/><stop offset="1" stop-color="#a3ffd9" stop-opacity=".19"/></linearGradient>'+
'<linearGradient id="waFade"><stop stop-color="#1e1a50" stop-opacity=".66"/><stop offset=".58" stop-color="#29235d" stop-opacity=".28"/><stop offset=".83" stop-color="#2c235d" stop-opacity="0"/></linearGradient>'+
'<linearGradient id="waLake" x2=".35" y2="1"><stop stop-color="#acabea"/><stop offset="1" stop-color="#394b9c"/></linearGradient>'+
'<filter id="waSoft" x="-.3" y="-.5" width="1.7" height="2"><feGaussianBlur stdDeviation="5"/></filter></defs>'+
'<rect width="374" height="170" fill="url(#waDusk)"/><g fill="white">'+stars+'</g>'+
'<g filter="url(#waSoft)" fill="url(#waAur)"><path d="M124 97Q208 72 242 23T374-29V0Q257 19 250 38T124 97Z"/><path d="M267 80Q291 39 374 28V-8Q301 8 267 80Z"/></g>'+
'<circle cx="292" cy="46" r="26" fill="#fff6ca" opacity=".17" filter="url(#waSoft)"/><path d="M304.2 54.1a15.7 15.7 0 1 1-15.5-23.7 14.6 14.6 0 0 0 15.5 23.7" fill="#fff8dc"/>'+
'<path fill="#e5fbff" d="m319 25 1 3.3 3 1-3 1-1 3.3-1-3.3-3-1 3-1zM240 44l1 2.5 2.5.6-2.5.6-1 2.5-.8-2.5-2.5-.6 2.5-.6z"/>'+
'<path fill="#887fc9" d="M0 105 28 88 80 107 134 82 149 91 158 86 193 104 222 90 244 100 271 83 286 89 312 79 368 92 374 84V155H0Z"/>'+
'<path fill="#5363b6" d="M0 92 42 66 116 114 167 85 190 102 223 78 244 92 258 87 276 103 303 90 320 100 356 74 374 79V142H0Z"/>'+
'<path fill="#c3ccfb" d="M199 96l24-18 21 14-14-6-4 4-4-5-7 5 2-5zM244 92l14-5 15 13-16-8-7 3z"/>'+
'<path fill="#3b498d" d="m190 139 56-36 16 9 27-21 9 6 34-36 8 8 8-5 12 12 14-8v78z"/>'+
'<path fill="#dce9ff" d="m297 98 35-37 8 8 8-5 12 12 14-8v9l-14 4-12-9-3 10-6-9-5 17-5-9-14 14 8-16z"/>'+
'<path fill="#8d9edf" d="m332 61 8 8 8-5-3 11-6-2-5 17-2-9-5 5 5-16-8 8zM273 105l16-14 9 6-10-2z"/>'+
'<rect y="132" width="374" height="38" fill="url(#waLake)"/><path fill="#313d81" d="M0 137v-21l93-29 53 17 31-3 21 19 28 11 29 4-68 2Z"/>'+
'<path fill="#24336c" d="m225 134 33-10 21-2 32-19 14 3 49-24v58z"/>'+cottages+
'<path fill="#132a54" d="M374 102 306 123 257 132l-32 1 106 5 43-2Z"/>'+
'<path stroke="#ffdbbd" stroke-width=".9" opacity=".7" d="m255 137 7 0m15 3 26 .1m-19 3h10m-27 3h17m-27 4h11m-7 4h6m39-16h9"/>'+
'<path stroke="#a4baf0" d="M157 143h52m-12 5h36m84 4h43m-174 4h27m70 4h44M201 139h56m74 6h18" opacity=".55"/>'+
'<path d="M0 97q102-26 178 25l13 11 29 10-82 7 56 8 34 12H0Z" fill="#253068"/>'+
'<path fill="#172953" d="m202 170 86-6 28-13 35-3 23-12v34z"/>'+
'<rect width="374" height="170" fill="url(#waFade)"/></svg>';
