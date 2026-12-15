import test from 'node:test';
import assert from 'node:assert/strict';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';

import { attachmentUpload } from '../src/lib/attachmentUpload';
import { excelUpload } from '../src/lib/excelUpload';
import { imageUpload } from '../src/lib/imageUpload';
import { videoUpload } from '../src/lib/videoUpload';

type UploadParser = typeof imageUpload;

const uploadCases: Array<{
  name: string;
  parser: UploadParser;
  fieldName: string;
  mimeType: string;
  extension: string;
}> = [
  {
    name: 'video',
    parser: videoUpload,
    fieldName: 'video',
    mimeType: 'video/mp4',
    extension: 'mp4',
  },
  {
    name: 'attachment',
    parser: attachmentUpload,
    fieldName: 'attachment',
    mimeType: 'application/pdf',
    extension: 'pdf',
  },
  {
    name: 'spreadsheet',
    parser: excelUpload,
    fieldName: 'file',
    mimeType: 'text/csv',
    extension: 'csv',
  },
  {
    name: 'avatar',
    parser: imageUpload,
    fieldName: 'file',
    mimeType: 'image/png',
    extension: 'png',
  },
];

async function withUploadEndpoint(
  parser: UploadParser,
  fieldName: string,
  run: (url: string) => Promise<void>,
) {
  const app = express();

  app.post(
    '/upload',
    parser.array(fieldName),
    (_req, res) => res.status(204).end(),
  );

  app.use(
    (
      err: Error & { code?: string },
      _req: Request,
      res: Response,
      _next: NextFunction,
    ) => res.status(400).json({ code: err.code ?? 'UNKNOWN' }),
  );

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });

  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  try {
    await run(`http://127.0.0.1:${address.port}/upload`);
  } finally {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }
}

test(
  'تمام parserهای آپلود، فیلد متنی و بیش از یک فایل را رد می‌کنند',
  async () => {
    for (const uploadCase of uploadCases) {
      await withUploadEndpoint(
        uploadCase.parser,
        uploadCase.fieldName,
        async (url) => {
          const fields = new FormData();
          fields.append('unexpected', 'value');
  
          const fieldsResponse = await fetch(url, {
            method: 'POST',
            body: fields,
          });
          assert.equal(
            fieldsResponse.status,
            400,
            `${uploadCase.name}: multipart fields must be rejected`,
          );
          assert.equal(
            (await fieldsResponse.json()).code,
            'LIMIT_FIELD_COUNT',
            `${uploadCase.name}: unexpected multipart field`,
          );
  
          const files = new FormData();
          for (const name of ['first', 'second']) {
            files.append(
              uploadCase.fieldName,
              new Blob([Uint8Array.of(1)], { type: uploadCase.mimeType }),
              `${name}.${uploadCase.extension}`,
            );
          }
  
          const filesResponse = await fetch(url, {
            method: 'POST',
            body: files,
          });
          assert.equal(
            filesResponse.status,
            400,
            `${uploadCase.name}: multiple files must be rejected`,
          );
          assert.equal(
            (await filesResponse.json()).code,
            'LIMIT_FILE_COUNT',
            `${uploadCase.name}: more than one file`,
          );
        },
      );
    }
  },
);
