import argon2 from "argon2";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { Router, Request, Response } from "express";
import * as db from "../db/index.js";

const router = Router();

interface SignupBody {
  userName: string;
  email: string;
  password: string;
}

interface LoginBody {
  email: string;
  password: string;
}

function issueTokens(userId: string, email: string) {
  const accessToken = jwt.sign(
    { userId, email },
    process.env.JWT_SECRET!,
    { expiresIn: "15m" }
  );
  const refreshToken = crypto.randomBytes(40).toString("hex");
  return { accessToken, refreshToken };
}

async function storeRefreshToken(userId: string, token: string) {
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await db.query(
    "INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
    [userId, hash, expiresAt]
  );
  return hash;
}

async function hashPassword(password: string) {
  try {
    const hash = await argon2.hash(password);
    return hash;
  } catch (err) {
    console.error("Error hashing password:", err);
  }
}

async function checkPassword(
  hashedPassword: string,
  password: string
): Promise<boolean> {
  try {
    const match = await argon2.verify(hashedPassword, password);
    return match;
  } catch (err) {
    console.error("Error verifying password:", err);
    return false;
  }
}

router.post(
  "/signup",
  async (req: Request<{}, {}, SignupBody>, res: Response) => {
    const { userName, email, password } = req.body;

    if (!userName || !email || !password) {
      return res.status(400).json({ error: "Please fill in the missing info" });
    }

    try {
      const existingUser = await db.query(
        "SELECT users_id FROM users WHERE users_email = $1",
        [email]
      );
      if (existingUser.rows.length > 0) {
        return res.status(409).json({ error: "Email already exists" });
      }

      const hashedPassword = await hashPassword(password);

      const result = await db.query(
        "INSERT INTO users (users_name, users_email, users_pass, users_payment) VALUES($1, $2, $3, $4) RETURNING users_id, users_name, users_email",
        [userName.trim(), email, hashedPassword, "VISA"]
      );

      const newUser = result.rows[0];
      const { accessToken, refreshToken } = issueTokens(
        newUser.users_id,
        newUser.users_email
      );
      await storeRefreshToken(newUser.users_id, refreshToken);

      res.status(201).json({
        message: "User created successfully",
        user: newUser,
        accessToken,
        refreshToken,
      });
    } catch (err) {
      console.error("Signup error:", err);
      res.status(500).json({ error: "Failed to create user" });
    }
  }
);

router.post(
  "/login",
  async (req: Request<void, void, LoginBody>, res: Response) => {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    try {
      const result = await db.query(
        "SELECT users_id, users_name, users_email, users_avatar, users_pass FROM users WHERE users_email = $1",
        [email]
      );

      if (result.rows.length === 0) {
        return res
          .status(401)
          .json({ error: "Invalid email, please try again" });
      }

      const user = result.rows[0];

      const isPasswordValid = await checkPassword(user.users_pass, password);

      if (!isPasswordValid) {
        return res.status(401).json({ error: "Invalid password" });
      }

      // user data w/o password
      const { users_pass, ...userWithoutPassword } = user;
      const { accessToken, refreshToken } = issueTokens(
        user.users_id,
        user.users_email
      );
      await storeRefreshToken(user.users_id, refreshToken);

      res.json({
        message: "Login successful",
        user: userWithoutPassword,
        accessToken,
        refreshToken,
      });
    } catch (err) {
      console.error("Login error:", err);
      res.status(500).json({ error: "Login failed" });
    }
  }
);

router.post("/refresh", async (req: Request, res: Response) => {
  const { refreshToken } = req.body as { refreshToken: string };
  if (!refreshToken) {
    return res.status(400).json({ error: "Refresh token required" });
  }

  const hash = crypto.createHash("sha256").update(refreshToken).digest("hex");
  try {
    const result = await db.query(
      "SELECT * FROM refresh_tokens WHERE token_hash = $1 AND expires_at > NOW()",
      [hash]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: "Invalid or expired refresh token" });
    }

    const stored = result.rows[0];
    const userResult = await db.query(
      "SELECT users_id, users_email FROM users WHERE users_id = $1",
      [stored.user_id]
    );
    if (userResult.rows.length === 0) {
      return res.status(401).json({ error: "User not found" });
    }

    const { users_id, users_email } = userResult.rows[0];
    const accessToken = jwt.sign(
      { userId: users_id, email: users_email },
      process.env.JWT_SECRET!,
      { expiresIn: "15m" }
    );

    res.json({ accessToken });
  } catch (err) {
    console.error("Refresh error:", err);
    res.status(500).json({ error: "Token refresh failed" });
  }
});

router.post("/logout", async (req: Request, res: Response) => {
  const { refreshToken } = req.body as { refreshToken: string };
  if (!refreshToken) {
    return res.status(400).json({ error: "Refresh token required" });
  }

  const hash = crypto.createHash("sha256").update(refreshToken).digest("hex");
  try {
    await db.query("DELETE FROM refresh_tokens WHERE token_hash = $1", [hash]);
    res.json({ message: "Logged out successfully" });
  } catch (err) {
    console.error("Logout error:", err);
    res.status(500).json({ error: "Logout failed" });
  }
});

export default router;
