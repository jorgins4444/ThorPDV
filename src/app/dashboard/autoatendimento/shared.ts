import type { TotemCategory } from '@/lib/totem/self-service';

export type Kiosk = { id: string; name: string; active: boolean; activated: boolean; last_seen_at: string | null; branch: string; waiting_code: boolean; code?: string; blocked?: boolean; online?: boolean; ip?: string | null; screen_version?: string | null; last_sale_at?: string | null };
export type Order = { id: string; number: number; status: 'open' | 'paid' | 'cancelled'; customer_name: string | null; consumer_document: string | null; payment_method: string; payments?: { method: string; amount: number }[] | null; total: number; created_at: string; kiosk: string | null; sale_number: number | null; items: { name: string; quantity: number }[] };
export type Settings = { title: string; welcome: string; finish_message: string; ask_name: boolean; ask_document: boolean; methods: string[]; idle_seconds: number; theme: string; show_logo: boolean; logo_id: string | null; show_categories: boolean; show_promotions: boolean; print_ticket: boolean; allow_anonymous: boolean };
export type Data = { manager?: boolean; /** O totem finaliza a venda sozinho, no próprio caixa. */ direct?: boolean; has_pin?: boolean; settings: Settings; available_methods: { code: string; name: string }[]; product_count: number; blocked_count: number; categories?: TotemCategory[]; kiosks: Kiosk[]; orders: Order[] };
export type Result = { ok?: boolean; error?: string; [k: string]: unknown };
export type CashSession = { id: string; business_date: string; today: boolean; opened_at: string; opening: number; sales_count: number; sales_total: number; expected_cash: number; payments: { method: string; amount: number }[] | null };
export type PendingNote = { order_id: string; sale_number: number | null; total: number; created_at: string; status: string | null; reason: string | null };
export type KioskCash = { id: string; name: string; code: string; active: boolean; branch: string; same_branch: boolean; /** Vendendo agora. */ ready: boolean; /** Com a NFC-e, o caixa pode estar aberto e o totem parado por falta de série. */ cash_ready?: boolean; fiscal?: boolean; series?: string | null; pending?: PendingNote[]; open: CashSession[]; closed: { id: string; business_date: string; closed_at: string; sales_count: number; sales_total: number }[] };
/** Faz a gravação, mostra o aviso e atualiza a tela. Devolve null quando não deu certo. */
export type Run = (work: () => Promise<Result>, done: string) => Promise<Result | null>;

const ERRORS: Record<string, string> = {
  migration_missing: 'O banco ainda não tem o Autoatendimento. Aplique a migração 20261226100000_totem_and_self_service.sql.',
  products_migration_missing: 'O banco ainda não tem a lista de produtos do totem. Aplique a migração 20261229120000_self_service_products.sql.',
  manager_migration_missing: 'O banco ainda não tem o gerenciador do totem. Aplique a migração 20261230100000_self_service_manager.sql.',
  cash_migration_missing: 'O banco ainda não tem o caixa do totem. Aplique a migração 20261231120000_self_service_own_cash.sql.',
  fiscal_migration_missing: 'O banco ainda não tem a NFC-e do totem. Aplique a migração 20261231130000_self_service_fiscal.sql.',
  kiosk_series_missing: 'Este totem ainda não tem série de NFC-e. Escolha uma em Fiscal > Caixas × Série Fiscal.',
  fiscal_certificate_missing: 'Falta um certificado digital A1 válido. Cadastre em Fiscal > Certificado Digital A1.',
  nfce_not_authorized: 'A nota não foi autorizada. Veja o motivo na lista ou em Documentos Fiscais.',
  sale_not_completed: 'Esta venda foi cancelada.',
  cash_already_open: 'O terminal deste totem já está com um caixa aberto. Confira em Operações de Caixa.',
  kiosk_register_failed: 'Não foi possível criar o terminal do totem em Caixas e PDVs.',
  kiosk_other_branch: 'Este totem é de outra filial. Entre com um usuário dela para abrir o caixa.',
  kiosk_not_found: 'Este totem não existe mais ou está desligado.',
  invalid_opening_amount: 'Confira o valor informado na abertura.',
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
