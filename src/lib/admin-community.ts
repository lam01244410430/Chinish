export const queueStatuses = ["PENDING", "APPROVED", "REJECTED", "HIDDEN"] as const;
export const queueKinds = ["COMMENT", "MEANING", "EXAMPLE", "HANVIET"] as const;
export type QueueStatus = (typeof queueStatuses)[number];
export type QueueDecision = "APPROVED" | "REJECTED" | "HIDDEN" | "PENDING";
export const queueDecisions = {
  PENDING: ["APPROVED", "REJECTED"],
  APPROVED: ["HIDDEN"],
  REJECTED: ["PENDING"],
  HIDDEN: ["APPROVED"],
} as const satisfies Record<QueueStatus, readonly QueueDecision[]>;
