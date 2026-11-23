import { Global, Injectable, Logger, Module, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as admin from 'firebase-admin';

export interface VerifiedFirebaseUser {
  uid: string;
  phone_number?: string;
  email?: string;
  name?: string;
  picture?: string;
  email_verified?: boolean;
}

@Injectable()
export class FirebaseAdminService implements OnModuleInit {
  private readonly logger = new Logger(FirebaseAdminService.name);
  private firebaseApp: admin.app.App | null = null;
  private isConfigured = false;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const emulatorHost = this.config.get<string>('FIREBASE_AUTH_EMULATOR_HOST');
    if (emulatorHost) {
      process.env['FIREBASE_AUTH_EMULATOR_HOST'] = emulatorHost;
      this.logger.log(`Using Firebase Auth Emulator at ${emulatorHost}`);
    }

    if (admin.apps.length > 0) {
      this.firebaseApp = admin.apps[0]!;
      this.isConfigured = true;
      return;
    }

    const projectId = this.config.get<string>('FIREBASE_PROJECT_ID') || 'turfhub-dev';
    const base64ServiceAccount = this.config.get<string>('FIREBASE_SERVICE_ACCOUNT_BASE64');
    const clientEmail = this.config.get<string>('FIREBASE_CLIENT_EMAIL');
    const privateKey = this.config.get<string>('FIREBASE_PRIVATE_KEY');

    if (base64ServiceAccount) {
      try {
        const decodedJson = JSON.parse(
          Buffer.from(base64ServiceAccount, 'base64').toString('utf8'),
        );
        this.firebaseApp = admin.initializeApp({
          credential: admin.credential.cert(decodedJson),
          projectId: decodedJson.project_id || projectId,
        });
        this.isConfigured = true;
        this.logger.log('Firebase Admin SDK initialized with base64 service account');
        return;
      } catch (err) {
        this.logger.error('Failed to parse FIREBASE_SERVICE_ACCOUNT_BASE64', err);
      }
    }

    if (clientEmail && privateKey) {
      try {
        const formattedKey = privateKey.replace(/\\n/g, '\n');
        this.firebaseApp = admin.initializeApp({
          credential: admin.credential.cert({
            projectId,
            clientEmail,
            privateKey: formattedKey,
          }),
        });
        this.isConfigured = true;
        this.logger.log('Firebase Admin SDK initialized with service account');
        return;
      } catch (err) {
        this.logger.error('Failed to initialize Firebase Admin SDK with credentials', err);
      }
    }

    // When running with emulator or in development fallback mode
    if (emulatorHost) {
      this.firebaseApp = admin.initializeApp({ projectId });
      this.isConfigured = true;
      this.logger.log(`Firebase Admin SDK initialized in emulator mode for project '${projectId}'`);
      return;
    }

    this.logger.warn(
      'Firebase service account not provided. Operating in development fallback/mock mode.',
    );
  }

  /**
   * Verifies a Firebase ID token.
   */
  async verifyIdToken(idToken: string, checkRevoked = false): Promise<VerifiedFirebaseUser> {
    // Development/testing mock support
    if (this.config.get('NODE_ENV') !== 'production' && idToken.startsWith('mock_token_')) {
      const uid = idToken.replace('mock_token_', '');
      return {
        uid,
        phone_number: '+919876543210',
        email: `${uid}@example.com`,
        name: `User ${uid}`,
      };
    }

    if (!this.isConfigured || !this.firebaseApp) {
      throw new Error(
        'Firebase Admin SDK is not configured. Provide service account credentials or set FIREBASE_AUTH_EMULATOR_HOST.',
      );
    }

    const decoded = await this.firebaseApp.auth().verifyIdToken(idToken, checkRevoked);
    return {
      uid: decoded.uid,
      phone_number: decoded.phone_number,
      email: decoded.email,
      name: decoded.name,
      picture: decoded.picture,
      email_verified: decoded.email_verified,
    };
  }

  /**
   * Revokes all refresh tokens issued to a user.
   */
  async revokeRefreshTokens(uid: string): Promise<void> {
    if (!this.firebaseApp) return;
    try {
      await this.firebaseApp.auth().revokeRefreshTokens(uid);
      this.logger.log(`Revoked Firebase refresh tokens for user uid=${uid}`);
    } catch (err) {
      this.logger.error(`Error revoking Firebase refresh tokens for uid=${uid}`, err);
      throw err;
    }
  }

  /**
   * Verifies a Firebase App Check token if enforced.
   */
  async verifyAppCheckToken(appCheckToken: string): Promise<{ appId: string }> {
    if (!this.firebaseApp) {
      throw new Error('Firebase Admin SDK not initialized');
    }
    const response = await this.firebaseApp.appCheck().verifyToken(appCheckToken);
    return { appId: response.appId };
  }

  getAuth(): admin.auth.Auth {
    if (!this.firebaseApp) {
      throw new Error('Firebase Admin SDK is not initialized');
    }
    return this.firebaseApp.auth();
  }

  getMessaging(): admin.messaging.Messaging {
    if (!this.firebaseApp) {
      throw new Error('Firebase Admin SDK is not initialized');
    }
    return this.firebaseApp.messaging();
  }

  isReady(): boolean {
    return this.isConfigured;
  }
}

@Global()
@Module({
  providers: [FirebaseAdminService],
  exports: [FirebaseAdminService],
})
export class FirebaseModule {}
