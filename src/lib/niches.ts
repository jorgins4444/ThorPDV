/**
 * Nichos de mercado e subcategorias atendidos pelo Thor Gestão.
 *
 * No ThorControl, escolher o nicho de uma base:
 *   1. marca os módulos de licença daquele segmento (o administrador ainda pode mudar à mão);
 *   2. esconde do menu da base as telas que o segmento não usa (as telas continuam acessíveis pelo endereço);
 *   3. define o template inicial do Varejo Digital.
 * Uma subcategoria pode ajustar o nicho (ex.: Móveis planejados liga Produção).
 * Base sem nicho = "Completo": tudo como sempre foi.
 */

export type ModuleKey =
  | 'people' | 'sales' | 'products' | 'pricing' | 'stock' | 'purchases' | 'finance' | 'fiscal' | 'production'
  | 'reports' | 'administration' | 'branches' | 'integrations' | 'support' | 'pdv' | 'digital_retail' | 'self_service';

/** Telas que um nicho pode esconder do menu (endereços do menu lateral). */
export const NICHE_SCREENS = {
  modificadores: '/dashboard/modificadores',
  atributos: '/dashboard/produtos/atributos',
  marcas: '/dashboard/produtos/marcas',
  producao: '/dashboard/estoque/producao',
  classes: '/dashboard/classes',
  xml: '/dashboard/compras/xml',
  inventario: '/dashboard/estoque/inventario',
  transferencias: '/dashboard/estoque/transferencias',
} as const;
type Screen = keyof typeof NICHE_SCREENS;

type Profile = { modules?: Partial<Record<ModuleKey, boolean>>; hide?: Screen[]; show?: Screen[]; template?: string };
export type NicheSegment = { id: string; name: string } & Profile;
export type Niche = { id: string; name: string; group: 'principal' | 'outros'; description: string; segments: NicheSegment[] } & Profile;

/** Ponto de partida de toda base com nicho: o essencial de venda, estoque, financeiro e fiscal. */
const BASE_MODULES: Record<ModuleKey, boolean> = {
  people: true, sales: true, products: true, pricing: true, stock: true, purchases: true, finance: true, fiscal: true,
  production: false, reports: true, administration: true, branches: false, integrations: false, support: true, pdv: true,
  digital_retail: false, self_service: false,
};

/** Negócio de serviço puro: sem estoque nem frente de caixa. */
const SERVICE_ONLY: Partial<Record<ModuleKey, boolean>> = { stock: false, pdv: false, production: false, pricing: false };

const s = (id: string, name: string, profile: Profile = {}): NicheSegment => ({ id, name, ...profile });

