import { redirect } from "next/navigation";
import { buildRedirectTarget, type SearchParamsRecord } from "@/lib/redirect-query";

export default async function JournalTemplatesPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParamsRecord>;
}) {
  const params = searchParams ? await searchParams : undefined;
  redirect(buildRedirectTarget("/settings", params));
}
