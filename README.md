# Sites Vinext starter

Edit `app/page.tsx` to get started. The shadcn/ui components under `components/ui/` are ready to use with Tailwind. Vinext serves the app through the Worker in `worker/index.ts`. The starter needs Node.js 22.13 or newer.

With the Sites plugin, use its setup, install, build, and publish workflow. For standalone development, run these commands from the project root.

```sh
npm run install:ci
npm run dev
```

Run `npm run build` to produce `dist/server/index.js` and copy the hosting manifest into `dist/.openai/`. Run `npm start` to serve the built Worker locally. Edit `.openai/hosting.json` in source when configuring the Site.
