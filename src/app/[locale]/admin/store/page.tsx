"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link } from "@/i18n/navigation";
import AdminPageHeader from "@/components/admin/admin-page-header";
import LocationPicker from "@/components/onboarding/location-picker";
import { usd } from "@/components/store/money";
import { getJson, request } from "@/lib/request";
import { shrinkImage } from "@/lib/shrink-image";
import { ui } from "@/lib/ui";

type Item = { name_en: string; name_ar: string; quantity: number; unit_price_usd: number };
type Order = {
  id: string;
  number: number;
  status: string;
  total_usd: number;
  delivery_fee_usd: number;
  contact_name: string;
  contact_phone: string;
  dropoff_address: string;
  note: string | null;
  created_at: string;
  errand_order_id: string | null;
  store_order_items: Item[];
  errand_orders: { status: string; number: number | null } | null;
};
type Product = {
  id: string;
  section_id: string | null;
  name_en: string;
  name_ar: string;
  description_en: string | null;
  description_ar: string | null;
  price_usd: number;
  compare_at_usd: number | null;
  photo_urls: string[];
  stock: number | null;
  status: "draft" | "live" | "hidden";
  sort_order: number;
};
type Section = { id: string; name_en: string; name_ar: string };
type Settings = {
  open: boolean;
  delivery_fee_usd: number;
  free_delivery_over_usd: number | null;
  rider_fee_usd: number;
  pickup_district_id: string | null;
  pickup_area_id: string | null;
  pickup_address: string | null;
  pickup_contact_phone: string | null;
};
type Data = { orders: Order[]; products: Product[]; sections: Section[]; settings: Settings };

const small = " px-4! py-1.5! text-sm";

/** Admin → Store: orders to prepare and send, the products, and the store's settings. */
export default function AdminStorePage() {
  const t = useTranslations("AdminStore");
  const [tab, setTab] = useState<"orders" | "products" | "settings">("orders");
  const [data, setData] = useState<Data | null>(null);
  const load = useCallback(() => {
    getJson<Data>("/api/admin/store").then((d) => d && setData(d));
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [load]);

  return (
    <>
      <AdminPageHeader title={t("title")} description={t("description")} />
      <div className="mb-5 flex gap-2">
        {(["orders", "products", "settings"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k} className={ui.pill(tab === k)}>
            {t(`tab_${k}`)}
          </button>
        ))}
      </div>
      {!data ? null : tab === "orders" ? <Orders orders={data.orders} reload={load} /> : tab === "products" ? <Products data={data} reload={load} /> : <SettingsForm settings={data.settings} reload={load} />}
    </>
  );
}

