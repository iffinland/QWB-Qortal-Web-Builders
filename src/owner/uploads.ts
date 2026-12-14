/**
 * Files the owner has chosen but not published yet.
 *
 * Each file gets its permanent QDN identifier when it is chosen, so the content
 * can refer to it at once; the editor and the preview show the local copy. The
 * files are published only when the entry is saved, and one that went through is
 * not sent again when a later step fails.
 */

import { qdnFileUrl } from '../content/media';
import type { QdnWriter } from '../qortal/adapter';
import { snapshotFile } from './file-snapshot';
import { optimiseImage } from './optimise-image';

export type UploadService = 'IMAGE' | 'VIDEO';

export interface UploadRef {
  readonly name: string;
  readonly identifier: string;
  readonly filename: string;
}

interface Upload {
  readonly service: UploadService;
  readonly ref: UploadRef;
  readonly file: File;
  readonly localUrl: string;
  published: boolean;
}

const MB = 1024 * 1024;
const MAX_MB: Readonly<Record<UploadService, number>> = { IMAGE: 10, VIDEO: 200 };
const MAX_IDENTIFIER = 60;

export class Uploads {
  readonly #uploads = new Map<string, Upload>();
  readonly #name: string;
  readonly #entityId: string;
  readonly #now: () => number;
  #count = 0;

  constructor(name: string, entityId: string, now: () => number) {
    this.#name = name;
    this.#entityId = entityId;
    this.#now = now;
  }

  /** Takes a copy of the file now: Android withdraws access to the original. */
  async add(original: File, service: UploadService): Promise<UploadRef> {
    if (!original.type.startsWith(service === 'IMAGE' ? 'image/' : 'video/')) {
      throw new Error(`${original.name} is not ${service === 'IMAGE' ? 'an image' : 'a video'}.`);
    }
    if (original.size > MAX_MB[service] * MB) {
      throw new Error(
        `${original.name} is too large. The limit is ${MAX_MB[service]} MB per file.`,
      );
    }
    this.#count += 1;
    const suffix = `_${this.#now().toString(36)}_${this.#count}`;
    const copy = await snapshotFile(original);
    const file = service === 'IMAGE' ? await optimiseImage(copy) : copy;
    const ref: UploadRef = {
      name: this.#name,
      identifier: `${this.#entityId.slice(0, MAX_IDENTIFIER - suffix.length)}${suffix}`,
      filename: file.name,
    };
    const localUrl = URL.createObjectURL(file);
    this.#uploads.set(ref.identifier, { service, ref, file, localUrl, published: false });
    return ref;
  }

  /** The local copy of a chosen file, or undefined for media that is on QDN. */
  localUrl(identifier: string): string | undefined {
    return this.#uploads.get(identifier)?.localUrl;
  }

  /** The local copy for a stored image address, as used inside rich text. */
  localUrlFor(src: string): string | undefined {
    for (const { ref, service, localUrl } of this.#uploads.values()) {
      if (qdnFileUrl(service, ref.name, ref.identifier) === src) return localUrl;
    }
    return undefined;
  }

  /** Chosen files that `content` still refers to and that are not published. */
  pending(content: unknown): readonly string[] {
    const text = JSON.stringify(content);
    return [...this.#uploads.values()]
      .filter((upload) => !upload.published && text.includes(upload.ref.identifier))
      .map((upload) => upload.ref.identifier);
  }

  async publish(
    identifiers: readonly string[],
    writer: QdnWriter,
    title: string,
    onProgress: (index: number, total: number, filename: string) => void,
  ): Promise<void> {
    if (identifiers.length > 0 && writer.publishFile === undefined) {
      throw new Error('This Qortal client cannot publish files.');
    }
    for (const [index, identifier] of identifiers.entries()) {
      const upload = this.#uploads.get(identifier);
      if (upload === undefined) continue;
      onProgress(index + 1, identifiers.length, upload.ref.filename);
      await writer.publishFile?.({
        name: upload.ref.name,
        service: upload.service,
        identifier,
        title: `${title} – ${upload.service === 'IMAGE' ? 'image' : 'video'}`,
        file: upload.file,
      });
      upload.published = true;
    }
  }

  dispose(): void {
    for (const upload of this.#uploads.values()) URL.revokeObjectURL(upload.localUrl);
    this.#uploads.clear();
  }
}
