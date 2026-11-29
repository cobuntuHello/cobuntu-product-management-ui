import type { ProductFormData } from "../components/ProductForm";
import { tierFileUploads } from "../components/PriceEditModal/helpers";
import { uploadResumable, UploadCancelled, type UploadProgress } from "./resumable-upload";

/**
 * Files of a product that is being CREATED, sent to the bucket directly so the
 * Create request carries a reference to each instead of the bytes.
 *
 * ── Why a Create cannot just carry its files ────────────────────────────────
 *
 * Both apps reach the API through a Next route on Vercel, and Vercel refuses a
 * request body over ~4.5 MB at its edge: a plain-text `413
 * FUNCTION_PAYLOAD_TOO_LARGE`, before any of our code runs. The wizard read
 * that as "no message" and showed its generic "Failed to create product", with
 * nothing in any log (T-447: a seller's 21-page workbook PDF, Pathseekers,
 * 29 Nov 2026; 4.4 MB reached the backend, 4.7 MB did not).
 *
 * The edit screen already avoids this for gallery photos by talking to Cloud
 * Storage directly (`resumable-upload.ts`), but that needs a product to exist.
 * A product being created has none, so the backend gives out STAGING sessions
 * (`POST /me/products/staged-files/session`); the files are uploaded there, and
 * the Create request names them in a `stagedFiles` field. The create job
 * adopts them once the product row exists.
 * docs/features/product-staged-uploads.md (cobuntu-backend-monorepo)
 *
 * ── When this does anything ────────────────────────────────────────────────
 *
 * Only when the files would not fit in a request: under the budget below,
 * `stageCreateFiles` returns an empty map and the Create is exactly what it was
 * (multipart, no extra calls, no behaviour change for the ordinary case).
 * Over it, EVERY file is staged rather than just the big ones, so the request
 * is left carrying no bytes at all and there is no arithmetic about what still
 * fits.
 */

/**
 * 3 MiB. Vercel's limit is ~4.5 MB for the whole request; the form's own text
 * fields (description, tiers JSON, access lists) ride in the same body, so the
 * files get well under it rather than right up to it.
 */
export const MULTIPART_BUDGET_BYTES = 3 * 1024 * 1024;

/** A gallery photo/video, or a file the buyer receives. Decides which rules apply. */
export type CreateFileKind = "media" | "attachment";

/** One file of the create, and the multipart field it would travel in. */
export interface CreateFile {
    /** `media`, or `tierFiles:<index>` (the variant's position in the tiers JSON). */
    field: string;
    file: File;
    kind: CreateFileKind;
}

/** What the backend needs to find a staged file again. */
export interface StagedFile {
    stagedPath: string;
    originalName: string;
}

/** Keyed by the File object itself, so the builder skips exactly the ones staged. */
export type StagedFiles = Map<File, StagedFile>;

export interface StagedSession {
    uploadUrl: string;
    stagedPath: string;
    maxBytes?: number;
}

export interface StagedUploadTransport {
    /** Ask for a place to put one file. Throws an Error whose message is fit to show. */
    createSession(file: {
        originalName: string;
        contentType: string;
        sizeBytes: number;
        kind: CreateFileKind;
    }): Promise<StagedSession>;
}

/**
 * Every file the Create would send, in the order, and with the field names, the
 * payload builder uses. The variant index comes from `tierFileUploads`, the one
 * place that rule lives (a second copy of it is a failure that does not error:
 * the bytes land on the wrong variant and the save succeeds).
 */
export function createFilesOf(data: Pick<ProductFormData, "mediaItems" | "tiers">): CreateFile[] {
    const out: CreateFile[] = [];
    for (const item of data.mediaItems ?? []) {
        if (item.file) out.push({ field: "media", file: item.file, kind: "media" });
    }
    for (const { field, file } of tierFileUploads(data.tiers ?? [])) {
        out.push({ field, file, kind: "attachment" });
    }
    return out;
}

/** Would these files make the Create request too big to send as it is? */
export function needsStaging(files: CreateFile[]): boolean {
    return files.reduce((n, f) => n + f.file.size, 0) > MULTIPART_BUDGET_BYTES;
}

export interface StageProgress {
    /** The file being sent, 1-based position and the total, for "Uploading 2 of 3". */
    fileName: string;
    index: number;
    count: number;
    percent: number;
}

/**
 * Upload the create's files to staging when they would not fit in the request.
 *
 * Returns an empty map when they would (nothing to do), otherwise a map from
 * each File to where it now is. One file at a time: a seller's connection is
 * the bottleneck, and sequential gives honest "2 of 3" progress and a failure
 * that names the file.
 */
export async function stageCreateFiles(
    data: Pick<ProductFormData, "mediaItems" | "tiers">,
    transport: StagedUploadTransport,
    opts: { onProgress?: (p: StageProgress) => void; signal?: AbortSignal } = {},
): Promise<StagedFiles> {
    const files = createFilesOf(data);
    const staged: StagedFiles = new Map();
    if (!needsStaging(files)) return staged;

    for (let i = 0; i < files.length; i++) {
        const { file, kind } = files[i];
        const report = (p?: UploadProgress) =>
            opts.onProgress?.({ fileName: file.name, index: i + 1, count: files.length, percent: p?.percent ?? 0 });

        report();
        // A refusal here ("too large", "not an allowed type") is the backend's own
        // sentence and is shown as it is.
        const session = await transport.createSession({
            originalName: file.name,
            contentType: file.type || "application/octet-stream",
            sizeBytes: file.size,
            kind,
        });
        try {
            await uploadResumable(session.uploadUrl, file, { onProgress: report, signal: opts.signal });
        } catch (err) {
            if (err instanceof UploadCancelled) throw err;
            // Say which file: with several, "Upload failed" leaves the seller guessing.
            throw new Error(`${file.name}: ${err instanceof Error ? err.message : "the upload failed"}`);
        }
        staged.set(file, { stagedPath: session.stagedPath, originalName: file.name });
    }
    return staged;
}

/**
 * The session call over `fetch`, for the apps. They differ only in the URL
 * (the community app calls its own `/api` proxy, admin its own).
 *
 * A reply that is not JSON, which is what an edge 413 looks like, is turned
 * into a message that carries the HTTP status instead of an empty one: this is
 * the exact shape of failure that read as nothing at all before.
 */
export function fetchStagedUploadTransport(opts: {
    sessionUrl: string;
    fetchImpl?: typeof fetch;
    origin?: string;
}): StagedUploadTransport {
    return {
        async createSession(file) {
            const doFetch = opts.fetchImpl ?? fetch;
            const res = await doFetch(opts.sessionUrl, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({
                    ...file,
                    // The browser's own origin: the session is pinned to it, and a
                    // proxy chain does not reliably forward the Origin header.
                    origin: opts.origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
                }),
            });
            const body = await res.json().catch(() => null);
            if (!res.ok) {
                const message = body && (body.error || body.message);
                throw new Error(typeof message === "string" && message ? message : `Could not prepare the upload (HTTP ${res.status}).`);
            }
            return body as StagedSession;
        },
    };
}
