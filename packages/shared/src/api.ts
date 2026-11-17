/** Base path for every Duewise REST endpoint. */
export const API_PREFIX = 'api/v1';

/** Shape of every error response produced by the API. Internal details are never included. */
export interface ApiErrorBody {
  statusCode: number;
  message: string | string[];
  error?: string;
}

export interface HealthStatus {
  status: 'ok' | 'degraded';
  database: 'up' | 'down';
  timestamp: string;
}
