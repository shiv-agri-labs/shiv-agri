import { Injectable, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map, shareReplay, tap } from 'rxjs';
import { environment } from '../environments/environment';

export type PickupStatus =
  | 'awaiting_payment' | 'payment_failed' | 'paid' | 'pickup_booked' | 'courier_on_the_way'
  | 'picked_up' | 'in_transit' | 'received' | 'testing' | 'report_ready'
  | 'pickup_failed' | 'cancelled' | 'refunded' | 'lost';

export interface PickupTest {
  key: string;
  label: string;
  labelGu: string;
  description: string;
  descriptionGu: string;
  price: number;
}

export interface PickupSampleType {
  key: string;
  label: string;
  labelGu: string;
  packing: string;
  packingGu: string;
  maxQuantity: number;
  tests: PickupTest[];
}

export type PickupPaymentMethod = 'online' | 'cod';

export interface PickupConfig {
  enabled: boolean;
  testDelivery?: boolean;
  testPayment?: boolean;
  /** "cod" while online payment is switched off. */
  paymentMethod?: PickupPaymentMethod;
  sampleTypes?: PickupSampleType[];
}

/** What the customer asks for. The server adds every price. */
export interface PickupItemRequest {
  sampleType: string;
  testType: string;
  quantity: number;
}

export interface PickupItem extends PickupItemRequest {
  label: string;
  labelGu?: string;
  typeLabel?: string;
  typeLabelGu?: string;
  unitPrice: number;
  lineTotal: number;
}

export interface PickupAmounts {
  samples: number;
  delivery: number;
  total: number;
}

export interface PickupQuote {
  pincode: string;
  district: string;
  state: string;
  items: PickupItem[];
  amounts: PickupAmounts;
}

export interface PickupAddress {
  name: string;
  line: string;
  landmark?: string;
  city: string;
  district?: string;
  state?: string;
  pincode: string;
}

export interface PickupOrder {
  id: string;
  orderNumber: string;
  status: PickupStatus;
  statusChangedAt: string;
  createdAt: string;
  phone: string;
  address: PickupAddress;
  items: PickupItem[];
  sampleCount: number;
  amounts: PickupAmounts;
  paymentStatus: string;
  paymentMethod: PickupPaymentMethod;
  testDelivery: boolean;
  testPayment: boolean;
  waybill: string | null;
  canCancel: boolean;
  canPay: boolean;
  /** Confirmed, but no courier is booked until staff put the address into English. */
  addressOnHold: boolean;
  history: { status: PickupStatus; at: string }[];
}

export interface PickupPaymentStart {
  order: PickupOrder;
  /** Null when there is nothing to pay online: cash on delivery, already paid, or closed. */
  payment: { provider: string; checkout: Record<string, unknown> } | null;
}

export interface CreatePickupRequest {
  items: PickupItemRequest[];
  pincode: string;
  address: Pick<PickupAddress, 'name' | 'line' | 'landmark' | 'city'>;
  expectedTotal: number;
  clientRequestId: string;
  paymentMethod: PickupPaymentMethod;
}

