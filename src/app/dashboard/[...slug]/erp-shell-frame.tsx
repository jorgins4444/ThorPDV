'use client';

import { moduleAllowed, OPT_IN_MODULES } from '@/lib/license-modules';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { erpLicenseGet, erpNicheGet } from './license-actions';
import { nicheHiddenScreens } from '@/lib/niches';
import { activePathAliases, advancedMenu, dashboardLink, groupLinks, searchableLinks, settingsGroup, type MenuGroup, type MenuLink } from './advanced-menu';
import { ErpIcon, type ErpIconName } from './erp-icons';
import styles from './erp-shell.module.css';

export type ErpIdentity = {
  email: string | null;
  companyName: string | null;
  branchName: string | null;
  isHeadquarters: boolean;
};

export type ErpBreadcrumb = { group: string; label: string; href: string; icon: ErpIconName };

type ShellContextValue = {
  identity: ErpIdentity | null;
  /** Grupo e item do menu da tela atual; null no Dashboard ou em rota fora do menu. */
  breadcrumb: ErpBreadcrumb | null;
  reportActivePath: (path: string) => void;
};

const ShellContext = createContext<ShellContextValue | null>(null);

export function useErpShell() {
  return useContext(ShellContext);
}

const LICENSE_CACHE_KEY = 'thor:license:modules:v2';
const LICENSE_CACHE_TTL = 5 * 60 * 1000;
const COLLAPSED_KEY = 'thor:sidebar:collapsed';
const FOCUS_ROUTES = ['/dashboard/vendas/nova'];
/** Sem o menu do sistema: impressão e o gerenciador do totem, que tem menu próprio. */
const BARE_ROUTES = ['/dashboard/financeiro/boleto/', '/dashboard/autoatendimento'];
const prefetchedRoutes = new Set<string>();

function pathMatches(activePath: string, href: string) {
  return activePath === href || activePath.startsWith(`${href}/`);
}

function bestMatch(links: MenuLink[], activePath: string) {
  return links.filter(link => pathMatches(activePath, link.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}

function normalize(text: string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function filterGroup(group: MenuGroup, allowed: (link: MenuLink) => boolean): MenuGroup {
  return { ...group, sections: group.sections.map(section => ({ ...section, items: section.items.filter(allowed) })).filter(section => section.items.length > 0) };
}

function findBreadcrumb(groups: MenuGroup[], activeHref: string | null): ErpBreadcrumb | null {
  if (!activeHref || activeHref === dashboardLink.href) return null;
  for (const group of groups) {
    const link = groupLinks(group).find(item => item.href === activeHref);
    if (link) return { group: group.label, label: link.label, href: link.href, icon: group.icon };
  }
  return null;
}

function FastLink({ href, className, children, onClick, title }: { href: string; className?: string; children: ReactNode; onClick?: () => void; title?: string }) {
  const router = useRouter();
  const warm = useCallback(() => {
    if (prefetchedRoutes.has(href)) return;
    prefetchedRoutes.add(href);
    router.prefetch(href);
  }, [href, router]);
  return <Link href={href} className={className} prefetch={false} title={title} onMouseEnter={warm} onFocus={warm} onTouchStart={warm} onClick={onClick}>{children}</Link>;
}

type LicenseView = { modules: Record<string, boolean>; niche: string; segment: string };

function useLicensedModules() {
  const [licensed, setLicensed] = useState<LicenseView | null>(null);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(LICENSE_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as { expires?: number } & Partial<LicenseView>;
        if ((cached.expires ?? 0) > Date.now() && cached.modules) {
          setLicensed({ modules: cached.modules, niche: cached.niche ?? '', segment: cached.segment ?? '' });
          return;
        }
        sessionStorage.removeItem(LICENSE_CACHE_KEY);
      }
    } catch {}
    let alive = true;
    void Promise.all([erpLicenseGet(), erpNicheGet()]).then(([result, niche]) => {
      if (!alive) return;
      const active = result.ok && (result.status === 'active' || result.status === 'trial');
      const view: LicenseView = { modules: active ? result.modules : {}, niche: niche.niche, segment: niche.segment };
      setLicensed(view);
      try { sessionStorage.setItem(LICENSE_CACHE_KEY, JSON.stringify({ expires: Date.now() + LICENSE_CACHE_TTL, ...view })); } catch {}
    });
    return () => { alive = false; };
  }, []);
  return licensed;
}

function MenuGroupView({ group, activeHref, expanded, collapsed, onToggle }: { group: MenuGroup; activeHref: string | null; expanded: boolean; collapsed: boolean; onToggle: () => void }) {
  const links = groupLinks(group);
  const groupActive = links.some(link => link.href === activeHref);
  return <div className={`erp-module-group ${groupActive ? 'active-group' : ''} ${expanded ? 'expanded' : ''}`}>
    <button type="button" aria-expanded={expanded} onClick={onToggle} title={collapsed ? group.label : undefined}>
      <span className={`erp-menu-icon ${styles.icon}`}><ErpIcon name={group.icon}/></span>
      <span className="erp-menu-label">{group.label}</span>
      <span className="erp-menu-arrow" aria-hidden="true">›</span>
    </button>
    <div className={`erp-module-submenu-shell ${expanded ? 'open' : ''}`} aria-hidden={!expanded}>
      <div className="erp-module-submenu-clip">
        <div className="erp-module-submenu">
          {group.sections.map((section, index) => <div key={section.title ?? index} className={styles.section}>
            {section.title && <span className={styles.sectionTitle}>{section.title}</span>}
            {section.items.map(link => <FastLink key={link.href} href={link.href} className={activeHref === link.href ? 'active' : ''}><span className="erp-submenu-dot"/>{link.label}</FastLink>)}
          </div>)}
        </div>
      </div>
    </div>
  </div>;
}

