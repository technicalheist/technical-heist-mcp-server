import fs from 'fs';
import path from 'path';

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export const EXT_TO_MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  markdown: 'text/markdown; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  yaml: 'text/yaml; charset=utf-8',
  yml: 'text/yaml; charset=utf-8',
  ts: 'text/typescript; charset=utf-8',
  tsx: 'text/typescript; charset=utf-8',
  jsx: 'text/javascript; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  m4v: 'video/x-m4v',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  tar: 'application/x-tar',
  gz: 'application/gzip',
};

/**
 * Infers a MIME content type from an explicit override or file extension.
 */
export function inferMimeType(filename: string, explicitMime?: string): string {
  if (explicitMime && explicitMime.trim()) return explicitMime.trim();
  const ext = path.extname(filename).toLowerCase().replace(/^\./, '');
  return EXT_TO_MIME[ext] || 'application/octet-stream';
}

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
export function resolveUploadPayload(input: UploadSourceInput): ResolvedUploadPayload {
  const { file_path, base64_data, content, filename } = input;
  let buffer: Buffer;
  let finalFilename = filename?.trim() || '';

  if (file_path) {
    const resolvedPath = path.isAbsolute(file_path)
      ? file_path
      : path.resolve(process.cwd(), file_path);
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`File not found at path: ${resolvedPath}`);
    }
    buffer = fs.readFileSync(resolvedPath);
    if (!finalFilename) {
      finalFilename = path.basename(resolvedPath);
    }
  } else if (base64_data) {
    if (!finalFilename) {
      throw new Error('filename (or path) is required when using base64_data.');
    }
    const cleanBase64 = base64_data.replace(/^data:[^;]+;base64,/, '');
    buffer = Buffer.from(cleanBase64, 'base64');
  } else if (content !== undefined) {
    if (!finalFilename) {
      throw new Error('filename (or path) is required when using content.');
    }
    buffer = Buffer.from(content, 'utf-8');
  } else {
    throw new Error('Either file_path, base64_data, or content must be provided.');
  }

  return { buffer, filename: finalFilename };
}
