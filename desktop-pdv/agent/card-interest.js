/**
 * Juros do cartão de crédito cobrados do cliente. O valor do pagamento continua sendo só a parte da venda:
 * os juros vão em metadata.interest_amount e não entram no total da venda nem na nota.
 */
const cents = (value) => Math.round((Number(value) || 0) * 100) / 100;

function cardInterestOf(payment, strict = false) {
  if (payment?.method !== 'credit_card') return 0;
  const interest = cents(payment.metadata?.interest_amount);
  const valid = interest >= 0 && interest <= cents(payment.amount);
  if (!valid && strict) throw new Error('invalid_card_interest');
  return valid ? interest : 0;
}

module.exports = { cardInterestOf };
