// Vercel serverless entry. Local development still uses src/server.ts.
import type { IncomingMessage, ServerResponse } from "http";
import mongoose from "mongoose";
import app from "../src/app";
import { envVars } from "../src/app/config/env";
import { seedAdmin } from "../src/app/utils/seedAdmin";
import { runStartupMigrations } from "../src/app/utils/migrations";

// Cached across warm invocations so we connect and seed only once per instance.
let ready: Promise<void> | null = null;

const init = async () => {
  await mongoose.connect(envVars.DB_URL);
  await seedAdmin();
  await runStartupMigrations();
};

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    if (!ready) ready = init();
    await ready;
  } catch (error) {
    ready = null; // retry on the next request
    console.error("Startup failed:", error);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ success: false, message: "Server failed to start" }));
    return;
  }
  return app(req as never, res as never);
}