function Orders({ orders, reload }: { orders: Order[]; reload: () => void }) {
  const t = useTranslations("AdminStore");
  const tStore = useTranslations("Store");
  const locale = useLocale();
  const format = useFormatter();
  const focus = useSearchParams().get("order");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"open" | "all">("open");

  async function act(id: string, action: string) {
    setBusy(id);
    setError(null);
    const res = await request(`/api/admin/store/orders/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
    setBusy(null);
    if (!res?.ok) {
      const body = await res?.json().catch(() => null);
      setError(body?.code === "no_pickup" ? t("errorNoPickup") : (body?.error ?? t("error")));
    }
    reload();
  }

  const shown = orders.filter((o) => filter === "all" || ["placed", "confirmed", "dispatched"].includes(o.status));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        {(["open", "all"] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f} className={ui.pill(filter === f) + " text-xs"}>
            {t(`orders_${f}`)}
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {shown.length === 0 && <p className="text-sm text-muted">{t("noOrders")}</p>}
      {shown.map((o) => {
        const delivery = o.errand_orders?.status ?? null;
        return (
          <article key={o.id} className={ui.card + ` flex flex-col gap-2 p-4 ${focus === o.id ? "ring-2 ring-primary" : ""}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">
                {tStore("orderNumber", { number: o.number })} · {usd(Number(o.total_usd), locale)}
              </h3>
              <span className="text-xs text-muted">
                {format.dateTime(new Date(o.created_at), { dateStyle: "medium", timeStyle: "short" })} · {tStore(`status_${o.status}`)}
                {delivery && ` · ${t("delivery", { status: delivery })}`}
              </span>
            </div>
            <ul className="text-sm">
              {o.store_order_items.map((i, n) => (
                <li key={n}>
                  {i.quantity} × {locale === "ar" ? i.name_ar : i.name_en}
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted" dir="auto">
              {o.contact_name} · <span dir="ltr">{o.contact_phone}</span> · {o.dropoff_address}
              {o.note && ` · ${o.note}`}
            </p>
            <div className="flex flex-wrap gap-2">
              {o.status === "placed" && (
                <button type="button" disabled={busy === o.id} onClick={() => act(o.id, "confirm")} className={ui.buttonPrimary + small}>
                  {t("confirm")}
                </button>
              )}
              {o.status === "confirmed" && (
                <button type="button" disabled={busy === o.id} onClick={() => act(o.id, "dispatch")} className={ui.buttonPrimary + small}>
                  {t("dispatch")}
                </button>
              )}
              {(o.status === "confirmed" || o.status === "dispatched") && (
                <button type="button" disabled={busy === o.id} onClick={() => act(o.id, "delivered")} className={ui.buttonSecondary + small}>
                  {t("markDelivered")}
                </button>
              )}
              {o.errand_order_id && (
                <Link href={`/admin/orders?open=${o.errand_order_id}`} className={ui.buttonSecondary + small}>
                  {t("viewDelivery")}
                </Link>
              )}
              {(o.status === "placed" || o.status === "confirmed") && (
                <button type="button" disabled={busy === o.id} onClick={() => act(o.id, "cancel")} className="rounded-full px-4 py-1.5 text-sm font-medium text-danger hover:bg-danger/10">
                  {t("cancel")}
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

const emptyProduct = (): Omit<Product, "id"> => ({
  section_id: null,
  name_en: "",
  name_ar: "",
  description_en: "",
  description_ar: "",
  price_usd: 0,
  compare_at_usd: null,
  photo_urls: [],
  stock: null,
  status: "draft",
  sort_order: 0,
});

function Products({ data, reload }: { data: Data; reload: () => void }) {
  const t = useTranslations("AdminStore");
  const locale = useLocale();
  const [editing, setEditing] = useState<(Omit<Product, "id"> & { id?: string }) | null>(null);
  const [sectionEn, setSectionEn] = useState("");
  const [sectionAr, setSectionAr] = useState("");

  async function addSection() {
    const res = await request("/api/admin/store/sections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nameEn: sectionEn, nameAr: sectionAr }) });
    if (res?.ok) {
      setSectionEn("");
      setSectionAr("");
      reload();
    }
  }

  if (editing) return <ProductEditor product={editing} sections={data.sections} onDone={() => (setEditing(null), reload())} />;
  return (
    <div className="flex flex-col gap-4">
      <button type="button" onClick={() => setEditing(emptyProduct())} className={ui.buttonPrimary + " self-start"}>
        {t("addProduct")}
      </button>
      {data.products.length === 0 && <p className="text-sm text-muted">{t("noProducts")}</p>}
      <ul className={ui.card + " flex flex-col divide-y divide-border"}>
        {data.products.map((p) => (
          <li key={p.id} className="flex items-center gap-3 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.photo_urls[0] ? <img src={p.photo_urls[0]} alt="" className="size-12 rounded-lg object-cover" /> : <span className="size-12 rounded-lg bg-surface-sunken" />}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{locale === "ar" ? p.name_ar : p.name_en}</p>
              <p className="text-xs text-muted">
                {usd(Number(p.price_usd), locale)} · {p.stock === null ? t("stockUnlimited") : t("stockLeft", { count: p.stock })} · {t(`status_${p.status}`)}
              </p>
            </div>
            <button type="button" onClick={() => setEditing({ ...p, price_usd: Number(p.price_usd), compare_at_usd: p.compare_at_usd === null ? null : Number(p.compare_at_usd) })} className={ui.buttonSecondary + small}>
              {t("edit")}
            </button>
          </li>
        ))}
      </ul>
      <div className={ui.card + " flex flex-col gap-2 p-4"}>
        <p className={ui.label}>{t("sections")}</p>
        <p className="text-sm text-muted">{data.sections.map((s) => (locale === "ar" ? s.name_ar : s.name_en)).join(" · ") || t("noSections")}</p>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input dir="ltr" className={ui.input} value={sectionEn} onChange={(e) => setSectionEn(e.target.value)} placeholder={t("nameEn")} />
          <input dir="rtl" className={ui.input} value={sectionAr} onChange={(e) => setSectionAr(e.target.value)} placeholder={t("nameAr")} />
          <button type="button" disabled={sectionEn.trim().length < 2 || sectionAr.trim().length < 2} onClick={addSection} className={ui.buttonSecondary + small}>
            {t("addSection")}
          </button>
        </div>
      </div>
    </div>
  );
}

function ProductEditor({ product, sections, onDone }: { product: Omit<Product, "id"> & { id?: string }; sections: Section[]; onDone: () => void }) {
  const t = useTranslations("AdminStore");
  const [p, setP] = useState(product);
  const [price, setPrice] = useState(product.price_usd ? String(product.price_usd) : "");
  const [compare, setCompare] = useState(product.compare_at_usd ? String(product.compare_at_usd) : "");
  const [stock, setStock] = useState(product.stock === null ? "" : String(product.stock));
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const set = <K extends keyof typeof p>(k: K, v: (typeof p)[K]) => setP((x) => ({ ...x, [k]: v }));

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    for (const f of [...files].slice(0, 8 - p.photo_urls.length)) {
      const form = new FormData();
      form.append("file", await shrinkImage(f, 1600));
      const res = await request("/api/account/photo", { method: "POST", body: form });
      const body = await res?.json().catch(() => null);
      if (res?.ok && body?.url) setP((x) => ({ ...x, photo_urls: [...x.photo_urls, body.url] }));
      else setError(t("photoFailed"));
    }
    setUploading(false);
  }

  async function save() {
    setSaving(true);
    setError(null);
    const body = {
      sectionId: p.section_id,
      nameEn: p.name_en,
      nameAr: p.name_ar,
      descriptionEn: p.description_en || null,
      descriptionAr: p.description_ar || null,
      priceUsd: Number(price),
      compareAtUsd: compare ? Number(compare) : null,
      photoUrls: p.photo_urls,
      stock: stock === "" ? null : Math.max(0, Math.floor(Number(stock))),
      status: p.status,
      sortOrder: p.sort_order,
    };
    const res = await request(p.id ? `/api/admin/store/products/${p.id}` : "/api/admin/store/products", {
      method: p.id ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);
    if (!res?.ok) {
      const b = await res?.json().catch(() => null);
      setError(b?.error ?? t("error"));
      return;
    }
    onDone();
  }

  return (
    <div className={ui.card + " flex flex-col gap-3 p-5"}>
      <div className="grid gap-3 sm:grid-cols-2">
        <input dir="ltr" maxLength={120} className={ui.input} value={p.name_en} onChange={(e) => set("name_en", e.target.value)} placeholder={t("nameEn")} />
        <input dir="rtl" maxLength={120} className={ui.input} value={p.name_ar} onChange={(e) => set("name_ar", e.target.value)} placeholder={t("nameAr")} />
        <textarea dir="ltr" rows={3} maxLength={2000} className={ui.input} value={p.description_en ?? ""} onChange={(e) => set("description_en", e.target.value)} placeholder={t("descriptionEn")} />
        <textarea dir="rtl" rows={3} maxLength={2000} className={ui.input} value={p.description_ar ?? ""} onChange={(e) => set("description_ar", e.target.value)} placeholder={t("descriptionAr")} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className={ui.label}>{t("price")}</span>
          <input type="number" inputMode="decimal" min={0} step="0.01" className={ui.input} value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={ui.label}>{t("compareAt")}</span>
          <input type="number" inputMode="decimal" min={0} step="0.01" className={ui.input} value={compare} onChange={(e) => setCompare(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={ui.label}>{t("stock")}</span>
          <input type="number" inputMode="numeric" min={0} className={ui.input} value={stock} onChange={(e) => setStock(e.target.value)} placeholder={t("stockUnlimited")} />
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className={ui.label}>{t("section")}</span>
          <select className={ui.input} value={p.section_id ?? ""} onChange={(e) => set("section_id", e.target.value || null)}>
            <option value="">—</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name_en} · {s.name_ar}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className={ui.label}>{t("statusLabel")}</span>
          <select className={ui.input} value={p.status} onChange={(e) => set("status", e.target.value as Product["status"])}>
            {(["draft", "live", "hidden"] as const).map((s) => (
              <option key={s} value={s}>
                {t(`status_${s}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        {p.photo_urls.map((url) => (
          <div key={url} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" className="size-20 rounded-lg object-cover" />
            <button type="button" onClick={() => set("photo_urls", p.photo_urls.filter((u) => u !== url))} className="absolute -end-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-ink text-xs text-surface" aria-label={t("removePhoto")}>
              ×
            </button>
          </div>
        ))}
        {p.photo_urls.length < 8 && (
          <button type="button" disabled={uploading} onClick={() => file.current?.click()} className="grid size-20 place-items-center rounded-lg border border-dashed border-border text-sm text-muted">
            {uploading ? "…" : t("addPhoto")}
          </button>
        )}
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => addPhotos(e.target.files)} />
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={saving || uploading} onClick={save} className={ui.buttonPrimary}>
          {saving ? t("saving") : t("save")}
        </button>
        <button type="button" onClick={onDone} className={ui.buttonSecondary}>
          {t("back")}
        </button>
      </div>
    </div>
  );
}

function SettingsForm({ settings, reload }: { settings: Settings; reload: () => void }) {
  const t = useTranslations("AdminStore");
  const [open, setOpen] = useState(settings.open);
  const [fee, setFee] = useState(String(settings.delivery_fee_usd));
  const [freeOver, setFreeOver] = useState(settings.free_delivery_over_usd === null ? "" : String(settings.free_delivery_over_usd));
  const [riderFee, setRiderFee] = useState(String(settings.rider_fee_usd));
  const [governorateId, setGovernorateId] = useState<string | null>(null);
  const [districtId, setDistrictId] = useState(settings.pickup_district_id);
  const [areaId, setAreaId] = useState(settings.pickup_area_id);
  const [address, setAddress] = useState(settings.pickup_address ?? "");
  const [phone, setPhone] = useState(settings.pickup_contact_phone ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setState("saving");
    setError(null);
    const res = await request("/api/admin/store", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        open,
        deliveryFeeUsd: Number(fee) || 0,
        freeDeliveryOverUsd: freeOver === "" ? null : Number(freeOver),
        riderFeeUsd: Number(riderFee) || 0,
        pickupDistrictId: districtId,
        pickupAreaId: areaId,
        pickupAddress: address || null,
        pickupContactPhone: phone || null,
      }),
    });
    if (!res?.ok) {
      const b = await res?.json().catch(() => null);
      setError(b?.error ?? t("error"));
      setState("idle");
      return;
    }
    setState("saved");
    reload();
  }

  return (
    <div className={ui.card + " flex max-w-xl flex-col gap-4 p-5"}>
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} className="accent-primary" />
        {t("open")}
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1">
          <span className={ui.label}>{t("deliveryFee")}</span>
          <input type="number" min={0} step="0.5" className={ui.input} value={fee} onChange={(e) => setFee(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={ui.label}>{t("freeOver")}</span>
          <input type="number" min={0} step="1" className={ui.input} value={freeOver} onChange={(e) => setFreeOver(e.target.value)} placeholder={t("never")} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={ui.label}>{t("riderFee")}</span>
          <input type="number" min={0.5} step="0.5" className={ui.input} value={riderFee} onChange={(e) => setRiderFee(e.target.value)} />
        </label>
      </div>
      <p className="-mt-2 text-xs text-muted">{t("riderFeeHint")}</p>
      <div className="flex flex-col gap-2">
        <span className={ui.label}>{t("pickup")}</span>
        <LocationPicker
          governorateId={governorateId}
          districtId={districtId}
          areaId={areaId}
          detail=""
          showDetail={false}
          onGovernorate={(id) => {
            setGovernorateId(id);
            setDistrictId(null);
            setAreaId(null);
          }}
          onArea={(d, a) => {
            setDistrictId(d);
            setAreaId(a);
          }}
          onDetail={() => {}}
        />
        <input dir="auto" maxLength={300} className={ui.input} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t("pickupAddress")} />
        <input type="tel" maxLength={30} className={ui.input} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("pickupPhone")} />
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <button type="button" disabled={state === "saving"} onClick={save} className={ui.buttonPrimary + " self-start"}>
        {state === "saving" ? t("saving") : state === "saved" ? t("saved") : t("save")}
      </button>
    </div>
  );
}
