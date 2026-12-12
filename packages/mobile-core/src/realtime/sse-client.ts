import { AppState, AppStateStatus } from 'react-native';
import { QueryClient } from '@tanstack/react-query';
import { tokenStorage } from '../auth/auth-tokens';

export interface SseEvent {
  type: string;
  data: any;
  timestamp: string;
}

export interface SseClientConfig {
  baseUrl?: string;
  queryClient: QueryClient;
  onEvent?: (event: SseEvent) => void;
}

export class MobileSseClient {
  private baseUrl: string;
  private queryClient: QueryClient;
  private onEvent?: (event: SseEvent) => void;

  private isConnected = false;
  private shouldRun = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setTimeout> | null = null;
  private abortController: AbortController | null = null;
  private listeners: Map<string, Set<(event: SseEvent) => void>> = new Map();

  private readonly MIN_BACKOFF_MS = 1000;
  private readonly MAX_BACKOFF_MS = 30000;
  private readonly HEARTBEAT_TIMEOUT_MS = 35000;

  constructor(config: SseClientConfig) {
    this.baseUrl =
      config.baseUrl || process.env.EXPO_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1';
    this.queryClient = config.queryClient;
    this.onEvent = config.onEvent;

    // Listen to foreground/background transitions
    AppState.addEventListener('change', this.handleAppStateChange.bind(this));
  }

  private handleAppStateChange(nextState: AppStateStatus) {
    if (nextState === 'active') {
      if (this.shouldRun && !this.isConnected) {
        this.reconnectAttempts = 0;
        this.connect();
      }
    } else if (nextState === 'background' || nextState === 'inactive') {
      this.disconnect();
    }
  }

  async start(): Promise<void> {
    this.shouldRun = true;
    await this.connect();
  }

  stop(): void {
    this.shouldRun = false;
    this.disconnect();
  }

  public disconnect(): void {
    this.isConnected = false;
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer) {
      clearTimeout(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  public subscribe(eventType: string, listener: (event: SseEvent) => void): () => void {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set());
    }
    this.listeners.get(eventType)!.add(listener);

    return () => {
      this.listeners.get(eventType)?.delete(listener);
    };
  }

  public handleIncomingEvent(event: SseEvent): void {
    this.handleEventSideEffects(event);
    this.onEvent?.(event);
    const eventListeners = this.listeners.get(event.type);
    if (eventListeners) {
      for (const listener of eventListeners) {
        listener(event);
      }
    }
  }

  private resetHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearTimeout(this.heartbeatTimer);
    }
    this.heartbeatTimer = setTimeout(() => {
      console.warn('SSE heartbeat timeout exceeded. Reconnecting...');
      this.disconnect();
      this.scheduleReconnect();
    }, this.HEARTBEAT_TIMEOUT_MS);
  }

  private scheduleReconnect(): void {
    if (!this.shouldRun) return;

    const backoff = Math.min(
      this.MIN_BACKOFF_MS * Math.pow(2, this.reconnectAttempts) + Math.random() * 500,
      this.MAX_BACKOFF_MS
    );
    this.reconnectAttempts++;

    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, backoff);
  }

  private async connect(): Promise<void> {
    if (!this.shouldRun || this.isConnected) return;

    this.disconnect();
    this.abortController = new AbortController();

    try {
      const token = await tokenStorage.getAccessToken();
      const activeTenantId = await tokenStorage.getActiveTenantId();

      const headers: Record<string, string> = {
        Accept: 'text/event-stream',
        'Cache-Control': 'no-cache',
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (activeTenantId) headers['X-Tenant-Id'] = activeTenantId;

      const response = await fetch(`${this.baseUrl}/realtime/sse`, {
        headers,
        signal: this.abortController.signal,
      });

      if (!response.ok) {
        throw new Error(`SSE connection failed: ${response.status}`);
      }

      this.isConnected = true;
      this.reconnectAttempts = 0;
      this.resetHeartbeat();

      // In React Native / mobile environment: parse text streaming chunks
      const reader = (response as any).body?.getReader?.();
      if (!reader) {
        // Fallback or non-stream environment
        return;
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (this.isConnected) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const block of lines) {
          this.processSseBlock(block);
        }
      }
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        console.warn('SSE error:', err.message);
      }
      this.isConnected = false;
      this.scheduleReconnect();
    }
  }

  private processSseBlock(block: string): void {
    this.resetHeartbeat();

    const lines = block.split('\n');
    let eventType = 'message';
    let dataStr = '';

    for (const line of lines) {
      if (line.startsWith(':')) {
        // Comment or ping/heartbeat
        return;
      }
      if (line.startsWith('event:')) {
        eventType = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataStr = line.slice(5).trim();
      }
    }

    if (!dataStr) return;

    try {
      const parsedData = JSON.parse(dataStr);
      const event: SseEvent = {
        type: eventType,
        data: parsedData,
        timestamp: new Date().toISOString(),
      };

      this.handleIncomingEvent(event);
    } catch (err) {
      console.warn('Failed to parse SSE payload:', err);
    }
  }

  private handleEventSideEffects(event: SseEvent): void {
    // TanStack Query targeted cache invalidation
    switch (event.type) {
      case 'slot.booked':
      case 'slot.released':
      case 'slot.locked':
        this.queryClient.invalidateQueries({ queryKey: ['slots'] });
        this.queryClient.invalidateQueries({ queryKey: ['venues'] });
        break;

      case 'booking.updated':
      case 'booking.confirmed':
      case 'booking.cancelled':
        this.queryClient.invalidateQueries({ queryKey: ['bookings'] });
        this.queryClient.invalidateQueries({ queryKey: ['owner-today'] });
        break;

      case 'checkin.completed':
        this.queryClient.invalidateQueries({ queryKey: ['owner-today'] });
        this.queryClient.invalidateQueries({ queryKey: ['bookings'] });
        break;
    }
  }
}
