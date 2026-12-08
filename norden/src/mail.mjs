import nodemailer from 'nodemailer';

export function mailDelivery(env,request=fetch) {
  if((!env.NORDEN_SMTP_URL&&!env.NORDEN_RESEND_API_KEY)||!env.NORDEN_MAIL_FROM||!env.NORDEN_SITE_URL) return undefined;
  const origin=new URL(env.NORDEN_SITE_URL);
  if(origin.protocol!=='https:'||origin.username||origin.password) throw new Error('Use HTTPS para NORDEN_SITE_URL.');
  const message=({email,purpose,path})=>{
    const subject=purpose==='redefinir'?'Redefina sua senha no NORDEN':'Confirme seu e-mail no NORDEN';
    const link=new URL(path,origin);
    if(link.origin!==origin.origin) throw new Error('Link de conta inválido.');
    return {from:env.NORDEN_MAIL_FROM,to:email,subject,
      text:`${subject}\n\n${link.href}\n\nSe você não solicitou este link, ignore a mensagem.`};
  };
  if(env.NORDEN_RESEND_API_KEY) return async input=>{
    const payload=message(input);
    const response=await request('https://api.resend.com/emails',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Bearer '+env.NORDEN_RESEND_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({...payload,to:[payload.to]})
    });
    if(!response.ok) throw new Error('O serviço de e-mail recusou o envio.');
  };
  const smtp=new URL(env.NORDEN_SMTP_URL);
  if(!['smtp:','smtps:'].includes(smtp.protocol)) throw new Error('Use smtp ou smtps em NORDEN_SMTP_URL.');
  const secure=smtp.protocol==='smtps:';
  const transport=nodemailer.createTransport({host:smtp.hostname,port:Number(smtp.port||(secure?465:587)),secure,requireTLS:!secure,
    auth:{user:decodeURIComponent(smtp.username),pass:decodeURIComponent(smtp.password)},connectionTimeout:8000,socketTimeout:10000});
  return input=>transport.sendMail(message(input));
}
