/**
 * Regra de liberação de módulos da licença (ThorControl), usada pelo proxy e pelo menu.
 *
 * Módulos antigos valem enquanto não forem desligados: a licença pode nem ter a chave.
 * Módulos opcionais (contratados à parte) só valem quando a licença diz `true`.
 */
export const OPT_IN_MODULES = new Set(['digital_retail', 'self_service']);

export function moduleAllowed(modules: Record<string, boolean> | null | undefined, key: string) {
  if (OPT_IN_MODULES.has(key)) return modules?.[key] === true;
  return modules?.[key] !== false;
}