export interface Paged<T> {
  data: T[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

// ── Staff ──

export interface StaffPickupOrder extends PickupOrder {
  shipmentState: string;
  needsAttention: boolean;
  allowedStatuses: PickupStatus[];
  canRetryPickup: boolean;
  canRefresh: boolean;
  canRetryRefund: boolean;
  canRecordCash: boolean;
}

export type CourierAddress = Required<Pick<PickupAddress, 'name' | 'line' | 'landmark' | 'city'>>;

export interface StaffPickupDetail extends Omit<StaffPickupOrder, 'history'> {
  cancelReason: string;
  /** English address given to the courier. Null when the customer's own was already usable. */
  courierAddress: (CourierAddress & { source: 'automatic' | 'staff'; byName?: string }) | null;
  history: { status: PickupStatus; at: string; source: string; note?: string; byName?: string }[];
  courierEvents: { status: string; statusType: string; location?: string; instructions?: string; at: string }[];
  notifications: { event: string; status: string; error?: string; at: string }[];
  payment: { provider?: string; status: string; providerPaymentId?: string; providerRefundId?: string; cashReceivedBy?: string; lastError?: string };
  shipment: {
    provider?: string; reference?: string; attempts: number; nextAttemptAt?: string; lastError?: string; addressProblem?: string;
    weightGm: number; lengthCm: number; widthCm: number; heightCm: number;
  };
}

export interface StaffPickupSummary {
  total: number;
  attention: number;
  byStatus: Record<PickupStatus, number>;
  settings: {
    available: boolean;
    blockers: string[];
    courier: string;
    /** Off means new orders are booked with cash due later. */
    paymentOn: boolean;
    paymentGateway: string;
    /** False while the server has no key for converting Gujarati addresses. */
    addressConversion: boolean;
    testDelivery: boolean;
    testPayment: boolean;
    /** Statuses that send the customer a WhatsApp message. */
    messageStatuses: PickupStatus[];
    sampleTypes: PickupSampleType[];
  };
}

export interface StaffPickupQuery {
  page: number;
  limit: number;
  status: string;
  attention: boolean;
  search: string;
  from: string;
  to: string;
}

/** English wording and chip colour for every status. Gujarati wording is in pickup-text.ts. */
export const PICKUP_STATUS_META: Record<PickupStatus, { label: string; tone: string; message: string }> = {
  awaiting_payment: { label: 'Awaiting payment', tone: 'pending', message: 'Pay to book the courier. An unpaid booking closes by itself.' },
  payment_failed: { label: 'Payment failed', tone: 'danger', message: 'The payment did not go through. You can try again.' },
  paid: { label: 'Payment received', tone: 'info', message: 'We are booking the courier now.' },
  pickup_booked: { label: 'Pickup booked', tone: 'info', message: 'We will message you on WhatsApp when the courier is on the way.' },
  courier_on_the_way: { label: 'Courier on the way', tone: 'info', message: 'Keep your packed samples and phone with you.' },
  picked_up: { label: 'Samples picked up', tone: 'info', message: 'The courier has your samples.' },
  in_transit: { label: 'On the way to the lab', tone: 'info', message: 'Your samples are on the way to our lab.' },
  received: { label: 'Received at the lab', tone: 'success', message: 'Your samples have reached the lab.' },
  testing: { label: 'Testing', tone: 'success', message: 'Your samples are being tested.' },
  report_ready: { label: 'Report ready', tone: 'success', message: 'Testing is complete and your report is ready.' },
  pickup_failed: { label: 'Pickup missed', tone: 'danger', message: 'The courier could not collect your samples. Our team has been told. You can still cancel for a full refund.' },
  cancelled: { label: 'Cancelled', tone: 'neutral', message: 'This pickup was cancelled.' },
  refunded: { label: 'Refunded', tone: 'neutral', message: 'This pickup was cancelled and your payment was returned.' },
  lost: { label: 'Samples lost', tone: 'danger', message: 'The courier reported these samples as lost. Our team has been told.' }
};

/** The normal journey, in order. */
export const PICKUP_STAGES: PickupStatus[] = [
  'paid', 'pickup_booked', 'courier_on_the_way', 'picked_up', 'in_transit', 'received', 'testing', 'report_ready'
];

export function formatPickupAddress(address: Pick<PickupAddress, 'line' | 'landmark' | 'city' | 'pincode'> & { state?: string }): string {
  return [address.line, address.landmark, address.city, `${address.state || 'Gujarat'} ${address.pincode}`].filter(Boolean).join(', ');
}

/** "2 soil and 1 water" */
export function describePickupItems(items: PickupItemRequest[]): string {
  return items.filter((i) => i.quantity > 0).map((i) => `${i.quantity} ${i.sampleType}`).join(' and ');
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
}

@Injectable({ providedIn: 'root' })
export class SamplePickupService {
  private readonly baseUrl = `${environment.apiUrl}/sample-pickups`;
  private config$: Observable<PickupConfig> | null = null;

  /** Whether customers can book right now. False until the config has loaded. */
  readonly enabled = signal(false);

  constructor(private http: HttpClient) {}

  loadConfig(refresh = false): Observable<PickupConfig> {
    if (!this.config$ || refresh) {
      this.config$ = this.http.get<ApiEnvelope<PickupConfig>>(`${this.baseUrl}/config`).pipe(
        map((r) => r.data),
        tap({
          next: (config) => this.enabled.set(config.enabled),
          // Do not keep a failed answer: the next caller should ask again.
          error: () => (this.config$ = null)
        }),
        shareReplay(1)
      );
    }
    return this.config$;
  }

  quote(items: PickupItemRequest[], pincode: string): Observable<PickupQuote> {
    return this.post<PickupQuote>('/quote', { items, pincode });
  }

  addresses(): Observable<PickupAddress[]> {
    return this.get<PickupAddress[]>('/addresses');
  }

  create(request: CreatePickupRequest): Observable<PickupPaymentStart> {
    return this.post<PickupPaymentStart>('/orders', request);
  }

  startPayment(id: string, paymentMethod: PickupPaymentMethod): Observable<PickupPaymentStart> {
    return this.post<PickupPaymentStart>(`/orders/${id}/payment`, { paymentMethod });
  }

  confirmPayment(id: string, payload: Record<string, unknown>): Observable<PickupOrder> {
    return this.post<PickupOrder>(`/orders/${id}/payment/confirm`, payload);
  }

  listMine(page: number, limit = 10): Observable<Paged<PickupOrder>> {
    return this.http.get<Paged<PickupOrder>>(`${this.baseUrl}/orders`, { params: { page, limit } });
  }

  getMine(id: string): Observable<PickupOrder> {
    return this.get<PickupOrder>(`/orders/${id}`);
  }

  cancelMine(id: string): Observable<PickupOrder> {
    return this.post<PickupOrder>(`/orders/${id}/cancel`, {});
  }

  // ── Staff ──

  listAll(query: StaffPickupQuery): Observable<Paged<StaffPickupOrder>> {
    return this.http.get<Paged<StaffPickupOrder>>(`${this.baseUrl}/admin/orders`, { params: this.toParams(query) });
  }

  summary(query: StaffPickupQuery): Observable<StaffPickupSummary> {
    return this.http
      .get<ApiEnvelope<StaffPickupSummary>>(`${this.baseUrl}/admin/summary`, { params: this.toParams(query) })
      .pipe(map((r) => r.data));
  }

  getForStaff(id: string): Observable<StaffPickupDetail> {
    return this.get<StaffPickupDetail>(`/admin/orders/${id}`);
  }

  staffAction(id: string, action: 'retry-pickup' | 'retry-address' | 'retry-refund' | 'refresh' | 'cash-received' | 'cancel'): Observable<StaffPickupDetail> {
    return this.post<StaffPickupDetail>(`/admin/orders/${id}/${action}`, {});
  }

  /** Saves the English address and books the courier. */
  setCourierAddress(id: string, address: CourierAddress): Observable<StaffPickupDetail> {
    return this.post<StaffPickupDetail>(`/admin/orders/${id}/courier-address`, address);
  }

  setStatus(id: string, status: PickupStatus, notify: boolean): Observable<StaffPickupDetail> {
    return this.post<StaffPickupDetail>(`/admin/orders/${id}/status`, { status, notify });
  }

  private get<T>(path: string): Observable<T> {
    return this.http.get<ApiEnvelope<T>>(`${this.baseUrl}${path}`).pipe(map((r) => r.data));
  }

  private post<T>(path: string, body: object): Observable<T> {
    return this.http.post<ApiEnvelope<T>>(`${this.baseUrl}${path}`, body).pipe(map((r) => r.data));
  }

  private toParams(query: StaffPickupQuery): HttpParams {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== '' && value !== false) params = params.set(key, String(value));
    }
    return params;
  }
}
