import Link from "next/link";

export default function DeviceNotFound() {
  return (
    <section className="rounded-3xl border border-[#deded3] bg-[#fffef8] p-6">
      <h1 className="text-xl font-semibold text-[#20251e]">Device not found</h1>
      <Link
        className="mt-4 inline-flex rounded-full px-4 py-2 text-sm text-[#71875d] transition hover:bg-[#e9eee3] focus-visible:outline-2 focus-visible:outline-[#71875d]"
        href="/dashboard/devices"
      >
        Back to devices
      </Link>
    </section>
  );
}
