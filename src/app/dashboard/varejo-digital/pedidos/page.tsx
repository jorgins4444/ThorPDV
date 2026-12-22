import '../../[...slug]/module.css';
import '../../[...slug]/advanced.css';
import { AdvancedShell } from '../../[...slug]/advanced-shell';
import { DigitalRetailWorkspace } from '../digital-retail-workspace';

export default function Page() {
  return <AdvancedShell
    title="Pedidos da Loja"
    subtitle="Catálogo online com carrinho e pedido finalizado pelo WhatsApp."
    activePath="/dashboard/varejo-digital/pedidos"
  >
    <DigitalRetailWorkspace initialTab="pedidos" />
  </AdvancedShell>;
}
