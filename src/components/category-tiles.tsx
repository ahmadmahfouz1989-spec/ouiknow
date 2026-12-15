import { Link } from "@/i18n/navigation";
import { categoryTagline, type Category } from "@/lib/categories";
import CategoryIcon from "@/components/category-icon";
import { ChevronIcon, DotsIcon } from "@/components/home-icons";
import { LOOK, type Look } from "@/components/category-look";
import TwoLanguages from "@/components/two-languages";

export { LOOK };

const OTHER: Look = { Icon: DotsIcon, card: "bg-sky-soft/70", circle: "bg-sky-soft text-sky-ink" };

// A service's name in both languages (the app's on top); other tiles have one title.
type Title = string | { en: string; ar: string; locale: string };

function TileTitle({ title, className, otherClassName }: { title: Title; className: string; otherClassName: string }) {
  if (typeof title === "string") return <span className={className}>{title}</span>;
  return <TwoLanguages en={title.en} ar={title.ar} locale={title.locale} mainClassName={className} otherClassName={otherClassName} />;
}

function Tile({ href, look, title, note, mine, compact }: { href?: string; look: Look; title: Title; note: string; mine?: boolean; compact?: boolean }) {
  // Home: icon and name only, centred -- calmer than a grid of cut-off descriptions.
  if (compact && href) {
    return (
      <Link href={href} className={`flex flex-col items-center justify-center gap-2 rounded-2xl px-2 py-4 text-center transition active:scale-[0.97] ${look.card}`}>
        <span className={`flex h-12 w-12 items-center justify-center rounded-full ${look.circle}`}>
          <look.Icon className="h-6 w-6" />
        </span>
        <TileTitle title={title} className="font-display text-[13px] font-bold leading-tight text-ink text-center!" otherClassName="mt-0.5 text-[11px] leading-tight text-ink/60 text-center!" />
        {mine && <span className="-mt-1 text-[11px] font-semibold text-secondary">✓</span>}
      </Link>
    );
  }
  const body = (
    <>
      <span className={`flex h-11 w-11 items-center justify-center rounded-full ${look.circle}`}>
        <look.Icon className="h-6 w-6" />
      </span>
      <TileTitle title={title} className="font-display text-sm font-bold leading-tight text-ink" otherClassName="mt-0.5 text-[11px] leading-tight text-ink/60" />
      <span className="flex items-end justify-between gap-1">
        <span className={`text-[11px] leading-snug ${mine ? "line-clamp-3 font-semibold text-ink" : "line-clamp-2 text-muted"}`}>{mine && "✓ "}{note}</span>
        {href && <ChevronIcon className="h-4 w-4 shrink-0 text-muted" />}
      </span>
    </>
  );
  return href ? (
    <Link href={href} className={`flex flex-col gap-2 rounded-2xl p-3 transition active:scale-[0.98] ${look.card}`}>
      {body}
    </Link>
  ) : (
    <div className={`flex flex-col gap-2 rounded-2xl bg-surface-sunken p-3 opacity-70`}>{body}</div>
  );
}

/**
 * The services as coloured tiles, three to a row -- the same on Home and
 * on the services page. Live services link in; with `comingSoon`, the
 * rest show greyed out with that label, and with `more`, a last tile
 * leads to the full list instead.
 */
export default function CategoryTiles({
  categories,
  locale,
  comingSoon,
  more,
  mine,
  compact = false,
}: {
  /** Home: icon and name only. */
  compact?: boolean;
  categories: Category[];
  locale: string;
  comingSoon?: string;
  more?: { title: string; note: string };
  // The services you're already in, by slug, with the side you're on.
  mine?: Record<string, string>;
}) {
  const live = categories.filter((c) => c.status === "live" && c.href);
  const soon = comingSoon ? categories.filter((c) => !(c.status === "live" && c.href)) : [];
  return (
    <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
      {live.map((c) => (
        <Tile key={c.id} href={c.href!} look={LOOK[c.slug] ?? OTHER} title={{ en: c.name_en, ar: c.name_ar, locale }} note={mine?.[c.slug] ?? categoryTagline(c, locale)} mine={!!mine?.[c.slug]} compact={compact} />
      ))}
      {soon.map((c) => (
        <Tile
          key={c.id}
          look={{ ...OTHER, Icon: ({ className }) => <CategoryIcon name={c.icon} className={className} /> }}
          title={{ en: c.name_en, ar: c.name_ar, locale }}
          note={comingSoon!}
        />
      ))}
      {more && <Tile href="/categories" look={OTHER} title={more.title} note={more.note} compact={compact} />}
    </div>
  );
}
