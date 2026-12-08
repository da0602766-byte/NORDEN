import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Bell, BookOpen, CalendarDays, Clock, History, Home, Menu, Moon, Package, Scissors, ShoppingBag, Sparkles, Sun, UserRound, X } from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { LiveHome, servicePhoto } from './views/LiveHome';
import type { StorefrontProduct, ServiceItem } from './types';
import { guestCartKey, sessionApi } from '../../norden/public/session.mjs';
import './index.css';
import '../../norden/public/assets/norden-experience.css';

const StoreContent = lazy(() => import('./views/StoreView').then(({ StoreContent }) => ({ default: StoreContent })));

type Catalog = {
  services: { id: string; name: string; category: string; description: string; price: number; duration: number; padding: number; active: number }[];
  products: { id: string; sku: string; name: string; brand: string; category: string; size: string; price: number; promo: number | null; description: string; usage: string; ingredients: string; image: string; available: number; active: number }[];
  professionals: { id: string; name: string; specialty: string; description: string; image: string; active: number }[];
  serviceProducts: { service_id: string; product_id: string }[];
  compatibility: { service_id: string; professional_id: string }[];
};
type Cart = { items: { id: string; quantity: number }[] };
type Boot = { user: { id: string; role: 'cliente' | 'profissional' | 'gestor' } | null; catalog: Catalog; cart?: Cart };

const isStore = location.pathname.replace(/\/$/, '') === '/loja';
const themeKey = 'norden_theme';
const navigation = [
  ['/', 'Início', Home], ['/usuario/agendar', 'Reservar', CalendarDays], ['/usuario/agendamentos', 'Agenda', Clock],
  ['/loja', 'Loja', ShoppingBag], ['/usuario/jornada', 'Journey', History], ['/usuario/cuidados', 'Care', BookOpen],
  ['/usuario/realocacoes', 'Flow', Sparkles], ['/usuario/pedidos', 'Pedidos', Package], ['/usuario/perfil', 'Perfil', UserRound],
] as const;

function Brand() {
  return <a className="experience-brand" href="/" aria-label="NORDEN, página inicial">
    <img src="/assets/norden-emblem.svg" alt="" width="36" height="40" /><span>NORDEN<small>Salão masculino</small></span>
  </a>;
}

function navigationLinks(items: ReadonlyArray<(typeof navigation)[number]>) {
  return items.map(([href, label, Icon]) => <a key={href} href={href} aria-current={location.pathname.replace(/\/$/, '') === href.replace(/\/$/, '') ? 'page' : undefined}>
    <Icon size={21} aria-hidden="true" /><span>{label}</span>
  </a>);
}

async function api<T>(path: string, body?: object, account?: string): Promise<T> {
  const signal = AbortSignal.timeout(12000);
  const response = await fetch(sessionApi(path), body ? {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'X-Norden-Request': '1', ...(account ? { 'X-Norden-Account': account } : {}) },
    body: JSON.stringify(body),
  } : { cache: 'no-store', signal });
  const data = await response.json().catch(() => null);
  if (!data) throw Object.assign(new Error('Não foi possível acessar a NORDEN.'), { status: response.status });
  if (!response.ok) throw Object.assign(new Error(data.error || 'Não foi possível acessar a NORDEN.'), { status: response.status });
  return data;
}

function guestCart(): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(guestCartKey()) ?? '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
      return Object.fromEntries(Object.entries(saved).filter(([, qty]) => Number.isInteger(qty) && qty > 0 && qty <= 99));
    }
  } catch { /* An invalid saved cart is treated as empty. */ }
  return {};
}

