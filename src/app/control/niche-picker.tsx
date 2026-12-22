'use client';

import { NICHES, findNiche, nicheHiddenScreens, nicheModules } from '@/lib/niches';

export type NicheChoice = { niche: string; segment: string };

type Props = {
  value: NicheChoice;
  /** Recebe o novo nicho e, quando houver, os módulos sugeridos (null = "Completo", não mexe nos módulos). */
  onChange: (value: NicheChoice, modules: Record<string, boolean> | null) => void;
  /** Pergunta antes de trocar os módulos já marcados (edição de licença). */
  confirmModules?: boolean;
};

export const SCREEN_NAMES: Record<string, string> = {
  '/dashboard/modificadores': 'Modificadores',
  '/dashboard/produtos/atributos': 'Atributos',
  '/dashboard/produtos/marcas': 'Marcas',
  '/dashboard/estoque/producao': 'Produção / Cozinha',
  '/dashboard/classes': 'Classes',
  '/dashboard/compras/xml': 'Entrada NF-e por XML',
  '/dashboard/estoque/inventario': 'Inventário',
  '/dashboard/estoque/transferencias': 'Transferências',
};

export default function NichePicker({ value, onChange, confirmModules }: Props) {
  const niche = findNiche(value.niche);
  const hidden = [...nicheHiddenScreens(value.niche, value.segment)].map(path => SCREEN_NAMES[path] ?? path);

  function pick(next: NicheChoice) {
    const modules = nicheModules(next.niche, next.segment);
    if (modules && confirmModules && !window.confirm('Aplicar os módulos sugeridos para este nicho? Os módulos marcados agora serão substituídos (você ainda pode ajustar antes de salvar).')) {
      onChange(next, null);
      return;
    }
    onChange(next, modules);
  }

  return (
    <div className="niche-picker">
      <div className="form-grid">
        <label>
          Nicho do cliente
          <select value={value.niche} onChange={e => pick({ niche: e.target.value, segment: '' })}>
            <option value="">Completo (todos os módulos e telas)</option>
            <optgroup label="Nichos principais">
              {NICHES.filter(n => n.group === 'principal').map(n => <option key={n.id} value={n.id}>{n.name}</option>)}
            </optgroup>
            <optgroup label="Outros nichos">
              {NICHES.filter(n => n.group === 'outros').map(n => <option key={n.id} value={n.id}>{n.name}</option>)}
            </optgroup>
          </select>
        </label>
        <label>
          Subcategoria
          <select value={value.segment} disabled={!niche} onChange={e => pick({ niche: value.niche, segment: e.target.value })}>
            <option value="">{niche ? 'Geral do nicho' : '—'}</option>
            {niche?.segments.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      </div>
      <p className="niche-note">
        {niche
          ? <>Os módulos abaixo foram marcados para <b>{niche.name}</b>; ligue ou desligue o que quiser. {hidden.length > 0 && <>Telas fora do menu: {hidden.join(', ')}.</>}</>
          : 'Sem nicho, a base vê todo o sistema, como sempre.'}
      </p>
    </div>
  );
}
