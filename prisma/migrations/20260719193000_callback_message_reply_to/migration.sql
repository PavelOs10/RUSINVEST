-- Reply-to for support chat messages
ALTER TABLE "callback_messages" ADD COLUMN IF NOT EXISTS "reply_to_message_id" TEXT;

DO $$ BEGIN
  ALTER TABLE "callback_messages" ADD CONSTRAINT "callback_messages_reply_to_message_id_fkey"
    FOREIGN KEY ("reply_to_message_id") REFERENCES "callback_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
