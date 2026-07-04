import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

type Session = {
  id: string;
  waveform: any;
  currentTime: number;
  isPlaying: boolean;
};

@WebSocketGateway({
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
  transports: ['polling', 'websocket'],
})
export class SyncGateway {
  @WebSocketServer()
  server!: Server;

  private sessions = new Map<string, Session>();
  handleConnection(client: Socket) {
    console.log(`✅ Cliente conectado: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    console.log(`🔌 Cliente desconectado: ${client.id}`);
  }
  createSession(sessionId: string, waveform: any) {
    this.sessions.set(sessionId, {
      id: sessionId,
      waveform,
      currentTime: 0,
      isPlaying: false,
    });
  }

  @SubscribeMessage('PLAY')
  handlePlay(@MessageBody() data: { sessionId: string; time: number }) {
    const session = this.sessions.get(data.sessionId);
    console.log('PLAY recebido:', data);
    console.log('Session encontrada?', !!session);
    if (!session) return;

    session.currentTime = data.time;
    session.isPlaying = true;

    this.server.emit('PLAY', {
      sessionId: data.sessionId,
      videoTime: data.time,
      serverTime: Date.now(),
      payload: session.waveform,
    });
  }

  @SubscribeMessage('PAUSE')
  handlePause(@MessageBody() data: { sessionId: string; time: number }) {
    const session = this.sessions.get(data.sessionId);
    if (!session) return;
    console.log('PAUSE recebido:', data);
    console.log('Session encontrada?', !!session);
    session.currentTime = data.time;
    session.isPlaying = false;

    this.server.emit('PAUSE', {
      sessionId: data.sessionId,
      videoTime: data.time,
      serverTime: Date.now(),
    });
  }

  @SubscribeMessage('SEEK')
  handleSeek(@MessageBody() data: { sessionId: string; time: number }) {
    const session = this.sessions.get(data.sessionId);
    console.log('SEEK recebido:', data);
    if (!session) return;

    session.currentTime = data.time;

    this.server.emit('SEEK', {
      sessionId: data.sessionId,
      videoTime: data.time,
      serverTime: Date.now(),
    });
  }
}
