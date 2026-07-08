import { afterEach, describe, expect, it, vi } from "vitest";

import { api } from "./api";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("api.getModelOptions", () => {
  it("requests a live model refresh when asked", async () => {
    vi.stubGlobal("window", {});

    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ providers: [] }), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await api.getModelOptions({ refresh: true });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/model/options?refresh=1&include_unconfigured=1",
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("keeps explicit profile scoping when refreshing", async () => {
    vi.stubGlobal("window", {});

    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ providers: [] }), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await api.getModelOptions({ profile: "default", refresh: true });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/model/options?profile=default&refresh=1&include_unconfigured=1",
      expect.objectContaining({ credentials: "include" }),
    );
  });
});

describe("api.getSessionMessages", () => {
  it("requests the dedicated session messages endpoint", async () => {
    vi.stubGlobal("window", {});

    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ session_id: "session/one", messages: [] }), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await api.getSessionMessages("session/one");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/sessions/session%2Fone/messages",
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("keeps explicit profile scoping when loading session messages", async () => {
    vi.stubGlobal("window", {});

    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ session_id: "sid", messages: [] }), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await api.getSessionMessages("sid", "worker");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/sessions/sid/messages?profile=worker",
      expect.objectContaining({ credentials: "include" }),
    );
  });
});
