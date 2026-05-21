import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayInit,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

@WebSocketGateway({
  cors: { origin: '*' },
  namespace: '/editor',
})
export class EditorGateway implements OnGatewayInit {
  private readonly logger = new Logger(EditorGateway.name);

  @WebSocketServer() server: Server;

  afterInit() {
    this.logger.log('Editor WebSocket initialized');
  }

  @SubscribeMessage('subscribe')
  handleSubscribe(client: Socket, jobId: string) {
    client.join(`editor:${jobId}`);
  }

  @OnEvent('editor.progress')
  handleProgress(payload: { jobId: string; percent: number; status: string }) {
    this.server.to(`editor:${payload.jobId}`).emit('progress', payload);
  }
}
