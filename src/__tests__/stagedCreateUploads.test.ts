import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../lib/resumable-upload", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/resumable-upload")>();
  return { ...actual, uploadResumable: vi.fn(async () => undefined) };
});

import { uploadResumable, UploadCancelled } from "../lib/resumable-upload";
import {
  createFilesOf,
  fetchStagedUploadTransport,
  MULTIPART_BUDGET_BYTES,
  needsStaging,
  stageCreateFiles,
  type StagedUploadTransport,
} from "../lib/stagedCreateUploads";
import { buildProductCreateFormData } from "../lib/productCreatePayload";
import type { DraftTier } from "../components/PriceEditModal/types";
import type { ProductFormData } from "../components/ProductForm";
import { blankDonation } from "../components/ProductTiersAndDonations";

/**
 * A Create with a large file (T-447).
 *
 * Both apps reach the API through a Vercel function, and Vercel refuses a
 * request body over ~4.5 MB with a plain-text 413 before any of our code runs.
 * The wizard read that as "no message" and said "Failed to create product", with
 * nothing in any log: a seller's 21-page workbook PDF (Pathseekers, 29 Nov).
 *
 * So the files are uploaded to the bucket first and the Create names them. What
 * has to hold: nothing changes for the ordinary small create; over the budget
 * the request carries NO file bytes; and the staged file still lands on the
 * variant it was attached to, because that mistake succeeds silently and hands
 * a buyer someone else's download.
 */

const tier = (over: Partial<DraftTier> = {}): DraftTier => ({
  key: Math.random().toString(36).slice(2),
  name: "Tier",
  description: "",
  price: "10",
  currency: "EUR",
  capacity: "",
  priceMode: "fixed",
  pwywMin: "",
  licenseTerms: "",
  maxDownloads: "",
  isRecurring: false,
  recurringInterval: "month",
  installmentEnabled: false,
  installmentTotal: "",
  installmentCount: "",
  installmentInterval: "",
  installmentAccessMonths: "",
  publishedAt: null,
  autoScheduleEnabled: false,
  salesStartAt: "",
  salesEndAt: "",
  ...over,
} as DraftTier);

/** A File that REPORTS a size, without allocating it. */
function file(name: string, bytes: number, type = "application/pdf"): File {
  const f = new File(["x"], name, { type });
  Object.defineProperty(f, "size", { value: bytes });
  return f;
}

function form(over: Partial<ProductFormData> = {}): ProductFormData {
  return {
    name: "Workbook", description: "d", tags: [], categoryId: null, subCategoryId: null,
    mediaItems: [], productFiles: [], links: [], isPaid: false, price: "", currency: "EUR",
    isRecurring: false, recurringInterval: "monthly", ctaText: "", viewability: "PUBLIC",
    accessibility: "PUBLIC", viewTierIds: [], buyTierIds: [], tiers: [], donation: blankDonation(),
    condition: null, parcelClass: null, ...over,
  } as ProductFormData;
}

const media = (name: string, bytes: number) => ({
  id: name, file: file(name, bytes, "image/jpeg"), preview: "", type: "image" as const,
});

function transport() {
  const calls: any[] = [];
  const t: StagedUploadTransport = {
    async createSession(f) {
      calls.push(f);
      return { uploadUrl: `https://upload.example/${f.originalName}`, stagedPath: `product-staging/u1/${calls.length}-${f.originalName}` };
    },
  };
  return { t, calls };
}

beforeEach(() => vi.mocked(uploadResumable).mockClear());

describe("which files a create carries", () => {
  it("lists gallery files and each variant's files under the field the payload uses", () => {
    const data = form({
      mediaItems: [media("cover.jpg", 100)] as any,
      tiers: [
        tier({ name: "Standard", files: [{ name: "a.pdf", file: file("a.pdf", 10) }] as any }),
        tier({ name: "Coaching", files: [{ name: "b.pdf", file: file("b.pdf", 10) }] as any }),
      ],
    });
    expect(createFilesOf(data).map((f) => [f.field, f.kind, f.file.name])).toEqual([
      ["media", "media", "cover.jpg"],
      ["tierFiles:0", "attachment", "a.pdf"],
      ["tierFiles:1", "attachment", "b.pdf"],
    ]);
  });

  it("ignores files that already live on the server", () => {
    const data = form({ mediaItems: [{ id: "x", preview: "", type: "image", isExisting: true, url: "https://x" }] as any });
    expect(createFilesOf(data)).toEqual([]);
  });

  it("needs staging only when the files together pass the budget", () => {
    const at = createFilesOf(form({ tiers: [tier({ name: "A", files: [{ name: "a", file: file("a.pdf", MULTIPART_BUDGET_BYTES) }] as any })] }));
    const over = createFilesOf(form({ tiers: [tier({ name: "A", files: [{ name: "a", file: file("a.pdf", MULTIPART_BUDGET_BYTES + 1) }] as any })] }));
    expect(needsStaging(at)).toBe(false);
    expect(needsStaging(over)).toBe(true);
  });

  /* Four 1 MiB files are each small and still cannot share one request. */
  it("counts the total, not each file", () => {
    const files = Array.from({ length: 4 }, (_, i) => file(`f${i}.pdf`, 1024 * 1024));
    const data = form({ tiers: [tier({ name: "A", files: files.map((f) => ({ name: f.name, file: f })) as any })] });
    expect(needsStaging(createFilesOf(data))).toBe(true);
  });
});

