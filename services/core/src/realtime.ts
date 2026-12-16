import type { Server as HttpServer } from 'node:http';
import type { FastifyBaseLogger } from 'fastify';
import { Server } from 'socket.io';

/** WebSocket gateway for screens and phones. Lobby logic arrives in stage 1. */
export function createRealtime(httpServer: HttpServer, log: FastifyBaseLogger): Server {
  const io = new Server(httpServer, { path: '/ws' });
  io.on('connection', (socket) => {
    log.debug({ socketId: socket.id }, 'socket connected');
    socket.on('ping', (ack: unknown) => {
      if (typeof ack === 'function') ack('pong');
    });
  });
  return io;
}