function storefront(catalog?: Catalog) {
  if (!catalog) return { services: [], products: [], professionals: [], canBook: false };
  const services: ServiceItem[] = catalog.services.filter((item) => item.active).map((item) => ({
    ...item, slug: item.id, active: true, priceCents: item.price, durationMin: item.duration,
    bufferMin: item.padding, careTemplateId: '',
    image: servicePhoto(item.category),
    compatibleProductIds: catalog.serviceProducts.filter((link) => link.service_id === item.id).map((link) => link.product_id),
  }));
  const products: StorefrontProduct[] = catalog.products.filter((item) => item.active).map((item, index) => ({
    ...item, slug: item.id, active: true, volume: item.size, priceCents: item.price, promoPriceCents: item.promo ?? undefined,
    shortDescription: item.description, usageInstructions: item.usage,
    compatibleServiceIds: catalog.serviceProducts.filter((link) => link.product_id === item.id).map((link) => link.service_id),
    availableStock: item.available, featured: index < 4,
  }));
  const canBook = catalog.compatibility.some(({ service_id, professional_id }) =>
    services.some((service) => service.id === service_id) && catalog.professionals.some((professional) => professional.active && professional.id === professional_id));
  return { services, products, professionals: catalog.professionals.filter((person) => person.active), canBook };
}

function startBookingWithService(serviceId?: string | null, professionalId?: string | null) {
  const query = new URLSearchParams();
  if (serviceId) query.set('servico', serviceId);
  if (professionalId) query.set('profissional', professionalId);
  location.assign('/usuario/agendar' + (query.size ? '?' + query.toString() : ''));
}

