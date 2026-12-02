import { ApiClient } from './client';
import { RequestOptions } from './types';

export interface PlatformSettingsDto {
  defaultCommissionBps: number;
  refundThresholdPaise: number;
  transferHoldHours: number;
  maintenanceMode: boolean;
  scoring: {
    enabledPacks: string[];
  };
  updatedAt?: string;
}

export interface RegisteredPackSummary {
  sportId: string;
  packVersion: number;
  displayName: string;
  supportedDepths: Array<'QUICK' | 'STANDARD' | 'DETAILED'>;
  defaultDepth: 'QUICK' | 'STANDARD' | 'DETAILED';
}

export interface AdminSettingsResponse {
  settings: PlatformSettingsDto;
  registeredPacks: RegisteredPackSummary[];
}

export interface UpdateAdminSettingsPayload {
  defaultCommissionBps?: number;
  refundThresholdPaise?: number;
  transferHoldHours?: number;
  maintenanceMode?: boolean;
  scoring?: { enabledPacks?: string[] };
  reason: string;
}

export function createAdminSettingsApi(client: ApiClient) {
  return {
    getSettings: (options?: RequestOptions) =>
      client.request<AdminSettingsResponse>('/admin/settings', 'GET', undefined, options),
    updateSettings: (payload: UpdateAdminSettingsPayload, options?: RequestOptions) =>
      client.request<AdminSettingsResponse>('/admin/settings', 'PATCH', payload, options),
  };
}
