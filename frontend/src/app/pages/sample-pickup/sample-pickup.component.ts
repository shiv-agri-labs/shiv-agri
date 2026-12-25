import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { Observable, Subscription, firstValueFrom } from 'rxjs';
import { AuthService, User } from '../../services/auth.service';
import { PickupLanguageService, PickupMessage, pickupErrorMessage } from '../../services/pickup-language.service';
import { PickupText } from '../../services/pickup-text';
import { PickupPaymentService } from '../../services/pickup-payment.service';
import {
  PickupAddress, PickupConfig, PickupItem, PickupItemRequest, PickupQuote, PickupSampleType, PickupTest, SamplePickupService
} from '../../services/sample-pickup.service';
import { LanguageTabsComponent } from '../../components/language-tabs/language-tabs.component';
import { SampleSlipComponent } from '../../components/sample-slip/sample-slip.component';

type Step = 'samples' | 'area' | 'phone' | 'address' | 'review';

interface SampleRow {
  type: PickupSampleType;
  test: PickupTest;
  quantity: number;
}

const DRAFT_KEY = 'samplePickupDraft';

/**
 * Guided booking of a home sample pickup: samples → area → mobile → address → pay.
 * Signed-in customers with a confirmed number skip the mobile step. Every amount shown comes
 * from the server, which also recalculates it when the order is placed. All wording comes from
 * `t`, in the language chosen on the tabs; switching keeps the step and everything filled in.
 */
@Component({
  selector: 'app-sample-pickup',
  standalone: true,
  imports: [NgTemplateOutlet, FormsModule, RouterLink, LanguageTabsComponent, SampleSlipComponent],
  templateUrl: './sample-pickup.component.html',
  styleUrls: ['./pickup-shared.css', './sample-pickup.component.css']
})
export class SamplePickupComponent implements OnInit, OnDestroy {
  @ViewChild('stepHeading') private stepHeading?: ElementRef<HTMLElement>;

  readonly language = inject(PickupLanguageService);

  config: PickupConfig | null = null;
  configFailed = false;
  rows: SampleRow[] = [];
  user: User | null = null;

  step: Step = 'samples';
  busy = false;
  error: PickupMessage | null = null;
  notice: PickupMessage | null = null;

  pincode = '';
  quote: PickupQuote | null = null;

  phone = '';
  otp = '';
  otpSent = false;
  otpLength = 6;
  resendIn = 0;

  address = { name: '', line: '', landmark: '', city: '' };
  savedAddresses: PickupAddress[] = [];

  private requestId = this.newRequestId();
  private resendTimer: ReturnType<typeof setInterval> | null = null;
  private userSub?: Subscription;
  private addressesFor = '';
  /** Keeps the step count steady once the mobile step has been shown. */
  private phoneAsked = false;

  constructor(
    private pickups: SamplePickupService,
    private payments: PickupPaymentService,
    private auth: AuthService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.userSub = this.auth.currentUser$.subscribe((user) => {
      this.user = user;
      if (user) {
        this.phone = this.nationalNumber(user) || this.phone;
        this.loadAddresses(user);
      } else {
        this.savedAddresses = [];
        this.addressesFor = '';
      }
    });
    this.loadConfig();
  }

  ngOnDestroy(): void {
    this.userSub?.unsubscribe();
    this.stopResendTimer();
  }

  loadConfig(): void {
    this.configFailed = false;
    this.pickups.loadConfig().subscribe({
      next: (config) => {
        this.config = config;
        this.rows = (config.sampleTypes || []).flatMap((type) =>
          type.tests.map((test) => ({
            type,
            test,
            quantity: 0
          }))
        );
        this.restoreDraft();
      },
      error: () => (this.configFailed = true)
    });
  }

  // ── Language ──

  get t(): PickupText {
    return this.language.text();
  }

  get isGujarati(): boolean {
    return this.language.current() === 'gu';
  }

  rowName(row: SampleRow): string {
    return this.isGujarati ? row.type.labelGu : row.type.label;
  }