function LiveApp() {
  const [boot, setBoot] = useState<Boot>();
  const [loadError, setLoadError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [cart, setCart] = useState(guestCart);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const menu = useRef<HTMLDialogElement>(null);
  const adding = useRef(false);
  const noticeTimer = useRef<number | undefined>(undefined);
  const data = useMemo(() => storefront(boot?.catalog), [boot?.catalog]);
  const cartCount = Object.values(cart).reduce((total, qty) => total + qty, 0);

  useEffect(() => {
    let current = true;
    api<Boot>('boot?view=storefront').then((result) => {
      if (!current) return;
      setCart(result.cart ? Object.fromEntries(result.cart.items.map(({ id, quantity }) => [id, quantity])) : guestCart());
      setBoot(result);
    }).catch(() => { if (current) setLoadError(true); });
    return () => { current = false; };
  }, [refresh]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem(themeKey, dark ? 'dark' : 'light'); } catch { /* Theme still applies. */ }
  }, [dark]);

  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);

  useEffect(() => {
    if (!isStore && location.hash === '#linha-do-tempo') document.getElementById('linha-do-tempo')?.scrollIntoView();
  }, []);

  function notify(message: string) {
    setNotice(message);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 4500);
  }

  async function addToCart(id: string, quantity = 1) {
    if (!boot || adding.current) return false;
    notify('');
    if (boot.user && boot.user.role !== 'cliente') {
      notify('Entre com uma conta de cliente para comprar.');
      return false;
    }
    adding.current = true;
    setAddingId(id);
    try {
      if (boot.user) {
        const updated = await api<Cart>('action/cartItem', { productId: id, delta: quantity }, boot.user.id);
        setCart(Object.fromEntries(updated.items.map((item) => [item.id, item.quantity])));
      } else {
        const stored = guestCart();
        const nextQuantity = (Object.hasOwn(stored, id) ? stored[id] : 0) + quantity;
        const product = data.products.find((item) => item.id === id);
        const available = product && 'availableStock' in product ? product.availableStock : 0;
        if (nextQuantity > Math.min(available, 99)) throw new Error('Quantidade indisponível em estoque.');
        const updated = { ...stored, [id]: nextQuantity };
        try { localStorage.setItem(guestCartKey(), JSON.stringify(updated)); }
        catch { throw new Error('A sacola de visitante precisa de armazenamento. Entre na sua conta para comprar.'); }
        setCart(updated);
      }
      notify('Produto adicionado à sacola.');
      return true;
    } catch (error) {
      if (error instanceof Error && 'status' in error && [401, 404, 409].includes(Number(error.status))) {
        setRefresh((current) => current + 1);
      }
      notify(error instanceof Error && 'status' in error ? error.message :
        (error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError')) ? 'Falha de conexão. Confira a sacola antes de tentar novamente.' :
        error instanceof Error ? error.message : 'Não foi possível adicionar o produto.');
      return false;
    } finally {
      adding.current = false;
      setAddingId(null);
    }
  }

  const staff = boot?.user && boot.user.role !== 'cliente';
  const accountPath = staff ? '/gerencia' : '/usuario';
  const account = <a className="experience-secondary" href={boot?.user ? accountPath : '/usuario/entrar'}><UserRound size={18} aria-hidden="true" />{boot?.user ? 'Minha área' : 'Entrar'}</a>;
  const setCartOpen = (open: boolean) => { if (open) location.assign('/usuario/carrinho'); };
  return (
    <MotionConfig reducedMotion="user">
      <a href="#conteudo" className="sr-only focus:not-sr-only">Ir para o conteúdo</a>
      <div className="experience-shell">
        <aside className="experience-sidebar">
          <Brand />
          <div><p className="experience-eyebrow">Sua experiência</p><nav className="experience-nav" aria-label="Navegação principal">{navigationLinks(navigation)}</nav></div>
          <div className="experience-sidefoot">{account}<a className="experience-link" href="/gerencia">Acesso da equipe</a></div>
        </aside>
        <div className="experience-body">
          <header className="experience-top">
            <Brand /><span className="experience-top-label">Seu espaço NORDEN</span>
            <div className="experience-top-actions">
              <button type="button" className="experience-icon" onClick={() => setDark(!dark)} aria-label={dark ? 'Ativar modo claro' : 'Ativar modo escuro'}>{dark ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}</button>
              <a href={accountPath + '/notificacoes'} className="experience-icon experience-notifications" aria-label="Notificações"><Bell size={20} aria-hidden="true" /></a>
              <a href="/usuario/carrinho" className="experience-icon" aria-label={`Sacola, ${cartCount} ${cartCount === 1 ? 'item' : 'itens'}`}><ShoppingBag size={20} aria-hidden="true" />{cartCount > 0 && <b>{cartCount}</b>}</a>
              <a href={accountPath} className="experience-icon experience-avatar" aria-label="Minha conta"><UserRound size={20} aria-hidden="true" /></a>
            </div>
          </header>
          <main id="conteudo" tabIndex={-1} className="experience-content">
            {!boot && (loadError ? <div className="experience-load-error" role="alert">
              Não foi possível carregar o catálogo. <button type="button" className="experience-link" onClick={() => { setLoadError(false); setRefresh((value) => value + 1); }}>Tentar novamente</button>
            </div> : <p className="sr-only" role="status">Carregando catálogo…</p>)}
            <Suspense fallback={<p role="status">Carregando loja…</p>}>
              {isStore ? <StoreContent {...data} keepFiltersInUrl cartNotice={notice} loading={!boot} {...{ addToCart, addingId, cartCount, setCartOpen, startBookingWithService }} /> :
                <LiveHome {...data} loaded={Boolean(boot)} />}
            </Suspense>
            <footer className="experience-footer"><a href="/contato">Informações do salão</a><a href="/galeria">Galeria</a><a href="/privacidade">Privacidade</a><a href="/termos">Termos</a></footer>
          </main>
        </div>
      </div>
      <nav className="experience-tabs" aria-label="Acesso rápido">
        {navigationLinks(navigation.slice(0, 4))}
        <button type="button" aria-haspopup="dialog" aria-controls="norden-mobile-menu" onClick={() => menu.current?.showModal()}><Menu size={21} aria-hidden="true" /><span>Mais</span></button>
      </nav>
      <dialog ref={menu} className="experience-menu" id="norden-mobile-menu" aria-labelledby="norden-menu-title">
        <div className="experience-heading"><h2 id="norden-menu-title">Sua experiência</h2><button type="button" className="experience-icon" aria-label="Fechar menu" onClick={() => menu.current?.close()}><X size={20} aria-hidden="true" /></button></div>
        <nav className="experience-nav" aria-label="Outras páginas">{navigationLinks(navigation.slice(4))}<a href="/servicos"><Scissors size={21} aria-hidden="true" /> Serviços</a><a href="/gerencia"><UserRound size={21} aria-hidden="true" /> Acesso da equipe</a></nav>
        {account}
      </dialog>
      <div role="status" aria-live="polite" className={notice ? 'experience-toast' : 'sr-only'}>{notice}</div>
    </MotionConfig>
  );
}

createRoot(document.getElementById('root')!).render(<LiveApp />);
