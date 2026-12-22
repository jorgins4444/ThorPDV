/**
 * Regras da NFC-e (Ajuste SINIEF 19/16, cláusula quarta, VII e §4º).
 * A UF pode reduzir os valores (§5º): se a SEFAZ do estado reduzir, ajuste aqui
 * e na função erp_create_sale_v2.
 */
export const NFCE_ID_FROM=10000;
export const NFCE_BLOCKED_FROM=200000;

/** Motivo que impede a NFC-e, ou texto vazio quando pode emitir. */
export function nfceBlock(total:number,document:string):string{
  if(total>=NFCE_BLOCKED_FROM)return 'NFC-e não é permitida para vendas a partir de R$ 200.000,00. Emita uma NF-e (modelo 55).';
  if(total>=NFCE_ID_FROM&&!document)return 'NFC-e a partir de R$ 10.000,00 exige o CPF ou CNPJ do consumidor.';
  return '';
}
