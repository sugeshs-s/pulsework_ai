import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import test from "node:test";
import { createFirstAdmin } from "../services/firstAdminBootstrap.js";

const userId = "65a000000000000000000001";

function createModels({ existingAdmins = [], failTeamCreation = false } = {}) {
  const users = [...existingAdmins];
  const teams = [];
  const User = {
    exists: async ({ role }) => users.find((user) => user.role === role) ?? null,
    create: async (record) => {
      const user = { _id: userId, ...record };
      users.push(user);
      return user;
    },
    deleteOne: async ({ _id }) => {
      const index = users.findIndex((user) => String(user._id) === String(_id));
      if (index >= 0) users.splice(index, 1);
    },
  };
  const Team = {
    create: async (record) => {
      if (failTeamCreation) throw new Error("team creation failed");
      teams.push(record);
      return record;
    },
  };
  return { User, Team, users, teams };
}

test("first-admin bootstrap hashes the password and creates its initial team", async () => {
  const models = createModels();
  const password = "Strong-First-Admin-Password7!";
  const user = await createFirstAdmin({
    User: models.User,
    Team: models.Team,
    fullName: "Initial Admin",
    email: "initial-admin@example.test",
    password,
    bcryptCost: 4,
  });

  assert.equal(user.role, "admin");
  assert.notEqual(user.passwordHash, password);
  assert.equal(await bcrypt.compare(password, user.passwordHash), true);
  assert.deepEqual(models.teams, [{
    name: "Initial Admin's team",
    owner: userId,
    members: [userId],
  }]);

  await assert.rejects(
    createFirstAdmin({
      User: models.User,
      Team: models.Team,
      fullName: "Second Admin",
      email: "second-admin@example.test",
      password,
      bcryptCost: 4,
    }),
    { code: "FIRST_ADMIN_EXISTS" },
  );
  assert.equal(models.users.length, 1);
  assert.equal(models.teams.length, 1);
});

test("first-admin bootstrap removes the account if initial-team creation fails", async () => {
  const models = createModels({ failTeamCreation: true });

  await assert.rejects(createFirstAdmin({
    User: models.User,
    Team: models.Team,
    fullName: "Initial Admin",
    email: "initial-admin@example.test",
    password: "Strong-First-Admin-Password7!",
    bcryptCost: 4,
  }), /team creation failed/);

  assert.equal(models.users.length, 0);
  assert.equal(models.teams.length, 0);
});
