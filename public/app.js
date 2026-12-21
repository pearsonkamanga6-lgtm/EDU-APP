(() => {
  const APP_VERSION='3.1.21';
  const app=document.getElementById('app');
  const state={me:null,page:'home',saveTimer:null,recoveryTimer:null,mirrorTimer:null,recoveryBusy:false,mirrorBusy:false};
  const esc=s=>String(s??'').replace(/[&<>'"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
  const byId=id=>document.getElementById(id);
  const BASE_ASSESSMENT_OPTIONS=['Week 4 Assessment','Week 8 Assessment','End of Term Test'];
  const GRADE12_EXTRA_ASSESSMENTS=['Pre-Mock Exam','Mock Exam','Post-Mock Exam'];
  const GRADE_LEVEL_OPTIONS=[['FORM1','Form 1'],['FORM2','Form 2'],['GRADE10','Grade 10'],['GRADE11','Grade 11'],['GRADE12','Grade 12'],['OTHER','Other class']];
  const STREAMS={FORM1:['L','M'],FORM2:['L','M'],GRADE10:['L','N','P','M'],GRADE11:['L','N','P','M'],GRADE12:['L','N','P','M']};
  const SUBJECT_CODE_MAP={
    ENG:'English',ENGLISH:'English',MAT:'Mathematics',MATH:'Mathematics',MATHS:'Mathematics',MATHEMATICS:'Mathematics',
    BIO:'Biology',BIOLOGY:'Biology',SCI:'Science',SCIENCE:'Science',GEO:'Geography',GEOG:'Geography',GEOGRAPHY:'Geography',
    CVE:'Civic Education',CIVIC:'Civic Education',CIVICS:'Civic Education',COM:'Commerce',COMMERCE:'Commerce',
    ACC:'Accounts',ACCTS:'Accounts',ACCOUNTING:'Accounts',ACCOUNTS:'Accounts',CHEM:'Chemistry',CHEMISTRY:'Chemistry',
    PHY:'Physics',PHYS:'Physics',PHYSICS:'Physics',RE:'Religious Education',RELIGIOUS:'Religious Education',
    ICT:'ICT',CS:'Computer Studies',COMP:'Computer Studies',AGRIC:'Agricultural Science',AGR:'Agricultural Science',
    HIST:'History',HISTORY:'History',LIT:'Literature',ART:'Art',PE:'Physical Education'
  };
  const SUBJECT_SKIP_CODES=new Set(['PTS','POINTS','TOTAL','AVE','AVG','AVERAGE','POS','POSITION','SN','NO']);
  function subjectNameFromCode(value){const raw=String(value||'').trim(),code=raw.toUpperCase().replace(/[^A-Z0-9]/g,'');if(!code||SUBJECT_SKIP_CODES.has(code))return'';return SUBJECT_CODE_MAP[code]||raw.replace(/[_-]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase());}
  function normalizeGradeLevel(value){const v=String(value||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');return ['FORM1','FORM2','GRADE10','GRADE11','GRADE12'].includes(v)?v:'OTHER';}
  function parseClassSelection(value){const raw=String(value||'').trim();let m;if((m=raw.match(/^FORM\s*1\s*([A-Z0-9-]+)?$/i)))return{gradeLevel:'FORM1',stream:(m[1]||'').toUpperCase()};if((m=raw.match(/^FORM\s*2\s*([A-Z0-9-]+)?$/i)))return{gradeLevel:'FORM2',stream:(m[1]||'').toUpperCase()};if((m=raw.match(/^(?:GRADE\s*)?(10|11|12)\s*([A-Z0-9-]+)?$/i)))return{gradeLevel:`GRADE${m[1]}`,stream:(m[2]||'').toUpperCase()};return{gradeLevel:'OTHER',stream:''};}
  function classNameForSelection(gradeLevel,stream,customClass=''){const g=normalizeGradeLevel(gradeLevel),st=String(stream||'').trim().toUpperCase();if(g==='FORM1')return `Form 1${st}`;if(g==='FORM2')return `Form 2${st}`;if(g==='GRADE10')return `10${st}`;if(g==='GRADE11')return `11${st}`;if(g==='GRADE12')return `12${st}`;return String(customClass||'').trim();}
  function assessmentOptionsForClass(value,gradeLevel=''){const g=normalizeGradeLevel(gradeLevel||parseClassSelection(value).gradeLevel);return g==='GRADE12'?[...BASE_ASSESSMENT_OPTIONS,...GRADE12_EXTRA_ASSESSMENTS]:BASE_ASSESSMENT_OPTIONS;}
  const assessmentLabel=d=>d?.assessment?.name||'Week 4 Assessment';
  function workflowBar(step){
    const d=state.me||{}, details=profileComplete(), hasSubjects=(d.subjects?.length||0)>0, hasPupils=(d.pupils?.length||0)>0;
    const pupilDone=hasPupils&&(d.pupils||[]).every(p=>reportModel(d,p).summary.complete);
    const done={setup:details,subjects:hasSubjects,pupils:pupilDone,reports:pupilDone};
    const items=[['setup','1','Class details'],['subjects','2','Subjects'],['pupils','3','Pupils & results'],['reports','4','Reports']];
    return `<div class="workflow-bar">${items.map(([key,n,label])=>`<div class="workflow-step ${key===step?'current':''} ${done[key]?'done':''}"><span>${done[key]&&key!==step?'✓':n}</span><b>${label}</b></div>`).join('')}</div>`;
  }

  const ONE_YEAR_MS=365*24*60*60*1000;
  const DEVICE_VAULT_DB='reportform_zm_device_vault_v317';
  const DEVICE_MIRROR_LS_KEY='reportform_zm_device_mirror_v317';
  const LEGACY_RECOVERY_KEYS=['reportform_zm_device_recovery_v316'];
  let vaultPromise=null,legacyMigrated=false;
  function openDeviceVault(){
    if(vaultPromise)return vaultPromise;
    vaultPromise=new Promise((resolve,reject)=>{
      if(!('indexedDB'in window)){reject(new Error('IndexedDB unavailable'));return;}
      const req=indexedDB.open(DEVICE_VAULT_DB,1);
      req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('mirror'))db.createObjectStore('mirror',{keyPath:'id'});if(!db.objectStoreNames.contains('snapshots'))db.createObjectStore('snapshots',{keyPath:'id'});};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error('Device vault unavailable'));
    });
    return vaultPromise;
  }
  async function requestPersistentStorage(){try{if(navigator.storage?.persist)await navigator.storage.persist();}catch{}}
  async function vaultPut(store,value){const db=await openDeviceVault();return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value);tx.oncomplete=()=>resolve(true);tx.onerror=()=>reject(tx.error);});}
  async function vaultGet(store,key){const db=await openDeviceVault();return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readonly'),req=tx.objectStore(store).get(key);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);});}
  async function vaultAll(store){const db=await openDeviceVault();return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readonly'),req=tx.objectStore(store).getAll();req.onsuccess=()=>resolve(Array.isArray(req.result)?req.result:[]);req.onerror=()=>reject(req.error);});}
  async function vaultDelete(store,key){try{const db=await openDeviceVault();await new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).delete(key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}catch{}}
  function backupHasData(payload){const d=payload?.data||payload;return !!((d?.pupils?.length||0)||(d?.subjects?.length||0)||(d?.classes||[]).some(x=>String(x?.teacherName||x?.schoolName||x?.name||'').trim())||Object.keys(d?.marks||{}).length);}
  async function fetchRawBackup(){const res=await fetch('/api/backup',{cache:'no-store'});const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.error||`Backup failed (${res.status})`);return data;}
  function validVaultRecord(x){if(!x?.payload||!backupHasData(x.payload))return false;const t=new Date(x.at||0).getTime();return Number.isFinite(t)&&Date.now()-t<=ONE_YEAR_MS;}
  async function saveDeviceMirror(payload,reason='Latest saved class data'){
    if(!backupHasData(payload))return false;
    const now=Date.now(),rec={id:'latest',at:new Date(now).toISOString(),keepUntil:new Date(now+ONE_YEAR_MS).toISOString(),reason,payload};
    try{await vaultPut('mirror',rec);}catch(err){console.warn('Device vault mirror failed',err);}
    try{const raw=JSON.stringify(rec);if(raw.length<3500000)localStorage.setItem(DEVICE_MIRROR_LS_KEY,raw);}catch(err){console.warn('Local mirror fallback failed',err);}
    return true;
  }
  async function loadDeviceMirror(){
    let rec=null;try{rec=await vaultGet('mirror','latest');}catch{}
    if(!rec){try{rec=JSON.parse(localStorage.getItem(DEVICE_MIRROR_LS_KEY)||'null');}catch{rec=null;}}
    if(!validVaultRecord(rec)){if(rec){await vaultDelete('mirror','latest');try{localStorage.removeItem(DEVICE_MIRROR_LS_KEY);}catch{}}return null;}
    return rec;
  }
  async function migrateLegacyRecoveries(){
    if(legacyMigrated)return;legacyMigrated=true;
    for(const key of LEGACY_RECOVERY_KEYS){let arr=[];try{arr=JSON.parse(localStorage.getItem(key)||'[]');}catch{}if(!Array.isArray(arr))continue;for(const x of arr){if(!validVaultRecord(x))continue;try{await vaultPut('snapshots',{...x,keepUntil:new Date(new Date(x.at).getTime()+ONE_YEAR_MS).toISOString(),legacy:true});}catch{}}}
  }
  async function pruneDeviceVault(){
    let all=[];try{all=await vaultAll('snapshots');}catch{return;}
    const now=Date.now(),valid=all.filter(x=>validVaultRecord(x)).sort((a,b)=>String(b.at).localeCompare(String(a.at)));
    const keep=new Set(),daily=new Set();
    for(const x of valid){const age=now-new Date(x.at).getTime();if(age<=48*60*60*1000){keep.add(x.id);continue;}const day=String(x.at).slice(0,10);if(!daily.has(day)){daily.add(day);keep.add(x.id);}}
    for(const x of all){if(!keep.has(x.id))await vaultDelete('snapshots',x.id);}
  }
  async function loadDeviceRecoveries(limit=30){await migrateLegacyRecoveries();await pruneDeviceVault();let all=[];try{all=await vaultAll('snapshots');}catch{}return all.filter(validVaultRecord).sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,limit);}
  async function getDeviceRecovery(id){await migrateLegacyRecoveries();try{const x=await vaultGet('snapshots',id);return validVaultRecord(x)?x:null;}catch{return null;}}
  async function captureDeviceMirror(reason='Latest saved class data'){
    if(state.mirrorBusy)return;state.mirrorBusy=true;
    try{const payload=await fetchRawBackup();await saveDeviceMirror(payload,reason);}catch(err){console.warn('Immediate device mirror failed',err);}finally{state.mirrorBusy=false;}
  }
  function scheduleDeviceMirror(reason='Latest saved class data'){clearTimeout(state.mirrorTimer);state.mirrorTimer=setTimeout(()=>captureDeviceMirror(reason),250);}
  async function captureDeviceRecovery(reason='Automatic recovery',force=false){
    if(state.recoveryBusy)return;state.recoveryBusy=true;
    try{await migrateLegacyRecoveries();const recent=await loadDeviceRecoveries(1),now=Date.now();if(!force&&recent[0]&&now-new Date(recent[0].at).getTime()<10*60*1000)return;const payload=await fetchRawBackup();if(!backupHasData(payload))return;await saveDeviceMirror(payload,'Latest saved class data');const snap={id:`device_${now}_${Math.random().toString(36).slice(2,7)}`,at:new Date(now).toISOString(),keepUntil:new Date(now+ONE_YEAR_MS).toISOString(),reason,payload};await vaultPut('snapshots',snap);await pruneDeviceVault();}catch(err){console.warn('Device recovery snapshot failed',err);}finally{state.recoveryBusy=false;}
  }
  function scheduleDeviceRecovery(reason='Automatic recovery',force=false){clearTimeout(state.recoveryTimer);state.recoveryTimer=setTimeout(()=>captureDeviceRecovery(reason,force),600);}

  async function api(path,opts={}){
    const headers={...(opts.headers||{})};
    if(opts.body) headers['Content-Type']='application/json';
    const body=opts.body&&typeof opts.body!=='string'?JSON.stringify(opts.body):opts.body;
    const method=String(opts.method||'GET').toUpperCase();
    const mutating=method!=='GET'&&!['/api/backup','/api/recovery/restore'].includes(path);
    if(mutating)await captureDeviceRecovery(method==='DELETE'?'Before deletion':'Before recent changes',method==='DELETE');
    const res=await fetch(path,{...opts,headers,body,cache:'no-store'});
    const data=await res.json().catch(()=>({}));
    if(!res.ok) throw new Error(data.error||`Request failed (${res.status})`);
    if(mutating){scheduleDeviceMirror('Latest saved class data');scheduleDeviceRecovery(method==='DELETE'?'After deletion':'Automatic recovery',method==='DELETE');}
    return data;
  }

  function toast(message,bad=false){
    let t=document.querySelector('.toast');
    if(!t){t=document.createElement('div');t.className='toast';document.body.appendChild(t);}
    t.classList.toggle('bad',bad);t.textContent=message;t.style.display='block';clearTimeout(t._t);t._t=setTimeout(()=>t.style.display='none',2800);
  }

  function profileComplete(){
    const d=state.me;
    return !!(String(d?.class?.teacherName||d?.user?.name||'').trim() && String(d?.class?.teacherPhone||d?.user?.phone||'').trim() && String(d?.class?.schoolName||'').trim() && String(d?.class?.name||'').trim() && ['DAY','BOARDING'].includes(String(d?.class?.schoolType||'').toUpperCase()) && ['OPENS','CLOSES'].includes(String(d?.assessment?.schoolDateType||'').toUpperCase()) && /^\d{4}-\d{2}-\d{2}$/.test(String(d?.assessment?.schoolDate||'')));
  }

  function formatStoredDate(value){
    const m=String(value||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m)return'';
    return new Date(Number(m[1]),Number(m[2])-1,Number(m[3])).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
  }
  function schoolCalendarLabel(d){
    const a=d?.assessment||{},date=formatStoredDate(a.schoolDate);if(!date)return'';
    return `School ${a.schoolDateType==='CLOSES'?'closes':'opens'} on ${date}`;
  }

  async function activationStatus(){
    const res=await fetch('/api/activation/status',{cache:'no-store'});
    const data=await res.json().catch(()=>({}));
    return !!data.activated;
  }
  function renderActivationGate(message=''){
    app.innerHTML=`<div class="activation-page"><div class="activation-card"><div class="activation-logo">ES</div><h1>EduSend</h1><p class="activation-subtitle">Teacher access is locked</p><p>Enter the EduSend activation code provided to you to open the application on this device.</p><label>Activation code</label><input id="activationCode" class="activation-input" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="EDU-XXXX-XXXX-XXXX"><div id="activationError" class="activation-error">${esc(message)}</div><button id="activateEduSend" class="btn primary full activation-button">Unlock EduSend</button><small>This device will remain activated for up to one year unless browser/app data is cleared.</small></div></div>`;
    const input=byId('activationCode'),btn=byId('activateEduSend'),err=byId('activationError');
    const submit=async()=>{const code=String(input.value||'').trim().toUpperCase();if(!code){err.textContent='Enter the activation code.';return;}btn.disabled=true;btn.textContent='Checking…';err.textContent='';try{const res=await fetch('/api/activate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code}),cache:'no-store'});const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.error||'Activation failed');await bootstrapUnlocked();}catch(e){err.textContent=e.message||'Invalid activation code';btn.disabled=false;btn.textContent='Unlock EduSend';}};
    btn.onclick=submit;input.addEventListener('keydown',e=>{if(e.key==='Enter')submit();});setTimeout(()=>input.focus(),100);
  }
  let updateWatcherStarted=false;
  function setupUpdateWatcher(){
    if(updateWatcherStarted)return;
    updateWatcherStarted=true;
    const reloadOnce=nextVersion=>{
      const tag=String(nextVersion||'').trim();
      if(!tag||tag===APP_VERSION)return;const ae=document.activeElement;if(state.saveTimer||(ae&&/INPUT|TEXTAREA|SELECT/.test(ae.tagName)))return;
      const key=`edusend_reloaded_${tag}`;
      try{if(sessionStorage.getItem(key)==='1')return;sessionStorage.setItem(key,'1');}catch{}
      return;
    };
    const checkServerVersion=async()=>{
      if(!navigator.onLine)return;
      try{
        const res=await fetch(`/api/version?t=${Date.now()}`,{cache:'no-store'});
        if(!res.ok)return;
        const data=await res.json().catch(()=>({}));
        const remote=String(data?.version||'').trim();
        if(remote&&remote!==APP_VERSION){
          if('caches' in window){const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith('edusend-')).map(k=>caches.delete(k)));}
          if('serviceWorker' in navigator){const regs=await navigator.serviceWorker.getRegistrations();await Promise.all(regs.map(r=>r.update().catch(()=>{})));}
          reloadOnce(remote);
        }
      }catch{}
    };
    if('serviceWorker' in navigator){
      navigator.serviceWorker.addEventListener('message',e=>{
        if(e.data?.type==='EDUSEND_UPDATED'&&e.data?.version&&e.data.version!==APP_VERSION)reloadOnce(e.data.version);
      });
    }
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkServerVersion();});
    setTimeout(checkServerVersion,1500);
    setInterval(checkServerVersion,5*60*1000);
  }
  async function bootstrapUnlocked(){
    await requestPersistentStorage();
    await migrateLegacyRecoveries();
    setupUpdateWatcher();
    for(let _a=0;;_a++){try{state.me=await api('/api/class-data');break;}catch(_e){if(_a>=2)throw _e;await new Promise(r=>setTimeout(r,2500));}}
    if(navigator.onLine!==false)fetch('/api/sync-snapshot',{method:'POST',cache:'no-store'}).catch(()=>{});
    const mirror=await loadDeviceMirror(),recoveries=await loadDeviceRecoveries(1);
    const currentEmpty=!profileComplete()&&(state.me?.subjects?.length||0)===0&&(state.me?.pupils?.length||0)===0;
    const candidate=(mirror?.payload&&backupHasData(mirror.payload))?mirror:(recoveries[0]?.payload&&backupHasData(recoveries[0].payload)?recoveries[0]:null);
    if(currentEmpty&&candidate){
      const when=new Date(candidate.at).toLocaleString();
      if(confirm(`A protected class copy from ${when} was found on this device. Restore it now?`)){try{const r=await api('/api/restore',{method:'POST',body:candidate.payload});state.me=r.state;toast('Protected class data restored');}catch(err){console.warn(err);}}
    }
    renderShell();
    const first=!profileComplete()?'setup':(state.me?.subjects?.length||0)===0?'subjects':(state.me?.pupils?.length||0)===0?'pupils':'home';
    navigate(first);scheduleDeviceMirror('App opened');scheduleDeviceRecovery('App opened');
    setInterval(()=>captureDeviceMirror('Automatic device mirror'),5*60*1000);
    setInterval(()=>captureDeviceRecovery('Automatic periodic recovery'),15*60*1000);
  }
  async function bootstrap(){
    // Paid release: activation-code gate removed. Open EduSend directly.
    await bootstrapUnlocked();
  }
  function setupComplete(){return (state.me?.subjects?.length||0)>0&&(state.me?.pupils?.length||0)>0;}

  function renderShell(){
    const d=state.me;
    const teacher=d?.class?.teacherName||d?.user?.name||'';
    app.innerHTML=`<div class="shell"><header class="topbar" style="display:flex;align-items:center;justify-content:space-between;gap:10px"><div style="flex:1;min-width:0"><div class="app-title-row" style="display:flex;align-items:center;gap:8px;width:100%"><div class="app-title">EduSend</div><span class="version-badge">v${APP_VERSION}</span><div class="role-menu-wrap" style="margin-left:auto;position:relative"><button type="button" id="roleMenuBtn" style="font-size:13px;font-weight:700;color:#fff;background:#0b2f6b;border:1px solid #0b2f6b;padding:6px 14px;border-radius:999px;cursor:pointer;box-shadow:0 2px 6px rgba(11,47,107,.18)">Menu ▾</button><div id="roleMenuPop" style="display:none;position:absolute;right:0;top:calc(100% + 6px);min-width:215px;background:#fff;color:#172033;border:1px solid #dbe4ef;border-radius:12px;box-shadow:0 10px 28px rgba(11,47,107,.18);padding:6px;z-index:50"><button type="button" id="roleTeacherBtn" style="display:block;width:100%;text-align:left;background:none;border:0;padding:10px 12px;border-radius:8px;font-size:13px;font-weight:700;color:#0b2f6b;cursor:pointer">Class Teacher</button><a href="/admin?role=owner" style="display:block;text-decoration:none;padding:10px 12px;border-radius:8px;font-size:13px;font-weight:700;color:#172033">Login as Admin</a><a href="/admin?role=guidance" style="display:block;text-decoration:none;padding:10px 12px;border-radius:8px;font-size:13px;font-weight:700;color:#172033">Login as Guidance Teacher</a></div></div></div><div class="subtle">${esc(d.class?.name||'My Class')}${teacher?` • ${esc(teacher)}`:''}</div></div></header><main id="content" class="content"></main><nav class="bottom-nav"><button data-nav="home">⌂<span>Home</span></button><button data-nav="pupils">👥<span>Pupils</span></button><button data-nav="results">✎<span>Results</span></button><button data-nav="reports">▤<span>Reports</span></button></nav></div>`;
    document.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>navigate(b.dataset.nav));
    const rmb=document.getElementById('roleMenuBtn'),rmp=document.getElementById('roleMenuPop'),rtb=document.getElementById('roleTeacherBtn');
    if(rmb&&rmp){rmb.onclick=e=>{e.stopPropagation();rmp.style.display=rmp.style.display==='none'?'block':'none';};document.addEventListener('click',()=>{if(rmp)rmp.style.display='none';});}
    if(rtb&&rmp){rtb.onclick=()=>{rmp.style.display='none';navigate('home');};}
    if(new URLSearchParams(location.search).get('restored')==='1'){const c=document.getElementById('content');if(c){const ban=document.createElement('div');ban.style.cssText='background:#ecfdf3;color:#166534;border:1px solid #bbf7d0;border-radius:12px;padding:10px 14px;margin:0 0 12px;font-size:13px;font-weight:700';ban.textContent='Your class data has been restored successfully.';c.prepend(ban);}try{history.replaceState({},'',location.pathname);}catch{}}
  }

  async function refresh(){state.me=await api('/api/class-data');}
  async function navigate(page){
    state.page=page;
    document.querySelectorAll('[data-nav]').forEach(b=>b.classList.toggle('active',b.dataset.nav===page));
    const c=byId('content');c.innerHTML='<div class="card">Loading…</div>';
    try{
      await refresh();
      if(page==='home')renderHome(c);
      else if(page==='pupils')renderPupils(c);
      else if(page==='subjects')renderSubjects(c);
      else if(page==='results')renderResults(c);
      else if(page==='reports')renderReports(c);
      else renderSetup(c);
    }catch(e){c.innerHTML=`<div class="error-card">${esc(e.message)}</div>`;}
  }

  function markVisited(v){return v==='ABSENT'||(v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v)));}
  function stats(){
    const d=state.me,total=(d.pupils?.length||0)*(d.subjects?.length||0);let completedCells=0,sat=0;
    for(const p of d.pupils||[])for(const s of d.subjects||[]){const v=d.marks?.[p.id]?.[s.id];if(markVisited(v))completedCells++;if(v!=='ABSENT'&&v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v)))sat++;}
    return{total,completedCells,sat};
  }
  function progressSummary(d){
    const models=(d.pupils||[]).map(p=>({p,m:reportModel(d,p)}));
    const complete=models.filter(x=>x.m.summary.complete).length;
    const inProgress=models.filter(x=>!x.m.summary.complete&&x.m.summary.completedCount>0).length;
    const notStarted=models.length-complete-inProgress;
    const next=models.find(x=>!x.m.summary.complete)||null;
    return{complete,inProgress,notStarted,next};
  }
  function nextAssessmentName(current){const options=assessmentOptionsForClass(state.me?.class?.name||'',state.me?.class?.gradeLevel||'');const i=options.indexOf(current);return i>=0&&i<options.length-1?options[i+1]:null;}
  async function startAssessment(name){
    if(!name)return;
    if(!confirm(`Open ${name}? The same class, subjects and pupils will be kept. Its marks are stored separately.`))return;
    try{state.me=await api('/api/assessment',{method:'PUT',body:{assessmentName:name}});renderShell();toast(`${name} is ready`);navigate('home');}catch(err){toast(err.message,true);}
  }

  async function downloadWorkspaceBackup(){
    try{
      const data=await api('/api/backup');
      const safeClass=String(state.me?.class?.name||'class').replace(/[^A-Za-z0-9_-]+/g,'_');
      const stamp=new Date().toISOString().slice(0,10);
      const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download=`Reportform_ZM_Backup_${safeClass}_${stamp}.json`;a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Backup downloaded');
    }catch(err){toast(err.message,true);}
  }
  function restoreWorkspaceBackup(){
    const input=document.createElement('input');input.type='file';input.accept='application/json,.json';
    input.onchange=()=>{const file=input.files?.[0];if(!file)return;const reader=new FileReader();reader.onload=async()=>{try{const parsed=JSON.parse(String(reader.result||''));if(!confirm('Restore this backup? It will replace the current class workspace on this browser.'))return;const r=await api('/api/restore',{method:'POST',body:parsed});state.me=r.state;renderShell();toast('Backup restored');navigate('home');}catch(err){toast('Could not restore this backup: '+err.message,true);}};reader.readAsText(file);};
    input.click();
  }

  async function restoreDeleted(kind,id,name){if(!confirm(`Restore ${name}?`))return;try{const r=await api(`/api/trash/${kind}/${encodeURIComponent(id)}/restore`,{method:'POST'});state.me=r.state;closeRecoveryCenter();toast(`${name} restored`);navigate('home');}catch(err){toast(err.message,true);}}
  async function restoreDeviceSnapshot(id){const snap=await getDeviceRecovery(id);if(!snap)return toast('Recovery copy not found',true);if(!confirm(`Restore the class as it was on ${new Date(snap.at).toLocaleString()}? Current changes will be replaced.`))return;try{await captureDeviceRecovery('Before restoring device recovery',true);const r=await api('/api/restore',{method:'POST',body:snap.payload});state.me=r.state;await saveDeviceMirror(snap.payload,'Restored class data');closeRecoveryCenter();toast('Earlier version restored');renderShell();navigate('home');}catch(err){toast(err.message,true);}}
  async function restoreDeviceMirror(){const snap=await loadDeviceMirror();if(!snap)return toast('Protected device copy not found',true);if(!confirm(`Restore the latest protected copy from ${new Date(snap.at).toLocaleString()}? Current changes will be replaced.`))return;try{await captureDeviceRecovery('Before restoring protected copy',true);const r=await api('/api/restore',{method:'POST',body:snap.payload});state.me=r.state;closeRecoveryCenter();toast('Protected device copy restored');renderShell();navigate('home');}catch(err){toast(err.message,true);}}
  async function restoreServerSnapshot(id,at){if(!confirm(`Restore the server recovery copy from ${new Date(at).toLocaleString()}? Current changes will be replaced.`))return;try{await captureDeviceRecovery('Before restoring server recovery',true);const r=await api('/api/recovery/restore',{method:'POST',body:{snapshotId:id}});state.me=r.state;closeRecoveryCenter();toast('Server recovery restored');renderShell();navigate('home');}catch(err){toast(err.message,true);}}
  function closeRecoveryCenter(){document.getElementById('recoveryModal')?.remove();}
  async function openRecoveryCenter(){
    const d=state.me||{},device=await loadDeviceRecoveries(30),mirror=await loadDeviceMirror(),server=d.recovery?.serverSnapshots||[],tp=d.trash?.pupils||[],ts=d.trash?.subjects||[];
    const modal=document.createElement('div');modal.id='recoveryModal';modal.className='recovery-overlay';
    const fmt=x=>x?new Date(x).toLocaleString():'Unknown time';
    modal.innerHTML=`<div class="recovery-modal"><div class="recovery-head"><div><h2>Recovery Centre</h2><p>Restore accidentally deleted records or return the class to an earlier saved version.</p></div><button id="closeRecovery" class="icon-close">×</button></div>
      <section class="recovery-section"><h3>Recycle Bin</h3>${(!tp.length&&!ts.length)?'<p class="recovery-empty">No deleted pupils or subjects.</p>':`${tp.map(x=>`<div class="recovery-row"><div><b>👤 ${esc(x.name)}</b><small>Deleted ${esc(fmt(x.removedAt))}</small></div><button class="btn ghost small" data-restore-pupil="${esc(x.id)}" data-name="${esc(x.name)}">Restore</button></div>`).join('')}${ts.map(x=>`<div class="recovery-row"><div><b>📘 ${esc(x.name)}</b><small>Deleted ${esc(fmt(x.removedAt))}</small></div><button class="btn ghost small" data-restore-subject="${esc(x.id)}" data-name="${esc(x.name)}">Restore</button></div>`).join('')}`}</section>
      <section class="recovery-section"><h3>One-year protection on this device</h3><p class="recovery-note">Every successful save updates a full protected copy on this device. It is retained for 365 days from the latest save, and rolling recovery points are also kept for up to one year unless this browser/app storage is cleared.</p>${mirror?`<div class="recovery-row protected"><div><b>🛡 Latest protected class copy</b><small>Saved ${esc(fmt(mirror.at))} • protected until ${esc(fmt(mirror.keepUntil))}</small></div><button class="btn primary small" id="restoreDeviceMirror">Restore</button></div>`:'<p class="recovery-empty">No protected device copy yet.</p>'}${device.length?device.map(x=>`<div class="recovery-row"><div><b>${esc(x.reason||'Automatic recovery')}</b><small>${esc(fmt(x.at))}</small></div><button class="btn ghost small" data-device-recovery="${esc(x.id)}">Restore</button></div>`).join(''):'<p class="recovery-empty">No earlier recovery points yet.</p>'}</section>
      <section class="recovery-section"><h3>Recent server recovery copies</h3>${server.length?server.map(x=>`<div class="recovery-row"><div><b>${esc(x.reason||'Automatic recovery')}</b><small>${esc(fmt(x.at))}</small></div><button class="btn ghost small" data-server-recovery="${esc(x.id)}" data-at="${esc(x.at)}">Restore</button></div>`).join(''):'<p class="recovery-empty">No server recovery copies yet.</p>'}</section>
      <div class="recovery-footer"><button id="makeRecoveryNow" class="btn primary">Save Recovery Copy Now</button><button id="closeRecovery2" class="btn ghost">Close</button></div></div>`;
    document.body.appendChild(modal);byId('closeRecovery').onclick=closeRecoveryCenter;byId('closeRecovery2').onclick=closeRecoveryCenter;modal.onclick=e=>{if(e.target===modal)closeRecoveryCenter();};
    modal.querySelectorAll('[data-restore-pupil]').forEach(b=>b.onclick=()=>restoreDeleted('pupils',b.dataset.restorePupil,b.dataset.name));modal.querySelectorAll('[data-restore-subject]').forEach(b=>b.onclick=()=>restoreDeleted('subjects',b.dataset.restoreSubject,b.dataset.name));modal.querySelectorAll('[data-device-recovery]').forEach(b=>b.onclick=()=>restoreDeviceSnapshot(b.dataset.deviceRecovery));modal.querySelectorAll('[data-server-recovery]').forEach(b=>b.onclick=()=>restoreServerSnapshot(b.dataset.serverRecovery,b.dataset.at));if(byId('restoreDeviceMirror'))byId('restoreDeviceMirror').onclick=restoreDeviceMirror;
    byId('makeRecoveryNow').onclick=async()=>{await captureDeviceMirror('Manual protected copy');await captureDeviceRecovery('Manual recovery copy',true);toast('Protected recovery copy saved');closeRecoveryCenter();await refresh();await openRecoveryCenter();};
  }

  function renderHome(c){
    const d=state.me,{total,completedCells}=stats(),pct=total?Math.round(completedCells/total*100):0,ps=progressSummary(d),nextAssessment=nextAssessmentName(assessmentLabel(d));
    const schoolType=d.class?.schoolType==='BOARDING'?'Boarding School':'Day School';
    const continueHtml=ps.next?`<button id="continuePupil" class="btn primary big full continue-work">Continue ${esc(ps.next.p.name)} — ${ps.next.m.summary.completedCount}/${ps.next.m.summary.total} subjects →</button>`:(d.pupils?.length?'<div class="all-complete-banner">✓ All pupils have been checked for this assessment.</div>':'');
    const calendar=schoolCalendarLabel(d);
    const storageBanner=`<div class="cloud-status ok">✓ One-year device protection active — every successful save keeps a full class copy on this browser for 365 days. Use Download Backup before changing device or clearing browser data.</div>`;
    c.innerHTML=`<section class="hero"><span class="eyebrow">CLASS TEACHER MODE</span><h1>${esc(d.class?.name||'My Class')}</h1><p>${esc(assessmentLabel(d))} • ${esc(d.class?.term||'Term 1')} ${esc(d.class?.academicYear||new Date().getFullYear())} • ${esc(schoolType)} • ${esc(d.class?.gradingSystem==='CBC'?'CBC':'OBC')} grading</p>${calendar?`<div class="hero-calendar">${esc(calendar)}</div>`:''}<div class="progress"><span style="width:${pct}%"></span></div><small>${completedCells}/${total} subject entries checked for this assessment</small></section>
      ${storageBanner}
      <div class="dashboard-stats"><div><b>${d.pupils?.length||0}</b><span>Pupils</span></div><div><b>${ps.complete}</b><span>Complete</span></div><div><b>${ps.inProgress}</b><span>In progress</span></div><div><b>${ps.notStarted}</b><span>Not started</span></div></div>
      ${continueHtml}
      ${(d.subjects?.length||0)===0?'<div class="notice">Step 2: add the subjects taught in this class.</div>':(d.pupils?.length||0)===0?'<div class="notice">Step 3: add the first pupil. Results will open immediately after the pupil is saved.</div>':''}
      ${nextAssessment?`<section class="next-assessment-card"><div><b>When ${esc(assessmentLabel(d))} is finished</b><span>Keep the same subjects and pupils and open a fresh results sheet for ${esc(nextAssessment)}.</span></div><button id="startNextAssessment" class="btn ghost">Start ${esc(nextAssessment)} →</button></section>`:''}
      <div class="action-grid">
        <button class="action-card" data-go="setup"><b>1. Class Details</b><span>Teacher, school type, class, term, assessment and grading.</span></button>
        <button class="action-card subject-action" data-go="subjects"><b>2. ＋ Subjects</b><span>Add or edit subjects in the order you teach them.</span></button>
        <button class="action-card pupil-action" data-go="pupils"><b>3. 👥 Pupils & Results</b><span>Add each pupil, then enter that pupil's marks subject by subject.</span></button>
        <button class="action-card" data-go="reports"><b>4. ▤ Reports</b><span>Class position, TOTAL SAT, AI comment, PDF and WhatsApp.</span></button>
        <button class="action-card" data-go="results"><b>✎ Results Grid</b><span>Use this when you need to review or correct several marks.</span></button>
      </div>
      <section class="backup-card"><div><b>Data Protection & Recovery</b><span>Every save updates a protected device copy kept for 365 days. Earlier recovery points and deleted pupils/subjects can also be restored.</span></div><div class="backup-actions"><button id="openRecovery" class="btn primary">Recovery Centre</button><button id="downloadBackup" class="btn ghost">Download Backup</button><button id="restoreBackup" class="btn ghost">Restore File</button></div></section>`;
    c.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>navigate(b.dataset.go));
    if(byId('startNextAssessment'))byId('startNextAssessment').onclick=()=>startAssessment(nextAssessment);
    if(byId('continuePupil'))byId('continuePupil').onclick=()=>openGuidedResults(ps.next.p.id,firstMissingSubjectIndex(ps.next.p.id));
    if(byId('openRecovery'))byId('openRecovery').onclick=openRecoveryCenter;
    if(byId('downloadBackup'))byId('downloadBackup').onclick=downloadWorkspaceBackup;
    if(byId('restoreBackup'))byId('restoreBackup').onclick=restoreWorkspaceBackup;
  }

  function splitStoredName(p){
    const first=String(p.firstName||'').trim(),surname=String(p.surname||'').trim();
    if(first||surname)return{firstName:first,surname};
    const parts=String(p.name||'').trim().split(/\s+/).filter(Boolean);
    return{firstName:parts.shift()||'',surname:parts.join(' ')};
  }


  let tesseractLoader=null,pdfLoader=null,xlsxLoader=null,mammothLoader=null,zipLoader=null,heicLoader=null;
  let activeOcrWorker=null,activeOcrWorkerPromise=null,activeOcrProgress=null;
  function loadScriptOnce(test,url,slotName,errorMessage){
    if(test())return Promise.resolve(test());
    if(window[slotName])return window[slotName];
    window[slotName]=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src=url;script.async=true;script.crossOrigin='anonymous';
      const fail=()=>{try{script.remove();}catch{}window[slotName]=null;reject(new Error(errorMessage));};
      script.onload=()=>test()?resolve(test()):fail();script.onerror=fail;document.head.appendChild(script);
    });
    return window[slotName];
  }
  async function loadScriptFallback(test,urls,slotName,errorMessage){
    if(test())return test();let last=null;
    for(let i=0;i<urls.length;i++){
      try{return await loadScriptOnce(test,urls[i],slotName,errorMessage);}catch(err){last=err;window[slotName]=null;}
    }
    throw last||new Error(errorMessage);
  }
  function loadTesseract(){
    if(window.Tesseract)return Promise.resolve(window.Tesseract);
    if(tesseractLoader)return tesseractLoader;
    tesseractLoader=loadScriptFallback(()=>window.Tesseract,[
      'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',
      'https://unpkg.com/tesseract.js@5/dist/tesseract.min.js'
    ],'__edusendTesseract','Could not load the image reader. Make sure the phone has internet access, then try again.').catch(err=>{tesseractLoader=null;throw err;});
    return tesseractLoader;
  }
  function loadPdfJs(){
    if(window.pdfjsLib)return Promise.resolve(window.pdfjsLib);
    if(pdfLoader)return pdfLoader;
    pdfLoader=loadScriptFallback(()=>window.pdfjsLib,[
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
      'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js'
    ],'__edusendPdf','Could not load the PDF reader. Check the internet connection and try again.').then(P=>{P.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';return P;}).catch(err=>{pdfLoader=null;throw err;});
    return pdfLoader;
  }
  function loadXlsx(){
    if(window.XLSX)return Promise.resolve(window.XLSX);
    if(xlsxLoader)return xlsxLoader;
    xlsxLoader=loadScriptFallback(()=>window.XLSX,[
      'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
      'https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js'
    ],'__edusendXlsx','Could not load the spreadsheet reader. Check the internet connection and try again.').catch(err=>{xlsxLoader=null;throw err;});
    return xlsxLoader;
  }
  function loadMammoth(){
    if(window.mammoth)return Promise.resolve(window.mammoth);
    if(mammothLoader)return mammothLoader;
    mammothLoader=loadScriptFallback(()=>window.mammoth,[
      'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js',
      'https://unpkg.com/mammoth@1.8.0/mammoth.browser.min.js'
    ],'__edusendMammoth','Could not load the Word document reader. Check the internet connection and try again.').catch(err=>{mammothLoader=null;throw err;});
    return mammothLoader;
  }
  function loadJSZip(){
    if(window.JSZip)return Promise.resolve(window.JSZip);
    if(zipLoader)return zipLoader;
    zipLoader=loadScriptFallback(()=>window.JSZip,[
      'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
      'https://unpkg.com/jszip@3.10.1/dist/jszip.min.js'
    ],'__edusendZip','Could not load the document reader. Check the internet connection and try again.').catch(err=>{zipLoader=null;throw err;});
    return zipLoader;
  }
  function loadHeic2Any(){
    if(window.heic2any)return Promise.resolve(window.heic2any);
    if(heicLoader)return heicLoader;
    heicLoader=loadScriptFallback(()=>window.heic2any,[
      'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js',
      'https://unpkg.com/heic2any@0.0.4/dist/heic2any.min.js'
    ],'__edusendHeic','Could not load the HEIC/HEIF image converter. Check the internet connection and try again.').catch(err=>{heicLoader=null;throw err;});
    return heicLoader;
  }
  async function imageSourceForOcr(file){
    const ext=extOf(file),type=String(file?.type||'').toLowerCase();
    if(ext==='.heic'||ext==='.heif'||type.includes('heic')||type.includes('heif')){
      const convert=await loadHeic2Any();
      const out=await convert({blob:file,toType:'image/jpeg',quality:0.92});
      return Array.isArray(out)?out[0]:out;
    }
    return file;
  }
  async function ensureOcrWorker(onProgress){
    activeOcrProgress=onProgress||null;if(activeOcrWorker)return activeOcrWorker;if(activeOcrWorkerPromise)return activeOcrWorkerPromise;
    activeOcrWorkerPromise=(async()=>{
      const T=await loadTesseract();const logger=m=>{if(m.status==='recognizing text'&&Number.isFinite(m.progress)&&activeOcrProgress)activeOcrProgress(m.progress);};
      const configs=[
        {workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5',langPath:'https://tessdata.projectnaptha.com/4.0.0',logger},
        {workerPath:'https://unpkg.com/tesseract.js@5/dist/worker.min.js',corePath:'https://unpkg.com/tesseract.js-core@5',langPath:'https://tessdata.projectnaptha.com/4.0.0',logger}
      ];
      let last=null;
      for(const options of configs){try{return await T.createWorker('eng',1,options);}catch(err){console.warn('OCR worker source failed',err);last=err;}}
      throw new Error(`Image reader could not start${last?.message?`: ${last.message}`:''}`);
    })();
    try{activeOcrWorker=await activeOcrWorkerPromise;return activeOcrWorker;}finally{activeOcrWorkerPromise=null;}
  }
  async function releaseOcrWorker(){const w=activeOcrWorker;activeOcrWorker=null;activeOcrWorkerPromise=null;activeOcrProgress=null;if(w){try{await w.terminate();}catch{}}}
  function ocrTokenClean(v){return String(v||'').replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9%.'’\-]+$/g,'').trim();}
  function ocrSex(v){const x=String(v||'').replace(/[^A-Za-z]/g,'').toUpperCase();return x==='F'||x==='FEMALE'?'F':x==='M'||x==='MALE'?'M':'';}
  function ocrMark(v){const x=String(v||'').trim().toUpperCase();if(/^(ABS|ABSENT|A)$/.test(x))return'ABSENT';const n=Number(x.replace('%',''));return Number.isFinite(n)&&n>=0&&n<=100?n:null;}
  function ocrMarkLoose(v){let x=String(v||'').trim().toUpperCase().replace(/\s+/g,'');if(!x)return null;if(/^[-–—]+$/.test(x)||/^(ABS|ABSENT)$/.test(x))return'ABSENT';x=x.replace(/[OQ]/g,'0').replace(/[IL|]/g,'1').replace(/S/g,'5').replace(/B/g,'8').replace(/[^0-9.-]/g,'');if(!x)return null;const n=Number(x);return Number.isFinite(n)&&n>=0&&n<=100?n:null;}
  function parseScreenshotText(text,mode='NAMES'){
    const subjects=state.me?.subjects||[],subjectWords=subjects.map(s=>String(s.name||'').toLowerCase()).filter(Boolean),rows=[];
    const seen=new Set();
    for(let raw of String(text||'').split(/\r?\n/)){
      raw=raw.replace(/[|\t,;]+/g,' ').replace(/\s+/g,' ').trim();
      if(!raw||raw.length<3)continue;
      const lower=raw.toLowerCase();
      if((lower.includes('name')&&(lower.includes('sex')||lower.includes('gender'))) || lower.includes('total') || lower.includes('position') || lower.includes('average'))continue;
      const subjectHits=subjectWords.filter(x=>x&&lower.includes(x)).length;if(subjectHits>=2)continue;
      let tokens=raw.split(' ').map(ocrTokenClean).filter(Boolean);
      if(tokens.length<2)continue;
      if(/^\d{1,3}[.)-]?$/.test(tokens[0]) && /[A-Za-z]/.test(tokens[1]||''))tokens.shift();
      let sex='',sexIndex=-1;
      for(let i=2;i<tokens.length;i++){const sx=ocrSex(tokens[i]);if(sx){sex=sx;sexIndex=i;break;}}
      let firstData=tokens.findIndex((t,i)=>i>0&&(ocrMark(t)!==null||ocrSex(t)));
      if(firstData<0)firstData=tokens.length;
      const nameEnd=sexIndex>=2?sexIndex:firstData;
      let nameTokens=tokens.slice(0,nameEnd).filter(t=>/[A-Za-z]/.test(t) && !/^NO\.?$/i.test(t));
      if(nameTokens.length<2)continue;
      if(nameTokens.length>5)nameTokens=nameTokens.slice(0,5);
      const surname=nameTokens[0],firstName=nameTokens.slice(1).join(' ');
      if(!firstName||!surname)continue;
      const key=(firstName+' '+surname).toLowerCase().replace(/[^a-z]/g,'');
      if(!key||seen.has(key))continue;
      const after=tokens.slice(Math.max(nameEnd+(sexIndex>=0?1:0),nameEnd));
      let marks=[];
      if(mode==='RESULTS'){
        for(const t of after){const m=ocrMarkLoose(t);if(m!==null)marks.push(m);if(marks.length>=subjects.length)break;}
      }
      rows.push({firstName,surname,sex,marks,raw});seen.add(key);
    }
    return rows;
  }
  function extOf(file){const n=String(file?.name||'').toLowerCase();const i=n.lastIndexOf('.');return i>=0?n.slice(i):'';}
  function xmlText(xml){try{return new DOMParser().parseFromString(xml,'application/xml').documentElement?.textContent||'';}catch{return String(xml||'').replace(/<[^>]+>/g,' ');}}
  function stripRtf(t){return String(t||'').replace(/\\'[0-9a-fA-F]{2}/g,' ').replace(/\\[a-zA-Z]+-?\d* ?/g,' ').replace(/[{}]/g,' ').replace(/\s+/g,' ');}
  async function imageOcrResult(source,onProgress){const worker=await ensureOcrWorker(onProgress);activeOcrProgress=onProgress||null;return worker.recognize(source);}
  async function imageToText(source,onProgress){const result=await imageOcrResult(source,onProgress);return result?.data?.text||'';}
  function ocrBox(word){const b=word?.bbox||word?.boundingBox||{};const x0=Number(b.x0??b.left??0),y0=Number(b.y0??b.top??0),x1=Number(b.x1??b.right??x0),y1=Number(b.y1??b.bottom??y0);return{x0,y0,x1,y1,cx:(x0+x1)/2,cy:(y0+y1)/2};}
  function ocrWordText(word){return String(word?.text||word?.symbols?.map?.(x=>x.text).join('')||'').trim();}
  function cleanPrintedName(value){
    const parts=String(value||'').replace(/[^A-Za-z'’\- ]+/g,' ').split(/\s+/).filter(Boolean).filter(x=>x.length>1&&!/^(SURNAME|FIRST|FIRSTNAME|SEX|MALE|FEMALE)$/i.test(x));
    return parts.map(x=>x.toLowerCase().replace(/(^|[-'’])([a-z])/g,(m,p,c)=>p+c.toUpperCase())).join(' ');
  }
  function median(nums){const a=nums.filter(Number.isFinite).sort((x,y)=>x-y);if(!a.length)return 0;const m=Math.floor(a.length/2);return a.length%2?a[m]:(a[m-1]+a[m])/2;}
  async function sourceToCanvas(source){
    let bmp=null,img=null;
    if(source instanceof HTMLCanvasElement)return source;
    try{bmp=await createImageBitmap(source);}catch{}
    if(!bmp){img=await new Promise((resolve,reject)=>{const el=new Image(),u=URL.createObjectURL(source);el.onload=()=>{URL.revokeObjectURL(u);resolve(el)};el.onerror=()=>{URL.revokeObjectURL(u);reject(new Error('Could not decode image'))};el.src=u;});}
    const sw=bmp?bmp.width:img.naturalWidth,sh=bmp?bmp.height:img.naturalHeight,maxDim=Math.max(sw,sh),scale=Math.min(2.1,Math.max(1.15,2400/maxDim));
    const canvas=document.createElement('canvas');canvas.width=Math.round(sw*scale);canvas.height=Math.round(sh*scale);const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(bmp||img,0,0,canvas.width,canvas.height);
    try{const im=ctx.getImageData(0,0,canvas.width,canvas.height),d=im.data;for(let i=0;i<d.length;i+=4){const g=.299*d[i]+.587*d[i+1]+.114*d[i+2],v=Math.max(0,Math.min(255,(g-128)*1.28+138));d[i]=d[i+1]=d[i+2]=v;}ctx.putImageData(im,0,0);}catch{}
    try{bmp?.close?.();}catch{}return canvas;
  }
  function normOcr(t){return String(t||'').toUpperCase().replace(/[^A-Z0-9]/g,'');}
  function findHeaderWord(W,names){return W.find(w=>names.includes(normOcr(w.text)));}
  function cleanPrintedToken(value){
    const noise=new Set(['LUMEZI','BOARDING','SECONDARY','SCHOOL','WEEK','FOUR','ASSESSMENT','TERM','GRADE','MARK','SCHEDULE','NOTE','DO','NOT','SEPARATE','PHYSICS','FROM','CHEMISTRY','SURNAME','FIRSTNAME','FIRST','NAME','SEX','SN']);
    let x=String(value||'').replace(/[^A-Za-z'’\-]/g,'').trim();
    if(x.length<2||x.length>24)return'';const up=x.toUpperCase();if(noise.has(up))return'';
    return x.toLowerCase().replace(/(^|[-'’])([a-z])/g,(m,p,c)=>p+c.toUpperCase());
  }
  function ocrSexLoose(v){const x=String(v||'').replace(/[^A-Za-z]/g,'').toUpperCase();if(x==='M'||x==='MM')return'M';if(x==='F'||x==='FF')return'F';return'';}
  function editDistance(a,b){a=String(a||'');b=String(b||'');const d=Array(b.length+1).fill(0).map((_,j)=>j);for(let i=1;i<=a.length;i++){let prev=d[0];d[0]=i;for(let j=1;j<=b.length;j++){const old=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=old;}}return d[b.length];}
  function fuzzySubjectCode(raw){const code=normOcr(raw);if(SUBJECT_CODE_MAP[code])return code;const candidates=Object.keys(SUBJECT_CODE_MAP).filter(x=>x.length>=2&&x.length<=5);let best='',dist=9;for(const c of candidates){if(Math.abs(c.length-code.length)>1)continue;const d=editDistance(code,c);if(d<dist){dist=d;best=c;}}return dist<=1?best:'';}
  function fallbackTableStructureFromWords(words,canvasWidth,canvasHeight){
    const W=(Array.isArray(words)?words:[]).map(w=>({text:ocrWordText(w),box:ocrBox(w),conf:Number(w?.confidence??w?.conf??100)})).filter(w=>w.text&&w.box.x1>w.box.x0&&w.box.y1>w.box.y0&&w.conf>=5);
    if(!W.length)return null;
    const wdt=Number(canvasWidth)||Math.max(...W.map(w=>w.box.x1)),hgt=Number(canvasHeight)||Math.max(...W.map(w=>w.box.y1));
    let serials=W.filter(w=>w.box.cx<wdt*.24&&w.box.cy>hgt*.08&&w.box.cy<hgt*.86&&/^\s*\d{1,3}[.)]?\s*$/.test(w.text)).map(w=>({y:w.box.cy,x:w.box.cx,n:Number(String(w.text).replace(/\D/g,'')),conf:w.conf})).filter(x=>x.n>=1&&x.n<=200).sort((a,b)=>a.y-b.y||b.conf-a.conf);
    const yd=[];for(const a of serials){if(!yd.length||Math.abs(a.y-yd[yd.length-1].y)>8)yd.push(a);else if(a.conf>yd[yd.length-1].conf)yd[yd.length-1]=a;}serials=yd;
    if(serials.length<3)return null;
    const gapEst=[];
    for(let i=1;i<serials.length;i++){const dn=serials[i].n-serials[i-1].n,dy=serials[i].y-serials[i-1].y;if(dn>0&&dn<=5){const g=dy/dn;if(g>10&&g<170)gapEst.push(g);}}
    const rowGap=median(gapEst.length?gapEst:serials.slice(1).map((a,i)=>a.y-serials[i].y).filter(x=>x>10&&x<170));
    if(!rowGap)return null;
    let anchors=serials.slice();
    const snX=median(serials.map(a=>a.x));
    // Find the M/F column from repeated one-letter cells near the left half of the table.
    const sexHits=[];
    for(let i=0;i<anchors.length;i++){
      const y=anchors[i].y,top=i?(anchors[i-1].y+y)/2:y-rowGap*.48,bottom=i<anchors.length-1?(y+anchors[i+1].y)/2:y+rowGap*.48;
      const sx=W.filter(w=>w.box.cy>=top&&w.box.cy<bottom&&w.box.cx>wdt*.28&&w.box.cx<wdt*.52&&!!ocrSexLoose(w.text)).sort((a,b)=>b.conf-a.conf)[0];
      if(sx)sexHits.push(sx.box.cx);
    }
    let sexX=median(sexHits);
    // Collect printed alphabetic tokens before the sex/marks area and cluster them into surname/firstname columns.
    const nameXs=[];
    const nameWords=[];
    for(let i=0;i<anchors.length;i++){
      const y=anchors[i].y,top=i?(anchors[i-1].y+y)/2:y-rowGap*.48,bottom=i<anchors.length-1?(y+anchors[i+1].y)/2:y+rowGap*.48;
      for(const w of W){
        if(w.box.cy<top||w.box.cy>=bottom||w.box.cx<=snX+8||w.box.cx>=wdt*.47)continue;
        const name=cleanPrintedToken(w.text);if(!name||ocrSexLoose(w.text))continue;
        nameXs.push(w.box.cx);nameWords.push({x:w.box.cx,name,w});
      }
    }
    if(nameXs.length<Math.min(5,anchors.length))return null;
    let sorted=nameXs.slice().sort((a,b)=>a-b),c1=sorted[Math.floor(sorted.length*.22)]||sorted[0],c2=sorted[Math.floor(sorted.length*.78)]||sorted[sorted.length-1];
    for(let k=0;k<10;k++){
      const a=[],b=[];for(const x of nameXs)((Math.abs(x-c1)<=Math.abs(x-c2))?a:b).push(x);
      if(a.length)c1=a.reduce((q,x)=>q+x,0)/a.length;if(b.length)c2=b.reduce((q,x)=>q+x,0)/b.length;
    }
    let surnameX=Math.min(c1,c2),firstX=Math.max(c1,c2);
    if(firstX-surnameX<wdt*.045)return null;
    if(!sexX)sexX=Math.min(wdt*.50,firstX+(firstX-surnameX)*.62);
    const surnameLeft=(snX+surnameX)/2,surnameRight=(surnameX+firstX)/2,firstLeft=surnameRight,firstRight=(firstX+sexX)/2,sexLeft=firstRight;
    // Reconstruct serial rows that OCR missed by using the regular row spacing and the two printed-name columns.
    const intercept=median(serials.map(a=>a.y-(a.n-1)*rowGap)),maxObserved=Math.max(...serials.map(a=>a.n));
    const expanded=[];let misses=0;
    for(let n=1;n<=Math.min(200,maxObserved+60);n++){
      const predicted=intercept+(n-1)*rowGap;if(predicted<hgt*.10)continue;if(predicted>hgt*.88)break;
      const actual=serials.find(a=>a.n===n&&Math.abs(a.y-predicted)<rowGap*.55),y=actual?.y??predicted,top=y-rowGap*.43,bottom=y+rowGap*.43;
      const inRow=W.filter(w=>w.box.cy>=top&&w.box.cy<bottom);
      const hasSurname=inRow.some(w=>w.box.cx>=surnameLeft&&w.box.cx<surnameRight&&!!cleanPrintedToken(w.text));
      const hasFirst=inRow.some(w=>w.box.cx>=firstLeft&&w.box.cx<firstRight&&!!cleanPrintedToken(w.text));
      if(actual||(hasSurname&&hasFirst)){expanded.push({y,n,x:actual?.x??snX,conf:actual?.conf??50});misses=0;}
      else{misses++;if(n>maxObserved&&expanded.length>=3&&misses>=3)break;}
    }
    if(expanded.length>=3)anchors=expanded;
    let subjectCandidates=[];
    const headerTop=Math.max(0,anchors[0].y-rowGap*1.65),headerBottom=anchors[0].y-rowGap*.18;
    for(const w of W){
      if(w.box.cy<headerTop||w.box.cy>headerBottom||w.box.cx<=sexX)continue;
      const code=fuzzySubjectCode(w.text);if(!code||SUBJECT_SKIP_CODES.has(code)||!SUBJECT_CODE_MAP[code])continue;
      if(!subjectCandidates.some(x=>x.code===code))subjectCandidates.push({code,name:SUBJECT_CODE_MAP[code],x:w.box.cx,box:w.box});
    }
    subjectCandidates.sort((a,b)=>a.x-b.x);
    // If header OCR is weak, retain subjects already configured and infer equally spaced columns.
    if(subjectCandidates.length<2&&Array.isArray(state.me?.subjects)&&state.me.subjects.length){
      const existing=state.me.subjects.slice(0,10),start=Math.max(sexX+wdt*.035,wdt*.47),end=wdt*.93,step=(end-start)/Math.max(1,existing.length-1);
      subjectCandidates=existing.map((sub,i)=>({code:'',name:sub.name,x:start+i*step,box:{cx:start+i*step}}));
    }
    const subjects=[];for(const h of subjectCandidates){if(subjects.length>=10)break;if(!subjects.some(s=>s.name.toLowerCase()===h.name.toLowerCase()))subjects.push(h);}
    const firstSubjectX=subjects[0]?.x||Math.min(wdt*.55,sexX+wdt*.06),sexRight=(sexX+firstSubjectX)/2;
    const rows=[];
    const choose=(inRow,lo,hi,target)=>inRow.filter(w=>w.box.cx>=lo&&w.box.cx<hi&&w.conf>=10).map(w=>({name:cleanPrintedToken(w.text),w})).filter(x=>x.name).sort((a,b)=>b.w.conf-a.w.conf||Math.abs(a.w.box.cx-target)-Math.abs(b.w.box.cx-target))[0]?.name||'';
    for(let i=0;i<anchors.length;i++){
      const y=anchors[i].y,top=i?(anchors[i-1].y+y)/2:y-rowGap*.48,bottom=i<anchors.length-1?(y+anchors[i+1].y)/2:y+rowGap*.48,inRow=W.filter(w=>w.box.cy>=top&&w.box.cy<bottom);
      const surname=choose(inRow,surnameLeft,surnameRight,surnameX),firstName=choose(inRow,firstLeft,firstRight,firstX);
      let sex='';for(const w of inRow.filter(w=>w.box.cx>=sexLeft&&w.box.cx<sexRight).sort((a,b)=>Math.abs(a.box.cx-sexX)-Math.abs(b.box.cx-sexX)||b.conf-a.conf)){sex=ocrSexLoose(w.text);if(sex)break;}
      rows.push({serial:anchors[i].n||i+1,surname,firstName,sex,marks:Array(subjects.length).fill(null),top,bottom,y,needsReview:!(surname&&firstName&&sex)});
    }
    return{subjects,rows,headerY:headerBottom,headH:rowGap*.7,surnameLeft,surnameRight,firstLeft,firstRight,sexLeft,sexRight,surnameX,firstX,sexX,width:wdt,words:W,fallback:true};
  }
  function tableStructureFromWords(words){
    const W=(Array.isArray(words)?words:[]).map(w=>({text:ocrWordText(w),box:ocrBox(w),conf:Number(w?.confidence??w?.conf??100)})).filter(w=>w.text&&w.box.x1>w.box.x0&&w.box.y1>w.box.y0&&w.conf>=8);
    if(!W.length)return null;
    const surnameHead=findHeaderWord(W,['SURNAME','SURNAMEE','SURNAM']);
    let firstHead=findHeaderWord(W,['FIRSTNAME','FIRSTNAMES','FORENAME','FIRSTNAM']);
    if(!firstHead){const fw=findHeaderWord(W,['FIRST']);if(fw){const near=W.filter(w=>normOcr(w.text)==='NAME'&&w.box.cx>fw.box.cx).sort((a,b)=>Math.abs(a.box.cy-fw.box.cy)-Math.abs(b.box.cy-fw.box.cy))[0];if(near&&Math.abs(near.box.cy-fw.box.cy)<60)firstHead={text:'FIRSTNAME',box:{x0:fw.box.x0,x1:near.box.x1,y0:Math.min(fw.box.y0,near.box.y0),y1:Math.max(fw.box.y1,near.box.y1),cx:(fw.box.cx+near.box.cx)/2,cy:(fw.box.cy+near.box.cy)/2},conf:Math.min(fw.conf,near.conf)};}}
    const sexHead=findHeaderWord(W,['SEX','GENDER']);
    if(!surnameHead||!firstHead||!sexHead)return null;
    const snHead=findHeaderWord(W,['SN','SNO','NO']);
    const headerY=median([surnameHead.box.cy,firstHead.box.cy,sexHead.box.cy]),headH=median([surnameHead.box.y1-surnameHead.box.y0,firstHead.box.y1-firstHead.box.y0,sexHead.box.y1-sexHead.box.y0])||24;
    const subjectHeaders=[];
    for(const w of W){
      if(w.box.cx<=sexHead.box.cx||Math.abs(w.box.cy-headerY)>Math.max(46,headH*2.4))continue;
      let code=fuzzySubjectCode(w.text);if(!code||SUBJECT_SKIP_CODES.has(code))continue;
      const name=SUBJECT_CODE_MAP[code];if(!name)continue;
      if(!subjectHeaders.some(x=>x.code===code))subjectHeaders.push({code,name,x:w.box.cx,box:w.box});
    }
    subjectHeaders.sort((a,b)=>a.x-b.x);const subjects=[];for(const h of subjectHeaders){if(subjects.length>=10)break;if(!subjects.some(s=>s.name.toLowerCase()===h.name.toLowerCase()))subjects.push(h);}
    const surnameX=surnameHead.box.cx,firstX=firstHead.box.cx,sexX=sexHead.box.cx;
    const firstSubjectX=subjects[0]?.x || (sexX+Math.max(55,(sexX-firstX)*.9));
    const snX=snHead?.box.cx ?? Math.max(0,surnameX-(firstX-surnameX)*.72);
    const surnameLeft=(snX+surnameX)/2,surnameRight=(surnameX+firstX)/2,firstLeft=surnameRight,firstRight=(firstX+sexX)/2,sexLeft=firstRight,sexRight=(sexX+firstSubjectX)/2;
    let anchors=W.filter(w=>w.box.cy>headerY+headH*.6&&w.box.cx< surnameLeft&&/^\d{1,3}[.)]?$/.test(String(w.text).replace(/\s/g,''))).map(w=>({y:w.box.cy,n:Number(String(w.text).replace(/\D/g,''))})).filter(x=>x.n>=1&&x.n<=200).sort((a,b)=>a.y-b.y);
    const ded=[];for(const a of anchors){if(!ded.length||Math.abs(a.y-ded[ded.length-1].y)>9)ded.push(a);}anchors=ded;
    if(anchors.length<3){
      anchors=W.filter(w=>w.box.cy>headerY+headH*.6&&w.box.cx>=sexLeft&&w.box.cx<sexRight&&!!ocrSexLoose(w.text)).map(w=>({y:w.box.cy,n:0})).sort((a,b)=>a.y-b.y);
      const d=[];for(const a of anchors){if(!d.length||Math.abs(a.y-d[d.length-1].y)>9)d.push(a);}anchors=d;
    }
    if(anchors.length<2)return null;
    const rowGap=median(anchors.slice(1).map((a,i)=>a.y-anchors[i].y).filter(x=>x>10))||headH*1.8;
    const rows=[];
    const chooseName=(inRow,lo,hi,targetX)=>{
      const cands=inRow.filter(w=>w.box.cx>=lo&&w.box.cx<hi&&w.conf>=18).map(w=>({name:cleanPrintedToken(w.text),w})).filter(x=>x.name).sort((a,b)=>((b.w.conf-a.w.conf)*1.5)+(Math.abs(a.w.box.cx-targetX)-Math.abs(b.w.box.cx-targetX)));
      return cands[0]?.name||'';
    };
    for(let i=0;i<anchors.length;i++){
      const y=anchors[i].y,top=i?(anchors[i-1].y+y)/2:y-rowGap*.48,bottom=i<anchors.length-1?(y+anchors[i+1].y)/2:y+rowGap*.48;
      const inRow=W.filter(w=>w.box.cy>=top&&w.box.cy<bottom);
      const surname=chooseName(inRow,surnameLeft,surnameRight,surnameX),firstName=chooseName(inRow,firstLeft,firstRight,firstX);
      let sex='';for(const w of inRow.filter(w=>w.box.cx>=sexLeft&&w.box.cx<sexRight).sort((a,b)=>Math.abs(a.box.cx-sexX)-Math.abs(b.box.cx-sexX))){sex=ocrSexLoose(w.text);if(sex)break;}
      rows.push({serial:anchors[i].n||i+1,surname,firstName,sex,marks:Array(subjects.length).fill(null),top,bottom,y});
    }
    return{subjects,rows,headerY,headH,surnameLeft,surnameRight,firstLeft,firstRight,sexLeft,sexRight,surnameX,firstX,sexX,width:Math.max(...W.map(w=>w.box.x1)),words:W};
  }
  function cropCanvasRegion(canvas,x0,y0,x1,y1,scale=1.7){
    x0=Math.max(0,Math.floor(x0));y0=Math.max(0,Math.floor(y0));x1=Math.min(canvas.width,Math.ceil(x1));y1=Math.min(canvas.height,Math.ceil(y1));
    const out=document.createElement('canvas');out.width=Math.max(1,Math.round((x1-x0)*scale));out.height=Math.max(1,Math.round((y1-y0)*scale));const ctx=out.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingEnabled=true;ctx.drawImage(canvas,x0,y0,x1-x0,y1-y0,0,0,out.width,out.height);return{canvas:out,x0,y0,scale};
  }
  async function refineIdentityColumns(table,canvas,worker,onStatus){
    if(!table?.rows?.length)return table;const y0=Math.max(0,Math.min(...table.rows.map(r=>r.top))),y1=Math.min(canvas.height,Math.max(...table.rows.map(r=>r.bottom)));
    const configs=[['surname',table.surnameLeft,table.surnameRight],['firstName',table.firstLeft,table.firstRight],['sex',table.sexLeft,table.sexRight]];
    for(let ci=0;ci<configs.length;ci++){
      const [key,lo,hi]=configs[ci],pad=Math.max(4,(hi-lo)*.05),cr=cropCanvasRegion(canvas,lo-pad,y0,hi+pad,y1,key==='sex'?2.1:1.8);
      try{await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1',tessedit_char_whitelist:key==='sex'?'MFmf':"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-'"});}catch{}
      onStatus&&onStatus(`Refining ${key==='firstName'?'first names':key}…`,.55+ci*.08);
      const res=await worker.recognize(cr.canvas),words=(res?.data?.words||[]).map(w=>({text:ocrWordText(w),box:ocrBox(w),conf:Number(w?.confidence??w?.conf??100)})).filter(w=>w.text&&w.conf>=10);
      for(const row of table.rows){
        const rt=(row.top-y0)*cr.scale,rb=(row.bottom-y0)*cr.scale,ry=(row.y-y0)*cr.scale;
        const cands=words.filter(w=>w.box.cy>=rt&&w.box.cy<rb).sort((a,b)=>Math.abs(a.box.cy-ry)-Math.abs(b.box.cy-ry)||b.conf-a.conf);
        if(key==='sex'){for(const w of cands){const sx=ocrSexLoose(w.text);if(sx){row.sex=sx;break;}}}
        else{const n=cands.map(w=>({name:cleanPrintedToken(w.text),w})).filter(x=>x.name).sort((a,b)=>b.w.conf-a.w.conf)[0]?.name;if(n)row[key]=n;}
      }
    }
    table.rows=table.rows.filter(r=>r.surname||r.firstName||r.sex);
    for(const r of table.rows)r.needsReview=!(r.surname&&r.firstName&&r.sex);
    return table;
  }
  async function refineSubjectHeaders(table,canvas,worker,onStatus){
    if(!table?.rows?.length||table.subjects?.length>=2)return table;
    const gaps=table.rows.slice(1).map((r,i)=>r.y-table.rows[i].y).filter(x=>x>10),rowGap=median(gaps)||Math.max(26,(table.rows[0].bottom-table.rows[0].top));
    const y1=Math.max(1,table.rows[0].top+rowGap*.06),y0=Math.max(0,y1-rowGap*1.45),x0=Math.max(0,(table.sexX||canvas.width*.40)+canvas.width*.018),x1=Math.min(canvas.width,canvas.width*.97);
    const cr=cropCanvasRegion(canvas,x0,y0,x1,y1,2.2);
    try{await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1',tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZ'});}catch{}
    onStatus&&onStatus('Reading subject headings…',.72);
    const res=await worker.recognize(cr.canvas),words=(res?.data?.words||[]).map(w=>({text:ocrWordText(w),box:ocrBox(w),conf:Number(w?.confidence??w?.conf??100)})).filter(w=>w.text&&w.conf>=5);
    const found=[];
    for(const w of words){const code=fuzzySubjectCode(w.text);if(!code||SUBJECT_SKIP_CODES.has(code)||!SUBJECT_CODE_MAP[code])continue;const srcX=x0+w.box.cx/cr.scale;if(!found.some(x=>x.code===code))found.push({code,name:SUBJECT_CODE_MAP[code],x:srcX,box:{cx:srcX}});}
    found.sort((a,b)=>a.x-b.x);
    if(found.length){table.subjects=[];for(const h of found){if(table.subjects.length>=10)break;if(!table.subjects.some(s=>s.name.toLowerCase()===h.name.toLowerCase()))table.subjects.push(h);}const first=table.subjects[0]?.x;if(first)table.sexRight=((table.sexX||x0)+first)/2;}
    return table;
  }
  function attachMarksByCoordinates(table,words){
    if(!table?.subjects?.length)return table;const W=(Array.isArray(words)?words:[]).map(w=>({text:ocrWordText(w),box:ocrBox(w),conf:Number(w?.confidence??w?.conf??100)})).filter(w=>w.text&&w.box.x1>w.box.x0&&w.box.y1>w.box.y0&&w.conf>=5);
    const centers=table.subjects.map(s=>s.x),bounds=centers.map((x,i)=>({lo:i?((centers[i-1]+x)/2):(x-(centers[1]??x+80)-x)/2,hi:i<centers.length-1?((x+centers[i+1])/2):(x+(x-(centers[i-1]??x-80))/2)}));
    table.subjectBounds=bounds;
    for(const row of table.rows){row.marks=table.subjects.map((s,i)=>{const b=bounds[i],tokens=W.filter(w=>w.box.cy>=row.top&&w.box.cy<row.bottom&&w.box.cx>=b.lo&&w.box.cx<b.hi).sort((a,b)=>a.box.x0-b.box.x0).map(w=>w.text);if(!tokens.length)return null;const joined=tokens.join('');let m=ocrMarkLoose(joined);if(m!==null)return m;for(const t of tokens){m=ocrMarkLoose(t);if(m!==null)return m;}return null;});}
    return table;
  }
  async function refineMarksByColumns(table,canvas,worker,onStatus){
    if(!table?.subjects?.length||!table?.rows?.length)return table;const y0=Math.max(0,Math.min(...table.rows.map(r=>r.top))),y1=Math.min(canvas.height,Math.max(...table.rows.map(r=>r.bottom))),centers=table.subjects.map(s=>s.x),bounds=table.subjectBounds||centers.map((x,i)=>({lo:i?((centers[i-1]+x)/2):x-45,hi:i<centers.length-1?((x+centers[i+1])/2):x+45}));
    for(let i=0;i<table.subjects.length;i++){
      const b=bounds[i],cr=cropCanvasRegion(canvas,b.lo,y0,b.hi,y1,1.9);try{await worker.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:'0123456789-'});}catch{}
      onStatus&&onStatus(`Reading ${table.subjects[i].name} marks…`,.78+(i/Math.max(1,table.subjects.length))*.2);
      const res=await worker.recognize(cr.canvas),words=(res?.data?.words||[]).map(w=>({text:ocrWordText(w),box:ocrBox(w),conf:Number(w?.confidence??w?.conf??100)})).filter(w=>w.text&&w.conf>=4);
      for(const row of table.rows){const rt=(row.top-y0)*cr.scale,rb=(row.bottom-y0)*cr.scale,ry=(row.y-y0)*cr.scale;const cands=words.filter(w=>w.box.cy>=rt&&w.box.cy<rb).sort((a,b)=>Math.abs(a.box.cy-ry)-Math.abs(b.box.cy-ry)||b.conf-a.conf);for(const w of cands){const m=ocrMarkLoose(w.text);if(m!==null){row.marks[i]=m;break;}}}
    }
    return table;
  }
  async function imageToStructuredClass(file,onStatus){
    const source=await imageSourceForOcr(file),canvas=await sourceToCanvas(source),worker=await ensureOcrWorker(p=>onStatus&&onStatus(`Reading table structure ${file.name}…`,p*.48));
    try{await worker.setParameters({preserve_interword_spaces:'1',tessedit_pageseg_mode:'6'});}catch{}
    // Sparse text is better for photographed tables; fall back to block OCR and geometry if headings are missed.
    try{await worker.setParameters({preserve_interword_spaces:'1',tessedit_pageseg_mode:'11'});}catch{}
    const sparse=await worker.recognize(canvas);let allWords=[...(sparse?.data?.words||[])];
    let table=tableStructureFromWords(allWords);
    if(!table){
      try{await worker.setParameters({preserve_interword_spaces:'1',tessedit_pageseg_mode:'6'});}catch{}
      const block=await worker.recognize(canvas);allWords=allWords.concat(block?.data?.words||[]);
      table=tableStructureFromWords(allWords)||fallbackTableStructureFromWords(allWords,canvas.width,canvas.height);
    }
    if(!table)throw new Error(`${file.name}: EduSend could not locate enough numbered table rows. Try a closer photo that includes the full mark table.`);
    await refineSubjectHeaders(table,canvas,worker,onStatus);
    await refineIdentityColumns(table,canvas,worker,onStatus);
    // Do not throw away the whole sheet because a few rows are uncertain. Keep valid rows and flag uncertain rows for review.
    if(!table.rows.length)throw new Error(`${file.name}: no pupil rows could be reconstructed. Try a closer photo focused on the mark table.`);
    if(table.subjects.length){
      let digitWords=[];try{await worker.setParameters({tessedit_char_whitelist:'0123456789-',tessedit_pageseg_mode:'6'});const digits=await worker.recognize(canvas);digitWords=digits?.data?.words||[];}catch{}
      attachMarksByCoordinates(table,digitWords.length?digitWords:allWords);
      await refineMarksByColumns(table,canvas,worker,onStatus);
    }
    return{subjects:table.subjects.map(s=>({code:s.code,name:s.name})),rows:table.rows.map(r=>({firstName:r.firstName,surname:r.surname,sex:r.sex,marks:r.marks,needsReview:!!r.needsReview,serial:r.serial}))};
  }
  function detectStructuredTextTable(text){
    const lines=String(text||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);let hi=-1,headers=[];
    for(let i=0;i<lines.length;i++){const parts=lines[i].split(/\t+|\s{2,}/).map(x=>x.trim()).filter(Boolean),norms=parts.map(normOcr);if(norms.some(x=>x.startsWith('SURNAME'))&&norms.some(x=>x.startsWith('FIRST'))&&norms.some(x=>x==='SEX'||x==='GENDER')){hi=i;headers=parts;break;}}
    if(hi<0)return{subjects:[],rows:parseScreenshotText(text,'RESULTS')};const norms=headers.map(normOcr),sexIdx=norms.findIndex(x=>x==='SEX'||x==='GENDER'),subjects=[];for(const h of headers.slice(sexIdx+1)){const code=normOcr(h);if(SUBJECT_SKIP_CODES.has(code))break;const name=subjectNameFromCode(code);if(name)subjects.push({code,name});}
    const rows=[];for(const line of lines.slice(hi+1)){let p=line.split(/\t+|\s{2,}/).map(x=>x.trim()).filter(Boolean);if(p.length<3)continue;if(/^\d+[.)]?$/.test(p[0]))p=p.slice(1);if(p.length<3)continue;const surname=cleanPrintedName(p[0]),firstName=cleanPrintedName(p[1]),sex=ocrSex(p[2]);if(!surname||!firstName)continue;const marks=subjects.map((_,i)=>ocrMarkLoose(p[3+i]||''));rows.push({firstName,surname,sex,marks});}
    return{subjects,rows};
  }
  async function imageToPupilRows(file,onStatus){const out=await imageToStructuredClass(file,onStatus);return out.rows.map(r=>({...r,marks:[]}));}
  async function pdfToText(file,onStatus){
    const P=await loadPdfJs(),buf=await file.arrayBuffer(),pdf=await P.getDocument({data:buf}).promise;let all=[];
    for(let i=1;i<=pdf.numPages;i++){
      if(onStatus)onStatus(`Reading PDF page ${i} of ${pdf.numPages}…`,(i-1)/pdf.numPages);
      const page=await pdf.getPage(i),tc=await page.getTextContent();let text=(tc.items||[]).map(x=>x.str||'').join(' ').trim();
      if(text.length<25){const vp=page.getViewport({scale:1.6}),canvas=document.createElement('canvas');canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);await page.render({canvasContext:canvas.getContext('2d'),viewport:vp}).promise;text=await imageToText(canvas,p=>onStatus&&onStatus(`OCR PDF page ${i} of ${pdf.numPages}…`,((i-1)+p)/pdf.numPages));}
      all.push(text);
    }
    return all.join('\n');
  }
  async function spreadsheetToText(file){const X=await loadXlsx(),wb=X.read(await file.arrayBuffer(),{type:'array'}),parts=[];for(const name of wb.SheetNames){const rows=X.utils.sheet_to_json(wb.Sheets[name],{header:1,defval:''});for(const row of rows)parts.push(row.map(v=>String(v??'').trim()).join('\t'));}return parts.join('\n');}
  async function docxToText(file){const M=await loadMammoth(),r=await M.extractRawText({arrayBuffer:await file.arrayBuffer()});return r.value||'';}
  async function zippedDocumentToText(file,kind){const Z=await loadJSZip(),zip=await Z.loadAsync(await file.arrayBuffer()),names=Object.keys(zip.files).filter(n=>!zip.files[n].dir);let chosen=[];if(kind==='pptx')chosen=names.filter(n=>/^ppt\/slides\/slide\d+\.xml$/i.test(n)).sort((a,b)=>(Number(a.match(/slide(\d+)/i)?.[1]||0)-Number(b.match(/slide(\d+)/i)?.[1]||0)));else if(kind==='odt')chosen=names.filter(n=>/content\.xml$/i.test(n));else if(kind==='epub')chosen=names.filter(n=>/\.(xhtml|html|htm)$/i.test(n));const out=[];for(const n of chosen){out.push(xmlText(await zip.files[n].async('text')));}return out.join('\n');}
  async function fileToText(file,onStatus){
    const ext=extOf(file),type=String(file.type||'').toLowerCase();
    if(type.startsWith('image/')||['.jpg','.jpeg','.png','.webp','.bmp','.gif','.tif','.tiff','.heic','.heif'].includes(ext)){onStatus&&onStatus(`Reading image ${file.name}…`,0);const src=await imageSourceForOcr(file);return imageToText(src,p=>onStatus&&onStatus(`Reading image ${file.name}…`,p));}
    if(ext==='.pdf'||type==='application/pdf')return pdfToText(file,onStatus);
    if(['.xlsx','.xls','.xlsm','.xlsb','.csv','.tsv','.ods'].includes(ext)||type.includes('spreadsheet')||type.includes('excel')||type==='text/csv')return spreadsheetToText(file);
    if(ext==='.docx'||type.includes('wordprocessingml'))return docxToText(file);
    if(ext==='.pptx')return zippedDocumentToText(file,'pptx');
    if(ext==='.odt')return zippedDocumentToText(file,'odt');
    if(ext==='.epub')return zippedDocumentToText(file,'epub');
    if(['.txt','.log','.md','.json','.xml','.html','.htm'].includes(ext)||type.startsWith('text/'))return file.text();
    if(ext==='.rtf')return stripRtf(await file.text());
    if(ext==='.doc'||ext==='.ppt')throw new Error(`${file.name}: old ${ext.toUpperCase()} files cannot be read safely in the browser. Save/export it as DOCX, PPTX or PDF and upload again.`);
    throw new Error(`${file.name}: this file type is not supported yet. Use an image, PDF, Excel/CSV, Word DOCX, PowerPoint PPTX, ODT, EPUB or text file.`);
  }
  function openClassDocumentImport(){
    let detectedSubjects=[],rows=[];
    showModal(`<div class="modal-scroll screenshot-import-modal">${workflowBar('subjects')}<div class="page-head"><h2>🤖 Import Class & Results</h2><p>Upload one mark schedule, class list or results document. EduSend will detect subjects, pupils, sex and marks together.</p></div>
      <div class="screenshot-privacy">🔒 Nothing is saved until you review and confirm. Printed names and M/F are prioritised; unclear handwritten marks are left blank for correction.</div>
      <div class="screenshot-controls"><label>Select file(s)<input id="classImportFiles" type="file" accept="image/*,.heic,.heif,.pdf,.xlsx,.xls,.xlsm,.xlsb,.csv,.tsv,.ods,.docx,.pptx,.odt,.epub,.txt,.rtf,.md,.json,.xml,.html,.htm" multiple></label></div>
      <div class="file-format-note"><b>One upload can build the class:</b> EduSend reads the subject headings first, then <b>SURNAME → FIRSTNAME → SEX → marks</b> row by row. Examples: ENG → English, MAT → Mathematics, BIO → Biology, SCI → Science, GEO → Geography, CVE → Civic Education, COM → Commerce, ACC → Accounts.</div>
      <button id="readClassImport" type="button" class="btn primary big full">Read Class Document</button><div id="classImportStatus" class="ocr-status"></div><div id="classImportReview"></div>
    </div>`);
    const status=byId('classImportStatus'),review=byId('classImportReview');
    function render(){
      if(!detectedSubjects.length&&!rows.length){review.innerHTML='';return;}
      review.innerHTML=`<div class="ocr-review-head"><div><b>${detectedSubjects.length} subjects • ${rows.length} pupils detected</b><span>Correct anything that is unclear, then confirm the whole class import.</span></div></div>
        <div class="class-import-subjects"><h3>Detected Subjects</h3><div class="detected-subject-grid">${detectedSubjects.map((s,i)=>`<label><small>${esc(s.code||`Subject ${i+1}`)}</small><input data-subject-name="${i}" value="${esc(s.name)}"></label>`).join('')}</div></div>
        <div class="ocr-table-wrap"><table class="ocr-table"><thead><tr><th>No.</th><th>First name</th><th>Surname</th><th>Sex</th>${detectedSubjects.map(s=>`<th>${esc(s.name)}</th>`).join('')}<th></th></tr></thead><tbody>${rows.map((r,i)=>`<tr data-class-row="${i}" class="${r.needsReview?'ocr-row-error':''}"><td><b>${esc(r.serial||i+1)}</b>${r.needsReview?'<small class="review-needed">Check</small>':''}</td><td><input data-field="firstName" value="${esc(r.firstName)}" placeholder="First name"></td><td><input data-field="surname" value="${esc(r.surname)}" placeholder="Surname"></td><td><select data-field="sex"><option value="">Choose</option><option value="F" ${r.sex==='F'?'selected':''}>Female</option><option value="M" ${r.sex==='M'?'selected':''}>Male</option></select></td>${detectedSubjects.map((s,j)=>`<td><input class="ocr-mark" data-mark="${j}" value="${r.marks?.[j]==='ABSENT'?'ABS':(r.marks?.[j]??'')}" inputmode="decimal" placeholder="—"></td>`).join('')}<td><button type="button" class="icon-btn danger-icon" data-remove-class-row="${i}">×</button></td></tr>`).join('')}</tbody></table></div>
        <div class="screenshot-import-actions"><button id="confirmClassImport" class="btn primary big" type="button">Confirm Class Import</button><button id="chooseClassFileAgain" class="btn ghost" type="button">Choose another file</button></div>
        <p class="helper">Existing subjects and pupils are matched where possible. New ones are added. Existing pupil names/sex can be corrected from the reviewed document. Blank mark cells do not overwrite an existing mark.</p>`;
      review.querySelectorAll('[data-remove-class-row]').forEach(b=>b.onclick=()=>{rows.splice(Number(b.dataset.removeClassRow),1);render();});
      byId('chooseClassFileAgain').onclick=()=>{detectedSubjects=[];rows=[];review.innerHTML='';byId('classImportFiles').value='';status.textContent='';};
      byId('confirmClassImport').onclick=async()=>{
        const subjects=[...review.querySelectorAll('[data-subject-name]')].map((input,i)=>({code:detectedSubjects[i]?.code||'',name:input.value.trim()})).filter(x=>x.name);if(!subjects.length){toast('Check the detected subjects first',true);return;}
        const payload=[];let invalid=false;for(const tr of review.querySelectorAll('tbody tr')){const obj={firstName:tr.querySelector('[data-field="firstName"]').value.trim(),surname:tr.querySelector('[data-field="surname"]').value.trim(),sex:tr.querySelector('[data-field="sex"]').value,marks:[]};if(!obj.firstName||!obj.surname||!['F','M'].includes(obj.sex)){invalid=true;tr.classList.add('ocr-row-error');continue;}for(const input of tr.querySelectorAll('[data-mark]')){const raw=input.value.trim();if(!raw){obj.marks.push(null);continue;}if(/^(ABS|ABSENT|A)$/i.test(raw)){obj.marks.push('ABSENT');continue;}const n=Number(raw);if(!Number.isFinite(n)||n<0||n>100){invalid=true;input.classList.add('input-error');obj.marks.push(null);}else obj.marks.push(n);}payload.push(obj);}if(invalid){toast('Correct the highlighted pupil details or marks',true);return;}
        const btn=byId('confirmClassImport');btn.disabled=true;btn.textContent='Importing…';try{const r=await api('/api/class-import',{method:'POST',body:{subjects,rows:payload}});state.me=r.state;closeModal();toast(`Class updated: ${r.subjectsCreated||0} subjects added • ${r.created||0} pupils added • ${r.matched||0} pupils updated • ${r.marksSaved||0} marks saved`);await navigate('pupils');}catch(err){toast(err.message,true);btn.disabled=false;btn.textContent='Confirm Class Import';}
      };
    }
    byId('readClassImport').onclick=async()=>{const files=[...(byId('classImportFiles').files||[])];if(!files.length){toast('Choose at least one file',true);return;}const btn=byId('readClassImport');btn.disabled=true;detectedSubjects=[];rows=[];let errors=[];try{for(let i=0;i<files.length;i++){const f=files[i];const progress=(msg,p)=>{const pct=Math.round(((i+(Number.isFinite(p)?p:0))/files.length)*100);status.innerHTML=`<b>${esc(msg)}</b><div class="ocr-progress"><span style="width:${pct}%"></span></div>`;};try{const ext=extOf(f),type=String(f.type||'').toLowerCase(),isImage=type.startsWith('image/')||['.jpg','.jpeg','.png','.webp','.bmp','.gif','.tif','.tiff','.heic','.heif'].includes(ext);let out;if(isImage)out=await imageToStructuredClass(f,progress);else out=detectStructuredTextTable(await fileToText(f,progress));for(const sub of out.subjects||[]){if(!detectedSubjects.some(x=>x.name.toLowerCase()===sub.name.toLowerCase())&&detectedSubjects.length<10)detectedSubjects.push(sub);}rows=rows.concat(out.rows||[]);}catch(err){console.error(err);errors.push(`${f.name}: ${err.message||'Could not read this file'}`);}}const uniq=new Map();for(const r of rows){const k=(r.firstName+' '+r.surname).toLowerCase().replace(/[^a-z]/g,'');if(k&&!uniq.has(k))uniq.set(k,r);}rows=[...uniq.values()];const warn=errors.length?`<div class="ocr-warning">${errors.map(esc).join('<br>')}</div>`:'';status.innerHTML=(rows.length?`<span class="ocr-success">✓ Structured class data detected. Review subjects, pupil names, sex and marks below.</span>`:`<span class="ocr-warning">The table was not detected confidently. Try a straighter, closer photo or an exported PDF/Excel file.</span>`)+warn;render();}catch(err){status.innerHTML=`<span class="ocr-warning">${esc(err.message||'Could not read the document')}</span>`;}finally{await releaseOcrWorker();btn.disabled=false;btn.textContent='Read Class Document';}};
  }

  function openScreenshotImport(){
    if(!(state.me?.subjects?.length)){toast('Add the class subjects first',true);navigate('subjects');return;}
    let rows=[];
    const subjects=state.me.subjects||[];
    showModal(`<div class="modal-scroll screenshot-import-modal">${workflowBar('pupils')}<div class="page-head"><h2>📎 Upload Results File</h2><p>Upload a picture, screenshot or school document. EduSend will read it and let you correct everything before saving.</p></div>
      <div class="screenshot-privacy">🔒 Files are read on this device. EduSend only saves pupil details and marks after you confirm the review.</div>
      <div class="screenshot-controls">
        <label>What is in the file?<select id="screenshotMode"><option value="NAMES">Pupil names + sex (recommended first)</option><option value="RESULTS">Pupil names + results</option></select></label>
        <label>Select file(s)<input id="screenshotFiles" type="file" accept="image/*,.heic,.heif,.pdf,.xlsx,.xls,.xlsm,.xlsb,.csv,.tsv,.ods,.docx,.doc,.pptx,.ppt,.odt,.epub,.txt,.rtf,.md,.json,.xml,.html,.htm" multiple></label>
      </div>
      <div class="file-format-note"><b>Recommended:</b> import the pupil list first. EduSend reads <b>SURNAME → FIRSTNAME → SEX</b> row by row and uses <b>M = Male</b>, <b>F = Female</b>. Images/HEIC, PDF, Excel, CSV, DOCX and other common school files are accepted.</div>
      <div id="subjectOrderNote" class="assessment-note">For <b>Pupil names + sex</b>, EduSend ignores the marks area and updates/adds the whole pupil list. For result files, marks are matched to: <b>${subjects.map(s=>esc(s.name)).join(' → ')}</b>.</div>
      <button id="scanScreenshots" type="button" class="btn primary big full">Read File</button>
      <div id="ocrStatus" class="ocr-status"></div><div id="ocrReview"></div>
    </div>`);
    const review=byId('ocrReview'),status=byId('ocrStatus'),modeEl=byId('screenshotMode');
    function renderReview(){
      if(!rows.length){review.innerHTML='';return;}
      const mode=modeEl.value;
      const markHeads=mode==='RESULTS'?subjects.map(s=>`<th>${esc(s.name)}</th>`).join(''):'';
      review.innerHTML=`<div class="ocr-review-head"><div><b>${rows.length} row${rows.length===1?'':'s'} detected</b><span>${mode==='NAMES'?'Check first name, surname and sex before updating the class list.':'Check spellings, sex and marks before importing.'}</span></div></div><div class="ocr-table-wrap"><table class="ocr-table"><thead><tr><th>First name</th><th>Surname</th><th>Sex</th>${markHeads}<th></th></tr></thead><tbody>${rows.map((r,i)=>`<tr data-ocr-row="${i}"><td><input data-field="firstName" value="${esc(r.firstName)}"></td><td><input data-field="surname" value="${esc(r.surname)}"></td><td><select data-field="sex"><option value="">Choose</option><option value="F" ${r.sex==='F'?'selected':''}>Female</option><option value="M" ${r.sex==='M'?'selected':''}>Male</option></select></td>${mode==='RESULTS'?subjects.map((s,j)=>{const v=r.marks?.[j];return `<td><input class="ocr-mark" data-mark="${j}" value="${v==='ABSENT'?'ABS':(v??'')}" inputmode="decimal" placeholder="—"></td>`}).join(''):''}<td><button type="button" class="icon-btn danger-icon" data-remove-ocr="${i}" title="Remove row">×</button></td></tr>`).join('')}</tbody></table></div><div class="screenshot-import-actions"><button id="confirmScreenshotImport" type="button" class="btn primary big">Confirm Import</button><button id="rescanScreenshots" type="button" class="btn ghost">Choose another file</button></div><p class="helper">Existing pupils are matched even if first name and surname were previously reversed; their name and sex will be corrected. New pupils are added. Sex is required for every new pupil.</p>`;
      review.querySelectorAll('[data-remove-ocr]').forEach(b=>b.onclick=()=>{rows.splice(Number(b.dataset.removeOcr),1);renderReview();});
      byId('rescanScreenshots').onclick=()=>{rows=[];review.innerHTML='';byId('screenshotFiles').value='';status.textContent='';};
      byId('confirmScreenshotImport').onclick=async()=>{
        const trs=[...review.querySelectorAll('tbody tr')],payload=[];let invalid=false;
        for(const tr of trs){const obj={firstName:tr.querySelector('[data-field="firstName"]').value.trim(),surname:tr.querySelector('[data-field="surname"]').value.trim(),sex:tr.querySelector('[data-field="sex"]').value,marks:[]};
          if(!obj.firstName||!obj.surname){invalid=true;tr.classList.add('ocr-row-error');continue;}
          if(modeEl.value==='RESULTS'){for(const input of tr.querySelectorAll('[data-mark]')){const raw=input.value.trim();if(!raw){obj.marks.push(null);continue;}if(/^(ABS|ABSENT|A)$/i.test(raw)){obj.marks.push('ABSENT');continue;}const n=Number(raw);if(!Number.isFinite(n)||n<0||n>100){invalid=true;input.classList.add('input-error');obj.marks.push(null);}else obj.marks.push(n);}}
          payload.push(obj);
        }
        if(invalid){toast('Correct the highlighted names or marks before importing',true);return;}
        const btn=byId('confirmScreenshotImport');btn.disabled=true;btn.textContent='Importing…';
        try{const r=await api('/api/screenshot-import',{method:'POST',body:{mode:modeEl.value,rows:payload}});state.me=r.state;closeModal();toast(`Imported ${r.created||0} new pupil${r.created===1?'':'s'}${r.matched?` • matched ${r.matched} existing`:''}${r.marksSaved?` • ${r.marksSaved} marks`:''}`);await navigate('pupils');}catch(err){toast(err.message,true);btn.disabled=false;btn.textContent='Confirm Import';}
      };
    }
    modeEl.onchange=()=>{rows=[];review.innerHTML='';status.textContent='';};
    byId('scanScreenshots').onclick=async()=>{
      const files=[...(byId('screenshotFiles').files||[])];if(!files.length){toast('Choose at least one file',true);return;}
      const btn=byId('scanScreenshots');btn.disabled=true;rows=[];review.innerHTML='';let combined=[],errors=[];
      try{
        for(let i=0;i<files.length;i++){
          const f=files[i];status.innerHTML=`<b>Reading ${esc(f.name)} (${i+1} of ${files.length})…</b><div class="ocr-progress"><span style="width:${Math.round((i/files.length)*100)}%"></span></div>`;
          try{
            const reportProgress=(msg,p)=>{const pct=Math.round(((i+(Number.isFinite(p)?p:0))/files.length)*100);status.innerHTML=`<b>${esc(msg)}</b><div class="ocr-progress"><span style="width:${pct}%"></span></div>`;};
            const ext=extOf(f),type=String(f.type||'').toLowerCase(),isImage=type.startsWith('image/')||['.jpg','.jpeg','.png','.webp','.bmp','.gif','.tif','.tiff','.heic','.heif'].includes(ext);
            if(modeEl.value==='NAMES'&&isImage)combined=combined.concat(await imageToPupilRows(f,reportProgress));
            else{const text=await fileToText(f,reportProgress);combined=combined.concat(parseScreenshotText(text,modeEl.value));}
          }catch(err){console.error(err);errors.push(`${f.name}: ${err.message||'Could not read this file'}`);}
        }
        const uniq=new Map();for(const r of combined){const k=(r.firstName+' '+r.surname).toLowerCase().replace(/[^a-z]/g,'');if(k&&!uniq.has(k))uniq.set(k,r);}rows=[...uniq.values()];
        const errorHtml=errors.length?`<div class="ocr-warning">${errors.map(esc).join('<br>')}</div>`:'';
        status.innerHTML=(rows.length?`<span class="ocr-success">✓ Pupil rows detected. Review first name, surname and sex below before updating the class list.</span>`:`<span class="ocr-warning">No pupil rows were confidently detected. Check the file layout or try a clearer export/screenshot.</span>`)+errorHtml;renderReview();
      }catch(err){console.error(err);status.innerHTML=`<span class="ocr-warning">${esc(err.message||'Could not read the file')}</span>`;}finally{await releaseOcrWorker();btn.disabled=false;btn.textContent='Read File';}
    };
  }

  function pupilFormHtml(p={}){
    const n=splitStoredName(p);
    return `<form id="singlePupilForm" class="stack pupil-form">
      <div class="name-grid">
        <label>First name<input id="pupilFirstName" value="${esc(n.firstName)}" placeholder="e.g. Mary" autocomplete="off" required></label>
        <label>Surname<input id="pupilSurname" value="${esc(n.surname)}" placeholder="e.g. Banda" autocomplete="off" required></label>
      </div>
      <label>Sex<select id="pupilSex" required><option value="">Select Male or Female</option><option value="F" ${p.sex==='F'?'selected':''}>Female</option><option value="M" ${p.sex==='M'?'selected':''}>Male</option></select></label>
      <details class="optional-details" ${p.examNo||p.parentPhone?'open':''}><summary>Optional pupil details</summary>
        <div class="optional-grid two-col">
          <label>Exam number<input id="pupilExamNo" value="${esc(p.examNo||'')}" placeholder="Optional"></label>
          <label>Parent / guardian WhatsApp<input id="pupilPhone" value="${esc(p.parentPhone||'')}" inputmode="tel" placeholder="e.g. 097xxxxxxx"></label>
        </div>
      </details>
      <button class="btn primary big" type="submit">${p.id?'Save Changes':'Save Pupil & Enter Results'}</button>
    </form>`;
  }

  function firstMissingSubjectIndex(pupilId){
    const d=state.me;const idx=(d.subjects||[]).findIndex(s=>d.marks?.[pupilId]?.[s.id]===null||d.marks?.[pupilId]?.[s.id]===undefined||d.marks?.[pupilId]?.[s.id]==='');
    return idx>=0?idx:0;
  }

  function openPupilForm(pupil=null){
    if(!pupil && !(state.me?.subjects?.length)){toast('Add the class subjects first',true);navigate('subjects');return;}
    showModal(`<div class="modal-scroll pupil-modal">${workflowBar('pupils')}<div class="page-head"><h2>${pupil?'Edit Pupil':'Add Pupil'}</h2><p>${pupil?'Update the learner details.':'Enter the learner name and sex. Results will open immediately after saving.'}</p></div>${pupilFormHtml(pupil||{})}</div>`);
    const form=byId('singlePupilForm');setTimeout(()=>byId('pupilFirstName')?.focus(),60);
    form.onsubmit=async e=>{
      e.preventDefault();
      const firstName=byId('pupilFirstName').value.trim(),surname=byId('pupilSurname').value.trim(),sex=byId('pupilSex').value;
      if(!firstName||!surname){toast('Enter both first name and surname',true);return;}
      if(!sex){toast('Select Male or Female',true);return;}
      const body={firstName,surname,sex,examNo:byId('pupilExamNo').value.trim(),parentPhone:byId('pupilPhone').value.trim()};
      const btn=e.submitter;btn.disabled=true;btn.textContent=pupil?'Saving…':'Saving pupil…';
      try{
        const r=await api(pupil?`/api/pupils/${encodeURIComponent(pupil.id)}`:'/api/pupils',{method:pupil?'PUT':'POST',body});state.me=r.state;
        closeModal();toast(pupil?'Pupil updated':`${r.pupil.name} added`);
        if(pupil){await navigate('pupils');}else{setTimeout(()=>openGuidedResults(r.pupil.id,0),80);}
      }catch(err){toast(err.message,true);btn.disabled=false;btn.textContent=pupil?'Save Changes':'Save Pupil & Enter Results';}
    };
  }

  function openGuidedResults(pupilId,index=0){
    const d=state.me,p=d.pupils.find(x=>x.id===pupilId),subjects=d.subjects||[];if(!p)return;
    if(!subjects.length){toast('Add subjects before entering results',true);navigate('subjects');return;}
    const i=Math.max(0,Math.min(index,subjects.length-1)),subject=subjects[i],existing=d.marks?.[pupilId]?.[subject.id],wasAbsent=existing==='ABSENT',existingMark=wasAbsent?'':(existing??'');
    const progress=Math.round(((i+1)/subjects.length)*100),last=i===subjects.length-1;
    showModal(`<div class="modal-scroll guided-results-modal">${workflowBar('pupils')}<div class="guided-ai-note"><span>✨</span><div><b>${esc(p.name)}</b><p>${i===0?`${esc(p.name)} is saved. Now enter ${esc(subject.name)}.`:`Next: enter ${esc(subject.name)}.`}</p></div></div><div class="result-step-head"><span>Subject ${i+1} of ${subjects.length}</span><b>${progress}%</b></div><div class="result-step-progress"><span style="width:${progress}%"></span></div>${wasAbsent?'<div class="absent-note">Currently marked Absent / Did not write.</div>':''}<form id="guidedResultForm" class="stack guided-result-form"><label class="guided-subject-label">${esc(subject.name)} mark (%)<input id="guidedMark" type="number" min="0" max="100" step="0.1" value="${existingMark}" inputmode="decimal" placeholder="Enter mark from 0 to 100" autofocus></label><p class="helper">If the pupil did not write this subject, tap <b>Absent / No mark</b>. It will count as checked but will not increase TOTAL SAT.</p><div class="guided-result-actions">${i>0?'<button id="previousSubject" type="button" class="btn ghost">← Previous</button>':''}<button id="absentSubject" type="button" class="btn ghost">Absent / No mark</button><button class="btn primary" type="submit">${last?'Save & Finish':'Save & Next →'}</button></div></form></div>`);
    const input=byId('guidedMark');setTimeout(()=>input?.focus(),70);
    async function saveAndMove(mark){
      try{await api('/api/results',{method:'PUT',body:{rows:[{pupilId,subjectId:subject.id,mark}]}});state.me.marks=state.me.marks||{};state.me.marks[pupilId]=state.me.marks[pupilId]||{};state.me.marks[pupilId][subject.id]=mark;if(last){finishPupilResults(pupilId);}else openGuidedResults(pupilId,i+1);}catch(err){toast(err.message,true);}
    }
    byId('guidedResultForm').onsubmit=e=>{e.preventDefault();const raw=input.value.trim();if(raw===''){toast('Enter the mark or tap Absent / No mark',true);return;}const n=Number(raw);if(!Number.isFinite(n)||n<0||n>100){toast('Mark must be between 0 and 100',true);return;}saveAndMove(n);};
    byId('absentSubject').onclick=()=>saveAndMove('ABSENT');
    if(byId('previousSubject'))byId('previousSubject').onclick=()=>openGuidedResults(pupilId,i-1);
  }

  function finishPupilResults(pupilId){
    const p=state.me.pupils.find(x=>x.id===pupilId);if(!p)return;
    showModal(`<div class="modal-scroll result-complete"><div class="complete-check">✓</div><h2>${esc(p.name)} is complete</h2><p>All class subjects have been visited for ${esc(assessmentLabel(state.me))}. You can add the next pupil or go to the reports.</p><div class="complete-actions"><button id="nextPupil" class="btn primary">＋ Add Next Pupil</button><button id="viewPupilReport" class="btn whatsapp">View Report</button><button id="donePupil" class="btn ghost">Done</button></div></div>`);
    byId('nextPupil').onclick=()=>openPupilForm();
    byId('viewPupilReport').onclick=async()=>{closeModal();await navigate('reports');previewReport(pupilId);};
    byId('donePupil').onclick=async()=>{closeModal();await navigate('pupils');};
  }

  async function removePupil(p){
    if(!p||!confirm(`Remove ${p.name} from this class?`))return;
    try{await api(`/api/pupils/${encodeURIComponent(p.id)}`,{method:'DELETE'});toast('Pupil removed');await navigate('pupils');}catch(err){toast(err.message,true);}
  }

  function renderPupils(c){
    const d=state.me,pupils=d.pupils||[];
    const list=pupils.length?pupils.map((p,i)=>{const n=splitStoredName(p),m=reportModel(d,p),sex=p.sex==='F'?'Female':p.sex==='M'?'Male':'Sex not set';return `<article class="pupil-row guided-pupil-row">
      <div class="pupil-number">${i+1}</div>
      <div class="pupil-name-block"><b>${esc(n.firstName)} ${esc(n.surname)}</b><span>${esc(sex)} • ${m.summary.completedCount}/${m.summary.total} subjects checked • ${m.summary.sat} sat ${m.summary.complete?'• Complete':''}</span><div class="mini-pupil-actions"><button class="mini-result-btn" type="button" data-enter-results="${p.id}">✎ ${m.summary.complete?'Review Results':'Continue Results'}</button><button class="mini-report-btn" type="button" data-view-report="${p.id}">▤ Report</button></div></div>
      <div class="pupil-row-actions"><button class="icon-btn" type="button" data-edit-pupil="${p.id}" title="Edit pupil">✎</button><button class="icon-btn danger-icon" type="button" data-delete-pupil="${p.id}" title="Remove pupil">×</button></div>
    </article>`}).join(''):`<div class="empty-pupils"><div class="empty-plus">＋</div><h3>No pupils added yet</h3><p>Tap <b>+ Add Pupil</b>. After you save the pupil, the app will immediately ask for results one subject at a time.</p></div>`;
    c.innerHTML=`${workflowBar('pupils')}<div class="page-head row-head pupils-head"><div><h2>Pupils & Results</h2><p>${esc(d.class?.name||'Your class')} • ${pupils.length} ${pupils.length===1?'pupil':'pupils'} • ${esc(assessmentLabel(d))}</p></div><div class="pupil-head-actions"><button id="uploadScreenshot" class="btn ghost screenshot-btn" type="button">📎 Upload Results File</button><button id="addPupil" class="btn primary add-pupil-btn" type="button"><span class="plus-symbol">＋</span> Add Pupil</button></div></div>
      <div class="screenshot-tip"><b>Have a class list or results file?</b> Upload a picture, PDF, spreadsheet, Word document or other supported file and review the detected names/marks instead of typing everything manually.</div>
      <div class="pupil-list">${list}</div>${pupils.length?'<button id="addAnotherPupil" class="btn primary full add-another" type="button">＋ Add another pupil</button>':''}${pupils.length?'<button id="goReports" class="btn ghost full" type="button">Continue to Reports →</button>':''}`;
    byId('uploadScreenshot').onclick=openClassDocumentImport;byId('addPupil').onclick=()=>openPupilForm();if(byId('addAnotherPupil'))byId('addAnotherPupil').onclick=()=>openPupilForm();if(byId('goReports'))byId('goReports').onclick=()=>navigate('reports');
    c.querySelectorAll('[data-enter-results]').forEach(b=>b.onclick=()=>openGuidedResults(b.dataset.enterResults,firstMissingSubjectIndex(b.dataset.enterResults)));
    c.querySelectorAll('[data-view-report]').forEach(b=>b.onclick=async()=>{await navigate('reports');previewReport(b.dataset.viewReport);});
    c.querySelectorAll('[data-edit-pupil]').forEach(b=>b.onclick=()=>openPupilForm(pupils.find(p=>p.id===b.dataset.editPupil)));
    c.querySelectorAll('[data-delete-pupil]').forEach(b=>b.onclick=()=>removePupil(pupils.find(p=>p.id===b.dataset.deletePupil)));
  }

  function subjectFormHtml(subject={}){
    return `<form id="singleSubjectForm" class="stack subject-form"><label>Subject name<input id="subjectName" value="${esc(subject.name||'')}" placeholder="e.g. Mathematics" autocomplete="off" required></label><button class="btn primary big" type="submit">${subject.id?'Save Changes':'Save Subject'}</button></form>`;
  }

  function openSubjectForm(subject=null){
    showModal(`<div class="modal-scroll subject-modal"><div class="page-head"><h2>${subject?'Edit Subject':'Add Subject'}</h2><p>Add one subject for ${esc(state.me.class?.name||'this class')}.</p></div>${subjectFormHtml(subject||{})}</div>`);
    setTimeout(()=>byId('subjectName')?.focus(),60);
    byId('singleSubjectForm').onsubmit=async e=>{
      e.preventDefault();const name=byId('subjectName').value.trim();if(!name){toast('Enter the subject name',true);return;}
      const btn=e.submitter;btn.disabled=true;btn.textContent=subject?'Saving…':'Adding…';
      try{await api(subject?`/api/subjects/${encodeURIComponent(subject.id)}`:'/api/subjects',{method:subject?'PUT':'POST',body:{name}});closeModal();toast(subject?'Subject updated':'Subject added');await navigate('subjects');}
      catch(err){toast(err.message,true);btn.disabled=false;btn.textContent=subject?'Save Changes':'Save Subject';}
    };
  }

  async function removeSubject(subject){
    if(!subject||!confirm(`Remove ${subject.name} from this class? Existing marks for this subject will no longer appear.`))return;
    try{await api(`/api/subjects/${encodeURIComponent(subject.id)}`,{method:'DELETE'});toast('Subject removed');await navigate('subjects');}catch(err){toast(err.message,true);}
  }

  function renderSubjects(c){
    const d=state.me,subjects=d.subjects||[];
    const list=subjects.length?subjects.map((s,i)=>`<article class="subject-row"><div class="subject-number">${i+1}</div><div class="subject-name-block"><b>${esc(s.name)}</b><span>Result entry will follow this subject order.</span></div><div class="subject-row-actions"><button class="icon-btn" data-edit-subject="${s.id}" title="Edit subject">✎</button><button class="icon-btn danger-icon" data-delete-subject="${s.id}" title="Remove subject">×</button></div></article>`).join(''):`<div class="empty-pupils"><div class="empty-plus">＋</div><h3>No subjects added yet</h3><p>Add the subjects for this class one by one. The order shown here is the order used when entering each pupil's results.</p></div>`;
    c.innerHTML=`${workflowBar('subjects')}<div class="page-head row-head subjects-head"><div><h2>Subjects for ${esc(d.class?.name||'this class')}</h2><p>${subjects.length}/10 subjects • add manually or let EduSend read the class mark schedule</p></div><button id="addSubject" class="btn primary add-subject-btn"><span class="plus-symbol">＋</span> Add Subject</button></div><button id="importClassDocument" class="btn import-class-btn full" type="button">🤖 Upload Class / Results Document</button><p class="helper import-class-helper">Recommended when you already have a mark schedule: one upload can detect subjects, pupil names, M/F and marks together.</p><div class="subject-list">${list}</div>${subjects.length?'<button id="addAnotherSubject" class="btn ghost full add-another">＋ Add another subject</button><button id="continuePupils" class="btn primary big full">Subjects Done — Continue to Pupils →</button>':''}`;
    byId('addSubject').onclick=()=>openSubjectForm();byId('importClassDocument').onclick=openClassDocumentImport;if(byId('addAnotherSubject'))byId('addAnotherSubject').onclick=()=>openSubjectForm();if(byId('continuePupils'))byId('continuePupils').onclick=()=>navigate('pupils');
    c.querySelectorAll('[data-edit-subject]').forEach(b=>b.onclick=()=>openSubjectForm(subjects.find(s=>s.id===b.dataset.editSubject)));
    c.querySelectorAll('[data-delete-subject]').forEach(b=>b.onclick=()=>removeSubject(subjects.find(s=>s.id===b.dataset.deleteSubject)));
  }

  function renderSetup(c){
    const d=state.me,grading=d.class?.gradingSystem==='CBC'?'CBC':'OBC';
    const teacherName=d.class?.teacherName||d.user?.name||'',teacherPhone=d.class?.teacherPhone||d.user?.phone||'';
    const parsed=parseClassSelection(d.class?.name||'');
    const gradeLevel=normalizeGradeLevel(d.class?.gradeLevel||parsed.gradeLevel),savedStream=String(d.class?.stream||parsed.stream||'').toUpperCase();
    const knownStreams=STREAMS[gradeLevel]||[],streamIsKnown=knownStreams.includes(savedStream),initialStream=gradeLevel==='OTHER'?'':(streamIsKnown?savedStream:(savedStream?'OTHER':knownStreams[0]||''));
    const customStream=!streamIsKnown&&savedStream?savedStream:'';
    const setupAssessmentOptions=assessmentOptionsForClass(d.class?.name||'',gradeLevel);
    const currentAssessment=setupAssessmentOptions.includes(d.assessment?.name)?d.assessment.name:'Week 4 Assessment';
    const term=['Term 1','Term 2','Term 3'].includes(d.class?.term)?d.class.term:'Term 1',year=d.class?.academicYear||String(new Date().getFullYear()),schoolType=['DAY','BOARDING'].includes(d.class?.schoolType)?d.class.schoolType:'';
    const schoolDateType=['OPENS','CLOSES'].includes(d.assessment?.schoolDateType)?d.assessment.schoolDateType:'',schoolDate=d.assessment?.schoolDate||'';
    c.innerHTML=`${workflowBar('setup')}<div class="page-head"><h2>Start the Class</h2><p>Enter these details first. When you save, the app will take you directly to the subjects.</p></div><form id="setupForm" class="card stack guided-setup">
      <div class="setup-section"><span class="setup-number">1</span><div><h3>Class Teacher</h3><p>Your name and phone number will appear on the report.</p></div></div>
      <div class="teacher-grid"><label>Class teacher's name<input id="teacherName" value="${esc(teacherName)}" placeholder="Enter class teacher's full name" autocomplete="name" required></label><label>Class teacher's phone number<input id="teacherPhone" value="${esc(teacherPhone)}" placeholder="e.g. 0973731979" inputmode="tel" autocomplete="tel" required></label></div>
      <div class="setup-section"><span class="setup-number">2</span><div><h3>Class & School</h3><p>Choose the Grade/Form and stream. Grade 12 automatically unlocks Pre-Mock, Mock and Post-Mock assessments.</p></div></div>
      <div class="class-selector-grid">
        <label>Grade / Form<select id="gradeLevel" required>${GRADE_LEVEL_OPTIONS.map(([v,l])=>`<option value="${v}" ${gradeLevel===v?'selected':''}>${l}</option>`).join('')}</select></label>
        <label id="streamField">Class stream<select id="classStream"></select></label>
        <label id="customStreamField" class="conditional-field">Other stream<input id="customStream" value="${esc(customStream)}" maxlength="8" placeholder="e.g. A or K"></label>
        <label id="customClassField" class="conditional-field">Other class name<input id="customClassName" value="${esc(gradeLevel==='OTHER'?(d.class?.name||''):'')}" placeholder="e.g. 9A"></label>
      </div>
      <div id="classPreview" class="class-preview"></div>
      <div class="school-details-grid"><label>School name<input id="schoolName" value="${esc(d.class?.schoolName||'')}" placeholder="Enter school name" required></label><label>School type<select id="schoolType" required><option value="">Choose school type</option><option value="DAY" ${schoolType==='DAY'?'selected':''}>Day School</option><option value="BOARDING" ${schoolType==='BOARDING'?'selected':''}>Boarding School</option></select></label></div>
      <div class="setup-section"><span class="setup-number">3</span><div><h3>Assessment</h3><p>Choose the assessment whose marks and reports you are entering now.</p></div></div>
      <div class="setup-grid"><label>Term<select id="term"><option ${term==='Term 1'?'selected':''}>Term 1</option><option ${term==='Term 2'?'selected':''}>Term 2</option><option ${term==='Term 3'?'selected':''}>Term 3</option></select></label><label>Academic year<input id="academicYear" type="number" min="2020" max="2100" value="${esc(year)}" required></label><label class="assessment-field">Assessment<select id="assessmentName">${setupAssessmentOptions.map(x=>`<option value="${esc(x)}" ${x===currentAssessment?'selected':''}>${esc(x)}</option>`).join('')}</select></label></div>
      <div class="setup-section compact"><span class="setup-number">4</span><div><h3>School Opening / Closing Date</h3><p>This date will appear on the pupil report and can also guide the parent/guardian comment.</p></div></div>
      <div class="school-calendar-card" id="schoolCalendarPanel">
        <div class="school-calendar-card-head"><span class="calendar-icon">📅</span><div><b>School calendar for this report</b><small>Choose whether the report should say the school opens or closes, then select the exact date.</small></div></div>
        <div class="calendar-fields">
          <label>School status<select id="schoolDateType" required><option value="">Select school opens / closes</option><option value="OPENS" ${schoolDateType==='OPENS'?'selected':''}>School opens on</option><option value="CLOSES" ${schoolDateType==='CLOSES'?'selected':''}>School closes on</option></select></label>
          <label><span id="schoolDateLabel">${schoolDateType==='CLOSES'?'School closing date':schoolDateType==='OPENS'?'School opening date':'Opening / closing date'}</span><input id="schoolDate" type="date" value="${esc(schoolDate)}" required></label>
        </div>
      </div>
      <div class="grading-single"><label>Grading system<select id="grading"><option value="CBC" ${grading==='CBC'?'selected':''}>CBC (Grades 1–5)</option><option value="OBC" ${grading==='OBC'?'selected':''}>OBC (Grades 1–9)</option></select></label></div>
      <div class="assessment-note">Grade 12 classes have Week 4, Week 8, End of Term, Pre-Mock, Mock and Post-Mock. Every assessment keeps separate marks and comments.</div>
      <button class="btn primary big" type="submit">Save & Continue to Subjects →</button>
    </form>`;
    const gradeSelect=byId('gradeLevel'),streamSelect=byId('classStream'),customStreamInput=byId('customStream'),customClassInput=byId('customClassName'),assessmentSelect=byId('assessmentName');
    let lastGrade=gradeLevel;
    const effectiveStream=()=>streamSelect.value==='OTHER'?customStreamInput.value.trim().toUpperCase():streamSelect.value;
    const currentClassName=()=>classNameForSelection(gradeSelect.value,effectiveStream(),customClassInput.value);
    const refreshAssessmentOptions=()=>{const options=assessmentOptionsForClass(currentClassName(),gradeSelect.value),selected=assessmentSelect.value;assessmentSelect.innerHTML=options.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');assessmentSelect.value=options.includes(selected)?selected:'Week 4 Assessment';};
    const refreshClassPreview=()=>{const name=currentClassName();byId('classPreview').innerHTML=name?`Selected class: <b>${esc(name)}</b>`:'Choose the class above.';};
    const refreshClassControls=(preserve=true)=>{
      const grade=gradeSelect.value,streams=STREAMS[grade]||[];
      const previous=preserve?streamSelect.value:'';
      byId('streamField').style.display=grade==='OTHER'?'none':'';
      byId('customClassField').style.display=grade==='OTHER'?'grid':'none';
      if(grade!=='OTHER'){
        streamSelect.innerHTML=[...streams,'OTHER'].map(v=>`<option value="${v}">${v==='OTHER'?'Other stream':v}</option>`).join('');
        const preferred=grade===lastGrade?(previous||initialStream):'';
        streamSelect.value=[...streams,'OTHER'].includes(preferred)?preferred:(streams[0]||'OTHER');
        byId('customStreamField').style.display=streamSelect.value==='OTHER'?'grid':'none';
      }else byId('customStreamField').style.display='none';
      lastGrade=grade;refreshClassPreview();refreshAssessmentOptions();
    };
    refreshClassControls(false);
    if(gradeLevel!=='OTHER')streamSelect.value=initialStream||streamSelect.value;
    byId('customStreamField').style.display=streamSelect.value==='OTHER'?'grid':'none';
    refreshClassPreview();refreshAssessmentOptions();
    gradeSelect.addEventListener('change',()=>refreshClassControls(false));
    streamSelect.addEventListener('change',()=>{byId('customStreamField').style.display=streamSelect.value==='OTHER'?'grid':'none';refreshClassPreview();refreshAssessmentOptions();});
    customStreamInput.addEventListener('input',()=>{customStreamInput.value=customStreamInput.value.toUpperCase();refreshClassPreview();refreshAssessmentOptions();});
    customClassInput.addEventListener('input',()=>{refreshClassPreview();refreshAssessmentOptions();});
    const schoolDateTypeSelect=byId('schoolDateType'),schoolDateInput=byId('schoolDate'),schoolDateLabel=byId('schoolDateLabel');
    const refreshSchoolDateLabel=()=>{schoolDateLabel.textContent=schoolDateTypeSelect.value==='CLOSES'?'School closing date':schoolDateTypeSelect.value==='OPENS'?'School opening date':'Opening / closing date';};
    schoolDateTypeSelect.addEventListener('change',refreshSchoolDateLabel);refreshSchoolDateLabel();
    byId('setupForm').onsubmit=async e=>{e.preventDefault();const btn=e.submitter;const selectedGrade=gradeSelect.value,stream=selectedGrade==='OTHER'?'':effectiveStream(),className=currentClassName();if(selectedGrade!=='OTHER'&&!stream){toast('Choose or enter the class stream',true);return;}if(!className){toast('Choose the class',true);return;}if(!schoolDateTypeSelect.value||!schoolDateInput.value){const panel=byId('schoolCalendarPanel');panel.classList.add('needs-attention');panel.scrollIntoView({behavior:'smooth',block:'center'});if(!schoolDateTypeSelect.value)schoolDateTypeSelect.focus();else schoolDateInput.focus();toast('Choose School opens on / School closes on and select the date',true);return;}btn.disabled=true;btn.textContent='Saving…';try{state.me=await api('/api/setup',{method:'PUT',body:{teacherName:byId('teacherName').value,teacherPhone:byId('teacherPhone').value,schoolName:byId('schoolName').value,gradeLevel:selectedGrade,stream,className,schoolType:byId('schoolType').value,term:byId('term').value,academicYear:byId('academicYear').value,assessmentName:byId('assessmentName').value,schoolDateType:schoolDateTypeSelect.value,schoolDate:schoolDateInput.value,gradingSystem:byId('grading').value}});toast(`${state.me.class.name} • ${state.me.assessment.name}`);renderShell();navigate('subjects');}catch(err){toast(err.message,true)}finally{btn.disabled=false;btn.textContent='Save & Continue to Subjects →';}};
  }

  function renderResults(c){
    const d=state.me;if(!setupComplete()){c.innerHTML='<div class="notice">Add at least one subject and at least one pupil first.</div>';return;}
    const heads=d.subjects.map(s=>`<th>${esc(s.name)}</th>`).join('');
    const rows=d.pupils.map((p,i)=>`<tr><th class="pupil-cell"><span>${i+1}. ${esc(p.name)}</span><small>${esc(p.examNo||'')}</small></th>${d.subjects.map(s=>{const v=d.marks?.[p.id]?.[s.id],abs=v==='ABSENT',val=abs?'':(v??'');return `<td><input class="mark-box" data-pupil="${p.id}" data-subject="${s.id}" data-status="${abs?'ABSENT':''}" type="number" min="0" max="100" step="0.1" value="${val}" placeholder="${abs?'ABS':'—'}" title="${abs?'Marked absent':'Enter mark'}"></td>`}).join('')}</tr>`).join('');
    c.innerHTML=`<div class="page-head row-head"><div><h2>Results Grid</h2><p>${esc(assessmentLabel(d))} • ${esc(d.class?.term||'Term 1')} ${esc(d.class?.academicYear||'')}</p></div><div class="results-head-actions"><button id="uploadResultsScreenshot" class="btn ghost screenshot-btn" type="button">📎 Upload Results File</button><div id="saveState" class="save-state">✓ Saved</div></div></div><div class="marks-wrap"><table class="marks-table"><thead><tr><th class="pupil-cell">Pupil</th>${heads}</tr></thead><tbody>${rows}</tbody></table></div><p class="helper">Blank means no mark entered. Marks save automatically. You can also upload a results file and review detected marks before importing.</p>`;
    byId('uploadResultsScreenshot').onclick=openClassDocumentImport;
    c.querySelectorAll('.mark-box').forEach(input=>input.addEventListener('input',e=>{e.currentTarget.dataset.status='';scheduleSave();}));
  }

  function scheduleSave(){const status=byId('saveState');if(status){status.textContent='Saving…';status.classList.add('saving');}clearTimeout(state.saveTimer);state.saveTimer=setTimeout(saveResults,700);}
  async function saveResults(){state.saveTimer=null;const inputs=[...document.querySelectorAll('.mark-box')];if(!inputs.length)return;const rows=inputs.map(x=>({pupilId:x.dataset.pupil,subjectId:x.dataset.subject,mark:x.value===''?(x.dataset.status==='ABSENT'?'ABSENT':null):Number(x.value)}));try{await api('/api/results',{method:'PUT',body:{rows}});const status=byId('saveState');if(status){status.textContent='✓ Saved';status.classList.remove('saving');}}catch(e){const status=byId('saveState');if(status){status.textContent='Not saved';status.classList.remove('saving');}toast(e.message,true);}}

  function gradeOBC(mark){const n=Number(mark);return n>=75?1:n>=70?2:n>=65?3:n>=60?4:n>=55?5:n>=50?6:n>=45?7:n>=40?8:9;}
  function remarkOBC(g){return g===1?'EXCELLENT':g===2?'VERY GOOD':g<=4?'GOOD':g<=6?'SATISFACTORY':g<=8?'FAIR':'FAIL';}
  function gradeCBC(mark){const n=Number(mark);return n>=70?1:n>=60?2:n>=50?3:n>=40?4:5;}
  function remarkCBC(g){return ['','OUTSTANDING','ADVANCED','BASIC','SATISFACTORY','UNSATISFACTORY'][g];}
  function gradeFor(d,mark){return d.class.gradingSystem==='CBC'?gradeCBC(mark):gradeOBC(mark);}
  function remarkFor(d,grade){return d.class.gradingSystem==='CBC'?remarkCBC(grade):remarkOBC(grade);}

  function subjectStats(d,subjectId){
    const values=(d.pupils||[]).map(p=>d.marks?.[p.id]?.[subjectId]).filter(v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))).map(Number);
    return{sat:values.length,average:values.length?Math.round(values.reduce((a,b)=>a+b,0)/values.length):null};
  }

  function reportModel(d,p){
    const isCBC=d.class.gradingSystem==='CBC';
    const rows=d.subjects.map(s=>{const raw=d.marks?.[p.id]?.[s.id],absent=raw==='ABSENT',has=!absent&&raw!==null&&raw!==undefined&&raw!==''&&Number.isFinite(Number(raw)),visited=absent||has;const mark=has?Number(raw):null;const grade=has?(isCBC?gradeCBC(mark):gradeOBC(mark)):null;const st=subjectStats(d,s.id);return{subjectId:s.id,subject:s.name,mark,grade,points:grade,average:st.average,totalSat:st.sat,status:absent?'absent':has?'mark':'pending',visited,remark:absent?'ABSENT / DID NOT WRITE':has?(isCBC?remarkCBC(grade):remarkOBC(grade)):'PENDING'};});
    const entered=rows.filter(r=>r.status==='mark'),completed=rows.filter(r=>r.visited),absent=rows.filter(r=>r.status==='absent'),complete=rows.length>0&&completed.length===rows.length;let summary={complete,entered:entered.length,sat:entered.length,completedCount:completed.length,absentCount:absent.length,total:rows.length};
    if(entered.length)summary.average=Math.round(entered.reduce((n,x)=>n+x.mark,0)/entered.length*10)/10;
    if(isCBC&&entered.length)summary.averageGrade=gradeCBC(summary.average);
    if(!isCBC&&entered.length){const best=[...entered].sort((a,b)=>b.mark-a.mark).slice(0,6);summary.best6Count=best.length;summary.best6=best.reduce((n,x)=>n+x.mark,0);summary.points=best.reduce((n,x)=>n+x.grade,0);if(best.length>=6)summary.division=summary.points<=12?'I':summary.points<=17?'II':summary.points<=24?'III':summary.points<=35?'IV':'FAIL';}
    return{rows,summary};
  }

  function overallPosition(d,p){
    const isCBC=d.class.gradingSystem==='CBC';
    const ranked=(d.pupils||[]).map(x=>({p:x,m:reportModel(d,x)})).filter(x=>x.m.summary.complete).sort((a,b)=>{
      if(isCBC)return (b.m.summary.average||0)-(a.m.summary.average||0);
      if(a.m.summary.best6Count>=6&&b.m.summary.best6Count>=6)return (a.m.summary.points??999)-(b.m.summary.points??999)||(b.m.summary.best6||0)-(a.m.summary.best6||0);return (b.m.summary.average||0)-(a.m.summary.average||0);
    });
    let rank=0,lastKey='',shown=0;
    for(let i=0;i<ranked.length;i++){
      const x=ranked[i],key=isCBC?String(x.m.summary.average):x.m.summary.best6Count>=6?`${x.m.summary.points}:${x.m.summary.best6}`:`AVG:${x.m.summary.average}`;
      if(key!==lastKey){rank=i+1;lastKey=key;}if(x.p.id===p.id){shown=rank;break;}
    }
    return shown||'—';
  }

  function promotionDecision(d,m){
    if(String(d?.class?.term||'').trim()!=='Term 3'||String(d?.assessment?.name||'').trim()!=='End of Term Test')return null;
    if(!m?.summary?.complete)return null;
    const passed=m.rows.filter(r=>r.status==='mark'&&Number(r.mark)>=40).length;
    return{passed,total:m.summary.total,label:passed>=4?'Proceed to next grade':'Fail, repeat',proceed:passed>=4};
  }
  function promotionCommentSentence(promo,sex){
    if(!promo)return'';
    const pr=pronouns(sex),sub=pr.subjL==='the learner'?'the learner':pr.subjL;
    if(promo.proceed){
      return promo.passed>=promo.total
        ? `Having passed all ${promo.total} subjects at 40% or above, ${sub} has qualified to proceed to the next grade.`
        : `With ${promo.passed} of ${promo.total} subjects at 40% or above, ${sub} has qualified to proceed to the next grade.`;
    }
    return promo.passed===0
      ? `Since no subject reached the 40% pass mark, ${sub} has not met the four-subject requirement and is advised to repeat the grade.`
      : `With only ${promo.passed} of ${promo.total} subject${promo.passed===1?'':'s'} at 40% or above, ${sub} has not met the four-subject requirement and is advised to repeat the grade.`;
  }
  function appendPromotionIfMissing(text,promo,sex){
    const clean=String(text||'').trim();
    if(!promo||!clean)return clean;
    if(/proceed to (the )?next grade|fail,\s*repeat|repeat the grade|promotion (decision|status)/i.test(clean))return clean;
    const sep=/[.!?]$/.test(clean)?' ':'. ';
    return clean+sep+promotionCommentSentence(promo,sex);
  }
  function pronouns(sex){const s=String(sex||'').toUpperCase();if(s==='F')return{subj:'She',subjL:'she',obj:'her'};if(s==='M')return{subj:'He',subjL:'he',obj:'him'};return{subj:'The learner',subjL:'the learner',obj:'the learner'};}
  function smartLocalComment(d,p,m){
    const entered=m.rows.filter(x=>x.status==='mark'),pr=pronouns(p.sex),name=p.name||'This pupil',assessment=d.assessment.name,boarding=d.class?.schoolType==='BOARDING',endTerm=assessment==='End of Term Test',mockExam=/Mock Exam$/i.test(assessment),calendar=schoolCalendarLabel(d),reopen=d.assessment?.schoolDateType==='OPENS'&&d.assessment?.schoolDate?formatStoredDate(d.assessment.schoolDate):'';
    if(!entered.length)return `Dear Parent/Guardian, results for ${name} have not yet been entered for ${assessment}. The report will be completed once the subject marks are available.`;
    if(!m.summary.complete){const missing=m.rows.filter(x=>x.status==='pending').map(x=>x.subject);return `Dear Parent/Guardian, ${name}'s result record for ${assessment} is not yet complete. ${m.summary.completedCount} of ${m.summary.total} subjects have been checked${missing.length?`, while ${missing.slice(0,3).join(', ')}${missing.length>3?' and other subjects':''} are still pending`:''}. A final overall judgement should be made after all required results are entered.`;}
    const sorted=[...entered].sort((a,b)=>b.mark-a.mark),best=sorted[0],weak=sorted[sorted.length-1];let text=`Dear Parent/Guardian, ${name} completed ${assessment} at ${d.class.schoolName}. `;
    if(d.class.gradingSystem==='CBC')text+=`${pr.subj} obtained an overall average of ${m.summary.average}%, which is CBC Grade ${m.summary.averageGrade} (${remarkCBC(m.summary.averageGrade)}). `;
    else if(m.summary.best6Count>=6)text+=`${pr.subj} recorded a Best 6 total of ${m.summary.best6}/600, ${m.summary.points} grade points and Division ${m.summary.division}. `;else text+=`${pr.subj} obtained an average of ${m.summary.average}% across the ${m.summary.entered} subjects written. `;
    text+=`${pr.subj} performed strongest in ${best.subject} with ${best.mark}%. `;
    if(weak.subject!==best.subject)text+=`To strengthen the overall result, ${pr.subjL} should give more attention to ${weak.subject}, where the mark was ${weak.mark}% (Grade ${weak.grade} — ${weak.remark}). `;
    if(mockExam)text+=`As this is a Grade 12 examination assessment, please encourage ${pr.obj} to use the result to identify examination gaps, practise past-paper questions and strengthen weaker subjects before the next examination. `;
    if(boarding&&!endTerm)text+=`As ${name} is still at boarding school, please use the available calls, visits or messages to encourage ${pr.obj} to remain focused, revise consistently and seek help from subject teachers in weaker areas. `;
    else if(boarding&&endTerm)text+=`As ${name} is now with you for the holiday, please continue encouraging ${pr.obj}, help ${pr.obj} maintain a simple revision routine and give particular attention to the weaker subjects${reopen?` before school reopens on ${reopen}`:' before school reopens'}. `;
    else if(endTerm)text+=`During the holiday, please continue encouraging ${pr.obj} to keep a balanced revision routine, correct mistakes from this assessment and prepare steadily for the next term. `;
    else text+=`Please continue supporting regular home revision, discussion of schoolwork and timely attention to the weaker subjects before the next assessment. `;
    if(calendar)text+=`${calendar}. `;
    const promo=promotionDecision(d,m);
    if(promo)text+=`${promotionCommentSentence(promo,p.sex)} `;
    text+=`Continued encouragement from both home and school can help strengthen the next result.`;
    return text;
  }
  function teacherComment(d,p,m){const saved=String(p.classTeacherComment||'').trim(),base=saved||smartLocalComment(d,p,m);return saved?appendPromotionIfMissing(base,promotionDecision(d,m),p.sex):base;}

  function renderReports(c){
    const d=state.me;if(!setupComplete()){c.innerHTML='<div class="notice">Add at least one subject and at least one pupil first.</div>';return;}
    const cards=d.pupils.map(p=>{const m=reportModel(d,p),promo=promotionDecision(d,m),saved=String(p.classTeacherComment||'').trim(),promoBadge=promo?`<span class="status" style="background:${promo.proceed?'#ecfdf3':'#fef2f2'};color:${promo.proceed?'#166534':'#991b1b'};border:1px solid ${promo.proceed?'#bbf7d0':'#fecaca'};">${esc(promo.label)} (${promo.passed}/${promo.total})</span>`:'';return `<article class="report-card"><div><b>${esc(p.name)}</b><small>${esc(p.examNo||'No exam number')}</small><span class="status ${m.summary.complete?'ready':'pending'}">${m.summary.complete?'Ready for WhatsApp':`${m.summary.entered}/${m.summary.total} subjects`}</span>${promoBadge}${saved?'<span class="comment-saved">✨ Comment saved</span>':''}</div><div class="report-actions"><button class="btn ghost" data-preview="${p.id}">Preview / Comment</button><button class="btn primary" data-pdf="${p.id}">PDF</button><button class="btn whatsapp" data-share="${p.id}">WhatsApp</button></div></article>`}).join('');
    c.innerHTML=`${workflowBar('reports')}<div class="page-head row-head"><div><h2>Reports</h2><p>${esc(assessmentLabel(d))} • ${esc(d.class?.term||'Term 1')} ${esc(d.class?.academicYear||'')} • position and TOTAL SAT update from entered marks.</p></div><button id="allPdf" class="btn primary">Download All</button></div><div class="report-list">${cards}</div>`;
    c.querySelectorAll('[data-preview]').forEach(b=>b.onclick=()=>previewReport(b.dataset.preview));c.querySelectorAll('[data-pdf]').forEach(b=>b.onclick=()=>downloadOne(b.dataset.pdf));c.querySelectorAll('[data-share]').forEach(b=>b.onclick=()=>shareOne(b.dataset.share));byId('allPdf').onclick=downloadAll;
  }

  function displayDate(){return new Date().toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});}
  function reportHtml(d,p){
    const m=reportModel(d,p),pos=overallPosition(d,p),promo=promotionDecision(d,m),year=d.class?.academicYear||new Date().getFullYear(),comment=teacherComment(d,p,m),calendarDate=formatStoredDate(d.assessment?.schoolDate),calendarTitle=d.assessment?.schoolDateType==='CLOSES'?'SCHOOL CLOSES ON:':'SCHOOL OPENS ON:';
    return `<div class="report-sheet report-v21">
      <div class="report-head old-report-head"><div class="republic">REPUBLIC OF ZAMBIA</div><div class="ministry">MINISTRY OF EDUCATION</div><h2>${esc(String(d.class.schoolName||'').toUpperCase())}</h2><h3>PUPIL'S PROGRESS REPORT</h3></div>
      ${!m.summary.complete?'<div class="incomplete old-incomplete">INCOMPLETE REPORT — SOME RESULTS PENDING</div>':''}
      <div class="old-meta-box"><div><b>NAME:</b><span>${esc(String(p.name||'').toUpperCase())}</span><b>CLASS:</b><span>${esc(d.class.name)}</span><b>SEX:</b><span>${esc(p.sex==='F'?'Female':p.sex==='M'?'Male':'—')}</span><b>TERM:</b><span>${esc(d.class?.term||'—')}</span><b>DATE:</b><span>${esc(displayDate())}</span></div><div><b>YEAR:</b><span>${esc(year)}</span><b>EXAM NO:</b><span>${esc(p.examNo||'—')}</span><b>ASSESSMENT:</b><span>${esc(d.assessment.name)}</span><b>OVERALL POS:</b><span>${esc(pos)}</span><b>GRADING:</b><span>${esc(d.class.gradingSystem)}</span></div>${calendarDate?`<div class="school-calendar-meta"><b>${esc(calendarTitle)}</b><span>${esc(calendarDate)}</span></div>`:''}</div>
      <div class="report-table-wrap"><table class="report-table old-report-table"><thead><tr><th>SUBJECT</th><th>TOTAL SAT</th><th>MARK (%)</th><th>GRADE</th><th>PTS</th><th>AV</th><th>COMMENT</th></tr></thead><tbody>${m.rows.map((r,i)=>`<tr class="${i%2?'alt':''}"><td>${esc(String(r.subject).toUpperCase())}</td><td>${r.totalSat}</td><td class="grade-mark">${r.status==='absent'?'ABS':(r.mark??'—')}</td><td class="grade-mark">${r.grade??'—'}</td><td>${r.points??'—'}</td><td>${r.average??'—'}</td><td>${esc(r.remark)}</td></tr>`).join('')}</tbody></table></div>
      <div class="old-summary">${!m.summary.complete?`RESULT STATUS: <b>INCOMPLETE (${m.summary.completedCount}/${m.summary.total} subjects checked)</b>`:d.class.gradingSystem==='CBC'?`OVERALL AVERAGE: <b>${m.summary.average}%</b><span>SAT: <b>${m.summary.sat}/${m.summary.total}</b> • CBC AVG GRADE: <b>Grade ${m.summary.averageGrade} — ${esc(remarkCBC(m.summary.averageGrade))}</b></span>`:m.summary.best6Count>=6?`TOTAL MARKS (Best 6): <b>${m.summary.best6}/600</b><span>SAT: <b>${m.summary.sat}/${m.summary.total}</b> • POINTS: <b>${m.summary.points}</b> • DIVISION: <b>${esc(m.summary.division)}</b></span>`:`TOTAL MARKS (${m.summary.best6Count} subjects): <b>${m.summary.best6}</b><span>GRADE POINTS: <b>${m.summary.points}</b> • DIVISION: <b>Pending until 6 subjects</b></span>`}</div>
      ${promo?`<div class="old-comment" style="margin-top:6px;padding:7px 10px;border-left:4px solid ${promo.proceed?'#16a34a':'#d22626'};background:${promo.proceed?'#ecfdf3':'#fef2f2'};color:${promo.proceed?'#166534':'#991b1b'};"><b>PROMOTION STATUS:</b> ${esc(promo.label)} (${promo.passed} subject${promo.passed===1?'':'s'} at 40% or above)</div>`:''}
      <div class="old-comment"><b>Class Teacher's Comment:</b><p>${esc(comment)}</p></div>
      <div class="old-signatures"><div><span>${esc(d.class?.teacherName||d.user?.name||'')}</span><i></i><small>Class Teacher${d.class?.teacherPhone?` • ${esc(d.class.teacherPhone)}`:''}</small></div><div><span>&nbsp;</span><i></i><small>Date</small></div></div>
      <div class="report-footer">EduSend • ${esc(d.class.gradingSystem)} grading</div>
    </div>`;
  }

  function showModal(inner,wide=false){closeModal();const x=document.createElement('div');x.id='modal';x.className='modal-backdrop';x.innerHTML=`<div class="modal ${wide?'modal-wide':''}"><button class="modal-close" data-close>×</button>${inner}</div>`;document.body.appendChild(x);x.addEventListener('click',e=>{if(e.target===x||e.target.matches('[data-close]'))closeModal();});}
  function closeModal(){byId('modal')?.remove();}

  function previewReport(pupilId){
    const p=state.me.pupils.find(x=>x.id===pupilId);if(!p)return;
    const m=reportModel(state.me,p),initial=teacherComment(state.me,p,m);
    showModal(`<div class="modal-scroll report-modal-scroll"><div id="reportPreview">${reportHtml(state.me,p)}</div><section class="comment-tools"><div class="comment-tools-head"><div><h3>Class Teacher's Comment</h3><p>Like the earlier version: generate a pupil-specific comment from the actual results, then edit it if needed.</p></div><span id="aiBadge" class="ai-badge">${state.me.ai?.onlineConfigured?'Online AI ready':'Smart Local ready'}</span></div><div class="comment-buttons"><button id="generateAiComment" class="btn ai-btn">✨ Generate AI Comment</button><button id="useLocalComment" class="btn ghost">Use Smart Local</button></div><textarea id="commentEditor" rows="7">${esc(initial)}</textarea><div class="comment-save-row"><span id="commentStatus" class="helper">Comments never invent marks or unsupported behaviour.</span><button id="saveComment" class="btn primary">Save Comment</button></div></section></div><div class="modal-actions"><button class="btn ghost" data-close>Close</button><button class="btn primary" id="modalPdf">Download PDF</button><button class="btn whatsapp" id="modalWhatsApp">WhatsApp</button></div>`,true);
    const editor=byId('commentEditor'),status=byId('commentStatus');
    async function saveCurrent(message='Comment saved'){
      const d=await api(`/api/pupils/${encodeURIComponent(pupilId)}/comment`,{method:'PUT',body:{comment:editor.value}});state.me=d.state;const np=state.me.pupils.find(x=>x.id===pupilId);byId('reportPreview').innerHTML=reportHtml(state.me,np);status.textContent=message;return np;
    }
    byId('generateAiComment').onclick=async()=>{const btn=byId('generateAiComment');btn.disabled=true;btn.textContent='Generating…';status.textContent='Analysing the pupil results…';try{const d=await api('/api/ai-comment',{method:'POST',body:{pupilId}});editor.value=d.comment||'';byId('aiBadge').textContent=d.source==='online-ai'?'Online AI':'Smart Local';await saveCurrent(d.message||'Comment generated and saved.');toast('Comment generated and saved');}catch(err){status.textContent=err.message;toast(err.message,true);}finally{btn.disabled=false;btn.textContent='✨ Generate AI Comment';}};
    byId('useLocalComment').onclick=()=>{const current=state.me.pupils.find(x=>x.id===pupilId);editor.value=smartLocalComment(state.me,current,reportModel(state.me,current));status.textContent='Smart Local comment loaded. Tap Save Comment.';};
    byId('saveComment').onclick=async()=>{try{await saveCurrent('Comment saved.');toast('Comment saved');}catch(err){toast(err.message,true);}};
    byId('modalPdf').onclick=async()=>{try{await saveCurrent('Comment saved before PDF.');await downloadOne(pupilId);}catch(err){toast(err.message,true);}};
    byId('modalWhatsApp').onclick=async()=>{try{await saveCurrent('Comment saved before WhatsApp.');await shareOne(pupilId);}catch(err){toast(err.message,true);}};
  }

  async function ensurePdf(){if(window.jspdf?.jsPDF)return window.jspdf.jsPDF;await new Promise((ok,fail)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';s.onload=ok;s.onerror=()=>fail(new Error('PDF library could not load. Check internet connection.'));document.head.appendChild(s);});return window.jspdf.jsPDF;}

  function drawPdf(doc,d,p,pageNo){
    const m=reportModel(d,p),pos=overallPosition(d,p),W=doc.internal.pageSize.getWidth(),blue=[30,64,175],light=[239,246,255],green=[22,163,74],orange=[234,88,12],red=[210,38,38];
    const center=(text,y,size,bold=false,color=null)=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);color?doc.setTextColor(...color):doc.setTextColor(0,0,0);doc.text(String(text),W/2,y,{align:'center'});};
    doc.setDrawColor(0);doc.setLineWidth(.4);doc.rect(8,8,194,281);
    center('REPUBLIC OF ZAMBIA',15,10,true);center('MINISTRY OF EDUCATION',20,10,true);center(String(d.class.schoolName||'').toUpperCase(),27,14,true,[30,58,138]);center("PUPIL'S PROGRESS REPORT",38,11,true);
    doc.setDrawColor(0);doc.line(70,39.7,140,39.7);
    let y=44;const calendarDate=formatStoredDate(d.assessment?.schoolDate),calendarTitle=d.assessment?.schoolDateType==='CLOSES'?'SCHOOL CLOSES ON:':'SCHOOL OPENS ON:',metaHeight=calendarDate?41:34;doc.rect(12,y,186,metaHeight);doc.setFontSize(8.5);const left=15,right=108;
    const line=(label,value,x,yy,offset=18)=>{doc.setFont('helvetica','bold');doc.setTextColor(0);doc.text(label,x,yy);doc.setFont('helvetica','normal');doc.text(String(value||'—').slice(0,42),x+offset,yy);};
    line('NAME:',String(p.name||'').toUpperCase(),left,y+6,15);line('CLASS:',d.class.name,left,y+12,15);line('SEX:',p.sex==='F'?'Female':p.sex==='M'?'Male':'—',left,y+18,15);line('TERM:',d.class?.term||'—',left,y+24,15);line('DATE:',displayDate(),left,y+30,15);
    line('YEAR:',d.class?.academicYear||new Date().getFullYear(),right,y+6,15);line('EXAM NO:',p.examNo||'—',right,y+12,21);line('ASSESS:',d.assessment.name,right,y+18,18);line('OVERALL POS:',pos,right,y+24,28);line('GRADING:',d.class.gradingSystem,right,y+30,21);
    if(calendarDate){doc.setDrawColor(120,150,190);doc.line(12,y+34,198,y+34);doc.setFillColor(...light);doc.rect(12,y+34,186,7,'F');doc.setFont('helvetica','bold');doc.setFontSize(8.4);doc.setTextColor(...blue);doc.text(calendarTitle,15,y+38.8);doc.setTextColor(0);doc.text(calendarDate,53,y+38.8);}
    const tableY=y+metaHeight+7;if(!m.summary.complete){doc.setTextColor(...red);doc.setFont('helvetica','bold');doc.setFontSize(8);doc.text('INCOMPLETE REPORT — SOME RESULTS PENDING',105,tableY-3,{align:'center'});}
    const widths=[48,20,20,16,14,16,52],headers=['SUBJECT','TOTAL SAT','MARK (%)','GRADE','PTS','AV','COMMENT'];let x=12;y=tableY;doc.setFillColor(...blue);doc.setDrawColor(0);headers.forEach((h,i)=>{doc.rect(x,y,widths[i],9,'FD');x+=widths[i];});doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(7.6);x=12;headers.forEach((h,i)=>{doc.text(h,x+widths[i]/2,y+5.7,{align:'center'});x+=widths[i];});y+=9;
    const gradeColor=g=>g<=2?blue:g<=4?green:g<=6?orange:red;
    m.rows.forEach((r,i)=>{x=12;if(i%2){doc.setFillColor(...light);}else doc.setFillColor(255,255,255);widths.forEach(w=>{doc.setDrawColor(0);doc.rect(x,y,w,8,'FD');x+=w;});x=12;doc.setFont('helvetica','normal');doc.setFontSize(8.2);doc.setTextColor(0);doc.text(String(r.subject).toUpperCase().slice(0,27),x+2,y+5.3);x+=widths[0];doc.setTextColor(60);doc.text(String(r.totalSat),x+widths[1]/2,y+5.3,{align:'center'});x+=widths[1];if(r.grade!==null){doc.setTextColor(...gradeColor(r.grade));doc.setFont('helvetica','bold');}else{doc.setTextColor(150);doc.setFont('helvetica','normal');}doc.text(r.status==='absent'?'ABS':r.mark===null?'—':String(r.mark),x+widths[2]/2,y+5.3,{align:'center'});x+=widths[2];doc.text(r.grade===null?'—':String(r.grade),x+widths[3]/2,y+5.3,{align:'center'});x+=widths[3];doc.setTextColor(0);doc.setFont('helvetica','normal');doc.text(r.points===null?'—':String(r.points),x+widths[4]/2,y+5.3,{align:'center'});x+=widths[4];doc.text(r.average===null?'—':String(r.average),x+widths[5]/2,y+5.3,{align:'center'});x+=widths[5];doc.setFontSize(7.3);doc.text(String(r.remark).slice(0,25),x+widths[6]/2,y+5.3,{align:'center'});y+=8;});
    y+=5;doc.setTextColor(0);doc.setFont('helvetica','bold');doc.setFontSize(9.5);
    if(!m.summary.complete)doc.text(`RESULT STATUS: INCOMPLETE (${m.summary.completedCount}/${m.summary.total} subjects checked)`,12,y);
    else if(d.class.gradingSystem==='CBC'){doc.text(`OVERALL AVERAGE: ${m.summary.average}%   SAT: ${m.summary.sat}/${m.summary.total}`,12,y);const rightText=`CBC AVG GRADE: Grade ${m.summary.averageGrade} - ${remarkCBC(m.summary.averageGrade)}`;doc.text(rightText,198-doc.getTextWidth(rightText),y);}
    else if(m.summary.best6Count>=6){doc.text(`TOTAL MARKS (Best 6): ${m.summary.best6} / 600   SAT: ${m.summary.sat}/${m.summary.total}`,12,y);const rightText=`POINTS: ${m.summary.points}   DIVISION: ${m.summary.division}`;doc.text(rightText,198-doc.getTextWidth(rightText),y);}else{doc.text(`TOTAL MARKS (${m.summary.best6Count} subjects): ${m.summary.best6}`,12,y);const rightText=`POINTS: ${m.summary.points}   DIVISION: PENDING`;doc.text(rightText,198-doc.getTextWidth(rightText),y);}
    const promo=promotionDecision(d,m);
    if(promo){y+=6;doc.setFillColor(...(promo.proceed?[236,253,243]:[254,242,242]));doc.setDrawColor(...(promo.proceed?green:red));doc.rect(12,y-4,186,7,'FD');doc.setFont('helvetica','bold');doc.setFontSize(8.8);doc.setTextColor(...(promo.proceed?[22,101,52]:[153,27,27]));doc.text(`PROMOTION STATUS: ${promo.label} (${promo.passed} subject${promo.passed===1?'':'s'} at 40% or above)`,15,y+0.8);doc.setTextColor(0);doc.setDrawColor(0);y+=2;}
    y+=7;doc.setDrawColor(180);doc.line(12,y,198,y);y+=6;doc.setFont('helvetica','bold');doc.setFontSize(9);doc.text("Class Teacher's Comment:",12,y);y+=5;doc.setFont('helvetica','normal');doc.setFontSize(8.6);const maxCommentLines=promo?11:13;const lines=doc.splitTextToSize(teacherComment(d,p,m),186);doc.text(lines.slice(0,maxCommentLines),12,y);y+=Math.min(lines.length,maxCommentLines)*4+5;
    doc.setFontSize(8);doc.text(String(d.class?.teacherName||d.user?.name||''),15,Math.min(y,257));if(d.class?.teacherPhone){doc.setFontSize(7.2);doc.setTextColor(80);doc.text(String(d.class.teacherPhone),15,Math.min(y+3.5,260));doc.setTextColor(0);}const sy=Math.min(y+6,263);doc.setDrawColor(0);doc.line(15,sy,78,sy);doc.line(120,sy,180,sy);doc.text('Class Teacher',15,sy+4);doc.text('Date',120,sy+4);
    doc.setFontSize(7.5);doc.setTextColor(80);doc.text(`EduSend • ${d.class.gradingSystem} • ${pageNo}`,198,280,{align:'right'});
  }

  async function buildDoc(pupils){const JsPDF=await ensurePdf(),doc=new JsPDF({unit:'mm',format:'a4'});pupils.forEach((p,i)=>{if(i)doc.addPage();drawPdf(doc,state.me,p,i+1);});return doc;}
  async function downloadOne(id){try{const p=state.me.pupils.find(x=>x.id===id);if(!p)return;const doc=await buildDoc([p]);doc.save(`${state.me.class.name}_${p.name.replace(/\s+/g,'_')}_${state.me.assessment.name.replace(/\s+/g,'_')}_${state.me.class.academicYear||''}.pdf`);}catch(e){toast(e.message,true);}}
  async function downloadAll(){try{const doc=await buildDoc(state.me.pupils);doc.save(`${state.me.class.name}_${state.me.assessment.name.replace(/\s+/g,'_')}_Reports.pdf`);}catch(e){toast(e.message,true);}}
  function normalizeWhatsAppPhone(value){let x=String(value||'').replace(/\D/g,'');if(x.startsWith('00'))x=x.slice(2);if(x.startsWith('0'))x='260'+x.slice(1);return x;}
  async function shareOne(id){const p=state.me.pupils.find(x=>x.id===id);if(!p)return;try{const doc=await buildDoc([p]),blob=doc.output('blob'),file=new File([blob],`${state.me.class.name}_${p.name.replace(/\s+/g,'_')}_${state.me.assessment.name.replace(/\s+/g,'_')}_${state.me.class.academicYear||''}.pdf`,{type:'application/pdf'}),message=`${state.me.class.schoolName} — ${state.me.assessment.name}, ${state.me.class.term||''} ${state.me.class.academicYear||''} report for ${p.name}.${schoolCalendarLabel(state.me)?` ${schoolCalendarLabel(state.me)}.`:''}`;if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){await navigator.share({files:[file],title:`${p.name} - Pupil Report`,text:message});return;}doc.save(file.name);const phone=normalizeWhatsAppPhone(p.parentPhone),url=`https://wa.me/${phone}?text=${encodeURIComponent(message+' The PDF has been downloaded; please attach it to this WhatsApp message.')}`;const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener';document.body.appendChild(link);link.click();link.remove();toast('PDF downloaded. WhatsApp opened — attach the downloaded report.');}catch(e){if(e.name!=='AbortError')toast(e.message,true);}}

  bootstrap().catch(err=>{app.innerHTML=`<div class="auth-page"><div class="auth-card"><h2>EduSend could not open</h2><p>${esc(err.message||err)}</p><button class="btn primary full" onclick="location.reload()">Try again</button></div></div>`;});
})();
