import mongoose from "mongoose";

const fileSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true, trim: true, maxlength: 255 },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    url: { type: String, required: true },
    publicId: { type: String, required: true },
    size: { type: Number, required: true, min: 1 },
    mimetype: { type: String, required: true, default: "application/pdf" },
    uploaderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true,
      index: true,
    },
    chunkCount: { type: Number, required: true, min: 0, default: 0 },
    vectorDimension: { type: Number, required: true, default: 2048 },
  },
  { timestamps: true },
);

fileSchema.index({ tenantId: 1, createdAt: -1 });

const File = mongoose.model("File", fileSchema);

export default File;
