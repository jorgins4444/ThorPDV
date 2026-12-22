import '../[...slug]/module.css';
import '../[...slug]/advanced.css';
import { AdvancedShell } from '../[...slug]/advanced-shell';
import { Manager } from './manager';

export default function Page() {
  return <AdvancedShell title="Autoatendimento" subtitle="Configure e personalize seu totem de vendas." activePath="/dashboard/autoatendimento">
    <Manager />
  </AdvancedShell>;
}
