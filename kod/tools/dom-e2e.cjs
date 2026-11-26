// DOM/API integration of the actual embedded app.js. JSDOM does not render
// layout, so this test deliberately makes no visual/browser-layout claims.
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM, ResourceLoader, VirtualConsole} = (()=>{
  if(process.env.PFU_JSDOM) return require(process.env.PFU_JSDOM);
  try {return require('jsdom');}
  catch {return require(path.resolve(__dirname,'../../tools/dom-test/node_modules/jsdom'));}
})();
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {File: BufferFile} = require('node:buffer');

const startURL = process.env.PFU_TEST_URL;
const output = process.env.PFU_TEST_OUTPUT;
if (!startURL || !output) throw new Error('Set PFU_TEST_URL and PFU_TEST_OUTPUT');
fs.mkdirSync(output, {recursive:true});
const origin = new URL(startURL).origin;
const FileClass = globalThis.File || BufferFile;
const report = {
  kind:'JSDOM DOM and HTTP API integration', visualLayoutVerified:false,
  startedAt:new Date().toISOString(), passed:false, checks:[], downloads:[],
  requests:[], resources:[], errors:[], environmentWarnings:[], externalRequests:[],
};
const downloadTasks = [];
const objectURLs = new Map();
const fileQueue = [];
let dom;
let objectURLSequence = 0;
let currentStep = 'bootstrap';

function localURL(input, relativeTo=origin+'/') {
  const value = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
  const url = new URL(value, relativeTo);
  if (url.origin !== origin) {
    report.externalRequests.push(url.href);
    throw new Error('Unexpected external request: '+url.href);
  }
  return url;
}

class LocalResources extends ResourceLoader {
  fetch(url, options) {
    const checked = localURL(url);
    const entry = {path:checked.pathname};
    report.resources.push(entry);
    const promise = super.fetch(checked.href, options);
    if (promise) promise.then(data=>{
      entry.bytes=data.length;
      entry.sha256=crypto.createHash('sha256').update(data).digest('hex');
    },error=>{entry.error=String(error);});
    return promise;
  }
}

function noteError(source, error) {
  const text=error?.stack || error?.message || String(error);
  report.errors.push({step:currentStep,source,error:text});
}

async function openDOM(url=startURL, sessionToken='') {
  const response = await fetch(localURL(url).href);
  assert.equal(response.status,200,'Application HTML must be served');
  const html = await response.text();
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError',error=>{
    if (error.type === 'css-parsing' || /Could not parse CSS stylesheet/.test(error.message)) {
      report.environmentWarnings.push({kind:'JSDOM CSS parser',message:error.message});
    } else noteError('jsdomError',error.cause || error);
  });
  virtualConsole.on('error',(...args)=>noteError('console.error',args.map(String).join(' ')));
  virtualConsole.on('warn',(...args)=>report.environmentWarnings.push({kind:'console.warn',message:args.map(String).join(' ')}));
  const instance = new JSDOM(html, {
    url, resources:new LocalResources(), runScripts:'dangerously',
    pretendToBeVisual:true, virtualConsole,
    beforeParse(window) {
      if(sessionToken) window.sessionStorage.setItem('pfu-token',sessionToken);
      // Use one realm for byte containers, Blob and multipart. Actual browsers
      // likewise use one realm, while Node fetch normally returns Node objects.
      for(const key of ['ArrayBuffer','DataView','Uint8Array','Uint8ClampedArray','Uint16Array','Uint32Array','Int8Array','Int16Array','Int32Array','Float32Array','Float64Array','BigInt64Array','BigUint64Array','TextEncoder','TextDecoder','Blob','FormData','Headers','Request','Response','AbortController','ReadableStream','WritableStream','TransformStream']) {
        if(globalThis[key]) window[key]=globalThis[key];
      }
      window.File=FileClass;
      window.Buffer=Buffer;
      window.setImmediate=setImmediate;
      window.clearImmediate=clearImmediate;
      window.scrollTo=()=>{};
      window.Element.prototype.scrollIntoView=function(){};
      window.fetch=async(input,options={})=>{
        const url=localURL(input,window.location.href);
        const entry={method:options.method||'GET',path:url.pathname};
        report.requests.push(entry);
        try {
          const response=await fetch(url.href,options);
          entry.status=response.status;
          return response;
        } catch(error) {entry.error=error.message;throw error;}
      };
      window.URL.createObjectURL=blob=>{
        const url='blob:pfu-dom-test:'+ ++objectURLSequence;
        objectURLs.set(url,blob);
        return url;
      };
      window.URL.revokeObjectURL=url=>objectURLs.delete(url);
      const anchorClick=window.HTMLAnchorElement.prototype.click;
      window.HTMLAnchorElement.prototype.click=function() {
        const blob=objectURLs.get(this.href);
        if(this.download && blob) {
          const name=path.basename(this.download);
          const destination=path.join(output,name);
          const task=Promise.resolve(blob.arrayBuffer()).then(buffer=>{
            const bytes=Buffer.from(buffer);
            fs.writeFileSync(destination,bytes);
            report.downloads.push({name,path:destination,bytes:bytes.length,type:blob.type,sha256:crypto.createHash('sha256').update(bytes).digest('hex')});
          });
          downloadTasks.push(task);
          task.catch(error=>noteError('download interception',error));
          return;
        }
        return anchorClick.call(this);
      };
      const inputClick=window.HTMLInputElement.prototype.click;
      window.HTMLInputElement.prototype.click=function() {
        if(this.type==='file') {
          const files=fileQueue.shift();
          if(!files) throw new Error('No test file queued for file picker');
          Object.defineProperty(this,'files',{configurable:true,value:files});
          this.dispatchEvent(new window.Event('change',{bubbles:true}));
          return;
        }
        return inputClick.call(this);
      };
      window.addEventListener('error',event=>{
        if(event.error) noteError('window.error',event.error);
      });
      window.addEventListener('unhandledrejection',event=>noteError('unhandledrejection',event.reason));
    }
  });
  dom=instance;
  await waitFor(()=>document().querySelector('h1')?.textContent==='Twoje inwestycje','dashboard and bootstrap');
  assert.equal(typeof window().PFUStudio?.buildModel,'function');
  return instance;
}

