-- AlterTable
ALTER TABLE "CandidateProfile" DROP COLUMN "pastCompanies",
ADD COLUMN     "education" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "experience" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "projects" JSONB NOT NULL DEFAULT '[]';

