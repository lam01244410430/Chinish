import { redirect } from "next/navigation";
import { GroupLobby } from "@/components/group-lobby";
import { requireUserPage } from "@/lib/session";
import { getMyGroup, listLobby } from "@/server/groups/access";

export default async function GroupsPage() {
  const userId = await requireUserPage("/groups");
  const group = await getMyGroup(userId);
  if (group) redirect(`/groups/${group.id}`);
  const lobby = await listLobby();
  return <GroupLobby initialLobby={lobby} />;
}
