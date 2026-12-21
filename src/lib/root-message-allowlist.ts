export const ROOT_MESSAGE_EXCLUDED_NAMESPACES = ["admin"] as const;

const excludedNamespaces = new Set<string>(ROOT_MESSAGE_EXCLUDED_NAMESPACES);

export function rootClientMessages(messages: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(messages).filter(([namespace]) => !excludedNamespaces.has(namespace)));
}
