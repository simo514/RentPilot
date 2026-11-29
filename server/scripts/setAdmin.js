// RentPilot has exactly one account: the admin. There is no registration.
// This script creates that account, or changes its username / password.
//
//   npm run admin:set -- <username> <password>
//
// Changing the password signs the admin out of every device.
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User.js';
import RefreshToken from '../models/RefreshToken.js';
import { MIN_PASSWORD_LENGTH } from '../services/auth.service.js';

dotenv.config();

const [username, password] = process.argv.slice(2);

if (!username || !password) {
  console.error('Usage: npm run admin:set -- <username> <password>');
  process.exit(1);
}
if (password.length < MIN_PASSWORD_LENGTH) {
  console.error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  process.exit(1);
}

await mongoose.connect(process.env.MONGO_URI);

const users = await User.find();
if (users.length > 1) {
  console.error(`Expected at most one account but found ${users.length}. Remove the extra accounts first.`);
  await mongoose.disconnect();
  process.exit(1);
}

let admin = users[0];
if (admin) {
  admin.username = username;
  admin.password = password;
  admin.role = 'admin';
  admin.isActive = true;
  await admin.save();
  await RefreshToken.deleteMany({ user: admin._id });
  console.log(`✅ Updated the admin account — username "${admin.username}" (signed out of all devices)`);
} else {
  admin = await User.create({ username, password, role: 'admin' });
  console.log(`✅ Created the admin account — username "${admin.username}"`);
}

await mongoose.disconnect();
