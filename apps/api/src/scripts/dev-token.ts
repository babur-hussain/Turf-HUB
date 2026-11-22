import * as fs from 'fs';
import * as path from 'path';
import * as admin from 'firebase-admin';

// Parse .env
function loadEnv() {
  const envPath = path.resolve(__dirname, '../../.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

loadEnv();

async function run() {
  const args = process.argv.slice(2);
  let phone = '+919999999999';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--phone' && args[i + 1]) {
      phone = args[i + 1]!;
      i++;
    }
  }

  const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = emulatorHost;
  const projectId = process.env.FIREBASE_PROJECT_ID || 'turfhub-dev';

  if (!admin.apps.length) {
    admin.initializeApp({ projectId });
  }

  const auth = admin.auth();

  let uid: string = `dev_${phone.replace(/\+/g, '')}`;

  try {
    try {
      const existing = await auth.getUserByPhoneNumber(phone);
      uid = existing.uid;
    } catch (lookupErr: any) {
      if (lookupErr?.code === 'auth/user-not-found') {
        const created = await auth.createUser({
          phoneNumber: phone,
          displayName: `Dev ${phone.slice(-4)}`,
        });
        uid = created.uid;
      } else {
        throw lookupErr;
      }
    }

    // Create custom token
    const customToken = await auth.createCustomToken(uid);

    // Exchange custom token for ID token using Firebase Auth Emulator REST endpoint
    const emulatorUrl = `http://${emulatorHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake-api-key`;
    const response = await fetch(emulatorUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: customToken,
        returnSecureToken: true,
      }),
    });

    if (response.ok) {
      const data: any = await response.json();
      const idToken = data.idToken;

      console.log('\n============================================================');
      console.log(' TurfHub Dev Bearer Token (Firebase Auth Emulator)');
      console.log('============================================================');
      console.log(`Phone:        ${phone}`);
      console.log(`Firebase UID: ${uid}`);
      console.log(`Bearer Token:`);
      console.log(`Bearer ${idToken}`);
      console.log('============================================================\n');
      console.log('Export as shell variable:');
      console.log(`export TOKEN="Bearer ${idToken}"\n`);
      return;
    }
  } catch (err: any) {
    console.log(`ℹ️ Firebase Auth Emulator is not currently running at ${emulatorHost}.`);
    console.log(`   (Run 'pnpm db:up' to start the local emulator container)`);
  }

  // Fallback mock token for development mode
  console.log('\n============================================================');
  console.log(' TurfHub Dev Fallback Mock Token');
  console.log('============================================================');
  console.log(`Phone:        ${phone}`);
  console.log(`Firebase UID: ${uid}`);
  console.log(`Bearer Token:`);
  console.log(`Bearer mock_token_${uid}`);
  console.log('============================================================\n');
  console.log('Export as shell variable:');
  console.log(`export TOKEN="Bearer mock_token_${uid}"\n`);
}

run().catch(err => {
  console.error('Dev token generation failed:', err);
  process.exit(1);
});
