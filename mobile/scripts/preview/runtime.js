// Thin browser adapter for the demo only. WeChat code remains the source of page behavior.
const {Client} = require('./miniprogram/lib/client.js')
const config = /* config */ null
const $ = id => document.getElementById(id)
const make = (name,content) => {
  const node = document.createElement(name)
  if(content != null) node.textContent = content
  return node
}
const clone = data => JSON.parse(JSON.stringify(data))
const stack = []
const active = () => stack[stack.length-1]
const definitions = {}
let lastDefinition, toastTimeout, dragTarget, typing = false
window.Page = def => { lastDefinition = def }
/* definitions */
const html = $('scroll')
const rem = css => css.replace(/([0-9]*\.?[0-9]+)rpx/g,(_,n)=>(Number(n)*$('phone').clientWidth/750)+'px')
function jump(url,reset=false) {
  const link = new URL(url,'https://demo.invalid')
  const name = link.pathname.split('/').pop()
  visit(name, Object.fromEntries(link.searchParams.entries()), reset)
}
const api = window.wx = {
  getWindowInfo:()=>({pixelRatio:window.devicePixelRatio||1}),
  showToast({title}){
    $('toast').textContent=title
    clearTimeout(toastTimeout)
    toastTimeout=setTimeout(()=>{$('toast').textContent=''},2200)
  },
  showModal({title,content,showCancel,success}){
    const text=title+'\n\n'+content
    let confirm=false
    if(showCancel===false)window.alert(text)
    else confirm=window.confirm(text)
    if(success)success({confirm})
  },
  setNavigationBarTitle({title}){active().title=title;header(active())},
  navigateTo({url}){jump(url)},
  switchTab({url}){jump(url,true)},
  navigateBack:back,
  createSelectorQuery(){
    let node,cb
    return {
      in(){return this},
      select(selector){node=html.querySelector(selector);return this},
      boundingClientRect(fn){cb=fn;return this},
      fields(){return this},
      exec(fn){
        const rect=node && node.getBoundingClientRect()
        if(cb)cb(rect)
        if(fn)fn([node && {node,width:rect.width,height:rect.height}])
      }
    }
  }
}
const app = {client:new Client(api)}
window.getApp = () => app
function dom(tree,p) {
  if(tree===null||tree===undefined)return document.createTextNode('')
  if(typeof tree !== 'object')return document.createTextNode(String(tree))
  const kind=tree.tag.slice(3), a=tree.attr||{}
  const el=kind==='canvas'&&p.canvas?p.canvas:make(({image:'img',switch:'input'})[kind]||kind)
  if(a.class)el.className=a.class
  if(a.id)el.id=a.id
  if(a.style)el.style.cssText=rem(a.style)
  if(a.ariaLabel)el.setAttribute('aria-label',a.ariaLabel)
  if(a.disabled)el.disabled=true
  const data={}
  for(const [key,value] of Object.entries(a))if(key.startsWith('data-')){
    const field=key.slice(5)
    data[field]=value
    el.setAttribute(key,value)
  }
  const event=(handler,value,x)=>p[handler]({currentTarget:{dataset:data},detail:{value},touches:[{clientX:x}]})
  if(a.bindtap) {
    el.dataset.action=a.bindtap
    el.onclick=ev=>{ev.stopPropagation();event(a.bindtap)}
  }
  if(a.bindtouchmove||a.catchtouchmove||a.bindtouchstart) {
    el.onpointerdown=e=>{
      dragTarget={p,event,move:a.bindtouchmove||a.catchtouchmove,end:a.bindtouchend}
      if(a.bindtouchstart)event(a.bindtouchstart,null,e.clientX)
    }
  }
  if(kind==='canvas')p.canvas=el
  if(kind==='image'){el.src=config.assets[a.src];el.alt=a.ariaLabel||''}
  if(kind==='input') {
    el.value=a.value==null?'':a.value
    el.placeholder=a.placeholder||''
    el.inputMode=a.type==='number'?'numeric':'decimal'
    if(a.maxlength)el.maxLength=Number(a.maxlength)
    if(a.focus)el.setAttribute('autofocus','')
    el.setAttribute('aria-label',data.key||a.placeholder||'数值')
    el.oninput=()=>{
      typing=true
      try{event(a.bindinput,el.value)}finally{typing=false}
    }
  }
  if(kind==='switch') {
    el.type='checkbox'
    el.checked=!!a.checked
    el.setAttribute('aria-label','自重')
    el.onchange=()=>event(a.bindchange,el.checked)
  }
  for(const child of tree.children||[])el.append(dom(child,p))
  if(kind==='picker') {
    const select=make('select')
    for(const [i,title] of a.range.entries())select.add(new Option(title,i))
    select.value=String(a.value)
    select.onchange=()=>event(a.bindchange,select.value)
    select.setAttribute('aria-label',a.bindchange==='scope'?'修改范围':'选择日期')
    el.append(select)
  }
  return el
}
document.addEventListener('pointermove',e=>{
  if(dragTarget&&dragTarget.move&&dragTarget.p===active())dragTarget.event(dragTarget.move,null,e.clientX)
})
function endDrag(){
  if(dragTarget&&dragTarget.end&&dragTarget.p===active())dragTarget.event(dragTarget.end)
  dragTarget=null
}
document.addEventListener('pointerup',endDrag)
document.addEventListener('pointercancel',endDrag)
function header(p) {
  const head=$('head'),nav=$('tabbar')
  head.replaceChildren()
  nav.replaceChildren()
  if(stack.length>1) {
    const btn=make('button','‹ 返回')
    btn.onclick=back
    head.append(btn,make('span',p.title))
  } else {
    for(const tab of config.tabs) {
      const current=tab.pagePath==='pages/'+p.name+'/'+p.name
      const icon=make('img'),btn=make('button')
      if(current)btn.className='here'
      icon.src=config.assets['/'+(current?tab.selectedIconPath:tab.iconPath)]
      icon.alt=''
      btn.append(icon,make('span',tab.text))
      btn.onclick=()=>jump('/'+tab.pagePath,true)
      nav.append(btn)
    }
  }
}
function render(p) {
  if(typing||active()!==p||!p.data.source)return
  const top=html.scrollTop
  const tree=p.build(clone(p.data))
  const sheet=html.querySelector('.sheet')
  const sheetTop=sheet?sheet.scrollTop:0
  const focus=document.activeElement
  const key=focus&&focus.dataset.action, idx=focus&&focus.dataset.index
  const frag=document.createDocumentFragment()
  for(const child of tree.children||[])frag.append(dom(child,p))
  html.replaceChildren(frag)
  html.scrollTop=top
  const modal=html.querySelector('.sheet')
  if(modal)modal.scrollTop=sheetTop
  const edit=html.querySelector('[autofocus]')
  if(edit&&!sheet)edit.focus({preventScroll:true})
  else if(key) {
    const same=Array.from(html.querySelectorAll('[data-action]')).find(b=>b.dataset.action===key&&b.dataset.index===idx)
    if(same)same.focus({preventScroll:true})
  }
}
function refresh(p) {
  $('native').textContent=rem(config.style+'\n'+config.pages[p.name].style)
  header(p)
  html.replaceChildren()
  p.onShow()
  html.scrollTop=p.top||0
}
function visit(name,query={},reset=false) {
  if(name==='settings'){$('guide').showModal();return}
  if(!definitions[name])return
  endDrag()
  if(active()) {
    active().top=html.scrollTop
    active().onHide()
  }
  if(reset)while(stack.length)stack.pop().onUnload()
  const def=definitions[name],cfg=config.pages[name]
  const p={...def,name,title:cfg.title,data:clone(def.data),build:window.wristTemplates(cfg.path),
    setData(data,cb){Object.assign(this.data,data);render(this);if(cb)cb()}}
  stack.push(p)
  p.onLoad(query)
  refresh(p)
}
function back(){
  if(stack.length<=1)return
  endDrag()
  stack.pop().onUnload()
  refresh(active())
}
window.addEventListener('resize',()=>{
  const p=active()
  if(!p)return
  $('native').textContent=rem(config.style+'\n'+config.pages[p.name].style)
  if(p.model){p.model.dispose();p.model=null}
  render(p)
  if(p.afterPaint)p.afterPaint()
})
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||$('guide').open)return
  const p=active()
  if(p.data.weightOpen)p.hideWeight()
  else if(p.data.chooser)p.choose()
  else if(p.data.open)p.dismiss()
  else back()
})
for(const img of document.querySelectorAll('[data-icon]'))img.src=config.assets['/assets/i-'+img.dataset.icon+'.png']
$('mark').src=config.assets.icon
$('tryMeal').onclick=()=>{visit('today',{},true);visit('meal')}
$('tryLift').onclick=()=>{visit('workouts',{},true);visit('session',{index:'0',id:'demo-1'})}
$('tryTrend').onclick=()=>visit('trends',{},true)
visit('today')
