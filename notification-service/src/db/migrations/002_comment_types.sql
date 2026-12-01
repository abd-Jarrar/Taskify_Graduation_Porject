-- Two new notification types for comments and @mentions.
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('MEMBER_ADDED', 'ISSUE_ASSIGNED', 'ISSUE_STATUS_CHANGED', 'COMMENT_ADDED', 'COMMENT_MENTION'));
