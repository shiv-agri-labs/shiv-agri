import { Component, OnDestroy, OnInit } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ConfirmationConfig, ConfirmationModalService } from '../../../services/confirmation-modal.service';
import { PermissionService } from '../../../services/permission.service';
import {
  CourierAddress, PICKUP_STATUS_META, PickupStatus, SamplePickupService, StaffPickupDetail, StaffPickupOrder, StaffPickupQuery,
  StaffPickupSummary, describePickupItems, formatPickupAddress
} from '../../../services/sample-pickup.service';
import { ToastService } from '../../../services/toast.service';

/** While an order is in one of these, the customer can cancel it for a full refund. */
const BEFORE_COLLECTION: PickupStatus[] = ['pickup_booked', 'courier_on_the_way', 'pickup_failed'];

/**
 * Staff view of every home sample pickup: filters, full history, and the few actions that
 * automation cannot finish alone. Prices are shown for reference; they live in server config.
 * Layout and classes come from the Report Delivery dashboard.
 */
@Component({
  selector: 'app-sample-pickups-admin',
  standalone: true,
  imports: [DatePipe, DecimalPipe, FormsModule],
  templateUrl: './sample-pickups.component.html',
  styleUrls: ['../report-delivery/report-delivery.component.css', './sample-pickups.component.css']
})
export class SamplePickupsAdminComponent implements OnInit, OnDestroy {
  readonly statusMeta = PICKUP_STATUS_META;
  readonly statusOptions: PickupStatus[] = [
    'awaiting_payment', 'paid', 'pickup_booked', 'courier_on_the_way', 'picked_up', 'in_transit',
    'received', 'testing', 'report_ready', 'pickup_failed', 'cancelled', 'refunded', 'lost'
  ];
  readonly describe = describePickupItems;
  readonly formatAddress = formatPickupAddress;
  readonly pageSize = 20;

  summary: StaffPickupSummary | null = null;
  rows: StaffPickupOrder[] = [];
  isLoading = false;
  loadError = '';

  status = '';
  attention = false;
  search = '';
  from = '';
  to = '';

  page = 1;
  total = 0;
  totalPages = 1;

  expandedId: string | null = null;
  detail: StaffPickupDetail | null = null;
  detailLoading = false;
  working = false;

  newStatus: PickupStatus | '' = '';
  notifyCustomer = true;
  /** English address being typed for an order on hold. */
  english: CourierAddress = { name: '', line: '', landmark: '', city: '' };

