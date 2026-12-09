import { initDatabase } from "@/backend/db/database";
import { clientIp } from "@/backend/lib/login-throttle";
import {
  AuthenticationError,
  AuthService,
  LoginThrottledError,
} from "@/backend/services/auth.service";
import { sessionCookieOptions } from "@/lib/auth.edge";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
    await initDatabase();
    const body = await request.json();
    const { username, password } = body;

    if (!username || !password) {
      return NextResponse.json(
        { error: "Username and password are required" },
        { status: 400 },
      );
    }

    const { token, user } = await AuthService.login(
      username,
      password,
      clientIp(request.headers),
    );

    const response = NextResponse.json({
      message: "Login successful",
      user,
    });

    response.cookies.set("token", token, sessionCookieOptions());

    return response;
  } catch (err) {
    // Before AuthenticationError, which it extends.
    if (err instanceof LoginThrottledError) {
      return NextResponse.json(
        { error: err.message },
        {
          status: 429,
          headers: { "Retry-After": String(err.retryAfterSeconds) },
        },
      );
    }
    if (err instanceof AuthenticationError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