  rowDescription(row: SampleRow): string {
    return (this.isGujarati && row.test.descriptionGu) || row.test.description;
  }

  // ── Steps ──

  get steps(): Step[] {
    return this.needsPhone || this.phoneAsked ? ['samples', 'area', 'phone', 'address', 'review'] : ['samples', 'area', 'address', 'review'];
  }

  get stepNumber(): number {
    return this.steps.indexOf(this.step) + 1;
  }

  get progress(): number {
    return this.stepNumber / this.steps.length;
  }

  private get needsPhone(): boolean {
    return !this.user?.phoneVerified || !this.nationalNumber(this.user);
  }

  private goTo(step: Step): void {
    this.step = step;
    if (step === 'phone') this.phoneAsked = true;
    this.error = null;
    this.notice = null;
    // Move focus with the content so screen readers and keyboards start at the new question.
    setTimeout(() => {
      window.scrollTo({ top: 0 });
      this.stepHeading?.nativeElement.focus({ preventScroll: true });
    });
  }

  back(): void {
    const before = this.steps.slice(0, this.steps.indexOf(this.step));
    // A number that is already confirmed has nothing left to ask.
    const previous = before.filter((step) => step !== 'phone' || this.needsPhone).pop();
    if (previous) this.goTo(previous);
  }

  // ── 1. Samples ──

  changeQuantity(row: SampleRow, by: number): void {
    const quantity = Math.min(row.type.maxQuantity, Math.max(0, row.quantity + by));
    if (quantity === row.quantity) return;
    row.quantity = quantity;
    this.quote = null; // weight changed, so the delivery charge has to be asked again
    this.bookingChanged();
  }

  submitSamples(): void {
    if (!this.requestedItems.length) {
      this.error = (t) => t.noSamples;
      return;
    }
    this.goTo('area');
  }

  // ── 2. Area ──

  onPincodeInput(event: Event): void {
    this.pincode = this.digits(event, 6);
    this.quote = null;
    this.bookingChanged();
  }

  async submitArea(): Promise<void> {
    if (this.busy) return;
    if (this.quote) {
      this.goTo(this.needsPhone ? 'phone' : 'address');
      return;
    }
    if (!/^[1-9]\d{5}$/.test(this.pincode)) {
      this.error = (t) => t.badPin;
      return;
    }
    const quote = await this.run(this.pickups.quote(this.requestedItems, this.pincode));
    if (quote) this.quote = quote;
  }

  useSavedAddress(saved: PickupAddress): void {
    this.address = { name: saved.name, line: saved.line, landmark: saved.landmark || '', city: saved.city };
    if (saved.pincode !== this.pincode) {
      this.pincode = saved.pincode;
      this.quote = null;
    }
    this.bookingChanged();
    if (this.step === 'area' && !this.quote) void this.submitArea();
  }

  // ── 3. Mobile ──

  /** An account's number cannot be changed, so a signed-in customer confirms the one on file. */
  get phoneLocked(): boolean {
    return !!this.user && !!this.nationalNumber(this.user);
  }

  onPhoneInput(event: Event): void {
    this.phone = this.digits(event, 10);
    this.otpSent = false;
    this.otp = '';
    this.error = null;
    this.stopResendTimer();
  }

  onOtpInput(event: Event): void {
    this.otp = this.digits(event, this.otpLength);
    this.error = null;
  }

  submitPhone(): void {
    if (this.otpSent) void this.verifyOtp();
    else void this.sendOtp();
  }

  async sendOtp(): Promise<void> {
    if (this.busy || this.resendIn > 0) return;
    if (!/^[6-9]\d{9}$/.test(this.phone)) {
      this.error = (t) => t.badPhone;
      return;
    }
    const response = await this.run(this.attachToAccount
      ? this.auth.requestProfilePhoneOtp('+91', this.phone)
      : this.auth.requestPhoneOtp('+91', this.phone, 'sample_pickup'));
    if (!response) return;
    this.otpSent = true;
    this.otp = '';
    this.otpLength = response.otpLength;
    this.startResendTimer(response.resendAfterSeconds);
  }

