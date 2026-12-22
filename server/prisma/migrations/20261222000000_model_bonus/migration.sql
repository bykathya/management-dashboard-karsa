-- Model bonus per studio (22 Des 2026): NULL = cara lama (admin + artist), 'PRODUCER' = admin + producer dengan target studio.
ALTER TABLE "Studio" ADD COLUMN "modelBonus" TEXT;
