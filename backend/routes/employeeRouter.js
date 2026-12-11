import { Router } from "express";
import mongoose from "mongoose";
import { requireRole } from "../middleware/authMiddleware.js";
import { employeeSchema, getValidationMessage } from "../validators/schemas.js";
import { createEmployeeListHandler } from "../controllers/employeeController.js";

function serializeEmployee(employee) {
  const account = employee.user && typeof employee.user === "object" ? employee.user : null;
  return {
    id: String(employee._id),
    fullName: employee.fullName,
    email: employee.email,
    department: employee.department,
    designation: employee.designation,
    status: employee.status,
    account: account ? {
      id: String(account._id),
      fullName: account.fullName,
      email: account.email,
      isActive: account.isActive !== false,
    } : null,
    createdAt: employee.createdAt,
  };
}

export function createEmployeeRouter({ User, Employee, Task, Team, authenticate }) {
  const router = Router();

  router.get("/assignable-users", authenticate, createEmployeeListHandler({
    User,
    Employee,
    Team,
    responseKey: "users",
  }));

  router.get("/employees", authenticate, async (req, res, next) => {
    try {
      if (!Employee) {
        return createEmployeeListHandler({ User, Team, responseKey: "employees" })(req, res, next);
      }
      const teamIds = Team ? await Team.find({ members: req.userId }).distinct("_id") : [];
      const memberIds = Team
        ? await Team.find({ _id: { $in: teamIds } }).distinct("members")
        : [];
      if (Team && !memberIds.some((memberId) => String(memberId) === req.userId)) {
        return res.json({ employees: [] });
      }
      if (req.userRole !== "admin" && Team) {
        const teammates = await User.find({
          _id: { $in: memberIds },
          isActive: { $ne: false },
        }).sort({ fullName: 1 }).select("fullName").lean();
        return res.json({
          employees: teammates.map((teammate) => ({
            id: String(teammate._id),
            fullName: teammate.fullName,
          })),
        });
      }
      const filter = {};
      const status = req.query.status ?? "active";
      if (!["active", "inactive", "all"].includes(status)) {
        return res.status(400).json({ message: "Choose active, inactive, or all employees." });
      }
      filter.status = req.userRole === "admin" ? (status === "all" ? { $in: ["active", "inactive"] } : status) : "active";
      if (Team) filter.user = { $in: memberIds };
      if (req.userRole === "admin" && typeof req.query.department === "string" && req.query.department.trim()) {
        filter.department = req.query.department.trim();
      }
      if (req.userRole === "admin" && typeof req.query.q === "string" && req.query.q.trim()) {
        const escaped = req.query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        filter.$or = [
          { fullName: { $regex: escaped, $options: "i" } },
          { email: { $regex: escaped, $options: "i" } },
          { designation: { $regex: escaped, $options: "i" } },
        ];
      }
      if (req.query.assignable === "true") {
        filter.status = "active";
        filter.user = Team ? { $in: memberIds } : { $ne: null };
      }
      let query = Employee.find(filter).sort({ fullName: 1 }).populate("user", "fullName email isActive");
      const employees = await query.lean();
      const visible = req.query.assignable === "true"
        ? employees.filter((employee) => employee.user?.isActive !== false)
        : employees;
      if (req.userRole !== "admin") {
        return res.json({
          employees: visible
            .filter((employee) => employee.user?.isActive !== false)
            .map((employee) => ({
              id: String(employee.user?._id ?? employee.user),
              fullName: employee.user?.fullName ?? employee.fullName,
            })),
        });
      }
      return res.json({ employees: visible.map(serializeEmployee) });
    } catch (error) {
      return next(error);
    }
  });

  router.get("/employees/:id", authenticate, async (req, res, next) => {
    try {
      if (!Employee || !mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: "Employee not found." });
      }
      const teamIds = Team ? await Team.find({ members: req.userId }).distinct("_id") : [];
      const memberIds = Team
        ? await Team.find({ _id: { $in: teamIds } }).distinct("members")
        : [];
      if (Team && !memberIds.some((memberId) => String(memberId) === req.userId)) {
        return res.status(404).json({ message: "Employee not found." });
      }
      if (req.userRole !== "admin" && Team) {
        if (!memberIds.some((memberId) => String(memberId) === req.params.id)) {
          return res.status(404).json({ message: "Employee not found." });
        }
        const teammate = await User.findById(req.params.id).select("fullName isActive").lean();
        if (!teammate || teammate.isActive === false) {
          return res.status(404).json({ message: "Employee not found." });
        }
        return res.json({
          employee: { id: String(teammate._id), fullName: teammate.fullName },
        });
      }
      const employee = await Employee.findById(req.params.id)
        .populate("user", "fullName email isActive")
        .lean();
      if (
        !employee ||
        (req.userRole !== "admin" && employee.status !== "active") ||
        (Team && !memberIds.some((memberId) => String(memberId) === String(employee.user?._id ?? employee.user)))
      ) {
        return res.status(404).json({ message: "Employee not found." });
      }
      if (req.userRole !== "admin") {
        if (!employee.user || employee.user.isActive === false) {
          return res.status(404).json({ message: "Employee not found." });
        }
        return res.json({
          employee: {
            id: String(employee.user?._id ?? employee.user),
            fullName: employee.user?.fullName ?? employee.fullName,
          },
        });
      }
      return res.json({ employee: serializeEmployee(employee) });
    } catch (error) {
      return next(error);
    }
  });

  router.post("/employees", authenticate, requireRole("admin"), async (req, res, next) => {
    try {
      if (!Employee) return res.status(503).json({ message: "Employee management is unavailable." });
      const parsed = employeeSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ message: getValidationMessage(parsed.error) });
      const { user: userId, ...values } = parsed.data;
      const linkedAccount = userId ? await findLinkableUser(User, userId, values.email) : null;
      if (userId && !linkedAccount) {
        return res.status(400).json({ message: "Link only an active account with the same email address." });
      }
      const employee = await Employee.create({ ...values, user: linkedAccount?._id ?? null });
      const result = await Employee.findById(employee._id).populate("user", "fullName email isActive").lean();
      return res.status(201).json({ employee: serializeEmployee(result) });
    } catch (error) {
      if (error?.code === 11000) return res.status(409).json({ message: "An employee with that email or account link already exists." });
      return next(error);
    }
  });

  router.patch("/employees/:id", authenticate, requireRole("admin"), async (req, res, next) => {
    try {
      if (!Employee || !mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: "Employee not found." });
      }
      const parsed = employeeUpdateSchema.safeParse(req.body);
      if (!parsed.success || Object.keys(req.body ?? {}).length === 0) {
        return res.status(400).json({ message: parsed.success ? "Provide employee fields to update." : getValidationMessage(parsed.error) });
      }
      const employee = await Employee.findById(req.params.id);
      if (!employee) return res.status(404).json({ message: "Employee not found." });
      const updates = parsed.data;
      const targetEmail = updates.email ?? employee.email;
      if (Object.prototype.hasOwnProperty.call(updates, "user")) {
        const linkedAccount = updates.user ? await findLinkableUser(User, updates.user, targetEmail) : null;
        if (updates.user && !linkedAccount) {
          return res.status(400).json({ message: "Link only an active account with the same email address." });
        }
        updates.user = linkedAccount?._id ?? null;
      } else if (employee.user && updates.email) {
        const linkedAccount = await User.findById(employee.user).select("email");
        if (linkedAccount && linkedAccount.email !== targetEmail) {
          return res.status(400).json({ message: "Update the employee email to match the linked account before saving." });
        }
      }
      Object.assign(employee, updates);
      await employee.save();
      const result = await Employee.findById(employee._id).populate("user", "fullName email isActive").lean();
      return res.json({ employee: serializeEmployee(result) });
    } catch (error) {
      if (error?.code === 11000) return res.status(409).json({ message: "An employee with that email or account link already exists." });
      return next(error);
    }
  });

  router.delete("/employees/:id", authenticate, requireRole("admin"), async (req, res, next) => {
    try {
      if (!Employee || !mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: "Employee not found." });
      }
      const employee = await Employee.findById(req.params.id);
      if (!employee) return res.status(404).json({ message: "Employee not found." });
      if (employee.user && Task && await Task.exists({ assignedTo: employee.user })) {
        employee.status = "inactive";
        await employee.save();
        return res.json({ message: "Employee has task history and was deactivated instead of deleted." });
      }
      await Employee.deleteOne({ _id: employee._id });
      return res.json({ message: "Employee deleted successfully." });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

async function findLinkableUser(User, userId, email) {
  if (!mongoose.isValidObjectId(userId)) return null;
  const user = await User.findOne({
    _id: userId,
    email,
    isActive: { $ne: false },
  }).select("_id email");
  if (!user) return null;
  return user;
}
