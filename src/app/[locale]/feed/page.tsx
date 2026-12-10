import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { HomeSkeleton } from "@/components/skeletons";
import { currentUser } from "@/lib/supabase/server";
import AppShell from "@/components/app-shell";
import Discover from "@/components/discover/discover";
import FeedClient from "./feed-client";
import { categoryName, getCategories } from "@/lib/categories";

// Home: finding a service first (Discover), then the shared timeline,
// open to any authenticated account regardless of category or role.
export default async function FeedPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ post?: string; reply?: string; compose?: string }>;
}) {
  const { locale } = await params;
  const { post, reply, compose } = await searchParams;
  const [user, categories] = await Promise.all([currentUser(), getCategories()]);

  if (!user) {
    redirect({ href: "/login", locale });
  }

  return (
    <AppShell active="feed">
      <FeedClient
        targetPostId={post ?? null}
        targetReplyId={reply ?? null}
        compose={!!compose}
        intro={
          // The frame and the posts don't wait for Home's top: it streams in.
          <Suspense fallback={<HomeSkeleton label={(await getTranslations("Feed"))("loading")} />}>
            <Discover />
          </Suspense>
        }
        categories={categories.filter((c) => c.status === "live").map((c) => ({ slug: c.slug, name: categoryName(c, locale) }))}
      />
    </AppShell>
  );
}
