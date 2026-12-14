import { ui } from "@/lib/ui";

const block = "rounded-md bg-surface-sunken motion-safe:animate-pulse";

/**
 * While the next page loads, inside the frame: the tabs and menus stay, and
 * only the middle shows the shape of a page (a title and a few cards).
 */
export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6" role="status" aria-busy="true">
      <div className={`${block} h-7 w-1/2`} />
      <div className={`${block} h-3 w-3/4`} />
      {[0, 1, 2].map((i) => (
        <div key={i} className={ui.card + " flex gap-3 p-4"}>
          <div className={`${block} h-16 w-16 shrink-0 rounded-xl`} />
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <div className={`${block} h-3 w-2/5`} />
            <div className={`${block} h-3 w-4/5`} />
            <div className={`${block} h-3 w-3/5`} />
          </div>
        </div>
      ))}
    </div>
  );
}
