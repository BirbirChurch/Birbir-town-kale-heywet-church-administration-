import type { Request, Response } from 'express';
import { createApiApp } from '../server';

export const config = {
  api: {
    bodyParser: false
  }
};

const apiApp = createApiApp();

export default function handler(req: Request, res: Response) {
  if (typeof req.url === 'string' && req.url.includes('?')) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      parsed.searchParams.delete('...route');
      parsed.searchParams.delete('route');
      req.url = `${parsed.pathname}${parsed.search}`;
    } catch {
      // keep original req.url
    }
  }
  return apiApp(req, res);
}
