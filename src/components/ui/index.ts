/**
 * Componentes base do Thor Gestão.
 *
 * Eles geram as mesmas classes que as telas já usam (erp-module-card,
 * erp-data-table, erp-primary…), então trocar o HTML solto por eles não muda o
 * visual. Estilo novo vai em ui.module.css usando só os tokens de tokens.css.
 */
export { Button, type ButtonProps } from './Button';
export { Card, type CardProps } from './Card';
export { DataTable, type Column, type DataTableProps } from './DataTable';
export { EmptyState, Message, StatusBadge, type StatusTone } from './Feedback';
export { Field, FormGrid, type FieldProps, type FormGridProps } from './Form';
export { KpiCard, KpiGrid, Toolbar } from './Kpi';
export { Modal, type ModalProps } from './Modal';
export { Tabs, type TabItem } from './Tabs';
