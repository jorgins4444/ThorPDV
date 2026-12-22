import type { ErpIconName } from './erp-icons';

/**
 * Menu lateral do ThorGestão.
 *
 * Cada item declara o módulo de licença que o libera (`module`). O filtro do
 * menu usa esse campo diretamente; não depende do nome do grupo. Os módulos
 * espelham `licensedModule()` em `proxy.ts`.
 */
export type MenuLink = { label: string; href: string; module: string; keywords?: string };
export type MenuSection = { title?: string; items: MenuLink[] };
export type MenuGroup = { key: string; label: string; icon: ErpIconName; sections: MenuSection[] };

const r = (label: string, slug: string, keywords?: string): MenuLink => ({ label, href: `/dashboard/relatorios/${slug}`, module: 'reports', keywords });

/** Todos os relatórios. Ficam fora da barra lateral, mas entram na busca (Ctrl+K). */
export const reportLinks: MenuLink[] = [
  r('Fechamento de Caixa', 'fechamento-caixa', 'caixa sessão operador'),
  r('Fechamento Detalhado', 'fechamento-caixa-detalhado', 'caixa sangria suprimento'),
  r('Formas de Pagamento', 'formas-pagamento', 'pix cartão dinheiro'),
  r('Relatório de Estoque', 'estoque', 'movimentações'),
  r('Posição de Estoque', 'posicao-estoque', 'saldo'),
  r('Relatório de Inventário', 'inventario', 'contagem'),
  r('Produtos sem Giro', 'produtos-sem-giro'),
  r('Estoque Parado', 'estoque-parado'),
  r('Ranking de Produtos', 'ranking-produtos', 'mais vendidos'),
  r('Curva ABC', 'curva-abc'),
  r('Margem por Produto', 'margem-produto', 'lucro'),
  r('Produtos × Forma Pagamento', 'produtos-forma-pagamento'),
  r('Vendedores / Operadores', 'vendedores'),
  r('Comissão por Vendedor', 'comissao-vendedor'),
  r('Vendas por Hora / Dia', 'vendas-horario', 'movimento'),
  r('Ticket Médio', 'ticket-medio'),
  r('DRE Gerencial', 'dre-gerencial', 'resultado'),
  r('Despesas por Categoria', 'despesas-categoria'),
  r('Despesas por Centro de Custo', 'despesas-centro-custo'),
  r('Razão Gerencial', 'razao-gerencial', 'plano de contas'),
  r('CMV', 'cmv', 'custo mercadoria vendida'),
  r('Lucro Bruto', 'lucro-bruto'),
  r('Demonstrativo Fluxo de Caixa', 'fluxo-caixa'),
  r('Relatório Contas a Receber', 'contas-receber'),
  r('Relatório Contas a Pagar', 'contas-pagar'),
  r('Balanço Patrimonial', 'balanco-patrimonial'),
  r('Vendas por CFOP', 'vendas-cfop', 'fiscal'),
  r('Produtos por Tributação', 'produtos-tributacao', 'ncm cest fiscal'),
];

