import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { OfficeParser, type SupportedFileType } from 'officeparser';
import { NextRequest, NextResponse } from 'next/server';
import { getUserIdFromRequest } from '@/lib/api/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_EXTRACTED_CHARACTERS = 50_000;
const MAX_ARCHIVE_ENTRIES = 5_000;
const MAX_ARCHIVE_FILES = 60;
const MAX_ARCHIVE_FILE_BYTES = 2 * 1024 * 1024;
const MAX_ARCHIVE_TEXT_BYTES = 20 * 1024 * 1024;
const ZIP_LIMIT_ERROR = 'ZIP archive exceeds extraction limits';
const supportedFileTypes: Record<string, SupportedFileType> = {
  docx: 'docx',
  epub: 'epub',
  odg: 'odg',
  odp: 'odp',
  ods: 'ods',
  odt: 'odt',
  pdf: 'pdf',
  pptx: 'pptx',
  rtf: 'rtf',
  tex: 'tex',
  xlsx: 'xlsx',
};
const supportedSourceExtensions = new Set([
  'c',
  'cc',
  'cfg',
  'conf',
  'cpp',
  'cs',
  'css',
  'csv',
  'go',
  'graphql',
  'h',
  'hpp',
  'html',
  'ini',
  'java',
  'js',
  'json',
  'jsx',
  'kt',
  'log',
  'md',
  'php',
  'properties',
  'proto',
  'py',
  'rb',
  'rs',
  'sh',
  'sql',
  'svg',
  'toml',
  'ts',
  'tsx',
  'txt',
  'vue',
  'xml',
  'yaml',
  'yml',
]);
const excludedArchivePaths =
  /(^|\/)(?:\.git|\.next|node_modules|dist|build|coverage|vendor|target|bin|obj)(\/|$)/i;
const sensitiveArchivePaths =
  /(^|\/)(?:\.env(?:\.[^/]*)?|\.npmrc|\.pypirc|credentials?(?:\.[^/]*)?|secrets?(?:\.[^/]*)?|id_(?:rsa|ed25519)|[^/]+\.(?:pem|key|p12|pfx|keystore|jks))$/i;

function isSupportedArchiveEntry(path: string): boolean {
  const normalizedPath = path.replace(/\\/g, '/');
  if (
    !normalizedPath ||
    normalizedPath.endsWith('/') ||
    normalizedPath.startsWith('/') ||
    normalizedPath.split('/').includes('..') ||
    excludedArchivePaths.test(normalizedPath) ||
    sensitiveArchivePaths.test(normalizedPath)
  ) {
    return false;
  }
  const name = normalizedPath.split('/').pop() || '';
  const extension = name.split('.').pop()?.toLowerCase() || '';
  return (
    supportedSourceExtensions.has(extension) ||
    Object.prototype.hasOwnProperty.call(supportedFileTypes, extension) ||
    /^(?:dockerfile|makefile|readme|license|cmakelists\.txt)$/i.test(name)
  );
}

async function extractOfficeText(
  bytes: Buffer,
  fileType: SupportedFileType,
): Promise<string> {
  const document = await OfficeParser.parseOffice(bytes, {
    fileType,
    ocr: false,
    extractAttachments: false,
    includeRawContent: false,
  });
  const result = await document.to('text', {
    includeImages: false,
    textConfig: { preserveLayout: false },
  });
  return typeof result.value === 'string' ? result.value.trim() : '';
}

async function extractArchiveText(bytes: Buffer) {
  let entriesSeen = 0;
  let extractedCount = 0;
  let expandedBytes = 0;
  let skippedCount = 0;
  const archiveFiles = unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      entriesSeen += 1;
      if (entriesSeen > MAX_ARCHIVE_ENTRIES) {
        throw new Error(ZIP_LIMIT_ERROR);
      }
      if (!isSupportedArchiveEntry(name)) return false;
      if (
        extractedCount >= MAX_ARCHIVE_FILES ||
        originalSize > MAX_ARCHIVE_FILE_BYTES ||
        expandedBytes + originalSize > MAX_ARCHIVE_TEXT_BYTES
      ) {
        skippedCount += 1;
        return false;
      }
      extractedCount += 1;
      expandedBytes += originalSize;
      return true;
    },
  });

  const parts: string[] = [];
  let characterCount = 0;
  let truncated = skippedCount > 0;
  for (const [path, contentBytes] of Object.entries(archiveFiles)) {
    const extension = path.split('.').pop()?.toLowerCase() || '';
    let content: string;
    try {
      const fileType = supportedFileTypes[extension];
      content = fileType
        ? await extractOfficeText(Buffer.from(contentBytes), fileType)
        : new TextDecoder('utf-8', { fatal: true }).decode(contentBytes);
    } catch (error) {
      if (supportedFileTypes[extension]) {
        console.warn(`Could not extract ${path} from ZIP archive:`, error);
      }
      continue;
    }

    if (!content.trim() || content.includes('\0')) continue;
    const section = `--- ${path.replace(/[<>]/g, '')} ---\n${content.trim()}\n\n`;
    const availableCharacters = MAX_EXTRACTED_CHARACTERS - characterCount;
    if (availableCharacters <= 0) {
      truncated = true;
      break;
    }
    if (section.length > availableCharacters) {
      parts.push(section.slice(0, availableCharacters));
      truncated = true;
      break;
    }
    parts.push(section);
    characterCount += section.length;
  }

  return { content: parts.join('').trim(), truncated };
}

