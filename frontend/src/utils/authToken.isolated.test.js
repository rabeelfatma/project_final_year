import { describe, it, expect, beforeEach } from "vitest";
import {
  clearAuthSession,
  getAuthHeader,
  getAuthSessionItem,
  getAuthToken,
  normalizeAuthToken,
  setAuthSessionProfile,
  setAuthToken,
} from "./authToken";

describe("authToken helpers", () => {
  beforeEach(() => {
    clearAuthSession();
  });

  it("rejects empty, nullish, and non-JWT junk", () => {
    expect(normalizeAuthToken("")).toBeNull();
    expect(normalizeAuthToken("null")).toBeNull();
    expect(normalizeAuthToken("undefined")).toBeNull();
    expect(normalizeAuthToken("Bearer ")).toBeNull();
    expect(normalizeAuthToken("not-a-jwt")).toBeNull();
  });

  it("strips Bearer prefixes and accepts a JWT-shaped token", () => {
    const jwt = "aaa.bbb.ccc";
    expect(normalizeAuthToken(jwt)).toBe(jwt);
    expect(normalizeAuthToken(`Bearer ${jwt}`)).toBe(jwt);
    expect(normalizeAuthToken(`Bearer Bearer ${jwt}`)).toBe(jwt);
  });

  it("stores and reads only valid tokens; getAuthHeader omits Authorization when empty", () => {
    expect(getAuthHeader()).toEqual({});
    setAuthToken("hdr.pay.sig");
    expect(getAuthToken()).toBe("hdr.pay.sig");
    expect(getAuthHeader()).toEqual({ Authorization: "Bearer hdr.pay.sig" });
    expect(localStorage.getItem("token")).toBe("hdr.pay.sig");
    expect(sessionStorage.getItem("token")).toBeNull();
  });

  it("stores session-only tokens in sessionStorage when Remember Me is off", () => {
    setAuthToken("hdr.pay.sig", { persist: false });
    expect(getAuthToken()).toBe("hdr.pay.sig");
    expect(sessionStorage.getItem("token")).toBe("hdr.pay.sig");
    expect(localStorage.getItem("token")).toBeNull();
  });

  it("writes profile fields to the same store as the token and never keeps duplicates", () => {
    setAuthToken("hdr.pay.sig", { persist: false });
    setAuthSessionProfile(
      { role: "teacher", userName: "Ada", userEmail: "ada@example.com" },
      { persist: false }
    );
    expect(getAuthSessionItem("role")).toBe("teacher");
    expect(sessionStorage.getItem("role")).toBe("teacher");
    expect(localStorage.getItem("role")).toBeNull();
  });

  it("clears malformed storage values on read", () => {
    localStorage.setItem("token", "Bearer null");
    expect(getAuthToken()).toBeNull();
    expect(localStorage.getItem("token")).toBeNull();
  });

  it("clearAuthSession removes tokens from both storages", () => {
    setAuthToken("hdr.pay.sig", { persist: true });
    clearAuthSession();
    expect(getAuthToken()).toBeNull();
    expect(localStorage.getItem("token")).toBeNull();
    expect(sessionStorage.getItem("token")).toBeNull();
  });
});
