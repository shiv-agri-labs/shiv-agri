/** Error with an HTTP status, a stable code and text that is safe to show a customer. */
class SamplePickupError extends Error {
  constructor(message, { status = 400, code = 'SAMPLE_PICKUP_ERROR', details = null } = {}) {
    super(message);
    this.name = 'SamplePickupError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Failure talking to an outside provider. `permanent` means retrying will not help. */
class ProviderError extends Error {
  constructor(message, { permanent = false, status = null } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
    this.permanent = permanent;
  }
}

module.exports = { SamplePickupError, ProviderError };
