
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { audit, day, fail, id, integer, now, selection, str } from './core.mjs';
import { manager } from './identity.mjs';

export const galleryChunkSize=2_000_000;
export const galleryMaxSize=50_000_000;
const mimeTypes=['image/jpeg','image/png','image/webp'];
const uploadId=value=>{
  if(typeof value!=='string'||!(/^[a-f0-9]{24}$/).test(value)) fail('Imagem indisponível.',404);
  return value;
};

function checkImage(bytes,mime,size) {
  const valid=mime==='image/jpeg'?bytes.subarray(0,3).equals(Buffer.from([255,216,255])):
    mime==='image/png'?bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&
      bytes.readUInt32BE(8)===13&&bytes.toString('ascii',12,16)==='IHDR'&&bytes.readUInt32BE(16)>0&&bytes.readUInt32BE(20)>0:
    bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'&&bytes.readUInt32LE(4)+8===size;
  if(!valid) fail('Selecione um arquivo JPEG, PNG ou WebP válido.');
}

export const galleryActions={
  async galleryStart(db,body,user) {
    manager(user);
    const ref=id(), size=integer(body.size,'tamanho da imagem',16,galleryMaxSize),mime=selection(body.mime,mimeTypes,'formato');
    return db.tx(async()=>{
      await db.run('DELETE FROM gallery_uploads WHERE gallery_id IS NULL AND created<?',now()-day);
      const {count}=await db.get('SELECT COUNT(*) AS count FROM gallery_uploads WHERE owner=? AND gallery_id IS NULL',user.id);
      if(count>=4) fail('Já há envios em andamento. Aguarde ou tente novamente mais tarde.',429);
      await db.run('INSERT INTO gallery_uploads(id,owner,mime,byte_count,created) VALUES(?,?,?,?,?)',ref,user.id,mime,size,now());
      return {id:ref};
    });
  },
  async galleryPart(db,body,user) {
    manager(user);
    const ref=uploadId(body.id), index=integer(body.index,'parte da imagem',0,24);
    const encoded=str(body.data,'parte da imagem',Math.ceil(galleryChunkSize/3)*4,4);
    if(!/^[\w+/]+={0,2}$/.test(encoded)) fail('Parte da imagem inválida.');
    const bytes=Buffer.from(encoded,'base64');
    if(bytes.toString('base64')!==encoded) fail('Parte da imagem inválida.');
    return db.tx(async()=>{
      const upload=await db.get('SELECT * FROM gallery_uploads WHERE id=? AND owner=? AND gallery_id IS NULL AND created>=?',ref,user.id,now()-day);
      if(!upload) fail('O envio expirou. Selecione o arquivo novamente.',404);
      if(index<upload.next_part) {
        const old=await db.get('SELECT content FROM gallery_upload_parts WHERE upload_id=? AND part_no=?',ref,index);
        if(old&&bytes.equals(Buffer.from(old.content))) return {received:upload.received};
      }
      const expected=Math.min(galleryChunkSize,upload.byte_count-upload.received);
      if(index!==upload.next_part||!expected||bytes.length!==expected) fail('A ordem ou o tamanho da imagem mudou. Tente enviar novamente.',409);
      if(index===0) checkImage(bytes,upload.mime,upload.byte_count);
      if(upload.received+bytes.length===upload.byte_count&&upload.mime==='image/png'&&
        !bytes.subarray(-8).equals(Buffer.from([73,69,78,68,174,66,96,130]))&&bytes.length>=8) fail('O arquivo PNG está incompleto.');
      await db.run('INSERT INTO gallery_upload_parts(upload_id,part_no,content) VALUES(?,?,?)',ref,index,bytes);
      await db.run('UPDATE gallery_uploads SET received=received+?,next_part=next_part+1 WHERE id=?',bytes.length,ref);
      return {received:upload.received+bytes.length};
    });
  },
  async galleryCancel(db,body,user) {
    manager(user);
    await db.tx(()=>db.run('DELETE FROM gallery_uploads WHERE id=? AND owner=? AND gallery_id IS NULL',uploadId(body.id),user.id));
    return {ok:true};
  },
  async gallery(db,body,user) {
    manager(user);
    const requested=str(body.id,'imagem',80),title=str(body.title,'título',120,2);
    const authorized=Number(body.authorized===true),active=Number(body.active===true);
    if(active&&!authorized) fail('Confirme a autorização antes de exibir a imagem.');
    return db.tx(async()=>{
      const existing=requested?await db.get('SELECT id,image FROM gallery WHERE id=?',requested):null;
      if(requested&&!existing) fail('Imagem indisponível.',404);
      if(!body.uploadId&&!existing) fail('Selecione uma imagem no dispositivo.');
      const next=body.uploadId?await db.get('SELECT * FROM gallery_uploads WHERE id=? AND owner=?',uploadId(body.uploadId),user.id):null;
      if(body.uploadId&&(!next||next.received!==next.byte_count||(!next.gallery_id&&next.created<now()-day))) fail('O envio da imagem ainda não foi concluído.',409);
      if(next?.gallery_id&&(!requested||next.gallery_id===requested)) return {id:next.gallery_id};
      if(next?.gallery_id) fail('Este arquivo já está vinculado a outra imagem.',409);
      const ref=requested||id(),image=next?'/api/galeria/'+next.id:existing.image;
      await db.run('INSERT INTO gallery(id,title,image,authorized,active) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,image=excluded.image,authorized=excluded.authorized,active=excluded.active',ref,title,image,authorized,active);
      if(next) {
        await db.run('DELETE FROM gallery_uploads WHERE gallery_id=?',ref);
        await db.run('UPDATE gallery_uploads SET gallery_id=? WHERE id=?',ref,next.id);
      }
      await audit(db,user.id,'GALERIA_ATUALIZADA','galeria',ref);
      return {id:ref};
    });
  },
  async galleryRemove(db,body,user) {
    manager(user);
    const ref=str(body.id,'imagem',80,1);
    return db.tx(async()=>{
      const deleted=await db.run('DELETE FROM gallery WHERE id=?',ref);
      if(!deleted.changes) fail('Imagem indisponível.',404);
      await audit(db,user.id,'GALERIA_REMOVIDA','galeria',ref);
      return {ok:true};
    });
  }
};

export async function streamGallery(db,ref,res,headers) {
  const upload=await db.get('SELECT u.mime,u.next_part FROM gallery_uploads u JOIN gallery g ON g.id=u.gallery_id WHERE u.id=? AND g.authorized=1 AND g.active=1 AND u.received=u.byte_count',uploadId(ref));
  if(!upload) fail('Imagem indisponível.',404);
  async function* parts() {
    for(let index=0;index<upload.next_part;index++) {
      const part=await db.get('SELECT content FROM gallery_upload_parts WHERE upload_id=? AND part_no=?',ref,index);
      if(!part) throw new Error('Imagem alterada durante a leitura.');
      yield Buffer.from(part.content);
    }
  }
  res.writeHead(200,{...headers,'Content-Type':upload.mime,'Cache-Control':'no-store'});
  await pipeline(Readable.from(parts()),res);
}
