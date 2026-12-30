// Run with Node 20+: node tests/buildings.cjs
// Uses an isolated Edge profile and localhost debugging; no third-party packages.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const net = require('node:net');
const {randomBytes} = require('node:crypto');
const {EventEmitter} = require('node:events');
// A small local CDP transport avoids Node 20's experimental WebSocket implementation.
function openDebugger(url) {
  return new Promise((resolve,reject)=>{
    const endpoint=new URL(url),stream=net.connect(Number(endpoint.port),endpoint.hostname),events=new EventEmitter();
    let buffer=Buffer.alloc(0),upgraded=false,fragments=[];
    function sendFrame(payload,opcode=1){
      payload=Buffer.from(payload);const mask=randomBytes(4),size=payload.length;
      const header=Buffer.alloc(size<126?2:size<65536?4:10);header[0]=128|opcode;
      if(size<126)header[1]=128|size;else if(size<65536){header[1]=254;header.writeUInt16BE(size,2);}else{header[1]=255;header.writeBigUInt64BE(BigInt(size),2);}
      const masked=Buffer.from(payload);for(let i=0;i<masked.length;i++)masked[i]^=mask[i%4];stream.write(Buffer.concat([header,mask,masked]));
    }
    events.send=text=>sendFrame(text);events.close=()=>stream.destroy();
    stream.on('error',reject);
    stream.on('connect',()=>stream.write('GET '+endpoint.pathname+' HTTP/1.1\r\nHost: '+endpoint.host+'\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: '+randomBytes(16).toString('base64')+'\r\nSec-WebSocket-Version: 13\r\n\r\n'));
    stream.on('data',chunk=>{
      buffer=Buffer.concat([buffer,chunk]);
      if(!upgraded){const split=buffer.indexOf('\r\n\r\n');if(split<0)return;if(!buffer.subarray(0,split).toString().startsWith('HTTP/1.1 101')){reject(Error('Debugger upgrade failed'));stream.destroy();return;}buffer=buffer.subarray(split+4);upgraded=true;resolve(events);}
      while(buffer.length>=2){
        let size=buffer[1]&127,offset=2;const opcode=buffer[0]&15,final=Boolean(buffer[0]&128),masked=Boolean(buffer[1]&128);
        if(size===126){if(buffer.length<4)return;size=buffer.readUInt16BE(2);offset=4;}
        else if(size===127){if(buffer.length<10)return;size=Number(buffer.readBigUInt64BE(2));offset=10;}
        const start=offset+(masked?4:0);if(buffer.length<start+size)return;
        const payload=Buffer.from(buffer.subarray(start,start+size));if(masked)for(let i=0;i<size;i++)payload[i]^=buffer[offset+i%4];buffer=buffer.subarray(start+size);
        if(opcode===8){stream.destroy();return;}if(opcode===9){sendFrame(payload,10);continue;}
        if(opcode===1||opcode===0){fragments.push(payload);if(final){events.emit('message',Buffer.concat(fragments).toString('utf8'));fragments=[];}}
      }
    });
  });
}
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const root = path.resolve(__dirname, '..');
const edge = process.env.MAP_TEST_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'map-building-test-'));
const browser = spawn(edge, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], {windowsHide:true, stdio:'ignore'});
let socket;
let stage='browser startup';
const deadline=setTimeout(()=>{console.error('FAIL timed out during '+stage);process.exitCode=1;socket?.close();browser.kill();},30000);
browser.on('error', error => { console.error(error.message); process.exitCode = 1; });
async function run() {
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i=0; !fs.existsSync(portFile) && i<100; i++) await pause(100);
  assert.ok(fs.existsSync(portFile), 'browser debugging endpoint must start');
  const port = fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0];
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  socket = await openDebugger(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  let sequence = 0;
  const pending = new Map(), errors = [];
  socket.on('message', text => {
    const message = JSON.parse(text);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
    if (message.id) { const entry=pending.get(message.id);pending.delete(message.id);message.error?entry.reject(message.error):entry.resolve(message.result); }
  });
  const call = (method, params={}) => new Promise((resolve, reject) => {stage=method+(params.expression?' '+params.expression.slice(0,110):'');const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  const js = async expression => {
    const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
    return result.result.value;
  };
  const click = selector => js('document.querySelector('+JSON.stringify(selector)+').click()');
  const value = (selector, next, event='input') => js('(()=>{const n=document.querySelector('+JSON.stringify(selector)+');n.value='+JSON.stringify(next)+';n.dispatchEvent(new Event('+JSON.stringify(event)+',{bubbles:true}));})()');
  const saved = () => js("JSON.parse(localStorage.getItem('fictional-city-map-v1'))");
  const importMap = map => js('(async()=>{const dt=new DataTransfer();dt.items.add(new File([JSON.stringify('+JSON.stringify(map)+')],"test.json",{type:"application/json"}));const n=document.querySelector("#importMap");n.files=dt.files;n.dispatchEvent(new Event("change"));await new Promise(r=>setTimeout(r,100));})()');
  const select = async (kind,id) => {await click('[data-object-list-kind="'+kind+'"][data-object-list-id="'+id+'"]');await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');};
  const mouse = async (type, point, button='none', buttons=0, modifiers=0) => {
    if(type==='mousePressed')await js('new Promise(resolve=>requestAnimationFrame(resolve))');
    const position=await js('(()=>{const p=new DOMPoint('+point.join(',')+').matrixTransform(document.querySelector("#mapSvg").getScreenCTM());return{x:p.x,y:p.y};})()');
    await call('Input.dispatchMouseEvent',{type,...position,button,buttons,modifiers,clickCount:type==='mouseMoved'?0:1});
  };
  const tap = async (point,button='left') => {await mouse('mousePressed',point,button,button==='right'?2:1);await mouse('mouseReleased',point,button);};
  const escape = async () => {await js('document.activeElement.blur()');await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});};
  await call('Runtime.enable');
  await call('Emulation.setDeviceMetricsOverride',{width:1600,height:1100,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:pathToFileURL(path.join(root,'index.html')).href});
  for(let i=0;i<60;i++){await pause(100);if(await js("document.readyState==='complete'&&document.querySelectorAll('.inspector-section-details').length===3"))break;}
  const original={id:'legacy',name:'Legacy',color:'#b7a58d',points:[{x:180,y:180},{x:260,y:180},{x:260,y:240},{x:180,y:240}],hidden:true,textHidden:true,displayLevel:5,labelOffsetX:8,labelOffsetY:12};
  const themeRoad={id:'palette-road',name:'主路',color:'#123456',width:16,points:[{x:100,y:350},{x:500,y:350}]};
  const themeBuilding={id:'palette-building',color:'#aabbcc',points:original.points};
  await importMap({title:'Test City',roads:[themeRoad],stations:[],labels:[],buildings:[original,themeBuilding]});
  assert.deepEqual((await saved()).buildings[0],original);
  const switchTheme=style=>click('#cityStyle [data-city-style="'+style+'"]');
  await click('[data-tool=style]');
  assert.equal(await js("document.querySelector('#cityStylePanel').hidden"),false);
  assert.equal(await js("document.querySelectorAll('#cityStyle button svg').length"),4,'all themes have miniature maps');
  for(const [style,canvasColor] of [['parchment','#f4ead3'],['night','#17232b'],['blueprint','#164660'],['standard','#f7fbfc']]){
    await switchTheme(style);
    assert.equal(await js('document.documentElement.dataset.cityStyle'),style,'theme applies to the interface');
    assert.equal(await js("localStorage.getItem('fictional-city-style-v1')"),style,'theme preference persists locally');
    assert.equal(await js("getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim()"),canvasColor,'theme changes map canvas appearance');
    assert.deepEqual((await saved()).buildings[0],original,'theme never overwrites authored object colors or geometry');
    const colors=await js("['.road-line','.building-shape'].map((selector,index)=>document.querySelector('#mapContent '+selector).getAttribute(index?'fill':'stroke'))");
    if(style==='standard')assert.deepEqual(colors,[themeRoad.color,themeBuilding.color]);
    else assert.ok(colors[0]!==themeRoad.color&&colors[1]!==themeBuilding.color,'existing roads and buildings adopt the display palette');
    assert.deepEqual((await saved()).roads,[themeRoad]);
    assert.equal((await saved()).buildings[1].color,themeBuilding.color);
  }
  await switchTheme('night');await click('[data-tool=road]');
  assert.equal(await js("document.querySelector('#objectColor').value"),'#8faab5','new roads use the selected theme palette');
  assert.equal(await js("document.querySelector('#roadLabelPosition').value"),'inside');
  assert.equal(await js("document.querySelector('[data-tool=road]').nextElementSibling.id"),'roadDrawTypeControl');
  await click('[data-tool=metro]');
  assert.equal(await js("document.querySelector('[data-tool=metro]').nextElementSibling.id"),'drawModeControl');
  await click('[data-tool=bus]');
  assert.equal(await js("document.querySelector('[data-tool=bus]').nextElementSibling.nextElementSibling.id"),'levelControl');
  await click('[data-tool=style]');await switchTheme('standard');
  await click('[data-tool=select]');
  await importMap({title:'Test City',roads:[],stations:[],labels:[],buildings:[original]});
  assert.deepEqual((await saved()).buildingAreas,[]);
  assert.equal(await js("document.querySelectorAll('[data-layer=buildingAreas]').length"),1);
  assert.equal(await js("Boolean(document.querySelector('#buildingShape option[value=ring]')&&document.querySelector('#buildingShape option[value=cross]'))"),true);
  assert.equal(await js("document.querySelector('[data-tool=style]').closest('#drawingSidebar')!==null"),true);
  assert.equal(await js("document.querySelector('#cityStyle').closest('#inspectorSidebar')!==null"),true);
  assert.equal(await js("document.querySelector('#cityStylePanel').hidden"),true);
  assert.notEqual(await js("document.querySelector('[data-tool=roundabout] span').textContent"),await js("document.querySelector('[data-tool=station] span').textContent"),'roundabout and metro station use distinct icons');
  assert.ok(await js("document.querySelector('[data-tool=road]').getBoundingClientRect().height<=31"),'drawing tool rows are vertically compact');
  const stationFixture={title:'Station attachment test',roads:[],metros:[{id:'metro-old',name:'Old',color:'#aa2233',width:8,points:[{x:200,y:200},{x:400,y:200}]}],stations:[{id:'shared-stop',name:'Shared',x:300,y:200,color:'#aa2233',lineId:'metro-old',lineIds:['metro-old'],transfer:true,stationNumber:1}],labels:[]};
  await importMap(stationFixture);
  assert.deepEqual((await saved()).stations[0].lineIds,['metro-old']);
  const reroutedStationMap=await saved();reroutedStationMap.metros[0].points=[{x:200,y:300},{x:400,y:300}];
  await importMap(reroutedStationMap);
  let detachedStation=(await saved()).stations[0];
  assert.deepEqual(detachedStation.lineIds,[],'rerouting off a station clears stale line ownership');
  assert.equal(detachedStation.lineId,undefined);
  assert.equal(detachedStation.color,'#d14f51','detached station returns to its station default color');
  assert.equal(detachedStation.transfer,false,'stale automatic transfer status clears when the station is isolated');
  const reconnectedMap=await saved();reconnectedMap.metros.push({id:'metro-new',name:'New',color:'#1133cc',width:8,points:[{x:100,y:200},{x:300,y:200},{x:500,y:200}]});
  reconnectedMap.stations[0].transfer=true;
  await importMap(reconnectedMap);
  const reconnectedStation=(await saved()).stations[0];
  assert.deepEqual(reconnectedStation.lineIds,['metro-new']);
  assert.equal(reconnectedStation.lineId,'metro-new');
  assert.equal(reconnectedStation.color,'#1133cc','station adopts the newly attached line color');
  assert.equal(reconnectedStation.transfer,false,'old automatic transfer state does not survive a single-line reassignment');
  await importMap({title:'Test City',roads:[],stations:[],labels:[],buildings:[original]});
  console.log('PASS legacy geometry, manual level, visibility and label offsets are preserved');
  const physicalDrag=async(start,end)=>{
    await js("window.dragTrace=[];if(!window.dragTraceInstalled){window.dragTraceInstalled=true;for(const type of ['pointerdown','pointermove','pointerup','lostpointercapture'])document.addEventListener(type,e=>window.dragTrace.push([type,e.target.className||e.target.tagName,e.clientX,document.body.className]),true)}");
    await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    await call('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1});
    await pause(30);
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',...end,button:'none',buttons:1});
    await pause(30);
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',...end,button:'left',buttons:0,clickCount:1});
  };
  const sidebarWidth=side=>js('document.querySelector('+JSON.stringify(side==='left'?'#drawingSidebar':'#inspectorSidebar')+').getBoundingClientRect().width');
  for(const [side,delta] of [['left',70],['right',-90]]){
    const previous=await sidebarWidth(side),position=await js('(()=>{const b=document.querySelector(\'[data-sidebar-resize="'+side+'"]\').getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+80};})()');
    await physicalDrag(position,{x:position.x+delta,y:position.y});
    assert.ok(Math.abs((await sidebarWidth(side))-previous)>=60,'sidebar width follows dragging');
    const remembered=await sidebarWidth(side);await click('[data-sidebar-toggle="'+side+'"]');
    assert.equal(await sidebarWidth(side),0);
    if(side==='right'){
      const gap=await js("(()=>{const a=document.querySelector('#panYBar').getBoundingClientRect(),b=document.querySelector('[data-sidebar-toggle=right]').getBoundingClientRect(),zoom=document.querySelector('.view-controls').getBoundingClientRect();return {clear:a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom,track:{left:a.left,right:a.right,top:a.top,bottom:a.bottom},toggle:{left:b.left,right:b.right,top:b.top,bottom:b.bottom},zoom:{left:zoom.left,right:zoom.right},panel:document.querySelector('#inspectorSidebar').getBoundingClientRect(),hidden:document.querySelector('#inspectorSidebar').hidden}})()");assert.equal(gap.clear,true,'vertical scrollbar and right triangle do not overlap when right panel is hidden '+JSON.stringify(gap));assert.ok(gap.track.left>gap.zoom.right,'vertical scrollbar stays right of zoom panel');
    }
    await click('[data-sidebar-toggle="'+side+'"]');assert.equal(await sidebarWidth(side),remembered);
    if(side==='right'){
      const gap=await js("(()=>{const a=document.querySelector('#panYBar').getBoundingClientRect(),b=document.querySelector('[data-sidebar-toggle=right]').getBoundingClientRect(),zoom=document.querySelector('.view-controls').getBoundingClientRect(),panel=document.querySelector('#inspectorSidebar').getBoundingClientRect();return {clear:a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom,track:{left:a.left,right:a.right,top:a.top,bottom:a.bottom},toggle:{left:b.left,right:b.right,top:b.top,bottom:b.bottom},zoom:{left:zoom.left,right:zoom.right},panel:{left:panel.left,right:panel.right},hidden:document.querySelector('#inspectorSidebar').hidden}})()");assert.equal(gap.clear,true,'vertical scrollbar and right triangle do not overlap when right panel is open '+JSON.stringify(gap));assert.ok(gap.track.left>gap.zoom.right,'vertical scrollbar stays right of zoom panel');assert.ok(gap.toggle.right<=gap.panel.left+1,'right triangle remains outside the open inspector '+JSON.stringify(gap));
    }
  }
  const widths=[await sidebarWidth('left'),await sidebarWidth('right')];
  await call('Page.reload');await pause(500);assert.deepEqual([await sidebarWidth('left'),await sidebarWidth('right')],widths);
  await js("document.querySelectorAll('.layer-count').forEach((n,i)=>n.textContent=['2520','146','67','1','1194','115','21','3'][i%8])");
  const countEdges=await js("[...document.querySelectorAll('.layers .layer-details>summary .layer-count')].map(n=>n.getBoundingClientRect().right)");
  assert.ok(Math.max(...countEdges)-Math.min(...countEdges)<1,'all count columns share a right edge');
  for(const side of ['left','right'])await js('document.querySelector(\'[data-sidebar-resize="'+side+'"]\').dispatchEvent(new KeyboardEvent("keydown",{key:"Home",bubbles:true}))');
  assert.ok(await js("document.querySelector('.map-panel').clientWidth>=320"));
  console.log('PASS actual sidebar resize, collapse/restore, persisted widths, keyboard reset and count alignment');
  await js("window.prompt=()=> 'New Object'");
  const shapes={rect:4,ellipse:32,l:6,t:8,u:8,ring:10,cross:12};
  for(const [tool,kind,level] of [['buildingArea','buildingAreas',1],['building','buildings',2]]){
    const supported=tool==='building'?shapes:{rect:4,ellipse:32,l:6,t:8,u:8};
    for(const [shape,vertices] of Object.entries(supported)){
      await click('[data-tool="'+tool+'"]');
      await value('#buildingShape',shape,'change');
      await value('#buildingWidth',120);await value('#buildingHeight',80);await value('#buildingRotation',90);
      await mouse('mouseMoved',[650,350]);await pause(50);
      assert.ok(await js("document.querySelector('#previewLayer polygon')!==null"),'preset preview exists');
      await tap([650,350]);
      const object=(await saved())[kind].at(-1);
      assert.equal(object.points.length,vertices);assert.equal(object.displayLevel,level);
      assert.equal(object.buildingPreset.shape,shape);assert.equal(object.buildingPreset.rotation,90);
      assert.ok(Math.abs(object.buildingPreset.center.x-650)<=2&&Math.abs(object.buildingPreset.center.y-350)<=2,'preset follows the clicked map position within screen rounding');
      if(shape==='rect'){
        assert.equal(Math.max(...object.points.map(p=>p.x))-Math.min(...object.points.map(p=>p.x)),80);
        assert.equal(Math.max(...object.points.map(p=>p.y))-Math.min(...object.points.map(p=>p.y)),120);
      }
    }
  }
  assert.equal((await saved()).buildingAreas.length,5);assert.equal((await saved()).buildings.length,8);
  assert.equal(await js("getComputedStyle(document.querySelector('.building-area-shape')).fillOpacity"),'0.24');
  const rendered=await js("[...document.querySelectorAll('#mapContent>[data-kind]')].map(n=>n.dataset.kind)");
  assert.ok(rendered.lastIndexOf('buildingAreas')<rendered.indexOf('buildings'));
  console.log('PASS five presets for both categories, rotated dimensions, preview and default layers');
  const target=(await saved()).buildingAreas[0];
  await select('buildingAreas',target.id);
  await value('#buildingWidth',200);await value('#buildingHeight',100);await value('#buildingRotation',45);
  await click('#applyStyle');
  let edited=(await saved()).buildingAreas[0];assert.equal(edited.buildingPreset.width,200);assert.equal(edited.buildingPreset.rotation,45);
  assert.deepEqual(edited.buildingPreset.center,target.buildingPreset.center);
  const beforeInvalid=await saved();await value('#buildingWidth',0);await click('#applyStyle');assert.deepEqual(await saved(),beforeInvalid);
  await select('buildingAreas',target.id);await click('#showObject');assert.equal((await saved()).buildingAreas[0].hidden,true);
  await click('[data-object-visibility-id="'+target.id+'"]');assert.ok(!(await saved()).buildingAreas[0].hidden);
  await click('[data-text-object-list=buildingAreas] [data-object-text-id="'+target.id+'"]');
  assert.equal((await saved()).buildingAreas[0].textHidden,true);
  await value('#globalSearch','New Object');
  assert.ok(await js("document.querySelector('[data-search-kind=buildingAreas]')!==null"));
  await click('[data-search-kind=buildingAreas]');await click('#moveStackUp');assert.equal((await saved()).buildingAreas[0].displayLevel,2);
  await click('#undoAction');assert.equal((await saved()).buildingAreas[0].displayLevel,1);
  await click('#redoAction');assert.equal((await saved()).buildingAreas[0].displayLevel,2);
  console.log('PASS selected resize, rotation, invalid input, independent layers, text, search and history');
  await select('buildingAreas',target.id);await click('#editBoundary');
  edited=(await saved()).buildingAreas[0];const a=edited.points[0],b={x:a.x-25,y:a.y-20};
  await mouse('mousePressed',[a.x,a.y],'left',1);await mouse('mouseMoved',[b.x,b.y],'none',1);await mouse('mouseReleased',[b.x,b.y],'left');
  await click('#editBoundary');
  edited=(await saved()).buildingAreas[0];assert.ok(!edited.buildingPreset);assert.notDeepEqual(edited.points[0],a);
  const manualPoints=edited.points;await value('#objectName','Manual Area');await click('#applyStyle');assert.deepEqual((await saved()).buildingAreas[0].points,manualPoints);
  await click('#undoAction');await click('#undoAction');assert.ok((await saved()).buildingAreas[0].buildingPreset);
  await click('#redoAction');assert.ok(!(await saved()).buildingAreas[0].buildingPreset);
  console.log('PASS actual vertex drag converts preset to custom, rename retains geometry, undo restores preset');
  await click('#resetView');
  for(const [tool,kind] of [['building','buildings'],['buildingArea','buildingAreas']]){
    await click('[data-tool="'+tool+'"]');await value('#buildingShape','custom','change');
    const count=(await saved())[kind].length;
    for(const point of [[900,500],[1100,500],[1100,650],[940,670]])await tap(point);
    await tap([940,670],'right');assert.equal((await saved())[kind].length,count+1);assert.ok(!(await saved())[kind].at(-1).buildingPreset);
    await tap([500,700]);await tap([550,700]);await tap([600,700],'right');assert.equal((await saved())[kind].length,count+1);
    await escape();assert.equal(await js("document.querySelector('#previewLayer').childElementCount"),0);
  }
  await click('[data-tool=building]');await value('#buildingShape','rect','change');await value('#buildingWidth',90);
  const count=(await saved()).buildings.length;await js('window.prompt=()=>null');await tap([900,700]);assert.equal((await saved()).buildings.length,count);
  await js("window.prompt=()=> 'New Object'");await mouse('mouseMoved',[950,720]);await pause(50);await escape();
  assert.equal(await js("document.querySelector('#previewLayer').childElementCount"),0);
  await click('[data-tool=water]');assert.equal(await js("document.querySelector('#buildingControl').hidden"),true);
  console.log('PASS custom polygons, degenerate boundary rejection, prompt cancellation, escape and tool switching');
  const areaColors=[];
  for(const areaType of ['general','park','school','factory','residential','commercial']){
    await click('[data-tool=buildingArea]');await value('#buildingShape','rect','change');await value('#buildingRotation',0);
    await value('#buildingAreaType',areaType,'change');areaColors.push(await js("document.querySelector('#objectColor').value"));
    await tap([800,350]);const area=(await saved()).buildingAreas.at(-1);assert.equal(area.areaType,areaType);assert.equal(area.color,areaColors.at(-1));
  }
  assert.equal(new Set(areaColors).size,6);await click('[data-tool=building]');assert.ok(!areaColors.includes(await js("document.querySelector('#objectColor').value")));
  const categoryArea=(await saved()).buildingAreas.at(-1);await select('buildingAreas',categoryArea.id);
  await value('#buildingAreaType','park','change');await value('#objectColor','#112233');await click('#applyStyle');
  assert.equal((await saved()).buildingAreas.at(-1).areaType,'park');assert.equal((await saved()).buildingAreas.at(-1).color,'#112233');
  console.log('PASS six distinct land-use defaults, separate building color and custom color preservation');
  const direct=(await saved()).buildings.find(obj=>obj.buildingPreset?.shape==='rect');await select('buildings',direct.id);
  assert.equal(await js("document.querySelectorAll('[data-building-vertex]').length"),4);
  const countBefore=(await saved()).buildings.length,old=direct.points[0];
  await mouse('mousePressed',[old.x,old.y],'left',1);await mouse('mouseMoved',[old.x-24,old.y-18],'none',1);await mouse('mouseReleased',[old.x-24,old.y-18],'left');
  let directAfter=(await saved()).buildings.find(obj=>obj.id===direct.id);assert.ok(!directAfter.buildingPreset);assert.notDeepEqual(directAfter.points,direct.points);assert.equal((await saved()).buildings.length,countBefore);
  await click('#undoAction');assert.deepEqual((await saved()).buildings.find(obj=>obj.id===direct.id).points,direct.points);
  await click('#redoAction');await select('buildings',direct.id);
  const beforeTurn=(await saved()).buildings.find(obj=>obj.id===direct.id),bounds=beforeTurn.points.reduce((b,p)=>({minX:Math.min(b.minX,p.x),minY:Math.min(b.minY,p.y),maxX:Math.max(b.maxX,p.x),maxY:Math.max(b.maxY,p.y)}),{minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity}),center={x:(bounds.minX+bounds.maxX)/2,y:(bounds.minY+bounds.maxY)/2};
  const handle=await js("(()=>{const n=document.querySelector('[data-building-rotate]');return {x:+n.getAttribute('cx'),y:+n.getAttribute('cy')};})()");
  const radius=center.y-handle.y;await mouse('mousePressed',[handle.x,handle.y],'left',1);await mouse('mouseMoved',[center.x+radius,center.y],'none',1);await mouse('mouseReleased',[center.x+radius,center.y],'left');
  const turned=(await saved()).buildings.find(obj=>obj.id===direct.id),length=points=>Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y);
  assert.ok(Math.abs(turned.buildingRotation-90)<3);assert.ok(Math.abs(length(turned.points)-length(beforeTurn.points))<.000001);assert.ok(!turned.buildingPreset);
  await value('#buildingRotation',0);await click('#applyStyle');const numeric=(await saved()).buildings.find(obj=>obj.id===direct.id);
  numeric.points.forEach((p,i)=>{assert.ok(Math.abs(p.x-beforeTurn.points[i].x)<.000001);assert.ok(Math.abs(p.y-beforeTurn.points[i].y)<.000001);});
  const cancelStart=numeric.points[0];await mouse('mousePressed',[cancelStart.x,cancelStart.y],'left',1);await mouse('mouseMoved',[cancelStart.x+30,cancelStart.y+40],'none',1);await escape();await mouse('mouseReleased',[cancelStart.x+30,cancelStart.y+40],'left');
  assert.deepEqual((await saved()).buildings.find(obj=>obj.id===direct.id).points,numeric.points);
  const moveMap=await saved();moveMap.buildings.push({id:'move-target',name:'Move target',color:'#c58c72',displayLevel:2,buildingRotation:0,points:[{x:2400,y:900},{x:2500,y:900},{x:2520,y:1000},{x:2400,y:1020}]});await importMap(moveMap);
  const moveTarget=(await saved()).buildings.find(obj=>obj.id==='move-target');await select('buildings',moveTarget.id);
  assert.equal(await js("document.querySelectorAll('[data-building-scale]').length"),8);
  const resizeObject=async(corner,dx,dy,ctrl=false)=>{
    const handle=await js('(()=>{const n=document.querySelector(\'[data-building-scale="'+corner+'"]\');return [+n.getAttribute("x")+(+n.getAttribute("width"))/2,+n.getAttribute("y")+(+n.getAttribute("height"))/2]})()');
    await mouse('mousePressed',handle,'left',1,ctrl?2:0);await mouse('mouseMoved',[handle[0]+dx,handle[1]+dy],'none',1,ctrl?2:0);await mouse('mouseReleased',[handle[0]+dx,handle[1]+dy],'left',0,ctrl?2:0);
  };
  const getBounds=points=>points.reduce((b,p)=>({minX:Math.min(b.minX,p.x),minY:Math.min(b.minY,p.y),maxX:Math.max(b.maxX,p.x),maxY:Math.max(b.maxY,p.y)}),{minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity});
  const freeBefore=(await saved()).buildings.find(obj=>obj.id===moveTarget.id),freeBounds=getBounds(freeBefore.points);
  await resizeObject('se',45,15,false);
  const freeAfter=(await saved()).buildings.find(obj=>obj.id===moveTarget.id),freeBoundsAfter=getBounds(freeAfter.points);
  const freeScaleX=(freeBoundsAfter.maxX-freeBoundsAfter.minX)/(freeBounds.maxX-freeBounds.minX),freeScaleY=(freeBoundsAfter.maxY-freeBoundsAfter.minY)/(freeBounds.maxY-freeBounds.minY);
  assert.ok(freeScaleX>1.2&&freeScaleY>1.05&&Math.abs(freeScaleX-freeScaleY)>.1,'corner drag freely scales both dimensions');
  await click('#undoAction');assert.deepEqual((await saved()).buildings.find(obj=>obj.id===moveTarget.id).points,freeBefore.points);await click('#redoAction');await select('buildings',moveTarget.id);
  const ratioBefore=(await saved()).buildings.find(obj=>obj.id===moveTarget.id),ratioBounds=getBounds(ratioBefore.points);
  await resizeObject('se',40,8,true);
  const ratioAfter=(await saved()).buildings.find(obj=>obj.id===moveTarget.id),ratioBoundsAfter=getBounds(ratioAfter.points);
  const ratioX=(ratioBoundsAfter.maxX-ratioBoundsAfter.minX)/(ratioBounds.maxX-ratioBounds.minX),ratioY=(ratioBoundsAfter.maxY-ratioBoundsAfter.minY)/(ratioBounds.maxY-ratioBounds.minY);
  assert.ok(Math.abs(ratioX-ratioY)<.04,'Ctrl corner drag preserves aspect ratio');
  await select('buildings',moveTarget.id);const edgeBefore=(await saved()).buildings.find(obj=>obj.id===moveTarget.id),edgeBounds=getBounds(edgeBefore.points);
  await resizeObject('e',30,0,true);const edgeAfter=(await saved()).buildings.find(obj=>obj.id===moveTarget.id),edgeBoundsAfter=getBounds(edgeAfter.points);
  assert.ok(Math.abs((edgeBoundsAfter.maxX-edgeBoundsAfter.minX)/(edgeBounds.maxX-edgeBounds.minX)-(edgeBoundsAfter.maxY-edgeBoundsAfter.minY)/(edgeBounds.maxY-edgeBounds.minY))<.04,'Ctrl edge drag scales proportionally from the center');
  await select('buildings',moveTarget.id);const cancelSnapshot=await saved();
  const cancelHandle=await js("(()=>{const n=document.querySelector('[data-building-scale=nw]');return [+n.getAttribute('x')+ +n.getAttribute('width')/2,+n.getAttribute('y')+ +n.getAttribute('height')/2]})()");
  await mouse('mousePressed',cancelHandle,'left',1);await mouse('mouseMoved',[cancelHandle[0]-25,cancelHandle[1]-25],'none',1);await escape();await mouse('mouseReleased',[cancelHandle[0]-25,cancelHandle[1]-25],'left');
  const cancelledMap=await saved(),cancelledObject=cancelledMap.buildings.find(obj=>obj.id===moveTarget.id),originalObject=cancelSnapshot.buildings.find(obj=>obj.id===moveTarget.id);assert.deepEqual(cancelledObject,originalObject,'cancelled scale restores building without adding history '+JSON.stringify({cancelledObject,originalObject}));
  const moveBefore=(await saved()).buildings.find(obj=>obj.id===moveTarget.id),moveBounds=moveBefore.points.reduce((b,p)=>({minX:Math.min(b.minX,p.x),minY:Math.min(b.minY,p.y),maxX:Math.max(b.maxX,p.x),maxY:Math.max(b.maxY,p.y)}),{minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity}),moveStart={x:(moveBounds.minX+moveBounds.maxX)/2,y:(moveBounds.minY+moveBounds.maxY)/2};
  await select('buildings',moveTarget.id);
  const panBefore=await js("document.querySelector('#mapSvg').getAttribute('viewBox')");
  await click('[data-tool=pan]');assert.equal(await js("document.querySelector('#mapViewport').classList.contains('panning-mode')"),true);
  await mouse('mousePressed',[moveStart.x,moveStart.y],'left',1);await mouse('mouseMoved',[moveStart.x+55,moveStart.y+33],'none',1);await mouse('mouseReleased',[moveStart.x+55,moveStart.y+33],'left');
  assert.notEqual(await js("document.querySelector('#mapSvg').getAttribute('viewBox')"),panBefore);
  assert.deepEqual((await saved()).buildings.find(obj=>obj.id===moveTarget.id).points,moveBefore.points);
  const panAfter=await js("document.querySelector('#mapSvg').getAttribute('viewBox')");
  const panCenter=await js("(()=>{const [x,y,w,h]=document.querySelector('#mapSvg').getAttribute('viewBox').split(' ').map(Number);return [x+w/2,y+h/2]})()");
  await click('[data-tool=pan]');await mouse('mousePressed',panCenter,'left',1);await mouse('mouseMoved',[panCenter[0]+95,panCenter[1]+70],'none',1);await mouse('mouseReleased',[panCenter[0]+95,panCenter[1]+70],'left');
  assert.notEqual(await js("document.querySelector('#mapSvg').getAttribute('viewBox')"),panAfter);
  await click('[data-tool=select]');await tap([moveStart.x,moveStart.y]);
  assert.equal(await js("document.querySelector('#mapViewport').classList.contains('panning-mode')"),false);
  const selectionView=await js("document.querySelector('#mapSvg').getAttribute('viewBox')"),selectionObject=(await saved()).buildings.find(obj=>obj.id===moveTarget.id);
  await mouse('mousePressed',[moveStart.x,moveStart.y],'left',1);await mouse('mouseMoved',[moveStart.x+70,moveStart.y+40],'none',1);await mouse('mouseReleased',[moveStart.x+70,moveStart.y+40],'left');
  assert.equal(await js("document.querySelector('#mapSvg').getAttribute('viewBox')"),selectionView,'select mode does not pan on object drag');
  assert.deepEqual((await saved()).buildings.find(obj=>obj.id===moveTarget.id).points,selectionObject.points,'select mode does not translate a building body');
  const blankScreen=await js("(()=>{const b=document.querySelector('#mapSvg').getBoundingClientRect();return {x:b.left+12,y:b.top+12}})()"),blankMap=await js('(()=>{const q=new DOMPoint('+blankScreen.x+','+blankScreen.y+').matrixTransform(document.querySelector("#mapSvg").getScreenCTM().inverse());return [q.x,q.y]})()');
  await mouse('mousePressed',blankMap,'left',1);await mouse('mouseMoved',[blankMap[0]+70,blankMap[1]+40],'none',1);await mouse('mouseReleased',[blankMap[0]+70,blankMap[1]+40],'left');
  assert.equal(await js("document.querySelector('#mapSvg').getAttribute('viewBox')"),selectionView,'select mode does not pan on blank drag');
  console.log('PASS free/Ctrl-proportional scaling, select-only behavior, undo/redo, and dedicated pan mode');
  const presetTurn=(await saved()).buildingAreas.find(obj=>obj.buildingPreset);await select('buildingAreas',presetTurn.id);
  const rotateHandle=await js("(()=>{const n=document.querySelector('[data-building-rotate]');return {x:+n.getAttribute('cx'),y:+n.getAttribute('cy')};})()"),pivot=presetTurn.buildingPreset.center,r=pivot.y-rotateHandle.y;
  await mouse('mousePressed',[rotateHandle.x,rotateHandle.y],'left',1);await mouse('mouseMoved',[pivot.x+r,pivot.y],'none',1);await mouse('mouseReleased',[pivot.x+r,pivot.y],'left');
  const keptPreset=(await saved()).buildingAreas.find(obj=>obj.id===presetTurn.id);assert.equal(keptPreset.buildingPreset.shape,presetTurn.buildingPreset.shape);assert.notDeepEqual(keptPreset.points,presetTurn.points);
  console.log('PASS direct vertex manipulation, draggable rotation for edited and preset shapes, numeric rotation, escape rollback and single-step history');
  let roundTrip=await saved();await importMap(roundTrip);assert.deepEqual(await saved(),roundTrip);
  await call('Page.reload');await pause(500);await click('#saveMap');assert.deepEqual(await saved(),roundTrip);
  await click('#fitMap');assert.ok(await js("document.querySelector('#mapSvg').getAttribute('viewBox')!=='0 0 1600 1000'"));
  await select('buildingAreas',target.id);await js('document.activeElement.blur()');await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Delete',code:'Delete'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Delete',code:'Delete'});
  assert.equal((await saved()).buildingAreas.length,roundTrip.buildingAreas.length-1);
  await click('#undoAction');assert.equal((await saved()).buildingAreas.length,roundTrip.buildingAreas.length);
  roundTrip=await saved();await js('window.confirm=()=>true');await click('#newMap');assert.deepEqual((await saved()).buildingAreas,[]);
  await click('#undoAction');assert.deepEqual(await saved(),roundTrip);
  const crossingRoad=(id,a,b,level)=>({id,name:id,color:'#526b79',width:14,points:[a,b],segmentLevels:[level]});
  const interchangeFixture={title:'Interchange test',roads:[
    crossingRoad('a-h',{x:400,y:500},{x:600,y:500},1),crossingRoad('a-v',{x:500,y:400},{x:500,y:600},0),
    crossingRoad('t-h',{x:600,y:500},{x:800,y:500},1),crossingRoad('t-branch',{x:700,y:500},{x:700,y:600},0),
    crossingRoad('b-h',{x:900,y:500},{x:1100,y:500},0),crossingRoad('b-v',{x:1000,y:400},{x:1000,y:600},1),crossingRoad('b-d',{x:1000,y:500},{x:1100,y:400},-1),
    crossingRoad('c-h',{x:400,y:900},{x:600,y:900},0),crossingRoad('c-v',{x:500,y:800},{x:500,y:1000},1),crossingRoad('c-d',{x:400,y:800},{x:600,y:1000},-1),
    crossingRoad('d-h',{x:1000,y:820},{x:1200,y:820},0),crossingRoad('d-v',{x:1100,y:720},{x:1100,y:920},1),
    crossingRoad('d-d1',{x:1000,y:720},{x:1200,y:920},-1),crossingRoad('d-d2',{x:1000,y:920},{x:1200,y:720},2)
  ],stations:[],labels:[]};
  await importMap(interchangeFixture);assert.equal((await saved()).interchanges.length,0);
  await click('[data-tool=interchange]');assert.equal(await js("document.querySelector('#interchangeControl').hidden"),true,'picker waits for a junction');
  await tap([700,500]);assert.equal(await js("document.querySelectorAll('#interchangeArmList input').length"),3);
  await click('#confirmInterchange');
  let bridges=(await saved()).interchanges;assert.equal(bridges.length,1);assert.equal(bridges[0].directionCount,3);assert.equal(bridges[0].arms.length,3);
  await click('[data-layer=interchanges]');assert.equal(await js("document.querySelectorAll('#mapContent [data-kind=interchanges]').length"),0);await click('[data-layer=interchanges]');
  await tap([500,500]);assert.equal(await js("document.querySelectorAll('#interchangeArmList input').length"),4);await click('#confirmInterchange');assert.equal((await saved()).interchanges.length,2);
  await tap([500,500]);await click('#confirmInterchange');assert.equal((await saved()).interchanges.length,2,'duplicate bridge is rejected');
  const branchFixture=await saved();branchFixture.interchanges=[];await importMap(branchFixture);await tap([500,500]);await click('#confirmInterchange');
  bridges=(await saved()).interchanges;assert.equal(bridges.length,1);assert.equal(bridges[0].directionCount,4);assert.equal(bridges[0].arms.length,4);
  await tap([1000,500]);assert.equal(await js("document.querySelectorAll('#interchangeArmList input').length"),5);
  const setArms=async indices=>{const count=await js("document.querySelectorAll('#interchangeArmList input').length");for(let index=0;index<count;index++){const checked=await js('document.querySelector(\'[data-interchange-arm-index="'+index+'"]\').checked');if(checked!==indices.includes(index))await click('[data-interchange-arm-index="'+index+'"]');}};
  await setArms([0,1]);assert.equal(await js("document.querySelector('#confirmInterchange').disabled"),true,'fewer than three directions cannot be added');
  await setArms([0,1,2,3]);assert.equal(await js("document.querySelector('#confirmInterchange').disabled"),false);await click('#confirmInterchange');
  bridges=(await saved()).interchanges;assert.equal(bridges.length,2);assert.equal(bridges[1].directionCount,4);assert.equal(bridges[1].arms.length,4,'five-way junction allows choosing four approaches');
  await tap([500,900]);assert.equal(await js("document.querySelectorAll('#interchangeArmList input').length"),6);await click('#confirmInterchange');bridges=(await saved()).interchanges;assert.equal(bridges.length,3);assert.equal(bridges[2].arms.length,6);

  const leftResizer=await js("(()=>{const b=document.querySelector('[data-sidebar-resize=left]').getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+80};})()");
  await physicalDrag(leftResizer,{x:100,y:leftResizer.y});
  assert.equal(await sidebarWidth('left'),128);
  await tap([1100,820]);
  assert.equal(await js("document.querySelectorAll('#interchangeArmList input:checked').length"),8);
  await click('[data-interchange-arm-index="7"]');
  assert.match(await js("document.querySelector('#interchangeSelectionCount').textContent"),/已选 7 向/);
  assert.equal(await js("document.querySelector('#confirmInterchange').disabled"),false,'seven approaches are also valid');
  await click('[data-interchange-arm-index="7"]');
  await call('Emulation.setDeviceMetricsOverride',{width:980,height:400,deviceScaleFactor:1,mobile:false});
  assert.equal(await sidebarWidth('left'),128);
  const panelLayout=await js(`(()=>{
    const map=document.querySelector('#mapViewport').getBoundingClientRect(),panel=document.querySelector('#interchangeControl').getBoundingClientRect();
    const button=document.querySelector('#confirmInterchange').getBoundingClientRect(),list=document.querySelector('#interchangeArmList'),rect=list.getBoundingClientRect();
    return {within:panel.left>=map.left&&panel.right<=map.right&&panel.top>=map.top&&panel.bottom<=map.bottom&&panel.width>200,
      buttonVisible:button.bottom<=panel.bottom&&document.elementFromPoint(button.x+button.width/2,button.y+button.height/2)?.id==='confirmInterchange',
      scrollable:list.scrollHeight>list.clientHeight,scrollPoint:{x:rect.x+rect.width/2,y:rect.y+rect.height/2}};
  })()`);
  assert.ok(panelLayout.within&&panelLayout.buttonVisible&&panelLayout.scrollable,JSON.stringify(panelLayout));
  const viewBeforeScroll=await js("document.querySelector('#mapSvg').getAttribute('viewBox')");
  await call('Input.dispatchMouseEvent',{type:'mouseWheel',...panelLayout.scrollPoint,deltaX:0,deltaY:300});
  await pause(100);
  assert.ok(await js("document.querySelector('#interchangeArmList').scrollTop>0"),'wheel scrolls the approach list');
  assert.equal(await js("document.querySelector('#mapSvg').getAttribute('viewBox')"),viewBeforeScroll,'wheel over the picker does not zoom the map');
  await click('#confirmInterchange');
  bridges=(await saved()).interchanges;assert.equal(bridges.length,4);assert.equal(bridges[3].directionCount,8);assert.equal(bridges[3].arms.length,8);
  assert.equal(await js("document.querySelector('#interchangeControl').hidden"),true);
  await call('Emulation.setDeviceMetricsOverride',{width:1600,height:1100,deviceScaleFactor:1,mobile:false});

  const overLimit=await saved();overLimit.interchanges.pop();
  overLimit.roads.push(crossingRoad('d-extra',{x:1000,y:770},{x:1200,y:870},3));
  await importMap(overLimit);await tap([1100,820]);
  assert.equal(await js("document.querySelectorAll('#interchangeArmList input').length"),10);
  assert.equal(await js("document.querySelectorAll('#interchangeArmList input:checked').length"),0,'large junction explicitly asks for a subset');
  await setArms([0,1,2,3,4,5,6,7]);assert.equal(await js("document.querySelector('#confirmInterchange').disabled"),false);
  await click('[data-interchange-arm-index="8"]');
  assert.equal(await js("document.querySelectorAll('#interchangeArmList input:checked').length"),8,'a ninth approach cannot be selected');
  await click('#cancelInterchange');
  const roundaboutFixture={title:'Roundabout test',roads:[
    crossingRoad('round-h',{x:300,y:300},{x:700,y:300},0),
    crossingRoad('round-v',{x:500,y:100},{x:500,y:500},0),
    crossingRoad('round-d1',{x:350,y:150},{x:650,y:450},0),
    crossingRoad('round-d2',{x:350,y:450},{x:650,y:150},0)
  ],stations:[],labels:[]};
  await importMap(roundaboutFixture);
  await click('[data-tool=roundabout]');
  assert.equal(await js("document.querySelector('#roundaboutControl').hidden"),false,'roundabout presets are available in the tool');
  await tap([500,300]);
  assert.match(await js("document.querySelector('#roundaboutStatus').textContent"),/8 个同层道路方向/);
  await value('#roundaboutPreset','primary','change');
  assert.equal(await js("document.querySelector('#previewLayer .roundabout-ring').getAttribute('r')"),'8','primary-road preset is reduced again');
  assert.equal(await js("document.querySelector('#previewLayer .roundabout-road').getAttribute('stroke')"),'#526b79','roundabout follows connected road color');
  assert.equal(await js("document.querySelector('#previewLayer .roundabout-road').getAttribute('stroke-width')"),'6','roundabout lane is compact');
  await click('#confirmRoundabout');
  let roundabouts=(await saved()).roundabouts;
  assert.equal(roundabouts.length,1);assert.equal(roundabouts[0].preset,'primary');assert.equal(roundabouts[0].roadIds.length,4);
  assert.equal(await js("document.querySelectorAll('#mapContent [data-kind=roundabouts]').length"),1);
  assert.equal(await js("document.querySelector('#roundaboutControl').hidden"),true);
  await click('[data-layer=roundabouts]');
  assert.equal(await js("document.querySelectorAll('#mapContent [data-kind=roundabouts]').length"),0,'roundabout layer can be hidden');
  await click('[data-layer=roundabouts]');
  await click('[data-tool=select]');
  await js("document.querySelector('[data-kind=roundabouts]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
  assert.equal(await js("document.querySelector('#roundaboutSizeControl').hidden"),false,'selected roundabout exposes a size control');
  assert.deepEqual(await js("Array.from(document.querySelector('#roundaboutSize').options,option=>option.value)"),['primary','secondary','local']);
  await value('#roundaboutSize','local','change');
  assert.equal((await saved()).roundabouts[0].preset,'local','roundabout size preset is saved');
  assert.equal(await js("document.querySelector('#mapContent .roundabout-road').getAttribute('r')"),'4','roundabout redraws at the chosen size');
  await js('document.activeElement.blur()');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Delete',code:'Delete'});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Delete',code:'Delete'});
  assert.equal((await saved()).roundabouts.length,0,'roundabouts can be selected and deleted');
  await click('#undoAction');assert.equal((await saved()).roundabouts.length,1,'roundabout deletion is undoable');
  await importMap(await saved());
  assert.equal((await saved()).roundabouts.length,1,'roundabout survives JSON import/export normalization');
  const malformedRoundabout=await saved();malformedRoundabout.roundabouts[0].preset='unknown';
  await importMap(malformedRoundabout);assert.equal((await saved()).roundabouts.length,0,'invalid roundabout presets are discarded on import');
  const expresswayFixture={title:'Expressway test',roads:[crossingRoad('express-main',{x:350,y:500},{x:650,y:500},2)],stations:[],labels:[]};
  await importMap(expresswayFixture);
  await click('[data-tool=road]');
  assert.equal(await js("document.querySelector('#roadDrawTypeControl').hidden"),false);
  await value('#roadDrawType','expressway','change');
  assert.equal(await js("document.querySelector('#drawModeControl').hidden"),true,'expressway mode hides ordinary road controls');
  await tap([400,500]);
  assert.match(await js("document.querySelector('#expresswayDrawStatus').textContent"),/终点/);
  await mouse('mouseMoved',[600,500]);
  await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  assert.equal(await js("document.querySelectorAll('#previewLayer .expressway-preview-line').length"),3,'expressway preview shows a mainline and two side-road guides');
  assert.equal(await js("getComputedStyle(document.querySelector('#previewLayer .expressway-preview-main')).strokeDasharray!=='none'"),true,'expressway preview is dashed');
  await tap([600,500]);
  assert.equal((await saved()).roads.length,1,'left-clicks only add to the rapid-road draft');
  assert.match(await js("document.querySelector('#expresswayDrawStatus').textContent"),/右键完成/);
  await tap([600,500],'right');
  let expresswayMap=await saved(),sourceRoad=expresswayMap.roads.find(road=>road.id==='express-main');
  assert.equal(sourceRoad.busRestrictedSections.length,1,'only the selected source-road interval is blocked to buses');
  let mainRoad=expresswayMap.roads.find(road=>road.expresswayRole==='main');
  assert.equal(mainRoad.roadClass,'expressway');assert.equal(mainRoad.segmentLevels[0],2);assert.equal(mainRoad.width,14,'expressway mainline preserves the original road width');
  let serviceRoads=expresswayMap.roads.filter(road=>road.expresswayFor===mainRoad.id);
  assert.equal(serviceRoads.length,2);assert.deepEqual(serviceRoads.map(road=>road.segmentLevels[0]),[0,0],'elevated main road gets ground-level service roads');
  assert.ok(serviceRoads.every(road=>road.width<=4),'service lanes stay very narrow');
  assert.ok(Math.hypot(serviceRoads[0].points[0].x-mainRoad.points[0].x,serviceRoads[0].points[0].y-mainRoad.points[0].y)<12,'service lanes hug the expressway');
  await click('[data-tool=bus]');await click('#levelUp');await click('#levelUp');
  await tap([500,500]);assert.equal((await saved()).buses.length,0,'bus cannot snap to the elevated expressway mainline');
  assert.match(await js("document.querySelector('#toast').textContent"),/没有层级/);
  await click('#levelDown');await click('#levelDown');
  const lowerService=serviceRoads.find(road=>road.expresswaySide===-1),serviceY=lowerService.points[0].y;
  await tap([450,serviceY]);await tap([550,serviceY]);await tap([550,serviceY],'right');
  assert.equal((await saved()).buses.length,1,'bus can use the generated ground-level service road');
  await importMap(await saved());assert.equal((await saved()).roads.filter(road=>road.expresswayFor===mainRoad.id).length,2,'service road links persist through JSON import');

  const gradedRoads=[
    {...crossingRoad('first',{x:240,y:440},{x:460,y:440},0),points:[{x:240,y:440},{x:360,y:440},{x:460,y:380}],roadClass:'primary'},
    {...crossingRoad('second',{x:460,y:280},{x:460,y:560},0),roadClass:'primary',width:18},
    {...crossingRoad('other-grade',{x:460,y:320},{x:680,y:320},0),roadClass:'secondary'},
    {...crossingRoad('local',{x:460,y:540},{x:680,y:540},0),roadClass:'local'},
    {...crossingRoad('overpass',{x:520,y:385},{x:570,y:560},1),roadClass:'primary'}
  ];
  await importMap({...expresswayFixture,roads:gradedRoads});await click('[data-tool=road]');
  await tap([600,540]);assert.match(await js("document.querySelector('#toast').textContent"),/小路不能/);
  await tap([270,440]);await tap([360,440]);await tap([610,320]);assert.match(await js("document.querySelector('#toast').textContent"),/同一等级/);
  await tap([545,470]);assert.match(await js("document.querySelector('#toast').textContent"),/未找到/);
  assert.equal((await saved()).roads.length,gradedRoads.length);
  await mouse('mouseMoved',[460,505]);await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  assert.ok(await js("document.querySelectorAll('#previewLayer .expressway-preview-main').length>=2"),'preview covers all same-grade roads in the draft route');
  await tap([460,505]);
  assert.equal((await saved()).roads.length,gradedRoads.length,'multi-click rapid-road drawing stays a draft until right-click');
  await tap([460,505],'right');
  const connected=await saved(),mains=connected.roads.filter(road=>road.expresswayRole==='main');
  assert.deepEqual(mains.map(road=>road.expresswaySourceRoadId),['first','second']);
  assert.deepEqual(mains.map(road=>road.width),[14,18]);
  assert.ok(mains[0].points.some(point=>point.x===360&&point.y===440),'expressway follows a turn of the original road');
  assert.deepEqual(mains[0].points.at(-1),mains[1].points[0],'upgraded sections meet at the junction');
  assert.deepEqual(connected.roads.slice(0,2).map(road=>road.busRestrictedSections.length),[1,1]);
  await click('#undoAction');assert.deepEqual((await saved()).roads,gradedRoads);
  await click('#redoAction');assert.deepEqual((await saved()).roads,connected.roads);
  await importMap(roundaboutFixture);
  const stressRoads=Array.from({length:180},(_,roadIndex)=>{
    const y=10000+roadIndex*40,points=Array.from({length:24},(_,index)=>({x:10000+index*16,y}));
    return {id:'stress-'+roadIndex,name:'',color:'#526b79',width:10,points,segmentLevels:Array(23).fill(0)};
  });
  await importMap({...roundaboutFixture,roundabouts:[],roads:[...roundaboutFixture.roads,...stressRoads]});
  await click('[data-tool=roundabout]');
  const roundaboutClickStart=Date.now();await tap([500,300]);const roundaboutClickDuration=Date.now()-roundaboutClickStart;
  assert.ok(roundaboutClickDuration<1000,`nearby roundabout lookup stays responsive with 4,320 distant segments (${roundaboutClickDuration}ms)`);
  assert.equal(await js("document.querySelector('#roundaboutControl').hidden"),false);
  await importMap({...overLimit,interchanges:bridges});

  const persisted=await saved();await importMap(persisted);assert.deepEqual((await saved()).interchanges,persisted.interchanges);
  assert.equal((await saved()).interchanges[3].directionCount,8,'eight-way interchange survives importing');
  await click('[data-tool=select]');await js("document.querySelector('[data-kind=interchanges][data-id="+JSON.stringify(bridges[1].id)+"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
  assert.equal(await js("document.querySelector('#selectionLayer circle.selected-outline')!==null"),true,'interchange can be selected');
  await js('document.activeElement.blur()');await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Delete',code:'Delete'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Delete',code:'Delete'});
  assert.equal((await saved()).interchanges.length,3);await click('#undoAction');assert.equal((await saved()).interchanges.length,4);
  await click('[data-tool=bus]');
  for(let i=0;i<6;i++)if(await js("document.querySelector('#drawLevelValue').textContent.trim()")!=='地面 0')await click('#levelDown');
  await tap([425,900]);await click('#levelUp');await tap([500,975]);await tap([500,975],'right');
  assert.equal((await saved()).buses.length,1,'bus route can cross the interchange between road levels: '+await js("document.querySelector('#toast').textContent"));
  console.log('PASS 3–8-way interchanges, same-level roundabouts, expressway service roads and bus restrictions, layers, JSON round-trip, deletion/undo and cross-level bus routing');
  assert.deepEqual(errors,[]);
  await js("document.querySelector('.inspector>section:first-of-type .inspector-section-details').open=false;document.querySelector('.help .inspector-section-details').open=false;document.querySelector('#inspectorSidebar').scrollTop=0");
  const screenshot=await call('Page.captureScreenshot',{format:'png'}),screenshotFile=path.join(profile,'interface.png');
  fs.writeFileSync(screenshotFile,Buffer.from(screenshot.data,'base64'));console.log('SCREENSHOT '+screenshotFile);
  console.log('PASS JSON round-trip, reload, fit, deletion, new-map reset and undo; zero runtime exceptions');
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{clearTimeout(deadline);socket?.close();browser.kill();});