const window=()=>dom.window;
const document=()=>dom.window.document;
const pause=milliseconds=>new Promise(resolve=>setTimeout(resolve,milliseconds));
function $(selector) {
  const element=document().querySelector(selector);
  assert.ok(element,'Missing DOM element: '+selector);
  return element;
}
function errorInUI() {
  const modal=document()?.querySelector('#modal-error')?.textContent.trim();
  const toast=document()?.querySelector('#toast.error')?.textContent.trim();
  return modal || toast || '';
}
async function waitFor(condition,label,timeout=30000) {
  const end=Date.now()+timeout;
  let last;
  while(Date.now()<end) {
    try {if(condition()) return;} catch(error) {last=error;}
    const uiError=dom && errorInUI();
    if(uiError) throw new Error('UI error while waiting for '+label+': '+uiError);
    if(report.errors.length) throw new Error('JavaScript error while waiting for '+label+': '+report.errors.at(-1).error);
    await pause(25);
  }
  throw new Error('Timed out waiting for '+label+(last?': '+last.message:''));
}
function click(selector) { $(selector).click(); }
function fill(selector,value) {
  const element=$(selector);
  element.value=value;
  element.dispatchEvent(new (window().Event)('input',{bubbles:true}));
}
function select(selector,value) {
  const element=$(selector);
  assert.ok([...element.options].some(option=>option.value===value),'Missing option '+value+' in '+selector);
  element.value=value;
  element.dispatchEvent(new (window().Event)('change',{bubbles:true}));
}
function check(selector,value=true) {
  const element=$(selector);
  element.checked=value;
  element.dispatchEvent(new (window().Event)('change',{bubbles:true}));
}
async function step(name,action) {
  currentStep=name;
  const started=Date.now();
  await action();
  report.checks.push({name,passed:true,durationMs:Date.now()-started});
  console.log('PASS DOM/API '+name);
}
async function selectSection(id) {
  click(`[data-action="select-section"][data-id="${id}"]`);
  await waitFor(()=>document().querySelector('.chapter-id')?.textContent===id,'section '+id);
}
async function projectTab(id) {
  click(`[data-action="project-tab"][data-tab="${id}"]`);
  await waitFor(()=>document().querySelector(`[data-action="project-tab"][data-tab="${id}"]`)?.getAttribute('aria-selected')==='true','project tab '+id);
}
function project() {return window().PFUStudio.getProject();}
async function flush() {await window().PFUStudio.flushSave();assert.equal(errorInUI(),'');}
function modelText(model) {return JSON.stringify(model);}

