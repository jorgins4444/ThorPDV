import '../[...slug]/module.css';
import '../[...slug]/advanced.css';
import { AdvancedShell } from '../[...slug]/advanced-shell';
import { SelfServiceWorkspace } from './self-service-workspace';

export default function Page() {
  return <AdvancedShell title="Autoatendimento" subtitle="Totens em que o cliente faz o pedido sozinho e paga no caixa." activePath="/dashboard/autoatendimento">
    <SelfServiceWorkspace />
  </AdvancedShell>;
}
