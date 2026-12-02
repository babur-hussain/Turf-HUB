import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { DiscoveryModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

function findControllerFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) {
      findControllerFiles(full, out);
    } else if (entry.endsWith('.controller.ts') || entry.endsWith('.controller.js')) {
      out.push(full);
    }
  }
  return out;
}

async function main() {
  const isCheck = process.argv.includes('--check');
  const srcDir = path.resolve(__dirname, '..');
  const outPath = path.resolve(__dirname, '../../openapi.json');

  const files = findControllerFiles(srcDir).sort();
  const controllers: any[] = [];

  for (const file of files) {
    // Skip dev simulation controllers in canonical OpenAPI export
    if (path.basename(file).startsWith('dev-')) continue;
    const mod = (await import(file)) as Record<string, unknown>;
    for (const exported of Object.values(mod)) {
      if (typeof exported === 'function' && Reflect.hasMetadata('path', exported)) {
        controllers.push(exported);
      }
    }
  }

  const moduleRef = await Test.createTestingModule({
    imports: [DiscoveryModule],
    controllers,
  })
    .useMocker(() => ({}))
    .compile();

  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('v1');

  const swaggerConfig = new DocumentBuilder()
    .setTitle('TurfHub API')
    .setDescription(
      'Multi-tenant sports turf booking, payments, notifications, and scoring REST API',
    )
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Provide Firebase ID Token',
      },
      'firebase-auth',
    )
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig, {
    deepScanRoutes: false,
  });

  // Sort paths and schemas deterministically for reproducible CI staleness diffs
  const sortedPaths: Record<string, any> = {};
  for (const k of Object.keys(document.paths || {}).sort()) {
    sortedPaths[k] = document.paths[k];
  }
  document.paths = sortedPaths;

  const serialized = JSON.stringify(document, null, 2) + '\n';
  await app.close();

  if (isCheck) {
    if (!fs.existsSync(outPath)) {
      console.error(
        `❌ OpenAPI contract missing at ${outPath}. Run: pnpm --filter @turfhub/api openapi:export`,
      );
      process.exit(1);
    }
    const existing = fs.readFileSync(outPath, 'utf-8');
    if (existing !== serialized) {
      console.error(
        `❌ OpenAPI contract (${outPath}) is stale! Run: pnpm --filter @turfhub/api openapi:export`,
      );
      process.exit(1);
    }
    console.log(
      `✅ OpenAPI contract up to date (${Object.keys(sortedPaths).length} paths verified).`,
    );
    return;
  }

  fs.writeFileSync(outPath, serialized, 'utf-8');
  console.log(
    `✅ Exported OpenAPI contract to ${outPath} (${Object.keys(sortedPaths).length} paths).`,
  );
}

main().catch(err => {
  console.error('❌ Failed to export OpenAPI contract:', err);
  process.exit(1);
});
