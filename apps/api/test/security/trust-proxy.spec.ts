import { describe, it, expect } from 'vitest';
import express, { Request, Response } from 'express';
import request from 'supertest';

describe('Security: ALB Trust Proxy & Client IP Extraction', () => {
  it('1. Extracts client IP from X-Forwarded-For when trust proxy is enabled', async () => {
    const app = express();
    app.set('trust proxy', 'loopback, linklocal, uniquelocal');

    app.get('/test-ip', (req: Request, res: Response) => {
      res.json({
        ip: req.ip,
        ips: req.ips,
      });
    });

    const clientIp = '203.0.113.195';

    const response = await request(app)
      .get('/test-ip')
      .set('X-Forwarded-For', clientIp);

    expect(response.status).toBe(200);
    expect(response.body.ip).toBe(clientIp);
  });

  it('2. Directly uses socket remote address if no X-Forwarded-For header is present', async () => {
    const app = express();
    app.set('trust proxy', 1);

    app.get('/test-ip', (req: Request, res: Response) => {
      res.json({ ip: req.ip });
    });

    const response = await request(app).get('/test-ip');
    expect(response.status).toBe(200);
    expect(response.body.ip).toBeDefined();
  });
});
