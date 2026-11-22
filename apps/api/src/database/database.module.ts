import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule, getConnectionToken } from '@nestjs/mongoose';
import { ClientSession, Connection } from 'mongoose';

/**
 * Helper to run operations within a MongoDB transaction.
 * Automatically handles session creation, startTransaction, commit, abort on error, and session end.
 */
export async function withTransaction<T>(
  connection: Connection,
  operation: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const session = await connection.startSession();
  try {
    session.startTransaction();
    const result = await operation(session);
    await session.commitTransaction();
    return result;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    await session.endSession();
  }
}

export const TRANSACTION_HELPER = 'TRANSACTION_HELPER';

@Global()
@Module({
  imports: [
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        uri: config.get<string>('MONGO_URI'),
        dbName: config.get<string>('MONGO_DB_NAME') || 'turfhub',
        retryWrites: true,
        w: 'majority',
        serverSelectionTimeoutMS: 5000,
      }),
      inject: [ConfigService],
    }),
  ],
  providers: [
    {
      provide: TRANSACTION_HELPER,
      useFactory: (connection: Connection) => {
        return <T>(operation: (session: ClientSession) => Promise<T>) =>
          withTransaction(connection, operation);
      },
      inject: [getConnectionToken()],
    },
  ],
  exports: [MongooseModule, TRANSACTION_HELPER],
})
export class DatabaseModule {}
