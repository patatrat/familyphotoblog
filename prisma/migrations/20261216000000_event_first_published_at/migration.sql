-- When the event was first published, which is when everyone is told about it. Null = never.
ALTER TABLE "Event" ADD COLUMN "firstPublishedAt" TIMESTAMP(3);

-- Existing events: published now, or unpublished again since (people were notified about them)
UPDATE "Event" e
SET "firstPublishedAt" = COALESCE(
  (SELECT MIN(n."createdAt") FROM "Notification" n WHERE n."eventId" = e."id" AND n."type" = 'NEW_EVENT'),
  e."updatedAt"
)
WHERE e."status" = 'PUBLISHED'
   OR EXISTS (SELECT 1 FROM "Notification" n WHERE n."eventId" = e."id" AND n."type" = 'NEW_EVENT');
