import { useEffect, useRef, useState } from 'react';
import type { ExecutionLogEntry, HubWebSocketEvent, SystemMetricsSnapshot } from '../types/hub';

export function useHubSocket() {
  const [connected, setConnected] = useState(false);
  const [liveTelemetry, setLiveTelemetry] = useState<SystemMetricsSnapshot | null>(null);
  const [liveLogs, setLiveLogs] = useState<ExecutionLogEntry[]>([]);
  const [lastEvent, setLastEvent] = useState<HubWebSocketEvent | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let active = true;
    let reconnectTimer: number | undefined;

    const connect = () => {
      if (!active) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          if (active) setConnected(true);
        };

        ws.onmessage = (evt) => {
          if (!active) return;
          try {
            const parsed = JSON.parse(String(evt.data)) as HubWebSocketEvent;
            setLastEvent(parsed);
            if (parsed.type === 'connected') {
              const payload = parsed.payload as { system?: SystemMetricsSnapshot };
              if (payload?.system) setLiveTelemetry(payload.system);
            } else if (parsed.type === 'telemetry') {
              setLiveTelemetry(parsed.payload as SystemMetricsSnapshot);
            } else if (parsed.type === 'log') {
              const entry = parsed.payload as ExecutionLogEntry;
              setLiveLogs((prev) => {
                if (prev.some((x) => x.id === entry.id)) return prev;
                return [entry, ...prev.slice(0, 49)];
              });
            }
          } catch {
            // Ignore malformed socket frames
          }
        };

        ws.onclose = () => {
          if (!active) return;
          setConnected(false);
          reconnectTimer = window.setTimeout(connect, 3500);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        if (active) setConnected(false);
      }
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  return { connected, liveTelemetry, liveLogs, lastEvent };
}
