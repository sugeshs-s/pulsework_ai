import mongoose from "mongoose";

const uploadSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, maxlength: 255 },
    contentType: { type: String, required: true },
    size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
    data: { type: Buffer, required: true, select: false },
  },
  { timestamps: true },
);

const Upload = mongoose.model("Upload", uploadSchema);

export default Upload;
