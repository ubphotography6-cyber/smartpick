#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const rootDir = process.cwd();
const rl = readline.createInterface({ input, output });

function run(cmd, options = {}) {
  console.log(`\n> ${cmd}`);
  return execSync(cmd, { stdio: options.capture ? 'pipe' : 'inherit', encoding: 'utf8' });
}

async function main() {
  console.log('=== SmartPick One-Command Firebase Setup ===\n');

  const adminEmailInput = await rl.question('Enter your Admin Gmail address (default: modernworld891@gmail.com): ');
  const adminEmail = (adminEmailInput.trim() || 'modernworld891@gmail.com').toLowerCase();

  const existingProject = await rl.question('Existing Firebase Project ID (leave blank to create smartpick-app): ');
  const projectId = existingProject.trim() || 'smartpick-app';

  const cloudName = (await rl.question('Cloudinary Cloud Name (optional, press Enter to skip): ')).trim();
  const uploadPreset = (await rl.question('Cloudinary Unsigned Upload Preset (optional, press Enter to skip): ')).trim();
  const scraperKey = (await rl.question('ScraperAPI Key (optional, press Enter to skip): ')).trim();
  rl.close();

  try {
    run('npx --yes firebase-tools --version');
  } catch {
    console.log('Installing firebase-tools globally...');
    run('npm install -g firebase-tools');
  }

  console.log('\nLogging into Firebase...');
  run('npx firebase login');

  if (!existingProject.trim()) {
    try {
      run(`npx firebase projects:create ${projectId} --display-name "SmartPick"`);
    } catch {
      console.log(`Using existing project or continuing with ${projectId}...`);
    }
  }

  run(`npx firebase use ${projectId}`);

  let sdkJson = null;
  try {
    const appsRaw = run(`npx firebase apps:list WEB --project ${projectId} --json`, { capture: true });
    const appsParsed = JSON.parse(appsRaw);
    const webApps = appsParsed.result || [];
    let appId = webApps[0]?.appId;

    if (!appId) {
      const createdRaw = run(`npx firebase apps:create web SmartPick --project ${projectId} --json`, { capture: true });
      appId = JSON.parse(createdRaw).result?.appId;
    }

    if (appId) {
      const cfgRaw = run(`npx firebase apps:sdkconfig web ${appId} --project ${projectId} --json`, { capture: true });
      sdkJson = JSON.parse(cfgRaw).result?.sdkConfig;
    }
  } catch (err) {
    console.warn('Could not auto-fetch web SDK config via CLI:', err.message);
  }

  if (sdkJson) {
    const envLines = [
      `VITE_FIREBASE_API_KEY=${sdkJson.apiKey || ''}`,
      `VITE_FIREBASE_AUTH_DOMAIN=${sdkJson.authDomain || ''}`,
      `VITE_FIREBASE_PROJECT_ID=${sdkJson.projectId || projectId}`,
      `VITE_FIREBASE_STORAGE_BUCKET=${sdkJson.storageBucket || ''}`,
      `VITE_FIREBASE_MESSAGING_SENDER_ID=${sdkJson.messagingSenderId || ''}`,
      `VITE_FIREBASE_APP_ID=${sdkJson.appId || ''}`,
      `VITE_ADMIN_EMAIL=${adminEmail}`,
      `VITE_CLOUDINARY_CLOUD_NAME=${cloudName}`,
      `VITE_CLOUDINARY_UPLOAD_PRESET=${uploadPreset}`,
      `SCRAPER_API_KEY=${scraperKey}`,
    ];
    fs.writeFileSync(path.join(rootDir, '.env'), envLines.join('\n') + '\n', 'utf8');
    console.log('Wrote .env with Firebase web configuration.');
  }

  // Inject admin email into firestore.rules and storage.rules
  for (const ruleFile of ['firestore.rules', 'storage.rules']) {
    const filePath = path.join(rootDir, ruleFile);
    if (fs.existsSync(filePath)) {
      const updated = fs
        .readFileSync(filePath, 'utf8')
        .replace(/request\.auth\.token\.email\s*==\s*'[^']*'/g, `request.auth.token.email == '${adminEmail}'`);
      fs.writeFileSync(filePath, updated, 'utf8');
    }
  }

  console.log('\nDeploying Firestore and Storage security rules...');
  run(`npx firebase deploy --only firestore:rules,storage --project ${projectId}`);

  console.log('\nNext step: Enable Google Sign-In in Firebase Console -> Authentication -> Sign-in method, and ensure localhost + your hosting domain are listed in Authorized Domains.');
  console.log('Setup complete! Run `npm run dev` to start SmartPick.');
}

main().catch((err) => {
  console.error('Setup failed:', err);
  process.exit(1);
});