async function main() {
  let originalID, templateProjectID, importedID, backupPath, a1Field;
  const projectName='Przebudowa biura Żurawia 12';
  const parcel='Działka 12/3, obręb testowy. Zażółć gęślą jaźń.';
  const requirement='Poprawa dostępności oraz warunków pracy. Wymagana weryfikacja parametrów przy odbiorze.';
  await step('bootstrap and local resources',async()=>{
    await openDOM();
    assert.equal(window().location.hash,'','Token should be removed from the visible URL');
    assert.ok(window().sessionStorage.getItem('pfu-token'));
  });
  await step('create project and Polish text',async()=>{
    click('[data-action="new-project"]');
    await waitFor(()=>document().querySelector('#new-name'),'new-project dialog');
    fill('#new-name',projectName);
    fill('#new-client','Przykładowy Inwestor – test');
    fill('#new-location','Łódź, ul. Żurawia 12');
    click('[data-action="create-project"]');
    await waitFor(()=>document().querySelector('[data-field="PFU_0001"]'),'created project editor');
    originalID=project().id;
    fill('[data-field="PFU_0003"]',parcel);
    await flush();
    assert.equal(project().values.PFU_0003,parcel);
  });
  await step('add CPV table row',async()=>{
    click('[data-action="add-table-row"]');
    await waitFor(()=>document().querySelectorAll('textarea[data-field^="X_"]').length===3,'new CPV row');
    const fields=[...document().querySelectorAll('textarea[data-field^="X_"]')];
    for(const [index,text] of ['Dodatkowa kategoria','Roboty testowe','00000000-0'].entries()) fill(`[data-field="${fields[index].dataset.field}"]`,text);
    await flush();
    const cover=window().PFUStudio.buildModel().sections.find(section=>section.id==='cover');
    assert.ok(modelText(cover).includes('Dodatkowa kategoria'));
    assert.equal(cover.blocks.find(block=>block.type==='table').rows.length,4);
  });
  await step('flush and reload preserves disk data',async()=>{
    const token=window().sessionStorage.getItem('pfu-token');
    dom.window.close();
    await openDOM(origin+'/',token);
    click(`[data-action="open-project"][data-id="${originalID}"]`);
    await waitFor(()=>document().querySelector('[data-field="PFU_0003"]'),'reopened project');
    assert.equal($('[data-field="PFU_0003"]').value,parcel);
    assert.equal(document().querySelectorAll('textarea[data-field^="X_"]').length,3);
    assert.equal([...document().querySelectorAll('textarea[data-field^="X_"]')][0].value,'Dodatkowa kategoria');
  });
  await step('requirements and not-applicable reason',async()=>{
    await selectSection('A1');
    a1Field=$('.chapter-body textarea[data-field]').dataset.field;
    fill(`[data-field="${a1Field}"]`,requirement);
    await flush();
    await selectSection('A8');
    select('#section-mode','nd');
    await waitFor(()=>document().querySelector('#nd-reason'),'not-applicable explanation');
    fill('#nd-reason','W projekcie testowym nie przewidziano ingerencji w instalacje sanitarne.');
    await flush();
    const section=window().PFUStudio.buildModel().sections.find(section=>section.id==='A8');
    assert.equal(section.blocks.length,1);
    assert.ok(section.blocks[0].runs[0].text.startsWith('Nie dotyczy. W projekcie testowym'));
  });
  await step('repeatable D2 card and custom section',async()=>{
    click('[data-action="add-card"]');
    await waitFor(()=>document().querySelector('input[name="card-type"][value="D2"]'),'card picker');
    click('input[name="card-type"][value="D2"]');
    fill('#card-name','Karta sali spotkań A01');
    click('[data-action="create-card"]');
    await waitFor(()=>document().querySelector('.chapter-top h2')?.textContent==='Karta sali spotkań A01','D2 card');
    const field=$('.chapter-body textarea[data-field]');
    fill(`[data-field="${field.dataset.field}"]`,'A01 – sala spotkań, parter');
    await flush();
    assert.equal(project().cards.length,1);
    assert.equal(project().cards[0].sectionId,'D2');
    assert.equal(project().cards[0].values[field.dataset.field],'A01 – sala spotkań, parter');
    assert.equal(project().values[field.dataset.field],undefined,'Card values should be isolated');
    click('[data-action="add-custom"]');
    await waitFor(()=>document().querySelector('#custom-name'),'custom-section dialog');
    fill('#custom-name','Wytyczne operatora');
    click('[data-action="create-custom"]');
    await waitFor(()=>document().querySelector('#custom-text'),'custom section editor');
    fill('#custom-text','Prace prowadzić w uzgodnionych oknach czasowych.\n\nWszystkie próby opisać w protokołach z datą i warunkami pomiaru.');
    await flush();
  });
  await step('actual preview and export model',async()=>{
    await projectTab('preview');
    const text=$('.document-paper').textContent;
    for(const expected of ['Zażółć gęślą jaźń','Dodatkowa kategoria','A01 – sala spotkań, parter','Wytyczne operatora','Spis zawartości']) assert.ok(text.includes(expected),expected+' missing from preview');
    const model=window().PFUStudio.buildModel(true);
    assert.equal(model.sections[1].id,'contents');
    assert.ok(model.sections.every(section=>!/^E\d/.test(section.id)));
    assert.ok(model.sections.every(section=>section.blocks.every(block=>block.type!=='note')));
    assert.ok(modelText(model).includes(requirement));
    fs.writeFileSync(path.join(output,'export-model.json'),JSON.stringify(model,null,2));
  });
  for(const format of ['pdf','docx']) await step('real '+format.toUpperCase()+' export and project storage',async()=>{
    const filename='PFU_DOM_test_polskie_znaki.'+format;
    click(`[data-action="export"][data-format="${format}"]`);
    await waitFor(()=>document().querySelector('#export-name'),'export dialog');
    fill('#export-name',filename);
    click('[data-action="confirm-export"]');
    await waitFor(()=>report.downloads.some(item=>item.name===filename) && !document().querySelector('.modal-overlay') && project()?.files.some(file=>file.name===filename && file.kind==='export'),'completed '+format+' export and refreshed file list',120000);
    const bytes=fs.readFileSync(path.join(output,filename));
    assert.ok(bytes.length>1000,'Export is unexpectedly small');
    assert.equal(bytes.subarray(0,format==='pdf'?5:2).toString(),format==='pdf'?'%PDF-':'PK');
    assert.ok(project().files.some(file=>file.name===filename && file.kind==='export'));
    report.exportPaths||={}; report.exportPaths[format]=path.join(output,filename);
  });
  await step('file picker attachment and project ZIP',async()=>{
    await projectTab('files');
    const fixture='Dane testowe: Łódź, źródło, żółć.';
    fs.writeFileSync(path.join(output,'uzgodnienie-test.txt'),fixture);
    fileQueue.push([new FileClass([fixture],'uzgodnienie-test.txt',{type:'text/plain'})]);
    click('#dropzone');
    await waitFor(()=>project().files.length===3 && [...document().querySelectorAll('.file-info h3')].some(element=>element.textContent==='uzgodnienie-test.txt'),'uploaded attachment');
    click('[data-action="project-backup"]');
    await waitFor(()=>report.downloads.some(item=>item.name.endsWith('_kopia.zip')),'project ZIP download',120000);
    const download=report.downloads.find(item=>item.name.endsWith('_kopia.zip'));
    backupPath=path.join(output,'project-backup.zip');
    fs.copyFileSync(download.path,backupPath);
    assert.equal(fs.readFileSync(backupPath).subarray(0,2).toString(),'PK');
  });
  await step('save and reuse template without project identity',async()=>{
    await projectTab('project-settings');
    click('[data-action="save-template"]');
    await waitFor(()=>document().querySelector('#template-name'),'save-template dialog');
    fill('#template-name','Standard biura – test');
    check('#keep-values');
    click('[data-action="confirm-template"]');
    await waitFor(()=>!document().querySelector('.modal-overlay'),'saved template');
    click('.nav-btn[data-page="templates"]');
    await waitFor(()=>[...document().querySelectorAll('.template-card h2')].some(element=>element.textContent==='Standard biura – test'),'template gallery');
    const card=[...document().querySelectorAll('.template-card')].find(element=>element.querySelector('h2')?.textContent==='Standard biura – test');
    card.querySelector('[data-action="new-project"]').click();
    await waitFor(()=>document().querySelector('#new-name'),'new project from template');
    fill('#new-name','Nowa inwestycja ze standardu');
    click('[data-action="create-project"]');
    await waitFor(()=>document().querySelector('[data-field="PFU_0001"]') && project()?.id!==originalID,'project from template');
    const saved=project(); templateProjectID=saved.id;
    assert.equal(saved.name,'Nowa inwestycja ze standardu');
    assert.equal(saved.client,''); assert.equal(saved.location,''); assert.equal(saved.files.length,0);
    assert.equal(saved.cards.length,1); assert.equal(saved.customSections.length,1);
    assert.equal(saved.values.PFU_0003,undefined,'Parcel data leaked into new investment');
    assert.equal(saved.values[a1Field],requirement,'Reusable requirements were lost');
    assert.ok(!Object.values(saved.values).includes('Dodatkowa kategoria'),'Cover table values leaked into new investment');
  });
  await step('ZIP import creates a new complete project',async()=>{
    click('.nav-btn[data-page="projects"]');
    await waitFor(()=>document().querySelector('h1')?.textContent==='Twoje inwestycje','project list before import');
    fileQueue.push([new FileClass([fs.readFileSync(backupPath)],'project-backup.zip',{type:'application/zip'})]);
    click('[data-action="import-project"]');
    await waitFor(()=>project()?.id && ![originalID,templateProjectID].includes(project().id),'imported project',120000);
    const imported=project(); importedID=imported.id;
    assert.equal(imported.files.length,3); assert.equal(imported.cards.length,1);
    assert.equal(imported.values.PFU_0003,parcel);
    assert.ok(imported.customSections[0].text.includes('próby'));
    assert.ok(imported.extraRows.cover);
  });
  await step('archive and restore retain project data',async()=>{
    await projectTab('project-settings');
    click('[data-action="archive-project"]');
    await waitFor(()=>document().querySelector('h1')?.textContent==='Twoje inwestycje','list after archiving');
    click('[data-action="filter-projects"][data-filter="archived"]');
    await waitFor(()=>document().querySelector(`[data-action="open-project"][data-id="${importedID}"]`),'archived project');
    click(`[data-action="open-project"][data-id="${importedID}"]`);
    await waitFor(()=>project()?.id===importedID && document().querySelector('[data-field="PFU_0001"]'),'opened archive');
    assert.equal(project().archived,true);
    await projectTab('project-settings');
    click('[data-action="archive-project"]');
    await waitFor(()=>document().querySelector('h1')?.textContent==='Twoje inwestycje','list after restoration');
    click('[data-action="filter-projects"][data-filter="active"]');
    await waitFor(()=>document().querySelector(`[data-action="open-project"][data-id="${importedID}"]`),'restored active project');
    const token=window().sessionStorage.getItem('pfu-token');
    const response=await fetch(origin+'/api/projects',{headers:{'X-PFU-Token':token}});
    const projects=await response.json();
    assert.equal(projects.length,3);
    const imported=projects.find(item=>item.id===importedID);
    assert.equal(imported.archived,false); assert.equal(imported.files.length,3);
    assert.equal(imported.values.PFU_0003,parcel);
  });
  await Promise.all(downloadTasks);
  assert.equal(report.errors.length,0,'JavaScript errors were recorded');
  assert.equal(report.externalRequests.length,0,'Unexpected external network requests');
  assert.equal(report.requests.filter(item=>item.status>=400).length,0,'API requests failed');
  report.originalId=originalID; report.templateProjectId=templateProjectID; report.importedId=importedID;
  report.passed=true;
}

process.on('unhandledRejection',error=>noteError('Node unhandledRejection',error));
(async()=>{
  try {
    await main();
  } catch(error) {
    report.failure={step:currentStep,message:error.message,stack:error.stack};
    console.error(error.stack || error);
    if(dom) {
      fs.writeFileSync(path.join(output,'failure-dom.html'),dom.serialize());
      try {fs.writeFileSync(path.join(output,'failure-project.json'),JSON.stringify(project(),null,2));}catch{}
    }
    process.exitCode=1;
  } finally {
    report.finishedAt=new Date().toISOString();
    fs.writeFileSync(path.join(output,'dom-e2e-result.json'),JSON.stringify(report,null,2));
    if(report.passed) for(const name of ['failure-dom.html','failure-project.json']) fs.rmSync(path.join(output,name),{force:true});
    if(dom) dom.window.close();
    console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,errors:report.errors.length,report:path.join(output,'dom-e2e-result.json'),exportPaths:report.exportPaths}));
  }
})();
