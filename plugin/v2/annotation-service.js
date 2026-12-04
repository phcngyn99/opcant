export function createAnnotationService({
  sessionApi,
  refreshSession,
  promptText,
  buildFiles,
  activityFor,
  setActivity,
  setLastAnnotation,
  now = () => new Date().toISOString()
}) {
  async function submitAnnotation(sessionID, annotation) {
    if (typeof sessionID !== "string" || !sessionID || sessionID.startsWith("plugin:v2:"))
      throw new Error("Choose an OpenCode session before sending an annotation");
    await refreshSession(sessionID);
    const text = promptText(annotation);
    const files = await buildFiles(annotation);
    setLastAnnotation({ ok: null, sessionId: sessionID, phase: "received", time: now() });
    const previous = activityFor(sessionID);
    if (!previous || previous.state !== "working") setActivity(sessionID, "queued");
    await sessionApi.prompt({ sessionID, text, files, delivery: "queue" });
    setLastAnnotation({ ok: true, sessionId: sessionID, time: now() });
  }

  return { submitAnnotation };
}
