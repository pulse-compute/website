'use strict';
(() => {
  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
  const P = JSON.parse($('#pulse-report-data').textContent);
  const A = P.artifacts[0];
  const metrics = {handlerBody:'Handler body', own:'Own (exclusive)', reachable:'Reachable', shared:'Shared'};
  const glyphs = {
    routes:['M4 6h7M4 12h11M4 18h7','m15 3 4 3-4 3','m19 9 4 3-4 3','m15 15 4 3-4 3'],
    box:['m12 3 9 5-9 5-9-5 9-5Z','m3 8 0 9 9 5 9-5V8','M12 13v9','m7 5 9 5'],
    layers:['m12 3 10 5-10 5L2 8l10-5Z','m2 12 10 5 10-5','m2 16 10 5 10-5'],
    link:['M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2','M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2'],
    evidence:['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z','M14 2v6h6','M8 13h8M8 17h5'],
    code:['m8 7-5 5 5 5','m16 7 5 5-5 5','m14 4-4 16'],
    download:['M12 3v12','m7 10 5 5 5-5','M4 16v4h16v-4'],
    sun:['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8','M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5'],
    moon:['M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z'],
    search:['M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15','m16 16 5 5'],
    filter:['M4 6h16M7 12h10M10 18h4'],
    sliders:['M4 7h6M14 7h6M4 17h10M18 17h2','M10 4v6M14 14v6'],
    info:['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20','M12 11v6M12 7h.01'],
    flask:['M9 3h6M10 3v6l-6 10a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3L14 9V3','M8 14h8'],
    'arrow-up-right':['M6 18 18 6M6 6h12v12'],
    'arrow-right':['M4 12h16','m14 6 6 6-6 6'],
    'arrow-left':['M20 12H4','m10 6-6 6 6 6'],
    'arrow-down':['M12 4v16','m6 14 6 6 6-6'],
    'arrow-up':['M12 20V4','m6 10 6-6 6 6'],
    'chevron-right':['m9 5 7 7-7 7'],
    'chevron-down':['m5 9 7 7 7-7'],
    close:['m6 6 12 12M6 18 18 6'],
    lock:['M5 10h14v11H5Z','M8 10V6a4 4 0 0 1 8 0v4','M12 14v3'],
    globe:['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20','M2 12h20','M12 2c6 6 6 14 0 20-6-6-6-14 0-20'],
    key:['M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3','m12 12 9 9M17 17l3-3M14 14l3-3'],
    dash:['M5 12h14'],
    question:['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20','M9.5 8a2.5 2.5 0 1 1 4 2c-1.5 1-1.5 1.5-1.5 3M12 17h.01'],
    file:['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z','M14 2v6h6'],
    database:['M3 6c0-5 18-5 18 0s-18 5-18 0Z','M3 6v12c0 5 18 5 18 0V6','M3 12c0 5 18 5 18 0'],
    chip:['M7 7h10v10H7Z','M9 2v5M15 2v5M9 17v5M15 17v5M2 9h5M2 15h5M17 9h5M17 15h5'],
    copy:['M9 9h12v12H9Z','M15 9V3H3v12h6'],
    git:['M6 3v12a3 3 0 1 0 3 3','M6 9h8a4 4 0 0 0 4-4','M18 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6','M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6'],
    check:['m5 12 4 4L19 6'],
    terminal:['m4 6 6 6-6 6M13 18h7'],
  };
  function icon(name) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
    for(const d of glyphs[name]||glyphs.file){const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',d);svg.append(path);}
    return svg;
  }
  const displayCopy = value => String(value)
    .replace('Inspired by ARC features, not collected from nw/arc.', 'Hand-authored example; not collected from a live application.')
    .replace(/\bARC\b/g, 'Chat App');
  function el(tag, attrs={}, ...children) {
    const node=document.createElement(tag);
    for(const [key,value] of Object.entries(attrs)){
      if(value===null||value===undefined||(value===false&&!key.startsWith('aria-')))continue;
      if(key==='class')node.className=value;
      else if(key==='text')node.textContent=value;
      else if(key==='on')for(const [event,fn] of Object.entries(value))node.addEventListener(event,fn);
      else if(key==='checked')node.checked=!!value;
      else node.setAttribute(key,typeof value==='boolean'&&key.startsWith('aria-')?String(value):value===true?'':String(value));
    }
    for(const child of children.flat(Infinity))if(child!==undefined&&child!==null)node.append(child instanceof Node?child:document.createTextNode(tag==='pre'||tag==='code'?String(child):displayCopy(child)));
    return node;
  }
  function replace(node,...children){node.replaceChildren(...children.flat(Infinity));return node;}
  function bytes(value, precision=1){
    if(value===null||value===undefined)return '—';
    if(value<1024)return value+' B';
    if(value<1048576)return (value/1024).toFixed(precision).replace(/\.0$/,'')+' KiB';
    return (value/1048576).toFixed(precision).replace(/\.0$/,'')+' MiB';
  }
  const exact = value=> value==null?'Unavailable':new Intl.NumberFormat('en-US').format(value)+' B';
  const canonical = value => value===null || typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?'['+value.map(canonical).join(',')+']':'{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
  const canonicalJson=canonical(P)+'\n';
  const routeById = id=>P.routes.find(r=>r.id===id);
  const state={view:'routes',search:'',group:'all',method:'all',decl:'all',binding:'all',availability:'all',metric:'handlerBody',sort:'order',dir:'asc',selected:null,drawerTab:'facts',resourceSort:'name',resourceDir:'asc',expandedResources:new Set(),schemaSearch:'',schemaSort:'descriptor',schemaDir:'desc',expandedSchemas:new Set()};
  let visibleRoutes=[],lastDrawerFocus=null,lastModalFocus=null,toastTimer,pendingSearchFocus=false;
  const groupDefs=[['all','All routes',()=>true],['experience','Chat & UI',r=>['Chat','Interface'].includes(r.group)],['administration','Admin',r=>r.group==='Administration'],['activity','Activity',r=>r.group==='Activity'],['system','System',r=>r.group==='System']];
  const declarationIcon={public:'globe',user:'key',admin:'lock',credential:'key','not-declared':'dash',unavailable:'question'};
  const navigation=[['routes','Routes','routes',P.routes.length],['resources','Resources','box',P.resources.length],['schemas','Schemas','layers',P.schemas.length],['bindings','Bindings','link',P.bindings.length],['evidence','Evidence','evidence',null]];
  function methodTag(method){return el('span',{class:'method method-'+method},method);}
  function declarationTag(d){return el('span',{class:'declaration '+d.state,title:d.note},icon(declarationIcon[d.state]),d.label);}
  function tag(text){return el('span',{class:'evidence-label'},text);}
  function button(text,fn,cls='button subtle',iconName){return el('button',{class:cls,on:{click:fn}},iconName?icon(iconName):null,text);}
  function sectionHeading(title,desc,count,aside){return el('div',{class:'section-heading'},el('div',{},el('h2',{},title,count!=null?el('span',{class:'count-pill'},count):null),el('p',{},desc)),aside?el('span',{class:'subtle-label'},aside):null);}
  function note(text){return el('div',{class:'plain-note'},icon('info'),el('p',{},text));}
  function kv(entries){return el('dl',{class:'kv-list'},entries.map(([k,v])=>el('div',{class:'kv-row'},el('dt',{},k),el('dd',{},v))));}
  function heading(label){return el('div',{class:'detail-label'},label);}
  function routeChip(id){const r=routeById(id);return r?el('a',{class:'route-chip',href:'#routes/'+r.id,title:r.handler.name},r.method+' '+r.path):el('span',{class:'dim'},'Unknown route');}
  function routeChips(refs){return el('div',{class:'route-chips'},refs.map(routeChip));}
  function toast(text){$('#toast').textContent=text;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,3300);}
  function downloadCapsule(){
    const blob=new Blob([canonicalJson],{type:'application/json;charset=utf-8'});
    const url=URL.createObjectURL(blob),a=el('a',{href:url,download:'pulse-report-arc.fixture.json'});
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
    toast('Complete fixture capsule exported. Filters are not applied.');
  }
  function buildNavigation(){
    for(const root of [$('#desktop-nav'),$('#mobile-nav')])replace(root,navigation.map(([id,label,glyph,count])=>el('a',{class:'nav-link',href:'#'+id,'data-view':id},icon(glyph),el('span',{},label),count!=null?el('span',{class:'nav-count'},count):null)));
  }
  function drawSummary(){
    const artifactDisplay=bytes(A.bytes.value).split(' '),assetsDisplay=bytes(A.accounting.embeddedAssetPayloadBytes).split(' ');
    const bodyCoverage=P.coverage.handlerMapping,rootCoverage=P.coverage.reachability;
    const records=[
      {label:'Wasm artifact',value:artifactDisplay[0],unit:artifactDisplay[1],sub:exact(A.bytes.value).replace(' B',' bytes')+' · sample ledger',glyph:'chip',view:'resources'},
      {label:'Route registrations',value:P.application.registrationCount,sub:P.application.handlerCount+' handlers · '+P.application.distinctMethodPathCount+' distinct pairs',glyph:'routes',view:'routes'},
      {label:'Schemas',value:P.schemas.length,sub:'Referenced application contracts',glyph:'layers',view:'schemas'},
      {label:'Embedded assets',value:assetsDisplay[0],unit:assetsDisplay[1],sub:P.application.embeddedAssetCount+' assets · retained payload',glyph:'box',view:'resources'}
    ];
    replace($('#summary-strip'),records.map(s=>el('a',{class:'summary-item clickable',href:'#'+s.view},el('div',{class:'summary-top'},s.label,icon(s.glyph)),el('div',{class:'summary-value'},s.value,s.unit?el('span',{class:'unit'},s.unit):null),el('div',{class:'summary-sub'},s.sub))));
    $('#hash-button').textContent=P.evidenceHash.value.slice(0,12);
    $('#route-total').textContent=P.routes.length;
    replace($('#mapping-label'),icon('link'),P.coverage.handlerMapping.available+' / '+P.routes.length+' body mappings');
    replace($('#compact-ledger'),ledger(false));
    replace($('#compact-coverage'),
      el('div',{class:'coverage-mini'},el('div',{class:'number'},bodyCoverage.available,el('span',{},' / '+bodyCoverage.total)),el('span',{class:'coverage-label'},'Handler mappings')),
      el('div',{class:'coverage-mini'},el('div',{class:'number'},rootCoverage.available,el('span',{},' / '+rootCoverage.total)),el('span',{class:'coverage-label'},'Reachability roots')),
      el('div',{class:'coverage-mini'},el('div',{class:'number',style:'font-size:12px;line-height:19px'},'Not recorded'),el('span',{class:'coverage-label'},'Node / Wasm parity')));
  }
  function ledger(large){
    const total=A.bytes.value;
    const parts=[...A.sections.filter(s=>s.id!=='header').map(s=>({...s})),];
    const other=parts.find(s=>s.id==='other');other.bytes+=A.sections.find(s=>s.id==='header').bytes;other.label='Other + header';
    return el('div',{class:large?'ledger-large':''},el('div',{class:'ledger-bar',role:'img','aria-label':'Sample artifact: '+parts.map(p=>p.label+' '+bytes(p.bytes)).join(', ')},parts.map(s=>el('span',{class:'ledger-segment segment-'+s.id,title:s.label+': '+exact(s.bytes),style:'width:'+(s.bytes/total*100)+'%'}))),el('div',{class:'ledger-legend'},parts.map(s=>el('span',{class:'legend-item'},el('span',{class:'swatch segment-'+s.id}),s.label==='Other + header'?'Other':s.label==='Custom metadata'?'Custom':s.label,el('span',{class:'mono'},bytes(s.bytes))))));
  }
  function populateFilters(){
    const add=(id,values)=>values.forEach(([value,label])=>$(id).append(el('option',{value},label)));
    add('#filter-method',[...new Set(P.routes.map(r=>r.method))].map(v=>[v,v]));
    const declarations=new Map(P.routes.map(r=>[r.declarations.state,r.declarations.label]));
    add('#filter-declaration',[...declarations.entries()]);
    add('#filter-binding',P.bindings.map(b=>[b.id,b.id]));
    replace($('#route-groups'),groupDefs.map(([id,label,predicate])=>el('button',{class:'scope-tab','data-group':id,'aria-pressed':id==='all',on:{click:()=>{state.group=id;renderRoutes();$('.route-scroll').scrollTop=0;}}},label,el('span',{class:'tab-count'},P.routes.filter(predicate).length))));
  }
  function readRouteFilters(){
    state.search=$('#route-search').value.trim().toLowerCase();
    state.method=$('#filter-method').value;state.decl=$('#filter-declaration').value;
    state.binding=$('#filter-binding').value;state.availability=$('#filter-size').value;
    renderRoutes();$('.route-scroll').scrollTop=0;
  }
  function resetRoutes(){
    state.search='';state.group='all';state.method='all';state.decl='all';state.binding='all';state.availability='all';state.metric='handlerBody';state.sort='order';state.dir='asc';
    $('#route-search').value='';for(const id of ['filter-method','filter-declaration','filter-binding','filter-size'])$('#'+id).value='all';$('#size-metric').value='handlerBody';renderRoutes();$('.route-scroll').scrollTop=0;
  }
  function compareRoutes(a,b){
    if(state.sort==='size'){
      const x=a.sizes[state.metric].value,y=b.sizes[state.metric].value;
      if(x==null&&y==null)return a.registrationOrder-b.registrationOrder;
      if(x==null)return 1;if(y==null)return -1;
      return (x-y)*(state.dir==='asc'?1:-1)||a.registrationOrder-b.registrationOrder;
    }
    let x,y;if(state.sort==='order'){x=a.registrationOrder;y=b.registrationOrder;}else{x=a[state.sort];y=b[state.sort];}
    const result=x===y?0:x<y?-1:1;return result*(state.dir==='asc'?1:-1)||a.registrationOrder-b.registrationOrder;
  }
  function renderRoutes(){
    const priorScroll=$('.route-scroll').scrollTop;
    const predicate=groupDefs.find(g=>g[0]===state.group)[2];
    visibleRoutes=P.routes.filter(r=>predicate(r)&&(state.method==='all'||r.method===state.method)&&(state.decl==='all'||r.declarations.state===state.decl)&&(state.binding==='all'||r.bindings.includes(state.binding))&&(state.availability==='all'||r.sizes[state.metric].availability===state.availability)&&(!state.search||[r.path,r.method,r.handler.name,...r.bindings].join(' ').toLowerCase().includes(state.search))).sort(compareRoutes);
    const max=Math.max(1,...visibleRoutes.map(r=>r.sizes[state.metric].value||0));
    const body=visibleRoutes.map(r=>{
      const m=r.sizes[state.metric],schemaCount=Object.values(r.schemas).filter(Boolean).length;
      const row=el('tr',{class:'data-row'+(r.id===state.selected?' selected':''),'data-route-id':r.id,on:{click:e=>{if(e.target.closest('button,a'))return;openRoute(r.id);}}},
        el('td',{},el('span',{class:'registration'},String(r.registrationOrder).padStart(2,'0'))),
        el('td',{},methodTag(r.method)),
        el('td',{},el('button',{class:'route-link',title:r.path,'aria-label':'Open '+r.method+' '+r.path,on:{click:()=>openRoute(r.id)}},r.path),el('div',{class:'handler-sub'},r.handler.name,r.handler.sharedImplementation?icon('link'):null,r.handler.sharedImplementation?el('span',{title:'This implementation is used by more than one registration'},'shared'):null)),
        el('td',{},declarationTag(r.declarations)),
        el('td',{},el('span',{class:'ref-count',title:Object.values(r.schemas).filter(Boolean).join(', ')||'No recorded schema references'},schemaCount?icon('layers'):null,schemaCount?schemaCount+' refs':'—')),
        el('td',{},el('span',{class:'ref-count',title:r.bindings.join(', ')||'No recorded binding references'},r.bindings.length?icon('link'):null,r.bindings.length?r.bindings.length+' refs':'—')),
        el('td',{class:'size-cell',title:m.value==null?m.reason:exact(m.value)+' · illustrative '+metrics[state.metric]},m.value==null?el('span',{},el('span',{class:'size-unknown'},'—'),el('span',{class:'size-unknown-label'},'unavailable')):el('div',{},el('span',{class:'size-value'},bytes(m.value).split(' ')[0],el('span',{class:'size-unit'},' '+bytes(m.value).split(' ')[1])),el('div',{class:'size-bar-track','aria-hidden':'true'},el('div',{class:'size-bar-fill',style:'width:'+Math.max(m.value?2:0,m.value/max*100)+'%'})))),
        el('td',{},el('span',{class:'row-chevron'},icon('chevron-right')))
      );return row;
    });
    replace($('#route-body'),body);
    $('#route-empty').hidden=visibleRoutes.length!==0;
    $('#route-result-count').textContent=visibleRoutes.length+' of '+P.routes.length+' registrations'+(visibleRoutes.length===P.routes.length?' · complete fixture inventory':' · filtered view');
    $('#size-column-label').textContent=metrics[state.metric];
    $$('.scope-tab').forEach(b=>{b.classList.toggle('active',b.dataset.group===state.group);b.setAttribute('aria-pressed',String(b.dataset.group===state.group));});
    const activeCount=[state.method,state.decl,state.binding,state.availability].filter(v=>v!=='all').length;
    $('#filter-count').hidden=!activeCount;$('#filter-count').textContent=activeCount;
    const changed=activeCount||state.search||state.group!=='all'||state.sort!=='order'||state.metric!=='handlerBody'||state.dir!=='asc';
    $('#reset-routes').hidden=!changed;
    $$('thead th[id]', $('.route-table')).forEach(th=>{th.removeAttribute('aria-sort');const mark=$('.sort-mark',th);if(mark)mark.replaceChildren();});
    const selectedHeader=$('#th-'+state.sort);selectedHeader.setAttribute('aria-sort',state.dir==='asc'?'ascending':'descending');replace($('.sort-mark',selectedHeader),icon(state.dir==='asc'?'arrow-up':'arrow-down'));
    $('#sort-description').textContent=state.sort==='order'?'Registration order'+(state.dir==='desc'?' · reversed':''):state.sort==='size'?metrics[state.metric]+' · '+(state.dir==='desc'?'largest first':'smallest first')+' · unknowns last':(state.sort==='path'?'Route':'Method')+' · '+(state.dir==='asc'?'A–Z':'Z–A');
    $('.route-scroll').scrollTop=priorScroll;
  }
  function renderResources(){
    const root=$('#view-resources');
    const ledgerRows=A.sections.map(s=>el('tr',{},
      el('td',{},el('span',{class:'legend-item'},el('span',{class:'swatch segment-'+s.id}),s.label)),
      el('td',{},bytes(s.bytes)),el('td',{},exact(s.bytes))));
    ledgerRows.push(el('tr',{class:'total'},el('td',{},'Physical total'),el('td',{},bytes(A.bytes.value)),el('td',{},exact(A.bytes.value))));
    const artifactPanel=el('div',{class:'surface panel-pad'},
      el('div',{class:'panel-topline'},el('div',{},el('h3',{},A.name),el('p',{},'Physical file accounting · final module representation')),
        el('div',{class:'artifact-big'},bytes(A.bytes.value).split(' ')[0],el('span',{},bytes(A.bytes.value).split(' ')[1]))),
      ledger(true),el('table',{class:'ledger-table'},el('tbody',{},ledgerRows)),
      el('p',{class:'small-note'},'The sample ledger reconciles exactly. No Wasm binary was measured or bundled with this mockup.'));
    const sidebarPanel=el('div',{class:'surface panel-pad'},el('h3',{},'Inside the artifact'),kv([
      ['Code bodies',exact(A.accounting.codeBodyBytes)],['Code framing',exact(A.accounting.codeFramingBytes)],
      ['Embedded asset payload',exact(A.accounting.embeddedAssetPayloadBytes)],['Schema data',exact(A.accounting.schemaDataBytes)],
      ['Other data / framing',exact(A.accounting.otherDataAndFramingBytes)]
    ]),el('p',{class:'small-note'},'Body sizes exclude section framing. Resource rows below describe subsets of these same physical bytes—not extra bytes to add to the total.'));
    const sizeSortButton=el('button',{id:'resource-size-sort',on:{click:()=>{
      state.resourceDir=state.resourceSort==='size'&&state.resourceDir==='desc'?'asc':'desc';
      state.resourceSort='size';renderResourceRows();
    }}},'Retained payload',icon('arrow-down'));
    const resourceHead=el('thead',{},el('tr',{},
      el('th',{},'Resource'),el('th',{},'Kind / section'),el('th',{class:'numeric'},'Input bytes'),
      el('th',{class:'numeric',id:'resource-size-head'},sizeSortButton),el('th',{},'References')));
    const resourceTable=el('div',{class:'surface table-surface'},
      el('div',{class:'table-wrap'},el('table',{class:'inventory-table'},resourceHead,el('tbody',{id:'resource-body'}))),
      el('div',{class:'table-footer'},el('span',{},P.resources.length+' resources · '+P.application.embeddedAssetCount+' embedded assets'),el('span',{},'Shared payloads counted once')));
    const resourceSection=el('div',{class:'subsection'},
      el('div',{class:'subheading'},el('div',{},el('h3',{},'Resource inventory'),el('p',{},'Authored asset sizes and retained payloads are separate facts.')),
        button('Size definitions',openSizeHelp,'button subtle','info')),
      resourceTable);
    replace(root,
      sectionHeading('Resources & sizes','Account for the artifact before attributing it to individual routes.',P.resources.length,'Sample byte ledger'),
      el('div',{class:'two-column'},artifactPanel,sidebarPanel),resourceSection,
      el('div',{class:'reading-note'},icon('info'),el('p',{},'Resource size is program/build size. This report does not query KV state, enumerate stored objects, or include asset bodies.')));
    renderResourceRows();
  }
  function renderResourceRows(){
    if(state.resourceSort==='size'){replace($('#resource-size-sort'),'Retained payload',icon(state.resourceDir==='desc'?'arrow-down':'arrow-up'));$('#resource-size-head').setAttribute('aria-sort',state.resourceDir==='desc'?'descending':'ascending');}
    const list=[...P.resources];if(state.resourceSort==='size')list.sort((a,b)=>(a.retainedPayloadBytes.value-b.retainedPayloadBytes.value)*(state.resourceDir==='desc'?-1:1));
    const nodes=[];
    for(const r of list){
      const expanded=state.expandedResources.has(r.id);
      nodes.push(el('tr',{'data-resource-id':r.id},
        el('td',{},el('div',{class:'resource-name'},el('span',{class:'resource-icon'},icon(r.kind==='Embedded asset'?'file':r.kind==='Generated data'?'database':'code')),el('div',{},el('button',{'aria-expanded':expanded,'aria-controls':'resource-detail-'+r.id,on:{click:()=>{expanded?state.expandedResources.delete(r.id):state.expandedResources.add(r.id);renderResourceRows();document.querySelector('[data-resource-id="'+r.id+'"] button').focus({preventScroll:true});}}},r.name),el('div',{class:'secondary'},r.encoding)))),
        el('td',{},el('span',{class:'kind-tag'},r.kind),el('div',{class:'secondary'},r.section+' section')),
        el('td',{class:'numeric',title:r.inputBytes.value==null?r.inputBytes.reason:exact(r.inputBytes.value)},r.inputBytes.value==null?'N/A':bytes(r.inputBytes.value)),
        el('td',{class:'numeric',title:exact(r.retainedPayloadBytes.value)+' · fixture value'},bytes(r.retainedPayloadBytes.value)),
        el('td',{},el('span',{class:'ref-count'},r.routeRefs.length?r.routeRefs.length+' routes':'Group-level'))));
      if(expanded){
        const detail=el('div',{class:'resource-detail',id:'resource-detail-'+r.id},el('div',{},el('h4',{},'RESOURCE FACTS'),el('p',{},r.description),el('p',{class:'small-note'},r.notes),r.source.path?el('div',{class:'code-location'},'Illustrative source · '+r.source.path):null,el('p',{class:'small-note'},'Retained payload: '+exact(r.retainedPayloadBytes.value))),el('div',{},el('h4',{},'RECORDED REFERENCES'),r.routeRefs.length?routeChips(r.routeRefs):el('p',{},'Mapped at resource-group level; route-level references are not supplied.')));
        nodes.push(el('tr',{class:'fold-row'},el('td',{colspan:5},detail)));
      }
    }
    replace($('#resource-body'),nodes);
  }
  function schemaSortHead(key,label){
    return el('th',{class:key==='name'?'':'numeric','data-schema-sort':key},el('button',{class:'schema-sort-button',on:{click:()=>{
      state.schemaDir=state.schemaSort===key?(state.schemaDir==='desc'?'asc':'desc'):(key==='name'?'asc':'desc');
      state.schemaSort=key;renderSchemaRows();
    }}},label,el('span',{class:'sort-caret','aria-hidden':'true'},'↕')));
  }
  function renderSchemas(){
    const root=$('#view-schemas');
    const search=el('input',{type:'search',placeholder:'Find schemas or field names…','aria-label':'Search schemas and fields',on:{input:e=>{state.schemaSearch=e.target.value.toLowerCase();renderSchemaRows();}}});
    search.value=state.schemaSearch;
    const keys=P.schemas.reduce((n,s)=>n+s.structure.topLevelKeys,0), required=P.schemas.reduce((n,s)=>n+s.structure.requiredKeys,0);
    replace(root,
      sectionHeading('Schema inventory','Comparable structural facts for declared contracts.',P.schemas.length,'Fixture shape · not Wasm size'),
      el('div',{class:'schema-metric-strip'},
        el('div',{},el('span',{class:'schema-metric-label'},'Schemas'),el('strong',{},P.schemas.length)),
        el('div',{},el('span',{class:'schema-metric-label'},'Top-level keys'),el('strong',{},keys)),
        el('div',{},el('span',{class:'schema-metric-label'},'Required keys'),el('strong',{},required))),
      note('Shape bytes = UTF-8 size of each synthetic canonical schema descriptor; useful for comparison, not compiled validator or Wasm bytes. Generated code attribution remains unavailable.'),
      el('label',{class:'search-box inventory-search'},icon('search'),search),
      el('div',{class:'surface table-surface'},el('div',{class:'table-wrap'},el('table',{class:'inventory-table schema-table'},
        el('caption',{class:'sr-only'},'Illustrative schema properties, descriptor sizes and route references; activate a schema name to view fields and evidence.'),
        el('thead',{},el('tr',{},schemaSortHead('name','Schema'),schemaSortHead('keys','Keys'),schemaSortHead('required','Required'),schemaSortHead('descriptor','Shape bytes'),schemaSortHead('refs','Routes'),el('th',{class:'numeric',title:'Per-schema generated Wasm bytes are unavailable'},'Generated'))),
        el('tbody',{id:'schema-body'}))),
      el('div',{class:'table-footer'},el('span',{id:'schema-count'}),el('span',{},'Structural descriptor ≠ executable contribution'))));
    renderSchemaRows();
  }
  function renderSchemaRows(){
    const query=state.schemaSearch;
    const list=P.schemas.filter(s=>(s.id+' '+s.summary+' '+s.structure.fields.map(f=>f.name+' '+f.type).join(' ')).toLowerCase().includes(query));
    const key=state.schemaSort, dir=state.schemaDir==='desc'?-1:1;
    const get=s=>key==='keys'?s.structure.topLevelKeys:key==='required'?s.structure.requiredKeys:key==='descriptor'?s.structure.descriptorBytes.value:key==='refs'?s.routeRefs.length:s.id;
    list.sort((a,b)=>{const av=get(a),bv=get(b);const result=typeof av==='string'?av.localeCompare(bv):av-bv;return result?result*dir:a.id.localeCompare(b.id);});
    const largest=Math.max(1,...P.schemas.map(s=>s.structure.descriptorBytes.value));
    const nodes=[];
    for(const s of list){
      const expanded=state.expandedSchemas.has(s.id),struct=s.structure;
      nodes.push(el('tr',{'data-schema-id':s.id,class:expanded?'schema-row-open':''},
        el('td',{},el('button',{class:'schema-expand mono','data-schema-id':s.id,'aria-expanded':expanded,'aria-controls':'schema-detail-'+s.id,on:{click:()=>{
          expanded?state.expandedSchemas.delete(s.id):state.expandedSchemas.add(s.id);
          renderSchemaRows();const target=$$('.schema-expand').find(b=>b.dataset.schemaId===s.id);target?.focus({preventScroll:true});
        }}},icon(expanded?'chevron-down':'chevron-right'),s.id),el('div',{class:'secondary schema-summary'},s.summary)),
        el('td',{class:'numeric',title:'Immediate object properties only'},struct.topLevelKeys),
        el('td',{class:'numeric',title:'Required immediate properties'},struct.requiredKeys),
        el('td',{class:'numeric',title:exact(struct.descriptorBytes.value)+' · '+struct.descriptorBytes.method},
          el('div',{class:'schema-byte-value'},bytes(struct.descriptorBytes.value)),
          el('div',{class:'schema-bar',role:'presentation'},el('span',{style:'width:'+Math.max(3,100*struct.descriptorBytes.value/largest).toFixed(1)+'%'}))),
        el('td',{class:'numeric'},s.routeRefs.length),
        el('td',{class:'numeric size-unknown',title:s.generatedBytes.reason},'—')));
      if(expanded){
        const fieldRows=struct.fields.map(f=>el('tr',{},el('td',{},el('code',{},f.name)),el('td',{},el('code',{},f.type)),el('td',{},f.required?el('span',{class:'required-key'},'Required'):el('span',{class:'dim'},'Optional'))));
        const detail=el('div',{class:'schema-detail',id:'schema-detail-'+s.id},
          el('div',{},el('h4',{},'TOP-LEVEL SHAPE'),
            el('p',{class:'schema-detail-desc'},struct.topLevelKeys+' keys · '+struct.requiredKeys+' required. Nested field internals are not expanded in this fixture.'),
            el('table',{class:'schema-property-table'},el('thead',{},el('tr',{},el('th',{},'Property'),el('th',{},'Type'),el('th',{},'Constraint'))),el('tbody',{},fieldRows))),
          el('div',{},el('h4',{},'REFERENCE & PROVENANCE'),
            kv([['Source (illustrative)',el('code',{},s.source.path+':'+s.source.line)],['Descriptor bytes',el('code',{},exact(struct.descriptorBytes.value))],['Encoding',el('code',{},struct.descriptorBytes.representation)],['Generated validator',el('span',{class:'dim'},'Unavailable · grouped code')]]),
            el('h4',{class:'schema-routes-label'},'RECORDED ROUTE REFERENCES'),routeChips(s.routeRefs),
            el('p',{class:'small-note'},'The descriptor size is computed from the included descriptor object using canonical UTF-8 JSON; it is not a build artifact measurement.')));
        nodes.push(el('tr',{class:'fold-row schema-detail-row'},el('td',{colspan:6},detail)));
      }
    }
    if(!list.length)nodes.push(el('tr',{},el('td',{colspan:6,class:'empty-state'},'No matching schemas or field names.')));
    replace($('#schema-body'),nodes);
    $('#schema-count').textContent=list.length+' of '+P.schemas.length+' schemas';
    $$('[data-schema-sort]').forEach(h=>{
      const active=h.dataset.schemaSort===state.schemaSort;
      h.setAttribute('aria-sort',active?(state.schemaDir==='desc'?'descending':'ascending'):'none');
      const arrow=$('.sort-caret',h);if(arrow)arrow.textContent=active?(state.schemaDir==='desc'?'↓':'↑'):'↕';
    });
  }
  function renderBindings(){
    replace($('#view-bindings'),sectionHeading('Binding inventory','Logical dependencies referenced by the application.',P.bindings.length,'Values are omitted'),note('Declared, referenced, and bound are different facts. A route reference is not a per-route grant; a profile mapping is not a live service check.'),el('div',{class:'binding-grid'},P.bindings.map(b=>el('article',{class:'surface binding-card',id:'binding-'+b.id},el('div',{class:'binding-head'},el('div',{class:'binding-title'},icon(b.kind==='KV store'?'database':b.kind==='Secret'?'key':'link'),el('h3',{},b.id)),el('span',{class:'kind-tag'},b.kind)),el('p',{},b.description),el('div',{class:'binding-state'},el('div',{},'Declared',el('span',{},'Yes · fixture')),el('div',{},'Referenced',el('span',{},b.routeRefs.length+' routes')),el('div',{},'Profile mapping',el('span',{},'Bound · sample'))),el('details',{class:'details-block'},el('summary',{},'View route references'),el('div',{class:'details-body'},routeChips(b.routeRefs))),el('p',{class:'small-note'},'No live verification. '+(b.kind==='Secret'?'Secret value is not present in the capsule.':'Illustrative source: '+b.source.path+':'+b.source.line))))));
  }
  function coverageRow(label,value,desc){return el('div',{class:'coverage-line'},el('div',{},label,el('span',{class:'coverage-status'},value)),el('p',{},desc));}
  function renderEvidence(){
    const identity=el('div',{class:'surface panel-pad'},el('h3',{},'Snapshot identity'),kv([
      ['Evidence type','Synthetic design fixture'],['Application','Chat App · illustrative application'],['Profile / target','edge · Fastly · wasm32'],['Source revision','Unavailable — no repository read'],['Artifact hash','Unavailable — no artifact'],['Viewer version','0.1'],['Fixture schema','Provisional · reportVersion 1'],['Capsule SHA-256',el('code',{},P.evidenceHash.value)]
    ]),el('p',{class:'small-note'},'The hash identifies this fixture capsule. It is not a signature, a production artifact checksum, or a security attestation.'));
    const coverage=el('div',{class:'surface panel-pad'},el('h3',{},'What this capsule contains'),coverageRow('Route inventory',P.routes.length+' / '+P.application.registrationCount,'Complete within the fixture only.'),coverageRow('Handler body mappings',P.coverage.handlerMapping.available+' / '+P.coverage.handlerMapping.total,'Includes two registrations of the same mapped handler.'),coverageRow('Reachability roots',P.coverage.reachability.available+' / '+P.coverage.reachability.total,'Own / Reachable / Shared are unavailable on four routes.'),coverageRow('Auth declarations',P.coverage.declarationMetadata.available+' / '+P.coverage.declarationMetadata.total,'One not declared; one unavailable. No policy inference.'),coverageRow('Node / Wasm parity','Not recorded','No test result is implied by a resolved target.'),coverageRow('Boot time / peak memory','Not recorded','No runtime or benchmark data has been collected.'));
    const observations=el('div',{class:'subsection'},el('div',{class:'subheading'},el('div',{},el('h3',{},'Recorded observations'),el('p',{},'Coverage and structure only. No recommendation or severity score.'))),el('div',{class:'observations'},P.observations.map(o=>el('article',{class:'surface observation'},icon(o.kind==='structure'?'link':'info'),el('div',{},el('h3',{},o.title),el('p',{},o.summary),routeChips(o.routeRefs),el('div',{class:'observation-meta'},o.id+' · '+o.source))))));
    const provenance=el('details',{class:'details-block'},el('summary',{},'Capsule provenance & export boundary'),el('div',{class:'details-body'},el('pre',{},JSON.stringify(P.provenance,null,2))));
    const other=el('details',{class:'details-block'},el('summary',{},'Other modeled entries · 2'),el('div',{class:'details-body'},el('pre',{},JSON.stringify(P.entries,null,2))));
    replace($('#view-evidence'),sectionHeading('Evidence & provenance','What is recorded, what is missing, and where it came from.',null,'Fixture data only'),el('div',{class:'two-column'},identity,coverage),observations,provenance,other,el('div',{class:'subsection'},button('Open complete JSON',openRaw,'button subtle','code'),' ',button('Export fixture capsule',downloadCapsule,'button subtle','download')));
  }
  function showView(view){
    const legal=navigation.some(n=>n[0]===view);if(!legal)view='routes';
    state.view=view;
    $$('.view').forEach(v=>v.hidden=v.id!=='view-'+view);
    $$('.nav-link').forEach(a=>{const active=a.dataset.view===view;a.classList.toggle('active',active);active?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');});
    if(view==='routes')renderRoutes();
    if(view==='resources')renderResources();
    if(view==='schemas')renderSchemas();
    if(view==='bindings')renderBindings();
    if(view==='evidence')renderEvidence();
  }
  function navigate(view){location.hash=view;}
  function openRoute(id){if(!routeById(id))return;location.hash='routes/'+id;}
  function closeDrawer(updateHash=true){
    if($('#route-drawer').hidden)return;
    const closedRouteId=state.selected;
    $('#route-drawer').hidden=true;$('#drawer-backdrop').hidden=true;state.selected=null;
    setPageInert(false);document.body.style.overflow='';renderRoutes();
    if(updateHash)history.replaceState(null,'','#routes');
    if(updateHash){const routeButton=$('[data-route-id="'+closedRouteId+'"] .route-link');if(routeButton)routeButton.focus({preventScroll:true});else if(lastDrawerFocus&&lastDrawerFocus.isConnected)lastDrawerFocus.focus({preventScroll:true});}
  }
  function setPageInert(value){$('.workspace').inert=value;$('.sidebar').inert=value;}
  function displayDrawer(id){
    const r=routeById(id);if(!r)return;
    const wasHidden=$('#route-drawer').hidden;
    if(wasHidden){lastDrawerFocus=document.activeElement;state.drawerTab='facts';}
    state.selected=id;$('#route-drawer').hidden=false;$('#drawer-backdrop').hidden=false;setPageInert(true);document.body.style.overflow='hidden';
    renderDrawer();renderRoutes();
    if(wasHidden)$('#drawer-close').focus({preventScroll:true});
  }
  function detailSection(label,...nodes){return el('section',{class:'detail-section'},heading(label),...nodes);}
  function renderDrawer(){
    const r=routeById(state.selected);if(!r)return;
    $('#drawer-kicker').textContent='REGISTRATION '+String(r.registrationOrder).padStart(2,'0')+' / '+P.routes.length+' · FIXTURE';
    const index=visibleRoutes.findIndex(x=>x.id===r.id);$('#drawer-previous').disabled=index<=0;$('#drawer-next').disabled=index<0||index===visibleRoutes.length-1;
    const tabs=el('div',{class:'drawer-tabs',role:'tablist','aria-label':'Route detail views'},[['facts','Resolved facts'],['size','Size attribution'],['evidence','Evidence trail']].map(([id,label])=>el('button',{class:'drawer-tab'+(state.drawerTab===id?' active':''),role:'tab',tabindex:state.drawerTab===id?0:-1,'aria-selected':state.drawerTab===id,'aria-controls':'drawer-panel',id:'drawer-tab-'+id,on:{click:()=>{state.drawerTab=id;renderDrawer();$('#drawer-tab-'+id).focus({preventScroll:true});}}},label)));
    tabs.addEventListener('keydown',event=>{const ids=['facts','size','evidence'];let index=ids.indexOf(state.drawerTab);if(event.key==='ArrowRight')index=(index+1)%3;else if(event.key==='ArrowLeft')index=(index+2)%3;else if(event.key==='Home')index=0;else if(event.key==='End')index=2;else return;event.preventDefault();state.drawerTab=ids[index];renderDrawer();$('#drawer-tab-'+state.drawerTab).focus({preventScroll:true});});
    const panel=el('div',{id:'drawer-panel',role:'tabpanel','aria-labelledby':'drawer-tab-'+state.drawerTab});
    if(state.drawerTab==='facts'){
      panel.append(
        detailSection('Declarations',el('div',{class:'declaration-card'},declarationTag(r.declarations),el('p',{},r.declarations.note))),
        detailSection('Resolved composition',el('ol',{class:'step-list'},r.composition.map((step,i)=>el('li',{},el('span',{class:'step-num'},String(i+1).padStart(2,'0')),step))),el('p',{class:'small-note'},'Composition order is static metadata, not a recorded execution trace. Conditional behavior is not inferred.')),
        detailSection('Schema references',...Object.entries(r.schemas).map(([role,id])=>id?el('div',{class:'detail-ref'},el('div',{},el('div',{class:'ref-main'},id),el('div',{class:'ref-sub'},role==='request'?'Request contract':'Response contract')),el('button',{'aria-label':'Open schema '+id,title:'Open schema inventory',on:{click:()=>{state.schemaSearch=id.toLowerCase();navigate('schemas');}}},icon('arrow-up-right'))):el('div',{class:'kv-row'},el('span',{class:'dim'},role==='request'?'Request schema':'Response schema'),el('span',{class:'dim'},'No reference recorded')))),
        detailSection('Binding references',...(r.bindings.length?r.bindings.map(name=>{const b=P.bindings.find(b=>b.id===name);return el('div',{class:'detail-ref'},el('div',{},el('div',{class:'ref-main'},name),el('div',{class:'ref-sub'},b.kind+' · bound in sample profile')),el('button',{'aria-label':'Open binding '+name,on:{click:()=>navigate('bindings')}},icon('arrow-up-right')));}):[el('p',{},'No binding references are recorded for this route.')]),el('p',{class:'small-note'},'References describe usage, not host-enforced per-route grants.')),
        detailSection('Declaration source',el('div',{class:'source-trail'},el('div',{class:'trail-label'},'ILLUSTRATIVE SOURCE LOCATION'),el('div',{class:'trail-value'},r.source.path+':'+r.source.line)),el('p',{class:'small-note'},'Source paths and line numbers are fixture data, not links into the reference application repository.'))
      );
    }else if(state.drawerTab==='size'){
      const grid=el('div',{class:'size-grid'},Object.entries(metrics).map(([key,label])=>{const m=r.sizes[key];return el('div',{},el('div',{class:'size-grid-label'},label),el('div',{class:'size-grid-value'},bytes(m.value)),el('div',{class:'size-grid-exact'},m.value==null?'Unavailable':exact(m.value)+' · sample'));}));
      panel.append(grid);
      if(r.handler.sharedImplementation)panel.append(note('This body is shared by GET / and GET /chat. Each row describes the same implementation; do not add the two body values.'));
      if(r.sizes.own.value==null)panel.append(el('div',{class:'subsection'},note(r.sizes.own.reason)));
      else panel.append(el('p',{class:'small-note'},'Modeled relationship: '+exact(r.sizes.own.value)+' own + '+exact(r.sizes.shared.value)+' shared = '+exact(r.sizes.reachable.value)+' reachable. Code only; resources and host imports are not included.'));
      panel.append(sizeDefinitions(),detailSection('Measurement basis',kv([['Representation','Final Wasm code bodies'],['Basis','Synthetic fixture · models measured data'],['Physical artifact',A.name+' · '+bytes(A.bytes.value)+' sample'],['Binary supplied','No']]),el('p',{class:'small-note'},'These are structural byte counts, not CPU cost, memory usage, execution frequency, or guaranteed deletion savings.')));
    }else{
      panel.append(note('All evidence in this design is authored fixture data. These records demonstrate traceability, not actual compiler output.'));
      for(const id of r.evidenceRefs){const ev=P.evidence.find(e=>e.id===id);panel.append(el('article',{class:'evidence-record'},el('h4',{},ev.id),el('p',{},ev.summary),kv([['Producer',ev.producer],['Modeled basis',ev.modelsBasis],['Coverage',ev.coverage]]),el('p',{},ev.note),ev.source?el('div',{class:'secondary mono'},ev.source.path+':'+ev.source.line):null));}
      panel.append(detailSection('Traceability chain',el('div',{class:'source-trail'},el('div',{class:'trail-label'},'DECLARATION'),el('div',{class:'trail-value'},r.source.path+':'+r.source.line)),el('div',{class:'source-trail'},el('div',{class:'trail-label'},'REGISTRATION / HANDLER'),el('div',{class:'trail-value'},r.id+' → '+r.handler.id)),el('div',{class:'source-trail'},el('div',{class:'trail-label'},'CAPSULE IDENTITY'),el('div',{class:'trail-value'},P.evidenceHash.value.slice(0,24)+'…'))));
      panel.append(el('details',{class:'details-block'},el('summary',{},'Raw route record'),el('div',{class:'details-body'},el('pre',{},JSON.stringify(r,null,2)))));
    }
    replace($('#drawer-content'),el('div',{class:'drawer-method-line'},methodTag(r.method),el('span',{class:'kind-tag'},r.group)),el('h2',{class:'drawer-title',id:'drawer-title'},r.path),el('div',{class:'drawer-handler'},icon('code'),r.handler.name,r.handler.sharedImplementation?el('span',{class:'kind-tag'},'shared implementation'):null),tabs,panel);
  }
  function sizeDefinitions(){
    return el('div',{class:'size-explanation'},[
      ['Handler body','Final function bodies mapped to this handler. Shared implementations can appear in more than one route row.'],
      ['Own (exclusive reachable code)','Reachable code bodies not reached by another modeled root. This is not the same metric as the direct handler body.'],
      ['Reachable','Distinct code bodies reachable from the route root under the stated mapping method. Shared bodies are included once within this route.'],
      ['Shared','The portion of this route’s reachable code also reached from another modeled root. Shared = Reachable − Own.']
    ].map(([title,text])=>el('div',{class:'size-definition'},el('h4',{},title),el('p',{},text))));
  }
  function openModal(title,eyebrow,content){
    lastModalFocus=document.activeElement;$('#modal-title').textContent=title;$('#modal-eyebrow').textContent=eyebrow;replace($('#modal-content'),content);$('#modal-backdrop').hidden=false;$('#modal').hidden=false;setPageInert(true);$('#route-drawer').inert=true;document.body.style.overflow='hidden';$('#modal-close').focus({preventScroll:true});
  }
  function closeModal(){
    if($('#modal').hidden)return;$('#modal').hidden=true;$('#modal-backdrop').hidden=true;$('#route-drawer').inert=false;const drawerOpen=!$('#route-drawer').hidden;setPageInert(drawerOpen);document.body.style.overflow=drawerOpen?'hidden':'';if(lastModalFocus&&lastModalFocus.isConnected)lastModalFocus.focus({preventScroll:true});
  }
  function openRaw(){
    const pre=el('pre',{class:'raw-json',tabindex:0,'aria-label':'Complete fixture capsule JSON'},JSON.stringify(P,null,2));
    const copy=async()=>{try{await navigator.clipboard.writeText(canonicalJson);toast('Canonical fixture JSON copied.');}catch{const range=document.createRange();range.selectNodeContents(pre);const s=window.getSelection();s.removeAllRanges();s.addRange(range);toast('JSON selected. Use your device’s copy action, or export the capsule.');}};
    openModal('The evidence capsule','ONE PAYLOAD · ALL VIEWS',[el('div',{class:'raw-toolbar'},el('p',{},'Complete inventory. View filters never remove evidence.'),el('div',{class:'raw-actions'},button('Copy JSON',copy,'button subtle','copy'),button('Export',downloadCapsule,'button subtle','download'))),pre,el('p',{class:'small-note'},'Schema is provisional for design review. SHA-256 covers canonical JSON excluding evidenceHash; this identifies only the fixture.')]);
  }
  function openSizeHelp(){openModal('One artifact. Different size views.','READING BYTE EVIDENCE',[el('p',{class:'lead'},'The physical ledger answers “how large is the file?” Route attribution answers “which code bodies relate to this handler?” Those totals must not be added together.'),sizeDefinitions(),el('h3',{},'Resource input ≠ retained payload'),el('p',{},'Input bytes describe an authored asset. Retained payload describes its mapped representation in the artifact. Shared assets are counted once in the physical ledger, regardless of reference count.'),note('Unavailable means the evidence was not supplied or the mapping is unsupported. It never means zero. Numeric sorting places unavailable values last in both directions.'),el('p',{class:'small-note'},'All values here are synthetic. Sizes are displayed in binary B / KiB / MiB; exact bytes are retained in the capsule and in details.')]);}
  function openDesign(){
    const principles=[
      ['01','Routes are the anchor','Readable paths and handler identity first. Declaration, schema, binding and size summaries stay compact.'],
      ['02','Detail is a deliberate action','A route opens a drawer with facts, size attribution and an evidence trail. Compiler plumbing remains inspect’s territory.'],
      ['03','Quiet, technical, navigable','Slate surfaces, restrained color and tabular numbers. Compare schema keys and descriptor sizes without confusing them with generated Wasm bytes.'],
      ['04','The capsule is the product','One embedded JSON payload drives every view. Offline, framework-free, and complete when exported.']
    ];
    openModal('Slate · route-first evidence','DESIGN DIRECTION 0.1 / REVIEW CANDIDATE',[
      el('p',{class:'lead'},'An application report, not an operations dashboard. This mockup locks the visual vocabulary and interaction shape before any compiler or CLI work begins.'),
      el('div',{class:'design-principles'},principles.map(([n,h,p])=>el('div',{class:'design-principle'},el('span',{},n),el('h3',{},h),el('p',{},p)))),
      el('h3',{},'Chat App is the reference shape—not measured data'),el('p',{},P.context.disclaimer),
      kv([['Fixture contents','24 registrations · 23 handlers · 20 schemas · 5 bindings · 8 resources'],['Important edge cases','Shared handler, missing mappings, absent declarations, unrecorded tests'],['Review before the sprint','Density, terminology, drill-down depth, and evidence visibility'],['Not included','Live collection, compiler analysis, diffing, scores, or recommendations']]),
      el('div',{class:'design-footer'},'Readiness means the design is ready to review—not that report has been implemented. The fixture schema remains provisional until the implementation contract is agreed.')
    ]);
  }
  function applyTheme(theme){document.documentElement.dataset.theme=theme;replace($('#theme-button'),icon(theme==='dark'?'sun':'moon'));$('#theme-button').setAttribute('aria-label','Switch to '+(theme==='dark'?'light':'dark')+' theme');$('#theme-button').title='Switch to '+(theme==='dark'?'light':'dark')+' theme';}
  function onHash(){
    const parts=location.hash.slice(1).split('/');const view=navigation.some(x=>x[0]===parts[0])?parts[0]:'routes';const route=parts[1]&&routeById(parts[1]);
    if(view!=='routes'||!route)closeDrawer(false);
    const changedView=view!==state.view;showView(view);if(changedView)window.scrollTo(0,0);
    if(view==='routes'&&route)displayDrawer(route.id);
    if(view==='routes'&&!route&&pendingSearchFocus){pendingSearchFocus=false;$('#route-search').focus();}
  }
  function trapFocus(event){
    const active=!$('#modal').hidden?$('#modal'):!$('#route-drawer').hidden?$('#route-drawer'):null;
    if(!active||event.key!=='Tab')return;
    const focusables=$$('button:not([disabled]),a[href],input,select,summary,[tabindex="0"]',active).filter(x=>!x.hidden&&x.getClientRects().length);
    if(!focusables.length){event.preventDefault();active.focus();return;}
    const first=focusables[0],last=focusables[focusables.length-1];
    if(event.shiftKey&&(document.activeElement===first||!active.contains(document.activeElement))){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  }
  // All payload strings are added through text nodes or safe attributes, never HTML interpolation.
  $$('[data-icon]').forEach(n=>replace(n,icon(n.dataset.icon)));
  buildNavigation();drawSummary();populateFilters();
  let theme;try{theme=localStorage.getItem('pulse-report-theme');}catch{}
  if(!['dark','light'].includes(theme))theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';applyTheme(theme);
  $('#theme-button').addEventListener('click',()=>{const t=document.documentElement.dataset.theme==='dark'?'light':'dark';applyTheme(t);try{localStorage.setItem('pulse-report-theme',t);}catch{}});
  $('#export-button').addEventListener('click',downloadCapsule);$('#raw-button').addEventListener('click',openRaw);$('#hash-button').addEventListener('click',()=>navigate('evidence'));
  $('#design-button').addEventListener('click',openDesign);$('#fixture-about').addEventListener('click',openDesign);$('#size-help').addEventListener('click',openSizeHelp);
  // On narrow screens the fixture badge provides access to design notes as well.
  const badge=$('.fixture-badge');badge.setAttribute('role','button');badge.tabIndex=0;badge.title='About the design fixture';badge.addEventListener('click',openDesign);badge.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openDesign();}});
  $('#filter-toggle').addEventListener('click',()=>{const open=$('#route-filters').hidden;$('#route-filters').hidden=!open;$('#filter-toggle').setAttribute('aria-expanded',String(open));});
  $('#route-search').addEventListener('input',readRouteFilters);
  for(const id of ['filter-method','filter-declaration','filter-binding','filter-size'])$('#'+id).addEventListener('change',readRouteFilters);
  $('#size-metric').addEventListener('change',e=>{state.metric=e.target.value;renderRoutes();});
  $$('[data-sort]').forEach(b=>b.addEventListener('click',()=>{const key=b.dataset.sort;state.dir=state.sort===key?(state.dir==='asc'?'desc':'asc'):(key==='size'?'desc':'asc');state.sort=key;renderRoutes();$('.route-scroll').scrollTop=0;}));
  $('#reset-routes').addEventListener('click',resetRoutes);$('#empty-reset').addEventListener('click',resetRoutes);
  $('#drawer-close').addEventListener('click',()=>closeDrawer());$('#drawer-backdrop').addEventListener('click',()=>closeDrawer());
  $('#drawer-previous').addEventListener('click',()=>{const i=visibleRoutes.findIndex(r=>r.id===state.selected);if(i>0)openRoute(visibleRoutes[i-1].id);});
  $('#drawer-next').addEventListener('click',()=>{const i=visibleRoutes.findIndex(r=>r.id===state.selected);if(i>=0&&i<visibleRoutes.length-1)openRoute(visibleRoutes[i+1].id);});
  $('#modal-close').addEventListener('click',closeModal);$('#modal-backdrop').addEventListener('click',closeModal);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){if(!$('#modal').hidden)closeModal();else if(!$('#route-drawer').hidden)closeDrawer();else if(!$('#route-filters').hidden){$('#route-filters').hidden=true;$('#filter-toggle').setAttribute('aria-expanded','false');}}
    if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&$('#modal').hidden&&$('#route-drawer').hidden){e.preventDefault();if(state.view!=='routes'){pendingSearchFocus=true;navigate('routes');}else $('#route-search').focus();}
    trapFocus(e);
  });
  window.addEventListener('hashchange',onHash);onHash();
})();
