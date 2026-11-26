(function () {
  if (window.chrome?.runtime?.id)
    return;

  const listeners = [];
  let seq = 1;

  const ago = (mins) => Date.now() - mins * 60000;

  const fakeSessions = {
    ok: true,
    context: { host: "127.0.0.1", port: 39240 },
    sessions: [
      { id: "s1", title: "Fix sticky header on scroll", directory: "/Users/jackevans/Code/tools/opencode-annotate-extension", updatedAt: ago(4) },
      { id: "s2", title: "Refactor session picker into components", directory: "/Users/jackevans/Code/tools/opencode-annotate-extension", updatedAt: ago(38) },
      { id: "s3", title: "Queue send retries + error copy", directory: "/Users/jackevans/Code/tools/opencode-annotate-extension", updatedAt: ago(190) },
      { id: "s6", title: "Ship 1.5.0: side panel rebuild", directory: "/Users/jackevans/Code/creator-list", updatedAt: ago(12) },
      { id: "s7", title: "Staging migration broke RLS policy", directory: "/Users/jackevans/Code/creator-list", updatedAt: ago(95) },
      { id: "s8", title: "Stripe webhook duplicate events", directory: "/Users/jackevans/Code/creator-list", updatedAt: ago(2600) },
      { id: "s9", title: "Rewrite landing hero copy", directory: "/Users/jackevans/Code/jacks-seo", updatedAt: ago(55) },
      { id: "s10", title: "Keyword research: pSEO cluster", directory: "/Users/jackevans/Code/jacks-seo", updatedAt: ago(4300) },
      { id: "s12", title: "Client feedback round 2", agent: "opencode", directory: "/Users/jackevans/Code/clients/acme-site", updatedAt: ago(18) },
      { id: "s13", title: "Hero video autoplay on iOS", directory: "/Users/jackevans/Code/clients/acme-site", updatedAt: ago(700) },
      { id: "s14", title: "Chart tooltips cut off on mobile", agent: "opencode", directory: "/Users/jackevans/Code/clients/northwind-dashboard", updatedAt: ago(27) },
      { id: "s15", title: "CSV export drops timezone", directory: "/Users/jackevans/Code/clients/northwind-dashboard", updatedAt: ago(900) },
      { id: "s16", title: "Migrate charts off the old lib", directory: "/Users/jackevans/Code/clients/northwind-dashboard", updatedAt: ago(5200) },
      { id: "s17", title: "Weekly digest email layout", directory: "/Users/jackevans/Code/personal/sideproject", updatedAt: ago(150) },
      { id: "s18", title: "Add staging VPC peering", directory: "/Users/jackevans/Code/ops/infra-terraform", updatedAt: ago(320) },
      { id: "s19", title: "Rotate the leaked API token", directory: "/Users/jackevans/Code/ops/infra-terraform", updatedAt: ago(72) },
      { id: "s20", title: "Chunking strategy comparison", agent: "opencode", directory: "/Users/jackevans/Code/experiments/rag-lab", updatedAt: ago(1100) },
      { id: "s21", title: "Eval harness for retrieval", directory: "/Users/jackevans/Code/experiments/rag-lab", updatedAt: ago(8600) },
      { id: "s22", title: "Onboarding checklist rewrite", agent: "opencode", directory: "/Users/jackevans/Code/docs/handbook", updatedAt: ago(2400) }
    ]
  };

  const fakeState = {
    ok: true,
    tab: { id: 1, url: "https://example.com/pricing", title: "Pricing - Example" },
    claim: null,
    activity: null,
    queue: [],
    history: [],
    done: [],
    selection: null,
    settingsOpen: false
  };

  const params = new URLSearchParams(window.location.search);
  const activityAge = Number(params.get("activityAge") || 8);
  function makeActivity(stateName, age = activityAge) {
    if (!stateName || stateName === "none")
      return null;
    return {
      sessionId: "s1",
      state: stateName,
      since: new Date(Date.now() - age * 1000).toISOString(),
      detail: null
    };
  }
  fakeState.activity = makeActivity(params.get("activity") || "working");
  if (params.get("activity") === "done") {
    fakeState.done = [{
      attemptId: "dev-done-1",
      timestamp: Date.now() - 3600000,
      status: "sent",
      totalCount: 1,
      snapshots: [{ id: "dev-done-entry", comment: "The pricing card jumps when billing changes. Keep its height fixed.", tag: "section", selector: "#pricing .pricing-grid", targetMode: "main" }]
    }];
  }
  window.__panelActivity = (stateName, age) => {
    fakeState.activity = makeActivity(stateName, age);
    listeners.forEach((fn) => fn({ type: "panel_state_changed" }));
  };

  const responses = {
    panel_get_state: () => fakeState,
    done_shots: () => ({
      ok: true,
      shots: { "dev-done-entry": "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='44'%3E%3Crect width='180' height='44' fill='%23262626'/%3E%3Ctext x='90' y='27' fill='white' text-anchor='middle'%3EOriginal screenshot%3C/text%3E%3C/svg%3E" }
    }),
    resend_done_annotation: () => ({ ok: true }),
    update_queue: (message) => {
      const entry = (fakeState.queue || []).find((q) => q.id === message?.id);
      if (entry)
        entry.comment = message?.comment ?? entry.comment;
      return { ok: true };
    },
    update_queue_element: (message) => {
      const entry = (fakeState.queue || []).find((q) => q.id === message?.id);
      if (!entry?.element)
        return { ok: true, moved: false };
      if (message?.direction === "shrink") {
        if (Array.isArray(entry.elementStack) && entry.elementStack.length) {
          entry.element = entry.elementStack.pop();
        } else {
          const shortened = String(entry.element.selector || "").split(" > ").slice(0, -1).join(" > ");
          if (!shortened)
            return { ok: true, moved: false };
          entry.element = { ...entry.element, selector: shortened };
        }
      } else {
        entry.elementStack = [...(entry.elementStack || []), entry.element];
        entry.element = {
          ...entry.element,
          selector: `${entry.element.selector || "#x"} > div`,
          tag: "div"
        };
      }
      return {
        ok: true,
        moved: true,
        element: entry.element,
        previewUrl: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='44'%3E%3Crect width='180' height='44' fill='%23262626'/%3E%3Ctext x='90' y='27' fill='white' text-anchor='middle'%3ERe-cropped%3C/text%3E%3C/svg%3E"
      };
    },
    queue_shots: () => ({
      ok: true,
      shots: Object.fromEntries((fakeState.queue || []).filter((q) => q.hasScreenshot).map((q) => [q.id, "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxODAiIGhlaWdodD0iNDQiPjxyZWN0IHdpZHRoPSIxODAiIGhlaWdodD0iNDQiIHJ4PSIxMCIgZmlsbD0iIzI2MjYyNiIvPjx0ZXh0IHg9IjkwIiB5PSIyOCIgZm9udC1mYW1pbHk9Ii1hcHBsZS1zeXN0ZW0sU2Vnb2UgVUksc2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNCIgZmlsbD0iI2ZhZmFmYSIgdGV4dC1hbmNob3I9Im1pZGRsZSI+U3RhcnQgZnJlZSB0cmlhbDwvdGV4dD48L3N2Zz4="]))
    }),
    refresh_sessions: () => ({
      ok: true,
      ...fakeSessions,
      sessions: fakeSessions.sessions.map((item) => ({ ...item, running: item.id === "s9" || item.id === "s12" }))
    }),
    connect_tab_to_session: (message) => {
      const session = fakeSessions.sessions.find((s) => s.id === message?.session?.id);
      if (session) {
        fakeState.claim = {
          sessionId: session.id,
          sessionLabel: session.title,
          projectDirectory: session.directory,
          agent: session.agent || "opencode",
          session
        };
        fakeState.queue = [
          {
            id: "dev-queue-1",
            hasScreenshot: true,
            targetMode: "main",
            comment: "The pricing card jumps when the billing toggle switches. Keep the height fixed so the CTA doesn't move.",
            tag: "section",
            selector: "#pricing .pricing-grid",
            element: {
              selector: "#pricing .pricing-grid",
              domPath: "html > body > main > section",
              tag: "section",
              role: "region",
              text: "Pricing",
              ariaLabel: "Pricing",
              id: "pricing",
              className: "pricing-grid",
              rect: { x: 24, y: 120, width: 292, height: 220 }
            },
            elementStack: []
          },
          {
            id: "dev-queue-2",
            hasScreenshot: true,
            targetMode: "fork",
            comment: "This CTA reads 'Start free trial' but goes to a signup form asking for a card. Either rename it or link it to the email-only signup.",
            tag: "button",
            selector: "#pricing .cta-primary",
            element: {
              selector: "#pricing .cta-primary",
              domPath: "html > body > main > section > button",
              tag: "button",
              role: "button",
              text: "Start free trial",
              ariaLabel: "Start free trial",
              id: null,
              className: "cta-primary",
              rect: { x: 40, y: 360, width: 180, height: 44 }
            },
            elementStack: []
          },
          {
            id: "dev-queue-3",
            hasScreenshot: true,
            targetMode: "subagent",
            comment: "Contrast on the footnote text is too low against the gray background - hard to read on an outdoor screen.",
            tag: "p",
            selector: "#pricing .footnote",
            element: {
              selector: "#pricing .footnote",
              domPath: "html > body > main > section > p",
              tag: "p",
              role: "",
              text: "Footnote",
              ariaLabel: null,
              id: null,
              className: "footnote",
              rect: { x: 40, y: 420, width: 292, height: 32 }
            },
            elementStack: []
          }
        ];
        fakeState.selection = {
          phase: "locked",
          element: {
            tag: "button",
            selector: "#pricing .cta-primary",
            text: "Start free trial",
            role: "button",
            ariaLabel: "Start free trial",
            bounds: { x: 640, y: 420, width: 180, height: 44 }
          },
          previewUrl: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNDAiIGhlaWdodD0iMTUwIj48cmVjdCB3aWR0aD0iMjQwIiBoZWlnaHQ9IjE1MCIgcng9IjEwIiBmaWxsPSIjMjYyNjI2Ii8+PHJlY3QgeD0iMTYiIHk9IjE4IiB3aWR0aD0iMTIwIiBoZWlnaHQ9IjEwIiByeD0iNSIgZmlsbD0iI2ZhZmFmYSIvPjxyZWN0IHg9IjE2IiB5PSI0MCIgd2lkdGg9IjIwOCIgaGVpZ2h0PSI4IiByeD0iNCIgZmlsbD0iIzRhNGE0YSIvPjxyZWN0IHg9IjE2IiB5PSI1NiIgd2lkdGg9IjE4MCIgaGVpZ2h0PSI4IiByeD0iNCIgZmlsbD0iIzRhNGE0YSIvPjxyZWN0IHg9IjE2IiB5PSI4NCIgd2lkdGg9IjEwMCIgaGVpZ2h0PSIxMiIgcng9IjYiIGZpbGw9IiMzYTVmOGEiLz48cmVjdCB4PSIxNiIgeT0iMTEyIiB3aWR0aD0iMjA4IiBoZWlnaHQ9IjgiIHJ4PSI0IiBmaWxsPSIjNGE0YTRhIi8+PC9zdmc+"
        };
      }
      return { ok: Boolean(session) };
    },
    close_session: (message) => {
      fakeSessions.sessions = fakeSessions.sessions.filter((s) => s.id !== message?.sessionId);
      return { ok: true };
    },
    panel_permissions: () => ({ ok: true, requests: [] }),
    panel_permission_reply: () => ({ ok: true }),
    panel_start_annotation: () => {
      fakeState.selection = { phase: "hover" };
      return { ok: true };
    },
    panel_cancel_selection: () => {
      fakeState.selection = null;
      return { ok: true };
    },
    panel_reselect_element: () => {
      fakeState.selection = { phase: "hover" };
      return { ok: true };
    },
    selection_navigate: () => ({ ok: true, moved: true }),
    panel_submit_annotation: (message) => {
      if (message?.comment) {
        const picked = fakeState.selection?.element || null;
        const bounds = picked?.bounds || picked?.rect || { x: 24, y: 24, width: 180, height: 44 };
        fakeState.queue.push({
          id: `dev-queue-${seq++}`,
          comment: message.comment,
          tag: picked?.tag || "",
          selector: picked?.selector || "",
          element: picked ? {
            selector: picked.selector || "",
            domPath: picked.domPath || "",
            tag: picked.tag || "",
            role: picked.role || "",
            text: picked.text || "",
            ariaLabel: picked.ariaLabel ?? null,
            id: picked.id ?? null,
            className: picked.className || "",
            rect: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }
          } : null,
          elementStack: []
        });
        fakeState.selection = null;
      }
      return { ok: true };
    },
    clear_history: (message) => {
      if (message.doneOnly)
        fakeState.done = [];
      else {
        fakeState.done = fakeState.done.filter((record) => message.attemptId && record.attemptId !== message.attemptId);
        fakeState.history = fakeState.history.filter((record) => message.attemptId && record.attemptId !== message.attemptId);
      }
      return { ok: true };
    },
    clear_queue: (message) => {
      fakeState.queue = message.todoOnly ? fakeState.queue.filter((entry) => entry.waitingToSend) : [];
      return { ok: true };
    },
    remove_queued_annotation: (message) => {
      fakeState.queue = fakeState.queue.filter((entry) => entry.id !== message?.id);
      return { ok: true };
    },
    send_queued_annotations: () => ({ ok: true, sent: fakeState.queue.length, failed: 0 }),
    disconnect_tab: () => {
      fakeState.claim = null;
      fakeState.queue = [];
      fakeState.selection = null;
      return { ok: true };
    },
    get_queue_for_copy: () => ({ ok: true, text: "" })
  };

  if (params.has("activity"))
    responses.connect_tab_to_session({ session: { id: "s1" } });

  const runtime = {
    id: "dev-preview",
    onMessage: {
      addListener: (fn) => listeners.push(fn)
    },
    sendMessage: async (message) => {
      const handler = responses[message?.type];
      const response = handler ? handler(message) : { ok: true };
      if (["connect_tab_to_session", "disconnect_tab", "panel_submit_annotation", "clear_history", "clear_queue", "remove_queued_annotation", "send_queued_annotations", "close_session", "panel_start_annotation", "panel_reselect_element", "panel_cancel_selection"].includes(message?.type))
        setTimeout(() => listeners.forEach((fn) => fn({ type: "panel_state_changed" })), 0);
      return response;
    }
  };

  const windows = {
    getCurrent: async () => ({ id: 1 })
  };

  const tabs = {
    query: async () => [fakeState.tab],
    onActivated: { addListener: () => {} }
  };

  const permissions = {
    contains: async () => true,
    request: async () => true
  };

  const storageLocal = {
    get: async (key) => ({ [key]: window.localStorage.getItem(`dev-${key}`) ?? undefined }),
    set: async (obj) => {
      for (const [key, value] of Object.entries(obj))
        window.localStorage.setItem(`dev-${key}`, String(value));
    }
  };

  window.chrome = { runtime, windows, tabs, permissions, storage: { local: storageLocal } };
})();
