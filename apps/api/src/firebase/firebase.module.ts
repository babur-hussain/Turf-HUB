import { Global, Injectable, Logger, Module, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as admin from 'firebase-admin';

export interface VerifiedFirebaseUser {
  uid: string;
  phone_number?: string;
  email?: string;
  name?: string;
  picture?: string;
}

@Injectable()
export class FirebaseAdminService implements OnModuleInit {
  private readonly logger = new Logger(FirebaseAdminService.name);
  private firebaseApp: admin.app.App | null = null;
  private isConfigured = false;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const projectId = this.config.get<string>('FIREBASE_PROJECT_ID');
    const clientEmail = this.config.get<string>('FIREBASE_CLIENT_EMAIL');
    const privateKey = this.config.get<string>('FIREBASE_PRIVATE_KEY');

    if (admin.apps.length > 0) {
      this.firebaseApp = admin.apps[0]!;
      this.isConfigured = true;
      return;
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
        this.logger.log('Firebase Admin SDK initialized successfully with service account');
      } catch (err) {
        this.logger.error('Failed to initialize Firebase Admin SDK with credentials', err);
      }
    } else {
      this.logger.warn(
        'Firebase service account credentials not fully provided. Firebase Admin operating in dev mock fallback mode.',
      );
    }
  }

  /**
   * Verifies a Firebase ID token sent in the Authorization header.
   */
  async verifyIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
    if (!this.isConfigured || !this.firebaseApp) {
      // In development when credentials aren't set, handle test tokens gracefully
      if (this.config.get('NODE_ENV') !== 'production' && idToken.startsWith('mock_token_')) {
        const uid = idToken.replace('mock_token_', '');
        return {
          uid,
          phone_number: '+919876543210',
          name: 'Dev User',
        };
      }
      throw new Error(
        'Firebase Admin SDK is not configured. Set FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY.',
      );
    }

    const decoded = await this.firebaseApp.auth().verifyIdToken(idToken);
    return {
      uid: decoded.uid,
      phone_number: decoded.phone_number,
      email: decoded.email,
      name: decoded.name,
      picture: decoded.picture,
    };
  }

  getApp(): admin.app.App | null {
    return this.firebaseApp;
  }
}

@Global()
@Module({
  providers: [FirebaseAdminService],
  exports: [FirebaseAdminService],
})
export class FirebaseModule {}
