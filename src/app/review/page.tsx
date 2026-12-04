import { ReviewSession } from "@/components/review-session";
import { requireUserPage } from "@/lib/session";

export default async function ReviewPage() {
  await requireUserPage("/review");
  return <ReviewSession />;
}
