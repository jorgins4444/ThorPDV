'use client';

import { useEffect, useState } from 'react';
import { applyTheme, DEFAULT_THEME, isThemeId, THEME_STORAGE_KEY, THEMES, type ThemeId } from '@/lib/themes';
import styles from './themes.module.css';

export function ThemePicker() {
  const [current, setCurrent] = useState<ThemeId>(DEFAULT_THEME);
  const [message, setMessage] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (isThemeId(saved)) setCurrent(saved);
    } catch {}
  }, []);

  function choose(id: ThemeId) {
    applyTheme(id);
    setCurrent(id);
    setMessage(`Tema "${THEMES.find(theme => theme.id === id)?.name}" aplicado em todas as telas.`);
  }

  return <section className="erp-module-card">
    <div className="erp-advanced-head">
      <h2>Personalizar tema</h2>
      <p>Clique em um tema para aplicá-lo na hora. A troca não altera nenhum dado do sistema.</p>
    </div>
    {message && <p className={styles.message} role="status">{message}</p>}
    <div className={styles.grid} role="radiogroup" aria-label="Temas disponíveis">
      {THEMES.map(theme => {
        const active = theme.id === current;
        return <button
          key={theme.id}
          type="button"
          role="radio"
          aria-checked={active}
          className={`${styles.option} ${active ? styles.active : ''}`}
          onClick={() => choose(theme.id)}
        >
          <span className={styles.preview} style={{ background: theme.swatch.background }} aria-hidden="true">
            <span className={styles.previewSidebar} style={{ background: theme.swatch.sidebar }}>
              <i style={{ background: theme.swatch.accent === '#8650dc' ? 'rgba(255,255,255,.28)' : '#22b562' }} />
              <i /><i /><i />
            </span>
            <span className={styles.previewBody}>
              <b className={styles.previewTitle} />
              <span className={styles.previewBanner} style={{ background: theme.id === 'executive' ? 'linear-gradient(110deg,#0a4f34,#149a5c)' : theme.id === 'moderno' ? 'linear-gradient(100deg,#fff 50%,#0e5a3c)' : 'transparent' }} />
              <span className={styles.previewCards}>
                <span style={{ background: theme.swatch.card, borderTopColor: theme.swatch.accent }} />
                <span style={{ background: theme.swatch.card, borderTopColor: '#16a34a' }} />
                <span style={{ background: theme.swatch.card, borderTopColor: '#f59e0b' }} />
              </span>
            </span>
          </span>
          <span className={styles.info}>
            <strong>{theme.name}{active && <em>Em uso</em>}</strong>
            <small>{theme.description}</small>
          </span>
        </button>;
      })}
    </div>
  </section>;
}
