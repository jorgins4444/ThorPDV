# ThorPDV — Documentação do Sistema

> Retrato do código da branch `main` em 21/12/2026 (último merge: PR #45). Feita pela leitura do repositório; quando algo não pôde ser confirmado no código, isso está dito no texto.
> Documentos complementares de temas específicos ficam em [`docs/`](docs/).

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Arquitetura](#2-arquitetura)
3. [Estrutura do repositório](#3-estrutura-do-repositório)
4. [Ambiente de desenvolvimento](#4-ambiente-de-desenvolvimento)
5. [ThorGestão — ERP web](#5-thorgestão--erp-web)
6. [ThorControl — painel da plataforma](#6-thorcontrol--painel-da-plataforma)
7. [API para PDV e SmartPOS](#7-api-para-pdv-e-smartpos)
8. [ThorPDV Desktop (Electron)](#8-thorpdv-desktop-electron)
9. [Banco de dados (Supabase)](#9-banco-de-dados-supabase)
10. [Fiscal (NF-e / NFC-e)](#10-fiscal-nf-e--nfc-e)
11. [Financeiro e integrações bancárias](#11-financeiro-e-integrações-bancárias)
12. [Segurança e licenciamento](#12-segurança-e-licenciamento)
13. [CI/CD, releases e deploy](#13-cicd-releases-e-deploy)
14. [Variáveis de ambiente e segredos](#14-variáveis-de-ambiente-e-segredos)
15. [Convenções do código](#15-convenções-do-código)
16. [Testes](#16-testes)
17. [Dívida técnica e riscos conhecidos](#17-dívida-técnica-e-riscos-conhecidos)
18. [Índice dos documentos em `docs/`](#18-índice-dos-documentos-em-docs)

---

## 1. Visão geral

ThorPDV é um **ERP + PDV SaaS multiempresa para o varejo brasileiro**, formado por três produtos que compartilham o mesmo backend:

| Produto | O que é | Onde está |
|---|---|---|
| **ThorGestão** | ERP web do lojista: cadastros, vendas, estoque, compras, financeiro, fiscal, relatórios | `src/app/dashboard/*` |
| **ThorControl** | Painel interno da plataforma: clientes (tenants), licenças, preços, CRM, Update Center do PDV | `src/app/control/*` |
| **ThorPDV Desktop** | Frente de caixa Windows (Electron), *offline-first*, com SQLite local | `desktop-pdv/` |

Além disso existem:
- o site público com a página de planos e o cadastro de leads (`/` e `/comece-agora`);
- uma API para terminais **SmartPOS** Android (`/api/smartpos/*`). O app Android não está neste repositório.

**Stack:** Next.js 16.2 (App Router) + React 19 + TypeScript 5.9, hospedado na Vercel; Supabase (PostgreSQL, RPCs `SECURITY DEFINER`, Edge Functions em Deno); Electron com better-sqlite3 no Desktop.

---

## 2. Arquitetura

```
                ┌─────────────────────────── Vercel (Next.js) ───────────────────────────┐
 Navegador ───► │  /            site + leads          /control/*   ThorControl            │
 (lojista)      │  /dashboard/* ThorGestão (Server Components + Server Actions)          │
                │  /api/pdv/*   API do PDV Desktop    /api/smartpos/*  API do SmartPOS    │
                └──────────────┬──────────────────────────────────┬──────────────────────┘
                               │ supabase-js (chave publicável)    │ fetch (Edge Functions)
                               ▼                                   ▼
                ┌──────────────── Supabase ────────────────────────────────────────────┐
                │ PostgreSQL: schema public (dados) + private (segredos/sessões)       │
                │ ~230 RPCs SECURITY DEFINER que validam token e resolvem o tenant      │
                │ Edge Functions: thorfiscal-authorize · thorfiscal-cancel ·            │
                │                 bank-payment-webhook · itau-webhook-auth              │
                └──────────────┬───────────────────────────────┬───────────────────────┘
                               │ SOAP mTLS (certificado A1)    │ webhooks / OAuth
                               ▼                               ▼
                         SEFAZ (SVRS)                     Banco Itaú
 ThorPDV Desktop ──HTTPS (Bearer device token)──► /api/pdv/*   (nunca acessa o Supabase direto)
 (SQLite local, fila offline)
```

**Princípios:**
- **Todo acesso a dados passa por RPC.** O app web usa só a chave publicável (anon). Cada RPC recebe um token (`p_token`, `p_device_token`), aplica hash SHA-256, resolve tenant, filial, usuário e permissões e grava o contexto de auditoria. Acesso direto a tabela existe apenas para inserir em `crm_leads` e no diagnóstico de `profiles`.
- **Multi-tenant pelo token.** O frontend nunca envia `tenant_id`.
- **Offline-first no PDV.** Toda operação vira evento local com UUID e sincroniza de forma idempotente.
- **Fiscal centralizado.** A autorização na SEFAZ acontece nas Edge Functions, com o certificado A1 guardado cifrado no banco.

---

## 3. Estrutura do repositório

```
ThorPDV/
├── src/
│   ├── app/
│   │   ├── page.tsx, comece-agora/      site público e leads
│   │   ├── login/, change-password/, bootstrap/   autenticação do ThorGestão
│   │   ├── dashboard/                   ThorGestão (rotas físicas + catch-all [...slug])
│   │   │   └── [...slug]/               workspaces, *-actions.ts (server actions), menu, shell
│   │   ├── control/                     ThorControl (admin, CRM, banking, update center)
│   │   ├── api/                         route handlers (pdv, smartpos, lookup, cep, health…)
│   │   └── *.css                        design system global
│   └── lib/
│       ├── supabase/                    clients SSR/browser + config
│       ├── fiscal/                      thorfiscal.ts, delivery.ts, rtc-tax-table.ts
│       ├── pdv-license-guard.ts
│       └── thor-feedback.ts
├── proxy.ts                             "middleware" do Next 16 (sessão + licença por rota)
├── public/                              scripts injetados no DOM (patches de UI)
├── desktop-pdv/                         ThorPDV Desktop (Electron)
│   ├── main-v090.js → main.js           processo principal
│   ├── preload.js                       API window.thor (IPC)
│   ├── updater.js                       atualização assistida
│   ├── agent/                           ThorAgent: SQLite, sync, hardware, regras de negócio
│   ├── renderer/                        UI (thorpdv.bundle.js + scripts complementares)
│   └── tests/
├── supabase/
│   ├── migrations/                      144 migrations SQL (ago–nov/2026)
│   ├── functions/                       4 Edge Functions (Deno)
│   └── tests/                           smoke test SQL de staging
├── .github/workflows/ (20), .github/scripts/ (6), scripts/ (2)   CI, build e patches
├── release-metadata/                    SHA-256 de releases antigas do Desktop
└── docs/                                documentos de temas específicos
```

---

## 4. Ambiente de desenvolvimento

**Requisitos:** Node.js ≥ 22 (a CI usa 22). Windows para empacotar e testar o Desktop.

### Web (ThorGestão / ThorControl)

```bash
npm install
cp .env.example .env.local   # preencher as variáveis (seção 14)
npm run dev                  # http://localhost:3000
npm run typecheck            # tsc --noEmit
npm run lint                 # eslint .
npm run build
```

> Não existe lockfile versionado. Em dez/2026, `typescript-eslint@8.77.0` foi publicado incompleto no npm (falta `@typescript-eslint/eslint-plugin@8.77.0`), o que quebra o `npm install`. Para contornar, instale com `typescript-eslint` fixado em 8.76.0 (via `overrides`) até a correção.

### Desktop

```bash
cd desktop-pdv
npm install
npm run dev          # electron .
npm run dist:win     # instalador NSIS (electron-builder)
node --test tests/catalog-local-first-v0930.test.js
```

- O npm 11 pode bloquear scripts de instalação. Se `node_modules/electron/dist/electron.exe` não existir, rode `node node_modules/electron/install.js`.
- O `better-sqlite3` 13 já traz binários prontos (N-API), que funcionam no Electron sem rebuild.
- Por padrão, o Desktop aponta para produção (`https://thorpdv.vercel.app`). Para apontar para outro servidor, defina `THORPDV_API_URL`.

### Banco

- **Não existe `supabase/config.toml` nem `seed.sql`**, e as migrations não criam o schema completo (ver [9.1](#91-baseline-ausente)). Por isso não dá para subir um banco local só com `supabase db reset`.
- O desenvolvimento acontece contra um projeto Supabase remoto.

---

## 5. ThorGestão — ERP web

### 5.1 Autenticação e sessão

O ThorGestão **não usa Supabase Auth para os usuários do lojista**. A sessão é própria:

1. `/login` chama a RPC `temp_login(email, senha)` e recebe um `session_token`. Os erros de licença (`license_suspended`, `expired`, `cancelled`) são traduzidos em mensagens na tela.
2. O token vai para o cookie httpOnly **`thorpdv_test_session`** (8 h, `secure`, `sameSite=lax`). Apesar do nome, é o cookie de produção.
3. Toda server action lê o cookie e passa `p_token` para as RPCs `erp_*`.
4. **Primeiro acesso:** `/bootstrap?token=` chama `temp_bootstrap_once`, que cria a sessão por 30 min e leva a `/change-password`, onde a RPC é `temp_change_password`.
5. Logout: `temp_logout`.

No banco, a sessão fica em `private.temp_users`, `private.temp_sessions` (token com hash) e `private.temp_user_context` (tenant/empresa/filial).

### 5.2 Middleware (`proxy.ts`)

No Next 16, o middleware se chama `proxy`. Para cada rota (exceto estáticos):
- valida a sessão com `temp_session_status`; nas rotas de módulo licenciado, chama também `erp_license_get`, em paralelo;
- em `/dashboard`: sem sessão, redireciona para `/login`; com `must_change_password`, para `/change-password`;
- `licensedModule(pathname)` mapeia a rota para um módulo. Se a licença não estiver `active`/`trial` ou o módulo estiver desligado, redireciona para `/dashboard?license_blocked=<modulo>`;
- **não protege `/control`**: o ThorControl valida a própria sessão em cada página.

O menu (`AdvancedShell`) também esconde módulos não licenciados. Ele guarda o resultado em `sessionStorage` (`thor:license:modules:v1`, válido por 5 min).

### 5.3 Roteamento

As telas usam o shell `[...slug]/advanced-shell.tsx`, com o menu definido em `[...slug]/advanced-menu.ts`. Há dois tipos de rota:
- **Rotas físicas**, como `/dashboard/produtos`, `/dashboard/vendas/nova` e `/dashboard/fiscal/nfe`.
- **Catch-all `dashboard/[...slug]/page.tsx`**: junta o slug, compara com uma lista de `if` específicos e, se nenhum casar, cai no **`ModuleClient`**. O `ModuleClient` é um CRUD genérico (`erp_list`/`erp_save`), configurado por slug em `module-client.tsx`. Um slug desconhecido abre o recurso `products`.

### 5.4 Módulos e telas

| Módulo | Rotas principais | Workspace / RPCs centrais |
|---|---|---|
| **Dashboard** | `/dashboard` | `DashboardStudioV2`, `erp_dashboard_studio`, preferências `erp_dashboard_preferences_*`, realtime (5.6) |
| **Pessoas** | `clientes`, `fornecedores`, `perfis-pdv`, `usuarios-pdv`, `perfis-adm`, `usuarios-adm` | `PartyWorkspace` (`erp_party_*`); operadores PDV com PIN e comissão (`erp_staff_*`) |
| **Vendas** | `vendas`, `vendas/nova`, `vendas/pedidos`, `vendas/devolucoes`, `pdv/caixa` | `SalesCashWorkspace` (`erp_sales_cash_*`: detalhe, cancelamento de venda e NFC-e, XML), `CashConference` (fechamento com conferência por forma de pagamento: `erp_cash_conference` e `erp_cash_conference_close`), `SaleWorkspaceV070` (`erp_create_sale`), pedidos e condições de pagamento (`erp_sales_order_*`, `erp_payment_term_*`), devoluções, caixa (`erp_cash_*`) |
| **Produtos** | `produtos`, `produtos/novo`, `produtos/arquivos`, `produtos/[marcas\|categorias\|atributos\|unidades]`, `grupos`, `classes`, `modificadores` | `ProductStudioWorkspace` (`erp_product_list_v4`, `erp_product_save_v5`, edição em massa, composição, código de barras), arquivos para balança e terminal de consulta, upload de imagem (`public/product-image-upload-v091.js`) |
| **Preços** | `tabelas-precos`, `tabelas-precos/copiar`, `tabelas-precos/ajustes`, `promocoes` | `PriceTableWorkspace`, reajuste agendado (`erp_execute_price_adjustment`), `PromotionWorkspace` |
| **Estoque** | `estoque`, `estoque/ajustes`, `estoque/locais`, `estoque/transferencias`, `estoque/inventario`, `estoque/producao` | `erp_stock_move`, `erp_stock_overview`, locais de estoque, inventário (`erp_inventory_*`), ordens de produção |
| **Compras** | `compras`, `compras/xml` | `PurchaseWorkspace`; importação de XML de NF-e lida no navegador (`erp_purchase_xml_precheck`/`_context`/`_import`, com proteção contra importação duplicada) |
| **Financeiro** | `financeiro/receber`, `pagar`, `plano-contas`, `categorias`, `centros-custo`, `contas-bancarias`, `contas-bancarias/itau`, `homologacao-bancaria`, `remessa-retorno`, `fluxo-caixa`, `conciliacao` | Ver [seção 11](#11-financeiro-e-integrações-bancárias) |
| **Fiscal** | `fiscal`, `fiscal/{emitente,nfce-config,series,caixas,danfe,cfops,certificado}`, `fiscal/nfe`, `fiscal/nfce`, `documentos-fiscais` | Ver [seção 10](#10-fiscal-nf-e--nfc-e) |
| **Administrativo** | `administrativo/empresas` (Matriz), `filiais`, `auditoria`, `pdv-desktop`, `pdvs` | `erp_headquarters_*`, `erp_branch_*` (limite de filiais da licença), auditoria com cursor, pareamento de PDV (`erp_pdv_generate_enrollment`, `erp_pdv_devices`, reconectar e remover) |
| **Configurações** | `configuracoes`, `configuracoes/opcoes-vendas` | Configuração da filial (grupos tributários, taxa de entrega, integrações de pagamento, pareamento SmartPOS); formas de pagamento, bandeiras, adquirentes e parcelas; juros do cartão por parcela (pagos pela loja ou pelo cliente) e, em cada plano a prazo, acréscimo, multa por atraso, juros de mora e carência. A multa e os juros são sugeridos ao receber uma parcela vencida em Contas a Receber (migração `20261228100000`) |
| **Relatórios** | `relatorios`, `relatorios/[report]` (31 relatórios), `relatorios/studio` | `erp_report_v4` (fechamento de caixa, curva ABC, margem, DRE gerencial, comissão, vendas por CFOP…); Report Studio com workbooks salvos (`erp_report_studio_*`) |
| **Totem do Operador** | `/totem` (PWA, tela cheia) | `TotemApp`. Vende com ou sem internet: cada venda é gravada no aparelho (IndexedDB) com um UUID e enviada por `erp_totem_sale_push`, que a registra uma vez só. Sem internet, aceita apenas dinheiro e cartão na maquininha do operador, com o caixa aberto no mesmo dia. Se preço, estoque ou caixa mudaram, a venda volta como "Não entrou" para o operador resolver |
| **Autoatendimento** | `/dashboard/autoatendimento` (gestão) e `/autoatendimento` (aparelho do cliente, PWA) | Módulo `self_service`. Uma tela só, com leitor de código de barras (tipo teclado), carrinho e pagamento. O totem finaliza a venda na hora, no caixa próprio dele (terminal `TMT-nnn`, sem operador), e ela aparece em Operações de Caixa. O caixa abre e fecha em Autoatendimento > Caixa, com conferência por forma; na virada do dia abre um novo sozinho (migração `20261231120000`). Cada totem vende com NFC-e ou sem nota (Autoatendimento > Pagamentos). Para a NFC-e, o terminal dele precisa de uma série em Fiscal > Caixas × Série Fiscal; se a SEFAZ falhar, a venda fica gravada e a nota é emitida de novo em Autoatendimento > Caixa (migração `20261231130000`). **Regra:** o terminal se cadastra só em Configurações > Caixas e PDVs, e a série se escolhe só em Fiscal > Caixas × Série Fiscal, que lista os terminais de todas as filiais. O pagamento é declarado pelo cliente: ainda não há integração com maquininha ou Pix. Sem desconto, a prazo, crédito da loja ou vale, regra garantida também no banco. O aparelho é ativado por código de 8 caracteres (30 min, uso único) e só mostra produtos com Autoatendimento marcado (na lista do próprio módulo, no cadastro ou na alteração em massa de Produtos; migração `20261229120000`) |
| **Outros** | `integracoes`, `atendimento`, `ajuda` | CRUD genérico (`ModuleClient`) |

**Padrão visual das telas de lista:** todas seguem o modelo de Contas a Receber: cartões coloridos, barra de filtros, tabela com cabeçalho escuro, faixa de totais e paginação. As peças ficam em `list-kit.tsx` (cartões, selo de situação, menu de ações, paginação) e `data-list.tsx` (`DataList`, `FormCard`, `Notice`), com o estilo no bloco `lk` de `src/app/screens.css`. Tela nova deve usar essas peças. Os cadastros abrem pelo botão "Novo" e fecham ao salvar; relatórios imprimem todas as linhas, não só a página aberta. No celular o menu lateral fica fechado e abre pelo botão "Menu".

### 5.5 Padrão de acesso a dados

- Os Server Components carregam o estado inicial em paralelo (`Promise.all`) e entregam aos componentes client `XxxWorkspace`.
- As mutações são Server Actions (`'use server'`) nos arquivos `*-actions.ts` dentro de `dashboard/[...slug]/`. As rotas físicas importam esses arquivos por caminho relativo.
- Toda RPC devolve um JSON no formato `{ ok, error, data… }`.
- Famílias de RPC: `temp_*` (sessão), `erp_*` (ERP), `platform_*`/`control_crm_*` (ThorControl), `pdv_*` (Desktop), `smartpos_*` (terminal) e `fiscal_document_delivery`.

### 5.6 Realtime

O único uso de realtime está em `dashboard/dashboard-studio-v2.tsx`:
- a RPC `erp_dashboard_realtime_channel` devolve um tópico privado;
- a tela assina o evento `broadcast` `dashboard_change` e recarrega com cerca de 1 s de espera, só quando a aba está visível;
- não usa `postgres_changes`.

### 5.7 UI e design system

- **CSS puro e global**, sem Tailwind nem biblioteca de componentes. O `layout.tsx` importa em cascata `globals.css`, `form-contrast.css`, `thor-design-system.css` (paleta roxo `#8650dc` e verde `#00a966`, escopo `.erp-module-shell`), `thor-design-final.css`, `thor-universal-polish.css`, `thor-responsive-layout.css`, `fiscal-compact.css` e os CSS de fechamento de caixa.
- Cada workspace tem seu próprio `.css`. Só dois arquivos são CSS Modules.
- **Feedback global:** `src/lib/thor-feedback.ts` dispara um `CustomEvent('thor:feedback')` e `thor-feedback-center.tsx` mostra o toast. Um `MutationObserver` também detecta mensagens de sucesso e erro no DOM.
- **Scripts em `public/` que alteram o DOM do React:**
  - `fiscal-compact-v1.js`: deixa os cards fiscais recolhíveis.
  - `admin-permission-hints-v1.js`: adiciona a caixa de seleção da permissão `cash.correct_closure` em perfis ADM.
  - `product-image-upload-v091.js`: recorta e comprime imagens de produto para 600×500 px, cerca de 320 KB.

---

## 6. ThorControl — painel da plataforma

Fica em `/control/*`, para os administradores da plataforma. Tem uma sessão separada do ThorGestão:
- cookie `thor_control_session` (`path=/control`), válido por 8 h;
- RPCs `platform_*`;
- administradores em `private.platform_admins`, com senha bcrypt e bloqueio após 5 falhas.

| Tela | Função | RPCs |
|---|---|---|
| `/control` | Dashboard, clientes (tenants), licenças, preços, detalhe fiscal | `platform_dashboard`, `platform_customer_create`, `platform_customer_password_reset`, `platform_license_update`/`_block`, `platform_pricing_save`, `platform_fiscal_detail` |
| `/control` → Update Center (`update-center.tsx`) | Cadastro de releases do Desktop e políticas de rollout | `platform_release_save`, `platform_update_policy_set`/`_clear`, `platform_update_dashboard` |
| `/control/crm` | Leads vindos de `/comece-agora` | `control_crm_leads`, `control_crm_update_lead` |
| `/control/banking` | Provedores bancários da plataforma | `platform_bank_provider_get`/`_save`/`_test` |
| `/control/login`, `/control/change-password` | Acesso | `platform_login`, `platform_logout`, `platform_change_password` |

O provisionamento de clientes (`customer-provision-modal.tsx`) usa as consultas públicas `/api/lookup/cnpj` (BrasilAPI, com publica.cnpj.ws de reserva) e `/api/lookup/cep` (ViaCEP).

---

## 7. API para PDV e SmartPOS

Ficam em `src/app/api/`. Todas rodam com `runtime='nodejs'` e aceitam POST, salvo onde a tabela indica outro método.

**Autenticação:**
- `/api/pdv/*`: `Authorization: Bearer <device_token>`, recebido na ativação.
- `/api/pdv/smartpos/*` e `/api/smartpos/*`: `deviceToken` no corpo JSON.
- **Guarda de licença:** o `pdvLicenseGuard` (`src/lib/pdv-license-guard.ts`) consulta `pdv_license_status`. Um dispositivo inválido recebe 401; os demais bloqueios, 403. A guarda vale **apenas** para `catalog`, `catalog-mutation`, `heartbeat`, `license/status`, `pull` e `push`.

| Endpoint | RPC / destino | Função |
|---|---|---|
| `GET /api/pdv/health` | — | Protocolo e capacidades |
| `/api/pdv/enroll` | `pdv_enroll` | Ativação com código de uso único + `machineId` → `device_token` |
| `/api/pdv/heartbeat` | `pdv_heartbeat` | Versão, capacidades, métricas |
| `/api/pdv/license/status` | `pdv_license_status` | Estado da licença |
| `/api/pdv/pull` | `pdv_pull_v10` | Sync incremental por cursor (`since`) |
| `/api/pdv/catalog` | `pdv_pull_v10` (completo) | Catálogo simplificado |
| `/api/pdv/push` | `pdv_sync_push` | Lote de eventos; para `fiscal_nfce_request` processado, chama a autorização ThorFiscal na hora e devolve o resultado |
| `/api/pdv/recover` | `pdv_recover_sync[_v2]` | Reprocessamento de eventos rejeitados |
| `/api/pdv/catalog-mutation` | `pdv_catalog_apply_v1` | Cadastros feitos no PDV; só funciona com `THORPDV_CATALOG_MUTATIONS_ENABLED=true` |
| `/api/pdv/operations` | `pdv_operation_history_server` | Histórico de operações |
| `/api/pdv/cash/{preview,close-session,rollover,sessions}` | `pdv_cash_*` | Caixa: prévia, fechamento (inclusive cego), virada de dia, sessões |
| `/api/pdv/fiscal/cancel` | Edge `thorfiscal-cancel` | Cancelamento de NFC-e |
| `GET /api/pdv/fiscal/[id]/danfe` · `/xml` | `fiscal_document_delivery` | DANFE NFC-e 80 mm em HTML com QR Code e download do XML; aceita token de dispositivo ou cookie do ERP |
| `/api/pdv/update/{check,report}` | `pdv_update_check`/`_report` | Auto-update |
| `/api/pdv/smartpos/{catalog,payment,status,cancel}` | `pdv_smartpos_*` | O PDV cria e acompanha intenções de pagamento no SmartPOS |
| `/api/smartpos/{enroll,next,processing,complete}` | `smartpos_*` | App do terminal: pareamento, polling, processamento, conclusão |

Outras rotas: `GET /api/health`, `GET /api/release` (os dois com versão fixa no código, desatualizada), `GET /api/diagnostics/supabase` (pública), `/api/cep/[cep]` e `/api/lookup/cep` (duplicadas).

---

## 8. ThorPDV Desktop (Electron)

A versão atual é **0.9.52** (`desktop-pdv/package.json`), com appId `br.com.thorpdv.desktop`.

Desde a 0.9.52, o caixa segue a opção "juros do cartão pagos pelo cliente" do Thor Gestão. Ele mostra o valor a passar na maquininha, imprime os juros no recibo e os soma ao esperado do cartão no fechamento. Os juros ficam fora do total da venda e da NFC-e, como na venda web. Depende da migração `20261229100000_pdv_card_interest.sql`; sem ela, o caixa não cobra juros.

### 8.1 Processos e inicialização

```
package.json "main" → main-v090.js
   ├─ installProductImagesV090()
   ├─ require('./main.js')        registra whenReady + 1ª camada de patches (v3, consistency,
   │                              permissions, recovery, cash-closing, production, commercial,
   │                              sales-options, daily-cash, sync-policy, device-access…)
   ├─ ~25 patches adicionais sobre ThorAgent/Store
   ├─ IPC de vale-crédito (ipc-store-credit-v105.js) e crediário (ipc-receivable-v115.js)
   └─ installBlindCashCloseV122()
require('./agent') → agent/package.json "main" = bootstrap-v125.js → index.js + operations-server-v125
```

- **Janela principal:** 1440×900 (mínimo 1100×720), `contextIsolation: true`, `nodeIntegration: false`, carrega `renderer/index.html`.
- **Impressão e PDF:** feitos em janelas ocultas com `sandbox`.
- **Token do dispositivo:** cifrado com `safeStorage`/DPAPI (prefixo `enc:`). Se a cifragem não estiver disponível, fica em `plain:`.
- **Padrão de evolução por *monkey-patching* em camadas:** cada módulo `*-vNNN.js` exporta `installX(ThorAgent, Store)`, guarda o método original e o substitui por um wrapper. **A ordem de instalação muda o comportamento**: para entender `finalizeSale`, `returnSale`, `cashMovement` ou `applyPull`, é preciso ler toda a cadeia.

### 8.2 API do preload (`window.thor`)

Todos os canais seguem o formato `thor:*` e usam `ipcRenderer.invoke`. Por grupo:
- **Status e dispositivo:** `status`, `enroll`, `check-device-access`, `disconnect-device`.
- **Sincronização:** `sync`, `sync-diagnostics`, `recover-sync`, `performance-metrics`.
- **Catálogo:** `search-products`, `all-products`, `product-image-data`, `customers`. Cadastros local-first: `catalog-save`, `catalog-status`, `catalog-sync`, `catalog-retry`, `catalog-discard`.
- **Comercial:** `sales-orders`, `payment-terms`, `quote-sale`, `quote-checkout`.
- **Operadores:** `operator-login`, `operator-logout`, `supervisor-authorize`, `authorize-sensitive-action`.
- **Caixa:** `open-cash`, `cash-movement`, `cash-preview`, `close-cash`, `close-historical-cash`, impressões.
- **Venda:** `finalize-sale`, `cancel-sale`, `return-sale`, `save-term-duplicates-pdf`.
- **Crediário e vale-crédito:** `receivables`, `receive-receivables`, `store-credit-voucher*`.
- **Fiscal:** `request-nfce`, `fiscal-sales`, `fiscal-sale`.
- **Hardware:** `printers`, `serial-ports`, `open-drawer`, `read-scale`, `read-urano-pop-s`.
- **Pagamentos:** `payment-integrations`, `begin-payment`.
- **Compartilhamento:** `print-sale`, `share-sale-whatsapp`.
- **Update:** `check-update`, `install-update`; eventos `thor:update-progress` e `thor:update-status`.
- **Central de operações:** `operation-history`, `reprint-operation`, `pending-operations`, `retry-*`.
- **Pré-vendas:** `draft-sales`, `save-`, `load-`, `complete-`, `delete-draft-sale`.

### 8.3 Dados locais

O banco é **SQLite** em `%APPDATA%/<app>/thorpdv-local.db` (`app.getPath('userData')`), com WAL, foreign keys, `busy_timeout` e `pragma optimize` diário.

- **Tabelas base** (`agent/store.js`): `settings` (chave/valor: token, cursor, contexto, operadores, histórico de sync), `products`, `product_barcodes`, `inventory`, `price_items`, `promotions`, `customers`, `queue` (fila de eventos), `receipts`, `server_sales`, `performance_metrics`.
- **Tabelas criadas por patches:**
  - `catalog_outbox`
  - `sales_orders_local`, `payment_terms_local`
  - `sales_payment_methods_local`, `card_brands_local`, `card_acquirers_local`, `credit_installments_local`
  - `store_credit_vouchers`
  - `operation_documents`, `supervisor_audit`, `draft_sales`

### 8.4 Sincronização (offline-first)

- **Eventos:** toda operação vira um evento com UUID em `queue` (`pending` → `synced` | `rejected`). A venda é gravada numa transação única: evento, baixa de estoque e recibo.
- **Tipos de evento:** `cash_open`, `cash_movement` (só `supply`/`withdrawal`), `cash_close`, `sale_completed`, `sale_cancel`, `sale_return`, `fiscal_nfce_request`, `document_reprinted`, `receivable_receive`. Também há comandos síncronos via push: `cash_rollover`, `cash_preview_query`, `cash_sessions_query`, `cash_historical_close`, `receivables_query`, `receivable_receive`.
- **Ciclo `SyncEngine.run`** (`agent/sync.js`): roda a cada 5 min, além de disparos manuais e logo após cada venda. São 7 fases:
  1. Esvazia o `catalog_outbox`.
  2. Envia eventos de dias anteriores.
  3. Faz o `cash_rollover`.
  4. Faz o push dos eventos do dia. Uma venda que depende de cadastro local ainda não confirmado bloqueia a fila.
  5. Faz o `cash_rollover` de novo.
  6. Faz o pull e aplica.
  7. Envia o heartbeat.
- **Falhas:** backoff exponencial de 5 a 60 s. Eventos rejeitados são tentados de novo a cada 60 s, até 8 vezes, com backoff de 30 s a 15 min.
- **Transporte:** HTTP num *worker thread*, com timeout de 45 s no push e 15 s nos demais.
- **Idempotência:** o banco tem unicidade em `(device_id, client_event_id)`; a venda também tem `dedupe_key`.
- **Reconciliação:**
  - `consistency.js` marca como `synced` as vendas que voltaram no histórico (caso de ACK perdido) e reaplica deltas pendentes sobre o estoque puxado.
  - Uma venda rejeitada zera o cursor, forçando um pull completo.
- **Histórico de sync:** guarda as últimas 300 entradas em `settings.sync_audit_history`. A tela fica no F6 (`renderer/sync-audit-v0947.js`).
- **Licença no PDV** (`device-access-v133.js`): verificada a cada 5 min, com 12 h de carência offline e detecção de relógio retroagido.

### 8.5 Funcionalidades de caixa

- **Venda:**
  - Exige operador logado (PIN bcrypt) com `sale.create` e aceita CPF/CNPJ do consumidor.
  - Desconto ou acréscimo acima do limite do perfil exige PIN de supervisor.
  - Aceita pagamentos múltiplos com troco, promoções e preço de pedido de venda.
  - Venda a prazo exige cliente e gera duplicatas em PDF.
  - Também cobre produtos pesáveis, etiqueta de balança e produção por ficha técnica.
  - Estoque negativo exige supervisor.
- **Pré-venda suspensa:** numeração `PV-AAAAMMDD-NNNN`.
- **Caixa diário:**
  - Usa o fuso `America/Fortaleza`. Na virada do dia, a sessão vai para `pending_close`.
  - Sangria a partir de R$ 500 exige supervisor.
  - É possível fechar caixas de dias anteriores (`cash.close_previous`).
  - **Fechamento cego** (`cash.blind_close`): o operador informa só os valores contados, o sistema recalcula esperado e diferença, e imprime só o comprovante de contagem.
  - A impressão tenta ESC/POS RAW primeiro e usa HTML se falhar.
- **Cancelamento:**
  - Exige supervisor.
  - Com NFC-e autorizada: motivo de 15 a 255 caracteres, janela de 30 min, cancelamento online.
  - É bloqueado quando já houve devolução.
- **Devolução:**
  - O sistema controla a quantidade que ainda pode ser devolvida. Reembolso em dinheiro exige caixa aberto.
  - Pode virar crédito no cadastro do cliente ou um **vale-crédito** `VC…` válido por 30 dias, impresso com código CODE128 e usado depois como forma de pagamento.
- **Crediário:** só online; consulta e baixa, com recibo térmico.
- **Cadastros local-first** (v0.9.30): cliente, produto, preço e ajuste de estoque pela fila `catalog_outbox`, com novas tentativas após 15, 30 e 120 s. Uma rejeição faz rollback local.
- **Fiscal:** o PDV **não emite localmente**. Ele enfileira `fiscal_nfce_request`, o servidor autoriza e o DANFE vem de `/api/pdv/fiscal/[id]/danfe`.
- **Pagamento integrado (TEF/PIX):** feito por uma ponte local configurável (`localPaymentUrl/authorize`). O adaptador em nuvem **ainda não foi implementado**.
- **Hardware:**
  - Impressoras via PowerShell `Get-Printer`, mais uma impressora virtual de PDF. Impressão RAW via winspool, ESC/POS com 44 ou 65 colunas.
  - Gaveta.
  - Balança serial.
  - **Urano POP-S**: COM ou Bluetooth SPP, 8N2.
- **WhatsApp:** gera o PDF em Downloads e abre o `web.whatsapp.com`. O anexo é manual.

### 8.6 Renderer

- O `renderer/index.html` carrega o **`thorpdv.bundle.js`**: uma concatenação sem minificação dos 63 scripts listados em `renderer/index.source.html`, separados por `/* ---- arquivo.js ---- */`.
- Depois carrega scripts complementares com `defer`: consulta de produto, feedback de sync, personalização, central de operações, catálogo local-first, Urano POP-S e auditoria de sync.
- **Não há script de build do bundle no repositório.** Por isso, ao editar um fonte, é preciso atualizar o trecho correspondente no bundle à mão.
- **Atalhos de teclado:** a tela de venda (`redesign-v089.js`) mostra estes:
  - F2 Ações;
  - F3 Concluir venda;
  - F4 Configuração rápida;
  - F6 Desconto;
  - F7 Acréscimo;
  - F8 Cliente;
  - F9 Vendedor.

  Outras camadas redefinem as mesmas teclas: `app.js`, `sync-audit-v0947.js` (F6 como sincronização) e os atalhos de pagamento configuráveis, que por padrão vão de F7 a F11. Por isso F6 e F7 têm conflito, e o comportamento real precisa ser conferido com o app rodando.

### 8.7 Atualização (`updater.js`)

1. `check()` envia `currentVersion` para `/api/pdv/update/check`. O servidor escolhe a release, conforme a política do ThorControl. Uma versão menor que a atual é um **rollback**.
2. `install()` exige uma URL HTTPS e um SHA-256 de 64 caracteres hex, e aborta se houver fila pendente (`update_pending_sync`).
3. Baixa o instalador para `%TEMP%` e **confere o SHA-256**. Em divergência, apaga o arquivo e reporta.
4. Grava `pending-update.json`, com a sessão do operador cifrada e válida por 30 min.
5. Abre o helper visual PowerShell/WPF, que espera o app fechar, roda o NSIS `/S` e reabre o app. Se o helper falhar, usa um `.cmd` de reserva.
6. Depois de reiniciar, `finalizePending` valida a versão, sincroniza, retoma a sessão e reporta em `/api/pdv/update/report`.

---

## 9. Banco de dados (Supabase)

- **Migrations:** 144, de `20260807123000_init.sql` a `20261112104500_…`, com cerca de 18 mil linhas.
- **Convenção de nomes:** `YYYYMMDDHHMMSS_<tema>[_vNNN].sql`, em que o sufixo acompanha a versão do PDV ou do ERP.
- **RPCs versionadas pelo nome** (`pdv_pull_v4…v10`, `erp_product_save_v3…v6`, `erp_report_v3/v4`). As versões antigas continuam no banco por compatibilidade.

### 9.1 Baseline ausente

As migrations **assumem um banco que já existia**. Várias tabelas e funções centrais são alteradas pelas migrations, mas nenhum arquivo do repositório as cria:

- **Tabelas:**
  - PDV e caixa: `pdv_devices`, `private.pdv_device_credentials`, `pos_registers`, `pdv_sync_events`, `cash_sessions`, `cash_movements`.
  - Operadores e permissões: `staff_users`, `access_profiles`, `supervisor_authorizations`.
  - Preços e configuração: `price_tables`/`price_table_items`, `fiscal_settings`, `branch_settings`.
  - Bancos: `bank_accounts`, `bank_transactions`, `bank_billings`, `bank_file_homologations`, `reconciliation_matches`.
  - Vendas e compras: `receivable_receipts`, `purchases`/`purchase_items`, `product_groups`, `product_classes`, `sales_payment_methods`.
  - Sessões de gestão: `private.temp_users`, `private.temp_sessions`, `private.temp_user_context`.
- **Funções:** `private.management_has_permission`, `private.pdv_action_allowed`, `erp_pdv_generate_enrollment`, `erp_context`, `private.resolve_effective_price`, `private.cnab400_parse_return`.

**Consequência:** não é possível recriar o banco a partir do repositório. **Recomendação:** gerar um dump de schema do projeto de produção e versioná-lo como migration de baseline.

### 9.2 Modelo de dados por domínio

| Domínio | Tabelas principais |
|---|---|
| **Tenancy** | `profiles` (1:1 com `auth.users`), `tenants`, `tenant_members` (owner/admin/manager/cashier/operator/accountant), `companies` (CNPJ, regime) → `branches` (filiais, `is_headquarters`) |
| **Usuários e permissões** | `private.temp_users`/`temp_sessions`/`temp_user_context` (gestão), `staff_users` (operadores), `access_profiles` (permissões em JSON, `scope` PDV ou gestão) |
| **Cadastros** | `customers`, `suppliers` (triggers que validam CPF/CNPJ) |
| **Catálogo** | `products` (NCM, CEST, origem, `fiscal_profile` jsonb, custo/preço), `product_barcodes`, código interno + EAN "789" interno e etiqueta de balança (`private.product_code_counters`), composição, modificadores, unidades de compra, `supplier_product_links`, `price_tables`/`price_table_items`, imagens só como URL |
| **Estoque** | `inventory_balances`, `stock_movements`, `stock_locations`/`stock_location_balances`, `production_orders`. **Não há lotes, validade nem FEFO na `main`**; esse trabalho existe na branch `feature/thorgestao-lotes-validade` |
| **Vendas** | `sales`, `sale_items` (custo do momento gravado por trigger), `payments`, `sale_returns`/`_items`, `sales_orders`/`_items`, `sales_payment_terms`, `customer_store_credit_ledger`, `store_credit_vouchers`/`_movements`, `sales_management_audit` |
| **Caixa** | `cash_sessions`, `cash_movements` (motivo obrigatório), `cash_session_audit` (snapshot do fechamento), data comercial `private.pdv_business_date` |
| **Financeiro** | `financial_entries` (pagar e receber), `financial_settlements`, `bank_accounts`/`bank_transactions` (caixa interno), `financial_chart_accounts`, `financial_categories`, `cost_centers` |
| **Banco / CNAB** | `bank_billing_events`, `bank_webhook_events`, `private.bank_webhook_clients`/`_access_tokens`, `bank_cnab_configs`, `bank_cnab_remittance_files`/`_items`, `bank_cnab_return_files`/`_items` |
| **Fiscal** | `fiscal_documents` (`nfe`/`nfce`/`nfse`), `fiscal_document_events`, `fiscal_series`, `fiscal_pos_series`, `fiscal_danfe_settings`, `fiscal_cfops`, `fiscal_cfop_rules`, `private.fiscal_certificates` (PFX e senha cifrados), `private.fiscal_crypto_keys`, `private.fiscal_csc_credentials` |
| **PDV** | `pdv_devices` (online/offline/blocked/reconnect_required), `pos_registers`, `private.pdv_device_credentials`, `pdv_sync_events`, `pdv_catalog_mutations` |
| **Licenças** | `tenant_licenses` (status, módulos, limites, preços), `license_audit` |
| **ThorControl** | `private.platform_admins`, `platform_sessions`, `platform_pricing`, `private.pdv_releases`, `pdv_update_policies`, `pdv_update_events`, `crm_leads` |
| **Auditoria** | `management_audit_events` (imutável por trigger), captura genérica e específica por tabela, `product_history` (estoque e preço) |
| **BI** | `dashboard_user_preferences`, `report_studio_workbooks` |

**Recursos do Supabase não usados:** não há views, publications de realtime (o dashboard usa broadcast), buckets de storage nem cron/pg_net nas migrations.

### 9.3 RPCs principais

- **Sessão:** `temp_login`, `temp_session_status`, `temp_change_password`, `temp_bootstrap_once`, `temp_logout`.
- **PDV:**
  - Sync e licença: `pdv_enroll`, `pdv_pull_v10`, `pdv_sync_push` (até 100 eventos, idempotente), `pdv_recover_sync`, `pdv_license_status`.
  - Cadastros: `pdv_catalog_apply_v1`.
  - Caixa: `pdv_cash_preview_v3`, `pdv_cash_close_session`, `pdv_cash_rollover`.
  - Update: `pdv_update_check`/`_report`.
  - Internas: `private.pdv_process_sale`, `pdv_process_return`, `pdv_request_nfce`.
- **ERP:** `erp_list`, `erp_save`, `erp_context`, `erp_license_get`, `erp_screen_bootstrap_v1`, mais as famílias `erp_product_*`, `erp_stock_*`, `erp_party_*`, `erp_sales_*`, `erp_cash_*`, `erp_receivables_*`, `erp_financial_*`, `erp_bank_*`, `erp_cnab*`, `erp_fiscal_*`, `erp_nfe_*`, `erp_purchase_xml_*`, `erp_report_v4`, `erp_management_audit_list` e `erp_pdv_*`.
- **ThorControl:** `platform_*`, `control_crm_*`.
- **Fiscal (só service role):** `thorfiscal_claim_document` e `thorfiscal_claim_cancellation` devolvem o documento e o certificado decifrado à Edge Function.
- **Banco:** `bank_webhook_receive`, `private.process_bank_payment_event` (baixa automática).

### 9.4 Edge Functions (`supabase/functions/`)

| Função | Papel | Variáveis de ambiente |
|---|---|---|
| `thorfiscal-authorize` | Autoriza NFC-e na SEFAZ: chama `thorfiscal_claim_document`, lê o PFX (node-forge), assina o XML (`@brasil-fiscal/nfe`), gera o QR Code v3 e envia SOAP `NFeAutorizacao4` com mTLS (cadeia ICP-Brasil v10, timeout de 30 s). Grava protocolo e eventos. Valida IBS/CBS quando presentes; a exigência fica desligada por padrão | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SEFAZ_CA_BUNDLE_PEM` (opcional), `FORCE_IBSCBS_REQUIRED` |
| `thorfiscal-cancel` | Evento de cancelamento 110111 (janela de 30 min) via SVRS `RecepcaoEvento4` | as mesmas, sem o flag RTC |
| `bank-payment-webhook` | Webhook de pagamento Itaú (boleto e Pix): autentica por Bearer OAuth ou segredo compartilhado, normaliza o payload e chama `bank_webhook_receive` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `BANK_WEBHOOK_SECRET` |
| `itau-webhook-auth` | Endpoint OAuth `client_credentials` que o Itaú usa para obter token do webhook | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |

> ⚠️ O código web chama uma quinta Edge Function, **`itau-bolecode-production`** (em `bank-integrations-actions.ts` e `control/banking/actions.ts`), **que não está no repositório**. Ela existe apenas no projeto remoto ou ainda não foi implementada.

### 9.5 Linha do tempo das migrations

| Período | Temas |
|---|---|
| 07–08/08/2026 | Fundação multi-tenant, protocolo pull/push do PDV, preview de caixa, vendas e caixa, licenciamento |
| 09/08 | Cofre do certificado A1, NFC-e ThorFiscal, permissões e descontos do PDV, crédito de loja, código interno/EAN/balança, pedidos e venda a prazo |
| 10–12/08 | Recebíveis, locais de estoque, contas financeiras, conciliação, séries/DANFE/CFOP, cancelamento em 30 min, Update Center, provisionamento, caixa diário, licença por filial, dashboards |
| 13–18/08 | Report Studio, observabilidade do sync, Itaú (webhook/OAuth), CNAB 400, vale-crédito e devoluções, histórico de preço e estoque, central de auditoria, CRM |
| 23/08–05/09 | Imagens no catálogo, estrutura financeira gerencial, importação de XML, NF-e manual com CFOP automático, rodadas de performance, layout CNAB da Caixa |
| 04–12/11 | Reset de senha de cliente, catálogo local-first do PDV, endereço completo do cliente, remoção suave de terminal, histórico de recebíveis |

---

## 10. Fiscal (NF-e / NFC-e)

- **Configuração** (`/dashboard/fiscal/*`): emitente, NFC-e (CSC), séries, série por caixa, DANFE, CFOPs e matriz de CFOP (`fiscal_cfop_rules` + `private.resolve_nfe_cfop`). Há também um motor de CFOP no cliente (`nfe-cfop-engine.ts`).
- **Certificado A1** (`fiscal-certificate-actions.ts`):
  - O PFX (até 5 MB) é aberto no servidor Next com `node-forge`, que valida chave, CN, CNPJ, validade e fingerprint.
  - Depois vai para `erp_fiscal_certificate_save`, que guarda PFX e senha cifrados com `pgp_sym_encrypt` em `private.fiscal_certificates`.
- **NFC-e (PDV):**
  1. O PDV envia `fiscal_nfce_request` no push.
  2. `/api/pdv/push` chama `authorizeNfceDocument` (`src/lib/fiscal/thorfiscal.ts`), que aciona a Edge Function `thorfiscal-authorize`.
  3. O PDV recebe o resultado (cStat, protocolo, chave) e busca o DANFE em `/api/pdv/fiscal/[id]/danfe`.
- **NF-e modelo 55 (ERP):**
  - Rascunho a partir de uma venda (`erp_nfe_sale_draft_create`) ou manual (`erp_nfe_manual_draft_create_v2`), com preflight do destinatário.
  - Antes de emitir, há uma prévia do DANFE que não tem valor fiscal.
  - Transmissão via `fiscal-transmit-actions.ts` → `thorfiscal-authorize`.
- **Cancelamento:** até 30 min após a autorização, via `thorfiscal-cancel`, com motivo de 15 a 255 caracteres e supervisor.
- **Reforma Tributária (RTC):** `src/lib/fiscal/rtc-tax-table.ts` traz os 18 CSTs e 164 cClassTrib de IBS/CBS (IT 2025.002 v1.60). Os dados ficam no `products.fiscal_profile` (jsonb); não existe tabela dedicada de ICMS/RTC.
- **Regime:** CSOSN para CRT 1, 2 e 4; CST nos demais casos.
- **Ambientes SEFAZ:** homologação e produção, via SVRS. As URLs de QR Code e consulta usam o Piauí.
- **NFS-e:** só aparece no enum `document_type`. **Não está implementada.**

---

## 11. Financeiro e integrações bancárias

- **Contas a receber e a pagar:** todos os títulos ficam em `financial_entries`, e as baixas em `financial_settlements`. Telas: `ReceivablesWorkspaceV2` e `PayablesWorkspaceV2`. Recebíveis a prazo têm detalhe, baixa e estorno (`erp_term_receivable_*`).
- **Estrutura gerencial:** plano de contas, categorias e centros de custo (`erp_financial_structure_*`), mais os relatórios DRE e razão gerencial.
- **Contas bancárias:** inclui um caixa interno criado automaticamente. Transferências e lançamentos vão para o ledger, que é alimentado por triggers de movimentos de caixa e pagamentos.
- **Conciliação:** `erp_reconciliation_data` e `erp_reconcile`.
- **Itaú boleto com Pix:** emissão, consulta e simulação de pagamento (`erp_itau_*`).
  - Recebe webhook de pagamento com autenticação OAuth (`itau-webhook-auth`, `bank-payment-webhook`), e a baixa é automática.
  - Os boletos são impressos em `/financeiro/boleto/[itemId]`.
- **CNAB:**
  - **CNAB 400 do Itaú:** remessa, retorno e cálculo de nosso número, linha digitável e código de barras.
  - **CNAB 240 da Caixa:** modelos de layout.
  - **Homologação bancária:** tela `homologacao-bancaria`.
- **Caixa do PDV no ERP:** dashboard de caixa, detalhe do fechamento, reabertura e correção (`erp_cash_management_*`) e ponte entre o caixa do usuário do ERP e o do PDV.

---

## 12. Segurança e licenciamento

### 12.1 Modelo de acesso

- **RLS:**
  - **Padrão inicial:** `is_tenant_member(tenant_id)` em policies `FOR ALL`.
  - **Padrão predominante:** RLS ligado, **nenhuma policy** e `revoke all from anon, authenticated`, com o acesso só por RPCs `SECURITY DEFINER` (`search_path` fixo `public, private, extensions`).
- **Resolução de token nas RPCs:**

| Função | Quem resolve |
|---|---|
| `private.resolve_temp_context` | sessão de gestão; também valida a licença |
| `private.resolve_pdv_device` | dispositivo PDV; exige o módulo `pdv` ativo |
| `private.resolve_platform_admin` | administrador do ThorControl |

- **Permissões por ação:** `private.pdv_staff_permissions`, `private.management_has_permission` e `private.pdv_action_allowed`, que também controlam os limites de desconto.
- **Schema `private`:** guarda segredos e sessões e não é exposto pela API.
- **Service role:** só nas Edge Functions. O app web não usa a service role.
- **Auditoria:** `management_audit_events` é imutável e tem redação de campos sensíveis, nível de risco e `correlation_id`.

### 12.2 Licenciamento

O licenciamento é gerido no ThorControl e fica em `tenant_licenses`, com histórico em `license_audit`:
- **Status:** `trial`, `active`, `suspended` (bloqueio imediato do Gestão e do PDV) e `cancelled`.
- **Limites:** usuários do Gestão (`management_user_limit`), terminais PDV (`pdv_terminal_limit`) e unidades (`branch_limit`, contando a Matriz). Também guarda `expires_at`, `plan_name` e `monthly_amount`.
- **15 módulos:** people, sales, products, pricing, stock, purchases, finance, fiscal, production, reports, administration, branches, integrations, support e pdv.
- **Endereços das bases:** o domínio principal fica em ThorControl → Domínios. Em domínio próprio a base abre em `cliente.dominio.com.br`; com o endereço da Vercel, em `cliente-projeto.vercel.app`, porque ela não aceita um nível a mais. A regra está em `private.platform_address`/`platform_subdomain` (migração `20261229110000`) e em `src/lib/tenant/address.ts`. O cadastro na Vercel é feito por `src/lib/vercel-domains.ts` ao criar base, trocar domínio ou salvar a loja. Em domínio próprio, basta um registro `CNAME *` no DNS; não é preciso trocar os nameservers. Endereços antigos não são removidos da Vercel.
- **Módulos opcionais (desligados até serem ativados):** `digital_retail` (Varejo Digital) e `self_service` (Autoatendimento). A lista fica em `src/lib/license-modules.ts`.
- **Modelos da loja online (Varejo Digital):** 10 gerais em `src/lib/digital-retail/templates.ts` e 29 por nicho em `niche-templates.ts` (só dados: cores, fontes, textos e formato). O campo `layout` define a página: `simple`, `complete` (vitrine com faixas, categorias, carrosséis e rodapé em colunas) ou `menu` (cardápio por seção, para food). O nicho e o segmento em `src/lib/niches.ts` escolhem o modelo inicial, e o editor (Aparência) sugere os do nicho. Os textos do modelo valem até o lojista escrever os dele. Horário, endereço, Instagram e Facebook ficam em `content` e não exigem migração.
- **Onde é aplicado:** `proxy.ts` (rotas web), menu do `AdvancedShell`, `pdvLicenseGuard` (API do PDV), `device-access-v133.js` (PDV) e triggers de limite no banco.
- **Planos no site público:** Básico R$ 99,90, Intermediário R$ 149,90 e Avançado R$ 199,90, fixos no código de `src/app/page.tsx`.

### 12.3 Ativação do PDV

1. No ThorGestão (`administrativo/pdv-desktop`), `erp_pdv_generate_enrollment` gera um código de uso único.
2. O PDV envia o código e o `machineId` (SHA-256 de hostname, plataforma e MACs) para `/api/pdv/enroll`.
3. Recebe o `device_token`. No banco, o token fica só como hash; no PC, cifrado com DPAPI.
4. O terminal pode ser bloqueado, reconectado ou removido (remoção suave) pelo ThorGestão.

---

## 13. CI/CD, releases e deploy

### 13.1 Workflows (`.github/workflows/`)

| Workflow | Gatilho | Função |
|---|---|---|
| `ci.yml` | push em `main`/`feat/v1-foundation`, PR para `main` | `npm install` → `typecheck` → `build` → `lint` (Node 22, variáveis de mentira) |
| `pdv-desktop.yml` | push em `main` que toca `desktop-pdv/**`, ou manual | **Release oficial do Desktop:** `node --check`, build NSIS, `.sha256`, GitHub Release `pdv-v<versão>` (nunca sobrescreve uma release existente) |
| `pdv-catalog-tests.yml` | PR que toca o desktop ou o catálogo | Testes `node --test` do catálogo local-first |
| `pdv-catalog-staging.yml` | manual (environment `staging`) | Aplica a migration v0930 e roda o smoke test SQL no staging. **É o único workflow que mexe em banco** |
| `pdv-windows-homologacao.yml` | PR que toca o desktop | Testes e build de homologação (artifact), com a versão do `package.json` |
| `pdv-release-checksum-readback.yml` | push no próprio arquivo | Grava o SHA-256 em `release-metadata/` (abandonado em 0.8.84) |
| `restore-exe079-runtime.yml`, `build-exe079-rc*.yml` (5) | push no próprio arquivo | Recuperação histórica do runtime 0.8.79 (obsoletos) |
| `oneoff-*.yml` (8) | push no próprio arquivo | Rodam uma vez um script Python de patch (`.github/scripts/`, `scripts/`) e fazem commit direto em `main`. Rodar de novo falha de propósito |

### 13.2 Release do Desktop

1. Aumentar `version` em `desktop-pdv/package.json`.
2. Fazer merge em `main`. O `pdv-desktop.yml` publica a release `pdv-v<versão>` com o `.exe` e o `.sha256`.
3. **No ThorControl, Update Center:** cadastrar a versão com:
   - canal `stable` ou `pilot`;
   - status `published` ou `draft`;
   - a URL HTTPS do instalador e o SHA-256;
   - notas divididas em MUDANÇAS, MELHORIAS e CORREÇÕES.
4. Definir a política de rollout:
   - escopo `global`, `tenant` ou `device` (prioridade: device > tenant > global);
   - modo `notify` ou `mandatory`;
   - escolher uma versão anterior faz rollback.

### 13.3 Web e banco

- **Web:** a integração nativa Vercel↔GitHub faz o deploy de `main` no projeto `thorpdv` (`https://thorpdv.vercel.app`). Os arquivos `.deploy-trigger-*`, `.vercel-deploy-trigger` e `.vercel-redeploy` existem só para forçar um novo deploy.
- **Supabase:** **não há deploy automatizado** de migrations nem de Edge Functions. Ambos são aplicados manualmente (CLI ou MCP), e a única exceção é o staging do catálogo.
- **Ambientes:** produção (`main` + Vercel + Supabase), `staging` (GitHub Environment) e homologação Windows (artifacts).
- **Ordem de publicação recomendada** (`docs/pdv-cadastros-local-first-v0930.md`): migration em homologação → API → perfis → build do PDV.

---

## 14. Variáveis de ambiente e segredos

> Os valores nunca devem ir para o repositório. Abaixo estão só os nomes.

| Variável | Onde | Uso |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Web | URL do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Web | Chave publicável (anon) |
| `NEXT_PUBLIC_APP_URL` | Web | URL pública da aplicação |
| `SUPABASE_SERVICE_ROLE_KEY` | `.env.example` / Edge Functions | Está no `.env.example`, mas **não é usada pelo app web**; só pelas Edge Functions. Nunca usar com o prefixo `NEXT_PUBLIC_` |
| `THORPDV_CATALOG_MUTATIONS_ENABLED` | Web | `true` habilita `/api/pdv/catalog-mutation` |
| `THORPDV_API_URL` | Desktop | Servidor da API (padrão: produção) |
| `THOR_VERCEL_TOKEN`, `THOR_VERCEL_TEAM`, `THOR_VERCEL_PROJECT` | App web (só servidor) | Cadastro automático dos endereços das bases e lojas na Vercel. Token criado em Account Settings → Tokens; time é o ID `team_...`; projeto é opcional (padrão: o próprio projeto). Sem o token, o cadastro na Vercel é manual |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions | Acesso administrativo |
| `SEFAZ_CA_BUNDLE_PEM` | Edge Functions | Cadeia de certificados SEFAZ adicional (opcional) |
| `FORCE_IBSCBS_REQUIRED` | Edge Functions | Torna IBS/CBS obrigatório |
| `BANK_WEBHOOK_SECRET` | Edge Functions | Segredo compartilhado do webhook bancário |
| `THORPDV_STAGING_DB_URL` | GitHub (env `staging`) | Conexão com o banco de staging |

`src/lib/supabase/config.ts` tem **URL e chave publicável de reserva fixas no código**, usadas quando as variáveis faltam.

---

## 15. Convenções do código

- **Versionamento por sufixo** em arquivos, RPCs e migrations (`-v070`, `_v4`, `-v0930`). Uma versão nova costuma conviver com a anterior em vez de substituí-la.
- **Web:**
  - Componentes client se chamam `XxxWorkspace`; as server actions ficam em `xxx-actions.ts`.
  - As RPCs devolvem `{ ok, error, … }`.
  - As classes CSS seguem `erp-module-*`.
- **Desktop:** os módulos se chamam `installXxxVnnn(ThorAgent, Store)` e funcionam por wrapper do método original. Alguns têm flag de guarda (`__xxxVnnn`).
- **Patches automatizados:** scripts Python que substituem trechos exatos de texto ("anchor"), rodados uma vez por workflow `oneoff-*`.
- **ESLint:** `eslint-config-next` (core-web-vitals + typescript). Ignora `desktop-pdv/**` e `supabase/functions/**`.
- **TypeScript:** modo strict, alias `@/*` → `src/*`, exclui `supabase/functions`.
- **Fuso operacional:** `America/Fortaleza`.

---

## 16. Testes

| Onde | O que cobre |
|---|---|
| `desktop-pdv/tests/catalog-local-first-v0930.test.js` | 14 testes com `node:test` e SQLite real. Cobrem o catálogo local-first: validação, outbox, permissões, ACK perdido, rollback, versão esperada de preço e barreira de dependência |
| `supabase/tests/pdv_catalog_v0930_smoke.sql` | Smoke test transacional que roda só em staging: confere a existência da RPC e da tabela, o RLS e que um token inválido é recusado |
| CI web | Só typecheck, lint e build. **Não há testes automatizados do app web** |

Não há testes de venda, caixa, sync, updater, renderer ou Edge Functions.

---

## 17. Dívida técnica e riscos conhecidos

Itens em ordem aproximada de impacto, para orientar o trabalho:

**Banco e infraestrutura**
1. **Baseline do banco ausente:** não dá para recriar o banco a partir do repositório (ver 9.1).
2. **Edge Function `itau-bolecode-production` fora do repositório.**
3. **Deploy manual** de migrations e Edge Functions; não há `config.toml`.

**PDV Desktop**
4. **Patch instalado duas vezes:** `operations-server-v125` é instalado em `agent/bootstrap-v125.js` e de novo em `main-v090.js`, sem guarda.
5. **Guarda de licença incompleta no PDV:** `catalogLocalSave` foi instalado depois de `device-access-v133`, então não passa por `requireDeviceAccess`. O envio continua barrado no transporte.
6. **Build do Desktop não reprodutível:** `electron` e `electron-builder` estão em `latest`.
7. **Bundle do renderer mantido à mão**, sem script de build. Há 13 JS e cerca de 15 CSS órfãos.
8. **Atalhos de teclado conflitantes** entre camadas.
9. **Segurança do renderer:** não há CSP, a janela principal usa `sandbox: false`, o renderer usa muito `innerHTML` e o token pode ficar em `plain:` se o `safeStorage` estiver indisponível.

**API e app web**
10. **Rotas do PDV sem `pdvLicenseGuard`:** `recover`, `operations`, `cash/*`, `update/*`, `fiscal/cancel` e as rotas SmartPOS. Nas SmartPOS, o token também vai no corpo, não no header.
11. **Outros pontos de segurança na web:**
    - `/api/diagnostics/supabase` é pública.
    - URL e chave do Supabase estão fixas no código como reserva.
    - `/api/health` e `/api/release` informam versões fixas e desatualizadas.
12. **Código morto e duplicado:**
    - workspaces não referenciados (`sale-workspace.tsx`, `bank-cnab-*-workspace.tsx`, `fiscal-workspace.tsx`, `dashboard-client.tsx`…);
    - CSS vazios ou sem import;
    - dois `erpFiscalSend` com implementações diferentes;
    - rotas de CEP duplicadas;
    - helpers `token()`/`rpc()` copiados em cada arquivo de actions.
13. **Scripts em `public/` alterando o DOM do React:** quebram facilmente quando o markup muda.

**Nomes, cobertura e documentação**
14. **Nomes legados:** o cookie de produção se chama `thorpdv_test_session` e as funções de sessão, `temp_*`.
15. **Cobertura de testes mínima** (ver seção 16).
16. **Documentos desatualizados em `docs/`** (ver seção 18).

---

## 18. Índice dos documentos em `docs/`

| Documento | Conteúdo | Situação em relação ao código |
|---|---|---|
| [`ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Arquitetura V1 (Next/Vercel, Supabase, multi-tenant) | **Desatualizado:** chama de "futuros" os gateways fiscal e de pagamento, que já existem; não cobre Desktop, ThorControl nem licenças |
| [`INFRASTRUCTURE.md`](docs/INFRASTRUCTURE.md) | GitHub, Vercel, Supabase (07/08/2026) | **Desatualizado:** cita outro dono do repositório e diz que o Supabase ainda não foi criado |
| [`PDV_DESKTOP_ARCHITECTURE.md`](docs/PDV_DESKTOP_ARCHITECTURE.md) | Desktop, ThorAgent, ativação, eventos, conflitos | Atual no conceito. Diverge em dois pontos: o código não emite `customer_upsert` e `cash_movement` só aceita `supply`/`withdrawal` |
| [`SMARTPOS_INTEGRATIONS.md`](docs/SMARTPOS_INTEGRATIONS.md) | Estratégia SmartPOS por adquirente (Stone, PagBank, Getnet, Cielo LIO, Rede, TON) | A API existe; o app Android não está no repositório |
| [`commercial-v070.md`](docs/commercial-v070.md) | Pedido de venda, venda a prazo, suprimento e sangria, pré-venda | Atual |
| [`THORPDV_DAILY_CASH_V084.md`](docs/THORPDV_DAILY_CASH_V084.md) | Caixa diário por terminal e data operacional | Atual |
| [`fechamento-cego-thorgestao-pdv.md`](docs/fechamento-cego-thorgestao-pdv.md) | Contrato do fechamento cego | Parcial. O código tenta ESC/POS RAW primeiro e usa HTML se falhar, o inverso do que o documento diz |
| [`pdv-cadastros-local-first-v0930.md`](docs/pdv-cadastros-local-first-v0930.md) | Cadastros local-first no PDV | Atual. O código tenta de novo após 15, 30 e 120 s, não a cada 30 s como diz o documento |
| [`windows-sync-history-progress-acceptance.md`](docs/windows-sync-history-progress-acceptance.md) | Especificação do histórico de sync (issue #34) | Especificação, implementada só em parte |
