'use strict';
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clone = x => JSON.parse(JSON.stringify(x));
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  const APP = {name:'PFU Studio', version:'1.2.0', standard:'1.0', author:'Rami Nassar', company:'BIM architects & consultants', email:'raminassar.arch@gmail.com', year:'2026', credit:'© 2026 Rami Nassar', tagline:'Program funkcjonalno-użytkowy — od potrzeb do dokumentu', edition:'Wersja przeglądarkowa', sharedWith:'PAB cyfrowa'};
  const DEMO_USERS = [{login:'Rami93', password:'test', display:'Rami Nassar'}];
  const SESSION_KEY = 'pfu-session';
  const MAX_PROJECTS = 10;
  const icons = {
    projects:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 9h18M8 5V3m8 2V3"/>',
    template:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8m-8 4h5"/>',
    help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 8.7a2.5 2.5 0 1 1 3.4 2.4c-.9.4-.9 1-.9 2M12 17h.01"/>',
    folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
    arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',back:'<path d="M19 12H5m6-6-6 6 6 6"/>',
    download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
    check:'<path d="m5 12 4 4L19 6"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',
    more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    edit:'<path d="m16 3 5 5-13 13H3v-5zM13 6l5 5"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    settings:'<path d="M12 3v3m0 12v3M3 12h3m12 0h3M6 6l2 2m8 8 2 2M6 18l2-2m8-8 2-2"/><circle cx="12" cy="12" r="5"/>',
    archive:'<path d="M4 7v14h16V7M3 3h18v4H3zM9 12h6"/>',copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
    lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
    user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
    exit:'<path d="M10 3H4v18h6m5-5 4-4-4-4M8 12h12"/>',save:'<path d="M5 3h12l4 4v14H3V3h2zm2 0v6h9V3M7 21v-7h10v7"/>',
    file:'<path d="M14 2H5v20h14V7zM14 2v5h5M8 12h8m-8 4h8"/>',shield:'<path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z"/><path d="m8 12 3 3 5-6"/>',
    info:'<circle cx="12" cy="12" r="10"/><path d="M12 16v-4m0-4h.01"/>',
  };
  const iconTone = {
    plus:'ico-new', upload:'ico-import', download:'ico-backup', save:'ico-save',
    help:'ico-help', settings:'ico-settings', exit:'ico-exit', folder:'ico-folder',
    user:'ico-user', lock:'ico-user', check:'ico-ok', close:'ico-danger',
    search:'ico-search', projects:'ico-projects', template:'ico-template',
    edit:'ico-edit', eye:'ico-view', archive:'ico-archive', copy:'ico-copy',
    shield:'ico-shield', arrow:'ico-arrow', back:'ico-back', more:'ico-more', file:'ico-file', info:'ico-help'
  };
  const icon = (n, cls='') => `<svg aria-hidden="true" class="icon ${cls} ${iconTone[n]||''}" viewBox="0 0 24 24">${icons[n] || icons.file}</svg>`;
  const state = {page:'projects',tab:'editor',template:null,projects:[],templates:[],project:null,section:'cover',showHelp:true,projectFilter:'active',projectSearch:'',outlineSearch:'',app:{},dirty:false,saving:false,saveError:'',saveConflict:null,editSerial:0,modal:null,auth:null,loginError:''};
  let token = new URLSearchParams(location.hash.slice(1)).get('token') || sessionStorage.getItem('pfu-token') || '';
  if(token){sessionStorage.setItem('pfu-token', token);history.replaceState(null,'',location.pathname);}
  let saveTimer, savingPromise, toastTimer;

  function readSession(){try{const raw=sessionStorage.getItem(SESSION_KEY)||localStorage.getItem(SESSION_KEY);if(!raw)return null;const s=JSON.parse(raw);return s&&s.login?s:null;}catch{return null;}}
  function writeSession(session,remember){sessionStorage.removeItem(SESSION_KEY);localStorage.removeItem(SESSION_KEY);(remember?localStorage:sessionStorage).setItem(SESSION_KEY,JSON.stringify(session));}
  function clearSession(){sessionStorage.removeItem(SESSION_KEY);localStorage.removeItem(SESSION_KEY);}
  function currentUser(){return state.auth;}
  function loginUser(login,password,remember){
    const found=DEMO_USERS.find(u=>u.login.toLowerCase()===String(login||'').trim().toLowerCase()&&u.password===String(password||''));
    if(!found) return null;
    const session={login:found.login,display:found.display,at:new Date().toISOString()};
    writeSession(session,remember); state.auth=session; state.loginError=''; return session;
  }
  function logoutUser(){clearSession(); state.auth=null; state.page='projects'; state.project=null; state.modal=null; renderLogin('');}
  function projectCount(){return state.projects.length;}
  function canCreateProject(){return projectCount() < MAX_PROJECTS;}
  const date = (v, time=false) => v ? new Date(v).toLocaleString('pl-PL',time?{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}:{day:'2-digit',month:'2-digit',year:'numeric'}) : '—';
  const bytes = n => n > 1048576 ? (n/1048576).toFixed(1)+' MB' : Math.max(1,Math.round(n/1024))+' KB';
  const groups = {meta:'Dane dokumentu',opis:'A · Część opisowa',informacje:'B · Część informacyjna',moduly:'C · Moduły branżowe',karty:'D · Karty i zestawienia',pomoc:'Materiały pomocnicze'};

  async function api(path, options={}) {
    const headers = {'X-PFU-Token':token, ...(options.headers||{})};
    if(options.body && !(options.body instanceof FormData) && typeof options.body!=='string'){
      options.body=JSON.stringify(options.body);headers['Content-Type']='application/json';
    }
    const r=await fetch(path,{...options,headers,cache:'no-store'});
    if(!r.ok){let msg;try{msg=(await r.json()).error;}catch{} const e=new Error(msg||`Nie udało się wykonać operacji (${r.status}).`);e.status=r.status;throw e;}
    if(options.raw)return r;
    if(r.status===204)return null;
    return r.json();
  }
  function toast(text,error=false){const t=$('#toast');t.textContent=text;t.className='show'+(error?' error':'');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.className='',error?8000:4200);}
  function btn(action,label,ic='',cls='',extra=''){return `<button class="btn ${cls}" data-action="${action}" ${extra}>${ic?icon(ic):''}${label}</button>`;}
  function fieldsOf(section){const f=[];const add=runs=>(runs||[]).forEach(r=>{if(r.field)f.push(r);});for(const b of section?.blocks||[]){add(b.runs);for(const c of b.headers||[])add(c.runs);for(const row of b.rows||[])for(const c of row)add(c.runs);}return f;}
  function expandedSection(p,section,card=null){
    const extra=card?.extraRows||p.extraRows?.[section.id]||{};
    return {...section,blocks:section.blocks.map((b,i)=>b.type==='table'?{...b,blockIndex:i,baseRowCount:b.rows.length,rows:[...b.rows,...(extra[i]||[])]}:b)};
  }
  function sectionConfig(p,id){return p.sectionState?.[id]||{enabled:!!state.template.sections.find(s=>s.id===id)?.required,notApplicable:false,reason:''};}
  function coreSections(){return state.template.sections.filter(s=>['meta','opis','informacje','moduly'].includes(s.group));}
  function activeSections(p){return coreSections().filter(s=>s.required||sectionConfig(p,s.id).enabled);}
  function progress(p){
    if(!p)return {done:0,total:0,percent:0,missing:[]};
    if(!p.values)return p.progress||{done:0,total:0,percent:0,missing:[]};
    let done=0,total=0,missing=[];
    for(const s of activeSections(p)){
      const cfg=sectionConfig(p,s.id);
      if(cfg.notApplicable){total++;if(cfg.reason?.trim())done++;else missing.push({section:s.id,title:s.title,field:'reason'});continue;}
      for(const f of fieldsOf(expandedSection(p,s))){total++;if(String(p.values[f.field]||'').trim())done++;else missing.push({section:s.id,title:s.title,field:f.field});}
    }
    for(const c of p.cards||[]){if(c.enabled===false)continue;for(const f of fieldsOf(expandedSection(p,state.template.sections.find(s=>s.id===c.sectionId),c))){total++;if(String(c.values?.[f.field]||'').trim())done++;else missing.push({section:c.id,title:c.title,field:f.field});}}
    for(const c of p.customSections||[]){if(c.enabled===false)continue;total++;if(c.text?.trim())done++;else missing.push({section:c.id,title:c.title,field:'custom'});}
    return {done,total,percent:total?Math.round(done/total*100):0,missing};
  }
  function sectionCompletion(section,values,cfg){if(cfg?.notApplicable)return {done:cfg.reason?.trim()?1:0,total:1};const fs=fieldsOf(section);return {done:fs.filter(f=>String(values?.[f.field]||'').trim()).length,total:fs.length};}
  function currentSection(){
    const p=state.project;let s=state.template.sections.find(s=>s.id===state.section);
    if(s)return {...expandedSection(p,s),values:p.values,instance:null,config:sectionConfig(p,s.id)};
    const c=p.cards.find(c=>c.id===state.section);if(c){s=state.template.sections.find(s=>s.id===c.sectionId);return {...expandedSection(p,s,c),id:c.id,baseId:s.id,title:c.title,values:c.values,instance:c,config:{enabled:c.enabled!==false}};}
    const custom=p.customSections.find(s=>s.id===state.section);if(custom)return {...custom,custom:true,group:'custom',config:{enabled:custom.enabled!==false}};
    state.section='cover';return currentSection();
  }
  function normalizeProject(p){
    p.values||={};p.sectionState||={};p.cards||=[];p.customSections||=[];p.extraRows||={};p.files||=[];p.version||='1.0';
    const dateField=state.template?.fieldMap.date;
    if(dateField){if(Object.prototype.hasOwnProperty.call(p.values,dateField))p.documentDate=p.values[dateField];else if(p.documentDate)p.values[dateField]=p.documentDate;}
    return p;
  }
  function setDirty(){state.dirty=true;state.editSerial++;clearTimeout(saveTimer);if(!state.saveConflict){state.saveError='';saveTimer=setTimeout(()=>flushSave().catch(()=>{}),650);}updateSaveState();updateProgress();}
  async function flushSave(){
    clearTimeout(saveTimer);
    const project=state.project;
    if(savingPromise){await savingPromise;if(state.project===project&&state.dirty)return flushSave();return;}
    if(!state.project||!state.dirty)return;
    if(state.saveConflict?.projectId===project.id){const e=new Error(state.saveError||'Najpierw rozwiąż konflikt zapisu tego projektu.');e.status=409;throw e;}
    const id=project.id;
    const snapshot=clone(project);snapshot.progress=progress(project);delete snapshot.progress.missing;
    state.dirty=false;state.saving=true;updateSaveState();
    savingPromise=(async()=>{try{
      const result=await api(`/api/projects/${encodeURIComponent(id)}`,{method:'PUT',body:snapshot});
      if(state.project===project){state.project.revision=result.revision;state.project.updatedAt=result.updatedAt;state.project.files=result.files||state.project.files;state.project.progress=snapshot.progress;}
      const i=state.projects.findIndex(p=>p.id===id);if(i>=0)state.projects[i]=result;
      if(state.project===project){state.saveError='';state.saveConflict=null;}
    }catch(e){if(state.project===project){state.dirty=true;state.saveError=e.status===409?'Projekt zmienił się w innym oknie. Użyj „Rozwiąż konflikt”, aby zachować kopię lokalną albo wczytać aktualną wersję.':e.message;if(e.status===409)state.saveConflict={projectId:id};}toast(`Projekt „${project.name}”: ${e.status===409?'wykryto konflikt zapisu. Wybierz „Rozwiąż konflikt”.':e.message}`,true);throw e;}
    finally{state.saving=false;savingPromise=null;updateSaveState();}})();
    await savingPromise;
    if(state.project===project&&state.dirty&&!state.saveError)return flushSave();
  }
  function updateSaveState(){for(const el of $$('.save-state')){el.classList.toggle('error',!!state.saveError);el.innerHTML=state.saveError?icon('close')+'<span class="save-label">Nie zapisano</span>'+(state.saveConflict?btn('resolve-conflict','Rozwiąż konflikt','','small'):''):icon('save')+'<span class="save-label">'+(state.saving?'Zapisywanie…':state.dirty?'Oczekuje na zapis':'Zapisano na komputerze')+'</span>';}}
  function updateProgress(){if(!state.project)return;const pr=progress(state.project);for(const el of $$('[data-progress-text]'))el.textContent=`${pr.done} z ${pr.total} pól · ${pr.percent}%`;for(const el of $$('[data-progress-bar]'))el.style.width=pr.percent+'%';const s=currentSection();if(!s.custom){const c=sectionCompletion(s,s.values,s.config);for(const el of $$('[data-section-count]'))el.textContent=`${c.done} / ${c.total} pól`;}const p=state.project;const name=$('[data-project-name]');if(name)name.textContent=p.name;}
  async function navigate(page){await flushSave();state.page=page;state.outlineSearch='';state.projectSearch='';if(page!=='project')state.project=null;render();window.scrollTo(0,0);}
  function activateProject(project){clearTimeout(saveTimer);state.project=normalizeProject(project);state.page='project';state.tab='editor';state.section='cover';state.outlineSearch='';state.dirty=false;state.saveError='';state.saveConflict=null;state.editSerial++;render();window.scrollTo(0,0);}
  async function openProject(id){await flushSave();activateProject(await api('/api/projects/'+encodeURIComponent(id)));}

  // Uploads do not change the editor revision. Never replace local form values with a GET response.
  async function refreshProjectFiles(projectId){
    const fresh=await api('/api/projects/'+encodeURIComponent(projectId));
    for(const p of [state.project,...state.projects]){if(p?.id!==projectId)continue;p.files=[...new Map([...(p.files||[]),...(fresh.files||[])].map(f=>[f.id,f])).values()];if(!p.updatedAt||fresh.updatedAt>p.updatedAt)p.updatedAt=fresh.updatedAt;}
    if(state.page==='projects'||(state.project?.id===projectId&&state.tab==='files'))render();
  }

  function shell(content){
    const nav=state.page==='project'?'projects':state.page;
    const titles={projects:'Projekty',templates:'Szablony',help:'Jak pracować',settings:'Ustawienia i informacje'};
    const label=state.page==='project'?(state.project?.name||'Projekt'):(titles[state.page]||'Twoja przestrzeń dokumentów');
    const crumb=state.page==='project'
      ?`<span class="muted">${esc(APP.name)}</span><span class="sep">/</span><button class="crumb-link" data-action="navigate" data-page="projects">Projekty</button><span class="sep">/</span><strong>${esc(label)}</strong>`
      :`<span class="muted">${esc(APP.name)}</span><span class="sep">/</span><strong>${esc(label)}</strong>`;
    const navItems=[['projects','Projekty','projects'],['templates','Szablony','template'],['help','Jak pracować','help'],['settings','Ustawienia','settings']];
    const topNav=navItems.map(([id,l,ic])=>`<button class="top-nav-btn ${nav===id?'active':''}" data-action="navigate" data-page="${id}" title="${l}" ${nav===id?'aria-current="page"':''}>${icon(ic)}<span>${l}</span></button>`).join('');
    const projectMenuItem=state.page==='project'?`<button class="menu-item" data-action="project-backup">${icon('save')}Kopia bieżącego projektu</button>`:'';
    const savePill=state.page==='project'?'<span class="save-state top-save"></span>':'';
    const user=currentUser();
    const topbar=`<header class="topbar" role="banner"><div class="topbar-row topbar-primary"><nav class="top-nav" aria-label="Nawigacja główna">${topNav}</nav><div class="top-user-area"><span class="top-user" title="Zalogowano jako ${esc(user?.login||'')}">${icon('user')}<span>${esc(user?.display||user?.login||'Użytkownik')}</span></span><button class="btn ghost sm top-logout-btn" data-action="logout" title="Wyloguj się">${icon('exit')}<span>Wyloguj</span></button></div></div><div class="topbar-row topbar-secondary"><div class="crumb">${crumb}</div><div class="top-search-wrap"><div class="search top-search">${icon('search')}<input id="top-search" aria-label="Szukaj inwestycji" placeholder="Szukaj inwestycji…" value="${esc(state.projectSearch)}"></div><kbd class="search-hint" title="Skrót klawiaturowy: /">/</kbd></div><div class="top-actions"><button class="btn ghost sm top-backup" data-action="global-backup" title="Kopia wszystkich danych" aria-label="Kopia wszystkich danych">${icon('download')}<span>Kopia ZIP</span></button><span class="top-sep"></span><button class="btn ghost sm icon-only quick" data-action="new-project" title="Nowy projekt" aria-label="Nowy projekt">${icon('plus')}</button><button class="btn ghost sm icon-only quick" data-action="help" title="Pomoc" aria-label="Pomoc">${icon('help')}</button><details class="menu"><summary class="btn ghost sm" title="Menu">${icon('settings')}<span>Menu ▾</span></summary><div class="menu-body"><button class="menu-item" data-action="new-project">${icon('plus')}Nowy projekt</button><button class="menu-item" data-action="import-project">${icon('upload')}Wczytaj projekt z ZIP…</button><button class="menu-item" data-action="help">${icon('help')}Pomoc</button>${projectMenuItem}<button class="menu-item" data-action="global-backup">${icon('download')}Kopia wszystkich danych</button><button class="menu-item" data-action="navigate" data-page="settings">${icon('settings')}Ustawienia i informacje</button><div class="menu-sep"></div><button class="menu-item menu-danger" data-action="logout">${icon('exit')}Wyloguj się</button></div></details>${savePill}</div></div></header>`;
    return `<div class="shell"><main class="workspace">${topbar}${content}</main></div>`;
  }
  function renderLogin(error=''){
    document.body.classList.add('login-page');
    document.body.classList.remove('app-page');
    $('#modal-root').innerHTML='';
    $('#app').innerHTML=`<div class="login-wrap"><div class="login-brand"><span class="login-logo">P</span><div><h1>${esc(APP.name)}</h1><p class="lead">${esc(APP.tagline)}</p></div></div><section class="login-card"><form id="login-form" autocomplete="on"><h2>Zaloguj się</h2><p class="muted">Wpisz login i hasło, aby rozpocząć pracę.</p>${error?`<div class="login-error" role="alert">${esc(error)}</div>`:''}<div class="field"><label for="login-name">Login</label><input id="login-name" name="login" autocomplete="username" placeholder="np. Jan_kowalski" required></div><div class="field"><label for="login-password">Hasło</label><input id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Hasło" required></div><label class="toggle login-remember"><input id="login-remember" name="remember" type="checkbox">Zapamiętaj mnie</label><button class="btn gold login-submit" type="submit">${icon('lock')}Zaloguj się</button></form></section><div class="login-foot"><span>${esc(APP.name)} · ${esc(APP.version)} · ${esc(APP.edition)}</span><span>Konto wspólne z ${esc(APP.sharedWith)} · ${esc(APP.credit)}</span></div></div>`;
    setTimeout(()=>$('#login-name')?.focus(),30);
  }
  function submitLogin(){
    const login=$('#login-name')?.value||'', password=$('#login-password')?.value||'', remember=!!$('#login-remember')?.checked;
    const session=loginUser(login,password,remember);
    if(!session){renderLogin('Nieprawidłowy login lub hasło.');return;}
    document.body.classList.remove('login-page');document.body.classList.add('app-page');
    state.page='projects';state.project=null;render();window.scrollTo(0,0);toast(`Witaj, ${session.display}!`);
  }
  function render(){
    let content;
    if(state.page==='projects')content=renderProjects();
    else if(state.page==='templates')content=renderTemplates();
    else if(state.page==='help')content=renderHelp();
    else if(state.page==='settings')content=renderSettings();
    else content=renderProject();
    $('#app').innerHTML=shell(content);updateSaveState();
  }
  function renderProjects(){
    const active=state.projects.filter(p=>!p.archived),finished=active.filter(p=>progress(p).percent===100),allfiles=active.reduce((n,p)=>n+(p.files?.length||0),0);
    const total=state.projects.length,limitLeft=Math.max(0,MAX_PROJECTS-total);
    const limitNote=`${total} / ${MAX_PROJECTS} projektów wykorzystanych${limitLeft?` · pozostało ${limitLeft}`:' · osiągnięto limit'}`;
    return `<div class="content"><div class="page-head"><div><div class="eyebrow">Przestrzeń robocza</div><h1>Twoje inwestycje</h1><p>Jeden standard PFU. Wszystkie projekty, ustalenia i dokumenty w jednym miejscu.</p><div class="limit-note ${limitLeft?'':'limit-note-full'}">${icon(limitLeft?'folder':'lock')}<span>${esc(limitNote)}</span></div></div><div class="actions">${btn('new-project','Nowy projekt','plus','primary',!limitLeft?'disabled':'')}</div></div><div class="stats"><div class="stat"><div class="stat-icon">${icon('projects')}</div><div><div class="stat-number">${active.length}</div><div class="stat-label">Aktywne projekty</div></div></div><div class="stat"><div class="stat-icon">${icon('check')}</div><div><div class="stat-number">${finished.length}</div><div class="stat-label">Uzupełnione formularze</div></div></div><div class="stat"><div class="stat-icon">${icon('folder')}</div><div><div class="stat-number">${allfiles}</div><div class="stat-label">Zapisane dokumenty</div></div></div></div><div class="sectionbar"><div class="segmented"><button data-action="filter-projects" data-filter="active" class="${state.projectFilter==='active'?'active':''}">Aktywne</button><button data-action="filter-projects" data-filter="archived" class="${state.projectFilter==='archived'?'active':''}">Archiwum</button></div><div class="actions">${btn('import-project','Import ZIP','upload','')}</div></div><div class="panel" id="projects-panel">${projectRows()}</div><div class="intro-strip">${icon('template')}<div><strong>Struktura jest gotowa. Ty określasz wymagania.</strong><p>Szablon zawiera metrykę, 18 rozdziałów głównych, moduły branżowe i osiem rodzajów kart. Dobierz zakres do inwestycji, uzupełnij pola i wygeneruj dokument.</p></div></div></div>`;
  }
  function projectRows(){
    const ps=state.projects.filter(p=>(state.projectFilter==='archived'?!!p.archived:!p.archived)&&[p.name,p.client,p.location].join(' ').toLocaleLowerCase('pl').includes(state.projectSearch.toLocaleLowerCase('pl'))).sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''));
    if(!ps.length)return `<div class="empty"><div class="empty-symbol">${icon('projects')}</div><h2>${state.projectSearch?'Nie znaleziono projektu':state.projectFilter==='archived'?'Archiwum jest puste':'Zacznij od pierwszej inwestycji'}</h2><p>${state.projectSearch?'Zmień nazwę lub słowo, którego szukasz.':state.projectFilter==='archived'?'Zarchiwizowane projekty zachowują dokumenty i można je przywrócić.':'Nadaj projektowi nazwę, wybierz standard i zacznij opisywać potrzeby. Każda zmiana zapisuje się automatycznie.'}</p>${!state.projectSearch&&state.projectFilter==='active'?btn('new-project','Utwórz projekt','plus','primary'):''}</div>`;
    return `<table class="project-list"><thead><tr><th>Inwestycja</th><th class="client">Zamawiający</th><th class="completion">Uzupełnienie</th><th class="updated">Ostatnia zmiana</th><th></th></tr></thead><tbody>${ps.map(p=>{const pr=progress(p);return `<tr><td><a href="#" class="project-name" data-action="open-project" data-id="${esc(p.id)}">${esc(p.name)}</a><span class="project-sub">${esc(p.location||'Lokalizacja do uzupełnienia')}</span></td><td class="client"><span>${esc(p.client||'—')}</span></td><td class="completion"><span class="badge ${pr.percent===100?'good':'draft'}">${pr.percent===100?'Uzupełniony':'W opracowaniu'} · ${pr.percent}%</span><div class="progress"><i style="width:${pr.percent}%"></i></div></td><td class="updated"><span class="muted">${date(p.updatedAt)}</span></td><td><button class="icon-btn" data-action="open-project" data-id="${esc(p.id)}" aria-label="Otwórz ${esc(p.name)}">${icon('arrow')}</button></td></tr>`;}).join('')}</tbody></table>`;
  }
  function renderTemplates(){return `<div class="content"><div class="page-head"><div><div class="eyebrow">Twój standard pracy</div><h1>Szablony</h1><p>Rozpoczynaj kolejne inwestycje od sprawdzonej struktury. Własny wzorzec zapiszesz z poziomu projektu.</p></div>${btn('new-project','Nowy projekt','plus','primary')}</div><div class="template-grid"><article class="template-card"><div class="template-icon">${icon('template')}</div><span class="badge good">Standard wbudowany</span><h2 style="margin-top:14px">Uniwersalny PFU</h2><p>Program funkcjonalno-użytkowy dla inwestycji budowlanych. Część opisowa, informacyjna, dobór branż i karty do powielania.</p><div class="actions">${btn('new-project','Użyj szablonu','plus','primary','data-template="builtin"')}${btn('help','Zobacz zasady','help','ghost')}</div></article>${state.templates.map(t=>`<article class="template-card"><div class="template-icon">${icon('copy')}</div><span class="badge blue">Twój szablon</span><h2 style="margin-top:14px">${esc(t.name)}</h2><p>Własny układ rozdziałów, kart i ustawień. Zapisano ${date(t.createdAt)}.</p>${btn('new-project','Użyj szablonu','plus','primary',`data-template="${esc(t.id)}"`)}</article>`).join('')}</div><div class="intro-strip">${icon('save')}<div><strong>Masz wypracowany układ dla powtarzalnych tematów?</strong><p>Otwórz projekt i w zakładce „Ustawienia projektu” wybierz „Zapisz jako szablon”. Możesz zachować sam układ lub również powtarzalne wymagania.</p></div></div></div>`;}
  function renderProject(){
    const p=state.project,pr=progress(p);
    const top=`<div class="project-header"><div class="head-row"><div><div class="eyebrow">Program funkcjonalno-użytkowy</div><h1 data-project-name>${esc(p.name)}</h1><div class="project-info"><span>${icon('folder')} ${esc(p.client||'Zamawiający do uzupełnienia')}</span><span>${esc(p.location||'Lokalizacja do uzupełnienia')}</span><span class="badge ${pr.percent===100?'good':'draft'}" data-progress-text>${pr.done} z ${pr.total} pól · ${pr.percent}%</span></div></div><div class="actions">${btn('export','Word','file','', 'data-format="docx"')}${btn('export','Eksport PDF','download','primary','data-format="pdf"')}</div></div><div class="project-tabs" role="tablist">${[['editor','Edytor','edit'],['preview','Podgląd','eye'],['files','Dokumenty','folder'],['project-settings','Ustawienia projektu','settings']].map(([id,l,ic])=>`<button role="tab" aria-selected="${state.tab===id}" class="${state.tab===id?'active':''}" data-action="project-tab" data-tab="${id}">${icon(ic)}${l}${id==='files'?`<span class="count">${p.files.length}</span>`:''}</button>`).join('')}</div></div>`;
    if(state.tab==='editor')return top+`<div class="editor-layout"><aside class="outline" aria-label="Rozdziały PFU"><div class="search">${icon('search')}<input id="outline-search" placeholder="Szukaj rozdziału…" aria-label="Szukaj rozdziału" value="${esc(state.outlineSearch)}"></div><div id="outline-list">${renderOutline()}</div></aside><div id="form-content">${renderSection()}</div></div>`;
    if(state.tab==='preview')return top+renderPreview();
    if(state.tab==='files')return top+renderFiles();
    return top+renderProjectSettings();
  }
  function outlineItem(id,title,code,complete,enabled=true){return `<button class="outline-item ${state.section===id?'active':''} ${!enabled?'disabled':''}" data-action="select-section" data-id="${esc(id)}"><span class="outline-code">${esc(code)}</span><span class="outline-title">${esc(title)}</span><span class="mini-check ${complete?'done':''}">${complete?'✓':''}</span></button>`;}
  function renderOutline(){
    const p=state.project,query=state.outlineSearch.toLocaleLowerCase('pl');let h='';
    for(const g of ['meta','opis','informacje','moduly']){
      const sections=coreSections().filter(s=>s.group===g&&(s.id+' '+s.title).toLocaleLowerCase('pl').includes(query));if(!sections.length)continue;
      h+=`<div class="outline-group">${groups[g]}</div>`;
      for(const s of sections){const cfg=sectionConfig(p,s.id),c=sectionCompletion(expandedSection(p,s),p.values,cfg);h+=outlineItem(s.id,s.title,s.id==='cover'?'00':s.id,c.total>0&&c.done===c.total,s.required||cfg.enabled);}
    }
    h+='<div class="outline-group">Karty i własne rozdziały</div>';
    for(const c of p.cards){if(!c.title.toLocaleLowerCase('pl').includes(query))continue;const s=state.template.sections.find(s=>s.id===c.sectionId),pr=sectionCompletion(expandedSection(p,s,c),c.values,{});h+=outlineItem(c.id,c.title,c.sectionId,pr.total>0&&pr.done===pr.total,c.enabled!==false);}
    for(const c of p.customSections){if(c.title.toLocaleLowerCase('pl').includes(query))h+=outlineItem(c.id,c.title,'+',!!c.text?.trim(),c.enabled!==false);}
    h+=`<div class="actions" style="padding:12px 8px;gap:5px">${btn('add-card','Dodaj kartę','plus','small soft')}${btn('add-custom','Rozdział','plus','small')}</div>`;
    return h;
  }
  function renderField(f,label,values,scope,table=false){const v=values?.[f.field]||'';const arialabel=(label||f.hint||'Pole do uzupełnienia').replace(/\s+/g,' ').trim();return table?`<textarea data-field="${esc(f.field)}" data-scope="${esc(scope)}" aria-label="${esc(arialabel)}" placeholder="${esc(f.hint)}" rows="2">${esc(v)}</textarea>`:`<div class="field ${v.trim()?'is-filled':''}"><div class="field-head"><label for="f-${esc(f.field)}">${esc(arialabel)}</label><button class="nd" data-action="set-nd" data-field-id="${esc(f.field)}" data-scope="${esc(scope)}" title="Wpisz nie dotyczy i uzupełnij uzasadnienie">Nie dotyczy</button></div><textarea id="f-${esc(f.field)}" data-field="${esc(f.field)}" data-scope="${esc(scope)}" placeholder="${esc(f.hint)}" rows="2">${esc(v)}</textarea></div>`;}
  function renderBlock(b,values,scope){
    if(b.type==='note')return state.showHelp?`<div class="guide">${(b.runs||[]).map(r=>esc(r.text||r.hint||'')).join('')}</div>`:'';
    if(b.type==='heading')return `<h3>${esc(b.text)}</h3>`;
    if(b.type==='table')return `<div class="form-table-wrap"><table class="form-table"><thead><tr>${b.headers.map(c=>`<th>${c.runs.map(r=>esc(r.text||r.hint||'')).join('')}</th>`).join('')}</tr></thead><tbody>${b.rows.map((row,ri)=>`<tr>${row.map((c,ci)=>`<td>${c.runs.map(r=>r.field?renderField(r,b.headers[ci]?.runs.map(x=>x.text||'').join(''),values,scope,true):esc(r.text)).join('')}${ri>=b.baseRowCount&&ci===row.length-1?`<button class="btn small ghost danger" data-action="remove-table-row" data-block="${b.blockIndex}" data-row="${ri-b.baseRowCount}" title="Usuń dodany wiersz">Usuń wiersz</button>`:''}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="actions" style="margin:-10px 0 24px">${btn('add-table-row','Dodaj wiersz','plus','small',`data-block="${b.blockIndex}"`)}</div>`;
    const runs=b.runs||[], fs=runs.filter(r=>r.field);
    if(fs.length===1){const field=fs[0];const label=runs.filter(r=>!r.field).map(r=>r.text||'').join('').trim();return renderField(field,label,values,scope);}
    if(fs.length>1)return `<div class="guide">${runs.map(r=>esc(r.text||'['+r.hint+']')).join('')}</div>`+fs.map(f=>renderField(f,f.hint,values,scope)).join('');
    return `<p class="body-text">${runs.map(r=>r.bold?`<strong>${esc(r.text)}</strong>`:esc(r.text)).join('')}</p>`;
  }
  function renderSection(){
    const s=currentSection(),pr=s.custom?{done:s.text?.trim()?1:0,total:1}:sectionCompletion(s,s.values,s.config),seq=sectionSequence(),idx=seq.indexOf(s.id);
    const enabled=s.required||s.config.enabled;
    return `<div class="form-pane"><div class="chapter-top"><div><div class="chapter-id">${esc(s.id==='cover'?'DOKUMENT':s.baseId||s.id)}</div><h2>${esc(s.title)}</h2><div class="chapter-meta"><span class="badge blue" data-section-count>${pr.done} / ${pr.total} pól</span>${s.required?'<span class="section-count">Stały element struktury</span>':''}</div></div><div class="actions"><label class="toggle"><input id="show-help" type="checkbox" ${state.showHelp?'checked':''}>Wskazówki</label>${s.instance||s.custom?btn('rename-section','Zmień nazwę','edit','small ghost'):''}</div></div><div class="chapter-controls"><label class="toggle"><input type="checkbox" data-enable-section ${enabled?'checked':''} ${s.required?'disabled':''}>Uwzględnij w dokumencie</label>${!s.instance&&!s.custom&&s.id!=='cover'?`<select id="section-mode" aria-label="Zastosowanie rozdziału"><option value="content" ${!s.config.notApplicable?'selected':''}>Wypełnij wymagania</option><option value="nd" ${s.config.notApplicable?'selected':''}>Nie dotyczy tej inwestycji</option></select>`:'<span class="section-count">'+(s.custom?'Własna treść projektu':s.instance?'Karta powtarzalna':'Dane identyfikujące inwestycję')+'</span>'}</div>${!enabled?'<div class="guide">Ten rozdział jest wyłączony z eksportu. Możesz go przygotować i włączyć, kiedy będzie potrzebny.</div>':''}<div class="chapter-body">${s.config.notApplicable?`<div class="not-applicable"><h3>Uzasadnij brak zastosowania</h3><p>Rozdział pozostanie w dokumencie z informacją „Nie dotyczy” i Twoim uzasadnieniem.</p><textarea id="nd-reason" placeholder="Dlaczego ten zakres nie dotyczy inwestycji?">${esc(s.config.reason||'')}</textarea></div>`:s.custom?`<div class="field"><label for="custom-text" style="margin-bottom:10px">Treść rozdziału</label><textarea class="custom-text" id="custom-text" placeholder="Opisz wymagania, uwarunkowania lub ustalenia…">${esc(s.text||'')}</textarea><p class="hint">Puste wiersze rozdzielają akapity. Treść trafi do dokumentu jako edytowalny tekst.</p></div>`:s.blocks.map(b=>renderBlock(b,s.values,s.instance?s.id:'main')).join('')}</div><div class="section-nav">${idx>0?btn('select-section','Poprzedni','back','',`data-id="${esc(seq[idx-1])}"`):'<span></span>'}${idx<seq.length-1?btn('select-section','Następny rozdział','arrow','soft',`data-id="${esc(seq[idx+1])}"`):btn('project-tab','Zobacz dokument','eye','soft','data-tab="preview"')}</div></div>`;
  }
  function sectionSequence(){return [...coreSections().map(s=>s.id),...state.project.cards.map(s=>s.id),...state.project.customSections.map(s=>s.id)];}
  function resolveBlocks(blocks,values,draft){const rr=runs=>(runs||[]).map(r=>r.field?{text:String(values?.[r.field]||'').trim()||(draft?'[do uzupełnienia: '+r.hint+']':''),missing:!String(values?.[r.field]||'').trim()}:clone(r));return blocks.filter(b=>b.type!=='note').map(b=>b.type==='table'?{type:'table',headers:b.headers.map(c=>({runs:rr(c.runs)})),rows:b.rows.map(row=>row.map(c=>({runs:rr(c.runs)})))}:b.type==='heading'?clone(b):{type:'paragraph',runs:rr(b.runs)});}
  function buildModel(draft=progress(state.project).percent<100,p=state.project){
    const sections=[];
    for(const s of activeSections(p)){const cfg=sectionConfig(p,s.id);sections.push({id:s.id,title:s.id==='cover'?'Dane zamówienia':s.id+'  '+s.title,blocks:cfg.notApplicable?[{type:'paragraph',runs:[{text:'Nie dotyczy. '+(cfg.reason||'[uzupełnij uzasadnienie]')}]}]:resolveBlocks(expandedSection(p,s).blocks,p.values,draft)});}
    for(const c of p.cards){if(c.enabled===false)continue;const s=state.template.sections.find(s=>s.id===c.sectionId);sections.push({id:c.id,title:c.title,blocks:resolveBlocks(expandedSection(p,s,c).blocks,c.values,draft)});}
    for(const c of p.customSections){if(c.enabled===false)continue;sections.push({id:c.id,title:c.title,blocks:(c.text|| (draft?'[do uzupełnienia]':'')).split(/\n\s*\n/).map(text=>({type:'paragraph',runs:[{text}]}))});}
    const contents=sections.map(s=>({type:'paragraph',runs:[{text:s.title}]}));
    sections.splice(1,0,{id:'contents',title:'Spis zawartości',blocks:contents});
    return {title:'Program funkcjonalno-użytkowy',subtitle:p.description||'',projectName:p.name,client:p.client||'',location:p.location||'',date:p.documentDate||'',version:p.version||'1.0',draft,sections};
  }
  function renderPreview(){const model=buildModel();const rr=runs=>(runs||[]).map(r=>r.missing?`<span class="doc-missing">${esc(r.text)}</span>`:r.bold?`<strong>${esc(r.text)}</strong>`:esc(r.text)).join('');const block=b=>b.type==='heading'?`<h3>${esc(b.text)}</h3>`:b.type==='table'?`<table><thead><tr>${b.headers.map(c=>`<th>${rr(c.runs)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(row=>`<tr>${row.map(c=>`<td>${rr(c.runs)}</td>`).join('')}</tr>`).join('')}</tbody></table>`:`<p>${rr(b.runs)}</p>`;return `<div class="preview-shell"><div class="preview-toolbar"><span>${model.sections.length} rozdziałów · Podgląd treści przed eksportem</span><span class="badge ${model.draft?'draft':'good'}">${model.draft?'Wersja robocza':'Pola uzupełnione'}</span></div><article class="document-paper"><h1>${model.title}</h1><div class="cover-name">${esc(model.projectName)}</div><div class="doc-meta">Zamawiający: ${esc(model.client||'do uzupełnienia')}<br>Lokalizacja: ${esc(model.location||'do uzupełnienia')}<br>Data: ${esc(model.date)} · Wersja ${esc(model.version)}${model.draft?'<br><strong>WERSJA ROBOCZA</strong>':''}</div>${model.sections.map(s=>`<section><h2>${esc(s.title)}</h2>${s.blocks.map(block).join('')}</section>`).join('')}</article></div>`;}
  function renderFiles(){const fs=state.project.files||[],exports=fs.filter(f=>f.kind==='export'),attachments=fs.filter(f=>f.kind!=='export');const cards=arr=>arr.length?`<div class="file-grid">${arr.map(f=>`<article class="file-card"><div class="file-type ${f.name.toLowerCase().endsWith('.pdf')?'pdf':''}">${esc(f.name.split('.').pop().slice(0,5).toUpperCase())}</div><div class="file-info"><h3>${esc(f.name)}</h3><p>${bytes(f.size)} · ${date(f.createdAt)}</p>${btn('download-file','Pobierz','download','small',`data-id="${esc(f.id)}"`)}</div></article>`).join('')}</div>`:'<p class="muted" style="font-size:13px;padding:15px 0 24px">Brak dokumentów w tej sekcji.</p>';return `<div class="content"><div class="sectionbar"><div><h2>Dokumenty projektu</h2><p class="hint">Eksporty i materiały źródłowe są zapisane razem z inwestycją.</p></div>${btn('project-backup','Kopia projektu ZIP','download','')}</div><div class="dropzone" data-action="upload-files" tabindex="0" role="button" aria-label="Dodaj załączniki" id="dropzone">${icon('upload')}<strong>Dodaj materiały do projektu</strong><p>Przeciągnij pliki tutaj lub kliknij, aby wybrać. Do 50 MB na plik.</p></div><h3 style="margin-bottom:15px">Wygenerowane dokumenty <span class="badge">${exports.length}</span></h3>${cards(exports)}<h3 style="margin:28px 0 15px">Załączniki i dane wejściowe <span class="badge">${attachments.length}</span></h3>${cards(attachments)}<div class="intro-strip">${icon('folder')}<div><strong>Załączniki pozostają osobnymi dokumentami.</strong><p>Nie są automatycznie scalane z PDF ani Wordem. W PFU opisz ich status i wpisz je do rejestru dokumentów; kopia projektu ZIP zawiera wszystkie pliki.</p></div></div></div>`;}
  function renderProjectSettings(){const p=state.project;return `<div class="content" style="max-width:1100px"><div class="settings-block"><h3>Informacje o projekcie</h3><div class="settings-grid"><div class="field"><label for="project-version">Wersja dokumentu</label><input id="project-version" value="${esc(p.version||'1.0')}"></div><div class="field"><label for="project-date">Data opracowania</label><input id="project-date" value="${esc(p.documentDate||'')}"></div></div><div class="field"><label for="project-description">Opis pomocniczy</label><textarea id="project-description" placeholder="Krótki opis, który pojawi się pod tytułem dokumentu.">${esc(p.description||'')}</textarea></div><p>Nazwę, lokalizację i zamawiającego zmienisz w metryce dokumentu.</p>${btn('select-section','Przejdź do metryki','edit','','data-id="cover"')}</div><div class="settings-grid"><div class="settings-block"><h3>Wykorzystaj ponownie</h3><p>Zapisz układ jako szablon dla kolejnych inwestycji. Zdecydujesz, czy zachować również wpisane wymagania.</p>${btn('save-template','Zapisz jako szablon','template','soft')}</div><div class="settings-block"><h3>Kopia i przenoszenie</h3><p>Pobierz kopię projektu razem z załącznikami. Plik ZIP można zaimportować w innej instalacji PFU Studio.</p>${btn('project-backup','Pobierz kopię ZIP','download','')}</div></div><div class="settings-block"><h3>${p.archived?'Projekt w archiwum':'Archiwizacja projektu'}</h3><p>${p.archived?'Możesz przywrócić projekt do aktywnej listy.':'Przenieś zakończoną inwestycję do archiwum. Dane i dokumenty zostaną zachowane.'}</p>${btn('archive-project',p.archived?'Przywróć projekt':'Przenieś do archiwum','archive','')}</div></div>`;}
  function renderSettings(){
    const count=projectCount();
    return `<div class="content" style="max-width:1100px"><div class="page-head"><div><div class="eyebrow">Ustawienia</div><h1>Ustawienia i informacje</h1><p>Zarządzaj danymi, kopiami i sprawdź informacje o programie.</p></div></div>
    <div class="about-hero"><span class="brand-mark big">P</span><div><h1>${esc(APP.name)}</h1><p class="lead">${esc(APP.tagline)}</p><p class="muted">${esc(APP.edition)} · wersja ${esc(APP.version)} · standard PFU ${esc(APP.standard)}</p></div></div>
    <div class="grid-2">
      <section class="card settings-block"><div class="card-head"><h2>O programie</h2></div><div class="kv-list">
        <div class="kv"><span>Program</span><strong>${esc(APP.name)}</strong></div>
        <div class="kv"><span>Wersja</span><strong>${esc(APP.version)}</strong></div>
        <div class="kv"><span>Standard</span><strong>PFU ${esc(APP.standard)}</strong></div>
        <div class="kv"><span>Autor</span><strong>${esc(APP.author)}</strong></div>
        <div class="kv"><span>Firma</span><strong>${esc(APP.company)}</strong></div>
        <div class="kv"><span>Kontakt</span><strong><a href="mailto:${esc(APP.email)}">${esc(APP.email)}</a></strong></div>
        <div class="kv"><span>Limit projektów</span><strong>${count} / ${MAX_PROJECTS}</strong></div>
        <div class="kv"><span>Wspólne konto</span><strong>${esc(APP.sharedWith)}</strong></div>
      </div><p class="hint" style="margin-top:14px">Aplikacja wspiera przygotowanie Programu Funkcjonalno-Użytkowego. Nie ocenia zgodności prawnej ani poprawności technicznej wpisanych danych.</p></section>
      <section class="card settings-block"><div class="card-head"><h2>Dostęp i dane</h2></div><p>Login i hasło są takie same jak w programie <strong>${esc(APP.sharedWith)}</strong> — jedno konto do obu narzędzi. Sesje są jednak prowadzone osobno: ta wersja web działa lokalnie w przeglądarce (IndexedDB), bez wspólnego serwera uwierzytelniania.</p><p class="muted" style="font-size:.84rem;margin-top:10px">Projekty i załączniki są zapisywane w pamięci tej przeglądarki na tym urządzeniu. Przed wyczyszczeniem danych przeglądarki wykonaj kopię ZIP.</p><div class="actions" style="margin-top:17px">${btn('global-backup','Kopia wszystkich danych','download','gold')}${btn('logout','Wyloguj się','exit','')}</div></section>
    </div>
    <div class="settings-block"><h3>Miejsce zapisu</h3><p>Projekty, szablony i pliki są przechowywane w pamięci tej przeglądarki (IndexedDB). Wyczyszczenie danych witryny usuwa zapisane projekty — rób kopie zapasowe.</p><div class="path">${esc(state.app.dataDir||'Pamięć przeglądarki (IndexedDB)')}</div><div class="actions" style="margin-top:17px">${btn('global-backup','Kopia wszystkich danych','download','soft')}</div></div>
    <div class="settings-block"><h3>Import projektu</h3><p>Wczytaj kopię ZIP utworzoną przez przycisk „Kopia projektu”. Import tworzy nowy projekt i zachowuje istniejące dane.</p>${btn('import-project','Wczytaj projekt ZIP','upload','')}</div>
    <div class="settings-block"><h3>Standard i zakres</h3><p>${esc(APP.name)} ${esc(APP.version)} · standard PFU ${esc(APP.standard)}. Wskaźnik uzupełnienia informuje o wypełnieniu pól, nie zastępuje sprawdzenia merytorycznego.</p><p class="muted" style="font-size:.84rem;margin-top:8px">${esc(APP.credit)} · ${esc(APP.company)}</p></div></div>`;
  }
  function renderHelp(){return `<div class="content help-layout"><div class="eyebrow">Krótki przewodnik</div><h1>Od potrzeb do gotowego PFU</h1><p class="muted" style="margin-top:13px">Pracuj na jednym wzorcu, zachowując osobne dane każdej inwestycji. Dokumenty wygenerujesz wtedy, gdy będą potrzebne.</p><div class="steps">${[
    ['Utwórz inwestycję','Wpisz nazwę, zamawiającego i lokalizację. Wybierz wbudowany standard lub własny szablon.'],
    ['Ustal zakres i wypełnij rozdziały','Metryka, część opisowa i informacyjna tworzą stałą strukturę. Wskazówki pomagają określić potrzebne dane. Dla zakresu, który nie występuje, wybierz „Nie dotyczy” i wpisz uzasadnienie.'],
    ['Dodaj moduły i karty','Włącz potrzebne moduły. Powiel karty wymagań, pomieszczeń, instalacji, interfejsów, danych wejściowych, prób, ryzyk i dokumentów. Możesz dodać własny rozdział.'],
    ['Dołącz materiały źródłowe','Przechowuj mapy, inwentaryzacje, warunki przyłączenia i uzgodnienia w zakładce „Dokumenty”. Opisz je również w treści PFU, jeśli mają znaczenie dla zamówienia.'],
    ['Sprawdź i wygeneruj','Podgląd pokazuje treść aktywnych rozdziałów. Eksport PDF i Word korzysta z tych samych danych. Nieuzupełnione pola można oznaczyć jako szkic; wskaźnik 100% nie zastępuje sprawdzenia merytorycznego.'],
    ['Zachowaj kopię i własny standard','Kopia projektu ZIP zawiera dane oraz pliki. Ustawienia projektu pozwalają zapisać strukturę i powtarzalne wymagania jako szablon.'],
  ].map(([t,x],i)=>`<div class="step"><div class="step-num">${i+1}</div><div><h3>${t}</h3><p>${x}</p></div></div>`).join('')}</div><h2>Zasady dobrego wymagania</h2><div class="settings-block"><p style="margin:0">Określ <strong>co</strong> ma działać, <strong>jaką wartość</strong> ma osiągnąć, <strong>w jakich warunkach</strong>, <strong>jak zostanie sprawdzone</strong> i <strong>co oznacza wynik pozytywny</strong>. Oddziel dane potwierdzone od założeń. Nie zastępuj zakresu ogólnym „wszystkie niezbędne prace”.</p></div><h2>Podstawa standardu</h2><p class="muted" style="font-size:13px;margin-bottom:18px">Wbudowana struktura dotyczy programu funkcjonalno-użytkowego dla projektowania i wykonania robót budowlanych w polskich realiach. Przepisy i normy branżowe dobiera się każdorazowo do inwestycji.</p><div class="source-list">${(state.template.sources||[]).map(s=>`<p><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title||s.url)}</a></p>`).join('')}</div><p class="hint">Źródła standardu sprawdzono 25 listopada 2026 r. Łącza otwierają strony zewnętrzne; sama praca w programie nie wymaga internetu.</p><h2>Wskazówki redakcyjne</h2>${state.template.sections.filter(s=>s.group==='pomoc'&&s.id==='E2').map(s=>`<div class="settings-block">${s.blocks.filter(b=>b.type==='table').map(b=>b.rows.map(row=>`<p>• ${esc(row[0].runs.map(r=>r.text||'').join(''))}</p>`).join('')).join('')}</div>`).join('')}</div>`;}

  function modal(title,desc,body,foot,wide=false){$('#modal-root').innerHTML=`<div class="modal-overlay"><section class="modal ${wide?'wide':''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-head"><div><h2>${esc(title)}</h2>${desc?`<p>${esc(desc)}</p>`:''}</div><button class="icon-btn" data-action="close-modal" aria-label="Zamknij okno">${icon('close')}</button></div><div class="modal-body">${body}<div id="modal-error" class="error-text" role="alert"></div></div><div class="modal-foot">${foot}</div></section></div>`;setTimeout(()=>$('#modal-root input:not([type=radio]),#modal-root textarea,#modal-root select,#modal-root button')?.focus(),30);}
  function closeModal(expected){if(arguments.length&&state.modal!==expected)return;state.modal=null;$('#modal-root').innerHTML='';}
  function showSaveConflict(){
    const p=state.project;if(!p||state.saveConflict?.projectId!==p.id)return;
    state.modal={type:'save-conflict',projectId:p.id};
    modal('Rozwiąż konflikt zapisu',`Projekt „${p.name}” ma nowszą wersję na dysku. Twoje zmiany są nadal w tym oknie.`,
      `<div class="modal-info">Możesz zachować lokalną treść jako osobny projekt. Oryginalny projekt pozostanie bez zmian. Załączniki i wygenerowane dokumenty nie zostaną skopiowane — pozostaną w oryginalnym projekcie.</div><div class="field" style="margin-top:20px"><label for="conflict-copy-name">Nazwa nowego projektu</label><input id="conflict-copy-name" maxlength="240" value="${esc((p.name+' — kopia lokalna').slice(0,240))}"></div><p class="hint">Możesz też wczytać aktualną wersję oryginału. Przed odrzuceniem niezapisanych lokalnych zmian poprosimy o potwierdzenie.</p>`,
      btn('close-modal','Wróć','','')+btn('conflict-reload','Wczytaj aktualną wersję','download','')+btn('conflict-copy','Utwórz kopię lokalną','copy','primary'),true);
  }
  function showConflictReload(){
    const p=state.project;if(!p||state.saveConflict?.projectId!==p.id)return;
    state.modal={type:'conflict-reload',projectId:p.id};
    modal('Odrzucić lokalne zmiany?',`Projekt „${p.name}” zostanie ponownie wczytany z dysku.`,
      '<div class="modal-info modal-warning">Niezapisane zmiany z tego okna zostaną utracone. Zapisana wersja projektu oraz jej pliki pozostaną zachowane. Aby zachować także lokalną treść, wróć i utwórz kopię lokalną.</div>',
      btn('resolve-conflict','Wróć','','')+btn('confirm-conflict-reload','Odrzuć lokalne zmiany i wczytaj','download','danger'));
  }
  async function copyConflictProject(){
    const context=state.modal,p=state.project;if(context?.type!=='save-conflict'||context.busy||p?.id!==context.projectId)return;
    const name=$('#conflict-copy-name').value.trim();if(!name)throw new Error('Podaj nazwę nowego projektu.');
    const serial=state.editSerial,seed=clone(p),projectName=p.name;delete seed.id;delete seed.createdAt;delete seed.updatedAt;seed.revision=0;seed.files=[];seed.archived=false;seed.name=name;seed.values[state.template.fieldMap.projectName]=name;seed.progress=progress(seed);delete seed.progress.missing;
    const button=$('[data-action="conflict-copy"]');context.busy=true;button.disabled=true;
    try{
      const created=await api('/api/projects',{method:'POST',body:seed});state.projects.push(created);
      const canOpen=state.modal===context&&state.project===p&&state.editSerial===serial;
      closeModal(context);
      if(canOpen)activateProject(created);
      toast(`Utworzono projekt „${created.name}” z lokalnej treści. Pliki pozostają w oryginale „${projectName}”.`);
    }finally{context.busy=false;if(state.modal===context)button.disabled=false;}
  }
  async function reloadConflictProject(){
    const context=state.modal,p=state.project;if(context?.type!=='conflict-reload'||context.busy||p?.id!==context.projectId)return;
    const serial=state.editSerial,projectId=p.id,projectName=p.name,button=$('[data-action="confirm-conflict-reload"]');context.busy=true;button.disabled=true;
    try{
      const latest=await api('/api/projects/'+encodeURIComponent(projectId));
      if(state.modal!==context||state.project!==p||state.editSerial!==serial){toast(`Projekt „${projectName}”: zachowano lokalne zmiany. Ponów wczytanie, jeśli nadal chcesz je odrzucić.`,true);return;}
      const i=state.projects.findIndex(item=>item.id===projectId);if(i>=0)state.projects[i]=latest;
      closeModal(context);activateProject(latest);toast(`Wczytano aktualną wersję projektu „${latest.name}”.`);
    }finally{context.busy=false;if(state.modal===context)button.disabled=false;}
  }
  function showNewProject(templateId='builtin'){
    if(!canCreateProject()){
      state.modal={type:'limit'};modal('Limit projektów',`Możesz mieć maksymalnie ${MAX_PROJECTS} projektów.`,`<div class="modal-info modal-warning">Masz już ${projectCount()} projektów. Aby utworzyć nowy, usuń lub zarchiwizuj i pobierz kopię, a następnie usuń zbędny projekt, albo skorzystaj z istniejącego.</div><p class="hint">Limit dotyczy liczby projektów zapisanych w tej przeglądarce (wersja web).</p>`,btn('close-modal','Rozumiem','','primary'));
      return;
    }
    state.modal={type:'new-project',templateId};
    const left=MAX_PROJECTS-projectCount();
    modal('Nowy projekt',`Zacznij od podstawowych informacji. Resztę uzupełnisz w edytorze. Dostępne miejsca: ${left} z ${MAX_PROJECTS}.`,`<div class="field"><label for="new-name">Nazwa inwestycji</label><input id="new-name" maxlength="240" placeholder="np. Przebudowa budynku przy ul. Parkowej" required></div><div class="field"><label for="new-client">Zamawiający</label><input id="new-client" placeholder="Nazwa zamawiającego"></div><div class="field"><label for="new-location">Lokalizacja</label><input id="new-location" placeholder="Miejscowość, adres lub opis terenu"></div><div class="field"><label for="new-template">Szablon startowy</label><select id="new-template"><option value="builtin">Uniwersalny PFU</option>${state.templates.map(t=>`<option value="${esc(t.id)}" ${t.id===templateId?'selected':''}>${esc(t.name)}</option>`).join('')}</select></div>`,btn('close-modal','Anuluj','','')+btn('create-project','Utwórz projekt','plus','primary'));
  }
  async function createProject(){
    if(!canCreateProject()) throw new Error(`Osiągnięto limit ${MAX_PROJECTS} projektów. Usuń zbędny projekt, aby dodać nowy.`);
    const name=$('#new-name').value.trim();if(!name)throw new Error('Podaj nazwę inwestycji.');
    const templateId=$('#new-template').value,t=state.templates.find(t=>t.id===templateId);
    const p=normalizeProject(t?clone(t.seed):{});delete p.id;delete p.createdAt;delete p.updatedAt;p.revision=0;p.files=[];p.archived=false;p.name=name;p.client=$('#new-client').value.trim();p.location=$('#new-location').value.trim();p.templateId=templateId;p.version='1.0';p.documentDate=new Date().toLocaleDateString('pl-PL');
    const fm=state.template.fieldMap;p.values[fm.projectName]=name;p.values[fm.client]=p.client;p.values[fm.location]=p.location;p.values[fm.date]=p.documentDate;
    p.progress=progress(p);delete p.progress.missing;
    const created=await api('/api/projects',{method:'POST',body:p});state.projects.push(created);closeModal();await openProject(created.id);toast('Projekt utworzony. Możesz zacząć uzupełnianie.');
  }
  function showCardModal(){state.modal={type:'card'};const cards=state.template.sections.filter(s=>s.group==='karty');modal('Dodaj kartę do projektu','Karty możesz powielać dla kolejnych pomieszczeń, instalacji i wymagań.',cards.map((s,i)=>`<label class="card-choice"><input type="radio" name="card-type" value="${s.id}" ${i===0?'checked':''}><div><strong>${s.id} · ${esc(s.title)}</strong><p>${fieldsOf(s).length} pól do uzupełnienia</p></div></label>`).join('')+`<div class="field" style="margin-top:20px"><label for="card-name">Nazwa karty w projekcie</label><input id="card-name" placeholder="np. Sala spotkań A01, instalacja wentylacji"></div>`,btn('close-modal','Anuluj','','')+btn('create-card','Dodaj kartę','plus','primary'));}
  function createCard(){const sectionId=$('input[name=card-type]:checked').value,s=state.template.sections.find(s=>s.id===sectionId);const c={id:'card-'+uid(),sectionId,title:$('#card-name').value.trim()||s.title,values:{},extraRows:{},enabled:sectionId!=='D7'};state.project.cards.push(c);state.section=c.id;closeModal();setDirty();render();toast('Karta dodana do projektu.');}
  function showCustom(){state.modal={type:'custom'};modal('Własny rozdział','Dodaj wymagania lub informacje, których nie obejmuje podstawowy układ.',`<div class="field"><label for="custom-name">Tytuł rozdziału</label><input id="custom-name" placeholder="np. Wymagania operatora obiektu"></div>`,btn('close-modal','Anuluj','','')+btn('create-custom','Dodaj rozdział','plus','primary'));}
  function createCustom(){const title=$('#custom-name').value.trim();if(!title)throw new Error('Podaj tytuł rozdziału.');const c={id:'custom-'+uid(),title,text:'',enabled:true};state.project.customSections.push(c);state.section=c.id;closeModal();setDirty();render();}
  function rowStore(s){if(s.instance){s.instance.extraRows||={};return s.instance.extraRows;}state.project.extraRows[s.id]||={};return state.project.extraRows[s.id];}
  function addTableRow(index){const s=currentSection(),b=s.blocks[index],store=rowStore(s);if(!b||b.type!=='table')throw new Error('Nie znaleziono tabeli.');store[index]||=[];const key=uid().replace(/-/g,'');store[index].push(b.headers.map((h,i)=>({runs:[{field:'X_'+key+'_'+i,hint:h.runs.map(r=>r.text||r.hint||'').join('')||'uzupełnij'}]})));setDirty();const y=window.scrollY;render();window.scrollTo(0,y);}
  function removeTableRow(index,row,confirmed=false){const s=currentSection(),store=rowStore(s),entry=store[index]?.[row];if(!entry)return;const fields=entry.flatMap(c=>c.runs.filter(r=>r.field));if(!confirmed&&fields.some(f=>s.values[f.field]?.trim())){state.modal={type:'remove-row',index,row};modal('Usunąć dodany wiersz?','Wpisana w tym wierszu treść zostanie usunięta.','<p class="body-text">Pozostałe wiersze tabeli zostaną zachowane.</p>',btn('close-modal','Anuluj','','')+btn('confirm-remove-row','Usuń wiersz','close','danger'));return;}for(const f of fields)delete s.values[f.field];store[index].splice(row,1);setDirty();closeModal();const y=window.scrollY;render();window.scrollTo(0,y);}
  function showRename(){state.modal={type:'rename',id:state.section};modal('Zmień nazwę','Nazwa pojawi się w edytorze i w wygenerowanym dokumencie.',`<div class="field"><label for="rename-title">Nazwa</label><input id="rename-title" value="${esc(currentSection().title)}"></div>`,btn('close-modal','Anuluj','','')+btn('save-rename','Zapisz','check','primary'));}
  function showTemplateSave(){state.modal={type:'template'};modal('Zapisz własny szablon','Użyjesz go przy tworzeniu kolejnych inwestycji.',`<div class="field"><label for="template-name">Nazwa szablonu</label><input id="template-name" placeholder="np. PFU dla przebudowy biur"></div><label class="toggle"><input id="keep-values" type="checkbox">Zachowaj także wpisane wymagania</label><div class="modal-info">Układ, wybór modułów oraz dodane karty i rozdziały zostaną zachowane. Dane identyfikujące inwestycję i załączniki nie są kopiowane do szablonu.</div>`,btn('close-modal','Anuluj','','')+btn('confirm-template','Zapisz szablon','save','primary'));}
  async function saveTemplate(){
    const context=state.modal;if(context?.type!=='template'||context.busy||!state.project)return;
    const name=$('#template-name').value.trim();if(!name)throw new Error('Podaj nazwę szablonu.');
    const keep=$('#keep-values').checked,seed=clone(state.project),projectName=seed.name,button=$('[data-action="confirm-template"]');
    delete seed.id;delete seed.revision;delete seed.createdAt;delete seed.updatedAt;delete seed.progress;seed.files=[];seed.archived=false;seed.name='';seed.client='';seed.location='';seed.description='';seed.documentDate='';
    if(!keep){seed.values={};seed.cards.forEach(c=>c.values={});seed.customSections.forEach(c=>c.text='');}
    for(const f of fieldsOf(expandedSection(seed,state.template.sections.find(s=>s.id==='cover'))))delete seed.values[f.field];
    context.busy=true;button.disabled=true;
    try{await flushSave();const result=await api('/api/templates',{method:'POST',body:{name,seed}});state.templates.push(result);closeModal(context);if(state.page==='templates')render();toast(`Zapisano szablon „${name}” z projektu „${projectName}”.`);}
    finally{context.busy=false;if(state.modal===context)button.disabled=false;}
  }
  function showExport(format){const pr=progress(state.project);state.modal={type:'export',format};modal(format==='pdf'?'Eksport do PDF':'Eksport do Worda','Dokument zostanie zapisany w projekcie i pobrany na komputer.',`<div class="modal-info ${pr.percent<100?'modal-warning':''}">${pr.percent<100?`Uzupełniono <strong>${pr.done} z ${pr.total} pól</strong>. Wersja robocza pokaże miejsca wymagające uzupełnienia.`:'Wszystkie aktywne pola są uzupełnione. Sprawdź jeszcze poprawność danych i zgodność dokumentu z zakresem inwestycji.'}</div><label class="toggle"><input id="export-draft" type="checkbox" ${pr.percent<100?'checked':''}>Oznacz dokument jako wersję roboczą</label>${pr.percent<100?'<p class="hint">Po wyłączeniu oznaczenia nieuzupełnione miejsca pozostaną puste. Program nie potwierdza kompletności merytorycznej dokumentu.</p>':''}<div class="field" style="margin-top:22px"><label for="export-name">Nazwa pliku</label><input id="export-name" value="${esc(slug(state.project.name))}_${new Date().toISOString().slice(0,10)}.${format}"></div><p class="hint">Eksport obejmuje aktywne rozdziały i karty. Wskazówki redakcyjne oraz osobne załączniki nie są włączane do treści.</p>`,btn('close-modal','Anuluj','','')+btn('confirm-export','Wygeneruj '+(format==='pdf'?'PDF':'Word'),'download','primary'));}
  const slug=s=>s.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/\s+/g,'_').replace(/[. ]+$/g,'').slice(0,110)||'PFU';
  function downloadBlob(blob,name){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
  async function exportDocument(){
    const context=state.modal;if(context?.type!=='export'||context.busy||!state.project)return;
    const project=clone(state.project),projectId=project.id,projectName=project.name,format=context.format,draft=$('#export-draft').checked,model=buildModel(draft,project);
    let filename=slug($('#export-name').value);if(!filename.toLowerCase().endsWith('.'+format))filename+='.'+format;
    const b=$('[data-action=confirm-export]');context.busy=true;b.disabled=true;b.innerHTML='<span class="loading-spinner"></span> Generowanie…';
    try{
      await flushSave();const data=await (format==='pdf'?window.PFUExport.exportPdf(model):window.PFUExport.exportDocx(model));
      const mime=format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',blob=new Blob([data],{type:mime}),form=new FormData();
      form.append('file',blob,filename);form.append('kind','export');await api(`/api/projects/${encodeURIComponent(projectId)}/files`,{method:'POST',body:form});
      downloadBlob(blob,filename);closeModal(context);
      try{await refreshProjectFiles(projectId);}catch(e){toast(`Dokument zapisano w projekcie „${projectName}” i pobrano. Nie udało się odświeżyć listy plików: ${e.message}`,true);return;}
      toast(`Dokument wygenerowano i zapisano w projekcie „${projectName}”.`);
    }finally{context.busy=false;if(state.modal===context){b.disabled=false;b.innerHTML=icon('download')+'Spróbuj ponownie';}}
  }
  async function uploadFiles(files,project=state.project){
    if(!project)throw new Error('Otwórz projekt przed dodaniem plików.');
    const projectId=project.id,projectName=project.name,selected=[...files];
    if(state.project===project)await flushSave();let count=0;
    try{for(const f of selected){if(f.size>50*1024*1024){toast(`Projekt „${projectName}”: plik ${f.name} przekracza 50 MB.`,true);continue;}const form=new FormData();form.append('file',f);form.append('kind','attachment');await api(`/api/projects/${encodeURIComponent(projectId)}/files`,{method:'POST',body:form});count++;}}
    catch(e){if(count)await refreshProjectFiles(projectId).catch(()=>{});throw new Error(`Projekt „${projectName}”: dodano ${count} plików; pozostałe nie zostały dodane. ${e.message}`);}
    await refreshProjectFiles(projectId);toast(`Dodano ${count} ${count===1?'plik':'plików'} do projektu „${projectName}”.`);
  }
  function pickFile(accept,multiple,callback){const i=document.createElement('input');i.type='file';i.accept=accept||'';i.multiple=multiple;i.onchange=()=>callback([...i.files]).catch(e=>toast(e.message,true));i.click();}
  async function projectBackup(){const projectId=state.project.id,projectName=state.project.name;await flushSave();const r=await api(`/api/projects/${encodeURIComponent(projectId)}/backup`,{raw:true});downloadBlob(await r.blob(),slug(projectName)+'_kopia.zip');toast(`Pobrano kopię projektu „${projectName}” z dokumentami.`);}
  async function importProject(files){
    if(!files[0])return;
    if(!canCreateProject()) throw new Error(`Limit ${MAX_PROJECTS} projektów został osiągnięty. Usuń zbędny projekt przed importem.`);
    const f=new FormData();f.append('file',files[0]);toast('Wczytywanie kopii projektu…');const result=await api('/api/import',{method:'POST',body:f});state.projects=await api('/api/projects');await openProject(result.id||result.project?.id);toast('Projekt zaimportowany jako nowa pozycja.');
  }

  async function action(name,el){
    if(name==='navigate')return navigate(el.dataset.page);
    if(name==='help')return navigate('help');
    if(name==='new-project')return showNewProject(el.dataset.template||'builtin');
    if(name==='close-modal')return closeModal();
    if(name==='resolve-conflict')return showSaveConflict();
    if(name==='conflict-copy')return copyConflictProject();
    if(name==='conflict-reload')return showConflictReload();
    if(name==='confirm-conflict-reload')return reloadConflictProject();
    if(name==='create-project')return createProject();
    if(name==='open-project')return openProject(el.dataset.id);
    if(name==='filter-projects'){state.projectFilter=el.dataset.filter;render();return;}
    if(name==='project-tab'){await flushSave();state.tab=el.dataset.tab;render();return;}
    if(name==='select-section'){await flushSave();state.tab='editor';state.section=el.dataset.id;const scroll=$('.outline')?.scrollTop||0;render();if($('.outline'))$('.outline').scrollTop=scroll;window.scrollTo(0,0);return;}
    if(name==='set-nd'){const f=$(`[data-field="${el.dataset.fieldId}"][data-scope="${el.dataset.scope}"]`);f.value='Nie dotyczy. ';f.dispatchEvent(new Event('input',{bubbles:true}));f.focus();f.setSelectionRange(f.value.length,f.value.length);return;}
    if(name==='add-card')return showCardModal();
    if(name==='create-card')return createCard();
    if(name==='add-custom')return showCustom();
    if(name==='create-custom')return createCustom();
    if(name==='add-table-row')return addTableRow(Number(el.dataset.block));
    if(name==='remove-table-row')return removeTableRow(Number(el.dataset.block),Number(el.dataset.row));
    if(name==='confirm-remove-row')return removeTableRow(state.modal.index,state.modal.row,true);
    if(name==='rename-section')return showRename();
    if(name==='save-rename'){const title=$('#rename-title').value.trim();if(!title)throw new Error('Podaj nazwę.');const s=state.project.cards.find(c=>c.id===state.section)||state.project.customSections.find(c=>c.id===state.section);s.title=title;closeModal();setDirty();render();return;}
    if(name==='save-template')return showTemplateSave();
    if(name==='confirm-template')return saveTemplate();
    if(name==='export')return showExport(el.dataset.format);
    if(name==='confirm-export')return exportDocument();
    if(name==='upload-files'){const project=state.project;return pickFile('',true,files=>uploadFiles(files,project));}
    if(name==='download-file'){const f=state.project.files.find(f=>f.id===el.dataset.id);const r=await api(`/api/projects/${state.project.id}/files/${f.id}`,{raw:true});downloadBlob(await r.blob(),f.name);return;}
    if(name==='project-backup')return projectBackup();
    if(name==='import-project')return pickFile('.zip',false,importProject);
    if(name==='global-backup'){await flushSave();const r=await api('/api/backup',{raw:true});downloadBlob(await r.blob(),'PFUStudio_kopia_'+new Date().toISOString().slice(0,10)+'.zip');toast('Pobrano kopię wszystkich danych.');return;}
    if(name==='open-data-folder'){toast('Dane są w pamięci tej przeglądarki (IndexedDB). Użyj „Kopia wszystkich danych”, aby pobrać kopię zapasową.');return;}
    if(name==='archive-project'){await flushSave();const id=state.project.id;await api(`/api/projects/${id}/archive`,{method:'POST',body:{archived:!state.project.archived}});state.projects=await api('/api/projects');state.page='projects';state.project=null;render();toast('Zmieniono status projektu.');return;}
    if(name==='login')return submitLogin();
    if(name==='logout')return logoutUser();
  }
  document.addEventListener('click',async e=>{const el=e.target.closest('[data-action]');if(!el||el.disabled)return;e.preventDefault();const context=state.modal;try{await action(el.dataset.action,el);}catch(err){const me=state.modal===context?$('#modal-error'):null;if(me)me.textContent=err.message;else toast(err.message,true);}});
  document.addEventListener('submit',e=>{const form=e.target.closest('#login-form');if(!form)return;e.preventDefault();submitLogin();});
  document.addEventListener('click',e=>{if(e.target.closest('.menu-item')){const d=document.querySelector('details.menu[open]');if(d)d.open=false;}});
  document.addEventListener('input',async e=>{
    const el=e.target;
    if(el.id==='top-search'){
      const q=el.value;
      state.projectSearch=q;
      if(state.page!=='projects'){
        await flushSave();
        state.page='projects';state.outlineSearch='';state.project=null;render();window.scrollTo(0,0);
        const top=$('#top-search');if(top){top.value=q;top.focus();top.setSelectionRange(q.length,q.length);}
      }
      const panel=$('#projects-panel');if(panel)panel.innerHTML=projectRows();
      return;
    }
    if(el.id==='outline-search'){state.outlineSearch=el.value;$('#outline-list').innerHTML=renderOutline();return;}
    if(el.dataset.field){let values;if(el.dataset.scope==='main')values=state.project.values;else values=state.project.cards.find(c=>c.id===el.dataset.scope).values;values[el.dataset.field]=el.value;el.closest('.field')?.classList.toggle('is-filled',!!el.value.trim());if(el.dataset.scope==='main'){const map=state.template.fieldMap;if(el.dataset.field===map.projectName)state.project.name=el.value.trim()||'Projekt bez nazwy';if(el.dataset.field===map.client)state.project.client=el.value;if(el.dataset.field===map.location)state.project.location=el.value;if(el.dataset.field===map.date)state.project.documentDate=el.value;}setDirty();return;}
    if(el.id==='nd-reason'){const s=currentSection();state.project.sectionState[s.id]={...s.config,reason:el.value};setDirty();}
    if(el.id==='custom-text'){state.project.customSections.find(s=>s.id===state.section).text=el.value;setDirty();}
    for(const [id,key] of [['project-version','version'],['project-date','documentDate'],['project-description','description']])if(el.id===id){state.project[key]=el.value;if(key==='documentDate')state.project.values[state.template.fieldMap.date]=el.value;setDirty();}
  });
  document.addEventListener('change',e=>{const el=e.target;if(el.id==='show-help'){state.showHelp=el.checked;$('#form-content').innerHTML=renderSection();return;}if(el.id==='section-mode'){const s=currentSection();state.project.sectionState[s.id]={...s.config,enabled:true,notApplicable:el.value==='nd'};setDirty();render();return;}if(el.hasAttribute('data-enable-section')){const s=currentSection();if(s.instance)s.instance.enabled=el.checked;else if(s.custom)state.project.customSections.find(c=>c.id===s.id).enabled=el.checked;else state.project.sectionState[s.id]={...s.config,enabled:el.checked};setDirty();render();}});
  document.addEventListener('keydown',e=>{if(e.key==='/'&&!/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||'')){const t=$('#top-search');if(t){e.preventDefault();t.focus();t.select();return;}}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();flushSave().then(()=>toast('Zmiany zapisane.')).catch(()=>{});}if(e.key==='Escape'&&$('#modal-root').children.length)closeModal();if(e.key==='Tab'&&$('#modal-root').children.length){const f=$$('button:not(:disabled),input,select,textarea,a[href]',$('#modal-root'));if(!f.length)return;if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f[f.length-1].focus();}else if(!e.shiftKey&&document.activeElement===f[f.length-1]){e.preventDefault();f[0].focus();}}});
  document.addEventListener('dragover',e=>{if(e.target.closest('#dropzone')){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
  document.addEventListener('drop',e=>{if(e.target.closest('#dropzone')){e.preventDefault();uploadFiles([...e.dataTransfer.files]).catch(err=>toast(err.message,true));}});
  window.addEventListener('beforeunload',e=>{if(state.dirty||state.saving){e.preventDefault();e.returnValue='';}});
  window.PFUStudio={buildModel,getProject:()=>clone(state.project),flushSave};
  async function start(){
    try{
      const b=await api('/api/bootstrap');
      state.template=b.template;state.projects=b.projects||[];state.templates=b.templates||[];state.app=b.app||{};
      state.auth=readSession();
      if(!state.auth){renderLogin('');return;}
      document.body.classList.add('app-page');
      render();
    }catch(e){$('#app').innerHTML=`<div class="boot"><span class="brand-icon">P</span><h1>Nie można uruchomić programu</h1><p>${esc(e.message)}</p><p>Odśwież stronę. Wersja web działa lokalnie w przeglądarce.</p></div>`;}
  }
  start();
})();
