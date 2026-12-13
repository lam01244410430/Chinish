CREATE TABLE "dictionary_override" (
    "entity" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "deleted" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "dictionary_override_pkey" PRIMARY KEY ("entity", "key")
);
