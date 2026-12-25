/** Stand-in gateway, on when SAMPLE_PICKUP_PAYMENT_GATEWAY=TEST. Takes no money. */
module.exports = {
  name: 'test',
  isConfigured: () => [],
  async createPayment(order) {
    return { providerOrderId: `test_order_${order.orderNumber}`, checkout: {} };
  },
  async verifyPayment(order, payload) {
    return {
      paid: payload?.outcome !== 'failure',
      providerPaymentId: `test_payment_${order.orderNumber}`,
      amount: order.amounts.total
    };
  },
  async refund(order) {
    return { providerRefundId: `test_refund_${order.orderNumber}` };
  }
};
