/**
 * Stand-in courier, on when SAMPLE_PICKUP_COURIER=TEST. Nobody is sent and the charge is made up.
 * Every "refresh" moves the shipment one stage forward, so the whole journey can be walked
 * through from the admin screen without a Delhivery account.
 */
const NEXT_STAGE = {
  paid: 'courier_on_the_way',
  pickup_booked: 'courier_on_the_way',
  courier_on_the_way: 'picked_up',
  picked_up: 'in_transit',
  in_transit: 'received'
};

module.exports = {
  name: 'test',
  isConfigured: () => [],
  async checkPincode() {
    return { serviceable: true, stateCode: 'GJ', district: '' };
  },
  async getRate({ weightGm }) {
    return 100 + Math.ceil(weightGm / 500) * 10;
  },
  async createPickup({ reference }) {
    return { waybill: `TEST-${reference}` };
  },
  async findByReference() {
    return null;
  },
  async cancelPickup() {},
  async track(order) {
    const stage = NEXT_STAGE[order.status];
    if (!stage) return null;
    return {
      waybill: order.shipment.waybill,
      reference: order.shipment.reference,
      statusType: 'TEST',
      status: stage,
      location: '',
      instructions: 'Test courier update',
      at: new Date(),
      stage
    };
  },
  verifyWebhook: () => false,
  parseWebhook: () => null
};
