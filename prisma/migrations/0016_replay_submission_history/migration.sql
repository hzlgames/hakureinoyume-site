-- Existing submitting IDs remain uncertain; never convert them to unsubmitted.
ALTER TABLE "ZjuReplayTranscriptChunk"
ADD COLUMN "submissionHistory" JSONB NOT NULL DEFAULT '[]';
