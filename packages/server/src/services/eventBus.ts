import { EventEmitter } from 'node:events';
import type { AppEvent } from '@artdock/shared';

export class AppEventBus {
  private readonly emitter = new EventEmitter();
  private externalNotifyUrl: string | null = null;

  constructor(externalNotifyUrl?: string) {
    this.emitter.setMaxListeners(100);
    if (externalNotifyUrl) {
      this.externalNotifyUrl = externalNotifyUrl;
    }
  }

  public emit(event: Omit<AppEvent, 'timestamp'>): AppEvent {
    const fullEvent: AppEvent = {
      ...event,
      timestamp: new Date().toISOString(),
    };
    this.emitter.emit('app-event', fullEvent);

    if (this.externalNotifyUrl) {
      // Fire-and-forget bridge so standalone Stdio MCP clients also live-update the web UI
      fetch(this.externalNotifyUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(fullEvent),
      }).catch(() => {
        // Ignore if HTTP server is not running
      });
    }
    return fullEvent;
  }

  public emitRaw(fullEvent: AppEvent): void {
    this.emitter.emit('app-event', fullEvent);
  }

  public subscribe(listener: (event: AppEvent) => void): () => void {
    this.emitter.on('app-event', listener);
    return () => {
      this.emitter.off('app-event', listener);
    };
  }
}
