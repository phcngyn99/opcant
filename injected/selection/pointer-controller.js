"use strict";

function createSelectionPointerController({
  surface,
  isAlive,
  isSaving,
  isFree,
  getLockedRect,
  setLockedRect,
  getMention,
  elementAt,
  previewMention,
  describeElement,
  lock,
  insertMention,
  highlight,
  placeComposer,
  getPick,
  requestPick,
  trackPick,
  cleanup,
  viewport
}) {
  let pointer = null;

  function rectangleBetween(corner, point) {
    return {
      x: Math.min(corner.x, point.x),
      y: Math.min(corner.y, point.y),
      width: Math.abs(point.x - corner.x),
      height: Math.abs(point.y - corner.y)
    };
  }

  function eventPoint(event) {
    const bounds = viewport();
    return {
      x: Math.max(0, Math.min(bounds.width, Math.round(event.clientX))),
      y: Math.max(0, Math.min(bounds.height, Math.round(event.clientY)))
    };
  }

  function draggedRect(event) {
    const point = eventPoint(event);
    const lockedRect = getLockedRect();
    if (!pointer.moving)
      return rectangleBetween(pointer, point);
    return {
      ...lockedRect,
      x: Math.max(0, Math.min(viewport().width - lockedRect.width, lockedRect.x + point.x - pointer.x)),
      y: Math.max(0, Math.min(viewport().height - lockedRect.height, lockedRect.y + point.y - pointer.y))
    };
  }

  function movedFromPress(event) {
    return Math.max(Math.abs(event.clientX - pointer.x), Math.abs(event.clientY - pointer.y)) >= 5;
  }

  function reset() {
    pointer = null;
    highlight(getLockedRect());
  }

  function onPointerDown(event) {
    if (!isAlive()) {
      cleanup();
      return;
    }
    if (isSaving() || !event.isPrimary || event.button !== 0)
      return;
    const point = eventPoint(event);
    const lockedRect = getLockedRect();
    const moving = lockedRect && isFree() && point.x >= lockedRect.x && point.y >= lockedRect.y
      && point.x < lockedRect.x + lockedRect.width && point.y < lockedRect.y + lockedRect.height;
    if (lockedRect && !moving && !getMention())
      return;
    event.preventDefault();
    pointer = { id: event.pointerId, ...point, moving };
    surface.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event) {
    if (!isAlive()) {
      cleanup();
      return;
    }
    if (!event.isPrimary)
      return;
    if (pointer) {
      if (pointer.id !== event.pointerId)
        return;
      pointer.moved ||= movedFromPress(event);
      if (isFree() && pointer.moved)
        highlight(draggedRect(event));
      return;
    }
    const mention = getMention();
    if (mention)
      previewMention(elementAt(event, !mention.page));
    else if (!getLockedRect() && !isFree())
      highlight(elementAt(event)?.getBoundingClientRect());
  }

  function onPointerUp(event) {
    if (pointer?.id !== event.pointerId)
      return;
    if (!isAlive()) {
      reset();
      cleanup();
      return;
    }
    const moved = pointer.moved || movedFromPress(event);
    const moving = pointer.moving;
    const rect = isFree() ? draggedRect(event) : null;
    reset();
    const mention = getMention();
    if (mention) {
      const element = !moved && elementAt(event, !mention.page);
      if (element)
        insertMention(element);
      return;
    }
    if (isFree()) {
      if (!moved || rect.width < 4 || rect.height < 4)
        return;
      if (moving) {
        setLockedRect(rect);
        highlight(rect);
        placeComposer();
        trackPick(Promise.resolve(getPick()).then((result) => (
          result?.ok ? requestPick({ tag: "region", rect }, true) : result
        )));
      } else {
        lock({ tag: "region", rect });
      }
      return;
    }
    if (!moved) {
      const element = elementAt(event);
      if (element)
        lock(describeElement(element), element);
    }
  }

  function onLostPointerCapture() {
    if (pointer)
      reset();
  }

  function onPointerLeave() {
    if (!pointer)
      highlight(getLockedRect());
  }

  function onWheel(event) {
    if (getLockedRect() || pointer)
      event.preventDefault();
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  function mount() {
    surface.addEventListener("pointerdown", onPointerDown);
    surface.addEventListener("pointermove", onPointerMove);
    surface.addEventListener("pointerup", onPointerUp);
    surface.addEventListener("lostpointercapture", onLostPointerCapture);
    surface.addEventListener("pointerleave", onPointerLeave);
    surface.addEventListener("wheel", onWheel, { passive: false });
    surface.addEventListener("contextmenu", onContextMenu);
  }

  function unmount() {
    surface.removeEventListener("pointerdown", onPointerDown);
    surface.removeEventListener("pointermove", onPointerMove);
    surface.removeEventListener("pointerup", onPointerUp);
    surface.removeEventListener("lostpointercapture", onLostPointerCapture);
    surface.removeEventListener("pointerleave", onPointerLeave);
    surface.removeEventListener("wheel", onWheel);
    surface.removeEventListener("contextmenu", onContextMenu);
    pointer = null;
  }

  return {
    mount,
    unmount,
    reset,
    isActive: () => pointer !== null,
    isMoving: () => pointer?.moving === true
  };
}

globalThis.__opc_createSelectionPointerController = createSelectionPointerController;
