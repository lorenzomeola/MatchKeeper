import Link from "next/link";
import { PageHeader } from "@/components/app/page-header";

export default function AdminNotFound() {
  return (
    <>
      <PageHeader eyebrow="Admin" title="Not found" description="This record does not exist or the link is old." />
      <Link href="/admin" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-strong underline underline-offset-4">
        Back to the admin overview
      </Link>
    </>
  );
}