  private async verifyOtp(): Promise<void> {
    if (this.busy) return;
    if (this.otp.length !== this.otpLength) {
      this.error = (t) => t.badOtp(this.otpLength);
      return;
    }
    const verify: Observable<unknown> = this.attachToAccount
      ? this.auth.verifyProfilePhoneOtp('+91', this.phone, this.otp)
      : this.auth.verifyPhoneOtp('+91', this.phone, this.otp, 'sample_pickup');
    if (!(await this.run(verify))) return;
    this.otpSent = false;
    this.otp = '';
    this.stopResendTimer();
    this.goTo('address');
  }

  /** Signed in with Google but no number yet: the code links the number to that account. */
  private get attachToAccount(): boolean {
    return !!this.user && !this.user.phoneNumber;
  }

  // ── 4. Address ──

  submitAddress(): void {
    const { name, line, city } = this.address;
    if (!name.trim() || !line.trim() || !city.trim()) {
      this.error = (t) => t.badAddress;
      return;
    }
    this.goTo('review');
  }

  get nearbyAddresses(): PickupAddress[] {
    return this.savedAddresses.filter((saved) => saved.pincode === this.pincode);
  }

  // ── 5. Review & pay ──

  /** Online payment is switched off on the server, so the order is booked with cash due later. */
  get payInCash(): boolean {
    return this.config?.paymentMethod === 'cod';
  }

  async pay(): Promise<void> {
    if (this.busy || !this.quote) return;
    this.busy = true;
    this.error = null;
    this.notice = null;
    try {
      const started = await firstValueFrom(this.pickups.create({
        items: this.requestedItems,
        pincode: this.pincode,
        address: this.address,
        expectedTotal: this.quote.amounts.total,
        clientRequestId: this.requestId,
        paymentMethod: this.payInCash ? 'cod' : 'online'
      }));
      if (!started.payment) {
        this.finish(started.order.id);
        return;
      }
      const result = await this.payments.open(started);
      if (!result) {
        this.notice = (t) => t.notPaid;
        return;
      }
      await this.confirm(started.order.id, result);
    } catch (err) {
      this.handlePayError(err);
    } finally {
      this.busy = false;
    }
  }

  private async confirm(orderId: string, result: Record<string, unknown>): Promise<void> {
    try {
      const order = await firstValueFrom(this.pickups.confirmPayment(orderId, result));
      if (order.status === 'payment_failed') {
        this.error = (t) => t.paymentFailed;
        return;
      }
      if (order.status === 'awaiting_payment') {
        this.notice = (t) => t.notPaid;
        return;
      }
      this.finish(orderId);
    } catch (err) {
      // Money may have moved, so never leave the customer on a page that offers to pay again.
      this.finish(orderId, err);
    }
  }

  private handlePayError(err: unknown): void {
    const body = err instanceof HttpErrorResponse ? err.error : null;
    if (body?.code === 'PRICE_CHANGED' && body.details?.quote) this.quote = body.details.quote;
    this.error = pickupErrorMessage(err);
  }

  private finish(orderId: string, problem?: unknown): void {
    this.clearDraft();
    // Navigation state must be plain data; the tracking page words it in the chosen language.
    const body = problem instanceof HttpErrorResponse ? problem.error : null;
    const state = problem ? { problem: { code: body?.code || 'PAYMENT_CHECK_FAILED', error: body?.error || '' } } : {};
    void this.router.navigate(['/my-pickups', orderId], { state });
  }

  // ── Slip ──

  get requestedItems(): PickupItemRequest[] {
    return this.rows
      .filter((row) => row.quantity > 0)
      .map(({ type, test, quantity }) => ({ sampleType: type.key, testType: test.key, quantity }));
  }