export const advancedMenu: MenuGroup[] = [
  { key: 'vendas', label: 'Vendas', icon: 'cart', sections: [{ items: [
    { label: 'Operações de Caixa', href: '/dashboard/vendas', module: 'sales' },
    { label: 'Nova Venda', href: '/dashboard/vendas/nova', module: 'sales' },
    { label: 'Totem do Operador', href: '/totem', module: 'sales', keywords: 'pwa tela cheia toque sem internet offline' },
    { label: 'Pedidos de Venda', href: '/dashboard/vendas/pedidos', module: 'sales' },
    { label: 'Devoluções', href: '/dashboard/vendas/devolucoes', module: 'sales', keywords: 'troca vale crédito' },
  ] }] },
  { key: 'autoatendimento', label: 'Autoatendimento', icon: 'store', sections: [{ items: [
    { label: 'Totens e Pedidos', href: '/dashboard/autoatendimento', module: 'self_service', keywords: 'totem quiosque cliente sozinho senha' },
  ] }] },
  { key: 'varejo-digital', label: 'Varejo Digital', icon: 'store', sections: [{ items: [
    { label: 'Loja Online', href: '/dashboard/varejo-digital', module: 'digital_retail', keywords: 'catálogo ecommerce site vitrine whatsapp domínio' },
    { label: 'Pedidos da Loja', href: '/dashboard/varejo-digital/pedidos', module: 'digital_retail', keywords: 'pedidos online whatsapp' },
  ] }] },
  { key: 'produtos', label: 'Produtos', icon: 'package', sections: [
    { items: [
      { label: 'Produtos', href: '/dashboard/produtos', module: 'products', keywords: 'cadastro catálogo' },
      { label: 'Categorias', href: '/dashboard/produtos/categorias', module: 'products' },
      { label: 'Marcas', href: '/dashboard/produtos/marcas', module: 'products' },
      { label: 'Atributos', href: '/dashboard/produtos/atributos', module: 'products', keywords: 'grade cor tamanho' },
      { label: 'Unidades de Medida', href: '/dashboard/produtos/unidades', module: 'products' },
      { label: 'Grupos', href: '/dashboard/grupos', module: 'products' },
      { label: 'Classes', href: '/dashboard/classes', module: 'products' },
      { label: 'Modificadores', href: '/dashboard/modificadores', module: 'products', keywords: 'adicionais' },
      { label: 'Arquivos', href: '/dashboard/produtos/arquivos', module: 'products', keywords: 'balança terminal consulta exportar' },
    ] },
    { title: 'Preços', items: [
      { label: 'Tabelas de Preços', href: '/dashboard/tabelas-precos', module: 'pricing' },
      { label: 'Copiar Tabela', href: '/dashboard/tabelas-precos/copiar', module: 'pricing' },
      { label: 'Ajustes Programados', href: '/dashboard/tabelas-precos/ajustes', module: 'pricing', keywords: 'reajuste' },
      { label: 'Promoções', href: '/dashboard/promocoes', module: 'pricing' },
    ] },
  ] },
  { key: 'estoque', label: 'Estoque', icon: 'warehouse', sections: [{ items: [
    { label: 'Movimentações', href: '/dashboard/estoque', module: 'stock' },
    { label: 'Ajustes', href: '/dashboard/estoque/ajustes', module: 'stock' },
    { label: 'Transferências', href: '/dashboard/estoque/transferencias', module: 'stock' },
    { label: 'Inventário', href: '/dashboard/estoque/inventario', module: 'stock', keywords: 'contagem' },
    { label: 'Locais de Estoque', href: '/dashboard/estoque/locais', module: 'stock', keywords: 'depósito' },
    { label: 'Produção / Cozinha', href: '/dashboard/estoque/producao', module: 'production', keywords: 'ficha técnica' },
  ] }] },
  { key: 'compras', label: 'Compras', icon: 'truck', sections: [{ items: [
    { label: 'Compras / Entradas', href: '/dashboard/compras', module: 'purchases' },
    { label: 'Entrada NF-e por XML', href: '/dashboard/compras/xml', module: 'purchases', keywords: 'importar nota fornecedor' },
  ] }] },
  { key: 'financeiro', label: 'Financeiro', icon: 'cash', sections: [
    { items: [
      { label: 'Contas a Receber', href: '/dashboard/financeiro/receber', module: 'finance', keywords: 'crediário boleto' },
      { label: 'Contas a Pagar', href: '/dashboard/financeiro/pagar', module: 'finance' },
      { label: 'Fluxo de Caixa', href: '/dashboard/financeiro/fluxo-caixa', module: 'finance' },
      { label: 'Conciliação', href: '/dashboard/financeiro/conciliacao', module: 'finance' },
    ] },
    { title: 'Bancos', items: [
      { label: 'Contas Bancárias', href: '/dashboard/financeiro/contas-bancarias', module: 'finance', keywords: 'itaú' },
      { label: 'Remessa / Retorno', href: '/dashboard/financeiro/remessa-retorno', module: 'finance', keywords: 'cnab' },
      { label: 'Homologação Bancária', href: '/dashboard/financeiro/homologacao-bancaria', module: 'finance' },
    ] },
    { title: 'Estrutura', items: [
      { label: 'Plano de Contas', href: '/dashboard/financeiro/plano-contas', module: 'finance' },
      { label: 'Categorias Financeiras', href: '/dashboard/financeiro/categorias', module: 'finance' },
      { label: 'Centros de Custo', href: '/dashboard/financeiro/centros-custo', module: 'finance' },
    ] },
  ] },
  { key: 'fiscal', label: 'Fiscal', icon: 'receipt', sections: [{ items: [
    { label: 'Central Fiscal', href: '/dashboard/fiscal', module: 'fiscal', keywords: 'certificado série csc cfop emitente' },
    { label: 'Emissão de NF-e', href: '/dashboard/fiscal/nfe', module: 'fiscal', keywords: 'nota fiscal' },
    { label: 'Documentos Fiscais', href: '/dashboard/documentos-fiscais', module: 'fiscal', keywords: 'nfce xml danfe' },
  ] }] },
  { key: 'pessoas', label: 'Pessoas', icon: 'users', sections: [{ items: [
    { label: 'Clientes', href: '/dashboard/clientes', module: 'people' },
    { label: 'Fornecedores', href: '/dashboard/fornecedores', module: 'people' },
  ] }] },
  { key: 'relatorios', label: 'Relatórios', icon: 'chart', sections: [{ items: [
    { label: 'Central de Relatórios', href: '/dashboard/relatorios', module: 'reports' },
    { label: 'Report Studio', href: '/dashboard/relatorios/studio', module: 'reports', keywords: 'bi workbook' },
    { label: 'Fechamento de Caixa', href: '/dashboard/relatorios/fechamento-caixa', module: 'reports' },
    { label: 'Posição de Estoque', href: '/dashboard/relatorios/posicao-estoque', module: 'reports' },
    { label: 'Curva ABC', href: '/dashboard/relatorios/curva-abc', module: 'reports' },
    { label: 'DRE Gerencial', href: '/dashboard/relatorios/dre-gerencial', module: 'reports' },
  ] }] },
];

