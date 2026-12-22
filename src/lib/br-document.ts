/** CPF/CNPJ/CEP: validação e máscara usadas nas telas de venda. */
export const digits=(value:unknown)=>String(value??'').replace(/\D/g,'');

export function cpfValid(value:unknown){
  const d=digits(value);
  if(d.length!==11||/^(\d)\1+$/.test(d))return false;
  const check=(size:number)=>{let s=0;for(let i=0;i<size;i++)s+=Number(d[i])*(size+1-i);const x=(s*10)%11;return x===10?0:x;};
  return check(9)===Number(d[9])&&check(10)===Number(d[10]);
}

export function cnpjValid(value:unknown){
  const d=digits(value);
  if(d.length!==14||/^(\d)\1+$/.test(d))return false;
  const check=(weights:number[])=>{const r=weights.reduce((s,w,i)=>s+Number(d[i])*w,0)%11;return r<2?0:11-r;};
  const base=[5,4,3,2,9,8,7,6,5,4,3,2];
  return check(base)===Number(d[12])&&check([6,...base])===Number(d[13]);
}

export const documentValid=(value:unknown)=>cpfValid(value)||cnpjValid(value);
export const documentLabel=(value:unknown)=>digits(value).length===14?'CNPJ':'CPF';

/** Máscara progressiva, serve para digitação e para exibição. */
export function fmtDocument(value:unknown){
  const d=digits(value).slice(0,14);
  if(d.length<=11)return [d.slice(0,3),d.slice(3,6),d.slice(6,9)].filter(Boolean).join('.')+(d.length>9?`-${d.slice(9)}`:'');
  return `${d.slice(0,2)}.${d.slice(2,5)}.${d.slice(5,8)}/${d.slice(8,12)}${d.length>12?`-${d.slice(12)}`:''}`;
}
export const fmtCep=(value:unknown)=>{const d=digits(value).slice(0,8);return d.length>5?`${d.slice(0,5)}-${d.slice(5)}`:d;};
