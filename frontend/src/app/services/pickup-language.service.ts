import { Injectable, computed, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { PICKUP_TEXT, PickupLanguage, PickupText } from './pickup-text';

const STORAGE_KEY = 'pickupLanguage';

/** A sentence that is worded when shown, so it follows the language if the customer switches. */
export type PickupMessage = (t: PickupText) => string;

/** The language of the customer pickup screens. Gujarati until the customer picks English. */
@Injectable({ providedIn: 'root' })
export class PickupLanguageService {
  private readonly selected = signal<PickupLanguage>(this.stored());

  readonly current = this.selected.asReadonly();
  readonly text = computed<PickupText>(() => PICKUP_TEXT[this.selected()]);

  use(language: PickupLanguage): void {
    this.selected.set(language);
    try { localStorage.setItem(STORAGE_KEY, language); } catch { /* applies until the app closes */ }
  }

  private stored(): PickupLanguage {
    try { return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'gu'; } catch { return 'gu'; }
  }
}

/** Finds the wording for a failed request or payment. */
export function pickupErrorMessage(err: unknown): PickupMessage {
  if (!(err instanceof HttpErrorResponse)) {
    const code = err instanceof Error ? err.message : '';
    return (t) => t.errors[code] || t.somethingWrong;
  }
  if (err.status === 0) return (t) => t.offline;
  const code = errorCode(err);
  const serverMessage = typeof err.error?.error === 'string' ? err.error.error : '';
  return (t) => t.errors[code] || (t.showServerMessage && serverMessage) || t.somethingWrong;
}

/** Pickup endpoints send `code`; the login-code endpoints send `reason`, or only a status. */
function errorCode({ status, error }: HttpErrorResponse): string {
  if (error?.code) return error.code;
  if (error?.reason) return `OTP_${error.reason}`;
  if (status === 429) return 'TOO_MANY_REQUESTS';
  if (status === 409) return 'PHONE_TAKEN';
  if (status === 502) return 'OTP_NOT_SENT';
  return '';
}
