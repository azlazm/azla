import { createClient } from "@/lib/supabase/client";
import { fitSize, imageTypes, type Background } from "./types";

/** Row level security decides what is visible; files are private and read through short-lived links. */
export async function listBackgrounds(): Promise<Background[]> {
  const supabase = createClient();
  const { data, error } = await supabase.from("backgrounds").select("id, owner_id, name, category, path, published").order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  if (!data.length) return [];
  const { data: links } = await supabase.storage.from("backgrounds").createSignedUrls(data.map((b) => b.path), 6 * 3600);
  return data.map((b) => ({ ...b, url: links?.find((l) => l.path === b.path)?.signedUrl ?? "" }) as Background).filter((b) => b.url);
}

async function shrink(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const size = fitSize(image.width, image.height);
  const canvas = Object.assign(document.createElement("canvas"), size);
  canvas.getContext("2d")!.drawImage(image, 0, 0, size.width, size.height);
  image.close();
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("encode"))), "image/jpeg", 0.86));
}

export async function addBackground(file: File, options: { library: boolean; category?: string }) {
  if (!imageTypes.includes(file.type) || file.size > 15_000_000) throw new Error("type");
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("auth");
  const path = `${options.library ? "library" : auth.user.id}/${crypto.randomUUID()}.jpg`;
  const bucket = supabase.storage.from("backgrounds");
  const upload = await bucket.upload(path, await shrink(file), { contentType: "image/jpeg" });
  if (upload.error) throw upload.error;
  const { error } = await supabase.from("backgrounds").insert({
    owner_id: options.library ? null : auth.user.id, path,
    name: file.name.replace(/\.[^.]+$/, "").trim().slice(0, 60) || "Background",
    category: (options.category ?? "").trim().slice(0, 40),
  });
  if (error) { await bucket.remove([path]); throw error; }
}

export async function editBackground(id: string, change: Partial<Pick<Background, "name" | "category" | "published">>) {
  const { error } = await createClient().from("backgrounds").update(change).eq("id", id);
  if (error) throw error;
}

export async function removeBackground(item: Background) {
  const supabase = createClient();
  const file = await supabase.storage.from("backgrounds").remove([item.path]);
  if (file.error) throw file.error;
  const { error } = await supabase.from("backgrounds").delete().eq("id", item.id);
  if (error) throw error;
}
