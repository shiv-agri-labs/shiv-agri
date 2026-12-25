import { Injectable } from '@angular/core';
import { ConfirmationModalService } from './confirmation-modal.service';
import { PickupLanguageService } from './pickup-language.service';
import { PickupPaymentStart } from './sample-pickup.service';

const ZOHO_SCRIPT = 'https://static.zohocdn.com/zpay/zpay-js/v1/zpayments.js';

/** Sent by the server: see createPayment in backend payment/zohoPayment.js. */
interface ZohoCheckout {
  accountId: string;
  apiKey: string;
  testMode: boolean;
  sessionId: string;
  amount: string;
  description: string;
  orderNumber: string;
  name: string;
  phone: string;
}

interface ZohoWidget {
  requestPaymentMethod(options: Record<string, unknown>): Promise<{ payment_id?: string } | undefined>;
  close(): Promise<void>;
}
type ZohoConstructor = new (config: Record<string, unknown>) => ZohoWidget;
type ZohoWindow = Window & { ZPayments?: ZohoConstructor };

/**
 * Opens the payment window for a pickup. Whatever it returns is only a hint: the server asks the
 * gateway itself before anything is booked.
 */
@Injectable({ providedIn: 'root' })
export class PickupPaymentService {
  constructor(private confirmation: ConfirmationModalService, private language: PickupLanguageService) {}

  /** Resolves with what the server needs to verify the payment, or null if the customer closed it. */
  async open({ order, payment }: PickupPaymentStart): Promise<Record<string, unknown> | null> {
    const t = this.language.text();
    switch (payment?.provider) {
      case 'test': {
        const paid = await this.confirmation.confirm({
          title: t.testPayTitle,
          message: t.testPayMessage(order.amounts.total, order.orderNumber),
          confirmText: t.testPayYes,
          cancelText: t.testPayNo,
          confirmClass: 'btn-primary',
          icon: 'fas fa-flask'
        });
        return paid ? { outcome: 'success' } : null;
      }
      case 'zoho':
      case 'zoho_sandbox':
        return this.openZoho(payment.checkout as unknown as ZohoCheckout);
      default:
        throw new Error('PAYMENT_UNSUPPORTED'); // worded by pickup-text.ts
    }
  }

  /** A closed window is reported too, because the customer may have paid in their UPI app first. */
  private async openZoho(checkout: ZohoCheckout): Promise<Record<string, unknown>> {
    const ZPayments = await this.loadZoho();
    const widget = new ZPayments({
      account_id: checkout.accountId,
      domain: 'IN',
      otherOptions: { api_key: checkout.apiKey, is_test_mode: checkout.testMode }
    });
    try {
      const paid = await widget.requestPaymentMethod({
        payments_session_id: checkout.sessionId,
        amount: checkout.amount,
        currency_code: 'INR',
        currency_symbol: '₹',
        payment_method: 'upi',
        business: 'Shiv Agri Consultancy',
        description: checkout.description,
        invoice_number: checkout.orderNumber,
        reference_number: checkout.orderNumber,
        address: { name: checkout.name, phone: checkout.phone }
      });
      return { outcome: 'success', paymentId: paid?.payment_id };
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code !== 'widget_closed') console.warn('[Pickup] Zoho checkout ended with', code || err);
      return { outcome: code === 'widget_closed' ? 'closed' : 'failed' };
    } finally {
      try { await widget.close(); } catch { /* already closed */ }
    }
  }

  private loadZoho(): Promise<ZohoConstructor> {
    const ready = (window as ZohoWindow).ZPayments;
    if (ready) return Promise.resolve(ready);
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = ZOHO_SCRIPT;
      const fail = () => {
        script.remove(); // so that paying again loads it afresh
        reject(new Error('PAYMENT_UNAVAILABLE'));
      };
      script.onerror = fail;
      script.onload = () => {
        const loaded = (window as ZohoWindow).ZPayments;
        if (loaded) resolve(loaded);
        else fail();
      };
      document.head.appendChild(script);
    });
  }
}
