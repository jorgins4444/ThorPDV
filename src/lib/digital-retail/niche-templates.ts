import type { StoreTemplate } from './templates';

/**
 * Modelos de loja por nicho. Só dados: o desenho vem de layout, hero, card e header.
 * Os textos (`copy`) aparecem enquanto o lojista não escreve os dele em Aparência.
 */
export const NICHE_TEMPLATES: StoreTemplate[] = [
  {
    id: 'moda-masculina', name: 'Alfaiataria & Moda', kicker: 'Nova coleção', group: 'varejo', niches: ['moda'],
    description: 'Vitrine completa de loja de roupas: barra de avisos, categorias em preto e carrosséis.',
    copy: { headline: 'Vista bem cada ocasião.', subtitle: 'Camisas, calças e acessórios escolhidos para o trabalho, o fim de semana e os dias especiais.', add: 'Comprar', catalog: 'Todos os produtos' },
    theme: {
      accent: '#157347', accentText: '#ffffff', background: '#ffffff', surface: '#ffffff', text: '#111111', muted: '#5f6368',
      heroFrom: '#4a0f1c', heroTo: '#7a2333', heroText: '#fbf3e7', headingFont: 'Playfair Display', bodyFont: 'Barlow', radius: 6,
      layout: 'complete', hero: 'fullbleed', card: 'bordered', header: 'light',
    },
  },
  {
    id: 'moda-infantil', name: 'Moda Infantil', kicker: 'Para brincar e crescer', group: 'varejo', niches: ['moda'],
    description: 'Colorido e arredondado, com títulos divertidos.',
    copy: { headline: 'Roupinhas para toda aventura.', subtitle: 'Conforto para brincar, dormir e passear, do bebê aos maiores.', add: 'Comprar', catalog: 'Toda a coleção' },
    theme: {
      accent: '#c2256e', accentText: '#ffffff', background: '#fff8fc', surface: '#ffffff', text: '#3b1230', muted: '#7b5a70',
      heroFrom: '#ffe1ef', heroTo: '#fff3cf', heroText: '#3b1230', headingFont: 'Fredoka', bodyFont: 'Nunito', radius: 24,
      layout: 'complete', hero: 'split', card: 'flat', header: 'accent',
    },
  },
  {
    id: 'calcados-acessorios', name: 'Calçados & Acessórios', kicker: 'Do pé à cabeça', group: 'varejo', niches: ['moda'],
    description: 'Preto e caramelo, fotos altas e poucos detalhes.',
    copy: { headline: 'O par certo.', subtitle: 'Calçados, bolsas e acessórios para completar o visual.', add: 'Comprar', catalog: 'Todos os modelos' },
    theme: {
      accent: '#a14d10', accentText: '#ffffff', background: '#faf7f4', surface: '#ffffff', text: '#1b1512', muted: '#74675f',
      heroFrom: '#ecdccd', heroTo: '#faf7f4', heroText: '#1b1512', headingFont: 'Archivo', bodyFont: 'Barlow', radius: 2,
      layout: 'complete', hero: 'editorial', card: 'minimal', header: 'dark',
    },
  },
  {
    id: 'auto-pecas', name: 'Auto Peças', kicker: 'Peças e acessórios', group: 'varejo', niches: ['automotivo'],
    description: 'Preto e vermelho, títulos condensados e busca em destaque.',
    copy: { headline: 'A peça certa para o seu veículo.', subtitle: 'Peças, acessórios e serviços para carro e moto. Em dúvida sobre a aplicação? Fale com a equipe.', add: 'Comprar', catalog: 'Peças e acessórios' },
    theme: {
      accent: '#c81e1e', accentText: '#ffffff', background: '#f4f4f5', surface: '#ffffff', text: '#18181b', muted: '#5b5b63',
      heroFrom: '#18181b', heroTo: '#4b1113', heroText: '#ffffff', headingFont: 'Oswald', bodyFont: 'Barlow', radius: 4,
      layout: 'complete', hero: 'fullbleed', card: 'bordered', header: 'dark',
    },
  },
  {
    id: 'agro-campo', name: 'Agro & Campo', kicker: 'Do plantio à colheita', group: 'varejo', niches: ['agronegocio'],
    description: 'Verde-mata e terra para agropecuárias e revendas.',
    copy: { headline: 'Tudo para a sua produção render.', subtitle: 'Sementes, insumos, ferramentas e linha animal para o campo e o quintal.', add: 'Comprar', catalog: 'Produtos para o campo' },
    theme: {
      accent: '#2f6b1f', accentText: '#ffffff', background: '#f8f6ee', surface: '#ffffff', text: '#22301a', muted: '#66705a',
      heroFrom: '#26491a', heroTo: '#7a5a1e', heroText: '#fdf9ea', headingFont: 'Roboto Slab', bodyFont: 'Barlow', radius: 8,
      layout: 'complete', hero: 'fullbleed', card: 'bordered', header: 'accent',
    },
  },
  {
    id: 'beleza-estetica', name: 'Beleza & Estética', kicker: 'Seu momento', group: 'varejo', niches: ['beleza'],
    description: 'Rosé suave para salões, clínicas e cosméticos.',
    copy: { headline: 'Cuidado que realça você.', subtitle: 'Tratamentos, produtos e serviços escolhidos por quem entende de beleza.', add: 'Quero este', catalog: 'Serviços e produtos' },
    theme: {
      accent: '#a83a64', accentText: '#ffffff', background: '#fff8f9', surface: '#ffffff', text: '#3a1c28', muted: '#80626d',
      heroFrom: '#fbdfe7', heroTo: '#fff1ec', heroText: '#3a1c28', headingFont: 'Playfair Display', bodyFont: 'Raleway', radius: 20,
      layout: 'complete', hero: 'split', card: 'elevated', header: 'light',
    },
  },
  {
    id: 'barbearia', name: 'Barbearia', kicker: 'Corte, barba e estilo', group: 'servicos', niches: ['beleza'],
    description: 'Escuro com cobre, para barbearias.',
    copy: { headline: 'Estilo começa na cadeira.', subtitle: 'Serviços, combos e produtos para barba e cabelo.', add: 'Quero este', catalog: 'Serviços e produtos' },
    theme: {
      accent: '#d08a45', accentText: '#16100a', background: '#14110f', surface: '#201b18', text: '#f6efe8', muted: '#b5a79a',
      heroFrom: '#2a211b', heroTo: '#14110f', heroText: '#f6efe8', headingFont: 'Oswald', bodyFont: 'Barlow', radius: 4,
      layout: 'simple', hero: 'centered', card: 'bordered', header: 'dark',
    },
  },
  {
    id: 'otica', name: 'Ótica', kicker: 'Veja melhor', group: 'varejo', niches: ['saude'],
    description: 'Azul-petróleo claro, cartões limpos e fotos em destaque.',
    copy: { headline: 'Um novo olhar para o seu dia.', subtitle: 'Armações, lentes e óculos de sol para combinar com você.', add: 'Quero este', catalog: 'Armações e lentes' },
    theme: {
      accent: '#0b5d7a', accentText: '#ffffff', background: '#f6fafb', surface: '#ffffff', text: '#10303b', muted: '#5b747d',
      heroFrom: '#d5ebf2', heroTo: '#f3fafc', heroText: '#10303b', headingFont: 'Outfit', bodyFont: 'DM Sans', radius: 14,
      layout: 'complete', hero: 'split', card: 'minimal', header: 'light',
    },
  },
  {
    id: 'turismo-hospedagem', name: 'Turismo & Hospedagem', kicker: 'Sua próxima viagem', group: 'servicos', niches: ['turismo'],
    description: 'Azul-mar e areia para hotéis, pousadas e agências.',
    copy: { headline: 'A viagem começa aqui.', subtitle: 'Hospedagens, passeios e pacotes. Escolha e combine as datas com a nossa equipe.', add: 'Tenho interesse', catalog: 'Hospedagens e passeios' },
    theme: {
      accent: '#0a6b82', accentText: '#ffffff', background: '#fbf8f1', surface: '#ffffff', text: '#12343d', muted: '#5f757b',
      heroFrom: '#0b5c74', heroTo: '#1f7f74', heroText: '#ffffff', headingFont: 'Lora', bodyFont: 'Nunito', radius: 18,
      layout: 'complete', hero: 'fullbleed', card: 'elevated', header: 'light',
    },
  },
  {
    id: 'servicos-manutencao', name: 'Serviços & Manutenção', kicker: 'Resolvemos para você', group: 'servicos', niches: ['servicos'],
    description: 'Azul e amarelo de segurança para prestadores de serviço.',
    copy: { headline: 'Serviço bem feito, sem complicação.', subtitle: 'Instalação, reparo e manutenção. Escolha o serviço e combine a visita.', add: 'Solicitar', catalog: 'Nossos serviços' },
    theme: {
      accent: '#1549a8', accentText: '#ffffff', background: '#f5f7fb', surface: '#ffffff', text: '#132038', muted: '#5d6a82',
      heroFrom: '#d9e6ff', heroTo: '#fff3c4', heroText: '#132038', headingFont: 'Archivo', bodyFont: 'Inter', radius: 10,
      layout: 'simple', hero: 'split', card: 'bordered', header: 'light',
    },
  },
  {
    id: 'hortifruti', name: 'Hortifrúti & Empório', kicker: 'Fresquinho', group: 'varejo', niches: ['mercados'],
    description: 'Verde-folha e laranja, cartões chapados.',
    copy: { headline: 'Fresco, da estação e do seu jeito.', subtitle: 'Frutas, verduras e mercearia separadas com cuidado para você.', add: 'Adicionar', catalog: 'Da feira para casa' },
    theme: {
      accent: '#3c7a12', accentText: '#ffffff', background: '#fbfaf0', surface: '#ffffff', text: '#26330f', muted: '#68744f',
      heroFrom: '#3c7a12', heroTo: '#b85c05', heroText: '#ffffff', headingFont: 'Fredoka', bodyFont: 'Nunito', radius: 20,
      layout: 'complete', hero: 'market', card: 'flat', header: 'light',
    },
  },
  {
    id: 'conveniencia', name: 'Conveniência & Bebidas', kicker: 'Aberto para você', group: 'varejo', niches: ['mercados'],
    description: 'Noturno com néon, para conveniências e adegas.',
    copy: { headline: 'Deu vontade? A gente leva.', subtitle: 'Bebidas geladas, petiscos e o que faltou em casa.', add: 'Adicionar', catalog: 'Tudo da loja' },
    theme: {
      accent: '#a3e635', accentText: '#10160a', background: '#10131a', surface: '#1a1f2a', text: '#f3f6fb', muted: '#a5afc2',
      heroFrom: '#1a1f2a', heroTo: '#30451a', heroText: '#f3f6fb', headingFont: 'Rubik', bodyFont: 'Rubik', radius: 12,
      layout: 'complete', hero: 'fullbleed', card: 'tile', header: 'dark',
    },
  },
  {
    id: 'restaurante', name: 'Restaurante', kicker: 'Cardápio digital', group: 'food', niches: ['alimentacao'],
    description: 'Cardápio por seções, elegante, em vinho e creme.',
    copy: { headline: 'Boa comida, do nosso fogão para a sua mesa.', subtitle: 'Escolha os pratos e peça para entregar ou retirar.', add: 'Adicionar', catalog: 'Cardápio' },
    theme: {
      accent: '#8a1c2b', accentText: '#ffffff', background: '#fbf6ee', surface: '#fffdf8', text: '#2c1a16', muted: '#7b665d',
      heroFrom: '#5c1420', heroTo: '#8a1c2b', heroText: '#fff6e9', headingFont: 'Playfair Display', bodyFont: 'DM Sans', radius: 10,
      layout: 'menu', hero: 'centered', card: 'flat', header: 'light',
    },
  },
  {
    id: 'pizzaria', name: 'Pizzaria', kicker: 'Saindo do forno', group: 'food', niches: ['alimentacao'],
    description: 'Vermelho-tomate e manjericão, cardápio por seções.',
    copy: { headline: 'Pizza boa é pizza quente.', subtitle: 'Escolha os sabores, as bebidas e a sobremesa. A gente prepara agora.', add: 'Adicionar', catalog: 'Nossos sabores' },
    theme: {
      accent: '#b91c1c', accentText: '#ffffff', background: '#fff9f0', surface: '#ffffff', text: '#2d1610', muted: '#7d655c',
      heroFrom: '#ffe3c2', heroTo: '#fff4dc', heroText: '#2d1610', headingFont: 'Rubik', bodyFont: 'Nunito', radius: 14,
      layout: 'menu', hero: 'split', card: 'bordered', header: 'accent',
    },
  },
  {
    id: 'hamburgueria', name: 'Hamburgueria & Lanches', kicker: 'Na chapa', group: 'food', niches: ['alimentacao'],
    description: 'Fundo escuro, amarelo-mostarda e letras grandes.',
    copy: { headline: 'Fome grande pede lanche de verdade.', subtitle: 'Lanches, porções e bebidas para pedir em poucos toques.', add: 'Adicionar', catalog: 'Cardápio' },
    theme: {
      accent: '#f5b301', accentText: '#1a1200', background: '#131211', surface: '#1f1d1b', text: '#faf5ec', muted: '#b3a898',
      heroFrom: '#2a1a08', heroTo: '#131211', heroText: '#faf5ec', headingFont: 'Oswald', bodyFont: 'Rubik', radius: 10,
      layout: 'menu', hero: 'fullbleed', card: 'tile', header: 'dark',
    },
  },
  {
    id: 'padaria-confeitaria', name: 'Padaria & Confeitaria', kicker: 'Fornada do dia', group: 'food', niches: ['alimentacao'],
    description: 'Tons de pão e caramelo, com títulos delicados.',
    copy: { headline: 'O cheirinho que chama para a mesa.', subtitle: 'Pães, bolos, doces e salgados. Peça hoje ou encomende.', add: 'Adicionar', catalog: 'Da nossa vitrine' },
    theme: {
      accent: '#8f4a16', accentText: '#ffffff', background: '#fdf7ee', surface: '#fffdf9', text: '#3a2415', muted: '#826a57',
      heroFrom: '#f3dcbd', heroTo: '#fdf1dd', heroText: '#3a2415', headingFont: 'Lora', bodyFont: 'Nunito', radius: 18,
      layout: 'menu', hero: 'split', card: 'elevated', header: 'light',
    },
  },
  {
    id: 'sorveteria-acai', name: 'Sorveteria & Açaí', kicker: 'Monte o seu', group: 'food', niches: ['alimentacao'],
    description: 'Roxo-açaí e tons gelados, cantos bem redondos.',
    copy: { headline: 'Gelado, cremoso e do seu jeito.', subtitle: 'Açaí, sorvetes e adicionais para refrescar o dia.', add: 'Adicionar', catalog: 'Sabores e tamanhos' },
    theme: {
      accent: '#6b21a8', accentText: '#ffffff', background: '#fbf7ff', surface: '#ffffff', text: '#2d1240', muted: '#75607f',
      heroFrom: '#6b21a8', heroTo: '#c0267e', heroText: '#ffffff', headingFont: 'Fredoka', bodyFont: 'Nunito', radius: 26,
      layout: 'menu', hero: 'promo', card: 'flat', header: 'accent',
    },
  },
  {
    id: 'pet-shop', name: 'Pet Shop', kicker: 'Amor de quatro patas', group: 'varejo', niches: ['pet'],
    description: 'Turquesa e laranja, divertido e arredondado.',
    copy: { headline: 'Tudo para o seu melhor amigo.', subtitle: 'Ração, brinquedos, higiene e cuidados para cães, gatos e companhia.', add: 'Adicionar', catalog: 'Para o seu pet' },
    theme: {
      accent: '#0d7377', accentText: '#ffffff', background: '#f5fcfb', surface: '#ffffff', text: '#123334', muted: '#5c7677',
      heroFrom: '#ffe2c0', heroTo: '#d3f4f1', heroText: '#123334', headingFont: 'Fredoka', bodyFont: 'Nunito', radius: 24,
      layout: 'complete', hero: 'split', card: 'elevated', header: 'accent',
    },
  },
  {
    id: 'educacao-cursos', name: 'Educação & Cursos', kicker: 'Aprender muda tudo', group: 'servicos', niches: ['educacao'],
    description: 'Azul-royal e papel, claro e organizado.',
    copy: { headline: 'Seu próximo passo começa com um curso.', subtitle: 'Cursos, materiais e aulas. Escolha e fale com a secretaria.', add: 'Tenho interesse', catalog: 'Cursos e materiais' },
    theme: {
      accent: '#2745b0', accentText: '#ffffff', background: '#f8f9fd', surface: '#ffffff', text: '#1b2340', muted: '#626b88',
      heroFrom: '#dde4ff', heroTo: '#fff5dc', heroText: '#1b2340', headingFont: 'Merriweather', bodyFont: 'Inter', radius: 12,
      layout: 'simple', hero: 'split', card: 'bordered', header: 'light',
    },
  },
  {
    id: 'imobiliaria', name: 'Imobiliária', kicker: 'Encontre o seu lugar', group: 'servicos', niches: ['imobiliario'],
    description: 'Azul-noite e bronze, fotos grandes.',
    copy: { headline: 'Um lugar para chamar de seu.', subtitle: 'Imóveis para comprar e alugar. Escolha e agende a visita com um corretor.', add: 'Tenho interesse', catalog: 'Imóveis disponíveis' },
    theme: {
      accent: '#8a5a2b', accentText: '#ffffff', background: '#f8f6f3', surface: '#ffffff', text: '#16202e', muted: '#667081',
      heroFrom: '#e4ddd2', heroTo: '#f8f6f3', heroText: '#16202e', headingFont: 'Cormorant Garamond', bodyFont: 'DM Sans', radius: 6,
      layout: 'complete', hero: 'editorial', card: 'elevated', header: 'dark',
    },
  },
  {
    id: 'transporte-logistica', name: 'Transporte & Logística', kicker: 'No prazo e no lugar', group: 'servicos', niches: ['transporte'],
    description: 'Marinho e laranja de sinalização.',
    copy: { headline: 'Sua carga no caminho certo.', subtitle: 'Fretes, entregas e mudanças. Peça e combine a coleta.', add: 'Solicitar', catalog: 'Serviços de transporte' },
    theme: {
      accent: '#c2410c', accentText: '#ffffff', background: '#f4f6f9', surface: '#ffffff', text: '#0f1c2e', muted: '#5a6678',
      heroFrom: '#0f1c2e', heroTo: '#1f3a5c', heroText: '#ffffff', headingFont: 'Archivo', bodyFont: 'Inter', radius: 4,
      layout: 'simple', hero: 'fullbleed', card: 'bordered', header: 'dark',
    },
  },
  {
    id: 'atacado-distribuidora', name: 'Atacado & Distribuidora', kicker: 'Preço de atacado', group: 'varejo', niches: ['distribuicao'],
    description: 'Compacto e direto, para catálogos grandes.',
    copy: { headline: 'Abasteça o seu negócio.', subtitle: 'Catálogo completo para revenda, com pedido rápido e atendimento direto.', add: 'Adicionar', catalog: 'Catálogo' },
    theme: {
      accent: '#0b4ea2', accentText: '#ffffff', background: '#f3f6fa', surface: '#ffffff', text: '#0f1f33', muted: '#58677c',
      heroFrom: '#0b4ea2', heroTo: '#0e7490', heroText: '#ffffff', headingFont: 'Archivo', bodyFont: 'Inter', radius: 6,
      layout: 'complete', hero: 'market', card: 'bordered', header: 'accent',
    },
  },
  {
    id: 'papelaria-criativa', name: 'Papelaria Criativa', kicker: 'Ideias no papel', group: 'varejo', niches: ['papelaria'],
    description: 'Colorida e leve, para papelarias e gráficas rápidas.',
    copy: { headline: 'Volta às ideias.', subtitle: 'Cadernos, canetas, presentes e impressão para estudar, criar e organizar.', add: 'Adicionar', catalog: 'Papelaria e presentes' },
    theme: {
      accent: '#5b3cc4', accentText: '#ffffff', background: '#fffdf6', surface: '#ffffff', text: '#28203f', muted: '#6f6885',
      heroFrom: '#ffe9a8', heroTo: '#d9efff', heroText: '#28203f', headingFont: 'Fredoka', bodyFont: 'Poppins', radius: 16,
      layout: 'complete', hero: 'split', card: 'tile', header: 'light',
    },
  },
  {
    id: 'festas-eventos', name: 'Festas & Eventos', kicker: 'Vamos comemorar', group: 'servicos', niches: ['eventos'],
    description: 'Rosa e dourado vibrantes, para festas e locação.',
    copy: { headline: 'A festa já começou.', subtitle: 'Decoração, locação e buffet para celebrar sem preocupação.', add: 'Quero este', catalog: 'Para a sua festa' },
    theme: {
      accent: '#b3246b', accentText: '#ffffff', background: '#fff9fb', surface: '#ffffff', text: '#35142a', muted: '#7d6073',
      heroFrom: '#b3246b', heroTo: '#c4570f', heroText: '#ffffff', headingFont: 'Poppins', bodyFont: 'Nunito', radius: 20,
      layout: 'complete', hero: 'centered', card: 'elevated', header: 'accent',
    },
  },
  {
    id: 'esportes-fitness', name: 'Esportes & Fitness', kicker: 'Bora treinar', group: 'varejo', niches: ['esportes'],
    description: 'Preto e verde-limão, títulos fortes.',
    copy: { headline: 'Treine sem desculpa.', subtitle: 'Roupas, suplementos e equipamentos para o seu ritmo.', add: 'Comprar', catalog: 'Equipamentos e roupas' },
    theme: {
      accent: '#c5f82a', accentText: '#12160a', background: '#f3f4f1', surface: '#ffffff', text: '#14170f', muted: '#5f6459',
      heroFrom: '#14170f', heroTo: '#33401a', heroText: '#f6faee', headingFont: 'Archivo', bodyFont: 'Barlow', radius: 8,
      layout: 'complete', hero: 'fullbleed', card: 'elevated', header: 'dark',
    },
  },
  {
    id: 'financeiro-credito', name: 'Financeiro & Crédito', kicker: 'Atendimento claro', group: 'servicos', niches: ['financeiro'],
    description: 'Verde-escuro sóbrio, foco na leitura.',
    copy: { headline: 'Orientação para decidir com calma.', subtitle: 'Conheça os serviços e fale com um atendente antes de contratar.', add: 'Tenho interesse', catalog: 'Nossos serviços' },
    theme: {
      accent: '#0f5c45', accentText: '#ffffff', background: '#f6faf8', surface: '#ffffff', text: '#12302a', muted: '#5c736c',
      heroFrom: '#d3ece3', heroTo: '#f1f8f5', heroText: '#12302a', headingFont: 'Outfit', bodyFont: 'Inter', radius: 10,
      layout: 'simple', hero: 'split', card: 'bordered', header: 'light',
    },
  },
  {
    id: 'grafica-comunicacao', name: 'Gráfica & Comunicação', kicker: 'Sua marca na rua', group: 'servicos', niches: ['comunicacao'],
    description: 'Ciano, magenta e amarelo de impressão.',
    copy: { headline: 'Sua ideia impressa, no ar e na rua.', subtitle: 'Impressos, brindes e campanhas. Peça e envie a arte pelo atendimento.', add: 'Solicitar', catalog: 'Produtos e serviços' },
    theme: {
      accent: '#b80f6e', accentText: '#ffffff', background: '#ffffff', surface: '#ffffff', text: '#15151c', muted: '#62626f',
      heroFrom: '#006d99', heroTo: '#b80f6e', heroText: '#ffffff', headingFont: 'Space Grotesk', bodyFont: 'DM Sans', radius: 8,
      layout: 'complete', hero: 'promo', card: 'bordered', header: 'light',
    },
  },
  {
    id: 'joalheria', name: 'Joalheria', kicker: 'Peças para sempre', group: 'varejo', niches: ['joalheria'],
    description: 'Marfim e ouro velho, muito respiro.',
    copy: { headline: 'Brilho que conta história.', subtitle: 'Alianças, joias e relógios para celebrar e presentear.', add: 'Comprar', catalog: 'Joias e relógios' },
    theme: {
      accent: '#7d5f1f', accentText: '#ffffff', background: '#fcfaf5', surface: '#ffffff', text: '#231d12', muted: '#7b715f',
      heroFrom: '#efe5d0', heroTo: '#fcfaf5', heroText: '#231d12', headingFont: 'Cormorant Garamond', bodyFont: 'Raleway', radius: 0,
      layout: 'complete', hero: 'editorial', card: 'minimal', header: 'light',
    },
  },
  {
    id: 'escritorio-profissional', name: 'Escritório Profissional', kicker: 'Consultoria', group: 'servicos', niches: ['servicos-profissionais'],
    description: 'Grafite e azul-aço, sóbrio e objetivo.',
    copy: { headline: 'Clareza para decidir melhor.', subtitle: 'Serviços e consultorias para empresas e pessoas. Escolha e agende uma conversa.', add: 'Solicitar', catalog: 'Áreas de atuação' },
    theme: {
      accent: '#24507a', accentText: '#ffffff', background: '#f7f8fa', surface: '#ffffff', text: '#1b2430', muted: '#5f6b7a',
      heroFrom: '#dfe7f0', heroTo: '#f7f8fa', heroText: '#1b2430', headingFont: 'Merriweather', bodyFont: 'Inter', radius: 6,
      layout: 'simple', hero: 'centered', card: 'flat', header: 'dark',
    },
  },
];
