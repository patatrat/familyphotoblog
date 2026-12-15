type Viewer = { id: string; role: string }
type PhotoForAccess = {
  status: string
  event: { status: string; createdBy: string }
}

/** Mirrors the event page: admins see everything; others see VISIBLE photos on published or own events. */
export function canViewPhoto(viewer: Viewer, photo: PhotoForAccess): boolean {
  if (viewer.role === "ADMIN") return true
  if (photo.status !== "VISIBLE") return false
  return photo.event.status === "PUBLISHED" || photo.event.createdBy === viewer.id
}
