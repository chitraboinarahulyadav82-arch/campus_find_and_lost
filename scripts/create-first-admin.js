'use strict';

// Explicit setup only. Never runs on application startup.
const mongoose = require('mongoose');
const { connectMongo, describeMongoError } = require('../backend/config/mongoConnection');
const { User } = require('../backend/models/live');
const { register } = require('../backend/services/liveAccounts');

async function main() {
  const email = process.env.CAMPUSFIND_ADMIN_EMAIL;
  const password = process.env.CAMPUSFIND_ADMIN_PASSWORD;
  const fullName = process.env.CAMPUSFIND_ADMIN_NAME;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !fullName || fullName.length < 2 || fullName.length > 100 ||
      !password || password.length < 8 || password.length > 100 || !/[a-z]/i.test(password) || !/\d/.test(password)) {
    throw new Error('Set CAMPUSFIND_ADMIN_EMAIL, CAMPUSFIND_ADMIN_NAME and CAMPUSFIND_ADMIN_PASSWORD (8–100 characters with a letter and number).');
  }
  await connectMongo();
  await User.init();
  if (await User.exists({ role: 'admin' })) throw new Error('An administrator already exists. Use the admin dashboard to manage users.');
  await register({ email, password, full_name: fullName, role: 'admin' }, 'local-setup', { full_name: 'CampusFind setup', role: 'system' });
  console.log('First administrator created in ' + mongoose.connection.name + '.');
}
main().catch(err => { console.error(describeMongoError(err)); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
