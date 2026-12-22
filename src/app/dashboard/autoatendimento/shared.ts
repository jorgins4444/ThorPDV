import type { TotemCategory } from '@/lib/totem/self-service';

export type Kiosk = { id: string; name: string; active: boolean; activated: boolean; last_seen_at: string | null; branch: string; waiting_code: boolean; code?: string; blocked?: boolean; online?: boolean; ip?: string | null; screen_version?: string | null; last_sale_at?: string | null };
export type Order = { id: string; number: number; status: 'open' | 'paid' | 'cancelled'; customer_name: string | null; consumer_document: string | null; payment_method: string; payments?: { method: string; amount: number }[] | null; total: number; created_at: string; kiosk: string | null; sale_number: number | null; items: { name: string; quantity: number }[] };
export type Settings = { title: string; welcome: string; finish_message: string; ask_name: boolean; ask_document: boolean; methods: string[]; idle_seconds: number; theme: string; show_logo: boolean; logo_id: string | null; show_categories: boolean; show_promotions: boolean; print_ticket: boolean; allow_anonymous: boolean };
export type Data = { manager?: boolean; has_pin?: boolean; settings: Settings; available_methods: { code: string; name: string }[]; product_count: number; blocked_count: number; categories?: TotemCategory[]; kiosks: Kiosk[]; orders: Order[] };
export type Result = { ok?: boolean; error?: string; [k: string]: unknown };
/** Faz a gravação, mostra o aviso e atualiza a tela. Devolve null quando não deu certo. */
export type Run = (work: () => Promise<Result>, done: string) => Promise<Result | null>;

const ERRORS: Record<string, string> = {
  migration_missing: 'O banco ainda não tem o Autoatendimento. Aplique a migração 20261226100000_totem_and_self_service.sql.',
  products_migration_missing: 'O banco ainda não tem a lista de produtos do totem. Aplique a migração 20261229120000_self_service_products.sql.',
  manager_migration_missing: 'O banco ainda não tem o gerenciador do totem. Aplique a migração 20261230100000_self_service_manager.sql.',
  no_products_selected: 'Selecione pelo menos um produto simples ou uma variação. Produto com grade entra pelas variações.',
  module_disabled: 'O módulo Autoatendimento não está ligado para esta empresa. A ativação é feita no ThorControl.',
  invalid_session: 'Sua sessão terminou. Entre novamente.',
  method_required: 'Deixe pelo menos uma forma de pagamento.',
  invalid_idle_seconds: 'O tempo sem uso deve ficar entre 30 e 600 segundos.',
  invalid_name: 'Dê um nome ao totem, com até 60 letras.',
  invalid_code: 'O código venceu ou já foi usado. Gere outro.',
  invalid_pin: 'A senha deve ter de 4 a 8 números.',
  invalid_image: 'Não foi possível usar esta imagem. Escolha uma foto JPG, PNG ou WebP.',
  invalid_category_name: 'Dê um nome à categoria, com até 40 letras.',
  category_name_in_use: 'Já existe uma categoria com este nome.',
  category_not_found: 'Esta categoria não existe mais. Atualize a tela.',
  too_many_categories: 'O limite é de 60 categorias.',
  invalid_period: 'Escolha um período de até um ano, com a data inicial antes da final.',
  self_service_order_not_open: 'Este pedido já foi recebido ou cancelado.',
};
export const explain = (code: unknown) => ERRORS[String(code)] ?? 'Não foi possível concluir. Tente de novo.';
export const METHOD: Record<string, string> = { cash: 'Dinheiro', pix: 'PIX', debit_card: 'Débito', credit_card: 'Crédito' };

/** Reduz a foto no próprio navegador antes de enviar: o totem guarda para usar sem internet. */
export async function shrink(file: File, side = 640): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [.85, .7, .5]) { const data = canvas.toDataURL('image/webp', quality); if (data.length < 600_000) return data; }
  throw new Error('image_too_large');
}
