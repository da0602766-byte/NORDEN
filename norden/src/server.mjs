import http from 'node:http';
import { existsSync,mkdirSync,readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { fail,local,now,openDatabase,parse } from './core.mjs';
import { identity,identityActions,ownSafety,session,staff } from './identity.mjs';
import { catalogActions,publicCatalog } from './catalog.mjs';
import { galleryActions,galleryChunkSize,streamGallery } from './gallery.mjs';
import { agendaActions,availability,flowView,listBookings } from './agenda.mjs';
import { bookingDetails,careActions,journey,readMedia } from './care.mjs';
import { addresses,cart,orderDetails,orders,storeActions } from './store.mjs';

const actions=Object.freeze(Object.assign(Object.create(null),identityActions,catalogActions,agendaActions,careActions,storeActions,galleryActions));
const publicRoot=fileURLToPath(new URL('../public',import.meta.url));
const mimes={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'};
const secureHeaders={
  'Content-Security-Policy':"default-src 'self'; img-src 'self' data: https:; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'SAMEORIGIN',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
};
function reply(response,body,status=200,type='application/json; charset=utf-8',extra={}) {
  response.writeHead(status,{...secureHeaders,'Content-Type':type,'Cache-Control':'no-store',...extra});
  response.end(type.startsWith('application/json')?JSON.stringify(body):body);
}
const sessionCookies={cliente:'norden_cliente',equipe:'norden_equipe','cliente-outra':'norden_cliente_outra','equipe-outra':'norden_equipe_outra'};
function cookie(header,name) {
  const match=new RegExp('(?:^|;\\s*)'+name+'=([a-z0-9_-]{40,100})(?:;|$)','i').exec(header??'');
  return match?.[1]??'';
}
function setSession(name,raw,secure) {
  return name+'='+raw+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+(raw?'1209600':'0')+(secure?'; Secure':'');
}
async function requestSession(db,header,scope) {
  if(!scope) {
    const raw=cookie(header,'norden');
    return {name:'norden',raw,user:await session(db,raw)};
  }
  if(!Object.hasOwn(sessionCookies,scope)) fail('Sessão inválida.');
  const name=sessionCookies[scope];
  const accepts=user=>user&&(scope.startsWith('cliente')?user.role==='cliente':['gestor','profissional'].includes(user.role));
  const scoped=cookie(header,name);
  const old=scope.endsWith('-outra')?'':cookie(header,'norden');
  const oldUser=await session(db,old);
  const compatibleLegacy=accepts(oldUser)?old:'';
  const raw=scoped||compatibleLegacy;
  const user=scoped?await session(db,scoped):compatibleLegacy?oldUser:null;
  return {name,raw:accepts(user)?raw:'',user:accepts(user)?user:null,legacy:compatibleLegacy};
}
async function bodyOf(request,max=40_000) {
  const chunks=[];
  let size=0;
  for await(const chunk of request) {
    size+=chunk.length;
    if(size>max) fail('Arquivo ou formulário acima do limite.',413);
    chunks.push(chunk);
  }
  try {
    const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(!body||Array.isArray(body)||typeof body!=='object') throw new Error();
    return body;
  } catch {
    fail('Formulário inválido.');
  }
}
function notificationInfo({dedupe,...record}) {
  const [kind,event,detail]=(dedupe??'').split(':');
  const urgent=['system','payment','stock','cancel','move'].includes(kind)||
    (kind==='flow'&&!detail)||(kind==='order'&&event==='CANCELADO')||(kind==='booking'&&/cancel|remarc/i.test(event??''));
  return {...record,kind,urgent};
}
async function boot(db,user,view,production,scoped) {
  const today=local(now()).date;
  if(view==='entry'&&!user) return {user:null,today,entryOnly:true,catalog:{info:{}}};
  const settings=production?Promise.resolve(db.settings()).then(value=>({...value,payment:'presencial'})):db.settings();
  if(view==='storefront') {
    const [catalog,basket]=await Promise.all([publicCatalog(db,false,true,settings),user?.role==='cliente'?cart(db,user):undefined]);
    return {user:user?{role:user.role,...(scoped?{id:user.id}:{})}:null,today,catalog,cart:basket};
  }
  const data={user:identity(user),today};
  if(!user) return {...data,catalog:await publicCatalog(db,false,false,settings)};
  const full=user.role==='gestor';
  const flow=flowView(db,user);
  const fields={
    catalog:publicCatalog(db,full,false,settings),
    bookings:listBookings(db,user),
    flow,
    notifications:flow.then(()=>db.all('SELECT id,title,href,created,read_at,dedupe FROM notifications WHERE account_id=? ORDER BY created DESC,rowid DESC LIMIT 150',user.id))
      .then(rows=>rows.map(notificationInfo))
  };
  if(user.role==='cliente') Object.assign(fields,{
    journey:journey(db,user),cart:cart(db,user),orders:orders(db,user),addresses:addresses(db,user),
    safety:ownSafety(db,user),privacy:db.all('SELECT id,kind,state,created FROM privacy_requests WHERE client_id=? ORDER BY created DESC',user.id)
  });
  else {
    staff(user);
    if(!full) fields.clients=db.all(`SELECT DISTINCT a.id,a.name,a.phone
      FROM accounts a JOIN bookings b ON b.client_id=a.id WHERE b.professional_id=? AND a.active=1 ORDER BY a.name LIMIT 500`,user.professional_id||'-');
    else Object.assign(fields,{
      settings,orders:orders(db,user),
      clients:db.all("SELECT id,name,email,phone,preference FROM accounts WHERE role='cliente' AND active=1 ORDER BY name LIMIT 500"),
      hours:db.all('SELECT * FROM hours ORDER BY day,starts'),
      blocks:db.all('SELECT * FROM blocks WHERE ends>? ORDER BY starts LIMIT 300',now()),
      movements:db.all('SELECT m.*,p.name AS product_name,a.name AS actor_name FROM movements m JOIN products p ON p.id=m.product_id LEFT JOIN accounts a ON a.id=m.actor ORDER BY m.at DESC,m.rowid DESC LIMIT 300'),
      templates:Promise.resolve(db.all('SELECT * FROM templates ORDER BY updated DESC,rowid DESC LIMIT 250'))
        .then(rows=>rows.map(row=>({...row,sections:parse(row.sections)}))),
      audits:db.all('SELECT g.*,a.name AS actor_name FROM audits g LEFT JOIN accounts a ON a.id=g.actor ORDER BY g.at DESC,g.rowid DESC LIMIT 300'),
      privacy:db.all('SELECT p.*,a.name AS client_name FROM privacy_requests p JOIN accounts a ON a.id=p.client_id ORDER BY p.created DESC LIMIT 250'),
      reviews:db.all("SELECT r.*,b.service_name FROM reviews r JOIN bookings b ON b.id=r.booking_id WHERE r.publish_ok=1 ORDER BY r.updated DESC LIMIT 150")
    });
  }
  const values=await Promise.all(Object.values(fields));
  return {...data,...Object.fromEntries(Object.keys(fields).map((key,index)=>[key,values[index]]))};
}
export function createHandler({db,secure=false,outbox,deliver,production=false,liveRoot}={}) {
  const attempts=new Map();
  const handle=async(req,res)=>{
    try {
      const url=new URL(req.url,'http://localhost');
      const routed=url.pathname==='/api/norden'?url.searchParams.get('__norden_path'):'';
      const path=routed?'/api/'+routed:url.pathname;
      url.searchParams.delete('__norden_path');
      const scope=url.searchParams.get('sessao')??'';
      url.searchParams.delete('sessao');
      if(req.method==='POST' && path.startsWith('/api/action/')) {
        const mime=(req.headers['content-type']??'').split(';',1)[0].trim().toLowerCase();
        const protocol=secure?'https:':'http:';
        const expected=URL.parse(protocol+'//'+req.headers.host)?.origin;
        const {origin}=req.headers;
        if(req.headers['x-norden-request']!=='1'||mime!=='application/json'||
          (origin!==undefined&&origin!==expected)||
          ![undefined,'same-origin','none'].includes(req.headers['sec-fetch-site'])) fail('Origem da solicitação inválida.',403);
        const name=path.slice('/api/action/'.length);
        if(!Object.hasOwn(actions,name)) fail('Ação indisponível.',404);
        if(['login','register','recover','reset','redeem','resend'].includes(name)) {
          const ip=production?(req.headers['x-vercel-forwarded-for']?.split(',')[0]?.trim()||req.socket.remoteAddress):req.socket.remoteAddress;
          const key=(ip ?? '')+':'+name;
          if(db.authAttempt) {
            if(await db.authAttempt(key)>18) fail('Muitas tentativas. Aguarde alguns minutos.',429);
          } else {
            const time=now();
            if(attempts.size>1000) for(const [k,v] of attempts) if(v.expiry<=time) attempts.delete(k);
            const previous=attempts.get(key);
            const bucket=previous?.expiry>time?previous:{count:0,expiry:time+15*60_000};
            if(++bucket.count>18) fail('Muitas tentativas. Aguarde alguns minutos.',429);
            attempts.set(key,bucket);
          }
        }
        const current=await requestSession(db,req.headers.cookie,scope);
        if(['galleryStart','galleryPart','galleryCancel','gallery','galleryRemove'].includes(name)&&current.user?.role!=='gestor') fail('Acesso reservado à gestão.',current.user?403:401);
        const limit=name==='galleryPart'?Math.ceil(galleryChunkSize/3)*4+1000:name==='photo'?2_810_000:40_000;
        const data=await bodyOf(req,limit);
        const expectedAccount=req.headers['x-norden-account'];
        if(expectedAccount!==undefined&&current.user?.id!==expectedAccount) fail('A sessão desta aba mudou. Entre novamente.',401);
        if(scope) {
          const clientScope=scope.startsWith('cliente');
          if(name==='login') data.area=clientScope?'cliente':'gerencia';
          if((name==='register'&&!clientScope)||(name==='redeem'&&clientScope)) fail('Use a área correspondente a esta conta.',403);
        }
        const result=await actions[name](db,data,current.user,{raw:current.raw,outbox,deliver,production});
        if(Object.hasOwn(result,'cookie')) {
          const cookies=[setSession(current.name,result.cookie,secure)];
          if(current.legacy) cookies.push(setSession('norden','',secure));
          return reply(res,result.data,200,undefined,{'Set-Cookie':cookies});
        }
        return reply(res,result);
      }
      if(req.method==='GET' && path.startsWith('/api/')) {
        if(path.startsWith('/api/galeria/')) return await streamGallery(db,path.slice('/api/galeria/'.length),res,secureHeaders);
        const {user}=await requestSession(db,req.headers.cookie,scope);
        if(path==='/api/boot') return reply(res,{...await boot(db,user,url.searchParams.get('view'),production,Boolean(scope)),production,accountEmailEnabled:Boolean(outbox||deliver)});
        if(path==='/api/disponibilidade') return reply(res,await availability(db,Object.fromEntries(url.searchParams),user));
        const [, , resource, ref, extra]=path.split('/');
        if(!ref||extra) fail('Registro indisponível.',404);
        if(resource==='reserva') return reply(res,await bookingDetails(db,ref,user));
        if(resource==='pedido') return reply(res,await orderDetails(db,ref,user));
        if(resource==='foto') {
          const media=await readMedia(db,ref,user);
          return reply(res,Buffer.from(media.content),200,media.mime);
        }
        fail('Recurso indisponível.',404);
      }
      if(!['GET','HEAD'].includes(req.method)) fail('Método indisponível.',405);
      const file=liveRoot&&['/','/loja','/loja/'].includes(path)?'vitrine/live.html':path==='/'?'index.html':path.slice(1);
      const liveAsset=liveRoot&&/^vitrine\/(?:assets\/(?:images\/)?)?[\w.-]+$/.test(file);
      if(liveAsset||/^(assets\/[\w.-]+|[\w.-]+\.(mjs|css|html))$/.test(file)) {
        const ext=file.slice(file.lastIndexOf('.'));
        if(mimes[ext]) {
          try {
            const content=readFileSync(resolve(liveRoot||publicRoot,file));
            const cache=/^vitrine\/assets\/[^/]+$/.test(file)?'public, max-age=31536000, immutable':
              /^(?:vitrine\/)?assets\//.test(file)?'public, max-age=300':null;
            return reply(res,req.method==='HEAD'?null:content,200,mimes[ext],cache?{'Cache-Control':cache}:{});
          } catch (error) {
            if(error.code!=='ENOENT') throw error;
            fail('Arquivo indisponível.',404);
          }
        }
      }
      const privatePage=/^\/(usuario|gerencia|app|gestao|conta|login|cadastro|recuperar-senha)(?:\/|$)/.test(path);
      return reply(res,req.method==='HEAD'?null:readFileSync(resolve(liveRoot||publicRoot,'index.html')),200,mimes['.html'],
        privatePage?{'X-Robots-Tag':'noindex'}:{});
    } catch (error) {
      if(res.headersSent) return res.end();
      const conflict=error.code==='23P01'||error.message.includes('Agenda indisponível');
      if(error.code==='23P01') error.message='Este horário acabou de ficar indisponível. Escolha outro.';
      const status=error.status || (conflict?409:500);
      if(status===500) console.error('Erro interno NORDEN',error.code || error.name);
      reply(res,{error:status===500?'Ocorreu uma falha interna. Tente novamente.':error.message},status);
    }
  };
  return (req,res)=>db.serialize&&req.url.startsWith('/api/')?db.serialize(()=>handle(req,res)):handle(req,res);
}
export function createServer(options) { return http.createServer(createHandler(options)); }
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  if(process.env.NODE_ENV==='production') throw new Error('Esta entrega está configurada para avaliação e homologação isoladas.');
  const livePreview=process.argv.includes('--live-preview');
  const liveRoot=livePreview?fileURLToPath(new URL('../dist/public',import.meta.url)):undefined;
  if(liveRoot&&!existsSync(resolve(liveRoot,'vitrine/live.html'))) {
    throw new Error('Gere os builds de norden e preview antes de iniciar com --live-preview.');
  }
  const folder=resolve(process.env.NORDEN_DATA || 'data');
  mkdirSync(folder,{recursive:true,mode:0o700});
  const db=openDatabase(resolve(folder,'norden.sqlite'),{secret:process.env.NORDEN_SAFETY_KEY});
  const host=livePreview?'127.0.0.1':process.env.HOST||'127.0.0.1';
  const port=Number(process.env.PORT || 4173);
  const server=createServer({db,secure:process.env.NORDEN_SECURE_COOKIE==='1',outbox:resolve(folder,'outbox'),production:livePreview,liveRoot});
  server.listen(port,host,()=>console.log('NORDEN disponível em http://'+host+':'+port));
}
