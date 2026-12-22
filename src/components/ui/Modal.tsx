'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

export type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  /** Botões do rodapé (`erp-modal-actions`). */
  footer?: ReactNode;
  children?: ReactNode;
};

/** Janela modal padrão: fecha com Esc, clique fora ou no ×, e prende o foco ao abrir. */
export function Modal({ open, onClose, title, description, footer, children }: ModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  // Guarda o onClose mais recente sem refazer o efeito a cada render (evita roubar o foco ao digitar).
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onCloseRef.current(); };
    document.addEventListener('keydown', onKey);
    const first = dialogRef.current?.querySelector<HTMLElement>('input, select, textarea, button:not([data-modal-close])');
    (first ?? dialogRef.current)?.focus();
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, [open]);

  if (!open) return null;
  return (
    <div className="erp-modal-backdrop" onMouseDown={onClose}>
      <div ref={dialogRef} className="erp-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onMouseDown={event => event.stopPropagation()}>
        <div className="erp-modal-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description != null && <p>{description}</p>}
          </div>
          <button type="button" data-modal-close aria-label="Fechar" onClick={onClose}>×</button>
        </div>
        <div style={{ padding: '16px 18px' }}>
          {children}
          {footer != null && <div className="erp-modal-actions">{footer}</div>}
        </div>
      </div>
    </div>
  );
}
