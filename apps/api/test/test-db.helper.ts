import * as fs from 'fs';
import * as path from 'path';
import mongoose from 'mongoose';

function loadEnv() {
  const envPath = path.resolve(__dirname, '../.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf-8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const [key, ...rest] = trimmed.split('=');
      if (key && rest.length) {
        const val = rest.join('=').trim().replace(/^["']|["']$/g, '');
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

loadEnv();

export async function setupTestDb() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/turfhub?replicaSet=rs0';
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri, {
      dbName: 'turfhub_test',
      serverSelectionTimeoutMS: 8000,
    });
  }
  return mongoose.connection;
}

export async function teardownTestDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
