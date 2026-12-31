'use strict';
/* Données d'une appli, sur le PC (petit moteur local) ou sur le téléphone (mémoire du navigateur),
   et liaison entre les deux. Tout est chiffré ici avant de partir : la base en ligne ne voit ni les
   noms, ni les montants, ni les images. La clé est dans le QR code, jamais envoyée au serveur. */
const Base=(()=>{
  const API='https://tskflszbpmpatzgrakil.supabase.co', CLE='sb_publishable_bBCkWNP7FdcGZOPuKJnK4Q_8BH1oom1', SITE='https://mahamedb287-cloud.github.io/mes-applis/';
  const pc=location.hostname==='127.0.0.1', ua=navigator.userAgent, ios=/iPhone|iPad|iPod/.test(ua)||/Macintosh/.test(ua)&&navigator.maxTouchPoints>1, icone=navigator.standalone===true||matchMedia('(display-mode:standalone)').matches;
  const tous=new Map(), urls=new Map(), enc=new TextEncoder, dec=new TextDecoder;
  let app, change=()=>{}, voir=()=>{}, secret='', maitre='', rev=0, jeton, cle, ici=new Set(), db, encours=null, encore=false, minuteur, etat='', frais=0;
  const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)}, un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const url64=u=>b64(u).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''), dire=e=>{if(e!==etat){etat=e;voir(e)}};

  /* Chiffrement : AES-256-GCM ; l'identité de l'objet est liée au contenu pour qu'on ne puisse pas les échanger. */
  async function cles(s){const k=await crypto.subtle.importKey('raw',un64(s.replace(/-/g,'+').replace(/_/g,'/')),'HKDF',false,['deriveBits','deriveKey']), p=i=>({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(),info:enc.encode(app+' '+i)});
    return [url64(new Uint8Array(await crypto.subtle.deriveBits(p('jeton'),k,256))),await crypto.subtle.deriveKey(p('contenu'),k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])]}
  async function fermer(octets,nom){const iv=crypto.getRandomValues(new Uint8Array(12)), c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(nom)},cle,octets)), r=new Uint8Array(12+c.length);r.set(iv);r.set(c,12);return b64(r)}
  async function ouvrirC(t,nom){const u=un64(t);return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:u.subarray(0,12),additionalData:enc.encode(nom)},cle,u.subarray(12)))}

  /* Mémoire : moteur local sur le PC, IndexedDB sur le téléphone. */
  const poste=async(u,b,t)=>{const r=await fetch(u,{method:'POST',headers:{'Content-Type':t||'application/json'},body:t?b:JSON.stringify(b)});if(!r.ok)throw Error('local '+r.status)};
  const req=r=>new Promise((o,n)=>{r.onsuccess=()=>o(r.result);r.onerror=()=>n(r.error)});
  const magasin=(n,m)=>db.transaction(n,m).objectStore(n);
  async function sauver(l,r){
    if(pc)return poste('/api/ecrire',{objets:l,...(r==null?{}:{rev:r,secret})});
    const t=db.transaction(['objets','divers'],'readwrite'), fin=new Promise((o,n)=>{t.oncomplete=o;t.onerror=t.onabort=()=>n(t.error)});
    for(const {id,...o} of l)t.objectStore('objets').put(o,id); if(r!=null)t.objectStore('divers').put(r,'rev'); await fin;
  }
  async function lireImage(id){if(pc){const r=await fetch('/api/image/'+id);return r.ok?new Uint8Array(await r.arrayBuffer()):null}return await req(magasin('images').get(id))||null}
  async function garderImage(id,u){if(pc)await poste('/api/image/'+id,u,'application/octet-stream');else await req(magasin('images','readwrite').put(u,id));ici.add(id)}
  async function relire(){ // PC : une autre fenêtre a pu écrire
    const r=await (await fetch('/api/objets')).json(); let n=[]; for(const [id,o] of Object.entries(r.objets)){const a=tous.get(id);if(!a||o.m>a.m||o.m===a.m&&(!!o.s<!!a.s||r.liaison.secret!==secret)){if(!a||JSON.stringify(a.d)!==JSON.stringify(o.d))n.push(id);tous.set(id,o)}}
    ici=new Set(r.images); maitre=r.liaison.maitre||''; const s=r.liaison.secret||''; if(s!==secret){secret=s;rev=r.liaison.rev||0;if(s)[jeton,cle]=await cles(s)}else rev=Math.max(rev,r.liaison.rev||0); return n;
  }

  /* Échange avec la base en ligne : on reçoit, puis on envoie. Le plus récent gagne. */
  async function appel(f,b,fin){const c=JSON.stringify(b), r=await fetch(API+'/rest/v1/rpc/'+f,{method:'POST',headers:{apikey:CLE,'Content-Type':'application/json'},body:c,keepalive:!!fin&&c.length<60000,signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('en ligne '+r.status);return r.json()}
  async function recevoir(l,force){const out=[];for(const x of l){const a=tous.get(x.id);if(a&&!force&&x.m<=a.m)continue;if(a&&x.m<a.m)continue;
      let d=null;if(x.d!=null)try{d=JSON.parse(dec.decode(await ouvrirC(x.d,x.id+'|'+x.m)))}catch{console.warn('illisible',x.id);continue}out.push({id:x.id,m:x.m,s:0,d})}
    return out.filter(o=>{const a=tous.get(o.id);return !a||o.m>=a.m})}
  const poser=l=>{for(const {id,...o} of l){tous.set(id,o)}if(l.length)change(l.map(o=>o.id))};
  async function tour(fin){
    for(;;){const r=await appel('coffre_lire',{p_jeton:jeton,p_depuis:rev});if(r.etat!=='ok')return false;const l=await recevoir(r.objets);if(l.length||r.rev!==rev){await sauver(l,r.rev);rev=r.rev;poser(l)}if(!r.suite)break}
    const sales=[...tous].filter(([,o])=>o.s); let plein=false;
    while(sales.length){
      const lot=[];let t=0;while(sales.length&&lot.length<150&&t<2e5){const [id,o]=sales.shift();
        if(o.d?.t==='img'){const u=await lireImage(id);if(!u)continue;const r=await appel('coffre_image_ecrire',{p_jeton:jeton,p_id:id,p_data:await fermer(u,'image|'+id)});if(r==='inconnu')return false;if(r==='plein'){plein=true;continue}}
        const x={id,m:o.m,d:o.d===null?null:await fermer(enc.encode(JSON.stringify(o.d)),id+'|'+o.m)};t+=(x.d||'').length;lot.push([x,o])}
      if(!lot.length)break;
      const r=await appel('coffre_ecrire',{p_jeton:jeton,p_objets:lot.map(x=>x[0])},fin);if(r.etat!=='ok')return false;
      const non=new Set(r.refus.map(x=>x.id)), ok=lot.filter(([x,o])=>!non.has(x.id)&&tous.get(x.id)===o).map(([x,o])=>({id:x.id,m:o.m,s:0,d:o.d})), pris=await recevoir(r.refus,true);
      await sauver([...ok,...pris]); for(const o of ok)if(tous.get(o.id)?.m===o.m)tous.get(o.id).s=0; poser(pris);
    }
    if(pc)for(const [id,o] of tous)if(o.d?.t==='img'&&!ici.has(id))await chercher(id); // le PC garde une copie de toutes les images
    frais=Date.now(); dire(plein?'plein':'ok'); return true;
  }
  async function chercher(id){const t=await appel('coffre_image_lire',{p_jeton:jeton,p_id:id});if(!t)return null;const u=await ouvrirC(t,'image|'+id);await garderImage(id,u);return u}
  async function boucle(fin){
    do{encore=false;try{if(!await tour(fin)){
        if(!pc){await oublier();dire('coupe');return}
        const s=secret;await relire();if(s===secret)await renouveler();encore=true}}
      catch(e){dire(navigator.onLine===false||/fetch|network|abort|timeout|timed/i.test(e.name+e.message)?'attente':'erreur');console.warn(e);return}}while(encore)
  }
  function synchro(fin){if(!secret||!cle)return Promise.resolve();if(encours){encore=true;return encours}return encours=boucle(fin).finally(()=>{encours=null})}
  const bientot=()=>{clearTimeout(minuteur);minuteur=setTimeout(synchro,500)};
  async function renouveler(){const s=url64(crypto.getRandomValues(new Uint8Array(32))),[j]=await cles(s);if(await appel('coffre_changer',{p_maitre:maitre,p_jeton:j})!==true)throw Error('refus');await poste('/api/secret',{secret:s});await relire();for(const o of tous.values())o.s=1}
  async function oublier(){const t=db.transaction(['objets','divers','images'],'readwrite');for(const n of t.objectStoreNames)t.objectStore(n).clear();await new Promise(o=>t.oncomplete=o);tous.clear();secret='';cle=null;rev=0}

  /* Installer l'appli sur le téléphone : bouton du système sur Android, marche à suivre sur iPhone. */
  let invite=null, carte=null, titre='', installee=false;
  addEventListener('beforeinstallprompt',e=>{e.preventDefault();invite=e;if(carte)montrer()}); addEventListener('appinstalled',()=>{invite=null;installee=true;if(!pc)montrer()});
  function montrer(){
    const e=(t,x,c)=>{const k=document.createElement(t);if(x)k.textContent=x;if(c)k.style.cssText=c;return k}, gros='width:100%;min-height:52px;border:0;border-radius:15px;font-weight:600;font-size:17px;margin-top:14px;cursor:pointer;';
    if(!carte){carte=e('dialog',null,'position:fixed;inset:auto 0 0;margin:0 auto;width:100%;max-width:480px;border:0;border-radius:24px 24px 0 0;padding:24px 22px calc(18px + env(safe-area-inset-bottom));text-align:center;background:#fff;color:#1d1b22;box-shadow:0 -10px 50px #0007;font-size:16px;line-height:1.45');carte.id='installer';carte.setAttribute('aria-label',"Installer l'appli");document.body.append(carte)}
    const img=e('img',null,'width:84px;height:84px;border-radius:20px;display:block;margin:0 auto 12px');img.src='icone-192.png';img.alt='';
    const tard=e('button',installee?'Fermer':'Plus tard',gros+'background:none;color:#5d5868;margin-top:4px');tard.onclick=()=>carte.close();
    const h=e('h2',installee?"C'est installé 🎉":`Installe ${titre}`+(/Mobi|Android/.test(ua)||ios?' sur ton téléphone':' sur cet ordinateur'),'margin:0 0 6px;font-size:21px;color:#1d1b22'), dit=t=>e('p',t,'margin:0;color:#5d5868'), pas=l=>{const o=e('ol',null,'text-align:left;margin:12px 0 0;padding-left:24px;color:#1d1b22;font-size:16px');for(const t of l)o.append(e('li',t,'margin:8px 0'));return o};
    if(installee)carte.replaceChildren(img,h,dit(`Ferme le navigateur et ouvre ${titre} avec sa nouvelle icône, comme tes autres applis.`),tard);
    else if(invite){const b=e('button','Installer',gros+'background:#1d1b22;color:#fff');b.onclick=async()=>{const i=invite;invite=null;b.disabled=true;await i.prompt();const c=await i.userChoice;if(c.outcome==='accepted'){b.textContent='Installation…'}else carte.close()};
      carte.replaceChildren(img,h,dit('Elle aura son icône et s’ouvrira toute seule, sans le navigateur.'),b,tard)}
    else if(ios)carte.replaceChildren(img,h,pas(['Touche le bouton Partager de Safari (le carré avec une flèche vers le haut).','Choisis « Sur l’écran d’accueil ».','Laisse « Ouvrir comme app web » activé si tu le vois, puis touche « Ajouter ».']),tard);
    else{const b=e('button','Copier le lien',gros+'background:#1d1b22;color:#fff');b.onclick=async()=>{try{await navigator.clipboard.writeText(SITE+app+'/#'+secret);b.textContent='Lien copié ✓'}catch{b.textContent='Copie impossible'}};
      carte.replaceChildren(img,h,pas(['Dans Chrome, touche le menu ⋮ en haut à droite.','Choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ».']),e('p','Pas de menu ⋮ ? Copie le lien et ouvre-le dans Chrome. Déjà installée ? Ouvre-la avec son icône.','margin:12px 0 0;color:#5d5868;font-size:14px'),b,tard)}
    if(!carte.open)carte.showModal();
  }
  const NOMS={agenda:'Agenda',projets:'Projets',abonnements:'Abonnements',factures:'Factures'};

  return {
    pc,ios,icone,tous,synchro,get etat(){return etat},get relie(){return !!secret},
    get ajour(){return !encours&&Date.now()-frais<9000&&![...tous.values()].some(o=>o.s)}, // vient d'échanger, rien en attente
    rpc:(f,b,fin)=>appel(f,{p_jeton:jeton,...b},fin),
    async ouvrir(nom,surChange,surEtat){
      app=nom;change=surChange;voir=surEtat;
      if(pc){await relire();const suivi=new EventSource('/api/suivi');suivi.onmessage=async()=>{try{const n=await relire();if(n.length)change(n)}catch{}}}
      else{
        const o=indexedDB.open('appli-'+nom,1);o.onupgradeneeded=()=>{for(const n of ['objets','divers','images'])o.result.createObjectStore(n)};db=await req(o);navigator.storage?.persist?.();
        const t=db.transaction(['objets','divers','images']),k=t.objectStore('objets'),[ids,l,s,r,im]=await Promise.all([req(k.getAllKeys()),req(k.getAll()),req(t.objectStore('divers').get('secret')),req(t.objectStore('divers').get('rev')),req(t.objectStore('images').getAllKeys())]);
        const h=location.hash.slice(1);
        if(/^[\w-]{43}$/.test(h)&&h!==s){if(s)await oublier();secret=h;await req(magasin('divers','readwrite').put(h,'secret'))}
        else if(s){secret=s;rev=r||0;ids.forEach((id,i)=>tous.set(id,l[i]));ici=new Set(im);const vieux=im.filter(id=>{const x=tous.get(id);return x&&x.d===null&&x.m<Date.now()-864e5});if(vieux.length){const w=magasin('images','readwrite');for(const id of vieux)w.delete(id)}}
        if(ios&&secret&&!h)history.replaceState(null,'','#'+secret); if(h&&!ios)history.replaceState(null,'',location.pathname); // sur iPhone, l'icône a besoin de l'adresse complète
        if(!ios){const m=document.createElement('link');m.rel='manifest';m.href='app.webmanifest';document.head.append(m)}
        navigator.serviceWorker?.register('sw.js').catch(()=>{}); if(secret)[jeton,cle]=await cles(secret); else dire('coupe'); addEventListener('hashchange',()=>location.reload());
      }
      document.addEventListener('visibilitychange',()=>{clearTimeout(minuteur);synchro(document.hidden)}); addEventListener('online',()=>synchro());
      setInterval(()=>{if(!document.hidden)synchro()},4000); setInterval(()=>{if(document.hidden&&pc)synchro()},60000);
      change([]); synchro();
      titre=NOMS[nom]; if(!pc&&!icone&&secret)setTimeout(()=>{if(!document.querySelector('dialog[open]')&&!installee)montrer()},ios?900:2500); // le temps qu'Android propose son installation
    },
    async mettre(l){ // [{id,d}], d=null pour supprimer
      const m=Date.now(), n=l.map(({id,d})=>({id,m:Math.max(m,(tous.get(id)?.m||0)+1),s:1,d})), avant=n.map(o=>[o.id,tous.get(o.id)]);
      for(const {id,...o} of n)tous.set(id,o);
      try{await sauver(n)}catch(e){avant.forEach(([id,o],i)=>{if(tous.get(id)?.m===n[i].m)o?tous.set(id,o):tous.delete(id)});throw e} bientot();
    },
    async ajouterImage(blob){const id='i'+crypto.randomUUID();await garderImage(id,new Uint8Array(await blob.arrayBuffer()));return id},
    async image(id){if(urls.has(id))return urls.get(id);let u=await lireImage(id);if(!u&&secret)u=await chercher(id);if(!u)return null;const x=URL.createObjectURL(new Blob([u]));urls.set(id,x);return x},
    get lien(){return secret?SITE+app+'/#'+secret:''}, get possible(){return !!maitre},
    async couper(){await synchro();if(etat!=='ok'&&etat!=='plein')throw Error('hors ligne');while(encours)await encours;encours=renouveler().finally(()=>{encours=null});await encours;await synchro()},

    /* QR code (version 5, correction L, 106 caractères au plus) */
    qr(texte){
      const N=37,g=Array.from({length:N},()=>Array(N).fill(null)),data=enc.encode(texte);if(data.length>106)throw Error('trop long');
      const bits=[];const ajoute=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push(v>>i&1)};ajoute(4,4);ajoute(data.length,8);for(const b of data)ajoute(b,8);ajoute(0,Math.min(4,864-bits.length));while(bits.length%8)bits.push(0);
      const o=[];for(let i=0;i<bits.length;i+=8)o.push(parseInt(bits.slice(i,i+8).join(''),2));for(let p=0xec;o.length<108;p^=0xfd)o.push(p);
      const ex=[],lg=[];for(let i=0,x=1;i<255;i++){ex[i]=x;lg[x]=i;x<<=1;if(x>255)x^=285}const mul=(a,b)=>a&&b?ex[(lg[a]+lg[b])%255]:0;
      let gen=[1];for(let i=0;i<26;i++){const n=Array(gen.length+1).fill(0);gen.forEach((c,j)=>{n[j]^=c;n[j+1]^=mul(c,ex[i])});gen=n}
      const r=[...o,...Array(26).fill(0)];for(let i=0;i<108;i++){const k=r[i];if(k)gen.forEach((c,j)=>r[i+j]^=mul(c,k))}const mots=[...o,...r.slice(108)];
      const oeil=(y,x)=>{for(let i=-1;i<8;i++)for(let j=-1;j<8;j++)if(g[y+i]&&x+j>=0&&x+j<N)g[y+i][x+j]=+(i>=0&&i<7&&(j===0||j===6)||j>=0&&j<7&&(i===0||i===6)||i>1&&i<5&&j>1&&j<5)};oeil(0,0);oeil(0,30);oeil(30,0);
      for(let i=-2;i<3;i++)for(let j=-2;j<3;j++)g[30+i][30+j]=+(Math.max(Math.abs(i),Math.abs(j))!==1);for(let i=8;i<29;i++)g[6][i]=g[i][6]=+(i%2===0);
      const f=8;let e=f<<10;for(let i=14;i>=10;i--)if(e>>i&1)e^=0x537<<(i-10);const fo=(f<<10|e)^0x5412,F=i=>fo>>i&1; // correction L, masque 0
      for(let i=0;i<15;i++){if(i<6)g[i][8]=F(i);else if(i<8)g[i+1][8]=F(i);else g[N-15+i][8]=F(i);if(i<8)g[8][N-1-i]=F(i);else if(i<9)g[8][7]=F(i);else g[8][14-i]=F(i)}g[N-8][8]=1;
      let k=0;for(let x=N-1;x>0;x-=2){if(x===6)x--;const haut=((x>6?N-1-x:N-2-x)/2)%2===0;for(let i=0;i<N;i++){const y=haut?N-1-i:i;for(const c of [x,x-1])if(g[y][c]===null){const b=k<1072?mots[k>>3]>>(7-k%8)&1:0;k++;g[y][c]=b^+((y+c)%2===0)}}}
      let d='';g.forEach((l,y)=>l.forEach((v,x)=>{if(v)d+=`M${x+4} ${y+4}h1v1h-1z`}));
      const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 45 45');s.setAttribute('role','img');s.setAttribute('aria-label','QR code à scanner');s.innerHTML='<path fill="#fff" stroke="none" d="M0 0h45v45H0z"/><path fill="#000" stroke="none" shape-rendering="crispEdges" d="'+d+'"/>';return s;
    },

    /* Fenêtre « Sur mon téléphone », la même dans les deux applis */
    panneau(n,titre){
      const e=(t,x,c)=>{const k=document.createElement(t);if(x)k.textContent=x;if(c)k.className=c;return k};
      const TXT={ok:'À jour ✓',attente:'Pas de connexion : tout est gardé ici et partira dès que ça revient.',erreur:"La liaison ne répond pas pour l'instant. Tout est gardé ici, ça réessaie tout seul.",plein:"La place en ligne pour les images est pleine : les nouvelles restent sur cet appareil.",'':'Connexion…',coupe:'Cet appareil n’est plus relié.'};
      const st=e('p',TXT[etat],'l-etat');
      if(!pc){n.replaceChildren(st,e('p',secret?'Relié à ton ordinateur. Ce que tu changes ici change aussi là-bas.':'Ouvre l’appli sur ton ordinateur, « Sur mon téléphone », et scanne le code.'));if(secret&&!icone){const b=e('button','Installer l’appli');b.type='button';b.style.cssText='width:100%;min-height:46px;margin-top:12px;border-radius:12px;font-weight:600;background:#cfadff;color:#1d1b22';b.onclick=()=>{n.closest('dialog')?.close();montrer()};n.append(b)}return}
      if(!maitre||!secret){n.replaceChildren(e('p','La liaison n’est pas installée sur cet ordinateur.'));return}
      const q=e('div',null,'l-qr'),m=e('div',null,'l-btn'),c=e('button','Copier le lien'),x=e('button','Couper l’accès','l-red'),dit=e('p',null,'l-dit');let sur=false;c.type=x.type='button';dit.setAttribute('role','status');q.append(this.qr(this.lien));m.append(c,x);
      c.onclick=async()=>{try{await navigator.clipboard.writeText(this.lien);dit.textContent='Lien copié. Garde-le pour toi : il ouvre ton appli.'}catch{dit.textContent='La copie n’a pas marché, scanne plutôt le code.'}};
      x.onclick=async()=>{if(!sur){sur=true;x.textContent='Oui, couper';dit.textContent='Le téléphone relié sera déconnecté et vidé. Ton ordinateur garde tout, et un nouveau code apparaît.';return}
        x.disabled=true;dit.textContent='Un instant…';try{await this.couper();this.panneau(n,titre);n.querySelector('.l-dit').textContent='C’est coupé. Scanne ce nouveau code pour relier à nouveau.'}catch{dit.textContent='Pas fait : il faut une connexion Internet. Réessaie.';x.disabled=false}};
      const ol=e('ol');for(const t of ['Scanne ce code avec l’appareil photo de ton téléphone.','Ouvre le lien dans Chrome (Android) ou Safari (iPhone).',`Touche « Installer » : ${titre} devient une appli, avec son icône.`])ol.append(e('li',t));
      n.replaceChildren(q,ol,m,dit,st);
    }
  };
})();