describe("staging", () => {
  it("does nothing for an ordinary small create: no sessions, no uploads, an empty map", async () => {
    const { t, calls } = transport();
    const data = form({ mediaItems: [media("cover.jpg", 200_000)] as any });
    const staged = await stageCreateFiles(data, t);
    expect(staged.size).toBe(0);
    expect(calls).toHaveLength(0);
    expect(uploadResumable).not.toHaveBeenCalled();
  });

  it("stages EVERY file once the total is over, so the request carries no bytes at all", async () => {
    const { t, calls } = transport();
    const workbook = file("workbook.pdf", 21_000_000);
    const cover = file("cover.jpg", 200_000, "image/jpeg");
    const data = form({
      mediaItems: [{ id: "c", file: cover, preview: "", type: "image" }] as any,
      tiers: [tier({ name: "Standard", files: [{ name: "workbook.pdf", file: workbook }] as any })],
    });

    const staged = await stageCreateFiles(data, t);

    expect([...staged.keys()]).toEqual([cover, workbook]);
    expect(calls.map((c) => [c.originalName, c.kind, c.sizeBytes, c.contentType])).toEqual([
      ["cover.jpg", "media", 200_000, "image/jpeg"],
      ["workbook.pdf", "attachment", 21_000_000, "application/pdf"],
    ]);
    expect(uploadResumable).toHaveBeenCalledTimes(2);
    expect(vi.mocked(uploadResumable).mock.calls[1][0]).toBe("https://upload.example/workbook.pdf");
  });

  it("reports which file of how many is going", async () => {
    const { t } = transport();
    const seen: string[] = [];
    const data = form({
      tiers: [tier({ name: "A", files: [
        { name: "a.pdf", file: file("a.pdf", 2_000_000) },
        { name: "b.pdf", file: file("b.pdf", 2_000_000) },
      ] as any })],
    });
    await stageCreateFiles(data, t, { onProgress: (p) => seen.push(`${p.index}/${p.count} ${p.fileName}`) });
    expect(seen).toContain("1/2 a.pdf");
    expect(seen).toContain("2/2 b.pdf");
  });

  it("shows the backend's own refusal as it is", async () => {
    const refusing: StagedUploadTransport = {
      async createSession() { throw new Error("workbook.pdf is 3.0 GB. The limit is 2.1 GB."); },
    };
    const data = form({ tiers: [tier({ name: "A", files: [{ name: "w", file: file("workbook.pdf", 9_000_000) }] as any })] });
    await expect(stageCreateFiles(data, refusing)).rejects.toThrow("workbook.pdf is 3.0 GB. The limit is 2.1 GB.");
  });

  it("names the file when its upload fails, and passes a cancel through untouched", async () => {
    const { t } = transport();
    const data = form({ tiers: [tier({ name: "A", files: [{ name: "w", file: file("workbook.pdf", 9_000_000) }] as any })] });

    vi.mocked(uploadResumable).mockRejectedValueOnce(new Error("Could not resume the upload (503)"));
    await expect(stageCreateFiles(data, t)).rejects.toThrow("workbook.pdf: Could not resume the upload (503)");

    vi.mocked(uploadResumable).mockRejectedValueOnce(new UploadCancelled());
    await expect(stageCreateFiles(data, t)).rejects.toBeInstanceOf(UploadCancelled);
  });
});

