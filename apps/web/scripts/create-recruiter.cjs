
/* eslint-disable @typescript-eslint/no-require-imports */
require("dotenv").config({ path: ".env.local" });

const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
  }),
});

function askHidden(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    let value = "";

    if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
      throw new Error("Run recruiter creation from an interactive terminal.");
    }

    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    function onData(key) {
      if (key === "\u0003") {
        process.stdout.write("\nCancelled.\n");
        process.exit(1);
      }

      if (key === "\r" || key === "\n") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        process.stdout.write("\n");
        resolve(value);
      } else if (key === "\u007f" || key === "\b") {
        value = value.slice(0, -1);
      } else if (key >= " ") {
        value += key;
      }
    }

    stdin.on("data", onData);
  });
}

async function main() {
  const email = (process.env.RECRUITER_EMAIL || process.argv[2] || "")
    .trim()
    .toLowerCase();
  const fullName = (process.env.RECRUITER_FULL_NAME || process.argv[3] || "").trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || fullName.length < 2) {
    throw new Error(
      "Set RECRUITER_EMAIL and RECRUITER_FULL_NAME, or pass email as the first argument.",
    );
  }

  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    console.log("An account with this email already exists.");
    return;
  }

  const password = await askHidden("Enter your password: ");

  if (password.length < 12) {
    throw new Error("Password must contain at least 12 characters.");
  }

  const confirmPassword = await askHidden("Confirm your password: ");

  if (password !== confirmPassword) {
    throw new Error("Passwords do not match.");
  }

  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.user.create({
    data: {
      email,
      fullName,
      passwordHash,
      role: "RECRUITER",
    },
  });

  console.log("Recruiter account created successfully!");
  console.log("Email:", email);
  console.log("Name:", fullName);
  console.log("Role: RECRUITER");
}

main()
  .catch((error) => {
    console.error("Account creation failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