function CommandPalette({ open, onClose, links }: { open: boolean; onClose: () => void; links: Array<MenuLink & { group: string }> }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);

  const results = useMemo(() => {
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    const scored = links.map(link => {
      const label = normalize(link.label);
      const haystack = `${label} ${normalize(link.group)} ${normalize(link.keywords ?? '')}`;
      if (!terms.every(term => haystack.includes(term))) return null;
      const score = terms.length === 0 ? 0 : label.startsWith(terms[0]) ? 0 : label.includes(terms[0]) ? 1 : 2;
      return { link, score };
    }).filter((item): item is { link: MenuLink & { group: string }; score: number } => item !== null);
    return scored.sort((a, b) => a.score - b.score).slice(0, 12).map(item => item.link);
  }, [links, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setCursor(0);
  }, [open]);

  useEffect(() => { setCursor(0); }, [query]);

  if (!open) return null;

  const go = (link: MenuLink | undefined) => {
    if (!link) return;
    onClose();
    router.push(link.href);
  };

  return <div className={styles.overlay} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={styles.palette} role="dialog" aria-modal="true" aria-label="Buscar tela">
      <div className={styles.paletteInput}>
        <ErpIcon name="search" size={18}/>
        <input
          autoFocus
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Buscar tela: contas a receber, NF-e, curva ABC…"
          aria-label="Buscar tela"
          aria-controls="erp-palette-results"
          aria-activedescendant={results[cursor] ? `erp-palette-${cursor}` : undefined}
          onKeyDown={event => {
            if (event.key === 'ArrowDown') { event.preventDefault(); setCursor(value => Math.min(value + 1, results.length - 1)); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); setCursor(value => Math.max(value - 1, 0)); }
            else if (event.key === 'Enter') { event.preventDefault(); go(results[cursor]); }
            else if (event.key === 'Escape') { event.preventDefault(); onClose(); }
          }}
        />
        <kbd>Esc</kbd>
      </div>
      <ul id="erp-palette-results" className={styles.results} role="listbox" aria-label="Telas encontradas">
        {results.length === 0 && <li className={styles.empty}>Nenhuma tela encontrada para “{query}”.</li>}
        {results.map((link, index) => <li
          key={link.href}
          id={`erp-palette-${index}`}
          role="option"
          aria-selected={index === cursor}
          className={index === cursor ? styles.resultActive : styles.result}
          onMouseEnter={() => setCursor(index)}
          onMouseDown={event => { event.preventDefault(); go(link); }}
        >
          <span>{link.label}</span><small>{link.group}</small>
        </li>)}
      </ul>
    </div>
  </div>;
}

