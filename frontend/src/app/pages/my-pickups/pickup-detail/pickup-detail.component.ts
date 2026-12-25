import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ConfirmationModalService } from '../../../services/confirmation-modal.service';
import { PickupLanguageService, PickupMessage, pickupErrorMessage } from '../../../services/pickup-language.service';
import { PickupText, pickupStatusText } from '../../../services/pickup-text';
import { PickupPaymentService } from '../../../services/pickup-payment.service';
import {
  PICKUP_STAGES, PickupOrder, PickupPaymentMethod, PickupSampleType, PickupStatus, SamplePickupService
} from '../../../services/sample-pickup.service';
import { LanguageTabsComponent } from '../../../components/language-tabs/language-tabs.component';
import { SampleSlipComponent } from '../../../components/sample-slip/sample-slip.component';

interface Stage {
  status: PickupStatus;
  state: 'done' | 'now' | 'next';
  at: string | null;
}

const FINISHED: PickupStatus[] = ['report_ready', 'cancelled', 'refunded', 'lost'];
const BEFORE_COLLECTION: PickupStatus[] = ['paid', 'pickup_booked', 'courier_on_the_way', 'pickup_failed'];

/** One pickup: where it is now, how to pack the samples, and cancelling while that is allowed. */
@Component({
  selector: 'app-pickup-detail',
  standalone: true,
  imports: [RouterLink, LanguageTabsComponent, SampleSlipComponent],
  templateUrl: './pickup-detail.component.html',
  styleUrls: ['../../sample-pickup/pickup-shared.css', './pickup-detail.component.css']
})
export class PickupDetailComponent implements OnInit, OnDestroy {
  readonly language = inject(PickupLanguageService);

  order: PickupOrder | null = null;
  stages: Stage[] = [];
  loadError: PickupMessage | null = null;
  actionError: PickupMessage | null = null;
  busy = false;
  /** How an order that still has to be paid for is paid. Null until the settings load. */
  paymentMethod: PickupPaymentMethod | null = null;

  readonly statusText = pickupStatusText;

  private id = '';
  private sampleTypes: PickupSampleType[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  constructor(
    private route: ActivatedRoute,
    private pickups: SamplePickupService,
    private payments: PickupPaymentService,
    private confirmation: ConfirmationModalService
  ) {}

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') || '';
    const problem = history.state?.problem;
    if (problem) this.actionError = pickupErrorMessage(new HttpErrorResponse({ status: 409, error: problem }));
    this.pickups.loadConfig().subscribe({
      next: (config) => {
        this.sampleTypes = config.sampleTypes || [];
        this.paymentMethod = config.paymentMethod || null;
      },
      error: () => { /* tracking works without it; packing amounts and paying need a reload */ }
    });
    this.load();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.timer) clearTimeout(this.timer);
  }

  load(silent = false): void {
    if (!silent) this.loadError = null;
    this.pickups.getMine(this.id).subscribe({
      next: (order) => {
        // A reply that was on its way while the customer paid or cancelled is out of date.
        if (!this.busy) this.show(order);
        this.scheduleRefresh();
      },
      error: (err: HttpErrorResponse) => {
        if (!this.order) this.loadError = pickupErrorMessage(err);
        else this.scheduleRefresh();
      }
    });
  }

  async pay(): Promise<void> {
    if (this.busy || !this.order || !this.paymentMethod) return;
    this.busy = true;
    this.actionError = null;
    try {
      const started = await firstValueFrom(this.pickups.startPayment(this.order.id, this.paymentMethod));
      if (!started.payment) {
        this.show(started.order);
        return;
      }
      const result = await this.payments.open(started);
      if (result) this.show(await firstValueFrom(this.pickups.confirmPayment(this.order.id, result)));
    } catch (err) {
      this.actionError = pickupErrorMessage(err);
    } finally {
      this.busy = false;
      this.scheduleRefresh();
    }
  }

  async cancel(): Promise<void> {
    if (this.busy || !this.order) return;
    const paid = this.order.paymentStatus === 'paid';
    const t = this.t;
    const sure = await this.confirmation.confirm({
      title: t.cancelTitle,
      message: paid ? t.cancelPaid(this.order.amounts.total) : t.cancelUnpaid,
      confirmText: t.cancel,
      cancelText: t.keep
    });
    if (!sure || !this.order) return;
    this.busy = true;
    this.actionError = null;
    try {
      this.show(await firstValueFrom(this.pickups.cancelMine(this.order.id)));
    } catch (err) {
      this.actionError = pickupErrorMessage(err);
    } finally {
      this.busy = false;
    }
  }

  // ── View ──

  get t(): PickupText {
    return this.language.text();
  }

  get title(): string {
    return this.order ? this.statusText(this.t, this.order).label : '';
  }

  get message(): string {
    const order = this.order;
    if (!order) return '';
    if (order.status === 'cancelled' && ['refund_pending', 'refund_failed'].includes(order.paymentStatus)) {
      return this.t.cancelledRefunding(order.amounts.total);
    }
    if (order.status === 'cancelled') return this.t.cancelledUnpaid;
    if (order.status === 'refunded') return this.t.cancelledRefunded(order.amounts.total);
    return this.statusText(this.t, order).message;
  }

  get totalLabel(): string {
    switch (this.order?.paymentStatus) {
      case 'paid': return this.t.paid;
      case 'refund_pending':
      case 'refund_failed': return this.t.beingRefunded;
      case 'refunded': return this.t.refunded;
      case 'cancelled': return this.t.total;
      default: return this.t.toPay;
    }
  }

  get addressText(): string {
    return this.order ? this.t.address(this.order.address) : '';
  }

  /** What to write on the first packet, e.g. "SA-0001, Soil 1". */
  get packetExample(): string {
    const first = this.order?.items[0];
    if (!first) return '';
    return `${this.order!.orderNumber}, ${this.t.typeName(first)} ${this.t.digits(1)}`;
  }

  private show(order: PickupOrder): void {
    this.order = order;
    this.stages = this.buildStages(order);
  }

  private buildStages(order: PickupOrder): Stage[] {
    if (!BEFORE_COLLECTION.includes(order.status) && !PICKUP_STAGES.includes(order.status)) return [];
    // A missed pickup stays at "Pickup booked" until the courier is booked again.
    const current = PICKUP_STAGES.indexOf(order.status === 'pickup_failed' ? 'pickup_booked' : order.status);
    const times = new Map(order.history.map((entry) => [entry.status, entry.at]));
    return PICKUP_STAGES.map((status, index) => ({
      status,
      state: index < current || order.status === 'report_ready' ? 'done' : index === current ? 'now' : 'next',
      at: index <= current ? times.get(status) ?? null : null
    }));
  }

  /** How to pack each kind of sample in this order. */
  get packing(): string[] {
    const ordered = new Set(this.order?.items.map((item) => item.sampleType));
    const gujarati = this.language.current() === 'gu';
    return this.sampleTypes
      .filter((type) => ordered.has(type.key))
      .map((type) => (gujarati && type.packingGu) || type.packing);
  }

  get showPacking(): boolean {
    return !!this.order && BEFORE_COLLECTION.includes(this.order.status);
  }

  /** Checks again soon while the courier is being booked, then every half minute until done. */
  private scheduleRefresh(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.destroyed || !this.order || FINISHED.includes(this.order.status)) return;
    this.timer = setTimeout(() => {
      if (document.hidden || this.busy) this.scheduleRefresh();
      else this.load(true);
    }, this.order.status === 'paid' ? 5000 : 30000);
  }
}
