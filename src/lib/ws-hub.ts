import { WebSocket, WebSocketServer } from 'ws';
import type { IncomingMessage } from 'node:http';
import type { Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { verifyAdminToken } from '../middleware/auth.ts';
import { getAdminSnapshot, getSiteRuntimeState, getWeddingSettings } from '../db/repository.ts';
import type { AdminRealtimeEvent, SiteRuntimeStateDTO, WeddingSettingsDTO } from '../types/wedding.ts';

class AdminWebSocketHub {
  private adminWss: WebSocketServer | null = null;
  private publicWss: WebSocketServer | null = null;
  private adminClients = new Set<WebSocket>();
  private publicClients = new Set<WebSocket>();
  private heartbeatInterval: NodeJS.Timeout | null = null;

  attach(server: HttpServer) {
    if (this.adminWss) return;

    this.adminWss = new WebSocketServer({ noServer: true });
    this.publicWss = new WebSocketServer({ noServer: true });

    this.adminWss.on('connection', async (ws: WebSocket) => {
      this.adminClients.add(ws);
      let isAlive = true;

      ws.on('pong', () => {
        isAlive = true;
      });
      ws.on('close', () => {
        this.adminClients.delete(ws);
      });
      ws.on('error', () => {
        this.adminClients.delete(ws);
      });

      (ws as WebSocket & { _isAliveCheck?: () => boolean; _resetAlive?: () => void })._isAliveCheck =
        () => isAlive;
      (ws as WebSocket & { _resetAlive?: () => void })._resetAlive = () => {
        isAlive = false;
      };

      try {
        const snapshot = await getAdminSnapshot();
        this.sendToClient(ws, { type: 'init', payload: snapshot });
      } catch (error) {
        console.error('Failed to send initial WebSocket snapshot:', error);
      }
    });

    this.publicWss.on('connection', async (ws: WebSocket) => {
      this.publicClients.add(ws);
      let isAlive = true;

      ws.on('pong', () => {
        isAlive = true;
      });
      ws.on('close', () => {
        this.publicClients.delete(ws);
      });
      ws.on('error', () => {
        this.publicClients.delete(ws);
      });

      (ws as WebSocket & { _isAliveCheck?: () => boolean; _resetAlive?: () => void })._isAliveCheck =
        () => isAlive;
      (ws as WebSocket & { _resetAlive?: () => void })._resetAlive = () => {
        isAlive = false;
      };

      try {
        const [settings, runtimeState] = await Promise.all([
          getWeddingSettings(),
          getSiteRuntimeState(),
        ]);
        this.sendToClient(ws, { type: 'settings:updated', payload: { settings } });
        this.sendToClient(ws, { type: 'runtime:updated', payload: { state: runtimeState } });
      } catch (error) {
        console.error('Failed to send initial settings over public WebSocket:', error);
      }
    });

    this.heartbeatInterval = setInterval(() => {
      for (const collection of [this.adminClients, this.publicClients]) {
        for (const client of collection) {
          const tracked = client as WebSocket & {
            _isAliveCheck?: () => boolean;
            _resetAlive?: () => void;
          };
          if (tracked._isAliveCheck && !tracked._isAliveCheck()) {
            collection.delete(client);
            client.terminate();
            continue;
          }
          tracked._resetAlive?.();
          if (client.readyState === WebSocket.OPEN) {
            client.ping();
          }
        }
      }
    }, 30000);

    server.on('upgrade', async (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      try {
        const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);

        if (reqUrl.pathname === '/ws/public') {
          this.publicWss?.handleUpgrade(request, socket, head, (ws) => {
            this.publicWss?.emit('connection', ws, request);
          });
          return;
        }

        if (reqUrl.pathname !== '/ws/admin') {
          return;
        }

        const token = reqUrl.searchParams.get('token') || '';
        const principal = await verifyAdminToken(token);
        if (!principal) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }

        this.adminWss?.handleUpgrade(request, socket, head, (ws) => {
          this.adminWss?.emit('connection', ws, request);
        });
      } catch (error) {
        console.error('WebSocket upgrade error:', error);
        socket.destroy();
      }
    });
  }

  private sendToClient(client: WebSocket, event: AdminRealtimeEvent) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(event));
    }
  }

  broadcast(event: AdminRealtimeEvent) {
    const serialized = JSON.stringify(event);
    for (const client of this.adminClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  broadcastSettings(settings: WeddingSettingsDTO) {
    const event: AdminRealtimeEvent = {
      type: 'settings:updated',
      payload: { settings },
    };
    const serialized = JSON.stringify(event);
    for (const client of this.adminClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
    for (const client of this.publicClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  broadcastRegistryChanged() {
    const event: AdminRealtimeEvent = {
      type: 'registry:changed',
      payload: { updatedAt: new Date().toISOString() },
    };
    const serialized = JSON.stringify(event);
    for (const client of this.publicClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  broadcastPicturesUpdated() {
    const event: AdminRealtimeEvent = {
      type: 'pictures:updated',
      payload: { updatedAt: new Date().toISOString() },
    };
    const serialized = JSON.stringify(event);
    for (const client of this.publicClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  broadcastRuntimeState(state: SiteRuntimeStateDTO) {
    const event: AdminRealtimeEvent = {
      type: 'runtime:updated',
      payload: { state },
    };
    const serialized = JSON.stringify(event);
    for (const client of this.adminClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
    for (const client of this.publicClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  broadcastChatUpdated(payload: {
    scope: 'public' | 'direct';
    pairKey: string | null;
    guestIds: number[];
  }) {
    const event: AdminRealtimeEvent = {
      type: 'chat:updated',
      payload: {
        ...payload,
        updatedAt: new Date().toISOString(),
      },
    };
    const serialized = JSON.stringify(event);
    for (const client of this.adminClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
    for (const client of this.publicClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  close() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    this.adminWss?.close();
    this.publicWss?.close();
    this.adminWss = null;
    this.publicWss = null;
  }
}

export const adminWsHub = new AdminWebSocketHub();