export function ErpShellFrame({ identity, children }: { identity: ErpIdentity | null; children: ReactNode }) {
  const pathname = usePathname() ?? '/dashboard';
  const licensed = useLicensedModules();
  const [override, setOverride] = useState<{ pathname: string; value: string } | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const reportActivePath = useCallback((path: string) => {
    setOverride(current => current?.pathname === pathname && current.value === path ? current : { pathname, value: path });
  }, [pathname]);

  const activePath = override?.pathname === pathname ? override.value : (activePathAliases[pathname] ?? pathname);

  const allowed = useCallback((link: MenuLink) => link.module === 'dashboard' || (licensed === null ? !OPT_IN_MODULES.has(link.module) : moduleAllowed(licensed.modules, link.module)), [licensed]);
  // O nicho só tira telas do menu; elas seguem na busca (Ctrl K) e pelo endereço.
  const hiddenByNiche = useMemo(() => nicheHiddenScreens(licensed?.niche, licensed?.segment), [licensed]);
  const inMenu = useCallback((link: MenuLink) => allowed(link) && !hiddenByNiche.has(link.href), [allowed, hiddenByNiche]);
  const visibleMenu = useMemo(() => advancedMenu.map(group => filterGroup(group, inMenu)).filter(group => group.sections.length > 0), [inMenu]);
  const visibleSettings = useMemo(() => filterGroup(settingsGroup, allowed), [allowed]);
  const allVisible = useMemo(() => [...visibleMenu, visibleSettings].flatMap(groupLinks), [visibleMenu, visibleSettings]);
  const activeHref = useMemo(() => bestMatch([dashboardLink, ...allVisible], activePath), [allVisible, activePath]);
  const activeGroup = useMemo(() => [...visibleMenu, visibleSettings].find(group => groupLinks(group).some(link => link.href === activeHref))?.key ?? null, [visibleMenu, visibleSettings, activeHref]);
  const paletteLinks = useMemo(() => searchableLinks().filter(allowed), [allowed]);

  const breadcrumb = useMemo(() => findBreadcrumb([...visibleMenu, visibleSettings], activeHref), [visibleMenu, visibleSettings, activeHref]);

  // Menu recolhido: lido depois de montar para não divergir do HTML do servidor.
  const [savedCollapsed, setSavedCollapsed] = useState(false);
  useEffect(() => { try { setSavedCollapsed(localStorage.getItem(COLLAPSED_KEY) === '1'); } catch {} }, []);
  // Telas de caixa (Nova Venda) abrem com o menu recolhido para dar espaço ao PDV.
  // Expandir ali vale só para a visita atual e não muda a preferência salva.
  const focusRoute = FOCUS_ROUTES.some(route => pathname.startsWith(route));
  const [focusExpanded, setFocusExpanded] = useState<{ path: string; open: boolean } | null>(null);
  const collapsed = focusRoute ? !(focusExpanded?.path === pathname && focusExpanded.open) : savedCollapsed;
  const toggleCollapsed = useCallback(() => {
    if (focusRoute) {
      setFocusExpanded(current => ({ path: pathname, open: !(current?.path === pathname && current.open) }));
      return;
    }
    setSavedCollapsed(value => {
      const next = !value;
      try { localStorage.setItem(COLLAPSED_KEY, next ? '1' : '0'); } catch {}
      return next;
    });
  }, [focusRoute, pathname]);

  // No celular o menu fica fechado e abre pelo botão; trocar de tela fecha de novo.
  const [phoneMenu, setPhoneMenu] = useState<string | null>(null);
  const phoneOpen = phoneMenu === pathname;

  const [openGroup, setOpenGroup] = useState<string | null>(activeGroup);
  useEffect(() => { if (activeGroup) setOpenGroup(activeGroup); }, [activeGroup]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(value => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const contextValue = useMemo(() => ({ identity, breadcrumb, reportActivePath }), [identity, breadcrumb, reportActivePath]);

  if (BARE_ROUTES.some(route => pathname.startsWith(route))) {
    return <ShellContext.Provider value={contextValue}>{children}</ShellContext.Provider>;
  }

  const branchLabel = identity?.branchName || (identity?.isHeadquarters ? 'Matriz' : null);
  const toggle = (key: string) => {
    // Com o menu recolhido, clicar num grupo abre o menu já com o grupo expandido.
    if (collapsed) { toggleCollapsed(); setOpenGroup(key); return; }
    setOpenGroup(current => current === key ? null : key);
  };

  return <ShellContext.Provider value={contextValue}>
    <main className={`erp-module-shell ${collapsed ? styles.collapsed : ''}`}>
      <aside className={`erp-module-sidebar ${phoneOpen ? '' : styles.phoneClosed}`}>
        <button type="button" className={styles.phoneButton} onClick={() => setPhoneMenu(phoneOpen ? null : pathname)} aria-expanded={phoneOpen}>{phoneOpen ? 'Fechar menu' : 'Menu'}</button>
        <button type="button" className={styles.collapseButton} onClick={toggleCollapsed} aria-pressed={collapsed} aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'} title={collapsed ? 'Expandir menu' : 'Recolher menu'}>
          <ErpIcon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={16}/>
        </button>
        <FastLink href="/dashboard" className="erp-module-logo"><span>ϟ</span><small className={styles.logoText}> THOR<b>PDV</b></small></FastLink>
        <button type="button" className={styles.searchButton} onClick={() => setPaletteOpen(true)} aria-haspopup="dialog" title={collapsed ? 'Buscar tela (Ctrl K)' : undefined}>
          <ErpIcon name="search"/><span>Buscar tela</span><kbd>Ctrl K</kbd>
        </button>
        <nav aria-label="Menu principal">
          <FastLink href="/dashboard" className={activeHref === '/dashboard' ? 'active' : ''} title={collapsed ? 'Dashboard' : undefined}>
            <span className={`erp-menu-icon ${styles.icon}`}><ErpIcon name="home"/></span><span className="erp-menu-label">Dashboard</span>
          </FastLink>
          {visibleMenu.map(group => <MenuGroupView key={group.key} group={group} activeHref={activeHref} expanded={!collapsed && openGroup === group.key} collapsed={collapsed} onToggle={() => toggle(group.key)}/>)}
          {visibleSettings.sections.length > 0 && <>
            <hr className={styles.divider}/>
            <MenuGroupView group={visibleSettings} activeHref={activeHref} expanded={!collapsed && openGroup === visibleSettings.key} collapsed={collapsed} onToggle={() => toggle(visibleSettings.key)}/>
          </>}
        </nav>
        <div className="erp-module-branch">
          <small>Estabelecimento</small>
          <strong>{branchLabel ?? 'Thor Gestão'}</strong>
          {identity?.companyName && <span>{identity.companyName}</span>}
        </div>
      </aside>
      {children}
    </main>
    <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} links={paletteLinks}/>
  </ShellContext.Provider>;
}
