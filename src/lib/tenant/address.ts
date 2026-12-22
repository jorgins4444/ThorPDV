/**
 * Endereço de uma base ou loja a partir do domínio principal. Mesma regra de private.platform_address (banco):
 *   domínio próprio:  cliente + minhaempresa.com.br  -> cliente.minhaempresa.com.br
 *   endereço Vercel:  cliente + thorpdv.vercel.app   -> cliente-thorpdv.vercel.app (a Vercel não aceita um nível a mais)
 */
export const isVercelAddress = (domain: string) => /^[a-z0-9-]+\.vercel\.app$/.test(domain);

export function platformAddress(subdomain: string, mainDomain: string) {
  if (!subdomain || !mainDomain) return '';
  return `${subdomain}${isVercelAddress(mainDomain) ? '-' : '.'}${mainDomain}`;
}
