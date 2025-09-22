-- AlterTable
ALTER TABLE "Story" ADD COLUMN     "prompt_id" INTEGER;

-- AddForeignKey
ALTER TABLE "Story" ADD CONSTRAINT "Story_prompt_id_fkey" FOREIGN KEY ("prompt_id") REFERENCES "prompt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
