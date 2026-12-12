// In-browser stand-in for supabase-js, enforcing the same "only your own rows" rules as setup.sql.
(function(){
const LS=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
const SV=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const db=()=>LS("__fdb")||{users:[],docs:{},profiles:{},admins:[],photos:{}};
const put=d=>SV("__fdb",d);
const chans=[];
window.__fakeRemote=(coll,uid,items)=>{const d=db();d.docs[coll+"|"+uid]={coll,uid,items};put(d);chans.filter(c=>c.coll===coll).forEach(c=>c.fn({eventType:"UPDATE",new:{coll,uid,items}}))};
window.__fakeDb=db;
function createClient(url,key){
  let sess=LS("__fsess");const lis=[];
  const emit=(ev)=>lis.forEach(f=>f(ev,sess));
  setTimeout(()=>emit("INITIAL_SESSION"),0);
  const me=()=>sess&&sess.user.id;
  const auth={
    async getSession(){return{data:{session:sess}}},
    onAuthStateChange(f){lis.push(f);return{data:{subscription:{unsubscribe(){}}}}},
    async signUp({email,password,options}){const d=db();if(d.users.find(u=>u.email===email))return{data:{},error:{message:"User already registered"}};
      const u={id:crypto.randomUUID(),email,password,user_metadata:(options&&options.data)||{}};d.users.push(u);put(d);
      sess={user:{id:u.id,email,user_metadata:u.user_metadata}};SV("__fsess",sess);emit("SIGNED_IN");return{data:{session:sess,user:sess.user},error:null}},
    async signInWithPassword({email,password}){const u=db().users.find(u=>u.email===email&&u.password===password);
      if(!u)return{data:{},error:{message:"Invalid login credentials"}};sess={user:{id:u.id,email,user_metadata:u.user_metadata}};SV("__fsess",sess);emit("SIGNED_IN");return{data:{session:sess},error:null}},
    async signOut(){sess=null;localStorage.removeItem("__fsess");emit("SIGNED_OUT");return{error:null}},
    async resetPasswordForEmail(){return{error:null}},
    async updateUser(){return{error:null}}};
  function from(t){
    const q={f:[],r:null,single:false,up:null};
    const b={select(){return b},eq(c,v){q.f.push(r=>r[c]===v);return b},in(c,a){q.f.push(r=>a.includes(r[c]));return b},
      range(a,z){q.r=[a,z];return b},maybeSingle(){q.single=true;return b},upsert(o){q.up=o;return b},
      then(res,rej){return run().then(res,rej)}};
    async function run(){await new Promise(r=>setTimeout(r,5));const d=db();
      if(q.up){const o=q.up;
        if(!me())return{error:{message:"new row violates row-level security policy",code:"42501"}};
        const admin=d.admins.includes(me());
        if(t==="docs"){if(!["rolls","chat","comments","votes","challenges","friends","reports"].includes(o.coll))return{error:{message:"check constraint",code:"23514"}};if(o.uid!==me()&&!admin)return{error:{message:"new row violates row-level security policy",code:"42501"}};
          if(JSON.stringify(o.items).length>=262144)return{error:{message:"check constraint",code:"23514"}};
          d.docs[o.coll+"|"+o.uid]={coll:o.coll,uid:o.uid,items:o.items};put(d);
          if(o.coll!=="reports")setTimeout(()=>chans.filter(c=>c.coll===o.coll).forEach(c=>c.fn({eventType:"UPDATE",new:{...o}})),20);return{error:null}}
        if(t==="profiles"){if(o.id!==me())return{error:{message:"new row violates row-level security policy",code:"42501"}};d.profiles[o.id]={id:o.id,name:o.name};put(d);return{error:null}}}
      let rows=t==="docs"?Object.values(d.docs):t==="profiles"?Object.values(d.profiles):[];
      if(t==="docs")rows=rows.filter(r=>r.coll!=="reports"||r.uid===me()||d.admins.includes(me()));
      rows=rows.filter(r=>q.f.every(f=>f(r)));if(q.r)rows=rows.slice(q.r[0],q.r[1]+1);
      if(q.single)return{data:rows[0]||null,error:null};return{data:rows.map(r=>JSON.parse(JSON.stringify(r))),error:null}}
    return b}
  return{auth,from,
    async rpc(n){return{data:n==="is_admin"&&!!me()&&db().admins.includes(me()),error:null}},
    channel(){const c={on(_,opts,fn){c.coll=opts.filter.replace("coll=eq.","");c.fn=fn;return c},subscribe(cb){chans.push(c);setTimeout(()=>cb&&cb("SUBSCRIBED"),10);return c}};return c},
    storage:{from(){return{
      async upload(id,blob,o){if(!me())return{error:{message:"new row violates row-level security policy"}};if(blob.size>5242880)return{error:{message:"The object exceeded the maximum allowed size"}};
        const d=db();d.photos[id]={name:id,id:"x"+id,owner:me(),created_at:new Date(Date.now()-(window.__photoAge||0)).toISOString(),metadata:{size:blob.size,mimetype:o.contentType}};put(d);return{data:{path:id},error:null}},
      async remove(ids){const d=db();const out=[];ids.forEach(i=>{const p=d.photos[i];if(p&&(p.owner===me()||d.admins.includes(me()))){delete d.photos[i];out.push(p)}});put(d);return{data:out,error:null}},
      async list(_,o){const all=Object.values(db().photos);return{data:all.slice(o.offset,o.offset+o.limit),error:null}}}}}}}
window.supabase={createClient};
})();
