import '../../[...slug]/module.css';
import '../../[...slug]/advanced.css';
import '../../[...slug]/sale.css';
import '../../[...slug]/sales-order.css';
import '../../[...slug]/sales-order-centralized.css';
import { AdvancedShell } from '../../[...slug]/advanced-shell';
import { SalesOrderWorkspace } from '../../[...slug]/sales-order-workspace';
import { listPdvOperators } from '../../[...slug]/operator-actions';
import { salesOrderList } from '../../[...slug]/sales-order-actions';
import { salesOptionsGet } from '../../[...slug]/sales-options-actions';

export default async function SalesOrdersPage(){
  const [orders,sellers,options]=await Promise.all([
    salesOrderList(),listPdvOperators(),salesOptionsGet(),
  ]);
  return <AdvancedShell
    title="Pedidos de Venda"
    subtitle="Registre produtos, cliente, vendedor e a negociação usando somente as opções comerciais definidas em Configurações."
    activePath="/dashboard/vendas/pedidos"
  >
    <SalesOrderWorkspace
      initialOrders={orders.data}
      sellers={sellers.data}
      salesOptions={{
        payment_methods:options.payment_methods,
        payment_terms:options.payment_terms,
        card_brands:options.card_brands,
        card_acquirers:options.card_acquirers,
        credit_installments:options.credit_installments,
      }}
    />
  </AdvancedShell>;
}
