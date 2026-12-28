import Dashboard from "./dashboard";
import { overviewId } from "./project";
import { LinkAccess } from "./pocket";

type Props = {
  owner: string;
  repo: string;
  branch: string;
  page: string;
  accountId: string;
  canManage: boolean;
};
export default function Overview({ owner, repo, branch, page, accountId, canManage }: Props) {
  if (
    !canManage ||
    owner !== "uvu1" ||
    repo !== "articles" ||
    branch !== "drafts" ||
    page !== overviewId
  )
    return null;
  return (
    <>
      <Dashboard accountId={accountId} />
      <LinkAccess accountId={accountId} />
    </>
  );
}
