const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
const { mkdir, rename } = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const mongoose = require('mongoose');

const execute = promisify(execFile);
async function tool(name, args) {
  const file = process.platform === 'win32' ? name + '.exe' : name;
  const binary = process.env.MONGODB_TOOLS_DIR ? path.join(process.env.MONGODB_TOOLS_DIR, file) : file;
  await execute(binary, args, { windowsHide: true });
}

async function inventory(db) {
  const result = {};
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    const collection = db.collection(name);
    const hash = createHash('sha256');
    let count = 0;
    for await (const doc of collection.find({}, { promoteValues: false }).sort({ _id: 1 })) {
      hash.update(mongoose.mongo.BSON.serialize(doc));
      count++;
    }
    const indexes = (await collection.indexes()).sort((a, b) => a.name.localeCompare(b.name));
    result[name] = { count, digest: hash.digest('hex'), indexes };
  }
  return result;
}

// Invoked during local startup before HTTP traffic or scheduled jobs are accepted.
module.exports = async function verifyBackup(source, directory) {
  await mkdir(directory, { recursive: true });
  const archive = path.join(directory, 'pilot-' + randomUUID() + '.archive.gz');
  const uri = source.getUri();
  const db = mongoose.connection.db;
  const manifest = await inventory(db);
  await tool('mongodump', ['--uri', uri, '--db', db.databaseName, '--gzip', '--archive=' + archive + '.partial']);
  await rename(archive + '.partial', archive);
  const target = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const client = new mongoose.mongo.MongoClient(target.getUri());
  try {
    await tool('mongorestore', ['--uri', target.getUri(), '--gzip', '--archive=' + archive, '--stopOnError']);
    await client.connect();
    assert.deepEqual(await inventory(client.db(db.databaseName)), manifest);
    console.log('Verified ' + Object.keys(manifest).length + ' collections including records, attachments and indexes. Archive: ' + archive);
  } finally {
    await client.close();
    await target.stop();
  }
};
