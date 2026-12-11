export function createEmployeeListHandler({ User, Employee, Team, responseKey }) {
  return async function listEmployees(req, res, next) {
    try {
      if (Employee) {
        let teamIds = Team ? await Team.find({ members: req.userId }).distinct("_id") : [];
        if (Team && typeof req.query.teamId === "string") {
          if (!/^[a-f\d]{24}$/i.test(req.query.teamId)) {
            return res.status(400).json({ message: "Enter a valid team ID." });
          }
          const memberTeam = await Team.exists({ _id: req.query.teamId, members: req.userId });
          if (!memberTeam) return res.status(404).json({ message: "Team not found." });
          teamIds = [req.query.teamId];
        }
        const memberIds = Team
          ? await Team.find({ _id: { $in: teamIds } }).distinct("members")
          : [];
        const records = await Employee.find({
          status: "active",
          user: Team ? { $in: memberIds } : { $ne: null },
        }).populate("user", "fullName email isActive").lean();
        return res.json({
          [responseKey]: records
            .filter((employee) => employee.user?.isActive !== false)
            .map((employee) => ({
              id: String(employee.user._id),
              fullName: employee.fullName,
            })),
        });
      }
      const filter = {
        $or: [{ role: "user" }, { role: { $exists: false } }],
        isActive: { $ne: false },
      };
      if (Team) {
        const teamIds = await Team.find({ members: req.userId }).distinct("_id");
        const memberIds = await Team.find({ _id: { $in: teamIds } }).distinct("members");
        filter._id = { $in: memberIds };
      }
      const employees = await User.find(filter)
        .sort({ fullName: 1 })
        .select("fullName")
        .lean();

      return res.json({
        [responseKey]: employees.map((employee) => ({
          id: String(employee._id),
          fullName: employee.fullName,
        })),
      });
    } catch (error) {
      return next(error);
    }
  };
}
