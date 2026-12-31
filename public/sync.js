let cloudReady=false, cloudRevision=0, cloudSaved='', cloudBusy=false, cloudTimer, cloudConflict=false;
let auth, db, sdk, planRef, session=0;
const syncStatus=document.querySelector('#syncStatus');
const retry=document.querySelector('#syncRetry');
const reloadCloud=document.querySelector('#cloudReload');
const signIn=document.querySelector('#signIn');
const signOutButton=document.querySelector('#signOut');
function status(text){syncStatus.textContent=text}
function lock(yes){document.querySelector('main').inert=yes;document.querySelector('#edit').disabled=yes;document.querySelector('#importData').disabled=yes;document.querySelector('#exportArchive').disabled=yes;document.querySelector('#editor').close()}
function download(value,name){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function backup(){download(state,'weekly-backup-'+new Date().toISOString().slice(0,10)+'.json')}
document.querySelector('#backupData').onclick=backup;
function validState(s){
  if(!s||!Array.isArray(s.template)||!s.weeks||typeof s.weeks!=='object'||Array.isArray(s.weeks)||Object.keys(s.weeks).length>2000)return false;
  const validFood=f=>f&&typeof f.id==='string'&&f.id.length<=100&&typeof f.name==='string'&&f.name.length<=100&&Number.isInteger(f.target)&&f.target>=1&&f.target<=21&&typeof f.icon==='string'&&typeof f.tint==='string'&&(f.grams==null||(Number.isFinite(f.grams)&&f.grams>=1&&f.grams<=10000));
  if(![s.template,...Object.values(s.weeks).map(w=>w?.foods)].every(fs=>Array.isArray(fs)&&fs.length<=100&&fs.every(validFood)))return false;
  return Object.entries(s.weeks).every(([k,w])=>/^\d{4}-\d{2}-\d{2}$/.test(k)&&w.ticks&&typeof w.ticks==='object'&&!Array.isArray(w.ticks)&&Object.values(w.ticks).every(t=>Array.isArray(t)&&t.length<=21&&t.every(v=>v===null||typeof v==='boolean'))&&(!w.plan||(Array.isArray(w.plan)&&w.plan.length<=500&&w.plan.every(p=>p&&typeof p.id==='string'&&typeof p.foodId==='string'&&Number.isInteger(p.day)&&p.day>=0&&p.day<7&&['lunch','dinner'].includes(p.meal)))));
}
function queueCloudSave(){
  if(!cloudReady||cloudConflict||JSON.stringify(state)===cloudSaved)return;
  localStorage.setItem(storageKey+'-pending','true');status('Saving…');clearTimeout(cloudTimer);cloudTimer=setTimeout(pushCloud,500);
}
async function pushCloud(){
  if(cloudBusy||!cloudReady||cloudConflict)return;
  const json=JSON.stringify(state), generation=session, ref=planRef, revision=cloudRevision;
  if(json===cloudSaved)return;
  cloudBusy=true;signOutButton.disabled=true;
  try{
    if(!validState(state)||new TextEncoder().encode(json).length>=900000)throw Error('Plan is invalid or too large. Download a backup.');
    await sdk.runTransaction(db,async tx=>{
      const remote=await tx.get(ref);
      if((remote.exists()?remote.data().revision:0)!==revision)throw Error('conflict');
      tx.set(ref,{json,revision:revision+1,updatedAt:sdk.serverTimestamp()});
    });
    if(generation!==session)return;
    cloudRevision=revision+1;cloudSaved=json;
    localStorage.setItem(storageKey+'-snapshot',json);
    if(JSON.stringify(state)===json)localStorage.removeItem(storageKey+'-pending');
    status('Saved to cloud');retry.hidden=true;
  }catch(error){
    if(generation!==session)return;
    if(error.message==='conflict'){cloudConflict=true;lock(true);reloadCloud.hidden=false;status('Another device has newer changes. Download a backup, then load cloud.');}
    else{status('Not synced. '+error.message);retry.hidden=false;}
  }finally{
    cloudBusy=false;signOutButton.disabled=false;
    if(generation===session&&retry.hidden&&!cloudConflict)queueCloudSave();
  }
}
async function connect(force=false){
  if(!planRef)return;
  const generation=session;cloudReady=false;lock(true);status('Connecting to cloud…');
  try{
    const result=await sdk.getDocFromServer(planRef);
    if(generation!==session)return;
    const remote=result.exists()?result.data():null;
    cloudRevision=remote?.revision??0;
    if(!force&&localStorage.getItem(storageKey+'-pending')){
      cloudConflict=true;reloadCloud.hidden=false;status('Unsynced local changes. Download a backup, then load cloud and import the backup if needed.');return;
    }
    const loaded=remote?JSON.parse(remote.json):{template:structuredClone(defaults),weeks:{}};
    if(!validState(loaded))throw Error('Cloud data is invalid.');
    state=loaded;cloudSaved=JSON.stringify(state);cloudConflict=false;cloudReady=true;
    localStorage.setItem(storageKey,cloudSaved);localStorage.setItem(storageKey+'-snapshot',cloudSaved);localStorage.removeItem(storageKey+'-pending');
    reloadCloud.hidden=true;retry.hidden=true;lock(false);status('Saved to cloud');render();
  }catch(error){if(generation===session){status('Cloud unavailable. '+error.message);retry.hidden=false;}}
}
retry.onclick=()=>cloudReady?pushCloud():connect();
reloadCloud.onclick=()=>{backup();connect(true)};
document.querySelector('#importData').onclick=()=>document.querySelector('#backupFile').click();
document.querySelector('#backupFile').onchange=async event=>{
  const file=event.target.files[0];event.target.value='';if(!file||!cloudReady||cloudConflict)return;
  try{
    if(file.size>=900000)throw Error('Backup is too large.');
    const imported=JSON.parse(await file.text());if(!validState(imported))throw Error('Invalid meal-plan backup.');
    if(!confirm('Replace your current plan with this backup? A backup of your current plan will download first.'))return;
    backup();state=imported;render();
  }catch(error){status(error.message)}
};
document.querySelector('#exportArchive').onclick=()=>{
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const date=new Date(today+'T12:00:00Z');date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));const cutoff=date.toISOString().slice(0,10);
  const weeks=Object.entries(state.weeks).filter(([k])=>k>='2026-11-02'&&k<cutoff).sort(([a],[b])=>a.localeCompare(b)).map(([start,w])=>({start,foods:w.foods.map(f=>({id:f.id,name:f.name,checked:(w.ticks[f.id]||[]).slice(0,f.target).filter(Boolean).length,target:f.target,grams:f.grams??null}))}));
  download({ready:true,timezone:'Europe/Rome',archiveStart:'2026-11-02',weeks},'weekly-archive.json');
};
window.addEventListener('online',()=>cloudReady?pushCloud():connect());
window.addEventListener('beforeunload',e=>{if(cloudReady&&JSON.stringify(state)!==cloudSaved){e.preventDefault();e.returnValue=''}});
lock(true);
(async()=>{
  if(!window.firebaseConfig?.projectId){status('Firebase setup required. Add your web app configuration to firebase-config.js.');return;}
  try{
    const base='https://www.gstatic.com/firebasejs/13.4.0/';
    const [app,authSdk,firestore]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);
    sdk=firestore;const firebaseApp=app.initializeApp(window.firebaseConfig);auth=authSdk.getAuth(firebaseApp);db=sdk.getFirestore(firebaseApp);
    signIn.onclick=async()=>{try{await authSdk.signInWithPopup(auth,new authSdk.GoogleAuthProvider())}catch(error){status('Sign-in failed. '+error.message)}};
    signOutButton.onclick=async()=>{if(cloudBusy)return;if(JSON.stringify(state)!==cloudSaved){status('Save your changes or download a backup and reload cloud before signing out.');return;}try{await authSdk.signOut(auth)}catch(error){status(error.message)}};
    authSdk.onAuthStateChanged(auth,user=>{
      session++;clearTimeout(cloudTimer);cloudReady=false;cloudConflict=false;lock(true);planRef=null;storageKey=null;retry.hidden=true;reloadCloud.hidden=true;
      state={template:structuredClone(defaults),weeks:{}};render();
      signIn.hidden=!!user;signOutButton.hidden=!user;
      if(!user){status('Sign in with Google to open your private meal plan.');return;}
      storageKey='weekly-firebase-'+window.firebaseConfig.projectId+'-'+user.uid;
      try{const saved=JSON.parse(localStorage.getItem(storageKey));if(validState(saved))state=saved}catch{}
      planRef=sdk.doc(db,'users',user.uid,'plans','current');connect();
    });
  }catch(error){status('Firebase could not start. Reload to retry. '+error.message)}
})();