describe("the create request", () => {
  const base = (data: ProductFormData, staged?: Map<File, { stagedPath: string; originalName: string }>) =>
    buildProductCreateFormData({
      data, productType: "DIGITAL", communityTag: "pathseekers", ownership: "personal",
      access: { view: { visibility: "PUBLIC", tierIds: [] }, buy: { visibility: "PUBLIC", tierIds: [] } },
      draft: { step: "details" }, staged,
    });

  it("without staging, every file travels as bytes, exactly as before", () => {
    const small = file("a.pdf", 10);
    const fd = base(form({ tiers: [tier({ name: "A", files: [{ name: "a", file: small }] as any })] }));
    expect(fd.getAll("tierFiles:0")).toHaveLength(1);
    expect(fd.get("stagedFiles")).toBeNull();
  });

  it("a staged file is left out of the body and named in stagedFiles, on the same variant", () => {
    const workbook = file("workbook.pdf", 21_000_000);
    const cover = file("cover.jpg", 200_000, "image/jpeg");
    const data = form({
      mediaItems: [{ id: "c", file: cover, preview: "", type: "image" }] as any,
      tiers: [
        tier({ name: "Standard" }),
        tier({ name: "Coaching", files: [{ name: "workbook.pdf", file: workbook }] as any }),
      ],
    });
    const staged = new Map([
      [cover, { stagedPath: "product-staging/u1/c.jpg", originalName: "cover.jpg" }],
      [workbook, { stagedPath: "product-staging/u1/w.pdf", originalName: "workbook.pdf" }],
    ]);

    const fd = base(data, staged);

    expect(fd.getAll("media")).toHaveLength(0);
    expect(fd.getAll("tierFiles:1")).toHaveLength(0);
    expect(JSON.parse(String(fd.get("stagedFiles")))).toEqual([
      { field: "media", stagedPath: "product-staging/u1/c.jpg", originalName: "cover.jpg" },
      { field: "tierFiles:1", stagedPath: "product-staging/u1/w.pdf", originalName: "workbook.pdf" },
    ]);
  });

  it("a file that was not staged still travels as bytes beside the staged ones", () => {
    const big = file("big.pdf", 21_000_000);
    const small = file("small.pdf", 10);
    const data = form({ tiers: [tier({ name: "A", files: [{ name: "b", file: big }, { name: "s", file: small }] as any })] });
    const fd = base(data, new Map([[big, { stagedPath: "product-staging/u1/b.pdf", originalName: "big.pdf" }]]));
    expect(fd.getAll("tierFiles:0")).toHaveLength(1);
    expect((fd.getAll("tierFiles:0")[0] as File).name).toBe("small.pdf");
    expect(JSON.parse(String(fd.get("stagedFiles")))).toHaveLength(1);
  });
});

describe("asking for a session", () => {
  const ok = (body: unknown, status = 201) => ({ ok: status < 400, status, json: async () => body }) as any;

  it("posts the file's facts and the browser's origin, with credentials", async () => {
    const fetchImpl = vi.fn(async () => ok({ uploadUrl: "https://u", stagedPath: "p" }));
    const t = fetchStagedUploadTransport({ sessionUrl: "/api/users/me/products/staged-files/session", fetchImpl: fetchImpl as any, origin: "https://pathseekers.cobuntu.com" });

    const s = await t.createSession({ originalName: "w.pdf", contentType: "application/pdf", sizeBytes: 9, kind: "attachment" });

    expect(s.stagedPath).toBe("p");
    const [url, init] = fetchImpl.mock.calls[0] as any;
    expect(url).toBe("/api/users/me/products/staged-files/session");
    expect(init.credentials).toBe("include");
    expect(JSON.parse(init.body)).toEqual({
      originalName: "w.pdf", contentType: "application/pdf", sizeBytes: 9, kind: "attachment", origin: "https://pathseekers.cobuntu.com",
    });
  });

  it("surfaces the server's message on a refusal", async () => {
    const t = fetchStagedUploadTransport({ sessionUrl: "/x", fetchImpl: (async () => ok({ error: "That file type is not allowed" }, 400)) as any });
    await expect(t.createSession({ originalName: "a.exe", contentType: "x", sizeBytes: 1, kind: "attachment" }))
      .rejects.toThrow("That file type is not allowed");
  });

  /*
   * The shape that read as nothing before: a platform answer that is not JSON.
   * It now carries its status, so a failure here is diagnosable from the screen.
   */
  it("a non-JSON reply says what HTTP status it was, instead of nothing", async () => {
    const notJson = { ok: false, status: 413, json: async () => { throw new Error("not json"); } } as any;
    const t = fetchStagedUploadTransport({ sessionUrl: "/x", fetchImpl: (async () => notJson) as any });
    await expect(t.createSession({ originalName: "a.pdf", contentType: "x", sizeBytes: 1, kind: "attachment" }))
      .rejects.toThrow("HTTP 413");
  });
});
