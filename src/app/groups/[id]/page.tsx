import { notFound } from "next/navigation";
import { GroupRoom } from "@/components/group-room";
import { requireUserPage } from "@/lib/session";
import { ApiError } from "@/server/errors";
import { getGroup } from "@/server/groups/access";
import { getWeeklyProgress } from "@/server/group-goals";
import { utcWeekStart } from "@/server/groups/week";

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = await requireUserPage(`/groups/${id}`);
  let room;
  try {
    room = await getGroup(userId, id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  if (!("members" in room)) {
    return <GroupRoom room={room} viewerId={userId} progress={{ goal: null, total: 0, members: [], ranks: {} }} />;
  }

  const progress = await getWeeklyProgress(id, utcWeekStart(new Date()));
  return <GroupRoom room={room} viewerId={userId} progress={progress} />;
}