export const NICHES: Niche[] = [
  {
    id: 'automotivo', name: 'Automotivo', group: 'principal', description: 'Peças e serviços para veículos.',
    hide: ['modificadores', 'producao'], template: 'auto-pecas',
    segments: [s('autopecas', 'Autopeças'), s('oficinas', 'Oficinas mecânicas'), s('centros-automotivos', 'Centros automotivos'),
      s('pneus-rodas', 'Pneus e rodas'), s('motopecas', 'Motopeças'), s('lava-jatos', 'Lava-jatos', { hide: ['atributos', 'xml', 'transferencias'] })],
  },
  {
    id: 'construcao', name: 'Construção e materiais', group: 'principal', description: 'Materiais, ferragens e depósitos.',
    hide: ['modificadores', 'producao'], template: 'construcao',
    segments: [s('materiais-construcao', 'Materiais de construção'), s('depositos', 'Depósitos'), s('tintas', 'Lojas de tintas'),
      s('eletrica-hidraulica', 'Elétrica e hidráulica'), s('ferragens', 'Ferragens'), s('madeireiras', 'Madeireiras', { modules: { production: true }, show: ['producao'] })],
  },
  {
    id: 'agronegocio', name: 'Agronegócio', group: 'principal', description: 'Insumos, revendas e máquinas agrícolas.',
    hide: ['modificadores', 'producao'], template: 'agro-campo',
    segments: [s('casas-agropecuarias', 'Casas agropecuárias'), s('agropecuarias', 'Agropecuárias'), s('revendas-agricolas', 'Revendas agrícolas'),
      s('irrigacao', 'Irrigação'), s('sementes-fertilizantes', 'Sementes e fertilizantes'), s('maquinas-agricolas', 'Máquinas agrícolas')],
  },
  {
    id: 'beleza', name: 'Beleza e estética', group: 'principal', description: 'Salões, barbearias, clínicas e cosméticos.',
    modules: { pricing: false }, hide: ['modificadores', 'producao', 'xml', 'transferencias', 'classes'], template: 'beleza-estetica',
    segments: [s('saloes', 'Salões de beleza'), s('barbearias', 'Barbearias', { template: 'barbearia' }), s('clinicas-estetica', 'Clínicas de estética'),
      s('esmalterias', 'Esmalterias'), s('cosmeticos', 'Lojas de cosméticos', { modules: { pricing: true }, show: ['xml', 'transferencias'], template: 'farmacia-bemestar' }),
      s('depilacao', 'Centros de depilação')],
  },
  {
    id: 'saude', name: 'Saúde e farmácia', group: 'principal', description: 'Farmácias, clínicas, laboratórios e óticas.',
    hide: ['modificadores', 'producao'], template: 'farmacia-bemestar',
    segments: [s('farmacias', 'Farmácias'), s('drogarias', 'Drogarias'), s('clinicas', 'Clínicas', { modules: SERVICE_ONLY, hide: ['atributos', 'marcas', 'xml', 'inventario', 'transferencias'] }),
      s('laboratorios', 'Laboratórios', { modules: SERVICE_ONLY, hide: ['atributos', 'marcas', 'xml', 'inventario', 'transferencias'] }),
      s('oticas', 'Óticas', { template: 'otica' }), s('distribuidoras-medicamentos', 'Distribuidoras de medicamentos', { modules: { pdv: false, branches: true }, template: 'atacado-distribuidora' })],
  },
  {
    id: 'moda', name: 'Moda e confecção', group: 'principal', description: 'Roupas, calçados, confecção e acessórios.',
    hide: ['modificadores', 'producao'], template: 'moda-fashion',
    segments: [s('roupas', 'Lojas de roupas', { template: 'moda-masculina' }), s('calcados', 'Calçados', { template: 'calcados-acessorios' }), s('moda-infantil', 'Moda infantil', { template: 'moda-infantil' }),
      s('confeccoes', 'Confecções', { modules: { production: true }, show: ['producao'] }),
      s('atacado-vestuario', 'Atacado de vestuário', { template: 'atacado-distribuidora' }), s('acessorios-bolsas', 'Acessórios e bolsas', { template: 'calcados-acessorios' })],
  },
  {
    id: 'moveis', name: 'Móveis e decoração', group: 'principal', description: 'Móveis, colchões, decoração e eletro.',
    hide: ['modificadores', 'producao'], template: 'casa-decor',
    segments: [s('moveis-planejados', 'Móveis planejados', { modules: { production: true }, show: ['producao'] }), s('moveis-residenciais', 'Móveis residenciais'),
      s('colchoes', 'Colchões'), s('decoracao', 'Decoração'), s('iluminacao', 'Iluminação'), s('eletrodomesticos', 'Eletrodomésticos', { template: 'tech-store' })],
  },
  {
    id: 'tecnologia', name: 'Tecnologia e eletrônicos', group: 'principal', description: 'Informática, celulares, games e redes.',
    hide: ['modificadores', 'producao'], template: 'tech-store',
    segments: [s('informatica', 'Informática'), s('assistencia-tecnica', 'Assistência técnica'), s('celulares', 'Celulares'),
      s('acessorios-eletronicos', 'Acessórios eletrônicos'), s('games', 'Games'), s('equipamentos-rede', 'Equipamentos de rede')],
  },
  {
    id: 'turismo', name: 'Turismo e hospedagem', group: 'principal', description: 'Hotéis, pousadas e agências.',
    modules: { pricing: false }, hide: ['modificadores', 'producao', 'atributos', 'marcas', 'classes', 'transferencias'], template: 'turismo-hospedagem',
    segments: [s('hoteis', 'Hotéis'), s('pousadas', 'Pousadas'), s('agencias-viagens', 'Agências de viagens', { modules: SERVICE_ONLY, hide: ['xml', 'inventario'] }),
      s('resorts', 'Resorts', { modules: { branches: true } }), s('locacao-temporada', 'Locação por temporada', { modules: SERVICE_ONLY, hide: ['xml', 'inventario'] }),
      s('operadoras-turisticas', 'Operadoras turísticas', { modules: SERVICE_ONLY, hide: ['xml', 'inventario'] })],
  },
  {
    id: 'servicos', name: 'Serviços e manutenção', group: 'principal', description: 'Refrigeração, elétrica, limpeza, segurança.',
    modules: { pricing: false, pdv: false }, hide: ['modificadores', 'producao', 'atributos', 'classes', 'transferencias'], template: 'servicos-manutencao',
    segments: [s('refrigeracao', 'Refrigeração'), s('instalacoes-eletricas', 'Instalações elétricas'), s('servicos-informatica', 'Serviços de informática'),
      s('limpeza', 'Limpeza'), s('seguranca-eletronica', 'Segurança eletrônica'), s('manutencao-predial', 'Manutenção predial')],
  },
  {
    id: 'mercados', name: 'Mercados e mercearias', group: 'principal', description: 'Mercadinhos, supermercados e conveniências.',
    hide: ['modificadores', 'producao', 'atributos'], template: 'supermercado',
    segments: [s('mercadinhos', 'Mercadinhos'), s('supermercados', 'Supermercados', { modules: { branches: true } }), s('mercearias', 'Mercearias'),
      s('conveniencias', 'Lojas de conveniência', { template: 'conveniencia' }), s('hortifruti', 'Hortifrútis', { template: 'hortifruti' }), s('atacarejos', 'Atacarejos', { template: 'ofertas-express' })],
  },
  {
    id: 'alimentacao', name: 'Alimentação (Food)', group: 'principal', description: 'Restaurantes, lanchonetes, pizzarias e padarias.',
    modules: { production: true, pricing: false }, hide: ['atributos', 'marcas', 'classes'], template: 'restaurante',
    segments: [s('restaurantes', 'Restaurantes'), s('lanchonetes', 'Lanchonetes', { template: 'hamburgueria' }), s('pizzarias', 'Pizzarias', { template: 'pizzaria' }), s('padarias', 'Padarias e confeitarias', { template: 'padaria-confeitaria' }),
      s('hamburguerias', 'Hamburguerias', { template: 'hamburgueria' }), s('sorveterias', 'Sorveterias e açaí', { template: 'sorveteria-acai' })],
  },
  {
    id: 'pet', name: 'Pet', group: 'outros', description: 'Pet shops e clínicas veterinárias.',
    hide: ['modificadores', 'producao'], template: 'pet-shop',
    segments: [s('pet-shops', 'Pet shops'), s('clinicas-veterinarias', 'Clínicas veterinárias')],
  },
  {
    id: 'educacao', name: 'Educação', group: 'outros', description: 'Escolas, cursos e reforço escolar.',
    modules: SERVICE_ONLY, hide: ['modificadores', 'producao', 'atributos', 'marcas', 'classes', 'xml', 'inventario', 'transferencias'], template: 'educacao-cursos',
    segments: [s('escolas', 'Escolas'), s('cursos', 'Cursos'), s('reforco-escolar', 'Reforço escolar')],
  },
  {
    id: 'imobiliario', name: 'Imobiliário', group: 'outros', description: 'Imobiliárias e administradoras.',
    modules: { ...SERVICE_ONLY, purchases: false }, hide: ['modificadores', 'producao', 'atributos', 'marcas', 'classes', 'xml', 'inventario', 'transferencias'], template: 'imobiliaria',
    segments: [s('imobiliarias', 'Imobiliárias'), s('administradoras', 'Administradoras')],
  },
  {
    id: 'transporte', name: 'Transporte', group: 'outros', description: 'Transportadoras, frotas e entregas.',
    modules: { pdv: false, pricing: false }, hide: ['modificadores', 'producao', 'atributos', 'marcas', 'classes'], template: 'transporte-logistica',
    segments: [s('transportadoras', 'Transportadoras'), s('frotas', 'Frotas'), s('entregas', 'Entregas')],
  },
  {
    id: 'distribuicao', name: 'Distribuição', group: 'outros', description: 'Atacadistas e representantes.',
    modules: { branches: true }, hide: ['modificadores', 'producao'], template: 'atacado-distribuidora',
    segments: [s('atacadistas', 'Atacadistas'), s('representantes', 'Representantes', { modules: { pdv: false, stock: false }, hide: ['xml', 'inventario', 'transferencias'] })],
  },
  {
    id: 'papelaria', name: 'Papelaria', group: 'outros', description: 'Papelarias e gráficas.',
    hide: ['modificadores', 'producao'], template: 'papelaria-criativa',
    segments: [s('papelarias', 'Papelarias'), s('graficas', 'Gráficas', { modules: { production: true }, show: ['producao'], template: 'grafica-comunicacao' })],
  },
  {
    id: 'eventos', name: 'Eventos', group: 'outros', description: 'Festas e locação de equipamentos.',
    modules: { pdv: false }, hide: ['modificadores', 'producao', 'classes'], template: 'festas-eventos',
    segments: [s('festas', 'Festas e buffets', { modules: { production: true }, show: ['producao'] }), s('locacao-equipamentos', 'Locação de equipamentos')],
  },
  {
    id: 'esportes', name: 'Esportes', group: 'outros', description: 'Academias e lojas esportivas.',
    hide: ['modificadores', 'producao'], template: 'esportes-fitness',
    segments: [s('academias', 'Academias', { modules: { pricing: false }, hide: ['atributos', 'xml', 'transferencias'] }), s('lojas-esportivas', 'Lojas esportivas')],
  },
  {
    id: 'financeiro', name: 'Financeiro', group: 'outros', description: 'Correspondentes e cobrança.',
    modules: { ...SERVICE_ONLY, purchases: false }, hide: ['modificadores', 'producao', 'atributos', 'marcas', 'classes', 'xml', 'inventario', 'transferencias'], template: 'financeiro-credito',
    segments: [s('correspondentes', 'Correspondentes bancários'), s('cobranca', 'Cobrança')],
  },
  {
    id: 'comunicacao', name: 'Comunicação', group: 'outros', description: 'Agências, gráficas e publicidade.',
    modules: { pdv: false, pricing: false }, hide: ['modificadores', 'atributos', 'classes', 'transferencias'], template: 'grafica-comunicacao',
    segments: [s('agencias', 'Agências'), s('graficas-comunicacao', 'Gráficas', { modules: { production: true } }), s('publicidade', 'Publicidade')],
  },
  {
    id: 'joalheria', name: 'Joalheria', group: 'outros', description: 'Joalherias e relojoarias.',
    hide: ['modificadores', 'producao'], template: 'joalheria',
    segments: [s('joalherias', 'Joalherias'), s('relojoarias', 'Relojoarias')],
  },
  {
    id: 'servicos-profissionais', name: 'Serviços profissionais', group: 'outros', description: 'Consultorias e escritórios.',
    modules: SERVICE_ONLY, hide: ['modificadores', 'producao', 'atributos', 'marcas', 'classes', 'xml', 'inventario', 'transferencias'], template: 'escritorio-profissional',
    segments: [s('consultorias', 'Consultorias'), s('escritorios', 'Escritórios')],
  },
];

