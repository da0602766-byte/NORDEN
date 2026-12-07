const tabKey='norden-tab-session';

export function alternateSession() {
  if(typeof location==='undefined') return false;
  const choice=new URLSearchParams(location.search).get('sessao');
  try {
    if(choice==='outra') sessionStorage.setItem(tabKey,'outra');
    if(choice==='principal') sessionStorage.removeItem(tabKey);
    return sessionStorage.getItem(tabKey)==='outra';
  } catch { return choice==='outra'; }
}

export function accountArea(path=location.pathname) {
  return /^\/(?:gestao|gerencia)(?:\/|$)|^\/conta\/convite\/?$/.test(path)?'equipe':'cliente';
}

export const sessionScope=()=>accountArea()+(alternateSession()?'-outra':'');

export function sessionApi(path) {
  const url=new URL('/api/'+path,location.origin);
  url.searchParams.set('sessao',sessionScope());
  return url.pathname+url.search;
}

export const guestCartKey=()=>alternateSession()?'norden-cart-outra':'norden-cart';
