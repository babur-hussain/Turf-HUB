import {
  Global,
  Injectable,
  Logger,
  Module,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as admin from 'firebase-admin';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface VerifiedFirebaseUser {
  uid: string;
  phone_number?: string;
  email?: string;
  name?: string;
  picture?: string;
  email_verified?: boolean;
  sign_in_second_factor?: string;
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
    const serviceAccountPath = this.config.get<string>('FIREBASE_SERVICE_ACCOUNT_PATH');
    const clientEmail = this.config.get<string>('FIREBASE_CLIENT_EMAIL');
    const privateKey = this.config.get<string>('FIREBASE_PRIVATE_KEY');

    if (serviceAccountPath) {
      try {
        const resolvedPath = path.isAbsolute(serviceAccountPath)
          ? serviceAccountPath
          : path.resolve(process.cwd(), serviceAccountPath);
        if (fs.existsSync(resolvedPath)) {
          const serviceAccount = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
          this.firebaseApp = admin.initializeApp({
            credential: admin.credential.cert(serviceAccount),
            projectId: serviceAccount.project_id || projectId,
          });
          this.isConfigured = true;
          this.logger.log(
            `Firebase Admin SDK initialized with service account from ${serviceAccountPath}`,
          );
          return;
        } else {
          this.logger.warn(`Service account file not found at ${resolvedPath}`);
        }
      } catch (err) {
        this.logger.error('Failed to load service account from path', err);
      }
    }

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
    const isTestEnv = this.config.get('NODE_ENV') === 'test' || process.env.NODE_ENV === 'test';
    const allowMocks = isTestEnv;

    // Mock tokens are permitted ONLY in automated Vitest suites (NODE_ENV=test)
    if (!allowMocks && idToken.startsWith('mock_')) {
      throw new UnauthorizedException('Mock authentication tokens are disabled.');
    }

    if (allowMocks) {
      if (
        idToken === 'mock_dev_admin_token' ||
        idToken.startsWith('mock_admin_') ||
        idToken === 'mock_admin'
      ) {
        return {
          uid: 'usr_admin_mock_01',
          phone_number: '+919876543210',
          email: 'admin.ops@turfhub.in',
          name: 'Admin Supervisor',
        };
      }

      if (idToken.startsWith('mock_token_')) {
        const raw = idToken.replace('mock_token_', '');
        const digits = raw.replace(/\D/g, '');
        const hash = crypto.createHash('md5').update(raw).digest('hex');
        const numPart = ((parseInt(hash.slice(0, 8), 16) % 90000000) + 10000000).toString();
        const phone =
          digits.length === 10
            ? `+91${digits}`
            : digits.startsWith('91') && digits.length === 12
              ? `+${digits}`
              : `+9198${numPart}`;
        const uid = `user_${digits || raw}`;
        return {
          uid,
          phone_number: phone,
          email: `${uid}@turfhub.in`,
          name: `Player ${digits ? digits.slice(-4) : 'User'}`,
        };
      }

      if (idToken.startsWith('mock_')) {
        const uid = idToken.replace('mock_', 'user_');
        const hash = crypto.createHash('md5').update(uid).digest('hex');
        const numPart = ((parseInt(hash.slice(0, 8), 16) % 90000000) + 10000000).toString();
        const derivedPhone = `+9198${numPart}`;
        return {
          uid,
          phone_number: derivedPhone,
          email: `${uid}@turfhub.in`,
          name: 'TurfHub Player',
        };
      }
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
      sign_in_second_factor: (decoded as any)?.firebase?.sign_in_second_factor,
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
