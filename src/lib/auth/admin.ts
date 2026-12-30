import { getViewer, type Viewer } from "./session";
import { isAdminEmail, parseAdminEmails } from "./admin-emails";

export { isAdminEmail, parseAdminEmails };

export function viewerIsAdmin(viewer: Viewer | null): boolean {
  return Boolean(viewer && isAdminEmail(viewer.email));
}

export async function getAdminViewer(): Promise<Viewer | null> {
  const viewer = await getViewer();
  return viewerIsAdmin(viewer) ? viewer : null;
}
