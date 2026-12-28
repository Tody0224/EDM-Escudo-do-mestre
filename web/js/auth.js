"use strict";
var EscudoAuth = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/client/auth.ts
  var auth_exports = {};
  __export(auth_exports, {
    getCachedToken: () => getCachedToken,
    getCurrentUser: () => getCurrentUser,
    getToken: () => getToken,
    loginWithPassword: () => loginWithPassword,
    onAuthChange: () => onAuthChange,
    registerWithPassword: () => registerWithPassword,
    restoreSession: () => restoreSession,
    signOutUser: () => signOutUser,
    switchRole: () => switchRole
  });
  var cachedToken = "";
  var currentUser = null;
  var listeners = /* @__PURE__ */ new Set();
  function notifyListeners() {
    for (const listener of listeners) {
      listener(currentUser, cachedToken);
    }
  }
  function setMemorySession(user, token) {
    currentUser = user;
    cachedToken = token;
  }
  var AUTH_CSRF_HEADER = "EscudoDoMestre";
  async function postAuthJson(url, payload, bearerToken) {
    const headers = {
      "Content-Type": "application/json",
      "X-Requested-With": AUTH_CSRF_HEADER
    };
    if (bearerToken) {
      headers.Authorization = `Bearer ${bearerToken}`;
    }
    const res = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify(payload)
    });
    const contentType = (res.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (contentType !== "application/json") {
      throw new Error(`N\xE3o foi poss\xEDvel conectar (${res.status}). Tente novamente.`);
    }
    const data = await res.json();
    if (!res.ok || !data.user || !data.token) {
      throw new Error(data.error || `Falha na autentica\xE7\xE3o (${res.status}).`);
    }
    return { user: data.user, token: data.token };
  }
  async function getToken() {
    return cachedToken;
  }
  function getCachedToken() {
    return cachedToken;
  }
  function getCurrentUser() {
    return currentUser;
  }
  var inFlightRestore = null;
  var initialRestoreSettled = false;
  async function restoreSession(options) {
    if (!options?.force) {
      if (inFlightRestore) {
        return inFlightRestore;
      }
      if (initialRestoreSettled && currentUser && cachedToken) {
        return { user: currentUser, token: cachedToken };
      }
    }
    let run = null;
    run = (async () => {
      try {
        const res = await fetch("/api/auth/me", {
          method: "GET",
          credentials: "same-origin",
          headers: { "X-Requested-With": AUTH_CSRF_HEADER }
        });
        const contentType = (res.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
        if (!res.ok || contentType !== "application/json") {
          setMemorySession(null, "");
          notifyListeners();
          return null;
        }
        const data = await res.json();
        if (!data.user || !data.token) {
          setMemorySession(null, "");
          notifyListeners();
          return null;
        }
        setMemorySession(data.user, data.token);
        notifyListeners();
        return { user: data.user, token: data.token };
      } catch {
        setMemorySession(null, "");
        notifyListeners();
        return null;
      } finally {
        initialRestoreSettled = true;
        if (inFlightRestore === run) {
          inFlightRestore = null;
        }
      }
    })();
    inFlightRestore = run;
    return run;
  }
  if (typeof window !== "undefined" && typeof fetch === "function") {
    void restoreSession();
  }
  async function registerWithPassword(input) {
    const normalizedRole = input.role === "player" ? "player" : "mestre";
    const session = await postAuthJson("/api/auth/register", {
      username: input.username,
      password: input.password,
      display_name: input.displayName || "",
      role: normalizedRole,
      remember: input.remember !== false
    });
    setMemorySession(session.user, session.token);
    notifyListeners();
    return session;
  }
  async function loginWithPassword(input) {
    const normalizedRole = input.role === "player" ? "player" : "mestre";
    const session = await postAuthJson("/api/auth/login", {
      username: input.username,
      password: input.password,
      role: normalizedRole,
      remember: input.remember !== false
    });
    setMemorySession(session.user, session.token);
    notifyListeners();
    return session;
  }
  async function switchRole(role) {
    if (!cachedToken) {
      throw new Error("Sess\xE3o expirada. Entre novamente para continuar.");
    }
    const normalizedRole = role === "player" ? "player" : "mestre";
    const session = await postAuthJson(
      "/api/auth/session",
      { role: normalizedRole },
      cachedToken
    );
    setMemorySession(session.user, session.token);
    return session;
  }
  async function signOutUser() {
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-Requested-With": AUTH_CSRF_HEADER }
      });
    } catch {
    }
    setMemorySession(null, "");
    notifyListeners();
  }
  function onAuthChange(callback, emitInitial = true) {
    listeners.add(callback);
    if (emitInitial) {
      callback(currentUser, cachedToken);
    }
    return () => {
      listeners.delete(callback);
    };
  }
  return __toCommonJS(auth_exports);
})();
