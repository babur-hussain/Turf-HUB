export interface ApiClientConfig {
  baseUrl: string;
  getToken?: () => Promise<string | null>;
  getTenantId?: () => string | null;
  onUnauthorized?: () => Promise<void>;
  onServerTimeSync?: (serverTimeMs: number, skewMs: number) => void;
}

export interface RequestOptions {
  headers?: Record<string, string>;
  params?: Record<string, any>;
  idempotencyKey?: string;
  skipAuth?: boolean;
  signal?: AbortSignal;
}

export interface ApiResponse<T = any> {
  data: T;
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
  };
  serverTime?: Date;
  requestId?: string;
}
