import { config } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { connectDatabase } from '../src/config/database.js';
import mongoose from 'mongoose';

let app = null;

async function bootstrap() {
  if (mongoose.connection.readyState !== 1) {
    await connectDatabase(config.mongoUri);
  }
  if (!app) {
    app = createApp(config);
  }
  return app;
}

export default async function handler(req, res) {
  try {
    const expressApp = await bootstrap();
    return expressApp(req, res);
  } catch (error) {
    console.error('Vercel API invocation error:', error);
    return res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
  }
}
