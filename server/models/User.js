import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 12;

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 50,
    },
    password: {
      type: String,
      required: true,
      select: false, // never returned unless explicitly requested
    },
    // RentPilot has exactly one account, and it is the admin
    role: {
      type: String,
      enum: ['admin'],
      default: 'admin',
    },
    isActive: { type: Boolean, default: true },
    lastLoginAt: Date,
  },
  { timestamps: true }
);

// Hash the password whenever it is set or changed
userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

// Public shape sent to the client
userSchema.methods.toPublic = function toPublic() {
  return { id: this._id.toString(), username: this.username, role: this.role };
};

export default mongoose.model('User', userSchema);
