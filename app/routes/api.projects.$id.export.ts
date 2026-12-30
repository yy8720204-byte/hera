import type { LoaderFunctionArgs } from '@remix-run/node';
import JSZip from 'jszip';
import { jsonError, logServerError } from '~/lib/.server/http.server';
import { getProject, isIgnoredProjectPath, listProjectFiles } from '~/lib/.server/data.server';
import { requireUser } from '~/lib/.server/firebase.server';

export async function loader({ request, params }: LoaderFunctionArgs) {
  try {
    const user = await requireUser(request);
    const project = await getProject(user.uid, params.id || '');
    const files = await listProjectFiles(user.uid, project.id);
    const zip = new JSZip();

    for (const file of files) {
      if (file.isBinary || isIgnoredProjectPath(file.path)) {
        continue;
      }

      zip.file(file.path, file.content);
    }

    // Always include a minimal README so an empty project still exports something meaningful.
    if (Object.keys(zip.files).length === 0) {
      zip.file('README.md', `# ${project.name}\n\nExported from Hera AI.\n`);
    }

    const archive = await zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
    const safeName =
      (project.name || 'hera-project')
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'hera-project';

    return new Response(archive, {
      status: 200,
      headers: {
        'content-type': 'application/zip',
        'content-disposition': `attachment; filename="${safeName}.zip"`,
        'cache-control': 'no-store',
      },
    });
  } catch (error: any) {
    if (error?.status === 401 || error?.status === 404) {
      return jsonError(error.status, error.message);
    }

    logServerError('export', error);

    return jsonError(500, 'Could not export the project.');
  }
}
