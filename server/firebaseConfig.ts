import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

let cachedCfg: FirebaseAppletConfig | null | undefined;

export function readServerFirebaseConfig(): FirebaseAppletConfig | null {
  if (cachedCfg !== undefined) return cachedCfg;

  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(moduleDir, '../firebase-applet-config.json'),
    path.resolve(moduleDir, '../../firebase-applet-config.json')
  ];

  for (const cfgPath of candidatePaths) {
    try {
      if (!fs.existsSync(cfgPath)) continue;
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Partial<FirebaseAppletConfig>;
      if (parsed.projectId && parsed.apiKey) {
        cachedCfg = {
          projectId: parsed.projectId,
          apiKey: parsed.apiKey,
          firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)'
        };
        return cachedCfg;
      }
    } catch {
      // Try next candidate
    }
  }

  const envProjectId = String(process.env.FIREBASE_PROJECT_ID || '').trim();
  const envApiKey = String(process.env.FIREBASE_API_KEY || '').trim();
  const envDbId = String(process.env.FIREBASE_DATABASE_ID || '(default)').trim();
  if (envProjectId && envApiKey) {
    cachedCfg = {
      projectId: envProjectId,
      apiKey: envApiKey,
      firestoreDatabaseId: envDbId || '(default)'
    };
    return cachedCfg;
  }

  cachedCfg = null;
  return null;
}