  private searchDebounce: ReturnType<typeof setTimeout> | null = null;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private pickups: SamplePickupService,
    private permissions: PermissionService,
    private confirmation: ConfirmationModalService,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    this.loadAll();
    this.refreshTimer = setInterval(() => {
      if (!document.hidden && !this.isLoading && !this.working) this.loadAll(true);
    }, 60000);
  }

  ngOnDestroy(): void {
    if (this.searchDebounce) clearTimeout(this.searchDebounce);
    if (this.refreshTimer) clearInterval(this.refreshTimer);
  }

  get canManage(): boolean {
    return this.permissions.hasPermission('pickups.orders.manage');
  }

  // ── Data ──

  private get query(): StaffPickupQuery {
    return {
      page: this.page,
      limit: this.pageSize,
      status: this.status,
      attention: this.attention,
      search: this.search.trim(),
      from: this.from,
      to: this.to
    };
  }

  loadAll(silent = false): void {
    this.pickups.summary(this.query).subscribe({
      next: (summary) => (this.summary = summary),
      error: () => { /* the table's error banner covers it */ }
    });
    this.loadRows(silent);
  }

  loadRows(silent = false): void {
    if (!silent) this.isLoading = true;
    this.loadError = '';
    this.pickups.listAll(this.query).subscribe({
      next: ({ data, pagination }) => {
        this.rows = data;
        this.total = pagination.total;
        this.totalPages = Math.max(pagination.totalPages, 1);
        this.isLoading = false;
        if (this.expandedId && !data.some((row) => row.id === this.expandedId)) this.collapse();
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading = false;
        if (silent) return;
        this.rows = [];
        this.loadError = err.status === 403
          ? 'You do not have permission to view sample pickups.'
          : err.error?.error || 'Could not load sample pickups. Please try again.';
      }
    });
  }

  // ── Filters ──

  applyFilters(): void {
    this.page = 1;
    this.collapse();
    this.loadAll();
  }

  setStatus(status: string): void {
    this.status = this.status === status ? '' : status;
    this.attention = false;
    this.applyFilters();
  }

  toggleAttention(): void {
    this.attention = !this.attention;
    this.status = '';
    this.applyFilters();
  }

  onSearchChange(): void {
    if (this.searchDebounce) clearTimeout(this.searchDebounce);
    this.searchDebounce = setTimeout(() => this.applyFilters(), 350);
  }

  get hasFilters(): boolean {
    return !!(this.status || this.attention || this.search || this.from || this.to);
  }

  clearFilters(): void {
    this.status = '';
    this.attention = false;
    this.search = '';
    this.from = '';
    this.to = '';
    this.applyFilters();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages || page === this.page) return;
    this.page = page;
    this.collapse();
    this.loadRows();
  }

  get rangeStart(): number {
    return this.total === 0 ? 0 : (this.page - 1) * this.pageSize + 1;
  }

  get rangeEnd(): number {
    return Math.min(this.page * this.pageSize, this.total);
  }

  // ── Detail ──

  toggleRow(row: StaffPickupOrder): void {
    if (this.expandedId === row.id) {
      this.collapse();
      return;
    }
    this.expandedId = row.id;
    this.detail = null;
    this.newStatus = '';
    this.notifyCustomer = true;
    this.detailLoading = true;
    this.pickups.getForStaff(row.id).subscribe({
      next: (detail) => {
        if (this.expandedId !== row.id) return;
        this.detail = detail;
        this.detailLoading = false;
        this.english = this.startEnglish(detail);
      },
      error: () => {
        if (this.expandedId !== row.id) return;
        this.collapse();
        this.toast.error('Could not load this pickup');
      }
    });
  }

  private collapse(): void {
    this.expandedId = null;
    this.detail = null;
    this.detailLoading = false;
  }

  // ── Actions ──

  retryPickup(order: StaffPickupDetail): Promise<void> {
    return this.act({
      title: 'Book the courier again?',
      message: `A new pickup will be booked for ${order.orderNumber}, from ${order.address.name} in ${order.address.city}.`,
      confirmText: 'Book again',
      confirmClass: 'btn-primary',
      icon: 'fas fa-truck'
    }, () => this.pickups.staffAction(order.id, 'retry-pickup'));
  }

  saveCourierAddress(order: StaffPickupDetail): Promise<void> {
    return this.act(null, () => this.pickups.setCourierAddress(order.id, this.english));
  }

  retryAddress(order: StaffPickupDetail): Promise<void> {
    return this.act(null, () => this.pickups.staffAction(order.id, 'retry-address'));
  }

  /** Keeps what the customer already typed in English and leaves the rest for staff. */
  private startEnglish({ address }: StaffPickupDetail): CourierAddress {
    const keep = (value = ''): string => (/^[\x20-\x7E]*$/.test(value) ? value : '');
    return { name: keep(address.name), line: keep(address.line), landmark: keep(address.landmark), city: keep(address.city) };
  }

  cancelOrder(order: StaffPickupDetail): Promise<void> {
    return this.act({
      title: 'Cancel this pickup?',
      message: order.paymentStatus === 'paid'
        ? `The courier pickup for ${order.orderNumber} will be cancelled and ₹${order.amounts.total} refunded to the customer.`
        : `${order.orderNumber} will be closed. No payment was taken.`,
      confirmText: 'Cancel pickup',
      cancelText: 'Keep it'
    }, () => this.pickups.staffAction(order.id, 'cancel'));
  }

  recordCash(order: StaffPickupDetail): Promise<void> {
    return this.act({
      title: 'Cash received?',
      message: `This records ₹${order.amounts.total} in cash for ${order.orderNumber}. It cannot be undone here.`,
      confirmText: 'Record cash',
      confirmClass: 'btn-primary',
      icon: 'fas fa-check'
    }, () => this.pickups.staffAction(order.id, 'cash-received'));
  }

  retryRefund(order: StaffPickupDetail): Promise<void> {
    return this.act({
      title: 'Try the refund again?',
      message: `₹${order.amounts.total} will be refunded for ${order.orderNumber}. Check first that the payment gateway does not already show this refund.`,
      confirmText: 'Refund',
      confirmClass: 'btn-primary',
      icon: 'fas fa-undo'
    }, () => this.pickups.staffAction(order.id, 'retry-refund'));
  }

  /** Whether choosing this status can send the customer a WhatsApp message. */
  sendsMessage(status: PickupStatus | ''): boolean {
    return !!status && !!this.summary?.settings.messageStatuses.includes(status);
  }

  async setOrderStatus(order: StaffPickupDetail): Promise<void> {
    const status = this.newStatus;
    if (!status) return;
    const notify = this.notifyCustomer && this.sendsMessage(status);
    const reopensCancel = !order.canCancel && BEFORE_COLLECTION.includes(status);
    await this.act({
      title: `Change to "${this.statusMeta[status].label}"?`,
      message: [
        `${order.orderNumber} is now "${this.statusMeta[order.status].label}".`,
        notify ? `${order.address.name} will get a WhatsApp message.` : 'No WhatsApp message will be sent.',
        reopensCancel ? 'The customer will be able to cancel again.' : ''
      ].filter(Boolean).join(' '),
      confirmText: 'Change status',
      confirmClass: 'btn-primary',
      icon: 'fas fa-check'
    }, () => this.pickups.setStatus(order.id, status, notify), (detail) => {
      this.newStatus = '';
      const last = detail.notifications[detail.notifications.length - 1];
      if (notify && last?.status === 'failed') {
        this.toast.error(`Status changed, but the WhatsApp message failed: ${last.error || 'unknown reason'}`);
      }
    });
  }

  refreshCourier(order: StaffPickupDetail): Promise<void> {
    return this.act(null, () => this.pickups.staffAction(order.id, 'refresh'));
  }

  /** Asks first when there is something to confirm, runs the action, then refreshes the list. */
  private async act(
    confirm: ConfirmationConfig | null,
    request: () => Observable<StaffPickupDetail>,
    done?: (detail: StaffPickupDetail) => void
  ): Promise<void> {
    if (this.working) return;
    if (confirm && !(await this.confirmation.confirm(confirm))) return;
    this.working = true;
    request().subscribe({
      next: (detail) => {
        this.working = false;
        if (this.expandedId === detail.id) this.detail = detail;
        if (detail.addressOnHold) this.toast.error(`${detail.orderNumber} still needs an English address`);
        else this.toast.success(`${detail.orderNumber}: ${this.statusMeta[detail.status].label}`);
        done?.(detail);
        this.loadAll(true);
      },
      error: (err: HttpErrorResponse) => {
        this.working = false;
        this.toast.error(err.error?.error || 'Could not update this pickup');
      }
    });
  }

  // ── Display ──

  /** "Payment received" would be wrong for an order that is paid in cash later. */
  statusLabel(order: Pick<StaffPickupOrder, 'status' | 'paymentMethod'>, status: PickupStatus = order.status): string {
    return status === 'paid' && order.paymentMethod === 'cod' ? 'Booking confirmed' : this.statusMeta[status].label;
  }

  sourceLabel(source: string): string {
    const labels: Record<string, string> = {
      customer: 'Customer', staff: 'Staff', courier: 'Courier', payment: 'Payment', system: 'System'
    };
    return labels[source] || source;
  }

  /** "picked_up#2" → "Samples picked up" */
  messageLabel(event: string): string {
    const name = event.split('#')[0];
    if (name === 'confirmed') return 'Booking confirmed';
    return this.statusMeta[name as PickupStatus]?.label || name;
  }
}