  /** Until a PIN code is checked the lines use the listed prices; after that, the quote. */
  get slipItems(): PickupItem[] {
    if (this.quote) return this.quote.items;
    return this.rows.filter((row) => row.quantity > 0).map(({ type, test, quantity }) => ({
      sampleType: type.key,
      testType: test.key,
      label: test.label,
      labelGu: test.labelGu,
      typeLabel: type.label,
      typeLabelGu: type.labelGu,
      quantity,
      unitPrice: test.price,
      lineTotal: Math.round(test.price * quantity * 100) / 100
    }));
  }

  get slipTotal(): number {
    return this.quote ? this.quote.amounts.total : this.slipItems.reduce((sum, item) => sum + item.lineTotal, 0);
  }

  get addressText(): string {
    return this.t.address({ ...this.address, pincode: this.pincode, state: this.quote?.state });
  }

  // ── Helpers ──

  /** Runs one request with the busy and error state handled. Undefined means it failed. */
  private async run<T>(request: Observable<T>): Promise<T | undefined> {
    this.busy = true;
    this.error = null;
    try {
      return await firstValueFrom(request);
    } catch (err) {
      this.error = pickupErrorMessage(err);
      return undefined;
    } finally {
      this.busy = false;
    }
  }

  /**
   * Keeps only digits, typed on an English or a Gujarati keyboard. Returns them as 0–9 for the
   * server and shows them in the chosen language, leaving the cursor where it was.
   */
  private digits(event: Event, max: number): string {
    const input = event.target as HTMLInputElement;
    const clean = (text: string) =>
      text.replace(/[૦-૯]/g, (d) => String(d.charCodeAt(0) - 0x0ae6)).replace(/\D/g, '').slice(0, max);
    const value = clean(input.value);
    const cursor = clean(input.value.slice(0, input.selectionStart ?? input.value.length)).length;
    const shown = this.t.digits(value);
    if (input.value !== shown) {
      input.value = shown;
      input.setSelectionRange(cursor, cursor);
    }
    return value;
  }

  /** The 10-digit part of an Indian number on an account, or '' when there is none. */
  private nationalNumber(user: User): string {
    const digits = String(user.phoneNumber || '').replace(/\D/g, '');
    const national = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
    return /^[6-9]\d{9}$/.test(national) ? national : '';
  }

  private loadAddresses(user: User): void {
    if (this.addressesFor === user.id) return;
    this.addressesFor = user.id;
    this.pickups.addresses().subscribe({
      next: (addresses) => (this.savedAddresses = addresses),
      error: () => { /* a convenience only: the form still works without it */ }
    });
  }

  private startResendTimer(seconds: number): void {
    this.stopResendTimer();
    this.resendIn = seconds;
    this.resendTimer = setInterval(() => {
      this.resendIn--;
      if (this.resendIn <= 0) this.stopResendTimer();
    }, 1000);
  }

  private stopResendTimer(): void {
    if (this.resendTimer) clearInterval(this.resendTimer);
    this.resendTimer = null;
    this.resendIn = 0;
  }

  /**
   * Repeating "Pay" with the same id returns the same order. Any edit starts a new order,
   * and the unpaid one closes by itself.
   */
  bookingChanged(): void {
    this.requestId = this.newRequestId();
    this.error = null;
    this.notice = null;
    this.saveDraft();
  }

  private newRequestId(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  /** Keeps the form across a reload or a sign-in redirect. Cleared when the tab closes. */
  private saveDraft(): void {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
        items: this.requestedItems, pincode: this.pincode, address: this.address
      }));
    } catch { /* storage is full or blocked: the draft is optional */ }
  }

  private restoreDraft(): void {
    try {
      const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
      if (!draft) return;
      for (const item of draft.items || []) {
        const row = this.rows.find((r) => r.type.key === item.sampleType && r.test.key === item.testType);
        if (row) row.quantity = Math.min(row.type.maxQuantity, Math.max(0, Number(item.quantity) || 0));
      }
      this.pincode = String(draft.pincode || '');
      this.address = { ...this.address, ...draft.address };
    } catch {
      this.clearDraft();
    }
  }

  private clearDraft(): void {
    try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* nothing to clear */ }
  }
}
