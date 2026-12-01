import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { getPrismaClient } from "@/lib/prisma";

const SESSION_COOKIE = "talentlens_session";
const SESSION_SECONDS = 60 * 60 * 24;
const SESSION_VERSION = 1;

export interface AuthenticatedRecruiter {
  id: string;
  email: string;
  fullName: string;
  role: "RECRUITER" | "ADMIN";
}

interface SessionPayload {
  version: number;
  userId: string;
  expiresAt: number;
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32 || secret.startsWith("replace-with-")) {
    throw new Error("AUTH_SECRET must be configured with at least 32 characters.");
  }
  return secret;
}

function sign(payload: string): string {
  return createHmac("sha256", getAuthSecret()).update(payload).digest("base64url");
}

function encodeSession(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      version: SESSION_VERSION,
      userId,
      expiresAt: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
    } satisfies SessionPayload),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function decodeSession(token: string): SessionPayload | null {
  const separator = token.lastIndexOf(".");
  if (separator <= 0) return null;

  const payload = token.slice(0, separator);
  const suppliedSignature = token.slice(separator + 1);
  const expectedSignature = sign(payload);
  const supplied = Buffer.from(suppliedSignature);
  const expected = Buffer.from(expectedSignature);
  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  ) {
    return null;
  }

  try {
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Partial<SessionPayload>;
    if (
      data.version !== SESSION_VERSION ||
      typeof data.userId !== "string" ||
      typeof data.expiresAt !== "number" ||
      data.expiresAt <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return data as SessionPayload;
  } catch {
    return null;
  }
}

export async function authenticateRecruiter(
  email: string,
  password: string,
): Promise<AuthenticatedRecruiter | null> {
  const normalizedEmail = email.trim().toLowerCase();
  if (
    normalizedEmail.length > 320 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
    password.length === 0 ||
    password.length > 256
  ) {
    return null;
  }

  const user = await getPrismaClient().user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      fullName: true,
      role: true,
      passwordHash: true,
    },
  });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return null;
  }
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
  };
}

export async function setRecruiterSession(userId: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, encodeSession(userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export async function clearRecruiterSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getCurrentRecruiter(): Promise<AuthenticatedRecruiter | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = decodeSession(token);
  if (!session) return null;

  const user = await getPrismaClient().user.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, fullName: true, role: true },
  });
  if (!user || (user.role !== "RECRUITER" && user.role !== "ADMIN")) {
    return null;
  }
  return user;
}
