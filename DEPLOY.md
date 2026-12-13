# Deploy Ironfront from GitHub

The release is a static Vite site. No API keys, database, accounts, or paid services are required.

1. Unzip `ironfront-vercel.zip` if you received the deployment kit. Its root contains `package.json`, `vercel.json`, `public/`, `scripts/`, and `src/`.
2. Create a GitHub repository. Upload the extracted files, including `.github/workflows/check.yml`, or commit and push this project using Git. Do not upload only the ZIP, `node_modules/`, or `dist/`.
3. In Vercel, select **Add New > Project**, connect GitHub, and import the repository.
4. Select the **repository root**, the **Vite** framework preset, and **Node.js 22.x**. The included `vercel.json` sets the install command to `npm ci`, build command to `npm run build`, and output folder to `dist`.
5. Select **Deploy**. Open the resulting HTTPS URL in a normal browser tab. Subsequent pushes deploy automatically.

## Push with Git

For an empty GitHub repository, you can push the extracted kit from a terminal:

```sh
git init -b main
git add .
git commit -m "Release Ironfront offline field edition"
git remote add origin https://github.com/YOUR_ACCOUNT/ironfront.git
git push -u origin main
```

Replace the example repository URL with your own. Vercel's GitHub integration handles future production and preview deployments; the included workflow only runs release checks.

## Local validation

```sh
npm ci
npx tsc --noEmit
npm test
npm run build
npm run preview
```

Use the production preview on `localhost` to test service workers, not an HTTP LAN address. `npm run dev` intentionally does not install a worker over the hot-reload server.

## Install and verify offline play

The first visit shows an in-page install invitation. The production service worker downloads a versioned, complete offline edition in the background, including the separate game runtime and every theater. Wait for **Offline campaign ready** before disconnecting. Installation itself does not mean downloading has finished. You can reopen the installer from the footer or Settings.

On supporting Chromium browsers, **Install game** opens the native prompt after a tap. On iPhone/iPad, use **Share > Add to Home Screen**. Some desktop browsers support offline play but not app installation. Installation and fullscreen requests require consent; no push-notification permission is requested.

To verify, turn off the network after the ready message, reload the app, and deploy into a theater not previously opened. All local assets should load. Career progress stays in local storage. Clearing site data removes both the offline edition and progress. Browser storage may also be evicted by the operating system.

The installed manifest requests landscape. Starting a mission on a touch device also requests fullscreen and native landscape lock when supported. Where the browser refuses either request, the playable viewport rotates with correctly transformed touch input. The command menu remains usable before the device rotates.

## Package again

`npm run package` writes `release/ironfront-vercel.zip`. Production builds also provide `/downloads/ironfront-vercel.zip`. The source archive uses an explicit allowlist, excludes credentials and build products, and is not part of the offline game download.

## Release updates

The postbuild step hashes the shell, runtime, worker code, icons, fonts and visual assets. A new cache activates only after its entire download succeeds. The previous cache is retained for already-open sessions; the next launch uses the updated edition. `sw.js` and the manifest are served with revalidation headers.

References: [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite), [PWA installation](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable), [orientation locking](https://developer.mozilla.org/en-US/docs/Web/API/ScreenOrientation/lock).