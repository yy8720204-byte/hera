import type { LoaderFunctionArgs } from '@remix-run/node';
import { jsonOk, withUser } from '~/lib/.server/http.server';
import { listUsageLogs } from '~/lib/.server/data.server';

export async function loader({ request }: LoaderFunctionArgs) {
  return withUser(request, async (user) => {
    const url = new URL(request.url);
    const limitParam = Number(url.searchParams.get('limit') || '100');
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 100;
    const logs = await listUsageLogs(user.uid, limit);

    const totals = logs.reduce(
      (acc, log) => {
        acc.requests += 1;
        acc.promptTokens += log.promptTokens || 0;
        acc.completionTokens += log.completionTokens || 0;

        if (log.status === 'error') {
          acc.errors += 1;
        }

        return acc;
      },
      { requests: 0, promptTokens: 0, completionTokens: 0, errors: 0 },
    );

    return jsonOk({ logs, totals });
  });
}
