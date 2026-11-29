import mongoose from 'mongoose';

// One document per signed-in device. Only a SHA-256 hash of the token is stored,
// so a database leak does not expose usable refresh tokens.
const refreshTokenSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    // All tokens descended from one login share a family, so logout can revoke
    // the current token *and* any recently rotated predecessors still in grace.
    family: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    userAgent: String,
  },
  { timestamps: true }
);

// MongoDB removes expired tokens automatically
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('RefreshToken', refreshTokenSchema);
