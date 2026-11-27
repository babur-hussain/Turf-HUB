import { Global, Module, Logger } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule, getConnectionToken } from '@nestjs/mongoose';
import { ClientSession, Connection } from 'mongoose';
import { RedisService } from './redis.service';

const logger = new Logger('MongoTransactions');

export interface TransactionRetryOptions {
  maxRetries?: number; // Default: 5 attempts
  initialDelayMs?: number; // Default: 100ms
  maxDelayMs?: number; // Default: 2000ms
}

/**
 * Executes an operation inside a MongoDB transaction with automated retry on
 * TransientTransactionError and UnknownTransactionCommitResult with exponential backoff & full jitter.
 */
export async function withTransactionRetry<T>(
  connection: Connection,
  operation: (session: ClientSession) => Promise<T>,
  options: TransactionRetryOptions = {},
): Promise<T> {
  const maxRetries = options.maxRetries ?? 5;
  const initialDelayMs = options.initialDelayMs ?? 100;
  const maxDelayMs = options.maxDelayMs ?? 2000;

  let attempt = 0;

  while (attempt <= maxRetries) {
    attempt++;
    const session = await connection.startSession({
      defaultTransactionOptions: {
        readConcern: { level: 'majority' },
        writeConcern: { w: 'majority', j: true },
        readPreference: 'primary',
      },
    });

    try {
      let result: T | undefined;
      await session.withTransaction(async () => {
        result = await operation(session);
      });
      return result as T;
    } catch (err: any) {
      const isTransient =
        err?.hasErrorLabel?.('TransientTransactionError') ||
        err?.hasErrorLabel?.('UnknownTransactionCommitResult') ||
        err?.name === 'MongoTransactionError' ||
        err?.message?.includes('WriteConflict') ||
        err?.code === 112 || // WriteConflict
        err?.code === 251; // NoSuchTransaction

      if (isTransient && attempt <= maxRetries) {
        // Exponential backoff with full jitter
        const backoff = Math.min(maxDelayMs, initialDelayMs * Math.pow(2, attempt - 1));
        const delay = Math.floor(Math.random() * backoff);
        logger.warn(
          `Transient MongoDB transaction error on attempt ${attempt}/${maxRetries}. Retrying in ${delay}ms... Error: ${err.message}`,
        );
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }

      throw err;
    } finally {
      await session.endSession();
    }
  }

  throw new Error(`MongoDB transaction failed after ${maxRetries} retry attempts.`);
}

/**
 * Standard transaction wrapper - delegates to withTransactionRetry.
 */
export async function withTransaction<T>(
  connection: Connection,
  operation: (session: ClientSession) => Promise<T>,
): Promise<T> {
  return withTransactionRetry(connection, operation);
}

export const TRANSACTION_HELPER = 'TRANSACTION_HELPER';

@Global()
@Module({
  imports: [
    ConfigModule,
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        uri:
          config.get<string>('MONGO_URI') ||
          process.env.MONGO_URI ||
          'mongodb://localhost:27017/turfhub_test?replicaSet=rs0&directConnection=true',
        dbName: config.get<string>('MONGO_DB_NAME') || process.env.MONGO_DB_NAME || 'turfhub',
        retryWrites: true,
        retryReads: true,
        w: 'majority',
        readPreference: 'primary',
        autoIndex: process.env.NODE_ENV !== 'production',
        minPoolSize: Number(config.get('MONGO_MIN_POOL_SIZE')) || 5,
        maxPoolSize: Number(config.get('MONGO_MAX_POOL_SIZE')) || 50,
        serverSelectionTimeoutMS: Number(config.get('MONGO_SERVER_SELECTION_TIMEOUT_MS')) || 5000,
        socketTimeoutMS: Number(config.get('MONGO_SOCKET_TIMEOUT_MS')) || 45000,
      }),
      inject: [ConfigService],
    }),
  ],
  providers: [
    RedisService,
    {
      provide: TRANSACTION_HELPER,
      useFactory: (connection: Connection) => {
        return <T>(operation: (session: ClientSession) => Promise<T>) =>
          withTransactionRetry(connection, operation);
      },
      inject: [getConnectionToken()],
    },
  ],
  exports: [MongooseModule, TRANSACTION_HELPER, RedisService],
})
export class DatabaseModule {}
