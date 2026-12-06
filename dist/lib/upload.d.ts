export declare const MAX_UPLOAD_BYTES: number;
export declare const EXT_TO_MIME: Record<string, string>;
/**
 * Infers a MIME content type from an explicit override or file extension.
 */
export declare function inferMimeType(filename: string, explicitMime?: string): string;
export interface UploadSourceInput {
    file_path?: string;
    base64_data?: string;
    content?: string;
    filename?: string;
}
export interface ResolvedUploadPayload {
    buffer: Buffer;
    filename: string;
}
/**
 * Reads an upload payload from a local file path, base64 string, or raw text content.
 */
export declare function resolveUploadPayload(input: UploadSourceInput): ResolvedUploadPayload;
