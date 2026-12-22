'use client';

import {useState} from 'react';
import {defaultLook,PDV_FONTS,PDV_PARTS,PDV_SIZES,shortcutFromEvent,shortcutProblem,suggestedShortcuts,type PartLook,type PdvFont,type PdvPart,type PdvPrefs} from '@/lib/pdv-prefs';
import {PaymentGlyph} from './sale-icons';
import styles from './sale-studio.module.css';

export type ShortcutMethod={code:string;name:string};

/** Engrenagem da Nova Venda. Fica na lateral para a tela mudar à vista de quem ajusta. */
export function SaleSettings({prefs,methods,onChange,onClose}:{prefs:PdvPrefs;methods:ShortcutMethod[];onChange:(next:PdvPrefs)=>void;onClose:()=>void}){
  const [tab,setTab]=useState<'keys'|'look'>('keys');
  const [listening,setListening]=useState('');
  const [problem,setProblem]=useState('');
  const nameOf=(code:string)=>methods.find(m=>m.code===code)?.name??'uma forma desativada';
  const setKeys=(shortcuts:Record<string,string>)=>{setProblem('');onChange({...prefs,shortcuts});};
  const setLook=(part:PdvPart,change:Partial<PartLook>)=>onChange({...prefs,look:{...prefs.look,[part]:{...prefs.look[part],...change}}});

  function capture(e:React.KeyboardEvent,code:string){
    if(listening!==code||e.key==='Tab')return;
    if(['Alt','Control','Shift','Meta','AltGraph'].includes(e.key)){e.preventDefault();return;}
    e.preventDefault();e.stopPropagation();
    if(e.key==='Escape'){setListening('');setProblem('');return;}
    const key=shortcutFromEvent(e.nativeEvent);
    // Tecla de uma forma que não existe mais fica livre.
    const active=Object.fromEntries(Object.entries(prefs.shortcuts).filter(([c])=>methods.some(m=>m.code===c)));
    const why=shortcutProblem(key,code,active,nameOf);
    if(why){setProblem(why);return;}
    setListening('');setKeys({...active,[code]:key});
  }

  return <div className={styles.tuneBack} data-thor-feedback-ui="true" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
    <section className={styles.tunePanel} role="dialog" aria-modal="true" aria-label="Configurações do PDV">
      <header className={styles.sheetHead}><div><small>CONFIGURAÇÕES DO PDV</small><h3>Personalizar a tela</h3></div><button type="button" className={styles.sheetX} onClick={onClose} aria-label="Fechar">×</button></header>
      <div className={styles.segmented} role="group" aria-label="O que personalizar">
        <button type="button" className={tab==='keys'?styles.segOn:''} aria-pressed={tab==='keys'} onClick={()=>setTab('keys')}>Teclas de atalho</button>
        <button type="button" className={tab==='look'?styles.segOn:''} aria-pressed={tab==='look'} onClick={()=>{setTab('look');setListening('');setProblem('')}}>Aparência</button>
      </div>

      {tab==='keys'?<>
        <p className={styles.receiptLead}>Clique em uma tecla e aperte a nova: F1 a F9, ou Alt com letra ou número. Na venda, ela abre o pagamento já nessa forma.</p>
        {problem&&<p className={styles.sheetError} role="alert">{problem}</p>}
        <ul className={styles.keyList}>{methods.map(m=>{
          const key=prefs.shortcuts[m.code];
          return <li key={m.code}><PaymentGlyph code={m.code}/><b>{m.name}</b>
            <button type="button" className={`${styles.keyBtn} ${listening===m.code?styles.keyWait:''}`} onClick={()=>{setProblem('');setListening(m.code)}} onKeyDown={e=>capture(e,m.code)} onBlur={()=>setListening(c=>c===m.code?'':c)} aria-label={`Tecla de ${m.name}: ${key||'nenhuma'}`}>{listening===m.code?'Aperte a tecla':key||'Definir'}</button>
            <button type="button" className={styles.keyClear} disabled={!key} onClick={()=>setKeys(Object.fromEntries(Object.entries(prefs.shortcuts).filter(([c])=>c!==m.code)))} aria-label={`Remover tecla de ${m.name}`}>×</button>
          </li>;})}
          <li><span className={styles.keyFixed}>F10</span><b>Finalizar / confirmar venda</b><small>Fixa</small></li>
        </ul>
        <footer className={styles.sheetFoot}>
          <button type="button" className={styles.ghostBtn} onClick={()=>setKeys({})} disabled={!Object.keys(prefs.shortcuts).length}>Remover todas</button>
          <button type="button" className={styles.ghostBtn} onClick={()=>setKeys(suggestedShortcuts(methods.map(m=>m.code)))}>Usar Alt+1, Alt+2...</button>
          <button type="button" className={styles.okBtn} onClick={onClose}>Concluir</button>
        </footer>
      </>:<>
        <p className={styles.receiptLead}>A tela muda na hora. O ajuste fica salvo neste computador.</p>
        <div className={styles.lookList}>{PDV_PARTS.map(part=>{
          const look=prefs.look[part.id];
          return <fieldset key={part.id}><legend>{part.label}</legend>
            <label><span>Tamanho</span><select value={look.size} onChange={e=>setLook(part.id,{size:Number(e.target.value)})}>{PDV_SIZES.map(s=><option key={s.value} value={s.value}>{s.label}</option>)}</select></label>
            <label><span>Fonte</span><select value={look.font} onChange={e=>setLook(part.id,{font:e.target.value as PdvFont})}>{PDV_FONTS.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
          </fieldset>;})}</div>
        <footer className={styles.sheetFoot}>
          <button type="button" className={styles.ghostBtn} onClick={()=>onChange({...prefs,look:defaultLook()})}>Voltar ao padrão</button>
          <button type="button" className={styles.okBtn} onClick={onClose}>Concluir</button>
        </footer>
      </>}
    </section>
  </div>;
}
