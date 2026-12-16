// Compile original vector artwork for the native asset catalog and WeChat's tab bar.
import {writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {fjord,icon} from './art.mjs';
const sharp=createRequire(import.meta.url)('sharp');
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const wx='miniprogram/assets/',ios='ios/Wrist/Assets.xcassets/';
const svg=src=>Buffer.from(src.replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" '));
const png=async(src,size,dest)=>{
  await sharp(svg(src),{density:216}).resize(size,size).png().toFile(dest+'.png');
};
for(const kind of ['today','lift','trend']){
  for(const [end,color] of [['','#777d8c'],['-selected','#006bea']]){
    await png(icon(kind,48).replaceAll('currentColor',color),81,wx+kind+end);
  }
}
const byColor={'#087cf1':'camera lift watch timer chart plus add edit check rotate up lock file photo pulse',
 '#078772':'run walk','#da4062':'heart','#7966dd':'moon','#be680a':'fork scale','#8f95a3':'chev back down close'};
for(const [color,names] of Object.entries(byColor))for(const name of names.split(' ')){
  if(name==='plus')continue;
  await png(icon(name,36).replaceAll('currentColor',color),72,wx+'i-'+name);
}
for(const name of ['camera','moon','chev','check']){
  await png(icon(name,36).replaceAll('currentColor','#ffffff'),72,wx+'white-'+name);
}
const sky=sharp(svg(fjord.replace('class="fjord"','width="1122" height="510"'))).removeAlpha();
const banner=await sky.png().toBuffer();
writeFileSync(ios+'Fjord.imageset/fjord.png',banner);
writeFileSync(wx+'fjord.png',banner);
const app='<svg width="1024" height="1024" viewBox="0 0 1024 1024">'+
'<defs><linearGradient id="bg" x2=".5" y2="1"><stop stop-color="#41b4ff"/><stop offset=".55" stop-color="#086ced"/><stop offset="1" stop-color="#2741c9"/></linearGradient>'+
'<linearGradient id="line" x1=".8" y1="0" x2=".3" y2="1"><stop stop-color="#fff"/><stop offset=".73" stop-color="#e9f7ff"/><stop offset="1" stop-color="#86f5ec"/></linearGradient></defs>'+
'<path fill="url(#bg)" d="M0 0h1024v1024H0z"/>'+
'<g stroke="url(#line)" stroke-width="56" fill="none" stroke-linecap="round" stroke-linejoin="round">'+
'<rect x="226" y="232" width="572" height="560" rx="179"/>'+
'<path d="M362 227l23-83q6-25 40-25h174q34 0 40 25l23 83M362 797l23 83q6 25 40 25h174q34 0 40-25l23-83" stroke-width="46"/>'+
'<path d="M211 546h170l86-168 99 286 70-134h169" stroke-width="61"/></g>'+
'<rect x="863" y="418" width="48" height="129" rx="24" fill="#e8fbff"/></svg>';
await sharp(svg(app)).removeAlpha().png().toFile(ios+'AppIcon.appiconset/Icon.png');
const info={author:'xcode',version:1};
for(const [folder,images] of [['AppIcon.appiconset',[{filename:'Icon.png',idiom:'universal',platform:'ios',size:'1024x1024'}]],
 ['Fjord.imageset',[{idiom:'universal',scale:'1x'},{idiom:'universal',scale:'2x'},{idiom:'universal',scale:'3x',filename:'fjord.png'}]]]){
 writeFileSync(ios+folder+'/Contents.json',JSON.stringify({info,images},null,2)+'\n');
}
writeFileSync(ios+'Contents.json',JSON.stringify({info},null,2)+'\n');
