'use client';

import { FiscalConfigurationWorkspace } from './fiscal-configuration-workspace';
import { FiscalTerminals } from './fiscal-terminals';
import { CfopAutoRulesWorkspace } from './cfop-auto-rules-workspace';

type Row=Record<string,unknown>;
export type FiscalSection='emitente'|'nfce'|'series'|'caixas'|'danfe'|'cfops';

const labels:Record<FiscalSection,{eyebrow:string;title:string;desc:string}>={
  emitente:{eyebrow:'EMITENTE FISCAL',title:'Dados do emitente',desc:'Confira os dados fiscais da Matriz usados em NF-e e NFC-e. A edição cadastral continua centralizada no módulo Matriz.'},
  nfce:{eyebrow:'NFC-E / CSC',title:'Configuração da NFC-e',desc:'Ambiente de emissão, identificação CSC e token de segurança fornecido pela SEFAZ.'},
  series:{eyebrow:'SÉRIES FISCAIS',title:'Séries e numeração',desc:'Controle as séries de NF-e e NFC-e e a sequência numérica reservada pelo servidor.'},
  caixas:{eyebrow:'CAIXAS × SÉRIE',title:'Vínculo fiscal dos caixas',desc:'São os mesmos caixas de Configurações > Caixas e PDVs, inclusive os totens. Aqui você só escolhe a série de NFC-e de cada um.'},
  danfe:{eyebrow:'DANFE / IMPRESSÃO',title:'Layout do DANFE',desc:'Defina apresentação dos itens, casas decimais, ordenação e formação do nome do produto.'},
  cfops:{eyebrow:'CFOPS',title:'Cadastro de CFOPs e automação',desc:'Mantenha o catálogo geral de CFOPs e defina as regras que o ThorGestão utiliza para sugerir automaticamente o CFOP na emissão de NF-e.'},
};

export function FiscalConfigSectionWorkspace({settings,section}:{settings:Row;section:FiscalSection}){
  const info=labels[section];
  const cfops=(Array.isArray(settings.cfops)?settings.cfops:[]) as Row[];
  return <div className={`fiscal-section-page fiscal-section-${section}`}>
    <section className="fiscal-section-intro"><div><span>{info.eyebrow}</span><h2>{info.title}</h2><p>{info.desc}</p></div></section>
    {section==='caixas'?<FiscalTerminals settings={settings}/>:<FiscalConfigurationWorkspace initialSettings={settings}/>}
    {section==='cfops'&&<CfopAutoRulesWorkspace cfops={cfops}/>} 
  </div>;
}
