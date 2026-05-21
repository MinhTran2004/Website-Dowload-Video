import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { DownloadProgress } from './download.service';

@WebSocketGateway({
  cors: { origin: '*' },
  namespace: '/progress',
})
export class DownloadGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(DownloadGateway.name);
  private clients = new Map<string, Set<string>>();

  @WebSocketServer() server: Server;

  afterInit() {
    this.logger.log('WebSocket Gateway initialized');
  }

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
    this.clients.forEach((rooms, room) => {
      rooms.delete(client.id);
    });
  }

  @SubscribeMessage('subscribe')
  handleSubscribe(client: Socket, downloadId: string) {
    client.join(`download:${downloadId}`);
    if (!this.clients.has(downloadId)) {
      this.clients.set(downloadId, new Set());
    }
    this.clients.get(downloadId)!.add(client.id);
    this.logger.log(`Client ${client.id} subscribed to ${downloadId}`);
  }

  @OnEvent('download.progress')
  handleProgress(payload: DownloadProgress) {
    this.server.to(`download:${payload.downloadId}`).emit('progress', payload);
  }
}
