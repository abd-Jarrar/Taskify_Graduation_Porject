-- Two new notification types: an assigned issue is due tomorrow, or its due date has passed.
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('MEMBER_ADDED', 'ISSUE_ASSIGNED', 'ISSUE_STATUS_CHANGED', 'COMMENT_ADDED', 'COMMENT_MENTION',
                  'ISSUE_DUE_TOMORROW', 'ISSUE_OVERDUE'));
