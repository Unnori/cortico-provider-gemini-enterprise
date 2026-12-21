type SessionListener = (instanceName: string) => void;

const clearedListeners = new Set<SessionListener>();
const changedListeners = new Set<SessionListener>();

export function emitSessionCleared(instanceName: string): void {
  for (const listener of clearedListeners) listener(instanceName);
}

export function onSessionCleared(listener: SessionListener): { dispose(): void } {
  clearedListeners.add(listener);
  return {
    dispose() {
      clearedListeners.delete(listener);
    },
  };
}

export function emitEntryChanged(instanceName: string): void {
  for (const listener of changedListeners) listener(instanceName);
}

export function onEntryChanged(listener: SessionListener): { dispose(): void } {
  changedListeners.add(listener);
  return {
    dispose() {
      changedListeners.delete(listener);
    },
  };
}
