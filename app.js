(() => {
  const svg = document.querySelector('#mapSvg');
  const content = document.querySelector('#mapContent');
  const selectionLayer = document.querySelector('#selectionLayer');
  const preview = document.querySelector('#previewLayer');
  const viewport = document.querySelector('#mapViewport');
  const $ = s => document.querySelector(s);
  const el = (name, attrs = {}) => { const n = document.createElementNS('http://www.w3.org/2000/svg', name); Object.entries(attrs).forEach(([k,v]) => n.setAttribute(k, v)); return n; };
  const defaults = { road:{ color:'#506c79', width:16, name:'', elevation:'ground', roadClass:'primary', labelPosition:'inside' }, bus:{ color:'#2d8a57', width:6, name:'', lineStyle:'solid', labelColor:'#2d8a57', labelTextColor:'#ffffff', labelShape:'pill', labelSize:16 }, metro:{ color:'#d14f51', width:8, name:'', lineStyle:'solid', labelColor:'#d14f51', labelTextColor:'#ffffff', labelShape:'pill', labelSize:16 }, railway:{ color:'#8b5fa8', width:8, name:'', lineStyle:'solid', labelColor:'#8b5fa8', labelTextColor:'#ffffff', labelShape:'pill', labelSize:16 }, station:{ color:'#d14f51', name:'' }, railStation:{ color:'#8b5fa8', name:'' }, building:{ color:'#b7a58d', name:'' }, area:{ color:'#74a989', name:'' }, label:{ color:'#18394a', name:'', size:22 } };
  const roadClassStyles={expressway:{width:22,color:'#385d70'},primary:{width:16,color:'#506c79'},secondary:{width:11,color:'#6e7d82'},local:{width:6,color:'#899397'}};
  const cityStylePresets={
    standard:{label:'标准地图',canvas:'#f7fbfc',grid:'#dce5e8',roads:{expressway:'#385d70',primary:'#506c79',secondary:'#6e7d82',local:'#899397'},bus:'#2d8a57',metro:'#d14f51',railway:'#8b5fa8',building:'#b7a58d',area:'#74a989',water:'#58acc8',terrain:'#a9754b'},
    parchment:{label:'复古纸图',canvas:'#f4ead3',grid:'#e0d1b3',roads:{expressway:'#674c35',primary:'#856b4d',secondary:'#a58a65',local:'#b8a27e'},bus:'#4e7658',metro:'#a95750',railway:'#765f82',building:'#ba9168',area:'#93935f',water:'#79a8ad',terrain:'#a57950'},
    night:{label:'夜间地图',canvas:'#17232b',grid:'#293942',roads:{expressway:'#b6d0db',primary:'#8faab5',secondary:'#708993',local:'#586e79'},bus:'#6fce91',metro:'#ff8586',railway:'#c8a3ed',building:'#52667b',area:'#5e917d',water:'#4481ae',terrain:'#657f72'},
    blueprint:{label:'蓝图',canvas:'#164660',grid:'#235873',roads:{expressway:'#f2d36d',primary:'#e3f1f6',secondary:'#b9d9e5',local:'#7faabd'},bus:'#ffad72',metro:'#74e0ec',railway:'#e7c3ff',building:'#5b97b4',area:'#7fbdcc',water:'#559cce',terrain:'#6897a8'}
  };
  let activeCityStyle='standard';
  function applyCityStyle(styleName,save=true,renderNow=true){
    activeCityStyle=Object.hasOwn(cityStylePresets,styleName)?styleName:'standard';
    const theme=cityStylePresets[activeCityStyle];
    document.documentElement.dataset.cityStyle=activeCityStyle;
    $('#cityStyle').querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.cityStyle===activeCityStyle)));
    Object.entries(theme.roads).forEach(([kind,color])=>{roadClassStyles[kind].color=color;});
    defaults.road.color=theme.roads.primary;
    defaults.bus.color=defaults.bus.labelColor=theme.bus;
    defaults.metro.color=defaults.metro.labelColor=theme.metro;
    defaults.railway.color=defaults.railway.labelColor=theme.railway;
    defaults.station.color=theme.metro;defaults.railStation.color=theme.railway;
    $('#cityStyleHint').textContent=theme.label+'：仅改变显示和交通线默认配色；切回标准地图可查看原配色。';
    if(!selected){
      if(tool==='road')$('#objectColor').value=roadClassStyles[$('#roadClass').value]?.color||theme.roads.primary;
      else if(tool==='bus')$('#objectColor').value=theme.bus;
      else if(tool==='metro')$('#objectColor').value=theme.metro;
      else if(tool==='railway')$('#objectColor').value=theme.railway;
    }
    if(save)try{localStorage.setItem('fictional-city-style-v1',activeCityStyle);}catch{}
    if(renderNow)render();
  }
  function themedColor(kind,obj){
    if(activeCityStyle==='standard')return obj.color;
    const theme=cityStylePresets[activeCityStyle];
    const mix=(base,original=obj.color,weight=.55)=>{
      const fallback=/^#[0-9a-f]{6}$/i.test(base)?base:'#7f9098',source=/^#[0-9a-f]{6}$/i.test(original)?original:fallback;
      return '#'+[1,3,5].map(i=>Math.round(parseInt(fallback.slice(i,i+2),16)*weight+parseInt(source.slice(i,i+2),16)*(1-weight)).toString(16).padStart(2,'0')).join('');
    };
    if(kind==='roads')return mix(theme.roads[obj.roadClass]||theme.roads.primary);
    if(kind==='labels')return activeCityStyle==='night'||activeCityStyle==='blueprint'?'#f1f5f6':obj.color;
    if(kind==='buses')return mix(theme.bus);
    if(kind==='metros'||kind==='stations')return mix(theme.metro);
    if(kind==='railways'||kind==='railStations')return mix(theme.railway);
    if(kind==='buildings')return mix(theme.building);
    if(kind==='waters')return mix(theme.water);
    const base=kind==='terrains'?theme.terrain:['areas','buildingAreas'].includes(kind)?theme.area:null;
    if(!base)return obj.color;
    // Keep land-use and terrain distinctions while shifting their palette toward the theme.
    return mix(base);
  }
  function contrastText(color){
    if(!/^#[0-9a-f]{6}$/i.test(color))return '#183143';
    const channels=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(channel=>channel<=.03928?channel/12.92:((channel+.055)/1.055)**2.4);
    return .2126*channels[0]+.7152*channels[1]+.0722*channels[2]>.55?'#183143':'#f7fbfc';
  }
  function initializeCityStyleOptions(){
    for(const [key,theme] of Object.entries(cityStylePresets)){
      const button=document.createElement('button');button.type='button';button.dataset.cityStyle=key;
      button.setAttribute('aria-pressed',String(key===activeCityStyle));
      const image=el('svg',{viewBox:'0 0 120 60','aria-hidden':'true'});
      image.append(el('rect',{width:120,height:60,fill:theme.canvas}),el('path',{d:'M0 15H120 M0 30H120 M0 45H120 M20 0V60 M40 0V60 M60 0V60 M80 0V60 M100 0V60',stroke:theme.grid}),
        el('path',{d:'M0 42Q25 17 48 38T120 48',stroke:theme.water,'stroke-width':9,fill:'none'}),el('rect',{x:49,y:30,width:20,height:16,rx:2,fill:theme.area}),
        el('rect',{x:86,y:10,width:20,height:12,rx:2,fill:theme.building}),el('path',{d:'M3 20H48L76 45H120 M80 0V60',stroke:theme.roads.primary,'stroke-width':5,fill:'none'}),
        el('path',{d:'M11 55L39 9H112',stroke:theme.metro,'stroke-width':3,fill:'none'}),el('circle',{cx:39,cy:9,r:3,fill:theme.canvas,stroke:theme.metro,'stroke-width':2}));
      const label=document.createElement('span');label.textContent=theme.label;button.append(image,label);
      button.addEventListener('click',()=>applyCityStyle(key));$('#cityStyle').append(button);
    }
  }
  const terrainTypes={mountain:{color:'#a9754b',levels:4},plateau:{color:'#99824e',levels:3},basin:{color:'#729362',levels:4}};
  defaults.water={name:'',color:'#58acc8',width:44};
  defaults.terrain={name:'',color:terrainTypes.mountain.color,terrainType:'mountain'};
  const buildingAreaTypes={general:{label:'一般建筑区域',color:'#9eb5ad'},park:{label:'公园区域',color:'#78ad7b'},school:{label:'学校区域',color:'#d5b369'},factory:{label:'工厂区域',color:'#9b91b7'},residential:{label:'住宅区域',color:'#ce9b90'},commercial:{label:'商业区域',color:'#7baec7'}};
  defaults.buildingArea={color:buildingAreaTypes.general.color,name:'',areaType:'general'};
  const buildingTools=['building','buildingArea'],buildingKinds=['buildings','buildingAreas'];
  const buildingDrawSettings={building:{shape:'custom',width:80,height:50,rotation:0},buildingArea:{shape:'custom',width:260,height:180,rotation:0}};
  let buildingPreviewPoint=null;
  let buildingTransform=null;
  let cancelledBuildingPointer=null;
  const polygonTools=['building','buildingArea','area','terrain'];
  const boundaryKinds=['buildings','buildingAreas','areas','terrains'];
  const stackableKinds=['terrains','waters','areas','buildingAreas','buildings'];
  const defaultObjectLevel=kind=>kind==='buildings'?2:['areas','buildingAreas'].includes(kind)?1:0;
  const objectLevel=(kind,obj)=>Number.isSafeInteger(obj.displayLevel)?obj.displayLevel:defaultObjectLevel(kind);
  const newMapData=()=>({title:'新曙光市',roads:[],buses:[],metros:[],railways:[],stations:[],railStations:[],transferLinks:[],interchanges:[],roundabouts:[],buildings:[],buildingAreas:[],areas:[],waters:[],terrains:[],labels:[]});
  let data = newMapData();
  const INITIAL_VIEW = { x:0, y:0, w:1600, h:1000 };
  const MIN_ZOOM = 5, MAX_ZOOM = 500;
  let tool = 'select', selected = null, draft = null, extension = null, reroute = null, boundaryEdit = null, transferPairPick = null, transferDraft = null, drawMode = 'line', drawLevel = 0, view = { ...INITIAL_VIEW }, panning = null, spacePanning = false, suppressClick = false;
  let waterDraft=null, terrainClipId=0,roadDrawType='normal',expresswayDraft=null,expresswayPreviewFrame=0,expresswayPointerPoint=null;
  const MIN_INTERCHANGE_ARMS=3, MAX_INTERCHANGE_ARMS=8;
  let interchangeDraft=null,roundaboutDraft=null;
  const SPATIAL_CELL_SIZE = 180;
  const MAX_ROAD_LABELS = 4;
  const sampledGeometryCache = new WeakMap();
  const objectBoundsCache = new WeakMap();
  const STATION_ATTACHMENT_TOLERANCE = 1.5;
  const LEGACY_STATION_ATTACHMENT_TOLERANCE = 10;
  const stationMembershipCache = { stations:null, railStations:null };
  const stationListOpen = { stations:new Set(), railStations:new Set() };
  let roadNetworkCache = null, metroNetworkCache = null, railwayNetworkCache = null, previewFrame = 0, pendingPreviewPosition = null, panFrame = 0, pendingPanPosition = null, viewRenderTimer = 0, history = [], historyIndex = -1, labelDrag = null;
  const hiddenLineIds = { roads:new Set(), buses:new Set(), metros:new Set(), railways:new Set() }, hiddenLevels = new Set();
  try{applyCityStyle(localStorage.getItem('fictional-city-style-v1')||'standard',false,false);}catch{applyCityStyle('standard',false,false);}
  function resetLayerFilters(){Object.values(hiddenLineIds).forEach(set=>set.clear());hiddenLevels.clear();}
  const HISTORY_LIMIT = 50;
  const ids = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2,7)}`;
  const pointString = points => points.map(p => `${p.x},${p.y}`).join(' ');
  const midpoint = pts => pts[Math.floor(pts.length / 2)];
  const visible = k => document.querySelector(`[data-layer="${k}"]`).checked;
  const mapTextVisible = (kind, obj) => obj?.textHidden !== true && $('#showMapText').checked && $(`[data-text-kind="${kind}"]`).checked;
  const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
  const zoomPercent = () => 100 * INITIAL_VIEW.w / view.w;

  function applyView() {
    svg.setAttribute('viewBox',`${view.x} ${view.y} ${view.w} ${view.h}`);
    const zoom=clamp(zoomPercent(),MIN_ZOOM,MAX_ZOOM);
    $('#zoomStatus').textContent=`${Math.round(zoom)}%`;
    $('#zoomSlider').value=Math.round(zoom/5)*5;
    $('#viewPosition').textContent=`X ${Math.round(view.x+view.w/2)} · Y ${Math.round(view.y+view.h/2)}`;
    updateAxisBars();
  }
  function setZoom(percent,anchor=null) {
    const target=clamp(percent,MIN_ZOOM,MAX_ZOOM),old={...view},ratio=(100*INITIAL_VIEW.w/target)/old.w;
    const focus=anchor||{x:old.x+old.w/2,y:old.y+old.h/2};
    view.w=old.w*ratio; view.h=old.h*ratio;
    view.x=focus.x-(focus.x-old.x)*ratio; view.y=focus.y-(focus.y-old.y)*ratio;
    applyView();scheduleViewportRender();
  }
  function panView(direction) {
    const step=.18;
    if(direction==='left')view.x-=view.w*step;if(direction==='right')view.x+=view.w*step;
    if(direction==='up')view.y-=view.h*step;if(direction==='down')view.y+=view.h*step;
    applyView();scheduleViewportRender(0);
  }
  function axisMetrics(axis){const initialSize=axis==='x'?INITIAL_VIEW.w:INITIAL_VIEW.h,currentSize=axis==='x'?view.w:view.h,navigationSpan=initialSize*100/MIN_ZOOM,maxCenter=Math.max(0,(navigationSpan-currentSize)/2),initialCenter=initialSize/2;return{currentSize,navigationSpan,maxCenter,initialCenter};}
  function panAxis(axis,value){const {currentSize,maxCenter,initialCenter}=axisMetrics(axis),normalized=clamp(+value,0,1000)/1000,center=initialCenter+(normalized-.5)*2*maxCenter;if(axis==='x')view.x=center-currentSize/2;else view.y=center-currentSize/2;applyView();scheduleViewportRender(0);}
  function updateAxisBars(){[['x','#panXBar'],['y','#panYBar']].forEach(([axis,selector])=>{const bar=$(selector);if(!bar)return;const thumb=bar.querySelector('.map-axis-thumb');if(!thumb)return;const trackRect=bar.getBoundingClientRect(),trackSize=axis==='x'?trackRect.width:trackRect.height;if(trackSize<1)return;const {currentSize,maxCenter,initialCenter,navigationSpan}=axisMetrics(axis),center=axis==='x'?view.x+view.w/2:view.y+view.h/2,value=maxCenter?clamp(Math.round((.5+(center-initialCenter)/(2*maxCenter))*1000),0,1000):500,rawRatio=currentSize/navigationSpan,ratio=clamp(Math.pow(rawRatio,.72),.018,1),thumbSize=Math.max(8,Math.min(trackSize,Math.round(trackSize*ratio))),travel=Math.max(0,trackSize-thumbSize),offset=Math.round(travel*value/1000);bar.setAttribute('aria-valuenow',value);if(axis==='x'){thumb.style.width=`${thumbSize}px`;thumb.style.height='100%';thumb.style.left=`${offset}px`;thumb.style.top='0';}else{thumb.style.width='100%';thumb.style.height=`${thumbSize}px`;thumb.style.left='0';thumb.style.top=`${offset}px`;}});}
  function resetView() { view={...INITIAL_VIEW};applyView();scheduleViewportRender(0); }
  function allMapPoints() {
    const points=[];
    ['roads','buses','metros','railways','buildings','buildingAreas','areas','terrains'].forEach(kind=>data[kind].forEach(o=>(o.points||[]).forEach(p=>points.push(p))));
    data.waters.forEach(o=>{const b=mapObjectBounds(o);points.push({x:b.minX,y:b.minY},{x:b.maxX,y:b.maxY});});
    ['stations','railStations','labels'].forEach(kind=>data[kind].forEach(o=>points.push({x:o.x,y:o.y})));
    return points.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
  }
  function fitMap() {
    const points=allMapPoints();if(!points.length){resetView();toast('画布为空，已恢复初始视图');return;}
    const limits=points.reduce((a,p)=>({minX:Math.min(a.minX,p.x),minY:Math.min(a.minY,p.y),maxX:Math.max(a.maxX,p.x),maxY:Math.max(a.maxY,p.y)}),{minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity}),padding=90;
    let w=Math.max(240,limits.maxX-limits.minX+padding*2),h=Math.max(150,limits.maxY-limits.minY+padding*2);
    const ratio=INITIAL_VIEW.w/INITIAL_VIEW.h;if(w/h<ratio)w=h*ratio;else h=w/ratio;
    const targetZoom=clamp(100*INITIAL_VIEW.w/w,MIN_ZOOM,MAX_ZOOM);w=100*INITIAL_VIEW.w/targetZoom;h=100*INITIAL_VIEW.h/targetZoom;
    const cx=(limits.minX+limits.maxX)/2,cy=(limits.minY+limits.maxY)/2;view={x:cx-w/2,y:cy-h/2,w,h};applyView();scheduleViewportRender(0);toast('已适配全部地图内容');
  }

  function currentRenderBounds(){const padding=Math.min(700,Math.max(view.w,view.h)*.2);return{minX:view.x-padding,minY:view.y-padding,maxX:view.x+view.w+padding,maxY:view.y+view.h+padding};}
  function pointInBounds(p,bounds){return p.x>=bounds.minX&&p.x<=bounds.maxX&&p.y>=bounds.minY&&p.y<=bounds.maxY;}
  function boundsIntersect(a,b){return a.maxX>=b.minX&&a.minX<=b.maxX&&a.maxY>=b.minY&&a.minY<=b.maxY;}
  function mapObjectBounds(o){
    const geometry=o.strokes||o.points, radius=o.strokes?o.width/2:0, cached=objectBoundsCache.get(o);
    if(cached&&cached.geometry===geometry&&cached.radius===radius)return cached.bounds;
    let bounds={minX:o.x,minY:o.y,maxX:o.x,maxY:o.y};
    if(geometry?.length){
      bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
      const include=p=>{bounds.minX=Math.min(bounds.minX,p.x-radius);bounds.minY=Math.min(bounds.minY,p.y-radius);bounds.maxX=Math.max(bounds.maxX,p.x+radius);bounds.maxY=Math.max(bounds.maxY,p.y+radius);};
      if(o.strokes)geometry.forEach(stroke=>stroke.forEach(include));else geometry.forEach(include);
    }
    objectBoundsCache.set(o,{geometry,radius,bounds});return bounds;
  }
  function objectInBounds(o,bounds){return boundsIntersect(mapObjectBounds(o),bounds);}
  function visibleSegmentSources(network,bounds){const result=new Map();querySpatial(network,bounds.minX,bounds.minY,bounds.maxX,bounds.maxY).forEach(segment=>{if(!result.has(segment.road.id))result.set(segment.road.id,new Set());result.get(segment.road.id).add(segment.sourceIndex);});return result;}
  function scheduleViewportRender(delay=90){clearTimeout(viewRenderTimer);viewRenderTimer=setTimeout(()=>{viewRenderTimer=0;render();},delay);}
  function lineVisible(kind,obj){return !hiddenLineIds[kind]?.has(obj.id);}
  function levelVisible(level){return !hiddenLevels.has(level);}
  function stationGroups(kind){
    const lines=kind==='stations'?data.metros:data.railways,stations=data[kind],transferLinks=kind==='stations'?data.transferLinks:null,transferSignature=(transferLinks||[]).map(link=>`${link.a}:${link.b}`).join('|'),cached=stationMembershipCache[kind];
    if(cached&&cached.lines===lines&&cached.stations===stations&&cached.transferLinks===transferLinks&&cached.transferSignature===transferSignature&&cached.lineState.length===lines.length&&cached.stationState.length===stations.length&&lines.every((line,index)=>{const state=cached.lineState[index];return state.line===line&&state.points===line.points&&state.modes===line.segmentModes&&state.levels===line.segmentLevels&&state.elevation===line.elevation&&state.curved===line.curved;})&&stations.every((station,index)=>{const state=cached.stationState[index];return state.station===station&&state.x===station.x&&state.y===station.y&&state.level===station.level&&state.lineId===station.lineId&&state.segmentIndex===station.segmentIndex&&state.lineIds===station.lineIds;}))return cached.groups;
    const memberships = new Map(),linkedStationIds=new Set((transferLinks||[]).flatMap(link=>[link.a,link.b]));
    const linesById = new Map(lines.map(line => [line.id, line]));
    for (const station of stations) {
      const attachments = new Map();
      const primaryLine = linesById.get(station.lineId);
      const primarySnap = primaryLine && snapToLine(station, primaryLine);
      const level = Number.isFinite(station.level) ? station.level :
        primarySnap ? segmentLevel(primaryLine, primarySnap.segment) : null;
      let nearest = null;
      for (const line of lines) {
        let snap = snapToLine(station, line, level);
        // Explicit connections (including legacy vertices created by clicking a station)
        // may join different levels. An interior crossing alone is not a stop.
        if ((!snap || snap.distance > STATION_ATTACHMENT_TOLERANCE) &&
            (line === primaryLine || line.points.some(point =>
              Math.hypot(point.x - station.x, point.y - station.y) <=
              (point.stationId === station.id ? STATION_ATTACHMENT_TOLERANCE : 0.1)))) {
          const connected = snapToLine(station, line);
          if (connected && connected.distance <= STATION_ATTACHMENT_TOLERANCE) snap = connected;
        }
        if (!snap) continue;
        if (snap.distance <= STATION_ATTACHMENT_TOLERANCE) {
          attachments.set(line.id, snap);
        } else if (snap.distance <= LEGACY_STATION_ATTACHMENT_TOLERANCE &&
                   (!nearest || snap.distance < nearest.snap.distance ||
                    (snap.distance === nearest.snap.distance && line.id === station.lineId))) {
          nearest = { lineId: line.id, snap };
        }
      }

      // Older maps and edited curves can leave stations slightly off the current track.
      // A nearby track can recover an otherwise unassigned station, but cannot add a transfer.
      if (!attachments.size && nearest) attachments.set(nearest.lineId, nearest.snap);

      if (!attachments.has(station.lineId)) {
        let closestId;
        let closestDistance = Infinity;
        for (const [lineId, snap] of attachments) {
          if (snap.distance >= closestDistance) continue;
          closestId = lineId;
          closestDistance = snap.distance;
        }
        if (station.lineId && !station.lineNumbers && station.stationNumber) {
          station.lineNumbers = { [station.lineId]: station.stationNumber };
        }
        if (closestId === undefined) delete station.lineId;
        else station.lineId = closestId;
      }

      const primary = attachments.get(station.lineId);
      if (primary) station.segmentIndex = primary.segment;
      else delete station.segmentIndex;

      station.lineLevels = Object.fromEntries([...attachments].map(([lineId, snap]) =>
        [lineId, segmentLevel(linesById.get(lineId), snap.segment)]));

      const lineIds = [...attachments.keys()].sort();
      if (!Array.isArray(station.lineIds) || lineIds.length !== station.lineIds.length ||
          lineIds.some((id, index) => id !== station.lineIds[index])) {
        station.lineIds = lineIds;
      }
      if(station.lineNumbers){
        const activeNumbers=Object.fromEntries(Object.entries(station.lineNumbers).filter(([lineId])=>attachments.has(lineId)));
        if(Object.keys(activeNumbers).length)station.lineNumbers=activeNumbers;
        else delete station.lineNumbers;
      }
      const attachedPrimaryLine=linesById.get(station.lineId);
      if(attachedPrimaryLine&&primary)station.color=attachedPrimaryLine.color||defaults[kind==='stations'?'station':'railStation'].color;
      else if(!attachments.size){
        station.color=defaults[kind==='stations'?'station':'railStation'].color;
        delete station.lineId;delete station.segmentIndex;delete station.lineLevels;delete station.stationNumber;
      }
      station.transfer=station.transferManual===true
        ? station.transfer===true
        : lineIds.length>1||linkedStationIds.has(station.id);
      memberships.set(station.id, attachments.keys());
    }
    const neighbors = new Map(stations.map(station => [station.id, []]));
    for (const link of transferLinks || []) {
      if (!neighbors.has(link.a) || !neighbors.has(link.b)) continue;
      neighbors.get(link.a).push(link.b);
      neighbors.get(link.b).push(link.a);
    }

    const visited = new Set();
    const groups = [];
    const groupByStation = new Map();
    for (const station of stations) {
      if (visited.has(station.id)) continue;
      const pending = [station.id];
      const members = new Set(pending);
      visited.add(station.id);
      while (pending.length) {
        for (const neighbor of neighbors.get(pending.pop())) {
          if (visited.has(neighbor)) continue;
          visited.add(neighbor);
          members.add(neighbor);
          pending.push(neighbor);
        }
      }
      const group = { members: [], byLine: new Map() };
      groups.push(group);
      for (const id of members) groupByStation.set(id, group);
    }

    // Visit members in map order so each line has a stable representative.
    for (const station of stations) {
      const group = groupByStation.get(station.id);
      group.members.push(station);
      for (const lineId of memberships.get(station.id)) {
        const existing = group.byLine.get(lineId);
        if (!existing || (station.lineId === lineId && existing.lineId !== lineId)) {
          group.byLine.set(lineId, station);
        }
      }
    }

    stationMembershipCache[kind] = {
      lines, stations, transferLinks, transferSignature, groups,
      lineState: lines.map(line => ({ line, points:line.points, modes:line.segmentModes, levels:line.segmentLevels, elevation:line.elevation, curved:line.curved })),
      stationState: stations.map(station => ({ station, x:station.x, y:station.y, level:station.level, lineId:station.lineId, segmentIndex:station.segmentIndex, lineIds:station.lineIds }))
    };
    return groups;
  }
  function stationRowsByLine(kind) {
    const rowsByLine = new Map();
    const append = (lineId, station) => {
      if (!rowsByLine.has(lineId)) rowsByLine.set(lineId, []);
      rowsByLine.get(lineId).push({station, lineId});
    };
    for (const group of stationGroups(kind)) {
      if (!group.byLine.size) append('', group.members[0]);
      for (const [lineId, station] of group.byLine) append(lineId, station);
    }
    return rowsByLine;
  }
  function stationNumberForLine(station,lineId){const hasLineNumbers=station.lineNumbers&&Object.prototype.hasOwnProperty.call(station.lineNumbers,lineId),number=!lineId?station.stationNumber:hasLineNumbers?station.lineNumbers[lineId]:!station.lineNumbers&&(!station.lineId||station.lineId===lineId)?station.stationNumber:null;return Number.isInteger(+number)&&+number>0?+number:null;}
  function compareStationRows(a,b){const left=stationNumberForLine(a.station,a.lineId),right=stationNumberForLine(b.station,b.lineId);if(left!==null&&right!==null&&left!==right)return left-right;if(left!==null&&right===null)return-1;if(left===null&&right!==null)return 1;return String(a.station.name||'').localeCompare(String(b.station.name||''),'zh-CN')||String(a.station.id).localeCompare(String(b.station.id));}
  function assignStationNumber(station, lineId, number) {
    if (lineId) {
      station.lineNumbers ||= {};
      station.lineNumbers[lineId] = number;
    }
    if (!lineId || station.lineId === lineId) station.stationNumber = number;
  }

  function numberStationRows(rows, lineId) {
    rows.sort(compareStationRows);
    rows.forEach(({station}, index) => assignStationNumber(station, lineId, index + 1));
  }
  function renderStationLayerList(kind,selector){
    const list=$(selector);if(!list)return;list.querySelectorAll('details.station-line-group').forEach(details=>{const key=details.dataset.lineId||'__unassigned__';if(details.open)stationListOpen[kind].add(key);else stationListOpen[kind].delete(key);});list.replaceChildren();
    const lines = kind === 'stations' ? data.metros : data.railways;
    const rowsByLine = stationRowsByLine(kind);
    const appendGroup=(title,lineId,rows)=>{
      numberStationRows(rows, lineId);
      const details=document.createElement('details');details.className='station-line-group';details.dataset.lineId=lineId||'__unassigned__';details.open=stationListOpen[kind].has(details.dataset.lineId);const summary=document.createElement('summary');summary.textContent=`${title} (${rows.length})`;details.append(summary);
      if(!rows.length){const empty=document.createElement('div');empty.className='station-empty';empty.textContent='暂无站点';details.append(empty);}
      rows.forEach(({station})=>{
        const row=document.createElement('div');row.className='station-layer-item';row.draggable=true;row.title='拖动以调整此线路中的站点顺序';row.dataset.stationRow='true';row.dataset.stationListKind=kind;row.dataset.stationListId=station.id;row.dataset.stationListLine=lineId;
        const number=document.createElement('span');number.className='station-number';number.textContent=String(stationNumberForLine(station,lineId)||'–');
        const button=document.createElement('button');button.type='button';button.className='station-list-button';button.dataset.stationListKind=kind;button.dataset.stationListId=station.id;button.textContent=station.name||'未命名站';row.append(number,button);details.append(row);
      });
      list.append(details);
    };
    for (const line of lines) appendGroup(line.name || '未命名线路', line.id, rowsByLine.get(line.id) || []);
    const unassigned = rowsByLine.get('');
    if (unassigned) appendGroup('未归属线路', '', unassigned);
    if (!lines.length && !unassigned) list.append(document.createTextNode('暂无线路或站点'));
  }
  function renderLayerControls(){
    const lists={roads:$('#roadLayerList'),buses:$('#busLayerList'),metros:$('#metroLayerList'),railways:$('#railwayLayerList')},levels=$('#levelLayerList');
    Object.entries(lists).forEach(([kind,list])=>{if(!list)return;list.replaceChildren();data[kind].forEach(o=>{const label=document.createElement('label');label.className='layer-subitem';const input=document.createElement('input');input.type='checkbox';input.checked=lineVisible(kind,o);input.dataset.lineKind=kind;input.dataset.lineId=o.id;input.addEventListener('change',()=>{input.checked?hiddenLineIds[kind].delete(o.id):hiddenLineIds[kind].add(o.id);render();});label.append(input,document.createTextNode(o.name||'未命名'));list.append(label);});if(!list.childNodes.length)list.append(document.createTextNode('暂无内容'));});
    if(levels){levels.replaceChildren();const values=[...new Set([...data.roads,...data.metros,...data.railways].flatMap(o=>o.points.slice(0,-1).map((_,i)=>segmentLevel(o,i))))].sort((a,b)=>a-b);if(!values.length)levels.append(document.createTextNode('暂无分层'));values.forEach(level=>{const label=document.createElement('label');label.className='layer-subitem';const input=document.createElement('input');input.type='checkbox';input.checked=levelVisible(level);input.dataset.level=level;input.addEventListener('change',()=>{input.checked?hiddenLevels.delete(level):hiddenLevels.add(level);render();});label.append(input,document.createTextNode(level===0?'地面 0':level>0?`上跨 +${level}`:`下钻 ${level}`));levels.append(label);});}
    renderStationLayerList('stations','#stationLayerList');renderStationLayerList('railStations','#railStationLayerList');
    renderObjectLayerLists();
  }
  function renderObjectLayerLists(){
    const lists={buildings:'#buildingLayerList',buildingAreas:'#buildingAreaLayerList',areas:'#areaLayerList',waters:'#waterLayerList',terrains:'#terrainLayerList',labels:'#labelLayerList'};
    for(const [kind,selector] of Object.entries(lists)){
      const list=$(selector);list.replaceChildren();
      for(const [index,obj] of data[kind].entries()){
        const row=document.createElement('div');row.className='object-layer-item';
        const input=document.createElement('input');input.type='checkbox';input.checked=kind==='labels'?obj.textHidden!==true:obj.hidden!==true;
        input.dataset.objectVisibilityKind=kind;input.dataset.objectVisibilityId=obj.id;
        input.setAttribute('aria-label',`显示${obj.name||'未命名'+searchKindNames[kind]+' '+(index+1)}`);
        input.addEventListener('change',()=>setObjectVisibility(kind,obj,input.checked));
        const button=document.createElement('button');button.type='button';button.className='station-list-button';
        button.textContent=obj.name||`未命名${searchKindNames[kind]} ${index+1}`;button.title=button.textContent;
        button.dataset.objectListKind=kind;button.dataset.objectListId=obj.id;
        button.addEventListener('click',()=>{setTool('select');focusSearchObject(kind,obj);selectObject(kind,obj.id);});
        row.append(input,button);
        if(kind==='buildingAreas'){const type=document.createElement('small');type.className='area-type-badge';type.textContent=buildingAreaTypes[obj.areaType]?.label||buildingAreaTypes.general.label;type.title=type.textContent;row.append(type);}
        if(stackableKinds.includes(kind)){const level=document.createElement('small');level.textContent=`层 ${objectLevel(kind,obj)}`;row.append(level);}
        list.append(row);
      }
      if(!data[kind].length)list.textContent='暂无内容';
    }
    document.querySelectorAll('[data-text-object-list]').forEach(list=>{
      const kind=list.dataset.textObjectList;if(kind==='labels')return;list.replaceChildren();
      for(const [index,obj] of data[kind].entries()){
        const label=document.createElement('label');label.className='layer-subitem';const input=document.createElement('input');
        input.type='checkbox';input.checked=obj.textHidden!==true;input.dataset.objectTextId=obj.id;
        input.addEventListener('change',()=>{if(input.checked)delete obj.textHidden;else obj.textHidden=true;render();recordHistory();saveLocal(false);});
        label.append(input,document.createTextNode(obj.name||`未命名${searchKindNames[kind]} ${index+1}`));list.append(label);
      }
      if(!data[kind].length)list.textContent='暂无内容';
    });
  }
  function setObjectVisibility(kind,obj,show){
    const property=kind==='labels'?'textHidden':'hidden';
    if(show)delete obj[property];else obj[property]=true;
    if(!show&&boundaryEdit?.obj===obj)cancelBoundaryEdit();
    render();recordHistory();saveLocal(false);
  }
  const searchKindNames={roads:'道路',buses:'公交',metros:'地铁',railways:'铁路',stations:'地铁站',railStations:'火车站',buildings:'单体建筑',buildingAreas:'建筑区域',areas:'区域',waters:'水体',terrains:'山地地形',labels:'文字'};
  function namedObjects(){return Object.entries(searchKindNames).flatMap(([kind,label])=>data[kind].filter(o=>String(o.name||'').trim()).map(o=>({kind,label,obj:o})));}
  function focusSearchObject(kind,obj){const bounds=mapObjectBounds(obj),cx=(bounds.minX+bounds.maxX)/2,cy=(bounds.minY+bounds.maxY)/2;view.x=cx-view.w/2;view.y=cy-view.h/2;applyView();scheduleViewportRender(0);if(kind in hiddenLineIds)hiddenLineIds[kind].delete(obj.id);const layer=document.querySelector(`[data-layer="${kind}"]`);if(layer)layer.checked=true;}
  function renderSearchResults(query){const box=$('#searchResults');if(!box)return;const q=query.trim().toLocaleLowerCase();if(!q){box.hidden=true;box.replaceChildren();return;}const matches=namedObjects().filter(item=>String(item.obj.name).toLocaleLowerCase().includes(q)).slice(0,30);box.replaceChildren();if(!matches.length){const empty=document.createElement('div');empty.className='search-result';empty.textContent='没有找到已命名内容';box.append(empty);box.hidden=false;return;}matches.forEach(({kind,label,obj})=>{const button=document.createElement('button');button.type='button';button.className='search-result';button.dataset.searchKind=kind;button.dataset.searchId=obj.id;const kindNode=document.createElement('span');kindNode.className='search-result-kind';kindNode.textContent=label;button.append(kindNode,document.createTextNode(String(obj.name)));box.append(button);});box.hidden=false;}

  function render() {
    if(viewRenderTimer){clearTimeout(viewRenderTimer);viewRenderTimer=0;}
    content.replaceChildren();
    const metroStationGroups = stationGroups('stations');
    stationGroups('railStations');
    const bounds=currentRenderBounds(),roadSources=visible('roads')?visibleSegmentSources(getRoadNetwork(),bounds):new Map(),metroSources=visible('metros')?visibleSegmentSources(getMetroNetwork(),bounds):new Map(),railwaySources=visible('railways')?visibleSegmentSources(getRailwayNetwork(),bounds):new Map();
    if(stackableKinds.some(visible))stackableObjects().forEach(({kind,obj})=>{
      if(visible(kind)&&obj.hidden!==true&&objectInBounds(obj,bounds))content.append(renderObject(kind,obj));
    });
    const levels=[...new Set([
      ...data.roads.flatMap(o=>[...(roadSources.get(o.id)||[])].map(i=>segmentLevel(o,i))),
      ...data.metros.flatMap(o=>[...(metroSources.get(o.id)||[])].map(i=>segmentLevel(o,i))),
      ...data.railways.flatMap(o=>[...(railwaySources.get(o.id)||[])].map(i=>segmentLevel(o,i)))
    ])].sort((a,b)=>a-b);
    levels.forEach(level=>{
      if(levelVisible(level)){
        data.roads.forEach(road=>{if(!lineVisible('roads',road))return;const indices=[...(roadSources.get(road.id)||[])].filter(i=>segmentLevel(road,i)===level);if(indices.length)content.append(renderRoadLevel(road,level,indices));});
        data.metros.forEach(metro=>{if(!lineVisible('metros',metro))return;const indices=[...(metroSources.get(metro.id)||[])].filter(i=>segmentLevel(metro,i)===level);if(indices.length)content.append(renderMetroLevel(metro,level,indices));});
        data.railways.forEach(railway=>{if(!lineVisible('railways',railway))return;const indices=[...(railwaySources.get(railway.id)||[])].filter(i=>segmentLevel(railway,i)===level);if(indices.length)content.append(renderRailwayLevel(railway,level,indices));});
      }
    });
    if(visible('interchanges'))content.append(renderInterchanges(bounds));
    if(visible('roundabouts'))content.append(renderRoundabouts(bounds));
    if (visible('roads')) {
      const markers=el('g',{class:'crossing-markers'}); appendCrossingMarkers(markers,bounds); content.append(markers);
      if (mapTextVisible('roads')) data.roads.forEach(road=>{if(lineVisible('roads',road)&&road.textHidden!==true&&road.name&&roadSources.has(road.id)&&roadRoutingSegments(road).some(segment=>levelVisible(segment.level))){const labels=renderRoadLabels(road,bounds);if(labels.childNodes.length)content.append(labels);}});
    }
    if(visible('buses')) data.buses.forEach(o=>{if(lineVisible('buses',o)&&objectInBounds(o,bounds)){content.append(renderObject('buses',o));if(mapTextVisible('buses',o)&&o.name&&zoomPercent()>=20)content.append(renderTransitLabel('buses',o));}});
    if(visible('metros')&&mapTextVisible('metros')&&zoomPercent()>=20)data.metros.forEach(o=>{if(o.textHidden!==true&&o.name&&lineVisible('metros',o)&&metroSources.has(o.id)&&roadRoutingSegments(o).some(segment=>levelVisible(segment.level)))content.append(renderTransitLabel('metros',o));});
    if(visible('railways')&&mapTextVisible('railways')&&zoomPercent()>=20)data.railways.forEach(o=>{if(o.textHidden!==true&&o.name&&lineVisible('railways',o)&&railwaySources.has(o.id)&&roadRoutingSegments(o).some(segment=>levelVisible(segment.level)))content.append(renderTransitLabel('railways',o));});
    if(visible('stations'))content.append(renderTransferLinks(bounds));
    ['stations','labels'].forEach(kind => { if (visible(kind)&&(kind!=='labels'||(mapTextVisible('labels')&&zoomPercent()>=20))) data[kind].forEach(o => {if(kind==='stations'&&!stationHasVisibleLevel(o))return;if((kind!=='labels'||o.textHidden!==true)&&pointInBounds(o,bounds))content.append(renderObject(kind,o));}); });
    if(visible('railStations'))data.railStations.forEach(o=>{if(!stationHasVisibleLevel(o))return;if(pointInBounds(o,bounds))content.append(renderObject('railStations',o));});
    $('#roadCount').textContent = data.roads.length; $('#busCount').textContent = data.buses.length; $('#metroCount').textContent = data.metros.length; $('#railwayCount').textContent=data.railways.length;$('#stationCount').textContent = metroStationGroups.length;$('#railStationCount').textContent=data.railStations.length; $('#buildingCount').textContent=data.buildings.length;$('#areaCount').textContent=data.areas.length;$('#labelCount').textContent = data.labels.length;
    $('#emptyTip').style.display = Object.values(data).slice(1).some(v => v.length) ? 'none' : 'block';
    $('#waterCount').textContent=data.waters.length;$('#terrainCount').textContent=data.terrains.length;
    $('#buildingAreaCount').textContent=data.buildingAreas.length;
    $('#interchangeCount').textContent=data.interchanges.length;
    $('#roundaboutCount').textContent=data.roundabouts.length;
    renderLayerControls();
    renderSelection();
  }

  function renderSelection() {
    selectionLayer.replaceChildren();
    const textControl = $('#objectTextVisibility');
    textControl.hidden = !selected || !Object.hasOwn(searchKindNames, selected.kind);
    if (!textControl.hidden) $('#showObjectText').checked = selected.obj.textHidden !== true;
    const visibilityControl=$('#objectVisibilityControl'),stackControl=$('#objectStackControl');
    visibilityControl.hidden=!selected||!stackableKinds.includes(selected.kind);
    stackControl.hidden=!selected||!stackableKinds.includes(selected.kind);
    if(!visibilityControl.hidden)$('#showObject').checked=selected.obj.hidden!==true;
    if(!stackControl.hidden){
      const level=objectLevel(selected.kind,selected.obj);
      $('#moveStackDown').disabled=level<=-100;$('#moveStackUp').disabled=level>=100;
      $('#objectStackPosition').textContent=`第 ${level} 层`;
    }
    if (selected && (selected.kind !== 'labels' || mapTextVisible('labels', selected.obj)) &&
        (!stackableKinds.includes(selected.kind) || visible(selected.kind))&&selected.obj.hidden!==true) drawSelected(selected);
  }
  function stackableObjects(){
    return stackableKinds.flatMap(kind=>data[kind].map((obj,index)=>({kind,obj,index})))
      .sort((a,b)=>objectLevel(a.kind,a.obj)-objectLevel(b.kind,b.obj)||stackableKinds.indexOf(a.kind)-stackableKinds.indexOf(b.kind)||a.index-b.index);
  }
  function moveSelectedStack(direction){
    if(!selected||!stackableKinds.includes(selected.kind))return;
    const level=objectLevel(selected.kind,selected.obj),next=clamp(level+direction,-100,100);
    if(next===level)return;
    selected.obj.displayLevel=next;
    render();recordHistory();saveLocal(false);loadInspector(selected.obj);
    toast(direction>0?'对象已上移一层':'对象已下移一层');
  }
  function waterPath(strokes){
    // An explicit zero-length segment gives a single click a round brush stamp.
    return strokes.map(stroke=>`M ${stroke[0].x} ${stroke[0].y} L ${pointString(stroke.length===1?stroke:stroke.slice(1))}`).join(' ');
  }
  function waterShape(o){
    return el('path',{class:'water-shape',d:waterPath(o.strokes),stroke:themedColor('waters',o),'stroke-width':o.width});
  }
  function terrainTint(color,strength){
    const n=parseInt(color.slice(1),16);
    return `rgb(${[16,8,0].map(shift=>Math.round(255-((255-((n>>shift)&255))*strength))).join(',')})`;
  }
  function terrainArea(points){
    const origin=points[0];
    return points.reduce((sum,p,i)=>{
      const q=points[(i+1)%points.length];
      return sum+(p.x-origin.x)*(q.y-origin.y)-(q.x-origin.x)*(p.y-origin.y);
    },0)/2;
  }
  function terrainShape(o){
    const points=pointString(o.points),group=el('g',{class:'terrain-shape'}),id=`terrain-clip-${++terrainClipId}`,
      clip=el('clipPath',{id}),bands=el('g',{'clip-path':`url(#${id})`}),
      levels=terrainTypes[o.terrainType].levels,basin=o.terrainType==='basin',
      perimeter=o.points.reduce((sum,p,i)=>{const q=o.points[(i+1)%o.points.length];return sum+Math.hypot(q.x-p.x,q.y-p.y);},0),
      step=perimeter?Math.abs(terrainArea(o.points))/perimeter*1.8/(levels+1):0;
    const color=themedColor('terrains',o),shade=i=>terrainTint(color,basin ? .74-i*.11 : .30+i*.11);
    clip.append(el('polygon',{points}));
    bands.append(el('polygon',{points,fill:shade(levels)}));
    // Paint distance bands inward from the outline; clipping keeps them inside concave boundaries.
    for(let i=levels;i>=1;i--){
      const width=step*i*2;
      bands.append(el('polygon',{points,fill:'none',stroke:color,'stroke-width':width,'stroke-linejoin':'round'}),
        el('polygon',{points,fill:'none',stroke:shade(i-1),'stroke-width':Math.max(0,width-Math.min(2,step*.5)),'stroke-linejoin':'round'}));
    }
    group.append(clip,bands,el('polygon',{points,fill:'none',stroke:color,'stroke-width':1.25}));
    return group;
  }
  function renderTerrainLabel(kind,o){
    const b=kind==='waters'?mapObjectBounds(o):null,
      p=b?{x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2}:polygonCenter(o.points),
      t=el('text',{class:'polygon-label natural-label draggable-label',x:p.x+(o.labelOffsetX||0),y:p.y+(o.labelOffsetY||0),
        'text-anchor':'middle','data-label-kind':kind,'data-label-id':o.id,'data-label-base-x':p.x,'data-label-base-y':p.y});
    t.textContent=o.name;return t;
  }
  function renderObject(kind, o) {
    const g = el('g', { class:'map-object', 'data-kind':kind, 'data-id':o.id }),showDetail=zoomPercent()>=25 && mapTextVisible(kind, o);
    if(kind==='waters'||kind==='terrains'){
      g.append(kind==='waters'?waterShape(o):terrainShape(o));
      if(o.name&&showDetail)g.append(renderTerrainLabel(kind,o));
    } else if (kind === 'buses') {
      const line = el('polyline',{class:'bus-line transit-line',points:pointString(o.points),stroke:themedColor(kind,o),'stroke-width':o.width});
      if (o.lineStyle === 'dash') line.setAttribute('stroke-dasharray', `${o.width * 2.2} ${o.width * 1.4}`);
      g.append(line);
    } else if (kind === 'stations' || kind === 'railStations') {
      const transfer=kind==='stations'&&stationIsTransfer(o),className=kind==='railStations'?'rail-station-dot':`station-dot${transfer?' transfer-station':''}`;g.append(el('circle', { class:'station-ring', cx:o.x, cy:o.y, r:8 })); g.append(el('circle', { class:className, cx:o.x, cy:o.y, r:8, stroke:transfer?'#111111':themedColor(kind,o) }));
      if (o.name&&showDetail) { const baseX=o.x+13,baseY=o.y-12,t=el('text', { class:'object-label station-label draggable-label',x:baseX+(o.labelOffsetX||0),y:baseY+(o.labelOffsetY||0),'data-label-kind':kind,'data-label-id':o.id,'data-label-base-x':baseX,'data-label-base-y':baseY }); t.textContent=o.name; g.append(t); }
    } else if(kind==='buildings'||kind==='buildingAreas'||kind==='areas'){g.append(el('polygon',{class:kind==='buildings'?'building-shape':kind==='buildingAreas'?'building-area-shape':'area-shape',points:pointString(o.points),fill:themedColor(kind,o)}));if(o.name&&showDetail){const p=o.buildingPreset?.center||polygonCenter(o.points),t=el('text',{class:'polygon-label draggable-label',x:p.x+(o.labelOffsetX||0),y:p.y+(o.labelOffsetY||0),'text-anchor':'middle','data-label-kind':kind,'data-label-id':o.id,'data-label-base-x':p.x,'data-label-base-y':p.y});t.textContent=o.name;g.append(t);}}
    else { const t = el('text', { class:'object-label place-label draggable-label',x:o.x+(o.labelOffsetX||0),y:o.y+(o.labelOffsetY||0),fill:o.color,'font-size':o.size,'data-label-kind':kind,'data-label-id':o.id,'data-label-base-x':o.x,'data-label-base-y':o.y }); t.textContent=o.name; g.append(t); }
    return g;
  }
  function renderTransferLinks(bounds){const g=el('g',{class:'transfer-links'});(data.transferLinks||[]).forEach(link=>{const a=findObject('stations',link.a),b=findObject('stations',link.b);if(!a||!b||!pointInBounds(a,bounds)&&!pointInBounds(b,bounds))return;const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(!len)return;const mx=(a.x+b.x)/2,my=(a.y+b.y)/2,angle=Math.atan2(dy,dx)*180/Math.PI,group=el('g',{class:'map-object','data-kind':'transferLinks','data-id':link.id,transform:`translate(${mx} ${my}) rotate(${angle})`});group.append(el('rect',{class:'transfer-capsule',x:-len/2-14,y:-14,width:len+28,height:28,rx:14}));g.append(group);});return g;}
  function segmentPath(o,i) { const p0=o.points[i-1]||o.points[i],p1=o.points[i],p2=o.points[i+1],p3=o.points[i+2]||p2;if(segmentMode(o,i)==='curve')return `M ${p1.x} ${p1.y} C ${p1.x+(p2.x-p0.x)/6} ${p1.y+(p2.y-p0.y)/6}, ${p2.x-(p3.x-p1.x)/6} ${p2.y-(p3.y-p1.y)/6}, ${p2.x} ${p2.y}`;return `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`; }
  function renderRoadLevel(road,level,indices) { const g=el('g',{class:'map-object','data-kind':'roads','data-id':road.id,'data-level':level}),d=indices.map(i=>segmentPath(road,i)).join(' '),roadClass=level<0?' road-tunnel':level>0?' road-bridge':'',service=road.expresswayRole==='service'?' road-service':'';if(level>0)g.append(el('path',{class:'bridge-casing',d,'stroke-width':road.width+8}));g.append(el('path',{class:`road-line${roadClass}${service}`,d,stroke:themedColor('roads',road),'stroke-width':road.width}));return g; }
  function renderMetroLevel(metro,level,indices) { const g=el('g',{class:'map-object','data-kind':'metros','data-id':metro.id,'data-level':level}),d=indices.map(i=>segmentPath(metro,i)).join(' '),klass=level<0?' metro-tunnel':'';if(level>0)g.append(el('path',{class:'metro-elevated-casing',d,'stroke-width':metro.width+6}));const line=el('path',{class:`metro-line transit-line${klass}`,d,stroke:themedColor('metros',metro),'stroke-width':metro.width});if(metro.lineStyle==='dash')line.setAttribute('stroke-dasharray',`${metro.width*2.2} ${metro.width*1.4}`);g.append(line);return g; }
  function renderRailwayLevel(railway,level,indices) { const g=el('g',{class:'map-object','data-kind':'railways','data-id':railway.id,'data-level':level}),d=indices.map(i=>segmentPath(railway,i)).join(' '),klass=level<0?' metro-tunnel':'';if(level>0)g.append(el('path',{class:'metro-elevated-casing',d,'stroke-width':railway.width+6}));const line=el('path',{class:`railway-line transit-line${klass}`,d,stroke:themedColor('railways',railway),'stroke-width':railway.width});if(railway.lineStyle==='dash')line.setAttribute('stroke-dasharray',`${railway.width*2.2} ${railway.width*1.4}`);g.append(line);return g; }
  function transitLabelAnchors(line, kind){
    const segments=roadRoutingSegments(line).map(segment=>({...segment,length:Math.hypot(segment.b.x-segment.a.x,segment.b.y-segment.a.y)})),total=segments.reduce((sum,segment)=>sum+segment.length,0);
    if(!total)return[{point:midpoint(line.points),angle:0}];
    const isMetro = kind === 'metros';
    const spacing = isMetro ? 600 : 450;
    const maxLabels = isMetro ? 12 : 16;
    const count = Math.min(maxLabels, Math.max(1, Math.ceil(total / spacing)));
    const step = total / count, anchors = [];
    for(let index=0;index<count;index++){
      let target=step*(index+.5),segment=segments.at(-1);
      for(const candidate of segments){if(target<=candidate.length){segment=candidate;break;}target-=candidate.length;}
      const ratio=segment.length?target/segment.length:0,dx=segment.b.x-segment.a.x,dy=segment.b.y-segment.a.y,rawAngle=Math.atan2(dy,dx)*180/Math.PI,angle=rawAngle>90?rawAngle-180:rawAngle<-90?rawAngle+180:rawAngle;
      anchors.push({point:{x:segment.a.x+dx*ratio,y:segment.a.y+dy*ratio},angle});
    }
    return anchors;
  }
  function renderTransitLabel(kind,o){
    const configuredSize=+(o.labelSize||16),shape=o.labelShape||'pill',onLine=shape==='line',size=onLine?Math.min(configuredSize,14):configuredSize,anchors=onLine?transitLabelAnchors(o,kind):[{point:midpoint(o.points),angle:0}],background=themedColor(kind,o),textColor=onLine?background:shape==='plain'?background:contrastText(background),length=Array.from(o.name).length,width=Math.max(size*2.2,length*size*.72+18),height=size+12,offsetX=onLine&&!o.labelOffsetManual?0:o.labelOffsetX||0,offsetY=onLine&&!o.labelOffsetManual?0:o.labelOffsetY||0,group=el('g',{class:'map-object','data-kind':kind,'data-id':o.id});
    anchors.forEach(anchor=>{
      const baseX=anchor.point.x+(onLine?0:10),baseY=anchor.point.y+(onLine?0:-10),x=baseX+offsetX,y=baseY+offsetY,label=el('g',{class:'draggable-label','data-label-kind':kind,'data-label-id':o.id,'data-label-base-x':baseX,'data-label-base-y':baseY,transform:`translate(${x} ${y})`});
      if(shape==='circle')label.append(el('circle',{class:'transit-name-shape',cx:0,cy:0,r:Math.max(width,height)/2,fill:background}));
      else if(shape!=='plain'&&!onLine)label.append(el('rect',{class:'transit-name-shape',x:-width/2,y:-height/2,width,height,rx:shape==='pill'?height/2:3,fill:background}));
      const text=el('text',{class:onLine?'transit-route-text':'transit-name-text',x:0,y:1,fill:textColor,'font-size':size,transform:onLine?`rotate(${anchor.angle})`:undefined,'aria-label':o.name});
      text.textContent=onLine?shortRoadName(o.name):o.name;label.append(text);group.append(label);
    });
    return group;
  }
  function polygonCenter(points){return{x:points.reduce((s,p)=>s+p.x,0)/points.length,y:points.reduce((s,p)=>s+p.y,0)/points.length};}
  function stationIsTransfer(station) {
    return Boolean(station.transfer || station.lineIds?.length > 1 ||
      data.transferLinks.some(link => link.a === station.id || link.b === station.id));
  }
  function stationHasVisibleLevel(station) {
    const levels = Object.values(station.lineLevels || {});
    if (!levels.length && Number.isFinite(station.level)) levels.push(station.level);
    return !levels.length || levels.some(level => levelVisible(level));
  }
  function shortRoadName(name){const max=zoomPercent()<25?4:zoomPercent()<50?5:8,chars=Array.from(name);return chars.length>max?`${chars.slice(0,max).join('')}…`:name;}
  function roadLabelFontSize(road){const level=road.roadClass||'primary';return level==='expressway'?16:level==='primary'?14:level==='secondary'?12:10;}
  function renderRoadLabels(road,bounds){
    const group=el('g',{class:'map-object','data-kind':'roads','data-id':road.id});
    const segments=roadRoutingSegments(road).map(segment=>({...segment,length:Math.hypot(segment.b.x-segment.a.x,segment.b.y-segment.a.y)}));
    const total=segments.reduce((sum,segment)=>sum+segment.length,0);
    if(!total)return group;
    const zoom=zoomPercent(),limit=zoom<20?1:zoom<50?2:MAX_ROAD_LABELS,count=Math.min(limit,Math.max(1,Math.round(total/700))),step=total/count,label=shortRoadName(road.name),position=road.labelPosition||'inside',fontSize=roadLabelFontSize(road);
    for(let index=0;index<count;index++){
      const target=step*(index+.5);let passed=0,segment=segments.at(-1);
      for(const candidate of segments){if(target<=passed+candidate.length){segment=candidate;break;}passed+=candidate.length;}
      const ratio=Math.max(0,Math.min(1,(target-passed)/segment.length)),dx=segment.b.x-segment.a.x,dy=segment.b.y-segment.a.y,angleRaw=Math.atan2(dy,dx)*180/Math.PI,angle=angleRaw>90?angleRaw-180:angleRaw<-90?angleRaw+180:angleRaw,nx=-dy/segment.length,ny=dx/segment.length,side=position==='outside-right'?-1:1,offset=position==='inside'?0:road.width/2+7,x=segment.a.x+dx*ratio+nx*offset*side,y=segment.a.y+dy*ratio+ny*offset*side;
      if(!pointInBounds({x,y},bounds))continue;
      const text=el('text',{class:'object-label road-label',x,y,'text-anchor':'middle','aria-label':road.name,'font-size':fontSize,transform:`rotate(${angle} ${x} ${y})`});
      text.textContent=label;group.append(text);
    }
    return group;
  }
  function segmentMode(o,index) { return o.segmentModes?.[index] || (o.curved ? 'curve' : 'line'); }
  function legacyLevel(elevation) { return elevation==='bridge'?1:elevation==='tunnel'?-1:0; }
  function segmentLevel(o,index) { return Number.isFinite(o.segmentLevels?.[index]) ? o.segmentLevels[index] : legacyLevel(o.elevation); }
  function geometryPath(points,o={}) { if(!points.length)return '';let d=`M ${points[0].x} ${points[0].y}`;for(let i=0;i<points.length-1;i++){const p0=points[i-1]||points[i],p1=points[i],p2=points[i+1],p3=points[i+2]||p2;if(segmentMode(o,i)==='curve')d+=` C ${p1.x+(p2.x-p0.x)/6} ${p1.y+(p2.y-p0.y)/6}, ${p2.x-(p3.x-p1.x)/6} ${p2.y-(p3.y-p1.y)/6}, ${p2.x} ${p2.y}`;else d+=` L ${p2.x} ${p2.y}`;}return d; }
  function curvePoint(points, index, t) { const p0=points[index-1] || points[index],p1=points[index],p2=points[index+1],p3=points[index+2] || p2,u=1-t,c1={x:p1.x+(p2.x-p0.x)/6,y:p1.y+(p2.y-p0.y)/6},c2={x:p2.x-(p3.x-p1.x)/6,y:p2.y-(p3.y-p1.y)/6}; return {x:u*u*u*p1.x+3*u*u*t*c1.x+3*u*t*t*c2.x+t*t*t*p2.x,y:u*u*u*p1.y+3*u*u*t*c1.y+3*u*t*t*c2.y+t*t*t*p2.y}; }
  function roadRoutingSegments(road) {
    const cached=sampledGeometryCache.get(road);
    if(cached&&cached.points===road.points&&cached.modes===road.segmentModes&&cached.levels===road.segmentLevels&&cached.curved===road.curved&&cached.elevation===road.elevation)return cached.segments;
    const segments=[];for(let i=0;i<road.points.length-1;i++){const level=segmentLevel(road,i);if(segmentMode(road,i)==='curve'){let a=curvePoint(road.points,i,0);for(let step=1;step<=12;step++){const b=curvePoint(road.points,i,step/12);segments.push({road,sourceIndex:i,a,b,level});a=b;}}else segments.push({road,sourceIndex:i,a:road.points[i],b:road.points[i+1],level});}
    sampledGeometryCache.set(road,{points:road.points,modes:road.segmentModes,levels:road.segmentLevels,curved:road.curved,elevation:road.elevation,segments});return segments;
  }

  function invalidateNetwork(kind=null) {
    if(!kind||kind==='roads')roadNetworkCache=null;
    if(!kind||kind==='metros')metroNetworkCache=null;
    if(!kind||kind==='railways')railwayNetworkCache=null;
  }

  function buildSpatialNetwork(lines) {
    // Sampled geometry and its lookup grid live until the corresponding network changes.
    const routes=new Map(),segments=[],cells=new Map();
    const addCell=(x,y,item)=>{const key=`${x},${y}`;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(item);};
    lines.forEach(road=>{const route=roadRoutingSegments(road);routes.set(road.id,route);route.forEach((segment,index)=>{const item={...segment,index,spatialId:segments.length},minX=Math.min(item.a.x,item.b.x),maxX=Math.max(item.a.x,item.b.x),minY=Math.min(item.a.y,item.b.y),maxY=Math.max(item.a.y,item.b.y);item.bounds={minX,minY,maxX,maxY};segments.push(item);for(let x=Math.floor(minX/SPATIAL_CELL_SIZE);x<=Math.floor(maxX/SPATIAL_CELL_SIZE);x++)for(let y=Math.floor(minY/SPATIAL_CELL_SIZE);y<=Math.floor(maxY/SPATIAL_CELL_SIZE);y++)addCell(x,y,item);});});
    return {routes,segments,cells,busGraphs:new Map(),crossings:null};
  }

  function getRoadNetwork(){return roadNetworkCache||(roadNetworkCache=buildSpatialNetwork(data.roads));}
  function getMetroNetwork(){return metroNetworkCache||(metroNetworkCache=buildSpatialNetwork(data.metros));}
  function getRailwayNetwork(){return railwayNetworkCache||(railwayNetworkCache=buildSpatialNetwork(data.railways));}

  function querySpatial(network,minX,minY,maxX,maxY,level=null) {
    const found=new Map();
    for(let x=Math.floor(minX/SPATIAL_CELL_SIZE);x<=Math.floor(maxX/SPATIAL_CELL_SIZE);x++)for(let y=Math.floor(minY/SPATIAL_CELL_SIZE);y<=Math.floor(maxY/SPATIAL_CELL_SIZE);y++)for(const item of network.cells.get(`${x},${y}`)||[]){if((level===null||item.level===level)&&item.bounds.maxX>=minX&&item.bounds.minX<=maxX&&item.bounds.maxY>=minY&&item.bounds.minY<=maxY)found.set(item.spatialId,item);}
    return [...found.values()];
  }

  function queryNearSegment(network,segment,padding=0,level=null){const minX=Math.min(segment.a.x,segment.b.x)-padding,maxX=Math.max(segment.a.x,segment.b.x)+padding,minY=Math.min(segment.a.y,segment.b.y)-padding,maxY=Math.max(segment.a.y,segment.b.y)+padding;return querySpatial(network,minX,minY,maxX,maxY,level);}

  function roadCrossings() {
    const network=getRoadNetwork();if(network.crossings)return network.crossings;
    const same=[],different=[];
    for(const a of network.segments)for(const b of queryNearSegment(network,a)){if(b.spatialId<=a.spatialId||a.road===b.road)continue;const hit=segmentCrossing(a.a,a.b,b.a,b.b);if(!hit)continue;(a.level===b.level?same:different).push({a,b,hit});}
    network.crossings={same,different};return network.crossings;
  }
  function segmentCrossing(a, b, c, d) {
    const abx=b.x-a.x, aby=b.y-a.y, cdx=d.x-c.x, cdy=d.y-c.y, denom=abx*cdy-aby*cdx;
    if (Math.abs(denom)<0.001) return null;
    const acx=c.x-a.x, acy=c.y-a.y, t=(acx*cdy-acy*cdx)/denom, u=(acx*aby-acy*abx)/denom;
    return t>0.025 && t<0.975 && u>0.025 && u<0.975 ? {x:a.x+t*abx,y:a.y+t*aby,segment:{a,b}} : null;
  }
  function addCrossingMarker(layer, road, hit, type) {
    const dx=hit.segment.b.x-hit.segment.a.x,dy=hit.segment.b.y-hit.segment.a.y,len=Math.hypot(dx,dy);
    if (!len) return;
    const ux=dx/len,uy=dy/len,nx=-uy,ny=ux,offset=Math.max(road.width*1.15,13),half=road.width/2+4;
    [-offset,offset].forEach(step=>{const x=hit.x+ux*step,y=hit.y+uy*step;layer.append(el('line',{class:`crossing-marker ${type}-marker`,x1:x-nx*half,y1:y-ny*half,x2:x+nx*half,y2:y+ny*half,stroke:themedColor('roads',road)}));});
  }
  function appendCrossingMarkers(layer,bounds) {
    roadCrossings().different.forEach(({a,b,hit})=>{if(!lineVisible('roads',a.road)||!lineVisible('roads',b.road)||!levelVisible(a.level)||!levelVisible(b.level)|| (bounds&&!pointInBounds(hit,bounds)))return;const upper=a.level>b.level?a:b,lower=upper===a?b:a,upperHit={...hit,segment:{a:upper.a,b:upper.b}},lowerHit={...hit,segment:{a:lower.a,b:lower.b}};if(upper.level>0)addCrossingMarker(layer,upper.road,upperHit,'bridge');if(lower.level<0)addCrossingMarker(layer,lower.road,lowerHit,'tunnel');});
  }
  function interchangeArmsAt(point,tolerance){
    const arms=[];
    for(const road of data.roads){
      for(let sourceIndex=0;sourceIndex<road.points.length-1;sourceIndex++){
        const sampled=roadRoutingSegments(road).filter(segment=>segment.sourceIndex===sourceIndex);
        if(!sampled.length)continue;
        let nearest=Infinity;
        for(const segment of sampled)nearest=Math.min(nearest,pointSegmentDistance(point,segment.a,segment.b));
        if(nearest>tolerance)continue;
        const start=road.points[sourceIndex],end=road.points[sourceIndex+1],level=segmentLevel(road,sourceIndex);
        for(const endpoint of [start,end]){
          const dx=endpoint.x-point.x,dy=endpoint.y-point.y,length=Math.hypot(dx,dy);
          if(length<2)continue;
          const angle=Math.atan2(dy,dx),key=`${road.id}:${sourceIndex}:${level}:${Math.round(angle*1000)}`;
          if(!arms.some(arm=>arm.key===key))arms.push({key,roadId:road.id,sourceIndex,level,angle});
        }
      }
    }
    return arms.sort((a,b)=>a.angle-b.angle);
  }
  function findInterchangeSite(point){
    const threshold=Math.max(4,view.w/Math.max(1,svg.getBoundingClientRect().width)*24),crossings=roadCrossings().different.map(item=>item.hit),network=getRoadNetwork();
    for(const a of network.segments)for(const b of queryNearSegment(network,a)){
      if(b.spatialId<=a.spatialId||a.road===b.road||a.level===b.level)continue;
      const hit=inclusiveCrossing(a.a,a.b,b.a,b.b);if(hit&&!crossings.some(existing=>Math.hypot(existing.x-hit.x,existing.y-hit.y)<.5))crossings.push(hit);
    }
    let nearest=null;
    for(const crossing of crossings){const distance=Math.hypot(crossing.x-point.x,crossing.y-point.y);if(distance<=threshold&&(!nearest||distance<nearest.distance))nearest={point:crossing,distance};}
    if(!nearest)return {error:'请点击不同层级道路的真实交叉点；同层路口不是立交点'};
    const arms=interchangeArmsAt(nearest.point,threshold*1.35),levels=new Set(arms.map(arm=>arm.level));
    if(levels.size<2)return {error:'交叉点没有找到可连接的不同层道路'};
    return {point:{x:nearest.point.x,y:nearest.point.y},arms};
  }
  function roundaboutArmsAt(point,tolerance,network=getRoadNetwork()){
    const nearby=querySpatial(network,point.x-tolerance,point.y-tolerance,point.x+tolerance,point.y+tolerance),sources=new Map();
    for(const segment of nearby){
      const key=`${segment.road.id}:${segment.sourceIndex}`,distance=pointSegmentDistance(point,segment.a,segment.b);
      if(distance>tolerance)continue;
      if(!sources.has(key))sources.set(key,{road:segment.road,sourceIndex:segment.sourceIndex,level:segment.level});
    }
    const arms=[];
    for(const {road,sourceIndex,level} of sources.values())for(const endpoint of [road.points[sourceIndex],road.points[sourceIndex+1]]){
      const dx=endpoint.x-point.x,dy=endpoint.y-point.y;if(Math.hypot(dx,dy)<2)continue;
      arms.push({roadId:road.id,sourceIndex,level,angle:Math.atan2(dy,dx)});
    }
    return arms.sort((a,b)=>a.angle-b.angle);
  }
  function findRoundaboutSite(point){
    const network=getRoadNetwork(),threshold=Math.max(4,view.w/Math.max(1,svg.getBoundingClientRect().width)*24),local=querySpatial(network,point.x-threshold,point.y-threshold,point.x+threshold,point.y+threshold),candidates=new Map();
    const addCandidate=candidate=>{if(Math.hypot(candidate.x-point.x,candidate.y-point.y)<=threshold)candidates.set(pointKey(candidate),{x:candidate.x,y:candidate.y});};
    for(const segment of local){
      addCandidate(segment.a);addCandidate(segment.b);
      for(const other of queryNearSegment(network,segment)){
        if(other.spatialId<=segment.spatialId||other.road===segment.road)continue;
        const hit=inclusiveCrossing(segment.a,segment.b,other.a,other.b);if(hit)addCandidate(hit);
      }
    }
    let nearest=null;
    for(const candidate of candidates.values()){
      const distance=Math.hypot(candidate.x-point.x,candidate.y-point.y);if(nearest&&distance>=nearest.distance)continue;
      const arms=roundaboutArmsAt(candidate,threshold*1.35,network);if(arms.length<3||new Set(arms.map(arm=>arm.level)).size!==1)continue;
      nearest={point:candidate,arms,distance};
    }
    if(!nearest)return {error:'请点击至少三条同层道路相交的路口；不同层路口请使用立交桥工具'};
    return {point:{x:nearest.point.x,y:nearest.point.y},arms:nearest.arms};
  }
  const roundaboutPresets={
    primary:{label:'一级道路',roadClass:'primary',radius:8,width:6,lanes:2},
    secondary:{label:'二级道路',roadClass:'secondary',radius:6,width:5,lanes:1},
    local:{label:'小路',roadClass:'local',radius:4,width:3,lanes:1}
  };
  const roundaboutPresetAliases={compact:'primary',standard:'secondary',large:'primary'};
  const canonicalRoundaboutPreset=preset=>roundaboutPresetAliases[preset]||preset;
  function roundaboutVisual(item){
    const preset=roundaboutPresets[canonicalRoundaboutPreset(item.preset)]||roundaboutPresets.secondary;
    const roads=(item.roadIds||[]).map(id=>data.roads.find(road=>road.id===id)).filter(Boolean);
    const sourceWidth=roads.length?Math.max(...roads.map(road=>Number(road.width)||roadClassStyles[road.roadClass]?.width||defaults.road.width)):roadClassStyles[preset.roadClass].width;
    const width=Math.min(sourceWidth,preset.width);
    const color=(roads[0]&&themedColor('roads',roads[0]))||roadClassStyles[preset.roadClass].color;
    const scale=clamp(Number.isFinite(item.scale)?item.scale:1,.5,2),radius=preset.radius*scale;
    return {preset,width:width*scale,color,radius,islandRadius:Math.max(1.5,radius-width*.6)};
  }
  function beginRoundaboutDraft(point){
    const site=findRoundaboutSite(point);if(site.error){toast(site.error);return false;}
    if(data.roundabouts.some(item=>Math.hypot(item.x-site.point.x,item.y-site.point.y)<2)){toast('该路口已经有环岛');return false;}
    roundaboutDraft={point:site.point,arms:site.arms,preset:canonicalRoundaboutPreset($('#roundaboutPreset').value),roadIds:[...new Set(site.arms.map(arm=>arm.roadId))]};
    renderRoundaboutDraft();$('#roundaboutControl').hidden=false;
    $('#roundaboutStatus').textContent=`已识别 ${site.arms.length} 个同层道路方向`;
    return true;
  }
  function renderRoundaboutDraft(){
    const previewGroup=el('g',{class:'roundabout-preview'});preview.replaceChildren();
    if(!roundaboutDraft)return;const visual=roundaboutVisual(roundaboutDraft),{x,y}=roundaboutDraft.point;
    previewGroup.append(el('circle',{class:'roundabout-ring',cx:x,cy:y,r:visual.radius,stroke:visual.color,'stroke-width':visual.width+6}),
      el('circle',{class:'roundabout-road',cx:x,cy:y,r:visual.radius,stroke:visual.color,'stroke-width':visual.width}),
      el('circle',{class:'roundabout-island',cx:x,cy:y,r:visual.islandRadius}));
    preview.append(previewGroup);
  }
  function finishRoundaboutDraft(){
    if(!roundaboutDraft)return;const {point,arms,preset}=roundaboutDraft;
    if(arms.length<3||!roundaboutPresets[preset]){toast('请选择有效的环岛路口和预设');return;}
    const roundabout={id:ids(),x:point.x,y:point.y,preset:canonicalRoundaboutPreset(preset),level:arms[0].level,roadIds:[...new Set(arms.map(arm=>arm.roadId))]};
    data.roundabouts.push(roundabout);cancelRoundaboutDraft();render();recordHistory();saveLocal(false);toast('环岛已建立');
  }
  function cancelRoundaboutDraft(){
    roundaboutDraft=null;$('#roundaboutControl').hidden=true;preview.replaceChildren();
    if(tool==='roundabout')$('#toolStatus').textContent='环岛：点击至少三条同层道路交叉处，选择预设样式';
  }
  function renderRoundabouts(bounds){
    const layer=el('g',{class:'roundabout-layer'});
    for(const item of data.roundabouts){if(bounds&&!pointInBounds(item,bounds)||!levelVisible(item.level))continue;
      if(item.roadIds?.some(id=>!lineVisible('roads',{id})))continue;
      const visual=roundaboutVisual(item);
      const group=el('g',{class:'map-object roundabout-object','data-kind':'roundabouts','data-id':item.id,'aria-label':`${visual.preset.label}环岛`});
      group.append(el('circle',{class:'roundabout-road-casing',cx:item.x,cy:item.y,r:visual.radius,stroke:'#f7fbfc','stroke-width':visual.width+6}));
      group.append(el('circle',{class:'roundabout-road',cx:item.x,cy:item.y,r:visual.radius,stroke:activeCityStyle==='standard'?visual.color:themedColor('roads',data.roads.find(road=>road.id===item.roadIds?.[0])||{color:visual.color,roadClass:visual.preset.roadClass}),'stroke-width':visual.width}));
      group.append(el('circle',{class:'roundabout-island',cx:item.x,cy:item.y,r:visual.islandRadius}));
      if(visual.preset.lanes===2)group.append(el('circle',{class:'roundabout-lane-mark',cx:item.x,cy:item.y,r:visual.radius,stroke:'#fff','stroke-width':1.5}));
      group.append(el('circle',{class:'roundabout-center-mark',cx:item.x,cy:item.y,r:Math.max(2,visual.islandRadius*.16),fill:activeCityStyle==='standard'?visual.color:themedColor('roads',data.roads.find(road=>road.id===item.roadIds?.[0])||{color:visual.color,roadClass:visual.preset.roadClass})}));layer.append(group);
    }
    return layer;
  }
  function beginInterchangeDraft(point){
    const site=findInterchangeSite(point);if(site.error){toast(site.error);return false;}
    if(data.interchanges.some(item=>Math.hypot(item.x-site.point.x,item.y-site.point.y)<2)){toast('该交叉点已经有立交桥');return false;}
    const selected=new Set(site.arms.length<=MAX_INTERCHANGE_ARMS?site.arms.map((_,index)=>index):[]);
    interchangeDraft={point:site.point,arms:site.arms,selected};renderInterchangePicker();renderInterchangeDraftPreview();
    $('#toolStatus').textContent='已选交叉点：勾选要连接的具体道路方向，选 3～8 个后添加；Esc 或右键取消';
    return true;
  }
  function renderInterchangePicker(){
    const picker=$('#interchangeControl'),list=$('#interchangeArmList');list.replaceChildren();
    picker.hidden=!interchangeDraft;if(!interchangeDraft)return;
    interchangeDraft.arms.forEach((arm,index)=>{
      const label=document.createElement('label');label.className='interchange-arm-option';
      const input=document.createElement('input');input.type='checkbox';input.checked=interchangeDraft.selected.has(index);input.dataset.interchangeArmIndex=index;
      const road=data.roads.find(item=>item.id===arm.roadId),level=arm.level===0?'地面':arm.level>0?`上跨 +${arm.level}`:`下钻 ${arm.level}`;
      const direction=['东','东南','南','西南','西','西北','北','东北'][(Math.round(arm.angle/(Math.PI/4))+8)%8];
      const text=document.createElement('span');text.textContent=`${direction} · ${road?.name||'未命名道路'} · ${level}`;
      label.append(input,text);list.append(label);
    });
    list.scrollTop=0;updateInterchangePickerSelection();
  }
  function updateInterchangePickerSelection(){
    const {arms,selected}=interchangeDraft,count=selected.size;
    $('#interchangeSelectionCount').textContent=`已选 ${count} 向 / 共 ${arms.length} 向`;
    $('#confirmInterchange').disabled=count<MIN_INTERCHANGE_ARMS||count>MAX_INTERCHANGE_ARMS||new Set([...selected].map(index=>arms[index].level)).size<2;
    for(const input of $('#interchangeArmList').querySelectorAll('input'))input.disabled=count>=MAX_INTERCHANGE_ARMS&&!input.checked;
  }
  function renderInterchangeDraftPreview(){
    preview.replaceChildren();if(!interchangeDraft)return;
    const {point,arms,selected}=interchangeDraft,group=el('g',{class:'interchange-draft-preview'});
    arms.forEach((arm,index)=>{const active=selected.has(index),end={x:point.x+Math.cos(arm.angle)*36,y:point.y+Math.sin(arm.angle)*36};group.append(el('line',{class:active?'interchange-preview-arm interchange-preview-active':'interchange-preview-arm',x1:point.x,y1:point.y,x2:end.x,y2:end.y}));});
    group.append(el('circle',{class:'interchange-preview-hub',cx:point.x,cy:point.y,r:9}));preview.append(group);
  }
  function cancelInterchangeDraft(){if(!interchangeDraft)return;interchangeDraft=null;preview.replaceChildren();renderInterchangePicker();$('#toolStatus').textContent='立交桥：点击跨层交叉点，再勾选要连接的方向';}
  function finishInterchangeDraft(){
    if(!interchangeDraft)return;
    const {point,arms,selected}=interchangeDraft,directionCount=selected.size;
    if(directionCount<MIN_INTERCHANGE_ARMS||directionCount>MAX_INTERCHANGE_ARMS){toast('立交桥需要选择三至八个道路方向');return;}
    const selectedArms=[...selected].sort((a,b)=>a-b).map(index=>arms[index]),levels=new Set(selectedArms.map(arm=>arm.level));
    if(levels.size<2){toast('所选道路方向没有跨越不同层级');return;}
    if(data.interchanges.some(item=>Math.hypot(item.x-point.x,item.y-point.y)<2)){toast('该交叉点已经有立交桥');cancelInterchangeDraft();return;}
    const interchange={id:ids(),x:point.x,y:point.y,directionCount,arms:selectedArms.map(({key,...arm})=>arm)};
    data.interchanges.push(interchange);cancelInterchangeDraft();invalidateNetwork('roads');render();recordHistory();saveLocal(false);toast(`${directionCount} 向立交已建立`);
  }
  function pruneInterchanges(){
    const before=new Map(data.roads.map(road=>[road.id,road]));
    data.roads=data.roads.filter(road=>{
      if(road.expresswayRole==='main')return before.has(road.expresswaySourceRoadId);
      if(road.expresswayRole!=='service')return true;
      const main=before.get(road.expresswayFor);
      return main&&(main.expresswayRole!=='main'||before.has(main.expresswaySourceRoadId));
    });
    const roadIds=new Set(data.roads.map(road=>road.id));
    for(const road of data.roads)if(road.busRestrictedSections){
      road.busRestrictedSections=road.busRestrictedSections.filter(section=>!section.mainId||roadIds.has(section.mainId));
    }
    const previous=data.interchanges.length;
    data.interchanges=data.interchanges.filter(interchange=>interchange.arms.every(arm=>roadIds.has(arm.roadId)));
    data.roundabouts=data.roundabouts.filter(roundabout=>roundabout.roadIds?.every(id=>roadIds.has(id)));
    if(data.interchanges.length!==previous)invalidateNetwork('roads');
  }
  function renderInterchanges(bounds){
    const layer=el('g',{class:'interchange-layer'});
    for(const interchange of data.interchanges){
      if(bounds&&!pointInBounds(interchange,bounds))continue;
      const arms=interchange.arms.filter(arm=>lineVisible('roads',{id:arm.roadId})&&levelVisible(arm.level));
      if(!visible('roads')||!arms.length)continue;
      const group=el('g',{class:'map-object interchange-object','data-kind':'interchanges','data-id':interchange.id,'aria-label':`${interchange.directionCount} 向立交`});
      const radius=14;
      for(const arm of arms){
        const x1=interchange.x+Math.cos(arm.angle)*radius,y1=interchange.y+Math.sin(arm.angle)*radius,x2=interchange.x+Math.cos(arm.angle)*34,y2=interchange.y+Math.sin(arm.angle)*34;
        group.append(el('path',{class:'interchange-arm-casing',d:`M ${interchange.x} ${interchange.y} L ${x2} ${y2}`}),el('path',{class:'interchange-arm',d:`M ${interchange.x} ${interchange.y} L ${x2} ${y2}`}),el('circle',{class:'interchange-approach',cx:x1,cy:y1,r:4}));
      }
      group.append(el('circle',{class:'interchange-hub',cx:interchange.x,cy:interchange.y,r:12}));
      const label=el('text',{class:'interchange-count',x:interchange.x,y:interchange.y+3});label.textContent=String(interchange.directionCount);group.append(label);layer.append(group);
    }
    return layer;
  }
  function drawSelected(item) {
    const { kind, obj } = item; let shape;
    if(boundaryEdit?.obj===obj){shape=el('polygon',{class:'selected-outline',points:pointString(boundaryEdit.points)});selectionLayer.append(shape);boundaryEdit.points.forEach((p,index)=>selectionLayer.append(el('circle',{class:'boundary-vertex','data-boundary-index':index,cx:p.x,cy:p.y,r:7})));return;}
    if (kind === 'roads' || kind === 'metros' || kind === 'railways') shape = el('path', { class:'selected-outline', d:geometryPath(obj.points,obj) });
    else if (kind === 'buses') shape = el('polyline', { class:'selected-outline', points:pointString(obj.points) });
    else if (boundaryKinds.includes(kind)) shape = el('polygon', { class:'selected-outline', points:pointString(obj.points) });
    else if (kind === 'waters') shape = el('path', { class:'selected-outline water-selection', d:waterPath(obj.strokes) });
    else if (kind === 'interchanges') shape = el('circle',{class:'selected-outline',cx:obj.x,cy:obj.y,r:21});
    else if (kind === 'roundabouts') {const visual=roundaboutVisual(obj);shape=el('circle',{class:'selected-outline',cx:obj.x,cy:obj.y,r:visual.radius+visual.width/2+3});}
    else if (kind === 'stations' || kind === 'railStations') shape = el('circle', { class:'selected-outline', cx:obj.x, cy:obj.y, r:15 });
    else if (kind === 'transferLinks') { const a=findObject('stations',obj.a),b=findObject('stations',obj.b);if(a&&b){const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),mx=(a.x+b.x)/2,my=(a.y+b.y)/2,angle=Math.atan2(dy,dx)*180/Math.PI;shape=el('rect',{class:'selected-outline',x:-len/2-16,y:-16,width:len+32,height:32,rx:16,transform:`translate(${mx} ${my}) rotate(${angle})`});} }
    else shape = el('rect', { class:'selected-outline', x:obj.x+(obj.labelOffsetX||0)-7, y:obj.y+(obj.labelOffsetY||0)-obj.size, width:Math.max(28, obj.name.length * obj.size * .65), height:obj.size + 10 });
    if(shape)selectionLayer.append(shape);
    if(buildingKinds.includes(kind))drawBuildingHandles(obj,kind);
  }
  function drawBuildingHandles(obj,kind){
    const matrix=svg.getScreenCTM(),scale=matrix?1/Math.hypot(matrix.a,matrix.b):1,bounds=mapObjectBounds(obj),center=obj.buildingPreset?.center||{x:(bounds.minX+bounds.maxX)/2,y:(bounds.minY+bounds.maxY)/2};
    if(kind==='buildings'){
      const resizeHandles={nw:[bounds.minX-7*scale,bounds.minY-7*scale],n:[center.x,bounds.minY-7*scale],ne:[bounds.maxX+7*scale,bounds.minY-7*scale],e:[bounds.maxX+7*scale,center.y],se:[bounds.maxX+7*scale,bounds.maxY+7*scale],s:[center.x,bounds.maxY+7*scale],sw:[bounds.minX-7*scale,bounds.maxY+7*scale],w:[bounds.minX-7*scale,center.y]};
      Object.entries(resizeHandles).forEach(([corner,[x,y]])=>selectionLayer.append(el('rect',{class:'building-scale-handle','data-building-scale':corner,x:x-5*scale,y:y-5*scale,width:10*scale,height:10*scale,rx:1.5*scale})));
    }
    obj.points.forEach((point,index)=>selectionLayer.append(el('circle',{class:'building-vertex','data-building-vertex':index,cx:point.x,cy:point.y,r:5*scale})));
    const x=center.x,y=bounds.minY-32*scale;
    selectionLayer.append(el('line',{class:'building-rotation-stem',x1:x,y1:bounds.minY,x2:x,y2:y}),el('circle',{class:'building-rotation-handle','data-building-rotate':'true',cx:x,cy:y,r:10*scale}));
    const icon=el('text',{class:'building-rotation-icon',x,y,'font-size':16*scale});icon.textContent='↻';selectionLayer.append(icon);
  }
  function normalizeBuildingAngle(angle){return ((angle+180)%360+360)%360-180;}
  function rotateBuildingPoints(points,center,degrees){
    const angle=degrees*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
    return points.map(point=>{const x=point.x-center.x,y=point.y-center.y;return {...point,x:center.x+x*cos-y*sin,y:center.y+x*sin+y*cos};});
  }
  function beginBuildingTransform(event){
    if(event.button!==0||spacePanning||boundaryEdit||tool!=='select')return false;
    if(event.target.closest?.('[data-label-kind]'))return false;
    const vertex=event.target.closest?.('[data-building-vertex]'),scale=event.target.closest?.('[data-building-scale]'),rotation=event.target.closest?.('[data-building-rotate]');
    const target=vertex||scale||rotation?selected:null;
    if(!target||!buildingKinds.includes(target.kind)||!target.obj)return false;
    if(scale&&target.kind!=='buildings')return false;
    const obj=target.obj,kind=target.kind,bounds=mapObjectBounds(obj),center={x:(bounds.minX+bounds.maxX)/2,y:(bounds.minY+bounds.maxY)/2},start=toMap(event),mode=vertex?'vertex':scale?'scale':'rotation',corner=scale?.dataset.buildingScale;
    const direction=corner?{x:corner.includes('w')?-1:corner.includes('e')?1:0,y:corner.includes('n')?-1:corner.includes('s')?1:0}:null;
    const anchor=direction?{x:direction.x===0?center.x:direction.x>0?bounds.minX:bounds.maxX,y:direction.y===0?center.y:direction.y>0?bounds.minY:bounds.maxY}:null;
    buildingTransform={obj,kind,mode,index:vertex?Number(vertex.dataset.buildingVertex):null,direction,anchor,bounds,pointerId:event.pointerId,start,center,points:obj.points.map(point=>({...point})),preset:obj.buildingPreset?{...obj.buildingPreset,center:{...obj.buildingPreset.center}}:null,rotation:obj.buildingRotation,labelOffsetX:obj.labelOffsetX,labelOffsetY:obj.labelOffsetY,lastAngle:Math.atan2(start.y-center.y,start.x-center.x),delta:0,moved:false};
    viewport.setPointerCapture(event.pointerId);event.preventDefault();return true;
  }
  function moveBuildingTransform(event){
    const active=buildingTransform;if(!active||event.pointerId!==active.pointerId)return;
    const point=toMap(event),obj=active.obj;
    if(active.mode==='scale'){
      const originalX=active.start.x-active.anchor.x,originalY=active.start.y-active.anchor.y,dragX=point.x-active.anchor.x,dragY=point.y-active.anchor.y;
      let sx=active.direction.x?dragX/originalX:1,sy=active.direction.y?dragY/originalY:1;
      if(event.ctrlKey){
        let ratio;
        if(active.direction.x&&active.direction.y)ratio=(dragX*originalX+dragY*originalY)/(originalX*originalX+originalY*originalY);
        else ratio=active.direction.x?dragX/originalX:dragY/originalY;
        sx=ratio;sy=ratio;
      }
      sx=clamp(sx,.02,100);sy=clamp(sy,.02,100);
      if(!active.direction.x)sx=1;if(!active.direction.y&&!event.ctrlKey)sy=1;
      obj.points=active.points.map(p=>({ ...p,x:active.anchor.x+(p.x-active.anchor.x)*sx,y:active.anchor.y+(p.y-active.anchor.y)*sy }));
      delete obj.buildingPreset;obj.buildingRotation=active.rotation||0;
      obj.labelOffsetX=(active.labelOffsetX||0)*sx;obj.labelOffsetY=(active.labelOffsetY||0)*sy;
    }else if(active.mode==='vertex'){
      const dx=point.x-active.start.x,dy=point.y-active.start.y;if(!dx&&!dy&&!active.moved)return;
      obj.points=active.points.map((p,index)=>index===active.index?{...p,x:p.x+dx,y:p.y+dy}:{...p});
      delete obj.buildingPreset;obj.buildingRotation=0;
    }else{
      if(Math.hypot(point.x-active.center.x,point.y-active.center.y)<1)return;
      const angle=Math.atan2(point.y-active.center.y,point.x-active.center.x);
      active.delta+=Math.atan2(Math.sin(angle-active.lastAngle),Math.cos(angle-active.lastAngle));active.lastAngle=angle;
      if(Math.abs(active.delta)<.001&&!active.moved)return;
      const degrees=active.delta*180/Math.PI;
      obj.points=rotateBuildingPoints(active.points,active.center,degrees);
      const rotation=normalizeBuildingAngle((active.preset?.rotation||active.rotation||0)+degrees);
      if(active.preset)obj.buildingPreset={...active.preset,rotation};else obj.buildingRotation=rotation;
      $('#buildingRotation').value=Number(rotation.toFixed(2));
    }
    active.moved=true;
    const node=[...content.querySelectorAll('[data-kind]')].find(node=>node.dataset.kind===active.kind&&node.dataset.id===obj.id);
    if(node)node.replaceWith(renderObject(active.kind,obj));renderSelection();
  }
  function finishBuildingTransform(cancel=false){
    const active=buildingTransform;if(!active)return;
    buildingTransform=null;
    if(cancel||!active.moved||active.mode==='vertex'&&!validTerrainBoundary(active.obj.points)){
      active.obj.points=active.points;
      if(active.preset)active.obj.buildingPreset=active.preset;else delete active.obj.buildingPreset;
      if(active.rotation===undefined)delete active.obj.buildingRotation;else active.obj.buildingRotation=active.rotation;
      if(active.labelOffsetX===undefined)delete active.obj.labelOffsetX;else active.obj.labelOffsetX=active.labelOffsetX;
      if(active.labelOffsetY===undefined)delete active.obj.labelOffsetY;else active.obj.labelOffsetY=active.labelOffsetY;
      if(!cancel&&active.moved)toast('无效的建筑边界，已恢复原轮廓');
    }else{recordHistory();saveLocal(false);}
    if(viewport.hasPointerCapture(active.pointerId))viewport.releasePointerCapture(active.pointerId);
    suppressClick=true;
    if(cancel)cancelledBuildingPointer=active.pointerId;else setTimeout(()=>suppressClick=false,0);
    render();if(selected?.obj===active.obj)loadInspector(active.obj);
  }
  function toMap(e) {
    const p = svg.createSVGPoint(); p.x=e.clientX; p.y=e.clientY; const q=p.matrixTransform(svg.getScreenCTM().inverse()); return { x:Math.round(q.x), y:Math.round(q.y) };
  }
  function setTool(name) {
    cancelInterchangeDraft();
    if(name!=='roundabout')cancelRoundaboutDraft();
    cancelExpresswayDraft();
    finishBuildingTransform(true);
    clearWaterDraft();
    buildingPreviewPoint=null;
    tool = name; draft = null; extension = null; reroute = null; boundaryEdit = null; transferPairPick = null; transferDraft = null; cancelPreviewFrame(); preview.replaceChildren(); selected = null; renderSelection(); document.querySelectorAll('.tool').forEach(b => b.classList.toggle('active', b.dataset.tool === name));
    viewport.classList.toggle('drawing', !['select','pan'].includes(name));viewport.classList.toggle('panning-mode',name==='pan');
    $('#drawModeControl').hidden=!['road','metro','railway'].includes(name)||name==='road'&&roadDrawType==='expressway';
    $('#roadDrawTypeControl').hidden=name!=='road';
    const modeAnchor=name==='road'?$('#roadDrawTypeControl'):$('[data-tool="'+name+'"]');
    if(['road','bus','metro','railway'].includes(name))modeAnchor.after($('#drawModeControl'),$('#levelControl'));
    $('#cityStylePanel').hidden=name!=='style';
    if(name==='style'){
      const toggle=$('[data-sidebar-toggle="right"]');
      if(toggle.getAttribute('aria-expanded')==='false')toggle.click();
      $('#inspectorSidebar').scrollTop=0;
    }
    $('#roundaboutControl').hidden=name!=='roundabout';
    $('#levelControl').hidden=!['road','bus','metro','railway'].includes(name)||name==='road'&&roadDrawType==='expressway';$('#levelControlTitle').textContent=name==='bus'?'选路层级':'下一段层级';
    const text = {select:'选择：单击对象查看与编辑；按住空格可临时拖动画布',pan:'拖动画布：按住鼠标左键拖动地图任意位置',road:roadDrawType==='expressway'?expresswayHint:'道路：逐段设置直曲与层级，右键结束',bus:'公交：用 ↑↓ 选择交叉处道路层级，右键结束',metro:'地铁：逐段设置直曲与层级，不能与同层道路交叉',railway:'铁路：逐段设置直曲与层级，不能与同层道路或地铁交叉',station:'地铁站：点击既有地铁线添加站点',railStation:'火车站：点击既有铁路添加站点',transfer:'换乘站：依次点击地铁站，右键完成连接',building:'单体建筑：逐点绘制轮廓，右键闭合',buildingArea:'建筑区域：绘制预设形状或自定义轮廓',area:'区域：逐点绘制边界，右键闭合',label:'文字：单击地图后输入地名或路名',eraser:'删除：单击对象或换乘胶囊'};
    text.interchange='立交桥：点击跨层交叉点，再勾选 3～8 个要连接的方向';
    text.roundabout='环岛：点击至少三条同层道路交叉处，选择预设样式';
    text.style='地图风格：在右侧点击预览卡片即可切换';
    text.water='水体：按住左键涂绘，可多次落笔，右键完成；Esc 取消';
    text.terrain='山地：逐点勾画边界，右键完成；Esc 取消';
    $('#toolStatus').textContent=text[name]; loadInspector(null);updateBuildingHint();
  }
  function setDrawMode(mode) { drawMode=mode; document.querySelectorAll('[data-draw-mode]').forEach(b=>b.classList.toggle('active',b.dataset.drawMode===mode)); $('#toolStatus').textContent=`${tool==='road'?'道路':tool==='metro'?'地铁':'铁路'}：下一段为${mode==='curve'?'曲线':'直线'}，层级 ${drawLevel>0?'+':''}${drawLevel}`; }
  function setDrawLevel(level) { drawLevel=Math.max(-5,Math.min(5,level));$('#drawLevelValue').textContent=drawLevel===0?'地面 0':drawLevel>0?`上跨 +${drawLevel}`:`下钻 ${drawLevel}`;if(['road','metro','railway'].includes(tool))$('#toolStatus').textContent=`${tool==='road'?'道路':tool==='metro'?'地铁':'铁路'}：下一段为${drawMode==='curve'?'曲线':'直线'}，层级 ${drawLevel>0?'+':''}${drawLevel}`;else if(tool==='bus')$('#toolStatus').textContent=`公交：当前选择道路层级 ${drawLevel>0?'+':''}${drawLevel}`; }
  function findObject(kind, id) { return data[kind].find(x => x.id === id); }
  function selectObject(kind, id) { finishBuildingTransform(true);const obj=findObject(kind,id); if (!obj) return; boundaryEdit=null;reroute=null;selected={kind,obj};loadInspector(obj);renderSelection(); }
  function startTransferPair(){if(!selected||selected.kind!=='stations')return;const firstId=selected.obj.id;setTool('transfer');transferDraft=[firstId];$('#toolStatus').textContent='已选择第一座车站，请继续点击车站，右键完成；Esc 取消';renderTransferDraftPreview();}
  function addTransferStation(id){if(!id||transferDraft?.includes(id))return;if(!transferDraft)transferDraft=[];transferDraft.push(id);renderTransferDraftPreview();$('#toolStatus').textContent=`已选择 ${transferDraft.length} 座车站，右键完成换乘连接；Esc 取消`;}
  function finishTransferPair(){if(!transferDraft||transferDraft.length<2){toast('至少需要选择两座车站');return;}const links=data.transferLinks||[];for(let i=0;i<transferDraft.length-1;i++){const a=transferDraft[i],b=transferDraft[i+1];if(!links.some(link=>(link.a===a&&link.b===b)||(link.a===b&&link.b===a)))links.push({id:ids(),a,b});const first=findObject('stations',a),second=findObject('stations',b);if(first)first.transfer=true;if(second)second.transfer=true;}data.transferLinks=links;transferDraft=null;preview.replaceChildren();render();recordHistory();saveLocal(false);toast('换乘连接已建立');}
  function renderTransferDraftPreview(){preview.replaceChildren();if(!transferDraft||transferDraft.length<1)return;const stations=transferDraft.map(id=>findObject('stations',id)).filter(Boolean);for(let i=0;i<stations.length-1;i++){const a=stations[i],b=stations[i+1],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(!len)continue;const mx=(a.x+b.x)/2,my=(a.y+b.y)/2,angle=Math.atan2(dy,dx)*180/Math.PI,group=el('g',{transform:`translate(${mx} ${my}) rotate(${angle})`});group.append(el('rect',{class:'transfer-capsule preview-transfer-capsule',x:-len/2-14,y:-14,width:len+28,height:28,rx:14}));preview.append(group);}stations.forEach(station=>preview.append(el('circle',{class:'node',cx:station.x,cy:station.y,r:6})));}
  function removeTransferLinksForStation(id){data.transferLinks=(data.transferLinks||[]).filter(link=>link.a!==id&&link.b!==id);}
  function removeTransferLink(id){const link=(data.transferLinks||[]).find(item=>item.id===id);data.transferLinks=(data.transferLinks||[]).filter(item=>item.id!==id);if(link){[link.a,link.b].forEach(stationId=>{const station=findObject('stations',stationId);if(station&&!data.transferLinks.some(item=>item.a===stationId||item.b===stationId))station.transfer=false;});}}
  function loadInspector(o) {
    const d=o||defaults[tool]||defaults.road;
    $('#objectName').value=d.name||'';$('#objectColor').value=d.color||'#18394a';
    $('#objectWidth').value=d.width||10;$('#widthValue').value=d.width||10;
    $('#roadClass').value=d.roadClass||'primary';$('#roadLabelPosition').value=d.labelPosition||'inside';
    $('#roadLabelPositionControl').style.display=selected?.kind==='roads'||tool==='road'?'':'none';
    $('#lineStyle').value=d.lineStyle||'solid';$('#labelSize').value=d.size||22;$('#labelSizeValue').value=d.size||22;
    $('#widthControl').style.display=['roads','buses','metros','railways'].includes(selected?.kind)||['road','bus','metro','railway'].includes(tool)?'':'none';
    $('#roadClassControl').style.display=selected?.kind==='roads'||tool==='road'?'':'none';
    $('#lineStyleControl').style.display=['buses','metros','railways'].includes(selected?.kind)||['bus','metro','railway'].includes(tool)?'':'none';
    $('#labelSizeControl').style.display=selected?.kind==='labels'||tool==='label'?'':'none';
    $('#stationTransferControl').hidden=!['stations','railStations'].includes(selected?.kind);
    $('#roundaboutSizeControl').hidden=selected?.kind!=='roundabouts';
    if(selected?.kind==='roundabouts')$('#roundaboutSize').value=canonicalRoundaboutPreset(d.preset);
    $('#stationTypeLabel').textContent=selected?.kind==='railStations'?'火车站属性':'地铁站属性';
    $('#stationTransfer').parentElement.hidden=selected?.kind==='railStations';
    if(selected?.kind==='stations')$('#stationTransfer').checked=stationIsTransfer(d);
    $('#extensionControl').hidden=!['roads','buses','metros','railways'].includes(selected?.kind);
    $('#rerouteControl').hidden=!['roads','buses','metros','railways'].includes(selected?.kind);
    $('#boundaryControl').hidden=!boundaryKinds.includes(selected?.kind);$('#applyStyle').disabled=!selected||selected.kind==='roundabouts';
    loadTransitLabelControls(d);loadNaturalControls(d);
    if(!boundaryEdit){$('#editBoundary').textContent='拖动顶点';$('#cancelBoundary').hidden=true;}
  }
  function loadNaturalControls(d){
    const water=selected?selected.kind==='waters':tool==='water',terrain=selected?selected.kind==='terrains':tool==='terrain';
    $('#waterControl').hidden=!water;$('#terrainControl').hidden=!terrain;
    if(water)$('#waterWidthValue').value=$('#waterWidth').value=d.width??defaults.water.width;
    if(terrain)$('#terrainType').value=d.terrainType??defaults.terrain.terrainType;
    loadBuildingControls(d);
  }
  function loadBuildingControls(obj){
    const active=selected?buildingKinds.includes(selected.kind):buildingTools.includes(tool);
    $('#buildingControl').hidden=!active;if(!active)return;
    const key=selected?.kind==='buildingAreas'||(!selected&&tool==='buildingArea')?'buildingArea':'building';
    const settings=selected?(obj.buildingPreset||{...buildingDrawSettings[key],shape:'custom'}):buildingDrawSettings[key];
    $('#buildingControlTitle').textContent=key==='buildingArea'?'建筑区域绘制':'单体建筑绘制';
    $('#buildingShape').value=settings.shape;$('#buildingWidth').value=settings.width;$('#buildingHeight').value=settings.height;$('#buildingRotation').value=settings.rotation;
    if(selected&&!obj.buildingPreset)$('#buildingRotation').value=obj.buildingRotation||0;
    $('#buildingAreaTypeControl').hidden=key!=='buildingArea';
    $('#buildingAreaType').value=selected?(obj.areaType||'general'):defaults.buildingArea.areaType;
    updateBuildingHint();
  }
  function updateBuildingHint(){
    const custom=$('#buildingShape').value==='custom';
    $('#buildingPresetControls').hidden=custom;
    $('#buildingDrawHint').textContent=selected&&buildingKinds.includes(selected.kind)
      ?'拖动顶点可改形，拖动圆形手柄可旋转；修改输入框后点击“应用到已选对象”。'
      :custom?'自定义：逐点绘制，右键完成；Esc 取消。':'预设：宽高使用地图单位，移动鼠标预览，单击放置；Esc 清除预览。';
    if(buildingTools.includes(tool))$('#toolStatus').textContent=`${tool==='buildingArea'?'建筑区域':'单体建筑'}：${custom?'逐点绘制，右键完成':'设置尺寸与旋转角度，单击放置'}；Esc 取消`;
  }
  function readBuildingSettings(showError=true){
    const shape=$('#buildingShape').value;
    if(shape==='custom'){
      const rotation=Number($('#buildingRotation').value);
      if($('#buildingRotation').value.trim()===''||!Number.isFinite(rotation)||Math.abs(rotation)>180){if(showError)toast('请输入 −180～180 的旋转角度');return null;}
      return {shape,rotation};
    }
    const width=Number($('#buildingWidth').value),height=Number($('#buildingHeight').value),rotation=Number($('#buildingRotation').value);
    const empty=['#buildingWidth','#buildingHeight','#buildingRotation'].some(selector=>$(selector).value.trim()==='');
    if(empty||!['rect','ellipse','l','t','u','ring','cross'].includes(shape)||!Number.isFinite(width)||!Number.isFinite(height)||width<10||width>2000||height<10||height>2000||!Number.isFinite(rotation)||rotation < -180||rotation>180){
      if(showError)toast('请输入 10～2000 的宽高和 −180～180 的旋转角度');return null;
    }
    return {shape,width,height,rotation};
  }
  function buildingPresetPoints(preset){
    const shapes={
      rect:[[0,0],[1,0],[1,1],[0,1]],
      l:[[0,0],[.38,0],[.38,.62],[1,.62],[1,1],[0,1]],
      t:[[0,0],[1,0],[1,.32],[.65,.32],[.65,1],[.35,1],[.35,.32],[0,.32]],
      u:[[0,0],[.28,0],[.28,.68],[.72,.68],[.72,0],[1,0],[1,1],[0,1]],
      ring:[[0,0],[1,0],[1,1],[0,1],[0,.72],[.72,.72],[.72,.28],[.28,.28],[.28,.72],[0,.72]],
      cross:[[.35,0],[.65,0],[.65,.35],[1,.35],[1,.65],[.65,.65],[.65,1],[.35,1],[.35,.65],[0,.65],[0,.35],[.35,.35]]
    };
    const vertices=preset.shape==='ellipse'?Array.from({length:32},(_,i)=>[.5+Math.cos(i*Math.PI/16)/2,.5+Math.sin(i*Math.PI/16)/2]):shapes[preset.shape];
    const radians=preset.rotation*Math.PI/180,cos=Math.cos(radians),sin=Math.sin(radians);
    return vertices.map(([u,v])=>{const x=(u-.5)*preset.width,y=(v-.5)*preset.height;return {x:preset.center.x+x*cos-y*sin,y:preset.center.y+x*sin+y*cos};});
  }
  function validBuildingPreset(preset){
    return preset&&['rect','ellipse','l','t','u','ring','cross'].includes(preset.shape)&&Number.isFinite(preset.width)&&preset.width>=10&&preset.width<=2000&&Number.isFinite(preset.height)&&preset.height>=10&&preset.height<=2000&&Number.isFinite(preset.rotation)&&Math.abs(preset.rotation)<=180&&Number.isFinite(preset.center?.x)&&Number.isFinite(preset.center?.y);
  }
  function renderBuildingPreview(){
    preview.replaceChildren();if(!buildingPreviewPoint||!buildingTools.includes(tool))return;
    const settings=readBuildingSettings(false);if(!settings||settings.shape==='custom')return;
    preview.append(el('polygon',{class:'preview',points:pointString(buildingPresetPoints({...settings,center:buildingPreviewPoint}))}));
  }
  function scheduleBuildingPreview(point){
    buildingPreviewPoint=point;if(previewFrame)return;
    previewFrame=requestAnimationFrame(()=>{previewFrame=0;renderBuildingPreview();});
  }
  function commitBuilding(points,preset=null){
    const kind=tool==='buildingArea'?'buildingAreas':'buildings';
    const name=window.prompt(`请输入${searchKindNames[kind]}名称（可留空，稍后修改）`,$('#objectName').value.trim());
    if(name===null)return false;
    const settings=preset?null:readBuildingSettings();if(!preset&&!settings)return false;
    if(!preset&&settings.rotation){const bounds=mapObjectBounds({points}),center={x:(bounds.minX+bounds.maxX)/2,y:(bounds.minY+bounds.maxY)/2};points=rotateBuildingPoints(points,center,settings.rotation);}
    const obj={id:ids(),points,color:$('#objectColor').value,name:name.trim(),displayLevel:defaultObjectLevel(kind),...(kind==='buildingAreas'?{areaType:$('#buildingAreaType').value}:{}),...(preset?{buildingPreset:preset}:{buildingRotation:settings.rotation})};
    draft=null;buildingPreviewPoint=null;cancelPreviewFrame();preview.replaceChildren();
    data[kind].push(obj);$(`[data-layer="${kind}"]`).checked=true;
    selectObject(kind,obj.id);render();recordHistory();saveLocal(false);toast(`${searchKindNames[kind]}已添加`);return true;
  }
  function placeBuildingPreset(point){
    const settings=readBuildingSettings();if(!settings||settings.shape==='custom')return;
    beginNaturalObject();const preset={...settings,center:point};commitBuilding(buildingPresetPoints(preset),preset);
  }
  function applyBuildingStyle(obj){
    const settings=readBuildingSettings();if(!settings)return false;
    if(settings.shape==='custom'){
      const bounds=mapObjectBounds(obj),center=obj.buildingPreset?.center||{x:(bounds.minX+bounds.maxX)/2,y:(bounds.minY+bounds.maxY)/2},previous=obj.buildingPreset?.rotation||obj.buildingRotation||0;
      if(settings.rotation!==previous)obj.points=rotateBuildingPoints(obj.points,center,settings.rotation-previous);
      delete obj.buildingPreset;obj.buildingRotation=settings.rotation;
    }
    else{
      const bounds=mapObjectBounds(obj),center=obj.buildingPreset?.center||{x:(bounds.minX+bounds.maxX)/2,y:(bounds.minY+bounds.maxY)/2};
      obj.buildingPreset={...settings,center};obj.points=buildingPresetPoints(obj.buildingPreset);delete obj.buildingRotation;
    }
    if(selected.kind==='buildingAreas')obj.areaType=$('#buildingAreaType').value;
    obj.name=$('#objectName').value.trim();obj.color=$('#objectColor').value;return true;
  }
  function loadTransitLabelControls(d){const activeKind=['buses','metros','railways'].includes(selected?.kind)?selected.kind:tool==='bus'?'buses':tool==='metro'?'metros':tool==='railway'?'railways':'';$('#transitLabelControl').hidden=!activeKind;$('#transitLabelControl').dataset.lineKind=activeKind;$('#transitLabelControl').querySelectorAll('[data-transit-preset]').forEach(button=>{button.disabled=!activeKind;});$('#transitLabelShape').value=d.labelShape||'pill';$('#transitLabelColor').value=d.labelColor||d.color||'#2d8a57';$('#transitLabelTextColor').value=d.labelTextColor||'#ffffff';$('#transitLabelSize').value=d.labelSize||16;$('#transitLabelSizeValue').value=d.labelSize||16;}
  function transitPreset(kind,preset){
    if(preset==='dashed')return{labelShape:'rect'};
    if(preset==='onLine')return{labelShape:'line'};
    return{labelShape:'pill'};
  }
  function applyTransitPreset(kind,preset){
    if(!['buses','metros','railways'].includes(kind)){const message='请先选择公交、地铁或铁路线路工具';$('#transitPresetStatus').textContent=message;toast(message);return;}
    try{
      const defaultKey=kind==='buses'?'bus':kind==='metros'?'metro':'railway',style=transitPreset(kind,preset);Object.assign(defaults[defaultKey],style);
      const affected=data[kind].length;
      data[kind].forEach(line=>{line.labelShape=style.labelShape;});
      if(selected?.kind===kind)loadInspector(selected.obj);else loadTransitLabelControls(defaults[defaultKey]);
      const typeName=kind==='buses'?'公交':kind==='metros'?'地铁':'铁路';
      const message=affected?`已将 ${affected} 条${typeName}线路设为${preset==='onLine'?'沿线文字':preset==='dashed'?'方牌':'标准胶囊'}`:`当前没有可应用的${typeName}线路，已更新新线路默认名称形式`;
      render();recordHistory();saveLocal(false);$('#transitPresetStatus').textContent=message;toast(message);
    }catch(error){const message=`预设应用失败：${error.message||error}`;$('#transitPresetStatus').textContent=message;toast(message);}
  }
  window.applyTransitPresetFromUi=(preset)=>applyTransitPreset($('#transitLabelControl').dataset.lineKind,preset);

  function startBoundaryEdit(){finishBuildingTransform(true);if(!selected||!boundaryKinds.includes(selected.kind))return;boundaryEdit={kind:selected.kind,obj:selected.obj,points:selected.obj.points.map(p=>({...p})),dragIndex:null};$('#editBoundary').textContent='完成调整';$('#cancelBoundary').hidden=false;$('#toolStatus').textContent='拖动边界顶点向外延伸或向内缩减';renderSelection();}
  function finishBoundaryEdit(){if(!boundaryEdit){startBoundaryEdit();return;}const {kind,obj,points}=boundaryEdit;if((kind==='terrains'||buildingKinds.includes(kind))&&!validTerrainBoundary(points)){toast('请绘制至少三个不同顶点，形成有面积的边界');return;}obj.points=points.map(p=>({...p}));if(buildingKinds.includes(kind))delete obj.buildingPreset;boundaryEdit=null;$('#editBoundary').textContent='拖动顶点';$('#cancelBoundary').hidden=true;loadBuildingControls(obj);render();recordHistory();saveLocal(false);toast('边界已调整');}
  function cancelBoundaryEdit(){if(!boundaryEdit)return;boundaryEdit=null;$('#editBoundary').textContent='拖动顶点';$('#cancelBoundary').hidden=true;renderSelection();$('#toolStatus').textContent='选择：单击对象进行编辑，拖动空白处平移';}

  function beginLabelDrag(node,e){if(e.button!==0)return false;const obj=findObject(node.dataset.labelKind,node.dataset.labelId);if(!obj)return false;const onLine=obj.labelShape==='line';labelDrag={node,obj,pointerId:e.pointerId,start:toMap(e),offsetX:onLine&&!obj.labelOffsetManual?0:obj.labelOffsetX||0,offsetY:onLine&&!obj.labelOffsetManual?0:obj.labelOffsetY||0,baseX:+node.dataset.labelBaseX,baseY:+node.dataset.labelBaseY,moved:false,isGroup:node.tagName.toLowerCase()==='g'};viewport.setPointerCapture?.(e.pointerId);e.preventDefault();return true;}
  function moveLabel(e){const p=toMap(e),dx=p.x-labelDrag.start.x,dy=p.y-labelDrag.start.y,x=labelDrag.offsetX+dx,y=labelDrag.offsetY+dy;labelDrag.obj.labelOffsetX=x;labelDrag.obj.labelOffsetY=y;labelDrag.obj.labelOffsetManual=true;labelDrag.moved=labelDrag.moved||Math.abs(dx)>1||Math.abs(dy)>1;if(labelDrag.isGroup)labelDrag.node.setAttribute('transform',`translate(${labelDrag.baseX+x} ${labelDrag.baseY+y})`);else{labelDrag.node.setAttribute('x',labelDrag.baseX+x);labelDrag.node.setAttribute('y',labelDrag.baseY+y);}}
  function finishLabelDrag(){if(!labelDrag)return;const moved=labelDrag.moved;labelDrag=null;if(moved){renderSelection();recordHistory();saveLocal(false);suppressClick=true;setTimeout(()=>suppressClick=false,0);}}

  function startExtension(side) {
    const item=selected;if(!item||!['roads','buses','metros','railways'].includes(item.kind))return;
    const {kind,obj}=item,atStart=side==='start',endpoint=atStart?obj.points[0]:obj.points.at(-1),toolName=kind==='roads'?'road':kind==='buses'?'bus':kind==='railways'?'railway':'metro';if(!endpoint)return;
    let anchor=null;if(kind==='buses'){const level=Number.isFinite(endpoint.level)?endpoint.level:null;anchor=snapToRoad(endpoint,level);if(!anchor){toast('线路端点已不在现有道路上，无法继续延长');return;}}
    if(toolName==='road'){$('#roadDrawType').value=roadDrawType='normal';}setTool(toolName);extension={kind,obj,side};
    if(kind==='buses'){setDrawLevel(anchor.level);draft={points:[{x:anchor.x,y:anchor.y,level:anchor.level}],anchor};}
    else{const segmentIndex=atStart?0:Math.max(0,obj.points.length-2);setDrawMode(segmentMode(obj,segmentIndex));setDrawLevel(segmentLevel(obj,segmentIndex));draft={points:[{x:endpoint.x,y:endpoint.y}],segmentModes:[],segmentLevels:[]};}
    loadInspector(obj);$('#toolStatus').textContent=`${toolName==='road'?'道路':toolName==='bus'?'公交':'地铁'}：正在从${atStart?'起点':'终点'}延长，右键完成`;previewDraft(draft.points[0]);
  }

  function applyExtension() {
    const {kind,obj,side}=extension,prepend=side==='start',hasSegments=kind!=='buses',existingModes=hasSegments?obj.points.slice(0,-1).map((_,i)=>segmentMode(obj,i)):[],existingLevels=hasSegments?obj.points.slice(0,-1).map((_,i)=>segmentLevel(obj,i)):[],addedPoints=prepend?[...draft.points].reverse():draft.points;
    obj.points=prepend?[...addedPoints,...obj.points.slice(1)]:[...obj.points,...addedPoints.slice(1)];
    if(hasSegments){const modes=prepend?[...(draft.segmentModes||[])].reverse():draft.segmentModes||[],levels=prepend?[...(draft.segmentLevels||[])].reverse():draft.segmentLevels||[];obj.segmentModes=prepend?[...modes,...existingModes]:[...existingModes,...modes];obj.segmentLevels=prepend?[...levels,...existingLevels]:[...existingLevels,...levels];invalidateNetwork(kind);}
    const completed={kind,obj};extension=null;draft=null;cancelPreviewFrame();preview.replaceChildren();selected=completed;setDrawLevel(drawLevel);render();loadInspector(obj);recordHistory();saveLocal(false);toast('线路已延长');
  }

  function startReroute(side){const item=selected;if(!item||!['roads','buses','metros','railways'].includes(item.kind))return;const toolName=item.kind==='roads'?'road':item.kind==='buses'?'bus':item.kind==='railways'?'railway':'metro';if(toolName==='road'){$('#roadDrawType').value=roadDrawType='normal';}setTool(toolName);reroute={kind:item.kind,obj:item.obj,side,stage:side==='middle'?'pick-first':'pick'};selected=item;loadInspector(item.obj);renderSelection();$('#toolStatus').textContent=side==='middle'?`点击原${toolName==='road'?'道路':'线路'}上的修改起始点`:`点击原${toolName==='road'?'道路':'线路'}上的截断点，随后重画${side==='start'?'起点':'终点'}一侧`;}
  function retainedAtCut(kind,obj,snap,point,side){const i=snap.segment,a=obj.points[i],b=obj.points[i+1],atA=Math.hypot(point.x-a.x,point.y-a.y)<.1,atB=Math.hypot(point.x-b.x,point.y-b.y)<.1,hasSegments=kind!=='buses',modes=hasSegments?obj.points.slice(0,-1).map((_,index)=>segmentMode(obj,index)):[],levels=hasSegments?obj.points.slice(0,-1).map((_,index)=>segmentLevel(obj,index)):[];if(side==='end'){if(atA)return{points:obj.points.slice(0,i+1),modes:modes.slice(0,i),levels:levels.slice(0,i)};if(atB)return{points:obj.points.slice(0,i+2),modes:modes.slice(0,i+1),levels:levels.slice(0,i+1)};return{points:[...obj.points.slice(0,i+1),point],modes:[...modes.slice(0,i),modes[i]],levels:[...levels.slice(0,i),levels[i]]};}if(atA)return{points:obj.points.slice(i),modes:modes.slice(i),levels:levels.slice(i)};if(atB)return{points:obj.points.slice(i+1),modes:modes.slice(i+1),levels:levels.slice(i+1)};return{points:[point,...obj.points.slice(i+1)],modes:[modes[i],...modes.slice(i+1)],levels:[levels[i],...levels.slice(i+1)]};}
  function rerouteSnapAt(p){const {kind,obj}=reroute,snap=snapToLine(p,obj),threshold=view.w/svg.getBoundingClientRect().width*20;if(!snap||snap.distance>threshold){toast('请点击需要修改的原道路或线路');return null;}const sourcePoint=obj.points[snap.segment],nextPoint=obj.points[snap.segment+1],point={x:snap.x,y:snap.y};if(kind==='buses'){const level=Number.isFinite(sourcePoint?.level)?sourcePoint.level:nextPoint?.level;const anchor=snapToRoad(point,Number.isFinite(level)?level:null);if(!anchor){toast('该位置已不在现有道路上，无法从此处改线');return null;}point.x=anchor.x;point.y=anchor.y;point.level=anchor.level;return{snap,point,anchor,order:snap.segment+snap.t};}return{snap,point,anchor:null,order:snap.segment+snap.t};}
  function beginRerouteDrawing(startData){const {kind,obj,side}=reroute,point=startData.point;if(kind==='buses'){setDrawLevel(startData.anchor.level);draft={points:[{...point}],anchor:startData.anchor};}else{setDrawMode(segmentMode(obj,startData.snap.segment));setDrawLevel(segmentLevel(obj,startData.snap.segment));draft={points:[{...point}],segmentModes:[],segmentLevels:[]};}reroute.stage='draw';$('#toolStatus').textContent=side==='middle'?'绘制新的中间路线，左键点击原路线锁定回接点，再右键完成；Esc 取消':`正在重画${side==='start'?'起点一侧':'终点一侧'}，右键完成，Esc 取消`;previewDraft(point);}
  function pickReroutePoint(p){const dataAtPoint=rerouteSnapAt(p);if(!dataAtPoint)return;const {kind,obj,side}=reroute;if(side==='middle'){reroute.firstCut=dataAtPoint;reroute.cutPoints=[dataAtPoint.point];beginRerouteDrawing(dataAtPoint);return;}reroute.retained=retainedAtCut(kind,obj,dataAtPoint.snap,dataAtPoint.point,side);reroute.cutPoints=[dataAtPoint.point];reroute.cutPoint=dataAtPoint.point;beginRerouteDrawing(dataAtPoint);}
  function middleRetainedConflict(candidate){if(!['metros','railways'].includes(reroute.kind))return null;const newLine={points:candidate.points,segmentModes:candidate.segmentModes,segmentLevels:candidate.segmentLevels},retainedParts=[reroute.retainedStart,reroute.retainedEnd].filter(Boolean),cuts=reroute.cutPoints||[];for(const added of roadRoutingSegments(newLine))for(const part of retainedParts){const retained={points:part.points,segmentModes:part.modes,segmentLevels:part.levels};for(const existing of roadRoutingSegments(retained)){if(added.level!==existing.level)continue;const hit=geometryConflict(added,existing);if(!hit)continue;const atCut=cuts.some(cut=>Math.hypot(hit.x-cut.x,hit.y-cut.y)<2),station=reroute.kind==='metros'?isStationPoint(hit,'stations'):isStationPoint(hit,'railStations');if(!atCut&&!station)return `修改后的${reroute.kind==='metros'?'地铁':'铁路'}与保留线路在同层发生交叉`;}}return null;}
  function renderFixedDraftPreview(){preview.replaceChildren();if(!draft)return;if(tool==='bus')preview.append(el('polyline',{class:'preview',points:pointString(draft.points)}));else preview.append(el('path',{class:'preview',d:geometryPath(draft.points,draft)}));draft.points.forEach(p=>preview.append(el('circle',{class:'node',cx:p.x,cy:p.y,r:5})));}
  function tryFinishMiddleReroute(p){if(reroute?.side!=='middle'||reroute.stage!=='draw')return false;const snap=snapToLine(p,reroute.obj),threshold=view.w/svg.getBoundingClientRect().width*20;if(!snap||snap.distance>threshold)return false;const returnCut=rerouteSnapAt(p);if(!returnCut)return true;const first=reroute.firstCut;if(Math.abs(returnCut.order-first.order)<.001){toast('请在原路线的其他位置完成回接');return true;}const [low,high]=[first,returnCut].sort((a,b)=>a.order-b.order);reroute.retainedStart=retainedAtCut(reroute.kind,reroute.obj,low.snap,low.point,'end');reroute.retainedEnd=retainedAtCut(reroute.kind,reroute.obj,high.snap,high.point,'start');reroute.cutPoints=[low.point,high.point];reroute.reverseMiddle=first.order>returnCut.order;let candidate;if(reroute.kind==='buses'){const route=routeAlongRoads(draft.anchor,returnCut.anchor);if(!route){toast('当前公交路线无法沿道路回接原线路');return true;}candidate={...draft,points:[...draft.points,...route.slice(1)],anchor:returnCut.anchor};}else{const kind=reroute.kind==='metros'?'metro':reroute.kind==='railways'?'railway':'road',conflict=validateNewSegment(kind,returnCut.point);if(conflict){toast(conflict);return true;}candidate={...draft,points:[...draft.points,{...returnCut.point}],segmentModes:[...(draft.segmentModes||[]),drawMode],segmentLevels:[...(draft.segmentLevels||[]),drawLevel]};}const retainedConflict=middleRetainedConflict(candidate);if(retainedConflict){toast(retainedConflict);return true;}draft=candidate;reroute.stage='ready';cancelPreviewFrame();renderFixedDraftPreview();$('#toolStatus').textContent='已回接原路线，单击右键完成绘制；Esc 取消';return true;}
  function applyReroute(){const {kind,obj,side}=reroute,hasSegments=kind!=='buses';if(side==='middle'){const middlePoints=reroute.reverseMiddle?[...draft.points].reverse():draft.points,middleModes=reroute.reverseMiddle?[...(draft.segmentModes||[])].reverse():draft.segmentModes||[],middleLevels=reroute.reverseMiddle?[...(draft.segmentLevels||[])].reverse():draft.segmentLevels||[];obj.points=[...reroute.retainedStart.points,...middlePoints.slice(1),...reroute.retainedEnd.points.slice(1)];if(hasSegments){obj.segmentModes=[...reroute.retainedStart.modes,...middleModes,...reroute.retainedEnd.modes];obj.segmentLevels=[...reroute.retainedStart.levels,...middleLevels,...reroute.retainedEnd.levels];invalidateNetwork(kind);}}else{const retained=reroute.retained,prepend=side==='start',addedPoints=prepend?[...draft.points].reverse():draft.points;obj.points=prepend?[...addedPoints,...retained.points.slice(1)]:[...retained.points,...addedPoints.slice(1)];if(hasSegments){const modes=prepend?[...(draft.segmentModes||[])].reverse():draft.segmentModes||[],levels=prepend?[...(draft.segmentLevels||[])].reverse():draft.segmentLevels||[];obj.segmentModes=prepend?[...modes,...retained.modes]:[...retained.modes,...modes];obj.segmentLevels=prepend?[...levels,...retained.levels]:[...retained.levels,...levels];invalidateNetwork(kind);}}const completed={kind,obj};reroute=null;draft=null;cancelPreviewFrame();preview.replaceChildren();selected=completed;setDrawLevel(drawLevel);render();loadInspector(obj);recordHistory();saveLocal(false);toast('线路修改已完成');}
  function finishDraft() {
    if(buildingTools.includes(tool)){
      if($('#buildingShape').value!=='custom'){buildingPreviewPoint=null;cancelPreviewFrame();preview.replaceChildren();return;}
      if(!draft)return;
      if(!validTerrainBoundary(draft.points)){toast('请绘制至少三个不同顶点，形成有面积的建筑边界');return;}
      commitBuilding(draft.points);return;
    }
    if(tool==='terrain'){
      if(!draft)return;
      if(!validTerrainBoundary(draft.points)){toast('请绘制至少三个不同顶点，形成有面积的山地边界');return;}
      const obj={id:ids(),points:draft.points,displayLevel:defaultObjectLevel('terrains'),...naturalStyle(false)};
      draft=null;cancelPreviewFrame();preview.replaceChildren();
      commitNaturalObject('terrains',obj,'山地地形已添加');
      return;
    }
    const polygon=['building','area'].includes(tool),minimum=polygon?3:2;if(reroute?.side==='middle'){if(reroute.stage==='draw'){toast('请先点击原路线上的回接位置；按 Esc 可取消');return;}if(reroute.stage==='ready'){applyReroute();return;}}if(!draft||draft.points.length<minimum){const wasEditing=!!extension||!!reroute;draft=null;extension=null;reroute=null;cancelPreviewFrame();preview.replaceChildren();if(wasEditing)setDrawLevel(drawLevel);return;}if(reroute?.stage==='draw'){applyReroute();return;}if(extension){applyExtension();return;}
    const type=tool==='road'?'roads':tool==='bus'?'buses':tool==='metro'?'metros':tool==='railway'?'railways':tool==='building'?'buildings':'areas';
    let obj;if(polygon)obj={id:ids(),points:draft.points,displayLevel:defaultObjectLevel(type),...defaults[tool],color:$('#objectColor').value};else obj={id:ids(),points:draft.points,segmentModes:draft.segmentModes||[],segmentLevels:['road','metro','railway'].includes(tool)?(draft.segmentLevels||[]):undefined,...defaults[tool],color:$('#objectColor').value,width:+$('#objectWidth').value,lineStyle:$('#lineStyle').value,...(tool==='road'?{roadClass:$('#roadClass').value,labelPosition:$('#roadLabelPosition').value}:{})};
    if(['bus','metro','railway'].includes(tool))obj.labelColor=obj.color;
    data[type].push(obj);if(['roads','metros','railways'].includes(type))invalidateNetwork(type);draft=null;cancelPreviewFrame();preview.replaceChildren();
    if(tool==='road'||polygon){const label=tool==='road'?'道路名称':tool==='building'?'建筑名称':'区域名称',name=window.prompt(`请输入${label}（也可稍后修改）`,'');if(name!==null)obj.name=name.trim();}
    selectObject(type,obj.id);render();loadInspector(obj);recordHistory();saveLocal(false);toast(polygon?'区域对象已添加':tool==='road'?'道路已添加；层级变化段将作为匝道连接':'线路已添加');
  }
  function addDraftPoint(point) { if(!draft)draft={points:[point],segmentModes:[],segmentLevels:[]};else{draft.points.push(point);draft.segmentModes.push(drawMode);if(['road','metro','railway'].includes(tool))draft.segmentLevels.push(drawLevel);} }
  function previewDraft(pointer) { preview.replaceChildren(); if (!draft) return; let pts=[...draft.points,pointer],modes=[...(draft.segmentModes||[]),drawMode];if(polygonTools.includes(tool)){preview.append(el('polygon',{class:'preview',points:pointString(pts)}));}else if(tool==='bus'){const snap=snapToRoad(pointer,drawLevel),route=snap&&routeAlongRoads(draft.anchor,snap);pts=route?[...draft.points,...route.slice(1)]:draft.points;preview.append(el('polyline',{class:'preview',points:pointString(pts)}));}else preview.append(el('path',{class:'preview',d:geometryPath(pts,{segmentModes:modes})}));draft.points.forEach(p=>preview.append(el('circle',{class:'node',cx:p.x,cy:p.y,r:5}))); }
  function cancelPreviewFrame(){if(previewFrame)cancelAnimationFrame(previewFrame);previewFrame=0;pendingPreviewPosition=null;}
  function scheduleDraftPreview(clientX,clientY){pendingPreviewPosition={clientX,clientY};if(previewFrame)return;previewFrame=requestAnimationFrame(()=>{previewFrame=0;const position=pendingPreviewPosition;pendingPreviewPosition=null;if(draft&&position)previewDraft(toMap(position));});}
  function naturalStyle(water){
    return {name:$('#objectName').value.trim(),color:$('#objectColor').value,
      ...(water?{width:+$('#waterWidth').value}:{terrainType:$('#terrainType').value})};
  }
  function validTerrainBoundary(points){
    return points.length>=3&&new Set(points.map(p=>`${p.x},${p.y}`)).size>=3&&Math.abs(terrainArea(points))>=1;
  }
  function beginNaturalObject(){
    if(!selected)return;
    selected=null;$('#objectName').value='';$('#applyStyle').disabled=true;renderSelection();
  }
  function commitNaturalObject(kind,obj,message){
    data[kind].push(obj);$('[data-layer="'+kind+'"]').checked=true;
    selectObject(kind,obj.id);render();recordHistory();saveLocal(false);toast(message);
  }
  function renderWaterDraft(){
    preview.replaceChildren();
    if(waterDraft?.strokes.length)preview.append(waterShape({...naturalStyle(true),strokes:waterDraft.strokes}));
  }
  function beginWaterStroke(e){
    if(waterDraft?.pointerId!=null)return;
    if(!waterDraft){beginNaturalObject();waterDraft={strokes:[],pointerId:null};}
    waterDraft.pointerId=e.pointerId;waterDraft.strokes.push([toMap(e)]);
    viewport.setPointerCapture(e.pointerId);e.preventDefault();renderWaterDraft();
  }
  function addWaterPoint(e,final=false){
    const stroke=waterDraft.strokes.at(-1),p=toMap(e),last=stroke.at(-1),
      threshold=final?1:Math.max(1,Math.min(+$('#waterWidth').value/5,view.w/INITIAL_VIEW.w*3));
    if(Math.hypot(p.x-last.x,p.y-last.y)>=threshold)stroke.push(p);
  }
  function moveWaterStroke(e){
    if(e.pointerId!==waterDraft.pointerId)return;
    addWaterPoint(e);
    if(!previewFrame)previewFrame=requestAnimationFrame(()=>{previewFrame=0;renderWaterDraft();});
  }
  function stopWaterStroke(e,cancel=false){
    if(waterDraft?.pointerId==null||e&&e.pointerId!==waterDraft.pointerId)return;
    if(cancel)waterDraft.strokes.pop();else if(e)addWaterPoint(e,true);
    const id=waterDraft.pointerId;waterDraft.pointerId=null;
    if(viewport.hasPointerCapture(id))viewport.releasePointerCapture(id);
    if(!waterDraft.strokes.length)waterDraft=null;
    cancelPreviewFrame();renderWaterDraft();
  }
  function clearWaterDraft(){
    finishBuildingTransform(true);
    if(!waterDraft)return;
    stopWaterStroke(null,true);waterDraft=null;cancelPreviewFrame();preview.replaceChildren();
  }
  function finishWaterDraft(){
    if(waterDraft?.pointerId!=null)return;
    if(!waterDraft?.strokes.length){toast('请先按住左键涂绘水体');return;}
    const obj={id:ids(),strokes:waterDraft.strokes,displayLevel:defaultObjectLevel('waters'),...naturalStyle(true)};
    clearWaterDraft();commitNaturalObject('waters',obj,'水体已添加');
  }
  const pointKey=(p,level=p.level??'')=>`${level}:${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  function isBusRestricted(road,segmentIndex,t){
    const order=segmentIndex+t;
    return (road.busRestrictedSections||[]).some(section=>{
      const start=section.start.segmentIndex+section.start.t,end=section.end.segmentIndex+section.end.t;
      return order>start+.0001&&order<end-.0001;
    });
  }
  function busCanUseRoad(road){return !(road.roadClass==='expressway'&&road.expresswayRole!=='service');}
  function snapToRoad(p, preferredLevel=null, excludedRoad=null) { let best=null;const threshold=view.w/svg.getBoundingClientRect().width*20,network=getRoadNetwork(),segments=querySpatial(network,p.x-threshold,p.y-threshold,p.x+threshold,p.y+threshold,preferredLevel);segments.forEach(segment=>{if(segment.road===excludedRoad||!busCanUseRoad(segment.road))return;const {a,b}=segment,dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;if(!len2)return;const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len2)),x=a.x+t*dx,y=a.y+t*dy,distance=Math.hypot(p.x-x,p.y-y);if(distance>threshold||isBusRestricted(segment.road,segment.index,t))return;if(!best||distance<best.distance)best={road:segment.road,segment:segment.index,sourceIndex:segment.sourceIndex,level:segment.level,t,x,y,distance};});return best&&best.distance<=threshold?best:null; }
  function snapToLine(p, line, preferredLevel = null) { let best=null; const test=(a,b,segment,segmentT=0,segmentSpan=1)=>{const dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;if(!len2)return;const localT=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len2)),x=a.x+localT*dx,y=a.y+localT*dy,distance=Math.hypot(p.x-x,p.y-y),t=segmentT+localT*segmentSpan;if(!best||distance<best.distance)best={x,y,segment,t,distance};}; for(let i=0;i<line.points.length-1;i++){if(preferredLevel!==null&&segmentLevel(line,i)!==preferredLevel)continue;if(segmentMode(line,i)==='curve'){let a=curvePoint(line.points,i,0);for(let step=1;step<=16;step++){const b=curvePoint(line.points,i,step/16);test(a,b,i,(step-1)/16,1/16);a=b;}}else test(line.points[i],line.points[i+1],i);}return best; }
  function expresswayGrade(road){
    const grade=road.roadClass||'primary';
    return !road.expresswayRole&&['expressway','primary','secondary'].includes(grade)?grade:null;
  }
  function restrictedRoadEdge(segment,from,to){
    const low=segment.index+Math.min(from,to),high=segment.index+Math.max(from,to);
    return (segment.road.busRestrictedSections||[]).some(({start,end})=>high>start.segmentIndex+start.t+.0001&&low<end.segmentIndex+end.t-.0001);
  }
  function pointOnRoutingSegment(segment,t){return{x:segment.a.x+(segment.b.x-segment.a.x)*t,y:segment.a.y+(segment.b.y-segment.a.y)*t};}
  function expresswayAnchorAt(point,target=null){
    if(!visible('roads'))return null;
    const threshold=Math.max(4,view.w/Math.max(1,svg.getBoundingClientRect().width)*20);
    const segments=querySpatial(getRoadNetwork(),point.x-threshold,point.y-threshold,point.x+threshold,point.y+threshold,target?.level??null);
    let best=null;
    for(const segment of segments){
      if(!lineVisible('roads',segment.road)||!levelVisible(segment.level)||target?.kind==='roads'&&target.id!==segment.road.id)continue;
      const {a,b}=segment,dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;if(!len2)continue;
      const t=clamp(((point.x-a.x)*dx+(point.y-a.y)*dy)/len2,0,1),p=pointOnRoutingSegment(segment,t),distance=Math.hypot(point.x-p.x,point.y-p.y);
      if(distance<=threshold&&(!best||distance<best.distance))best={...p,road:segment.road,segment:segment.index,t,distance};
    }
    return best;
  }
  function expresswayGeometry(first,last){
    const grade=expresswayGrade(first.road);
    if(!grade||expresswayGrade(last.road)!==grade)return null;
    const route=routeAlongRoads(first,last,grade);if(!route)return null;
    const points=[],parts=[];
    let length=0;
    for(const {segment,from,to} of route.steps){
      if(!segment||Math.abs(to-from)<.00001)continue;
      const road=segment.road,start={segmentIndex:segment.index,t:from},end={segmentIndex:segment.index,t:to};
      const a=pointOnRoutingSegment(segment,from),b=pointOnRoutingSegment(segment,to);
      length+=Math.hypot(b.x-a.x,b.y-a.y);
      if(!points.length)points.push(a);
      let part=parts.at(-1);
      if(!part||part.road!==road||Math.abs(part.end.segmentIndex+part.end.t-start.segmentIndex-start.t)>.0001){
        const width=Number(road.width)>0?Number(road.width):roadClassStyles[grade].width;
        part={road,start,end,first:points.length-1,segmentLevels:[],width,serviceWidth:Math.max(2,Math.min(4,width*.2))};parts.push(part);
      }
      part.end=end;part.segmentLevels.push(segment.level);points.push(b);part.last=points.length-1;
    }
    if(length<8)return null;
    const offsets=[];
    for(const part of parts){
      const offset=part.width/2+part.serviceWidth/2+1.5;
      for(let index=part.first;index<=part.last;index++)offsets[index]=Math.max(offsets[index]||0,offset);
    }
    const sides=[-1,1].map(side=>offsetRoadPoints(points,offsets.map(offset=>offset*side)));
    return parts.map(part=>({...part,points:points.slice(part.first,part.last+1),sides:sides.map(side=>side.slice(part.first,part.last+1))}));
  }
  function createExpresswaySection(parts){
    for(const {road,start,end,width,points,segmentLevels,sides,serviceWidth} of parts){
      const main={id:ids(),name:road.name?road.name+'快速路':'',color:roadClassStyles.expressway.color,width,roadClass:'expressway',expresswayRole:'main',expresswaySourceRoadId:road.id,points,segmentLevels};
      const ordered=start.segmentIndex+start.t<=end.segmentIndex+end.t?{start,end}:{start:end,end:start};
      road.busRestrictedSections=[...(road.busRestrictedSections||[]),{...ordered,mainId:main.id}];
      const serviceRoads=sides.map((side,index)=>({id:ids(),name:road.name?road.name+'辅路':'',color:roadClassStyles.secondary.color,width:serviceWidth,roadClass:'secondary',expresswayRole:'service',expresswayFor:main.id,expresswaySourceRoadId:road.id,expresswaySide:index?1:-1,labelPosition:road.labelPosition||'inside',points:side,segmentLevels:segmentLevels.map(()=>0)}));
      data.roads.push(main,...serviceRoads);
    }
    invalidateNetwork('roads');render();recordHistory();saveLocal(false);
    toast('已沿所选道路生成快速路和两侧地面辅路');
  }
  const expresswayHint='快速路区间：沿同等级道路连续点击，右键完成；Esc 取消';
  function clearExpresswayPreview(){
    expresswayPointerPoint=null;
    if(expresswayPreviewFrame)cancelAnimationFrame(expresswayPreviewFrame);
    expresswayPreviewFrame=0;preview.replaceChildren();
  }
  function cancelExpresswayDraft(){
    if(expresswayDraft||expresswayPreviewFrame)clearExpresswayPreview();
    expresswayDraft=null;
    $('#expresswayDrawStatus').textContent='在相连的同等级道路上连续点击；小路不可用。右键完成。';
    if(tool==='road'&&roadDrawType==='expressway')$('#toolStatus').textContent=expresswayHint;
  }
  function expresswayRange(part){
    const a=part.start.segmentIndex+part.start.t,b=part.end.segmentIndex+part.end.t;
    return {low:Math.min(a,b),high:Math.max(a,b)};
  }
  function expresswayPartsOverlap(existing,candidate){
    return candidate.some(part=>existing.some(item=>{
      if(item.road!==part.road)return false;
      const a=expresswayRange(item),b=expresswayRange(part);
      return Math.min(a.high,b.high)-Math.max(a.low,b.low)>.0001;
    }));
  }
  function appendExpresswayParts(existing,added){
    const result=[...existing.map(part=>({...part,points:[...part.points],segmentLevels:[...part.segmentLevels],sides:part.sides.map(side=>[...side])}))];
    for(const part of added){
      const last=result.at(-1),contiguous=last&&last.road===part.road&&Math.hypot(last.points.at(-1).x-part.points[0].x,last.points.at(-1).y-part.points[0].y)<.1;
      if(!contiguous){result.push(part);continue;}
      last.points.push(...part.points.slice(1));last.segmentLevels.push(...part.segmentLevels);last.end=part.end;
      part.sides.forEach((side,index)=>last.sides[index].push(...side.slice(1)));last.last=last.points.length-1;
    }
    return result;
  }
  function finishExpresswayDraft(){
    if(!expresswayDraft?.parts.length){cancelExpresswayDraft();toast('请先沿道路至少绘制一段快速路');return;}
    const parts=expresswayDraft.parts;clearExpresswayPreview();expresswayDraft=null;
    createExpresswaySection(parts);
    $('#expresswayDrawStatus').textContent='快速路已创建；可继续绘制下一条';
  }
  function handleExpresswayClick(point,target){
    const anchor=expresswayAnchorAt(point,target);
    if(!anchor){toast('请点击已有的道路');return;}
    if(!expresswayGrade(anchor.road)){toast(anchor.road.roadClass==='local'?'小路不能绘制快速路':'请在原有道路上选点，不能从已生成的主线或辅路再升级');return;}
    if(isBusRestricted(anchor.road,anchor.segment,anchor.t)){toast('该处已升级为快速路，请选择尚未升级的路段');return;}
    if(!expresswayDraft){
      expresswayDraft={start:anchor,last:anchor,parts:[]};
      $('#expresswayDrawStatus').textContent='起点已选；继续在相连的同等级道路上点击转弯点和终点，右键完成。';
      $('#toolStatus').textContent=expresswayHint;renderExpresswayPreview(point,target);return;
    }
    if(expresswayGrade(anchor.road)!==expresswayGrade(expresswayDraft.start.road)){toast('快速路只能沿同一等级的道路连续绘制');return;}
    const parts=expresswayGeometry(expresswayDraft.last,anchor);
    if(!parts){toast('未找到可升级的连续区间：请检查路口连接，或将终点选远一些');return;}
    if(expresswayPartsOverlap(expresswayDraft.parts,parts)){toast('这段道路已在当前快速路草稿中，请继续向前绘制或右键完成');return;}
    expresswayDraft.parts=appendExpresswayParts(expresswayDraft.parts,parts);expresswayDraft.last=anchor;
    const count=expresswayDraft.parts.length;
    $('#expresswayDrawStatus').textContent=`已绘制 ${count} 段原道路；可继续沿相连的同等级道路绘制，右键完成。`;
    $('#toolStatus').textContent=`快速路：已绘制 ${count} 段，继续左键添加；右键完成`;
    renderExpresswayPreview(point,target);
  }
  function renderExpresswayPreview(point,target){
    if(!expresswayDraft)return;
    const anchor=expresswayAnchorAt(point,target);
    let parts=[];
    if(anchor&&expresswayGrade(anchor.road)===expresswayGrade(expresswayDraft.start.road)&&!isBusRestricted(anchor.road,anchor.segment,anchor.t)){
      const candidate=expresswayGeometry(expresswayDraft.last,anchor);
      if(candidate&&!expresswayPartsOverlap(expresswayDraft.parts,candidate))parts=candidate;
    }
    const allParts=[...expresswayDraft.parts,...parts];
    const group=el('g',{class:'expressway-draft-preview'});
    for(const part of allParts){
      group.append(el('polyline',{class:'expressway-preview-line expressway-preview-main',points:pointString(part.points),stroke:roadClassStyles.expressway.color,'stroke-width':Math.max(3,Math.min(6,part.width*.32))}));
      for(const side of part.sides)group.append(el('polyline',{class:'expressway-preview-line expressway-preview-service',points:pointString(side),stroke:roadClassStyles.secondary.color,'stroke-width':part.serviceWidth}));
    }
    group.append(el('circle',{class:'node',cx:expresswayDraft.start.x,cy:expresswayDraft.start.y,r:4}));
    if(parts.length)group.append(el('circle',{class:'node',cx:anchor.x,cy:anchor.y,r:4}));
    preview.replaceChildren(group);
  }
  function scheduleExpresswayPreview(point,target){
    expresswayPointerPoint={point,target};if(expresswayPreviewFrame)return;
    expresswayPreviewFrame=requestAnimationFrame(()=>{expresswayPreviewFrame=0;if(expresswayPointerPoint)renderExpresswayPreview(expresswayPointerPoint.point,expresswayPointerPoint.target);});
  }
  function inclusiveCrossing(a,b,c,d){const rx=b.x-a.x,ry=b.y-a.y,sx=d.x-c.x,sy=d.y-c.y,den=rx*sy-ry*sx;if(Math.abs(den)<.001)return null;const qx=c.x-a.x,qy=c.y-a.y,t=(qx*sy-qy*sx)/den,u=(qx*ry-qy*rx)/den;return t>=-.001&&t<=1.001&&u>=-.001&&u<=1.001?{x:a.x+t*rx,y:a.y+t*ry}:null;}
  function pointSegmentDistance(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy,t=len2?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len2)):0;return Math.hypot(p.x-(a.x+t*dx),p.y-(a.y+t*dy));}
  function geometryConflict(a,b){const crossing=inclusiveCrossing(a.a,a.b,b.a,b.b);if(crossing)return crossing;const checks=[{p:a.a,d:pointSegmentDistance(a.a,b.a,b.b)},{p:a.b,d:pointSegmentDistance(a.b,b.a,b.b)},{p:b.a,d:pointSegmentDistance(b.a,a.a,a.b)},{p:b.b,d:pointSegmentDistance(b.b,a.a,a.b)}].sort((x,y)=>x.d-y.d);return checks[0].d<1.5?checks[0].p:null;}
  function isStationPoint(p,kind='stations'){return data[kind].some(station=>Math.hypot(station.x-p.x,station.y-p.y)<8);}
  function validateNewSegment(kind,point){
    if(!draft||!draft.points.length)return null;
    const tempIndex=draft.points.length-1,temp={points:[...draft.points,point],segmentModes:[...(draft.segmentModes||[]),drawMode],segmentLevels:[...(draft.segmentLevels||[]),drawLevel]},candidates=roadRoutingSegments(temp).filter(segment=>segment.sourceIndex===tempIndex),settings={metro:{label:'地铁',against:[['roads','道路'],['railways','铁路'],['metros','地铁']]},railway:{label:'铁路',against:[['roads','道路'],['metros','地铁'],['railways','铁路']]},road:{label:'道路',against:[['metros','地铁'],['railways','铁路']]}},rule=settings[kind];
    if(!rule)return null;
    const networks={roads:getRoadNetwork(),metros:getMetroNetwork(),railways:getRailwayNetwork()};
    for(const [otherKind,label] of rule.against){const network=networks[otherKind],excluded=reroute?.kind===otherKind&&reroute.obj;for(const candidate of candidates)for(const existing of queryNearSegment(network,candidate,1.5,drawLevel)){if(existing.road===excluded)continue;const hit=geometryConflict(candidate,existing);if(!hit)continue;const transferAtStation=kind==='metro'&&otherKind==='metros'&&isStationPoint(hit,'stations'),railAtStation=kind==='railway'&&otherKind==='railways'&&isStationPoint(hit,'railStations'),extensionOrigin=extension?.kind===`${kind}s`&&existing.road===extension.obj&&Math.hypot(hit.x-draft.points[0].x,hit.y-draft.points[0].y)<2;if(transferAtStation||railAtStation||extensionOrigin)continue;return `层级 ${drawLevel>0?'+':''}${drawLevel} 的${rule.label}不能与同层${label}交叉`;}}
    if(reroute?.kind===`${kind}s`){const retainedParts=(reroute.side==='middle'?[reroute.retainedStart,reroute.retainedEnd]:[reroute.retained]).filter(Boolean),cuts=reroute.cutPoints||[];for(const part of retainedParts){const retained=buildSpatialNetwork([{points:part.points,segmentModes:part.modes,segmentLevels:part.levels}]);for(const candidate of candidates)for(const existing of queryNearSegment(retained,candidate,1.5,drawLevel)){const hit=geometryConflict(candidate,existing),station=hit&&(kind==='metros'?isStationPoint(hit,'stations'):kind==='railway'&&isStationPoint(hit,'railStations'));if(hit&&!cuts.some(cut=>Math.hypot(hit.x-cut.x,hit.y-cut.y)<2)&&!station)return `修改后的${rule.label}不能与保留部分在同层交叉`;}}}
    const earlier=roadRoutingSegments(temp).filter(segment=>segment.sourceIndex<tempIndex-1&&segment.level===drawLevel);for(const candidate of candidates)for(const existing of earlier){const hit=geometryConflict(candidate,existing),station=hit&&(kind==='metro'?isStationPoint(hit,'stations'):kind==='railway'&&isStationPoint(hit,'railStations'));if(hit&&!station)return `同一条${rule.label}不能在同层自相交`;}
    return null;
  }
  function buildRoadGraph(tolerance,grade=null) {
    // Fixed junctions are cached; the two route endpoints are attached per search.
    const network=getRoadNetwork(),stops=new Map(),nodes=new Map(),edges=new Map(),joins=[],stopSegments=new Map();
    const eligible=grade===null?busCanUseRoad:road=>expresswayGrade(road)===grade;
    const segmentKey=(road,index)=>`${road.id}:${index}`;
    const addStop=(segment,p)=>{const {a,b}=segment,dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy,t=len2?((p.x-a.x)*dx+(p.y-a.y)*dy)/len2:0,key=segmentKey(segment.road,segment.index);if(!stops.has(key)){stops.set(key,[]);stopSegments.set(key,segment);}stops.get(key).push({t,p:{x:p.x,y:p.y,level:segment.level}});};
    network.segments.filter(segment=>eligible(segment.road)).forEach(segment=>{addStop(segment,segment.a);addStop(segment,segment.b);});
    for(const road of data.roads.filter(eligible))for(const section of road.busRestrictedSections||[])for(const edge of [section.start,section.end]){
      const segment=network.routes.get(road.id)?.[edge.segmentIndex];if(!segment)continue;
      addStop({...segment,index:edge.segmentIndex},pointOnRoutingSegment(segment,edge.t));
    }
    data.roads.filter(eligible).forEach(road=>{const segments=network.routes.get(road.id)||[];segments.forEach((segment,index)=>{if(index&&segments[index-1].level!==segment.level&&Math.hypot(segments[index-1].b.x-segment.a.x,segments[index-1].b.y-segment.a.y)<.1)joins.push([{...segment.a,level:segments[index-1].level},{...segment.a,level:segment.level}]);});});
    roadCrossings().same.forEach(({a,b,hit})=>{if(!eligible(a.road)||!eligible(b.road))return;addStop(a,hit);addStop(b,hit);});
    for(const interchange of grade===null?data.interchanges:[]){
      const hub={x:interchange.x,y:interchange.y,level:`interchange:${interchange.id}`},seen=new Set();
      for(const arm of interchange.arms){
        const road=data.roads.find(item=>item.id===arm.roadId),route=road&&eligible(road)&&graphlessRoute(road,arm.sourceIndex,arm.level,interchange);
        if(!route||seen.has(route.key))continue;seen.add(route.key);
        const segment={...route.segment,index:route.index};
        addStop(segment,interchange);
        joins.push([{x:interchange.x,y:interchange.y,level:segment.level},{...hub}]);
      }
    }
    data.roads.filter(eligible).forEach(road=>road.points.forEach((p,pointIndex)=>{const levels=[...new Set([pointIndex>0?segmentLevel(road,pointIndex-1):null,pointIndex<road.points.length-1?segmentLevel(road,pointIndex):null].filter(v=>v!==null))];levels.forEach(level=>querySpatial(network,p.x-tolerance,p.y-tolerance,p.x+tolerance,p.y+tolerance,level).forEach(segment=>{if(segment.road===road||!eligible(segment.road))return;const {a,b}=segment,dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;if(!len2)return;const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len2)),x=a.x+t*dx,y=a.y+t*dy;if(Math.hypot(p.x-x,p.y-y)<=tolerance){addStop(segment,{x,y});joins.push([{x:p.x,y:p.y,level},{x,y,level}]);}}));}));
    const addNode=p=>{const key=pointKey(p);if(!nodes.has(key))nodes.set(key,{x:p.x,y:p.y,level:p.level});if(!edges.has(key))edges.set(key,[]);return key;};
    const connect=(a,b,segment,from,to)=>{const ak=addNode(a),bk=addNode(b);if(ak===bk)return;const cost=Math.hypot(a.x-b.x,a.y-b.y);edges.get(ak).push({key:bk,cost,segment,from,to});edges.get(bk).push({key:ak,cost,segment,from:to,to:from});};
    stops.forEach((list,key)=>{const unique=new Map();list.forEach(stop=>unique.set(pointKey(stop.p),stop));const sorted=[...unique.values()].sort((a,b)=>a.t-b.t),[roadId,index]=key.split(':'),road=data.roads.find(item=>item.id===roadId),segment=stopSegments.get(key);stops.set(key,sorted);for(let i=0;i<sorted.length-1;i++){const middle=(sorted[i].t+sorted[i+1].t)/2;if(!road||!isBusRestricted(road,Number(index),middle))connect(sorted[i].p,sorted[i+1].p,segment,sorted[i].t,sorted[i+1].t);}});joins.forEach(([a,b])=>connect(a,b));
    return {routes:network.routes,stops,nodes,edges};
  }

  function graphlessRoute(road,sourceIndex,level,interchange){
    const route=roadRoutingSegments(road);let closest=null;
    route.forEach((segment,index)=>{if(segment.sourceIndex!==sourceIndex||segment.level!==level)return;const distance=pointSegmentDistance(interchange,segment.a,segment.b);if(!closest||distance<closest.distance)closest={segment,index,distance};});
    return closest&&closest.distance<8?{...closest,key:`${road.id}:${closest.index}`}:null;
  }

  function getBusGraph(){const network=getRoadNetwork(),box=svg.getBoundingClientRect(),tolerance=Math.max(1,view.w/Math.max(1,box.width)*20),key=Math.round(tolerance*10)/10;if(!network.busGraphs.has(key)){if(network.busGraphs.size>=4)network.busGraphs.delete(network.busGraphs.keys().next().value);network.busGraphs.set(key,buildRoadGraph(tolerance));}return network.busGraphs.get(key);}
  function getExpresswayGraph(grade){
    const network=getRoadNetwork();
    if(!network.expresswayGraphs)network.expresswayGraphs=new Map();
    if(!network.expresswayGraphs.has(grade))network.expresswayGraphs.set(grade,buildRoadGraph(.05,grade));
    return network.expresswayGraphs.get(grade);
  }

  function routeAlongRoads(from,to,grade=null) {
    if(!from||!to)return null;
    const graph=grade===null?getBusGraph():getExpresswayGraph(grade),dynamicNodes=new Map(),dynamicEdges=new Map();
    const addDynamicNode=p=>{const key=pointKey(p);if(!graph.nodes.has(key)&&!dynamicNodes.has(key))dynamicNodes.set(key,{x:p.x,y:p.y,level:p.level});if(!dynamicEdges.has(key))dynamicEdges.set(key,[]);return key;};
    const connectDynamic=(a,b,segment,from,to)=>{const ak=addDynamicNode(a),bk=addDynamicNode(b);if(ak===bk)return;const cost=Math.hypot(a.x-b.x,a.y-b.y);dynamicEdges.get(ak).push({key:bk,cost,segment,from,to});dynamicEdges.get(bk).push({key:ak,cost,segment,from:to,to:from});};
    const attach=snap=>{const segment=graph.routes.get(snap.road.id)?.[snap.segment];if(!segment)return null;const p={x:snap.x,y:snap.y,level:segment.level},key=addDynamicNode(p),dx=segment.b.x-segment.a.x,dy=segment.b.y-segment.a.y,len2=dx*dx+dy*dy,t=len2?((p.x-segment.a.x)*dx+(p.y-segment.a.y)*dy)/len2:0,segmentId=`${snap.road.id}:${snap.segment}`,list=graph.stops.get(segmentId)||[];let previous=null,next=null;for(const stop of list){if(stop.t<=t)previous=stop;if(stop.t>=t&&!next)next=stop;}if(previous&&!restrictedRoadEdge({...segment,index:snap.segment},previous.t,t))connectDynamic(p,previous.p,{...segment,index:snap.segment},t,previous.t);if(next&&!restrictedRoadEdge({...segment,index:snap.segment},next.t,t))connectDynamic(p,next.p,{...segment,index:snap.segment},t,next.t);return {key,p,t,segmentId,segment:{...segment,index:snap.segment}};};
    const startStop=attach(from),endStop=attach(to);if(!startStop||!endStop)return null;if(startStop.segmentId===endStop.segmentId&&!restrictedRoadEdge(startStop.segment,startStop.t,endStop.t))connectDynamic(startStop.p,endStop.p,startStop.segment,startStop.t,endStop.t);
    const start=startStop.key,end=endStop.key,dist=new Map([[start,0]]),prev=new Map(),heap=[];
    const push=(key,cost)=>{heap.push({key,cost});let i=heap.length-1;while(i){const parent=(i-1)>>1;if(heap[parent].cost<=cost)break;heap[i]=heap[parent];i=parent;}heap[i]={key,cost};};
    const pop=()=>{if(!heap.length)return null;const first=heap[0],last=heap.pop();if(heap.length){let i=0;while(true){let child=i*2+1;if(child>=heap.length)break;if(child+1<heap.length&&heap[child+1].cost<heap[child].cost)child++;if(heap[child].cost>=last.cost)break;heap[i]=heap[child];i=child;}heap[i]=last;}return first;};
    push(start,0);while(heap.length){const current=pop();if(current.cost!==dist.get(current.key))continue;if(current.key===end)break;const neighbors=[...(graph.edges.get(current.key)||[]),...(dynamicEdges.get(current.key)||[])];for(const edge of neighbors){const next=current.cost+edge.cost;if(next<(dist.get(edge.key)??Infinity)){dist.set(edge.key,next);prev.set(edge.key,{key:current.key,edge});push(edge.key,next);}}}
    if(!dist.has(end))return null;
    const points=[],steps=[];
    for(let key=end;;){
      points.push(graph.nodes.get(key)||dynamicNodes.get(key));if(key===start)break;
      const previous=prev.get(key);steps.push(previous.edge);key=previous.key;
    }
    points.reverse();return grade===null?points:{points,steps:steps.reverse()};
  }
  function nextStationNumber(kind, lineId) {
    return (stationRowsByLine(kind).get(lineId)?.length || 0) + 1;
  }
  function createPointObject(kind, p, line=null, level=null) { const station=kind==='stations'||kind==='railStations';if(station&&!line){toast(kind==='stations'?'请点击既有地铁线来新增地铁站':'请点击既有铁路来新增火车站');return;} const snap=station?snapToLine(p,line,level):null; if(station&&!snap){toast('此处没有可附着的线路段');return;} if(snap)p={x:snap.x,y:snap.y}; const label=station?'站点名称':'地名或路名',name=window.prompt(`请输入${label}`,kind==='railStations'?'新城火车站':station?'新城站':'中央广场'); if (name === null) return; const d=station?(kind==='railStations'?defaults.railStation:defaults.station):defaults.label,number=station?nextStationNumber(kind,line.id):null; const obj={id:ids(),x:p.x,y:p.y,...d,color:station?(line.color||d.color):d.color,name:name.trim() || (station?'未命名站':'未命名'),...(snap?{level:segmentLevel(line,snap.segment),lineId:line.id,lineIds:[line.id],lineLevels:{[line.id]:segmentLevel(line,snap.segment)},lineNumbers:{[line.id]:number},stationNumber:number,segmentIndex:snap.segment}:{})}; data[kind].push(obj); render(); selectObject(kind,obj.id);recordHistory();saveLocal(false); }
  function hit(e) { const node=e.target.closest?.('[data-kind]'); return node ? {kind:node.dataset.kind,id:node.dataset.id,level:node.dataset.level===undefined?null:Number(node.dataset.level)} : null; }
  svg.addEventListener('click', e => { if (suppressClick||tool==='pan') return; const target=hit(e), p=toMap(e);
    if(boundaryEdit)return;
    if(buildingTools.includes(tool)&&$('#buildingShape').value!=='custom'){placeBuildingPreset(p);return;}
    if(tool==='transfer'){if(target?.kind==='stations')addTransferStation(target.id);else toast('请点击地铁站');return;}
    if(reroute?.stage?.startsWith('pick')){pickReroutePoint(p);return;}
    if(reroute?.side==='middle'&&reroute.stage==='ready'){toast('已确定回接位置，请单击右键完成绘制');return;}
    if(tryFinishMiddleReroute(p))return;
    if(tool==='interchange'){if(!interchangeDraft)beginInterchangeDraft(p);return;}
    if(tool==='roundabout'){if(!roundaboutDraft)beginRoundaboutDraft(p);return;}
    if (tool === 'select') { if (target) selectObject(target.kind,target.id); else { selected=null; renderSelection(); loadInspector(null); } return; }
    if (tool === 'eraser') { if (target) { if(target.kind==='transferLinks')removeTransferLink(target.id);else{data[target.kind]=data[target.kind].filter(o=>o.id!==target.id);if(target.kind==='stations')removeTransferLinksForStation(target.id);if(['roads','metros','railways'].includes(target.kind))invalidateNetwork(target.kind);if(target.kind==='roads')pruneInterchanges();if(target.kind==='interchanges')invalidateNetwork('roads');}selected=null;render();recordHistory();saveLocal(false);toast('对象已删除'); } return; }
    if (tool === 'station') return createPointObject('stations',p,target?.kind==='metros'?findObject('metros',target.id):null,target?.level??null); if(tool==='railStation')return createPointObject('railStations',p,target?.kind==='railways'?findObject('railways',target.id):null,target?.level??null); if (tool === 'label') return createPointObject('labels',p);
    if (tool === 'bus') { const snap=snapToRoad(p,drawLevel); if (!snap) { toast(`当前附近没有层级 ${drawLevel>0?'+':''}${drawLevel} 的道路`); return; } if (!draft) { draft={points:[{x:snap.x,y:snap.y,level:snap.level}],anchor:snap}; cancelPreviewFrame();previewDraft(snap); return; } const route=routeAlongRoads(draft.anchor,snap); if (!route) { toast('两处道路未通过同层路口或匝道连通'); return; } draft.points.push(...route.slice(1)); draft.anchor=snap; cancelPreviewFrame();previewDraft(snap); return; }
    if (tool==='metro') { const station=target?.kind==='stations'?findObject('stations',target.id):null,point=station?{x:station.x,y:station.y,stationId:station.id}:p,conflict=validateNewSegment('metro',point);if(conflict){toast(conflict);return;}addDraftPoint(point);cancelPreviewFrame();previewDraft(point);return; }
    if (tool==='railway') { const station=target?.kind==='railStations'?findObject('railStations',target.id):null,point=station?{x:station.x,y:station.y,stationId:station.id}:p,conflict=validateNewSegment('railway',point);if(conflict){toast(conflict);return;}addDraftPoint(point);cancelPreviewFrame();previewDraft(point);return; }
    if(tool==='road'&&roadDrawType==='expressway'){handleExpresswayClick(p,target);return;}
    if (tool==='road') { const snap=snapToRoad(p,drawLevel,reroute?.kind==='roads'?reroute.obj:null),point=snap?{x:snap.x,y:snap.y}:p,conflict=validateNewSegment('road',point);if(conflict){toast(conflict);return;}addDraftPoint(point);cancelPreviewFrame();previewDraft(point);return; }
    if(polygonTools.includes(tool)){if(!draft){if(tool==='terrain'||buildingTools.includes(tool))beginNaturalObject();draft={points:[p]};}else draft.points.push(p);cancelPreviewFrame();previewDraft(p);}
  });
  svg.addEventListener('contextmenu', e => { if(tool==='road'&&roadDrawType==='expressway'){e.preventDefault();finishExpresswayDraft();return;}if(tool==='interchange'&&interchangeDraft){e.preventDefault();cancelInterchangeDraft();return;}if(tool==='roundabout'&&roundaboutDraft){e.preventDefault();cancelRoundaboutDraft();return;}if(tool==='transfer'){e.preventDefault();finishTransferPair();return;} if(tool==='water'){e.preventDefault();finishWaterDraft();return;} if (['road','bus','metro','railway',...polygonTools].includes(tool)) { e.preventDefault();if(!boundaryEdit)finishDraft(); } });
  svg.addEventListener('pointerdown', e => {
    if(tool==='pan'&&e.button===0&&!spacePanning){panning={pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY,view:{...view},moved:false};viewport.setPointerCapture(e.pointerId);e.preventDefault();return;}
    if(beginBuildingTransform(e))return;
    if(tool==='water'&&e.button===0&&!spacePanning&&!panning){beginWaterStroke(e);return;}
    const labelNode=e.target.closest?.('[data-label-kind]');if(labelNode&&!spacePanning&&!['water','terrain',...buildingTools].includes(tool)&&beginLabelDrag(labelNode,e))return;
    const vertex=e.target.closest?.('[data-boundary-index]');if(boundaryEdit&&vertex){boundaryEdit.dragIndex=+vertex.dataset.boundaryIndex;boundaryEdit.pointerId=e.pointerId;viewport.setPointerCapture?.(e.pointerId);e.preventDefault();return;}
    const allowPan=e.button===1||spacePanning;if(!allowPan||(e.button===2))return;
    panning={pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY,view:{...view},moved:false};viewport.setPointerCapture?.(e.pointerId);e.preventDefault();
  });
  function applyPendingPan(){const position=pendingPanPosition;pendingPanPosition=null;if(!panning||!position)return;const box=svg.getBoundingClientRect(),dx=(position.clientX-panning.clientX)*panning.view.w/box.width,dy=(position.clientY-panning.clientY)*panning.view.h/box.height;view.x=panning.view.x-dx;view.y=panning.view.y-dy;panning.moved=panning.moved||Math.abs(position.clientX-panning.clientX)>2||Math.abs(position.clientY-panning.clientY)>2;viewport.classList.add('panning');applyView();}
  function schedulePan(clientX,clientY){pendingPanPosition={clientX,clientY};if(panFrame)return;panFrame=requestAnimationFrame(()=>{panFrame=0;applyPendingPan();});}
  function flushPan(){if(panFrame)cancelAnimationFrame(panFrame);panFrame=0;applyPendingPan();}
  viewport.addEventListener('pointermove', e => { if(buildingTransform)moveBuildingTransform(e);else if(waterDraft?.pointerId!=null)moveWaterStroke(e);else if(labelDrag)moveLabel(e);else if(boundaryEdit&&boundaryEdit.dragIndex!==null){boundaryEdit.points[boundaryEdit.dragIndex]=toMap(e);renderSelection();}else if(panning)schedulePan(e.clientX,e.clientY);else if(tool==='road'&&roadDrawType==='expressway'&&expresswayDraft)scheduleExpresswayPreview(toMap(e),hit(e));else if(buildingTools.includes(tool)&&!boundaryEdit&&$('#buildingShape').value!=='custom')scheduleBuildingPreview(toMap(e));else if(draft&&reroute?.stage!=='ready')scheduleDraftPreview(e.clientX,e.clientY); });
  viewport.addEventListener('pointerleave',()=>{if(buildingTools.includes(tool)&&!draft&&!boundaryEdit){buildingPreviewPoint=null;cancelPreviewFrame();preview.replaceChildren();}});
  viewport.addEventListener('pointerleave',()=>{if(expresswayDraft){preview.replaceChildren();expresswayPointerPoint=null;if(expresswayPreviewFrame){cancelAnimationFrame(expresswayPreviewFrame);expresswayPreviewFrame=0;}}});
  viewport.addEventListener('lostpointercapture',e=>stopWaterStroke(e,true));
  function endPan(){flushPan();const active=panning,moved=active?.moved;if(active?.pointerId!==undefined)viewport.releasePointerCapture?.(active.pointerId);if(moved){suppressClick=true;setTimeout(()=>suppressClick=false,0);}panning=null;viewport.classList.remove('panning');if(moved)scheduleViewportRender(0);}
  function endPointer(e){if(cancelledBuildingPointer===e.pointerId){cancelledBuildingPointer=null;setTimeout(()=>suppressClick=false,0);return;}if(buildingTransform){if(e.pointerId===buildingTransform.pointerId)finishBuildingTransform(e.type==='pointercancel');return;}if(waterDraft?.pointerId!=null){stopWaterStroke(e,e.type==='pointercancel');return;}if(labelDrag){const active=labelDrag;viewport.releasePointerCapture?.(active.pointerId);finishLabelDrag();return;}if(boundaryEdit&&boundaryEdit.dragIndex!==null){viewport.releasePointerCapture?.(boundaryEdit.pointerId);boundaryEdit.dragIndex=null;return;}endPan();}
  svg.addEventListener('pointerdown',()=>{if(cancelledBuildingPointer!==null){cancelledBuildingPointer=null;suppressClick=false;}},true);
  svg.addEventListener('pointerup',endPointer);svg.addEventListener('pointercancel',endPointer);viewport.addEventListener('pointerup',endPointer);viewport.addEventListener('pointercancel',endPointer);document.addEventListener('pointerup',endPointer);document.addEventListener('pointercancel',endPointer);
  viewport.addEventListener('wheel',e=>{if(e.target.closest?.('#interchangeControl'))return;e.preventDefault();if(buildingTransform)return;const p=toMap(e),delta=clamp(e.deltaY,-160,160),target=zoomPercent()*Math.exp(-delta*.0018);setZoom(target,p);},{passive:false});
  viewport.addEventListener('lostpointercapture',e=>{if(buildingTransform?.pointerId===e.pointerId)finishBuildingTransform(true);});
  window.addEventListener('blur',()=>finishBuildingTransform(true));
  document.addEventListener('keydown',e=>{if(buildingTransform&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();finishBuildingTransform(true);}},true);
  $('#zoomIn').addEventListener('click',()=>setZoom(zoomPercent()*1.25));$('#zoomOut').addEventListener('click',()=>setZoom(zoomPercent()*.8));
  $('#zoomSlider').addEventListener('input',e=>setZoom(+e.target.value));$('#fitMap').addEventListener('click',fitMap);$('#resetView').addEventListener('click',resetView);
  function bindAxisBar(selector,axis){const bar=$(selector);if(!bar)return;let dragging=false;const move=e=>{const rect=bar.getBoundingClientRect(),raw=axis==='x'?(e.clientX-rect.left)/rect.width:(e.clientY-rect.top)/rect.height;panAxis(axis,clamp(raw,0,1)*1000);};bar.addEventListener('pointerdown',e=>{dragging=true;bar.setPointerCapture?.(e.pointerId);move(e);e.preventDefault();});bar.addEventListener('pointermove',e=>{if(dragging)move(e);});bar.addEventListener('pointerup',e=>{dragging=false;bar.releasePointerCapture?.(e.pointerId);});bar.addEventListener('pointercancel',()=>{dragging=false;});bar.addEventListener('keydown',e=>{if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const delta=(axis==='x'?(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0):(e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0))*25;panAxis(axis,clamp(+bar.getAttribute('aria-valuenow')+delta,0,1000));});}
  bindAxisBar('#panXBar','x');bindAxisBar('#panYBar','y');
  window.addEventListener('resize',()=>requestAnimationFrame(updateAxisBars));
  if(window.ResizeObserver){const axisObserver=new ResizeObserver(()=>requestAnimationFrame(updateAxisBars));axisObserver.observe($('#panXBar'));axisObserver.observe($('#panYBar'));}
  function initializeSidebarLayout(){
    const workspace=$('.workspace'),limits={left:{min:128,max:360,initial:164},right:{min:240,max:480,initial:300}},state={left:164,right:300,leftHidden:false,rightHidden:false};
    let drag=null;
    try{const stored=JSON.parse(localStorage.getItem('fictional-city-layout-v1'));if(stored){for(const side of ['left','right']){if(Number.isFinite(stored[side]))state[side]=clamp(stored[side],limits[side].min,limits[side].max);state[side+'Hidden']=stored[side+'Hidden']===true;}}}catch{}
    const persist=()=>{try{localStorage.setItem('fictional-city-layout-v1',JSON.stringify(state));}catch{}};
    function maxWidth(side){const other=side==='left'?'right':'left';return Math.max(limits[side].min,Math.min(limits[side].max,workspace.clientWidth-(state[other+'Hidden']?0:state[other])-320));}
    function apply(){
      for(const side of ['right','left'])state[side]=clamp(state[side],limits[side].min,maxWidth(side));
      for(const side of ['left','right']){
        const button=$(`[data-sidebar-toggle="${side}"]`),handle=$(`[data-sidebar-resize="${side}"]`),hidden=state[side+'Hidden'],panel=document.getElementById(button.getAttribute('aria-controls')),name=side==='left'?'绘图工具':'样式与图层';
        workspace.style.setProperty(`--${side}-sidebar-size`,`${state[side]}px`);workspace.classList.toggle(`hide-${side}-sidebar`,hidden);panel.hidden=hidden;handle.hidden=hidden;
        button.textContent=side==='left'?(hidden?'▶':'◀'):(hidden?'◀':'▶');button.setAttribute('aria-expanded',String(!hidden));button.title=`${hidden?'显示':'隐藏'}${name}`;button.setAttribute('aria-label',button.title);
        handle.setAttribute('aria-valuemin',limits[side].min);handle.setAttribute('aria-valuemax',maxWidth(side));handle.setAttribute('aria-valuenow',state[side]);
      }
      requestAnimationFrame(updateAxisBars);
    }
    function end(cancel=false){if(!drag)return;const active=drag;drag=null;if(cancel)state[active.side]=active.width;if(active.handle.hasPointerCapture(active.pointerId))active.handle.releasePointerCapture(active.pointerId);document.body.classList.remove('resizing-sidebar');apply();persist();}
    document.addEventListener('pointermove',e=>{if(!drag||drag.pointerId!==e.pointerId)return;const side=drag.side;state[side]=clamp(drag.width+(side==='left'?1:-1)*(e.clientX-drag.x),limits[side].min,maxWidth(side));apply();});
    document.addEventListener('pointerup',e=>{if(drag?.pointerId===e.pointerId)end();});
    document.addEventListener('pointercancel',e=>{if(drag?.pointerId===e.pointerId)end(true);});
    for(const side of ['left','right']){
      const handle=$(`[data-sidebar-resize="${side}"]`),button=$(`[data-sidebar-toggle="${side}"]`);
      handle.title='拖动调整宽度；方向键微调，Home 恢复默认宽度';
      button.addEventListener('click',()=>{end();state[side+'Hidden']=!state[side+'Hidden'];apply();persist();});
      handle.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={side,handle,pointerId:e.pointerId,x:e.clientX,width:state[side]};handle.setPointerCapture(e.pointerId);document.body.classList.add('resizing-sidebar');e.preventDefault();});
      handle.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home'].includes(e.key))return;e.preventDefault();e.stopPropagation();state[side]=e.key==='Home'?limits[side].initial:clamp(state[side]+(side==='left'?1:-1)*(e.key==='ArrowRight'?16:-16),limits[side].min,maxWidth(side));apply();persist();});
    }
    document.addEventListener('keydown',e=>{if(drag&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();end(true);}},true);
    window.addEventListener('resize',()=>{apply();persist();});window.addEventListener('blur',()=>end(true));apply();
  }
  initializeSidebarLayout();
  document.querySelectorAll('[data-axis-pan]').forEach(button=>button.addEventListener('click',()=>panView(button.dataset.axisPan)));
  document.querySelectorAll('[data-pan]').forEach(button=>button.addEventListener('click',()=>button.dataset.pan==='center'?resetView():panView(button.dataset.pan)));
  document.querySelectorAll('.tool').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.tool)));
  document.querySelectorAll('[data-draw-mode]').forEach(b=>b.addEventListener('click',()=>setDrawMode(b.dataset.drawMode)));
  $('#interchangeArmList').addEventListener('change',event=>{
    const input=event.target.closest?.('[data-interchange-arm-index]');if(!input||!interchangeDraft)return;
    const {selected}=interchangeDraft,index=Number(input.dataset.interchangeArmIndex);
    if(input.checked){if(!selected.has(index)&&selected.size>=MAX_INTERCHANGE_ARMS){input.checked=false;return;}selected.add(index);}
    else selected.delete(index);
    updateInterchangePickerSelection();renderInterchangeDraftPreview();
  });
  $('#confirmInterchange').addEventListener('click',finishInterchangeDraft);
  $('#cancelInterchange').addEventListener('click',cancelInterchangeDraft);
  $('#roundaboutPreset').addEventListener('change',()=>{if(roundaboutDraft){roundaboutDraft.preset=$('#roundaboutPreset').value;renderRoundaboutDraft();}});
  $('#confirmRoundabout').addEventListener('click',finishRoundaboutDraft);
  $('#cancelRoundabout').addEventListener('click',cancelRoundaboutDraft);
  initializeCityStyleOptions();
  $('#roundaboutSize').addEventListener('change',event=>{
    if(selected?.kind!=='roundabouts'||!Object.hasOwn(roundaboutPresets,event.target.value))return;
    selected.obj.preset=event.target.value;delete selected.obj.scale;
    render();recordHistory();saveLocal(false);
  });
  $('#roadDrawType').addEventListener('change',event=>{
    roadDrawType=event.target.value;cancelExpresswayDraft();draft=null;extension=null;reroute=null;cancelPreviewFrame();preview.replaceChildren();
    const expressway=roadDrawType==='expressway';
    $('#drawModeControl').hidden=expressway;$('#levelControl').hidden=expressway;
    if(tool==='road')$('#toolStatus').textContent=expressway?expresswayHint:'道路：逐段设置直曲与层级，右键结束';
  });
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&expresswayDraft)cancelExpresswayDraft();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&roundaboutDraft)cancelRoundaboutDraft();else if(!event.target.matches('input,select,textarea,button')&&event.key.toLowerCase()==='o')setTool('roundabout');});
  $('#levelUp').addEventListener('click',()=>setDrawLevel(drawLevel+1));$('#levelDown').addEventListener('click',()=>setDrawLevel(drawLevel-1));
  $('#extendStart').addEventListener('click',()=>startExtension('start'));$('#extendEnd').addEventListener('click',()=>startExtension('end'));
  $('#rerouteStart').addEventListener('click',()=>startReroute('start'));$('#rerouteEnd').addEventListener('click',()=>startReroute('end'));$('#rerouteMiddle').addEventListener('click',()=>startReroute('middle'));
  $('#editBoundary').addEventListener('click',()=>boundaryEdit?finishBoundaryEdit():startBoundaryEdit());$('#cancelBoundary').addEventListener('click',cancelBoundaryEdit);
    document.addEventListener('keydown',e=>{ if(e.code==='Space'&&!e.target.matches('input,select,button')){e.preventDefault();spacePanning=true;viewport.classList.add('space-pan');return;}if (e.target.matches('input,select')&&e.key!=='Escape') return; const key=e.key.toLowerCase(),keys={v:'select',p:'pan',r:'road',b:'bus',m:'metro',t:'metro',f:'railway',i:'interchange',s:'station',h:'railStation',g:'building',d:'buildingArea',a:'area',l:'label',e:'eraser'}; if (keys[key]) setTool(keys[key]); if(['road','metro','railway'].includes(tool)&&key==='c')setDrawMode('curve');if(['road','metro','railway'].includes(tool)&&key==='x')setDrawMode('line');if(['road','bus','metro','railway'].includes(tool)&&e.key==='ArrowUp'){e.preventDefault();setDrawLevel(drawLevel+1);}if(['road','bus','metro','railway'].includes(tool)&&e.key==='ArrowDown'){e.preventDefault();setDrawLevel(drawLevel-1);} if (e.key==='Escape') { const wasEditing=!!extension||!!reroute;if(interchangeDraft)cancelInterchangeDraft();if(boundaryEdit)cancelBoundaryEdit();transferPairPick=null;transferDraft=null;draft=null;extension=null;reroute=null;cancelPreviewFrame();preview.replaceChildren();if(wasEditing)setDrawLevel(drawLevel); } if ((e.key==='Delete'||e.key==='Backspace')&&selected){const kind=selected.kind;if(kind==='transferLinks')removeTransferLink(selected.obj.id);else{data[kind]=data[kind].filter(o=>o.id!==selected.obj.id);if(kind==='stations')removeTransferLinksForStation(selected.obj.id);if(['roads','metros','railways'].includes(kind))invalidateNetwork(kind);if(kind==='roads')pruneInterchanges();if(kind==='interchanges')invalidateNetwork('roads');}boundaryEdit=null;reroute=null;selected=null;render();recordHistory();saveLocal(false);} });
  document.addEventListener('keydown',e=>{if(e.target.matches('input,select,button')||e.ctrlKey||e.metaKey||e.altKey)return;if(e.key==='+'||e.key==='='){e.preventDefault();setZoom(zoomPercent()*1.25);}else if(e.key==='-'||e.key==='_'){e.preventDefault();setZoom(zoomPercent()*.8);}else if(e.key==='0'){e.preventDefault();resetView();}else if(e.key==='Home'){e.preventDefault();fitMap();}});
  document.addEventListener('keyup',e=>{if(e.code==='Space'){spacePanning=false;viewport.classList.remove('space-pan');}});window.addEventListener('blur',()=>{spacePanning=false;viewport.classList.remove('space-pan');finishLabelDrag();endPan();});
  $('#objectWidth').addEventListener('input',e=>$('#widthValue').value=e.target.value); $('#labelSize').addEventListener('input',e=>$('#labelSizeValue').value=e.target.value);$('#transitLabelSize').addEventListener('input',e=>$('#transitLabelSizeValue').value=e.target.value);
  $('#waterWidth').addEventListener('input',e=>{$('#waterWidthValue').value=e.target.value;if(waterDraft)renderWaterDraft();});
  $('#buildingAreaType').addEventListener('change',()=>{const type=$('#buildingAreaType').value;$('#objectColor').value=buildingAreaTypes[type].color;if(!selected&&tool==='buildingArea')Object.assign(defaults.buildingArea,{areaType:type,color:buildingAreaTypes[type].color});});
  ['#buildingShape','#buildingWidth','#buildingHeight','#buildingRotation'].forEach(selector=>$(selector).addEventListener(selector==='#buildingShape'?'change':'input',()=>{
    updateBuildingHint();
    if(!buildingTools.includes(tool)||selected&&buildingKinds.includes(selected.kind))return;
    const settings=readBuildingSettings(false);if(settings)Object.assign(buildingDrawSettings[tool],settings);
    draft=null;cancelPreviewFrame();renderBuildingPreview();
  }));
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')buildingPreviewPoint=null;
    if(e.key.toLowerCase()==='d'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.matches('input,select,textarea')&&!e.target.isContentEditable)setTool('buildingArea');
  });
  $('#objectColor').addEventListener('input',()=>{if(waterDraft)renderWaterDraft();});
  $('#terrainType').addEventListener('change',e=>$('#objectColor').value=terrainTypes[e.target.value].color);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')clearWaterDraft();});
  window.addEventListener('blur',()=>stopWaterStroke(null,true));
  $('#roadClass').addEventListener('change',e=>{const style=roadClassStyles[e.target.value];if(!style)return;$('#objectWidth').value=style.width;$('#widthValue').value=style.width;$('#objectColor').value=style.color;});
  function offsetRoadPoints(points,distance){
    return points.map((point,index)=>{
      const before=points[Math.max(0,index-1)],after=points[Math.min(points.length-1,index+1)],dx=after.x-before.x,dy=after.y-before.y,length=Math.hypot(dx,dy)||1;
      const offset=distance[index];
      return {x:point.x-dy/length*offset,y:point.y+dx/length*offset};
    });
  }
  $('#applyRoadLabelPreset').addEventListener('click',()=>{const position=$('#roadLabelPosition').value;data.roads.forEach(road=>{road.labelPosition=position;});render();recordHistory();saveLocal(false);toast(`已将 ${data.roads.length} 条道路名称设为${position==='inside'?'道路内部':position==='outside-right'?'外侧右边':'外侧左边'}`);});
  $('#applyStyle').addEventListener('click',()=>{
    if(!selected)return;
    const {kind,obj:o}=selected;
    if(buildingKinds.includes(kind)){if(!applyBuildingStyle(o))return;}
    else if(kind==='waters'||kind==='terrains')Object.assign(o,naturalStyle(kind==='waters'));
    else{
      o.name=$('#objectName').value.trim();const nextColor=$('#objectColor').value;o.color=nextColor;o.width=+$('#objectWidth').value;o.lineStyle=$('#lineStyle').value;o.size=+$('#labelSize').value;
      if(kind==='roads'){invalidateNetwork('roads');o.roadClass=$('#roadClass').value;o.labelPosition=$('#roadLabelPosition').value;}
      if(['buses','metros','railways'].includes(kind)){o.labelShape=$('#transitLabelShape').value;o.labelColor=nextColor;o.labelTextColor=$('#transitLabelTextColor').value;o.labelSize=+$('#transitLabelSize').value;if(o.labelShape==='line'){o.labelOffsetX=0;o.labelOffsetY=0;o.labelOffsetManual=false;}}
      if(kind==='metros')data.stations.forEach(station=>{if(station.lineIds?.includes(o.id))station.color=nextColor;});
      if(kind==='railways')data.railStations.forEach(station=>{if(station.lineIds?.includes(o.id))station.color=nextColor;});
      if(kind==='stations'){o.transfer=$('#stationTransfer').checked;o.transferManual=true;}
    }
    render();recordHistory();saveLocal(false);toast('样式已应用');
  });
  $('#resetTransitLabelPosition').addEventListener('click',()=>{if(!selected||!['buses','metros','railways'].includes(selected.kind))return;selected.obj.labelOffsetX=0;selected.obj.labelOffsetY=0;selected.obj.labelOffsetManual=false;render();recordHistory();saveLocal(false);toast('线路名称位置已重置');});
  ['#stationLayerList','#railStationLayerList'].forEach(selector=>{
    const list=$(selector);let draggedRow=null;
    list.addEventListener('click',event=>{const button=event.target.closest?.('[data-station-list-kind]');if(!button)return;const station=findObject(button.dataset.stationListKind,button.dataset.stationListId);if(!station)return;setTool('select');focusSearchObject(button.dataset.stationListKind,station);selectObject(button.dataset.stationListKind,station.id);});
    list.addEventListener('dragstart',event=>{
      const row=event.target.closest?.('[data-station-row]');if(!row)return;draggedRow=row;row.classList.add('station-dragging');event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',row.dataset.stationListId);
    });
    list.addEventListener('dragover',event=>{
      const target=event.target.closest?.('[data-station-row]');if(!draggedRow||!target||target===draggedRow||target.closest('.station-line-group')!==draggedRow.closest('.station-line-group'))return;event.preventDefault();event.dataTransfer.dropEffect='move';list.querySelectorAll('.station-drop-before,.station-drop-after').forEach(row=>row.classList.remove('station-drop-before','station-drop-after'));target.classList.add(event.clientY<target.getBoundingClientRect().top+target.getBoundingClientRect().height/2?'station-drop-before':'station-drop-after');
    });
    list.addEventListener('drop',event=>{
      const target=event.target.closest?.('[data-station-row]');if(!draggedRow||!target||target===draggedRow||target.closest('.station-line-group')!==draggedRow.closest('.station-line-group'))return;event.preventDefault();
      const group=target.closest('.station-line-group'),lineId=group.dataset.lineId==='__unassigned__'?'':group.dataset.lineId,kind=draggedRow.dataset.stationListKind,orderedRows=[...group.querySelectorAll('[data-station-row]')],from=orderedRows.indexOf(draggedRow),to=orderedRows.indexOf(target),insertAfter=event.clientY>target.getBoundingClientRect().top+target.getBoundingClientRect().height/2;
      orderedRows.splice(from,1);const targetAfterRemoval=orderedRows.indexOf(target);orderedRows.splice(targetAfterRemoval+(insertAfter?1:0),0,draggedRow);
      orderedRows.forEach((row, index) => {
        const station = findObject(kind, row.dataset.stationListId);
        if (station) assignStationNumber(station, lineId, index + 1);
      });
      draggedRow=null;render();recordHistory();saveLocal(false);toast('站点顺序和编号已更新');
    });
    list.addEventListener('dragend',()=>{draggedRow?.classList.remove('station-dragging');list.querySelectorAll('.station-drop-before,.station-drop-after').forEach(row=>row.classList.remove('station-drop-before','station-drop-after'));draggedRow=null;});
  });
  document.querySelectorAll('[data-transit-preset]').forEach(button=>{
    button.addEventListener('click',()=>window.applyTransitPresetFromUi(button.dataset.transitPreset));
  });
  $('#showObjectText').addEventListener('change', event => {
    if (!selected || !Object.hasOwn(searchKindNames, selected.kind)) return;
    if (event.target.checked) delete selected.obj.textHidden;
    else selected.obj.textHidden = true;
    render();
    recordHistory();
    saveLocal(false);
  });
  $('#showObject').addEventListener('change',event=>{
    if(!selected||!stackableKinds.includes(selected.kind))return;
    setObjectVisibility(selected.kind,selected.obj,event.target.checked);
  });
  $('#moveStackDown').addEventListener('click',()=>moveSelectedStack(-1));
  $('#moveStackUp').addEventListener('click',()=>moveSelectedStack(1));
  document.querySelectorAll('[data-layer], [data-text-kind], #showMapText').forEach(i=>i.addEventListener('change',render));
  $('#globalSearch').addEventListener('input',e=>renderSearchResults(e.target.value));
  $('#searchResults').addEventListener('click',e=>{const button=e.target.closest?.('[data-search-kind]');if(!button)return;const kind=button.dataset.searchKind,obj=findObject(kind,button.dataset.searchId);if(!obj)return;setTool('select');focusSearchObject(kind,obj);selectObject(kind,obj.id);$('#searchResults').hidden=true;$('#globalSearch').value=obj.name;});
  document.addEventListener('click',e=>{if(!e.target.closest?.('.global-search'))$('#searchResults').hidden=true;});
  function normalizeMap(v) {
    if(!v||!['roads','stations','labels'].every(k=>Array.isArray(v[k])))return null;
    const map=newMapData();
    map.title=v.title||'未命名城市';
    for(const kind of Object.keys(map))if(Array.isArray(map[kind])&&Array.isArray(v[kind]))map[kind]=v[kind];
    if(!Array.isArray(v.metros)&&Array.isArray(v.transit))map.metros=v.transit;
    const validPoints=points=>Array.isArray(points)&&points.length>0&&points.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y));
    const validColor=(color,fallback)=>/^#[0-9a-f]{6}$/i.test(color)?color:fallback;
    map.waters=map.waters.filter(o=>typeof o?.id==='string'&&Array.isArray(o.strokes)&&o.strokes.length&&o.strokes.every(validPoints))
      .map(o=>({...o,color:validColor(o.color,defaults.water.color),width:Number.isFinite(o.width)?clamp(o.width,6,300):defaults.water.width}));
    map.terrains=map.terrains.filter(o=>typeof o?.id==='string'&&validPoints(o.points)&&validTerrainBoundary(o.points))
      .map(o=>{const terrainType=Object.hasOwn(terrainTypes,o.terrainType)?o.terrainType:'mountain';return {...o,terrainType,color:validColor(o.color,terrainTypes[terrainType].color)};});
    map.buildingAreas=map.buildingAreas.filter(o=>typeof o?.id==='string'&&validPoints(o.points)&&validTerrainBoundary(o.points)).map(obj=>{const areaType=Object.hasOwn(buildingAreaTypes,obj.areaType)?obj.areaType:'general';return {...obj,areaType,color:validColor(obj.color,buildingAreaTypes[areaType].color)};});
    const roadsById=new Map(map.roads.map(road=>[road.id,road]));
    map.roundabouts=map.roundabouts.map(item=>({...item,preset:canonicalRoundaboutPreset(item?.preset)})).filter(item=>typeof item?.id==='string'&&Number.isFinite(item.x)&&Number.isFinite(item.y)&&Object.hasOwn(roundaboutPresets,item.preset)&&Number.isFinite(item.level)&&Array.isArray(item.roadIds)&&new Set(item.roadIds).size>=3&&item.roadIds.every(id=>roadsById.has(id))&&item.roadIds.every(id=>roadRoutingSegments(roadsById.get(id)).some(segment=>segment.level===item.level&&pointSegmentDistance(item,segment.a,segment.b)<=Math.max(12,segment.road.width))));
    map.interchanges=map.interchanges.filter(item=>typeof item?.id==='string'&&Number.isFinite(item.x)&&Number.isFinite(item.y)&&Number.isInteger(item.directionCount)&&item.directionCount>=MIN_INTERCHANGE_ARMS&&item.directionCount<=MAX_INTERCHANGE_ARMS&&Array.isArray(item.arms))
      .map(item=>({...item,arms:item.arms.filter(arm=>roadsById.has(arm?.roadId)&&Number.isSafeInteger(arm.sourceIndex)&&arm.sourceIndex>=0&&arm.sourceIndex<roadsById.get(arm.roadId).points.length-1&&Number.isFinite(arm.level)&&Number.isFinite(arm.angle))}))
      .filter(item=>item.arms.length===item.directionCount&&new Set(item.arms.map(arm=>arm.level)).size>=2);
    for(const kind of buildingKinds)map[kind]=map[kind].map(obj=>{
      const normalized={...obj};if(!validBuildingPreset(normalized.buildingPreset))delete normalized.buildingPreset;return normalized;
    });
    for(const kind of stackableKinds)for(const obj of map[kind]){
      obj.displayLevel=Number.isSafeInteger(obj.displayLevel)?clamp(obj.displayLevel,-100,100):defaultObjectLevel(kind);
      delete obj.stackOrder;
    }
    return map;
  }
  function historySnapshot(){return JSON.stringify(data);}
  function updateHistoryControls(){$('#undoAction').disabled=historyIndex<=0;$('#redoAction').disabled=historyIndex>=history.length-1;}
  function initializeHistory(){history=[historySnapshot()];historyIndex=0;updateHistoryControls();}
  function recordHistory(){const snapshot=historySnapshot();if(history[historyIndex]===snapshot)return;history.splice(historyIndex+1);history.push(snapshot);if(history.length>HISTORY_LIMIT)history.shift();historyIndex=history.length-1;updateHistoryControls();}
  function restoreHistory(index){if(index<0||index>=history.length)return;const restored=normalizeMap(JSON.parse(history[index]));if(!restored)return;cancelInterchangeDraft();cancelRoundaboutDraft();cancelExpresswayDraft();clearWaterDraft();historyIndex=index;data=restored;resetLayerFilters();invalidateNetwork();draft=null;extension=null;reroute=null;boundaryEdit=null;labelDrag=null;transferPairPick=null;transferDraft=null;selected=null;cancelPreviewFrame();preview.replaceChildren();$('#projectTitle').value=data.title;render();loadInspector(null);saveLocal(false);updateHistoryControls();}
  function undo(){if(historyIndex<=0)return;restoreHistory(historyIndex-1);toast('已撤销');}
  function redo(){if(historyIndex>=history.length-1)return;restoreHistory(historyIndex+1);toast('已重做');}
  function saveLocal(show=true){ data.title=$('#projectTitle').value.trim()||'未命名城市'; localStorage.setItem('fictional-city-map-v1',JSON.stringify(data));if(show)toast('已保存到此浏览器'); }
  function toast(s){const t=$('#toast');t.textContent=s;t.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove('show'),2200);}
  $('#undoAction').addEventListener('click',undo);$('#redoAction').addEventListener('click',redo);
  document.addEventListener('keydown',e=>{if(!(e.ctrlKey||e.metaKey)||e.target.matches('input,select,textarea')||e.target.isContentEditable)return;const key=e.key.toLowerCase();if(key==='z'){e.preventDefault();if(e.shiftKey)redo();else undo();}else if(key==='y'){e.preventDefault();redo();}});
  $('#saveMap').addEventListener('click',()=>saveLocal()); $('#projectTitle').addEventListener('change',()=>{saveLocal(false);recordHistory();});
  $('#newMap').addEventListener('click',()=>{if(!confirm('新建地图会清空当前画布；已保存的本地内容也会被替换。继续吗？'))return;cancelInterchangeDraft();cancelRoundaboutDraft();cancelExpresswayDraft();clearWaterDraft();data=newMapData();resetLayerFilters();invalidateNetwork();draft=null;extension=null;reroute=null;boundaryEdit=null;transferPairPick=null;transferDraft=null;cancelPreviewFrame();preview.replaceChildren();$('#projectTitle').value=data.title;selected=null;render();loadInspector(null);recordHistory();saveLocal(false);});
  $('#exportMap').addEventListener('click',()=>{saveLocal(false);const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download=`${data.title||'city-map'}.json`;a.click();URL.revokeObjectURL(a.href);toast('地图 JSON 已导出');});
  $('#importMap').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{const v=normalizeMap(JSON.parse(await f.text()));if(!v)throw Error();cancelInterchangeDraft();cancelRoundaboutDraft();cancelExpresswayDraft();clearWaterDraft();data=v;resetLayerFilters();invalidateNetwork();draft=null;extension=null;reroute=null;boundaryEdit=null;transferPairPick=null;transferDraft=null;cancelPreviewFrame();preview.replaceChildren();$('#projectTitle').value=v.title;selected=null;render();loadInspector(null);recordHistory();saveLocal(false);toast('地图已导入');}catch{toast('无法读取此地图文件');}e.target.value='';});
  try { const stored=normalizeMap(JSON.parse(localStorage.getItem('fictional-city-map-v1'))); if(stored) { data=stored; $('#projectTitle').value=data.title; } } catch {}
  function initializeInspectorDisclosures(){
    document.querySelectorAll('.layers .layer-details>summary').forEach(summary=>{
      const title=document.createElement('span');title.className='layer-title';
      for(const node of [...summary.childNodes])if(node.nodeType===Node.TEXT_NODE){title.textContent+=node.textContent;node.remove();}
      title.textContent=title.textContent.trim();const input=summary.querySelector('input');
      if(input)input.after(title);else{summary.prepend(title);summary.classList.add('layer-no-checkbox');}
      summary.querySelectorAll('span:not(.layer-title)').forEach(span=>span.classList.add('layer-count'));
    });
    // Keep existing control containers and input ids intact; hidden state remains on the container.
    for(const section of document.querySelectorAll('.inspector > section')){
      const title=section.querySelector(':scope > .panel-title');if(!title)continue;
      const details=document.createElement('details'),summary=document.createElement('summary');
      details.className='inspector-section-details';details.open=true;summary.textContent=title.textContent;details.append(summary);
      title.remove();while(section.firstChild)details.append(section.firstChild);section.append(details);
    }
    for(const control of document.querySelectorAll('.inspector .control')){
      const label=control.querySelector(':scope > label');
      if(!label||label.classList.contains('inline-check'))continue;
      const details=document.createElement('details'),summary=document.createElement('summary');
      details.className='control-details';details.open=true;summary.append(label);details.append(summary);
      while(control.firstChild)details.append(control.firstChild);control.append(details);
    }
    for(const input of document.querySelectorAll('[data-text-kind]')){
      const label=input.closest('label');if(!label)continue;
      const details=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('div');
      details.className='text-category-details';label.replaceWith(details);summary.append(label);list.dataset.textObjectList=input.dataset.textKind;
      list.className='layer-sublist';if(input.dataset.textKind==='labels')list.id='labelLayerList';details.append(summary,list);
    }
    document.querySelectorAll('.inspector summary input[type="checkbox"]').forEach(input=>{
      if(!input.getAttribute('aria-label'))input.setAttribute('aria-label',`显示${input.closest('summary').textContent.trim()}`);
      input.addEventListener('click',event=>event.stopPropagation());
    });
  }
  initializeInspectorDisclosures();render();initializeHistory();loadInspector(null);applyView();requestAnimationFrame(updateAxisBars);
})();
