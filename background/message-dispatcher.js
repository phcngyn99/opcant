"use strict";

function createMessageDispatcher(handlerGroups, fallback) {
  const handlers = Object.create(null);
  for (const group of handlerGroups) {
    for (const [type, handler] of Object.entries(group || {})) {
      if (Object.hasOwn(handlers, type))
        throw new Error(`Message handler already registered: ${type}`);
      if (typeof handler !== "function")
        throw new TypeError(`Message handler must be a function: ${type}`);
      handlers[type] = handler;
    }
  }
  return Object.freeze({
    types: Object.freeze(Object.keys(handlers)),
    async dispatch(message, ...args) {
      const handler = handlers[message?.type] || fallback;
      return await handler(message, ...args);
    }
  });
}