/** Grupo de configurações, desenhado separado no rodapé do menu. */
export const settingsGroup: MenuGroup = { key: 'configuracoes', label: 'Configurações', icon: 'settings', sections: [
  { title: 'Empresa', items: [
    { label: 'Matriz', href: '/dashboard/administrativo/empresas', module: 'administration', keywords: 'empresa cnpj' },
    { label: 'Lojas / Filiais', href: '/dashboard/administrativo/filiais', module: 'branches' },
    { label: 'Auditoria Gerencial', href: '/dashboard/administrativo/auditoria', module: 'administration', keywords: 'log histórico' },
  ] },
  { title: 'Acessos', items: [
    { label: 'Usuários ADM', href: '/dashboard/usuarios-adm', module: 'people' },
    { label: 'Perfis ADM', href: '/dashboard/perfis-adm', module: 'people', keywords: 'permissões' },
    { label: 'Usuários PDV', href: '/dashboard/usuarios-pdv', module: 'people', keywords: 'operadores pin' },
    { label: 'Perfis PDV', href: '/dashboard/perfis-pdv', module: 'people', keywords: 'permissões' },
  ] },
  { title: 'Frente de caixa', items: [
    { label: 'Caixas e PDVs', href: '/dashboard/administrativo/pdvs', module: 'pdv' },
    { label: 'PDV Desktop / Agentes', href: '/dashboard/administrativo/pdv-desktop', module: 'pdv', keywords: 'ativação terminal' },
    { label: 'Opções de Vendas', href: '/dashboard/configuracoes/opcoes-vendas', module: 'administration', keywords: 'formas pagamento bandeiras parcelas' },
  ] },
  { title: 'Sistema', items: [
    { label: 'Configurações Operacionais', href: '/dashboard/configuracoes', module: 'administration', keywords: 'filial smartpos' },
    { label: 'Temas', href: '/dashboard/configuracoes/temas', module: 'administration', keywords: 'tema aparência cores visual layout personalizar' },
    { label: 'Integrações', href: '/dashboard/integracoes', module: 'integrations' },
  ] },
] };

export const dashboardLink: MenuLink = { label: 'Dashboard', href: '/dashboard', module: 'dashboard' };

/** Rotas sem item próprio no menu que devem destacar outro item. */
export const activePathAliases: Record<string, string> = {
  '/dashboard/pdv/caixa': '/dashboard/vendas',
  '/dashboard/produtos/novo': '/dashboard/produtos',
  '/dashboard/fiscal/nfce': '/dashboard/documentos-fiscais',
};

export function groupLinks(group: MenuGroup): MenuLink[] {
  return group.sections.flatMap(section => section.items);
}

/** Lista única para a busca: menu + configurações + todos os relatórios, sem duplicar rotas. */
export function searchableLinks(): Array<MenuLink & { group: string }> {
  const seen = new Set<string>();
  const out: Array<MenuLink & { group: string }> = [];
  const push = (link: MenuLink, group: string) => { if (seen.has(link.href)) return; seen.add(link.href); out.push({ ...link, group }); };
  push(dashboardLink, 'Início');
  for (const group of [...advancedMenu, settingsGroup]) for (const link of groupLinks(group)) push(link, group.label);
  for (const link of reportLinks) push(link, 'Relatórios');
  return out;
}
