export type EventStatus = 'received' | 'processing' | 'completed' | 'failed';
export type DeliveryStatus = 'pending' | 'success' | 'failed' | 'dead_letter';

export interface WebhookEvent {
  id: string;
  source: string;
  externalId: string;
  payload: unknown;
  signature: string;
  status: EventStatus;
  receivedAt: Date;
  completedAt: Date | null;
}

export interface DeliveryAttempt {
  id: string;
  eventId: string;
  downstream: string;
  attempt: number;
  status: DeliveryStatus;
  errorMessage: string | null;
  attemptedAt: Date;
  completedAt: Date | null;
}

export interface ProcessJobData {
  eventId: string;
  downstream: 'accounting' | 'crm' | 'warehouse';
}
