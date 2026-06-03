'use strict';

const { Server } = require('socket.io');
const { config } = require('./index');
const { verifyAccessToken } = require('../utils/token');
const prisma = require('./database');
const logger = require('./logger');

let io;

const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: config.corsOrigins,
      credentials: true,
    },
    pingTimeout: 60000,
    pingInterval: 25000,
  });

  // JWT auth middleware — every connection must carry a valid access token
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Authentication required'));
    try {
      const payload = verifyAccessToken(token);
      socket.userId = payload.sub;
      return next();
    } catch {
      return next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    logger.debug(`WS connected: userId=${socket.userId} id=${socket.id}`);

    // Personal room for direct notifications (future use)
    socket.join(`user:${socket.userId}`);

    // Client asks to join a chat room — validate membership first
    socket.on('join_room', async (connectionId) => {
      if (typeof connectionId !== 'string') return;
      try {
        const member = await prisma.connection.findFirst({
          where: {
            id: connectionId,
            OR: [{ user1Id: socket.userId }, { user2Id: socket.userId }],
          },
          select: { id: true },
        });
        if (member) socket.join(`connection:${connectionId}`);
      } catch (err) {
        logger.warn(`join_room error: ${err.message}`);
      }
    });

    socket.on('leave_room', (connectionId) => {
      if (typeof connectionId === 'string') socket.leave(`connection:${connectionId}`);
    });

    // Typing indicators — forwarded to the other participant only
    socket.on('typing_start', ({ connectionId }) => {
      if (typeof connectionId === 'string') {
        socket.to(`connection:${connectionId}`).emit('typing_start', { userId: socket.userId });
      }
    });

    socket.on('typing_stop', ({ connectionId }) => {
      if (typeof connectionId === 'string') {
        socket.to(`connection:${connectionId}`).emit('typing_stop', { userId: socket.userId });
      }
    });

    socket.on('disconnect', (reason) => {
      logger.debug(`WS disconnected: userId=${socket.userId} reason=${reason}`);
    });
  });

  return io;
};

// Returns undefined when called outside a running server (e.g. tests)
const getIO = () => io;

module.exports = { initSocket, getIO };
