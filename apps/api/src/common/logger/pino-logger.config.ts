import { IncomingMessage } from 'http';
import { Params } from 'nestjs-pino';
import { REQUEST_ID_HEADER } from '../middleware/request-id.middleware';

export const pinoLoggerOptions: Params = {
  pinoHttp: {
    customProps: (req: IncomingMessage) => {
      const headerId = req.headers?.[REQUEST_ID_HEADER];
      const customId = (req as unknown as { id?: unknown }).id;
      return {
        requestId: String(headerId || customId || 'unknown'),
      };
    },
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers["x-firebase-appcheck"]',
        'req.headers["x-razorpay-signature"]',
        'req.headers["x-hub-signature-256"]',
        'req.headers.cookie',
        'req.body.password',
        'req.body.otp',
        'req.body.pan',
        'req.body.bankAccountNumber',
        'req.body.ifsc',
        'req.body.fcmToken',
        'req.body.fcmTokens',
        'req.body.token',
        'req.body.secret',
      ],
      censor: '[REDACTED]',
    },
    transport:
      process.env.NODE_ENV !== 'production'
        ? {
            target: 'pino-pretty',
            options: {
              colorize: true,
              singleLine: true,
              translateTime: 'SYS:standard',
            },
          }
        : undefined,
    level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  },
};
