import { ArrowRight, BookOpen, CalendarDays, History, Scissors, ShoppingBag, Sparkles } from 'lucide-react';
import { SafeImage } from '../components/SafeImage';
import { ProductShowcase } from '../components/ProductShowcase';
import type { ServiceItem, StorefrontProduct } from '../types';
import { formatBRL } from '../utils/format';

export const servicePhoto = (category: string) => `${import.meta.env.BASE_URL}assets/images/${
  category.toLowerCase().includes('barba') ? 'ritual_hot_towel_beard' : 'ritual_precision_cut'
}.webp`;

const shortcuts = [
  ['/usuario/agendar', 'Reservar', CalendarDays], ['/servicos', 'Serviços', Scissors],
  ['/loja', 'Loja', ShoppingBag], ['/usuario/realocacoes', 'NORDEN Flow', Sparkles],
] as const;

export function LiveHome({ services, products, professionals, canBook, loaded }: {
  services: ServiceItem[];
  products: StorefrontProduct[];
  professionals: { id: string; name: string; specialty: string; image: string }[];
  canBook: boolean;
  loaded: boolean;
}) {
  return (
    <>
      <div className="experience-heading">
        <div><p className="experience-eyebrow">Sua experiência, do seu jeito</p><h1>Bem-vindo à NORDEN.</h1></div>
        <a className="experience-link" href="/contato">Sobre o salão <ArrowRight size={15} aria-hidden="true" /></a>
      </div>

      <section className="experience-hero" aria-labelledby="norden-hero-title">
        <SafeImage src={`${import.meta.env.BASE_URL}assets/images/hero_norden_salon.webp`} className="experience-hero-image" alt="" priority />
        <div className="experience-hero-copy">
          <p className="experience-eyebrow">O seu ritual começa aqui</p>
          <h2 id="norden-hero-title">Seu estilo.<br />No seu tempo.</h2>
          <p>{loaded && !canBook ? 'Conheça os serviços de corte, barba e cuidado masculino.' : 'Escolha seu serviço e consulte os horários do salão.'}</p>
          <a className="experience-primary" href={loaded && !canBook ? '/servicos' : '/usuario/agendar'}>
            <ArrowRight size={20} aria-hidden="true" /> {loaded && !canBook ? 'Conhecer serviços' : 'Reservar horário'}
          </a>
        </div>
      </section>

      <nav className="experience-quick" aria-label="Atalhos da NORDEN">
        {shortcuts.map(([href, label, Icon]) => <a key={href} href={href}><span><Icon size={22} aria-hidden="true" /></span>{label}</a>)}
      </nav>

      <section className="experience-flow" aria-labelledby="norden-flow-title">
        <span className="experience-flow-icon"><Sparkles size={23} aria-hidden="true" /></span>
        <div><h2 id="norden-flow-title">NORDEN Flow</h2><p>Acompanhe as ofertas de antecipação dos seus agendamentos.</p></div>
        <a className="experience-secondary" href="/usuario/realocacoes">Consultar ofertas <ArrowRight size={17} aria-hidden="true" /></a>
      </section>

      {services.length > 0 && <section className="experience-section" aria-labelledby="norden-services-title">
        <div className="experience-heading"><div><h2 id="norden-services-title">Escolha seu ritual</h2><p>Serviços NORDEN</p></div><a className="experience-link" href="/servicos">Ver todos</a></div>
        <div className="experience-cards">
          {services.slice(0, 3).map((service) => (
            <a key={service.id} className="experience-tile" href={'/servicos/' + encodeURIComponent(service.id)}>
              <SafeImage className="experience-tile-image" src={service.image ?? servicePhoto(service.category)} alt="" />
              <div><small>{service.category} · {service.durationMin} min</small><h3>{service.name}</h3><strong>{formatBRL(service.priceCents)}</strong></div>
            </a>
          ))}
        </div>
      </section>}

      {professionals.length > 0 && <section className="experience-section" aria-labelledby="norden-team-title">
        <div className="experience-heading"><h2 id="norden-team-title">Equipe NORDEN</h2><a className="experience-link" href="/profissionais">Ver profissionais</a></div>
        <div className="experience-care">
          {professionals.slice(0,3).map((person) => (
            <a key={person.id} href={'/usuario/agendar?profissional=' + encodeURIComponent(person.id)}>
              <Scissors size={23} aria-hidden="true" /><div><h3>{person.name}</h3><p>{person.specialty}</p></div><ArrowRight size={17} aria-hidden="true" />
            </a>
          ))}
        </div>
      </section>}

      <section className="experience-section" id="linha-do-tempo" aria-labelledby="norden-care-title">
        <h2 id="norden-care-title">Continue seu cuidado</h2>
        <div className="experience-care">
          <a href="/usuario/jornada"><History size={24} aria-hidden="true" /><div><h3>NORDEN Journey</h3><p>Seu histórico de atendimentos</p></div><ArrowRight size={17} aria-hidden="true" /></a>
          <a href="/usuario/cuidados"><BookOpen size={24} aria-hidden="true" /><div><h3>NORDEN Care</h3><p>Suas orientações de cuidado</p></div><ArrowRight size={17} aria-hidden="true" /></a>
        </div>
      </section>

      {products.length > 0 && <section className="experience-section" aria-labelledby="norden-products-title">
        <div className="experience-heading"><div><h2 id="norden-products-title">Seu ritual em casa</h2><p>NORDEN Store</p></div><a className="experience-link" href="/loja">Ver loja</a></div>
        <ProductShowcase products={products} />
      </section>}
    </>
  );
}
