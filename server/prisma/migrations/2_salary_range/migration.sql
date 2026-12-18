-- CreateEnum
CREATE TYPE "SalaryUnit" AS ENUM ('LPA', 'YEARLY', 'MONTHLY');

-- AlterTable
ALTER TABLE "Job" ADD COLUMN "salaryMin" DOUBLE PRECISION,
ADD COLUMN "salaryMax" DOUBLE PRECISION,
ADD COLUMN "salaryUnit" "SalaryUnit" NOT NULL DEFAULT 'LPA';

-- keep old "8-12 LPA" style text as numbers; anything else was free text and is dropped
UPDATE "Job" SET "salaryMin" = (t.m)[1]::double precision, "salaryMax" = (t.m)[2]::double precision
FROM (SELECT id, regexp_match("salary", '^\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*LPA\s*$', 'i') AS m FROM "Job") t
WHERE "Job".id = t.id AND t.m IS NOT NULL;

ALTER TABLE "Job" DROP COLUMN "salary";
