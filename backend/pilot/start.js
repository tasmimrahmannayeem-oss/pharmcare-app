const fs = require('node:fs/promises');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const express = require('express');
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

const root = path.resolve(__dirname, '../..');
const state = path.join(root, '.local-pilot');
const stopFile = path.join(state, 'stop');
const dist = path.join(root, 'pharmcare-app/dist');
const host = '127.0.0.1';
const port = 4173;
let replica, server, scheduler, stopPoll, closing;

function stop() {
  if (closing) return closing;
  closing = (async () => {
    clearInterval(stopPoll);
    clearInterval(scheduler);
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await mongoose.disconnect();
    await replica?.stop({ doCleanup: false });
  })();
  return closing;
}

async function start() {
  await fs.access(path.join(dist, 'index.html'));
  await fs.mkdir(path.join(state, 'mongo'), { recursive: true });
  const site = express();
  let ready = false;
  site.use((req, res, next) => {
    if (![host, 'localhost'].includes(req.hostname)) return res.sendStatus(403);
    if (!ready) return res.status(503).send('Starting the local pilot.');
    next();
  });
  server = site.listen(port, host);
  await once(server, 'listening');
  await fs.rm(stopFile, { force: true });
  for (const key of ['MONGO_URI', 'SSLCOMMERZ_STORE_ID', 'SSLCOMMERZ_STORE_PASSWORD', 'PUBLIC_APP_URL']) delete process.env[key];
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.DISABLE_EXTERNAL_CLINICAL_API = 'true';
  const api = require('../server');
  site.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  site.use(api);
  site.use('/api', (req, res) => res.sendStatus(404));
  site.use(express.static(dist));
  site.get('/{*path}', (req, res) => res.sendFile(path.join(dist, 'index.html')));
  replica = await MongoMemoryReplSet.create({ replSet: { count: 1, ip: host, name: 'spmisLocal' },
    instanceOpts: [{ port: 41739, dbPath: path.join(state, 'mongo'), launchTimeout: 60000 }] });
  await mongoose.connect(replica.getUri('spmis_local_pilot'));
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  await require('./seed')();
  if (process.argv.includes('--verify-backup')) await require('./backup')(replica, path.join(state, 'backups'));
  scheduler = require('../services/reminderScheduler').startScheduler();
  stopPoll = setInterval(async () => {
    try {
      await fs.access(stopFile);
    } catch { return; }
    await stop();
  }, 1000);
  ready = true;
  console.log('Local pilot ready at http://' + host + ':' + port + '. Use customer@pilot.test and Local-Pilot-495.');
}

if (process.argv.includes('--stop')) {
  fs.writeFile(stopFile, '').catch(error => { console.error(error.message); process.exitCode = 1; });
} else {
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  start().catch(async error => { console.error(error.message); process.exitCode = 1; await stop(); });
}
