import { useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { SafeImage } from './SafeImage';
import type { StorefrontProduct } from '../types';
import { formatBRL, storefrontStock } from '../utils/format';

export function ProductShowcase({ products, openDetail }: {
  products: StorefrontProduct[];
  openDetail?: (product: StorefrontProduct) => void;
}) {
  const [index, setIndex] = useState(0);
  const count = products.length;
  if (!count) return null;
  const current = index % count;
  const product = products[current];
  const move = (direction: number) => setIndex((previous) => (previous % count + direction + count) % count);
  const detail = <>Ver produto <ArrowRight size={18} aria-hidden="true" /></>;

  return (
    <section className="experience-showcase" aria-label="Destaques da loja">
      <div key={product.id} className="experience-showcase-item">
        <SafeImage className="experience-showcase-image" src={product.image} alt="" priority />
        <div className="experience-showcase-copy">
          <p className="experience-eyebrow">{product.category}</p>
          <h3>{product.name}</h3>
          <p className="experience-showcase-description">{product.shortDescription}</p>
          <p><strong>{formatBRL(product.promoPriceCents ?? product.priceCents)}</strong>{' · '}{storefrontStock(product) > 0 ? 'Disponível' : 'Esgotado'}</p>
          {openDetail ? <button type="button" className="experience-primary" onClick={() => openDetail(product)}>{detail}</button> :
            <a className="experience-primary" href={'/loja/' + encodeURIComponent(product.id)}>{detail}</a>}
        </div>
      </div>
      {count > 1 && <div className="experience-showcase-controls">
        <button type="button" className="experience-icon" onClick={() => move(-1)} aria-label="Produto anterior"><ArrowLeft size={18} aria-hidden="true" /></button>
        <span role="status">{current + 1} de {count}<span className="sr-only"> — {product.name}</span></span>
        <button type="button" className="experience-icon" onClick={() => move(1)} aria-label="Próximo produto"><ArrowRight size={18} aria-hidden="true" /></button>
      </div>}
    </section>
  );
}
