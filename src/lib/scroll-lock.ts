const activeScrollLocks = new Set<string>();

function syncDocumentScrollLock() {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  const body = document.body;
  if (activeScrollLocks.size > 0) {
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
  } else {
    html.style.overflow = '';
    body.style.overflow = '';
  }
}

export function acquireScrollLock(key: string): void {
  activeScrollLocks.add(key);
  syncDocumentScrollLock();
}

export function releaseScrollLock(key: string): void {
  activeScrollLocks.delete(key);
  syncDocumentScrollLock();
}

export function resetAllScrollLocks(): void {
  activeScrollLocks.clear();
  syncDocumentScrollLock();
}
