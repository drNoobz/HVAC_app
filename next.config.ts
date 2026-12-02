import type { NextConfig } from 'next';

// `npm run app` (scripts/app.mjs) builds into its own folder, so it never touches the dev server's `.next`. It skips the
// build's type check, which takes minutes; `npm run typecheck` does that.
const appBuild = process.env.NEXT_DIST_DIR;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(appBuild ? { distDir: appBuild, typescript: { ignoreBuildErrors: true }, eslint: { ignoreDuringBuilds: true } } : {}),
  transpilePackages: ['three'],
  // Settings sits at the bottom left; keep the dev-only Next.js badge out of its way.
  devIndicators: { position: 'bottom-right' },
};

export default nextConfig;
