import mongoose from "mongoose";

const taskSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    team: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
    subtasks: {
      type: [{ type: String, trim: true, maxlength: 160 }],
      default: [],
      validate: (subtasks) => subtasks.length <= 5,
    },
    dueDate: { type: Date, default: null },
    priority: { type: String, enum: ["Low", "Medium", "High"], default: "Medium" },
    status: {
      type: String,
      enum: ["Pending", "In Progress", "Completed"],
      default: "Pending",
      index: true,
    },
    done: { type: Boolean, default: undefined, select: false },
    category: { type: String, enum: ["wellbeing", "work", "personal", "other"], default: "work" },
    images: {
      type: [
        new mongoose.Schema(
          {
            url: { type: String, required: true },
            publicId: { type: String, required: true },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  { timestamps: true },
);

const Task = mongoose.model("Task", taskSchema);

export default Task;
