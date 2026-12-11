import bcrypt from "bcryptjs";

export async function createFirstAdmin({
  User,
  Team,
  fullName,
  email,
  password,
  bcryptCost = 12,
}) {
  if (await User.exists({ role: "admin" })) {
    const error = new Error("An administrator already exists.");
    error.code = "FIRST_ADMIN_EXISTS";
    throw error;
  }

  const passwordHash = await bcrypt.hash(password, bcryptCost);
  const user = await User.create({
    fullName,
    email,
    passwordHash,
    role: "admin",
  });
  try {
    await Team.create({
      name: `${fullName.slice(0, 90)}'s team`,
      owner: user._id,
      members: [user._id],
    });
  } catch (error) {
    try {
      await User.deleteOne({ _id: user._id });
    } catch (rollbackError) {
      throw new AggregateError(
        [error, rollbackError],
        "First admin setup failed and the new account could not be rolled back.",
      );
    }
    throw error;
  }
  return user;
}
