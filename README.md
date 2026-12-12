# SmartPick – Curated Temu Affiliate Showcase

SmartPick is a mobile-first Temu affiliate product showcase built with **React + Vite + Tailwind CSS**, **Firebase (Auth, Firestore, Storage)**, and an Express server with **Admin Auto-Fill** metadata scraping and **Cloudinary** image hosting.

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **One-Command Firebase Setup (Local CLI)**
   ```bash
   npm run setup
   ```
   This prompts for your Admin Gmail, creates or selects a Firebase project, generates `.env` with `VITE_FIREBASE_*` keys, updates `firestore.rules` & `storage.rules` with your admin email, and deploys security rules.

   *Alternative (In-App Setup)*: Start the app with `npm run dev` and click **Connect Firebase** in the top banner to paste your Firebase Web Config JSON directly.

3. **Enable Google Sign-In**
   In Firebase Console -> **Authentication -> Sign-in method**, enable **Google** and add `localhost` and your production domain under **Authorized domains**.

4. **Cloudinary & Auto-Fill Setup**
   All product and banner photos are stored in **Cloudinary** and automatically deleted from Cloudinary when a post is removed. Add these keys to `.env`:
   ```env
   VITE_CLOUDINARY_CLOUD_NAME=your_cloud_name
   VITE_CLOUDINARY_UPLOAD_PRESET=your_unsigned_preset
   CLOUDINARY_CLOUD_NAME=your_cloud_name
   CLOUDINARY_API_KEY=your_api_key
   CLOUDINARY_API_SECRET=your_api_secret
   SCRAPER_API_KEY=optional_scraperapi_key
   ```

5. **Run Development Server**
   ```bash
   npm run dev
   ```

6. **Deploy to Cloudflare Pages (Frontend + `/api/*` Edge Functions)**
   SmartPick includes `wrangler.toml`, `public/_redirects`, `public/_headers`, and Cloudflare Pages Functions in `functions/api/*`.
   - **Git-connected Cloudflare Pages settings:**
     - Build command: `npm run build`
     - Build output directory: `dist`
   - **CLI deploy:**
     ```bash
     npm run cf:deploy
     ```
   - **Required Environment Variables in Cloudflare Pages (Settings -> Environment variables):**
     - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
     - `VITE_ADMIN_EMAIL`
     - `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CLOUDINARY_UPLOAD_PRESET`
     - **Secrets (Server/Edge-only):** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, and optional `SCRAPER_API_KEY`
   - **Firebase Authorized Domains:** Add your `*.pages.dev` (and custom domain) in Firebase Console -> **Authentication -> Settings -> Authorized domains** so Google Sign-In works in production.

7. **Deploy to Firebase Hosting (Alternative)**
   ```bash
   npm run deploy
   ```
