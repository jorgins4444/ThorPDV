'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Desenha a vitrine dentro de um iframe, isolada do CSS global do Thor Gestão.
 * As folhas de estilo da página são copiadas para o iframe; a largura simula
 * computador ou celular e o conteúdo é reduzido para caber no painel.
 */
export function PreviewFrame({ children, device }: { children: ReactNode; device: 'desktop' | 'mobile' }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [mount, setMount] = useState<HTMLElement | null>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  const width = device === 'desktop' ? 1280 : 390;
  const height = device === 'desktop' ? 860 : 780;

  useEffect(() => {
    const frame = frameRef.current;
    const doc = frame?.contentDocument;
    if (!doc) return;
    doc.open();
    doc.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
    doc.close();
    const copyStyles = () => {
      doc.querySelectorAll('[data-copied-style]').forEach(node => node.remove());
      document.querySelectorAll('link[rel="stylesheet"], style').forEach(node => {
        const clone = node.cloneNode(true) as HTMLElement;
        clone.setAttribute('data-copied-style', '');
        doc.head.appendChild(clone);
      });
    };
    copyStyles();
    // Em desenvolvimento o Next injeta folhas novas depois; acompanha o <head> da página.
    const observer = new MutationObserver(copyStyles);
    observer.observe(document.head, { childList: true });
    setMount(doc.body);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const update = () => setBoxWidth(box.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const scale = boxWidth ? Math.min(1, boxWidth / width) : 1;

  return <div ref={boxRef} style={{ width: '100%', height: height * scale, overflow: 'hidden', borderRadius: 14, border: '1px solid #e3e6ea', background: '#fff' }}>
    <iframe
      ref={frameRef}
      title="Pré-visualização da loja"
      style={{ width, height, border: 0, transform: `scale(${scale})`, transformOrigin: '0 0', display: 'block', marginLeft: Math.max(0, (boxWidth - width * scale) / 2) }}
    />
    {mount && createPortal(children, mount)}
  </div>;
}
