import '../../[...slug]/module.css';
import '../../[...slug]/advanced.css';
import { AdvancedShell } from '../../[...slug]/advanced-shell';
import { ThemePicker } from './theme-picker';

export default function ThemesPage() {
  return <AdvancedShell
    title="Temas"
    subtitle="Escolha o visual do Thor Gestão. O tema vale para todas as telas e fica guardado neste navegador."
    activePath="/dashboard/configuracoes/temas"
  >
    <ThemePicker />
  </AdvancedShell>;
}
