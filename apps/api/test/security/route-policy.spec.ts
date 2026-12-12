import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('Security: Automated Route Authorization Policy & Dev Endpoint Guard', () => {
  const policyFilePath = path.join(__dirname, 'route-policy.json');
  const policyData = JSON.parse(fs.readFileSync(policyFilePath, 'utf-8'));

  it('1. Enumerates every route in controller files and asserts matching declared policy', () => {
    const srcDir = path.join(__dirname, '../../src');
    const controllerFiles: string[] = [];

    function findControllers(dir: string) {
      const files = fs.readdirSync(dir);
      for (const file of files) {
        const fullPath = path.join(dir, file);
        if (fs.statSync(fullPath).isDirectory()) {
          findControllers(fullPath);
        } else if (file.endsWith('.controller.ts')) {
          controllerFiles.push(fullPath);
        }
      }
    }

    findControllers(srcDir);
    expect(controllerFiles.length).toBeGreaterThan(15);

    const undeclaredRoutes: string[] = [];

    for (const ctrlFile of controllerFiles) {
      const content = fs.readFileSync(ctrlFile, 'utf-8');
      const ctrlMatch = content.match(/@Controller\(['"]?(.*?)['"]?\)/);
      const basePath = ctrlMatch ? ctrlMatch[1] : '';

      const methodMatches = Array.from(
        content.matchAll(/@(Get|Post|Put|Patch|Delete|Sse)\(['"]?(.*?)['"]?\)\s*(?:@.*?\s*)*(?:async\s+)?(\w+)\s*\(/g),
      );

      for (const match of methodMatches) {
        const verb = match[1]!.toUpperCase();
        const subPath = match[2];
        let fullPath = (basePath + '/' + subPath).replace(/\/\//g, '/').replace(/\/$/, '') || '/';
        if (!fullPath.startsWith('/')) {
          fullPath = '/' + fullPath;
        }
        const routeKey = `${verb} ${fullPath}`;

        if (!policyData[routeKey]) {
          undeclaredRoutes.push(`${routeKey} in ${path.relative(srcDir, ctrlFile)}`);
        } else {
          expect(['PUBLIC', 'PLAYER', 'OWNER', 'STAFF', 'ADMIN', 'WEBHOOK', 'DEV']).toContain(
            policyData[routeKey].policy,
          );
        }
      }
    }

    expect(undeclaredRoutes).toEqual([]);
  });

  it('2. Asserts dev-only endpoints are unregistered when NODE_ENV=production', async () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';

      // Dynamically import modules to verify controller array
      const { BookingsModule } = await import('../../src/modules/bookings/bookings.module');
      const { PaymentsModule } = await import('../../src/modules/payments/payments.module');
      const { NotificationsModule } = await import('../../src/modules/notifications/notifications.module');

      const bookingControllers = Reflect.getMetadata('controllers', BookingsModule) || [];
      const paymentControllers = Reflect.getMetadata('controllers', PaymentsModule) || [];
      const notifControllers = Reflect.getMetadata('controllers', NotificationsModule) || [];

      const allControllerNames = [
        ...bookingControllers,
        ...paymentControllers,
        ...notifControllers,
      ].map((c: any) => c.name);

      expect(allControllerNames).not.toContain('DevSimulationController');
      expect(allControllerNames).not.toContain('DevRazorpaySimulationController');
      expect(allControllerNames).not.toContain('DevOutboxController');
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
