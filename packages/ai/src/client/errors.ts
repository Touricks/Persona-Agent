// Typed error for the shared Ark Responses transport client with redacted messages.

export class ArkResponsesClientError extends Error {
  readonly retryable: boolean;
  readonly httpStatus?: number;
  readonly providerStatus?: string;

  // Creates a transport error carrying retry classification and provider status metadata.
  constructor(message: string, options: { retryable?: boolean; httpStatus?: number; providerStatus?: string } = {}) {
    super(message);
    this.name = "ArkResponsesClientError";
    this.retryable = options.retryable ?? true;
    if (options.httpStatus !== undefined) {
      this.httpStatus = options.httpStatus;
    }
    if (options.providerStatus !== undefined) {
      this.providerStatus = options.providerStatus;
    }
  }
}
