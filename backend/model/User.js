import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["user", "admin"], default: "user" },
    isActive: { type: Boolean, default: true, index: true },
    profilePhotoUrl: { type: String, default: null },
    profilePhotoPublicId: { type: String, default: null, select: false },
  },
  { timestamps: true },
);

export function getUserRole(user) {
  return user.role === "admin" ? "admin" : "user";
}

const User = mongoose.model("User", userSchema);

export default User;
