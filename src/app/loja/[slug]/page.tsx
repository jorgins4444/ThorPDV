import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { parseStoreView } from '@/lib/digital-retail/types';
import { digitalOrderCreate, digitalStorePublic } from '../actions';
import { Storefront } from '../storefront';

type Props = { params: Promise<{ slug: string }> };

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await digitalStorePublic(slug);
  if (!data) return { title: 'Loja não encontrada' };
  const store = parseStoreView(data);
  return { title: store.store_name, description: store.content.subtitle || `Catálogo online da ${store.store_name}. Peça pelo WhatsApp.` };
}

export default async function StorePage({ params }: Props) {
  const { slug } = await params;
  const data = await digitalStorePublic(slug);
  if (!data) notFound();
  const store = parseStoreView(data);
  const createOrder = digitalOrderCreate.bind(null, store.slug);
  return <Storefront store={store} createOrder={createOrder} />;
}
