type PreviewFlag = "enabled" | "connected";

export function previewSourceCookie(sourceId: string, kind: PreviewFlag) {
  return `trendrail-preview-${kind}-${sourceId}`;
}

export function setPreviewSourceFlag(sourceId: string, kind: PreviewFlag, value: boolean) {
  // biome-ignore lint/suspicious/noDocumentCookie: SSR reads this fixture-only session cookie on the next navigation.
  document.cookie = `${previewSourceCookie(sourceId, kind)}=${value ? "1" : "0"}; Path=/; SameSite=Lax`;
}
