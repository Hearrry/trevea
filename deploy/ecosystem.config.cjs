// PM2 process file — starts the Trevea website and its background 3D worker.
//   npm i -g pm2 && pm2 start ecosystem.config.cjs && pm2 save && pm2 startup
module.exports = {
  apps: [
    {
      name: 'trevea-web',
      script: 'server.js',
      cwd: __dirname,
      env: { NODE_ENV: 'production', PORT: '3000', HOSTNAME: '127.0.0.1' },
      max_memory_restart: '1G',
    },
    {
      name: 'trevea-worker',
      script: 'worker.js',
      cwd: __dirname,
      env: { NODE_ENV: 'production' },
      max_memory_restart: '1G',
    },
  ],
};