async function uploadImage(file: File, userId: string) {
  if (!file.type.startsWith('image/')) {
    return NextResponse.json(
      { error: 'Only image files can be uploaded' },
      { status: 400 },
    );
  }
  if (file.size === 0 || file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: 'Image files must be no larger than 10 MB' },
      { status: 400 },
    );
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    console.error('Cloudinary image uploads are not configured');
    return NextResponse.json(
      { error: 'Image uploads are not configured' },
      { status: 503 },
    );
  }

  const timestamp = Math.floor(Date.now() / 1000).toString();
  const folder = `pxi/${userId}/chat`;
  const signature = createHash('sha1')
    .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
    .digest('hex');
  const uploadData = new FormData();
  uploadData.append('file', file);
  uploadData.append('api_key', apiKey);
  uploadData.append('timestamp', timestamp);
  uploadData.append('folder', folder);
  uploadData.append('signature', signature);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
    { method: 'POST', body: uploadData },
  );
  const result = (await response.json().catch(() => ({}))) as {
    secure_url?: string;
    error?: { message?: string };
  };
  if (!response.ok || !result.secure_url) {
    console.error('Cloudinary image upload failed:', result.error?.message);
    return NextResponse.json(
      { error: 'Unable to upload image' },
      { status: 502 },
    );
  }

  return NextResponse.json({ url: result.secure_url });
}

async function uploadRawFile(file: File, userId: string): Promise<string | null> {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    console.error('Cloudinary file previews are not configured');
    return null;
  }

  const timestamp = Math.floor(Date.now() / 1000).toString();
  const folder = `pxi/${userId}/files`;
  const signature = createHash('sha1')
    .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
    .digest('hex');
  const uploadData = new FormData();
  uploadData.append('file', file);
  uploadData.append('api_key', apiKey);
  uploadData.append('timestamp', timestamp);
  uploadData.append('folder', folder);
  uploadData.append('signature', signature);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/raw/upload`,
    { method: 'POST', body: uploadData },
  );
  const result = (await response.json().catch(() => ({}))) as {
    secure_url?: string;
    error?: { message?: string };
  };
  if (!response.ok || !result.secure_url) {
    console.error('Cloudinary file upload failed:', result.error?.message);
    throw new Error('Unable to save the original file for preview');
  }
  const previewUrl = new URL(result.secure_url);
  if (
    previewUrl.protocol !== 'https:' ||
    previewUrl.hostname !== 'res.cloudinary.com'
  ) {
    throw new Error('Cloudinary returned an invalid preview URL');
  }
  return previewUrl.href;
}

async function extractFile(file: File, userId: string) {
  if (file.size === 0 || file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: 'Documents must be smaller than 10 MB' },
      { status: 400 },
    );
  }

  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  const fileType = supportedFileTypes[extension];
  if (!fileType && extension !== 'zip') {
    return NextResponse.json(
      {
        error: `The .${extension || 'unknown'} format is not supported for text extraction`,
      },
      { status: 415 },
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const result =
    extension === 'zip'
      ? await extractArchiveText(bytes)
      : fileType
        ? {
            content: await extractOfficeText(bytes, fileType),
            truncated: false,
          }
        : { content: '', truncated: false };
  const { content, truncated } = result;

  if (!content) {
    return NextResponse.json(
      {
        error:
          'No readable text was found. Scanned PDFs need OCR before they can be analyzed.',
      },
      { status: 422 },
    );
  }
  const uploadedUrl =
    extension === 'zip' || fileType
      ? await uploadRawFile(file, userId)
      : null;
  const previewUrl =
    extension === 'pdf'
      ? uploadedUrl?.replace('/raw/upload/', '/raw/upload/fl_inline/')
      : uploadedUrl;

  return NextResponse.json({
    name: file.name.slice(0, 200),
    content,
    truncated,
    ...(previewUrl ? { previewUrl } : {}),
    mimeType: file.type || undefined,
  });
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getUserIdFromRequest(request);
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in to upload files' },
        { status: 401 },
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'Choose a file to upload' },
        { status: 400 },
      );
    }

    const action = formData.get('action');
    if (action === 'image') {
      return await uploadImage(file, userId);
    }
    if (action === 'extract') {
      try {
        return await extractFile(file, userId);
      } catch (error) {
        if (error instanceof Error && error.message === ZIP_LIMIT_ERROR) {
          return NextResponse.json(
            { error: 'ZIP archive is too large to safely inspect' },
            { status: 413 },
          );
        }
        console.warn(
          'File text extraction failed:',
          error instanceof Error ? error.message : 'Unknown extraction error',
        );
        return NextResponse.json(
          {
            error:
              'Could not read this file. Check that it is not damaged or password-protected.',
          },
          { status: 422 },
        );
      }
    }

    return NextResponse.json(
      { error: 'Choose a valid upload action' },
      { status: 400 },
    );
  } catch (error) {
    console.error('File upload failed:', error);
    return NextResponse.json(
      { error: 'Unable to upload file' },
      { status: 500 },
    );
  }
}
