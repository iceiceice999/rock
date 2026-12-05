export class SkyPaymentError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'SkyPaymentError';
    this.status = status;
  }
}
