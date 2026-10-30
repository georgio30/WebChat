import { describe, expect, it } from "vitest";
import { AxiosError, AxiosHeaders } from "axios";
import type { AxiosResponse } from "axios";
import { parseApiError } from "./auth";

function apiError(status: number, data: unknown) {
  const response = { status, data, headers: {}, config: { headers: new AxiosHeaders() }, statusText: "" };
  return new AxiosError("Request failed", "ERR_BAD_RESPONSE", undefined, undefined, response as AxiosResponse);
}

describe("parseApiError", () => {
  it("maps validation errors to their fields, keeping the first per field", () => {
    const error = apiError(409, {
      status: "error",
      errors: [
        { path: "username", msg: "Username is already taken." },
        { path: "username", msg: "Second message is ignored." },
        { path: "email", msg: "Email is already registered." },
      ],
    });

    expect(parseApiError(error)).toEqual({
      message: "",
      fieldErrors: {
        username: "Username is already taken.",
        email: "Email is already registered.",
      },
    });
  });

  it("returns the general message", () => {
    const error = apiError(401, { status: "error", message: "Invalid email or password." });

    expect(parseApiError(error).message).toBe("Invalid email or password.");
  });

  it("explains when the server can't be reached", () => {
    const error = new AxiosError("Network Error", "ERR_NETWORK");

    expect(parseApiError(error).message).toBe("Can't reach the server. Is it running?");
  });

  it("handles errors that aren't from axios", () => {
    expect(parseApiError(new Error("boom")).message).toBe("Something went wrong.");
  });
});