export function findNiche(id: string | null | undefined) {
  return NICHES.find(n => n.id === id) ?? null;
}

export function findSegment(niche: Niche | null, segmentId: string | null | undefined) {
  return niche?.segments.find(x => x.id === segmentId) ?? null;
}

/** Módulos sugeridos para o nicho (e subcategoria). Sem nicho: null (mantém o que estiver marcado). */
export function nicheModules(nicheId: string | null | undefined, segmentId?: string | null): Record<ModuleKey, boolean> | null {
  const niche = findNiche(nicheId);
  if (!niche) return null;
  const segment = findSegment(niche, segmentId);
  return { ...BASE_MODULES, ...niche.modules, ...segment?.modules };
}

/** Endereços de menu escondidos para o nicho (e subcategoria). */
export function nicheHiddenScreens(nicheId: string | null | undefined, segmentId?: string | null): Set<string> {
  const niche = findNiche(nicheId);
  if (!niche) return new Set();
  const segment = findSegment(niche, segmentId);
  const hidden = new Set<Screen>([...(niche.hide ?? []), ...(segment?.hide ?? [])]);
  for (const screen of segment?.show ?? []) hidden.delete(screen);
  return new Set([...hidden].map(screen => NICHE_SCREENS[screen]));
}

/** Template inicial do Varejo Digital para o nicho. */
export function nicheTemplate(nicheId: string | null | undefined, segmentId?: string | null) {
  const niche = findNiche(nicheId);
  return findSegment(niche, segmentId)?.template ?? niche?.template ?? null;
}

export function nicheLabel(nicheId: string | null | undefined, segmentId?: string | null) {
  const niche = findNiche(nicheId);
  if (!niche) return 'Completo';
  const segment = findSegment(niche, segmentId);
  return segment ? `${niche.name} · ${segment.name}` : niche.name;
}
